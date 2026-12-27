package handlers

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"lendcore-backend/internal/config"
	"lendcore-backend/internal/middleware"
	"lendcore-backend/internal/models"
	"lendcore-backend/internal/services"
	"lendcore-backend/internal/utils"

	"github.com/gin-gonic/gin"
)

var (
	validRequestTypes = map[string]struct{}{
		models.RequestTypePeminjaman:  {},
		models.RequestTypePengeluaran: {},
	}
	validCategories = map[string]struct{}{
		models.CategorySertifikatAsli: {},
		models.CategoryFotocopy:       {},
	}
	validPurposes = map[string]struct{}{
		models.PurposeAJB:              {},
		models.PurposePemecahanSert:    {},
		models.PurposePenggabunganSert: {},
		models.PurposePemecahanPBB:     {},
		models.PurposeJaminan:          {},
		models.PurposeOther:            {},
	}
	validCustodyItemStatuses = map[string]struct{}{
		models.ItemStatusDocumentReady: {},
		models.ItemStatusBorrowed:      {},
		models.ItemStatusReturned:      {},
		models.ItemStatusNotReturned:   {},
	}
)

// LendingHandler handles lending requests, approvals, custody updates, and receive confirmations.
type LendingHandler struct {
	DB           *sql.DB
	Cfg          *config.Config
	EmailService *services.EmailService
}

// NewLendingHandler constructs a new LendingHandler.
func NewLendingHandler(db *sql.DB, cfg *config.Config, emailSvc *services.EmailService) *LendingHandler {
	return &LendingHandler{
		DB:           db,
		Cfg:          cfg,
		EmailService: emailSvc,
	}
}

// CreateRequest handles POST /api/lending-requests (role: requestor).
func (h *LendingHandler) CreateRequest(c *gin.Context) {
	userID, _, ok := getCurrentUser(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req models.CreateLendingRequestInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request payload"})
		return
	}

	if req.EntityID <= 0 || req.DivisionID <= 0 || req.SuperiorID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "entity_id, division_id, and superior_id are required"})
		return
	}

	if len(req.Items) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "There must be at least one document in the request"})
		return
	}
	if len(req.Items) > 50 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Maximum 50 documents per request is allowed"})
		return
	}

	type normalizedItem struct {
		documentID       int64
		requestType      string
		documentCategory string
		requestPurpose   string
		otherPurpose     *string
		returnDate       *string
	}

	todayJakarta := currentJakartaDateString()
	seenOriginalDocIDs := make(map[int64]bool)

	normalizedItems := make([]normalizedItem, 0, len(req.Items))
	for i, item := range req.Items {
		if item.DocumentID <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].document_id is required", i)})
			return
		}

		reqType := strings.TrimSpace(item.RequestType)
		if _, valid := validRequestTypes[reqType]; !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].request_type must be 'Peminjaman' or 'Pengeluaran'", i)})
			return
		}

		docCat := strings.TrimSpace(item.DocumentCategory)
		if _, valid := validCategories[docCat]; !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].document_category must be 'Sertifikat Asli' or 'Fotocopy'", i)})
			return
		}

		purpose := strings.TrimSpace(item.RequestPurpose)
		if _, valid := validPurposes[purpose]; !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].request_purpose is invalid", i)})
			return
		}

		var otherPurpose *string
		if item.OtherPurpose != nil {
			trimmed := strings.TrimSpace(*item.OtherPurpose)
			if trimmed != "" {
				otherPurpose = &trimmed
			}
		}
		if purpose == models.PurposeOther && otherPurpose == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].other_purpose is required when request_purpose is 'Other'", i)})
			return
		}
		if otherPurpose != nil && len(*otherPurpose) > 500 {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].other_purpose must not exceed 500 characters", i)})
			return
		}
		if purpose != models.PurposeOther {
			otherPurpose = nil
		}

		var returnDate *string
		if docCat == models.CategoryFotocopy {
			// Business rule: Fotocopy never has a return_date (must be NULL).
			returnDate = nil
		} else {
			if item.ReturnDate == nil || strings.TrimSpace(*item.ReturnDate) == "" {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].return_date is required for 'Sertifikat Asli'", i)})
				return
			}
			rawDate := strings.TrimSpace(*item.ReturnDate)
			if _, err := time.Parse("2006-01-02", rawDate); err != nil {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].return_date must use YYYY-MM-DD format", i)})
				return
			}
			if rawDate < todayJakarta {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].return_date cannot be in the past", i)})
				return
			}
			returnDate = &rawDate
		}

		if docCat == models.CategorySertifikatAsli {
			if seenOriginalDocIDs[item.DocumentID] {
				c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Duplicate 'Sertifikat Asli' for document_id %d in the same request is not allowed", item.DocumentID)})
				return
			}
			seenOriginalDocIDs[item.DocumentID] = true
		}

		normalizedItems = append(normalizedItems, normalizedItem{
			documentID:       item.DocumentID,
			requestType:      reqType,
			documentCategory: docCat,
			requestPurpose:   purpose,
			otherPurpose:     otherPurpose,
			returnDate:       returnDate,
		})
	}

	ctx := c.Request.Context()
	tx, err := h.DB.BeginTx(ctx, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to start database transaction"})
		return
	}
	defer func() {
		_ = tx.Rollback()
	}()

	// Verify requestor account directly from database.
	var requestorName, requestorEmail, requestorUsername string
	if err := tx.QueryRowContext(ctx, `
		SELECT full_name, email, username
		FROM users
		WHERE id = $1 AND is_active = TRUE
	`, userID).Scan(&requestorName, &requestorEmail, &requestorUsername); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Requestor account not found or inactive"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch requestor account"})
		return
	}

	// Verify entity exists.
	var entityExists int
	if err := tx.QueryRowContext(ctx, `SELECT id FROM entities WHERE id = $1`, req.EntityID).Scan(&entityExists); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid entity_id"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to verify entity"})
		return
	}

	// Verify division exists.
	var divisionExists int
	if err := tx.QueryRowContext(ctx, `SELECT id FROM divisions WHERE id = $1`, req.DivisionID).Scan(&divisionExists); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid division_id"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to verify division"})
		return
	}

	// Verify superior exists and has role = 'superior'.
	var superiorName, superiorEmail string
	if err := tx.QueryRowContext(ctx, `
		SELECT full_name, email
		FROM users
		WHERE id = $1 AND role = $2 AND is_active = TRUE
	`, req.SuperiorID, models.RoleSuperior).Scan(&superiorName, &superiorEmail); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid superior_id"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to verify superior"})
		return
	}

	// Verify every document exists (with FOR UPDATE lock) and enforce Sertifikat Asli anti-double-booking.
	for i, item := range normalizedItems {
		var docID int64
		var certNo, docName string
		if err := tx.QueryRowContext(ctx, `
			SELECT id, certificate_no, document_name
			FROM documents
			WHERE id = $1
			FOR UPDATE
		`, item.documentID).Scan(&docID, &certNo, &docName); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].document_id %d not found", i, item.documentID)})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to verify document"})
			return
		}

		if item.documentCategory == models.CategorySertifikatAsli {
			var activeReqNum string
			err := tx.QueryRowContext(ctx, `
				SELECT lr.request_number
				FROM lending_request_items lri
				JOIN lending_requests lr ON lr.id = lri.lending_request_id
				WHERE lri.document_id = $1
				  AND lri.document_category = $2
				  AND lr.status NOT IN ('Rejected', 'Cancelled', 'Finished')
				  AND lri.item_status IN ('Booked', 'Document Ready', 'Borrowed', 'Not Returned')
				LIMIT 1
			`, item.documentID, models.CategorySertifikatAsli).Scan(&activeReqNum)
			if err == nil {
				c.JSON(http.StatusConflict, gin.H{
					"error": fmt.Sprintf("Dokumen '%s' (No. Sertifikat: %s) kategori Sertifikat Asli sedang dipinjam pada permohonan %s.", docName, certNo, activeReqNum),
				})
				return
			}
			if !errors.Is(err, sql.ErrNoRows) {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to verify document availability"})
				return
			}
		}
	}

	// Serialize request_number generation per transaction to prevent duplicates.
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(20260001)`); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to lock request number generator"})
		return
	}

	year := time.Now().Year()
	prefix := fmt.Sprintf("LND-%d-", year)
	pattern := fmt.Sprintf(`^LND-%d-[0-9]+$`, year)

	var maxSeq int
	if err := tx.QueryRowContext(ctx, `
		SELECT COALESCE(MAX(CAST(SUBSTRING(request_number FROM 10) AS INT)), 0)
		FROM lending_requests
		WHERE request_number ~ $1
	`, pattern).Scan(&maxSeq); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate request number"})
		return
	}
	requestNumber := fmt.Sprintf("%s%04d", prefix, maxSeq+1)

	var requestID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO lending_requests (
			request_number, requestor_id, entity_id, division_id, superior_id,
			request_date, requestor_name, requestor_email, requestor_username, superior_email, status
		)
		VALUES ($1, $2, $3, $4, $5, CURRENT_DATE, $6, $7, $8, $9, $10)
		RETURNING id
	`,
		requestNumber,
		userID,
		req.EntityID,
		req.DivisionID,
		req.SuperiorID,
		requestorName,
		requestorEmail,
		requestorUsername,
		superiorEmail,
		models.RequestStatusSubmitted,
	).Scan(&requestID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create lending request"})
		return
	}

	for _, item := range normalizedItems {
		var returnDateVal any
		if item.returnDate != nil {
			returnDateVal = *item.returnDate
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO lending_request_items (
				lending_request_id, document_id, request_type, document_category,
				request_purpose, other_purpose, return_date, item_status
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		`,
			requestID,
			item.documentID,
			item.requestType,
			item.documentCategory,
			item.requestPurpose,
			item.otherPurpose,
			returnDateVal,
			models.ItemStatusBooked,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create lending request item"})
			return
		}

		if item.documentCategory == models.CategorySertifikatAsli {
			if _, err := tx.ExecContext(ctx, `
				UPDATE documents
				SET is_available = FALSE
				WHERE id = $1
			`, item.documentID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to lock document availability"})
				return
			}
		}
	}

	notifTitle := "[Legal System] Document Request Pending Approval"
	notifMsg := fmt.Sprintf("Permohonan peminjaman %s dari %s (%d dokumen) menunggu persetujuan Anda.", requestNumber, requestorName, len(normalizedItems))
	if err := insertNotificationTx(ctx, tx, req.SuperiorID, requestID, notifTitle, notifMsg); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create notification"})
		return
	}

	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to commit lending request"})
		return
	}

	detail, err := h.fetchRequestDetail(ctx, requestID)
	if err == nil && h.EmailService != nil && h.Cfg != nil {
		requestorURL := fmt.Sprintf("%s/lending/%d", h.Cfg.AppFrontendURL, requestID)
		superiorURL := requestorURL
		if magicToken, tokenErr := utils.GenerateSuperiorApprovalToken(requestID, req.SuperiorID, superiorEmail, h.Cfg.JWTSecret); tokenErr == nil {
			superiorURL = fmt.Sprintf("%s/lending/%d?token=%s", h.Cfg.AppFrontendURL, requestID, url.QueryEscape(magicToken))
		}

		docRows := services.BuildEmailDocumentRows(detail.Items)

		// Email 1: Superior Magic Link Review
		h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
			ToEmail:       superiorEmail,
			RecipientName: superiorName,
			Subject:       "[Legal System] Document Request Pending Approval",
			Message:       fmt.Sprintf("A new document lending request (%s) has been submitted by %s and requires your review.", requestNumber, requestorName),
			RequestNumber: requestNumber,
			RequestorName: requestorName,
			CurrentStatus: models.RequestStatusSubmitted,
			Documents:     docRows,
			ActionURL:     superiorURL,
		})

		// Email 2: Requestor Submission Confirmation
		h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
			ToEmail:       requestorEmail,
			RecipientName: requestorName,
			Subject:       "[Legal System] Document Request Submitted",
			Message:       fmt.Sprintf("Your document lending request (%s) has been submitted successfully and is currently awaiting approval from %s.", requestNumber, superiorName),
			RequestNumber: requestNumber,
			RequestorName: requestorName,
			CurrentStatus: models.RequestStatusSubmitted,
			Documents:     docRows,
			ActionURL:     requestorURL,
		})
	}
	if err != nil {
		c.JSON(http.StatusCreated, gin.H{
			"message":        "Document lending submitted successfully.",
			"id":             requestID,
			"request_number": requestNumber,
			"status":         models.RequestStatusSubmitted,
		})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message": "Document lending submitted successfully.",
		"data":    detail,
	})
}

// ListRequests handles GET /api/lending-requests (all authenticated roles).
func (h *LendingHandler) ListRequests(c *gin.Context) {
	userID, role, ok := getCurrentUser(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	roleConditions := make([]string, 0)
	roleArgs := make([]any, 0)
	addRoleArg := func(v any) string {
		roleArgs = append(roleArgs, v)
		return fmt.Sprintf("$%d", len(roleArgs))
	}

	switch role {
	case models.RoleRequestor:
		roleConditions = append(roleConditions, "lr.requestor_id = "+addRoleArg(userID))
	case models.RoleSuperior:
		roleConditions = append(roleConditions, "lr.superior_id = "+addRoleArg(userID))
	case models.RoleCustody:
		roleConditions = append(roleConditions, "lr.status IN ('Pending Custody', 'Approved', 'Borrowed', 'Finished', 'Rejected')")
	default:
		c.JSON(http.StatusForbidden, gin.H{"error": "Forbidden: unrecognized role"})
		return
	}

	roleWhereClause := ""
	if len(roleConditions) > 0 {
		roleWhereClause = "WHERE " + strings.Join(roleConditions, " AND ")
	}

	ctx := c.Request.Context()

	var summary models.LendingListSummary
	summaryQuery := fmt.Sprintf(`
		SELECT
			COALESCE(COUNT(*) FILTER (WHERE lr.status IN ('Submitted', 'Pending Custody')), 0)::INT AS pending_approval,
			COALESCE(COUNT(*) FILTER (
				WHERE lr.status = 'Approved'
				   OR EXISTS (
					   SELECT 1 FROM lending_request_items lri_r
					   WHERE lri_r.lending_request_id = lr.id AND lri_r.item_status = 'Document Ready'
				   )
			), 0)::INT AS ready_for_pickup,
			COALESCE(COUNT(*) FILTER (WHERE lr.status = 'Borrowed'), 0)::INT AS borrowed,
			COALESCE(COUNT(*) FILTER (
				WHERE EXISTS (
					SELECT 1 FROM lending_request_items lri_nr
					WHERE lri_nr.lending_request_id = lr.id AND lri_nr.item_status = 'Not Returned'
				)
			), 0)::INT AS not_returned
		FROM lending_requests lr
		%s
	`, roleWhereClause)
	if err := h.DB.QueryRowContext(ctx, summaryQuery, roleArgs...).Scan(
		&summary.PendingApproval,
		&summary.ReadyForPickup,
		&summary.Borrowed,
		&summary.NotReturned,
	); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to compute lending summary"})
		return
	}

	conditions := append([]string(nil), roleConditions...)
	args := append([]any(nil), roleArgs...)
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}

	if statusFilter := strings.TrimSpace(c.Query("status")); statusFilter != "" {
		switch statusFilter {
		case "Pending Approval":
			conditions = append(conditions, "lr.status IN ('Submitted', 'Pending Custody')")
		case "Ready / Approved":
			conditions = append(conditions, `(lr.status = 'Approved' OR EXISTS (
				SELECT 1 FROM lending_request_items lri_r
				WHERE lri_r.lending_request_id = lr.id AND lri_r.item_status = 'Document Ready'
			))`)
		case models.ItemStatusNotReturned:
			conditions = append(conditions, `EXISTS (
				SELECT 1 FROM lending_request_items lri_nr
				WHERE lri_nr.lending_request_id = lr.id AND lri_nr.item_status = 'Not Returned'
			)`)
		default:
			conditions = append(conditions, "lr.status = "+addArg(statusFilter))
		}
	}

	if search := strings.TrimSpace(c.Query("search")); search != "" {
		if len(search) > 150 {
			search = search[:150]
		}
		p := addArg("%" + search + "%")
		conditions = append(conditions, fmt.Sprintf(`(
			lr.request_number ILIKE %s
			OR lr.requestor_name ILIKE %s
			OR lr.requestor_email ILIKE %s
			OR lr.superior_email ILIKE %s
			OR e.name ILIKE %s
			OR d.name ILIKE %s
		)`, p, p, p, p, p, p))
	}

	page := parsePositiveInt(c.DefaultQuery("page", "1"), 1, 100000)
	limit := parsePositiveInt(c.DefaultQuery("limit", "100"), 100, 100)
	offset := (page - 1) * limit

	whereClause := ""
	if len(conditions) > 0 {
		whereClause = "WHERE " + strings.Join(conditions, " AND ")
	}

	var total int
	countQuery := fmt.Sprintf(`
		SELECT COUNT(*)
		FROM lending_requests lr
		JOIN entities e ON e.id = lr.entity_id
		JOIN divisions d ON d.id = lr.division_id
		%s
	`, whereClause)
	if err := h.DB.QueryRowContext(ctx, countQuery, args...).Scan(&total); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to count lending requests"})
		return
	}

	limitArg := addArg(limit)
	offsetArg := addArg(offset)

	query := fmt.Sprintf(`
		SELECT
			lr.id,
			lr.request_number,
			e.name AS entity_name,
			lr.requestor_name,
			lr.requestor_email,
			d.name AS division_name,
			lr.request_date,
			lr.superior_email,
			COUNT(lri.id)::INT AS total_doc,
			lr.status,
			COALESCE(BOOL_OR(lri.item_status = 'Not Returned'), FALSE) AS has_not_returned,
			COALESCE(BOOL_OR(lri.item_status = 'Document Ready'), FALSE) AS has_document_ready,
			lr.updated_at
		FROM lending_requests lr
		JOIN entities e ON e.id = lr.entity_id
		JOIN divisions d ON d.id = lr.division_id
		LEFT JOIN lending_request_items lri ON lri.lending_request_id = lr.id
		%s
		GROUP BY lr.id, e.name, d.name
		ORDER BY lr.updated_at DESC, lr.id DESC
		LIMIT %s OFFSET %s
	`, whereClause, limitArg, offsetArg)

	rows, err := h.DB.QueryContext(ctx, query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch lending requests"})
		return
	}
	defer rows.Close()

	list := make([]models.LendingRequestListItem, 0)
	for rows.Next() {
		var row models.LendingRequestListItem
		var reqDate time.Time
		if err := rows.Scan(
			&row.ID,
			&row.RequestNumber,
			&row.EntityName,
			&row.RequestorName,
			&row.RequestorEmail,
			&row.DivisionName,
			&reqDate,
			&row.SuperiorEmail,
			&row.TotalDoc,
			&row.Status,
			&row.HasNotReturned,
			&row.HasDocumentReady,
			&row.UpdatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to scan lending request"})
			return
		}
		row.RequestDate = reqDate.Format("2006-01-02")
		list = append(list, row)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to read lending requests"})
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}

	c.JSON(http.StatusOK, gin.H{
		"data":    list,
		"summary": summary,
		"pagination": models.Pagination{
			Page:       page,
			Limit:      limit,
			Total:      total,
			TotalPages: totalPages,
		},
	})
}

// GetRequestDetail handles GET /api/lending-requests/:id.
func (h *LendingHandler) GetRequestDetail(c *gin.Context) {
	userID, role, ok := getCurrentUser(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	requestID, err := parseIDParam(c, "id")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid lending request id"})
		return
	}

	detail, err := h.fetchRequestDetail(c.Request.Context(), requestID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Lending request not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch lending request detail"})
		return
	}

	if !canAccessRequest(role, userID, detail.Header) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Anda tidak memiliki akses untuk melihat permohonan ini"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"data": detail})
}

// SuperiorAction handles POST /api/lending-requests/:id/superior-action (role: superior).
func (h *LendingHandler) SuperiorAction(c *gin.Context) {
	userID, _, ok := getCurrentUser(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	requestID, err := parseIDParam(c, "id")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid lending request id"})
		return
	}

	h.executeSuperiorAction(c, requestID, userID)
}

// GetSuperiorReview handles GET /api/superior-review/:id using a signed magic-link token.
func (h *LendingHandler) GetSuperiorReview(c *gin.Context) {
	requestID, err := parseIDParam(c, "id")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid lending request id"})
		return
	}

	tokenStr := extractApprovalToken(c)
	claims, err := utils.ParseSuperiorApprovalToken(tokenStr, h.Cfg.JWTSecret)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	if claims.RequestID != requestID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Approval token does not match this request"})
		return
	}

	ctx := c.Request.Context()
	detail, err := h.fetchRequestDetail(ctx, requestID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Lending request not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch lending request detail"})
		return
	}

	if detail.Header.SuperiorID != claims.SuperiorID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Approval token is no longer valid for this superior"})
		return
	}

	var superiorName, superiorEmail string
	if err := h.DB.QueryRowContext(ctx, `
		SELECT full_name, email
		FROM users
		WHERE id = $1
	`, claims.SuperiorID).Scan(&superiorName, &superiorEmail); err != nil {
		superiorName = claims.SuperiorEmail
		superiorEmail = detail.Header.SuperiorEmail
	}

	c.JSON(http.StatusOK, gin.H{
		"data": gin.H{
			"header":         detail.Header,
			"items":          detail.Items,
			"approvals":      detail.Approvals,
			"superior_name":  superiorName,
			"superior_email": superiorEmail,
		},
	})
}

// SubmitSuperiorReviewAction handles POST /api/superior-review/:id/action using a signed magic-link token.
func (h *LendingHandler) SubmitSuperiorReviewAction(c *gin.Context) {
	requestID, err := parseIDParam(c, "id")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid lending request id"})
		return
	}

	tokenStr := extractApprovalToken(c)
	claims, err := utils.ParseSuperiorApprovalToken(tokenStr, h.Cfg.JWTSecret)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	if claims.RequestID != requestID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Approval token does not match this request"})
		return
	}

	h.executeSuperiorAction(c, requestID, claims.SuperiorID)
}

func (h *LendingHandler) executeSuperiorAction(c *gin.Context, requestID, expectedSuperiorID int64) {
	var req models.ApprovalActionInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request payload"})
		return
	}

	action := strings.TrimSpace(req.Action)
	description := strings.TrimSpace(req.Description)
	if action != models.ApprovalActionApproved && action != models.ApprovalActionRejected && action != models.ApprovalActionCancelled {
		c.JSON(http.StatusBadRequest, gin.H{"error": "action must be 'Approved', 'Rejected', or 'Cancelled'"})
		return
	}
	if (action == models.ApprovalActionRejected || action == models.ApprovalActionCancelled) && description == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "description is required when rejecting or cancelling"})
		return
	}
	if len(description) > 1000 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "description must not exceed 1000 characters"})
		return
	}

	ctx := c.Request.Context()
	tx, err := h.DB.BeginTx(ctx, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to start database transaction"})
		return
	}
	defer func() {
		_ = tx.Rollback()
	}()

	var requestNumber, currentStatus string
	var superiorID, requestorID int64
	if err := tx.QueryRowContext(ctx, `
		SELECT request_number, status, superior_id, requestor_id
		FROM lending_requests
		WHERE id = $1
		FOR UPDATE
	`, requestID).Scan(&requestNumber, &currentStatus, &superiorID, &requestorID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Lending request not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load lending request"})
		return
	}

	if superiorID != expectedSuperiorID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Forbidden: you are not the assigned superior for this request"})
		return
	}
	if currentStatus != models.RequestStatusSubmitted {
		c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Cannot perform superior action while status is '%s'", currentStatus)})
		return
	}

	var approverName, approverEmail string
	if err := tx.QueryRowContext(ctx, `SELECT full_name, email FROM users WHERE id = $1`, expectedSuperiorID).Scan(&approverName, &approverEmail); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch approver profile"})
		return
	}

	var descPtr *string
	if description != "" {
		descPtr = &description
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO lending_approvals (
			lending_request_id, approver_id, approver_role, approver_name, approver_email, action, description
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
	`, requestID, expectedSuperiorID, models.RoleSuperior, approverName, approverEmail, action, descPtr); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to record approval log"})
		return
	}

	var newStatus string
	switch action {
	case models.ApprovalActionApproved:
		newStatus = models.RequestStatusPendingCustody
	case models.ApprovalActionRejected:
		newStatus = models.RequestStatusRejected
	case models.ApprovalActionCancelled:
		newStatus = models.RequestStatusCancelled
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE lending_requests
		SET status = $1
		WHERE id = $2
	`, newStatus, requestID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update lending request status"})
		return
	}

	var custodyUsers []custodyRecipient
	switch action {
	case models.ApprovalActionApproved:
		custodyUsers, err = getActiveCustodyUsersTx(ctx, tx)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to query custody users"})
			return
		}
		title := "[Legal System] Document Request Pending Custody Approval"
		msg := fmt.Sprintf("Permohonan %s telah disetujui atasan (%s) dan menunggu approval Custody.", requestNumber, approverName)
		for _, cu := range custodyUsers {
			if err := insertNotificationTx(ctx, tx, cu.ID, requestID, title, msg); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify custody team"})
				return
			}
		}
		reqTitle := "[Legal System] Document Request Approved by Superior"
		reqMsg := fmt.Sprintf("Permohonan %s telah disetujui oleh Atasan (%s) dan diteruskan ke Tim Custody.", requestNumber, approverName)
		if description != "" {
			reqMsg = fmt.Sprintf("%s Catatan: %s", reqMsg, description)
		}
		if err := insertNotificationTx(ctx, tx, requestorID, requestID, reqTitle, reqMsg); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
			return
		}
	case models.ApprovalActionRejected:
		if err := syncRequestDocumentsAvailabilityTx(ctx, tx, requestID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to release document availability"})
			return
		}
		title := "[Legal System] Document Request Rejected by Superior"
		msg := fmt.Sprintf("Permohonan %s ditolak oleh %s. Alasan: %s", requestNumber, approverName, description)
		if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
			return
		}
	case models.ApprovalActionCancelled:
		if err := syncRequestDocumentsAvailabilityTx(ctx, tx, requestID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to release document availability"})
			return
		}
		title := "[Legal System] Document Request Cancelled by Superior"
		msg := fmt.Sprintf("Permohonan %s dibatalkan oleh %s. Catatan: %s", requestNumber, approverName, description)
		if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
			return
		}
	}

	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to commit superior action"})
		return
	}

	if h.EmailService != nil && h.Cfg != nil {
		if detail, detailErr := h.fetchRequestDetail(ctx, requestID); detailErr == nil {
			actionURL := fmt.Sprintf("%s/lending/%d", h.Cfg.AppFrontendURL, requestID)
			docRows := services.BuildEmailDocumentRows(detail.Items)

			switch action {
			case models.ApprovalActionApproved:
				for _, cu := range custodyUsers {
					h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
						ToEmail:       cu.Email,
						RecipientName: cu.FullName,
						Subject:       "[Legal System] Document Request Pending Custody Approval",
						Message:       fmt.Sprintf("Document lending request %s has been approved by superior (%s) and now requires Custody approval.", requestNumber, approverName),
						RequestNumber: requestNumber,
						RequestorName: detail.Header.RequestorName,
						CurrentStatus: models.RequestStatusPendingCustody,
						Documents:     docRows,
						NotesTitle:    "Superior Notes",
						Notes:         description,
						ActionURL:     actionURL,
					})
				}
				h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
					ToEmail:       detail.Header.RequestorEmail,
					RecipientName: detail.Header.RequestorName,
					Subject:       "[Legal System] Document Request Approved by Superior",
					Message:       fmt.Sprintf("Your document lending request %s has been approved by your Superior (%s) and is now pending Custody approval.", requestNumber, approverName),
					RequestNumber: requestNumber,
					RequestorName: detail.Header.RequestorName,
					CurrentStatus: models.RequestStatusPendingCustody,
					Documents:     docRows,
					NotesTitle:    "Superior Notes",
					Notes:         description,
					ActionURL:     actionURL,
				})
			case models.ApprovalActionRejected:
				h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
					ToEmail:       detail.Header.RequestorEmail,
					RecipientName: detail.Header.RequestorName,
					Subject:       "[Legal System] Document Request Rejected by Superior",
					Message:       fmt.Sprintf("Your document lending request %s was rejected by %s.", requestNumber, approverName),
					RequestNumber: requestNumber,
					RequestorName: detail.Header.RequestorName,
					CurrentStatus: models.RequestStatusRejected,
					Documents:     docRows,
					Notes:         description,
					ActionURL:     actionURL,
				})
			case models.ApprovalActionCancelled:
				h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
					ToEmail:       detail.Header.RequestorEmail,
					RecipientName: detail.Header.RequestorName,
					Subject:       "[Legal System] Document Request Cancelled by Superior",
					Message:       fmt.Sprintf("Your document lending request %s was cancelled by %s.", requestNumber, approverName),
					RequestNumber: requestNumber,
					RequestorName: detail.Header.RequestorName,
					CurrentStatus: models.RequestStatusCancelled,
					Documents:     docRows,
					Notes:         description,
					ActionURL:     actionURL,
				})
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message":        fmt.Sprintf("Lending request %s successfully.", strings.ToLower(action)),
		"request_number": requestNumber,
		"status":         newStatus,
	})
}

// CustodyApproval handles POST /api/lending-requests/:id/custody-approval (role: custody).
func (h *LendingHandler) CustodyApproval(c *gin.Context) {
	userID, _, ok := getCurrentUser(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	requestID, err := parseIDParam(c, "id")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid lending request id"})
		return
	}

	var req models.ApprovalActionInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request payload"})
		return
	}

	action := strings.TrimSpace(req.Action)
	description := strings.TrimSpace(req.Description)
	if action != models.ApprovalActionApproved && action != models.ApprovalActionRejected && action != models.ApprovalActionCancelled {
		c.JSON(http.StatusBadRequest, gin.H{"error": "action must be 'Approved', 'Rejected', or 'Cancelled'"})
		return
	}
	if (action == models.ApprovalActionRejected || action == models.ApprovalActionCancelled) && description == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "description is required when rejecting or cancelling"})
		return
	}
	if len(description) > 1000 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "description must not exceed 1000 characters"})
		return
	}

	ctx := c.Request.Context()
	tx, err := h.DB.BeginTx(ctx, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to start database transaction"})
		return
	}
	defer func() {
		_ = tx.Rollback()
	}()

	var requestNumber, currentStatus string
	var requestorID int64
	if err := tx.QueryRowContext(ctx, `
		SELECT request_number, status, requestor_id
		FROM lending_requests
		WHERE id = $1
		FOR UPDATE
	`, requestID).Scan(&requestNumber, &currentStatus, &requestorID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Lending request not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load lending request"})
		return
	}

	if currentStatus != models.RequestStatusPendingCustody {
		c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Cannot perform custody approval while status is '%s'", currentStatus)})
		return
	}

	var approverName, approverEmail string
	if err := tx.QueryRowContext(ctx, `SELECT full_name, email FROM users WHERE id = $1`, userID).Scan(&approverName, &approverEmail); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch custody profile"})
		return
	}

	var descPtr *string
	if description != "" {
		descPtr = &description
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO lending_approvals (
			lending_request_id, approver_id, approver_role, approver_name, approver_email, action, description
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
	`, requestID, userID, models.RoleCustody, approverName, approverEmail, action, descPtr); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to record approval log"})
		return
	}

	newStatus := models.RequestStatusApproved
	title := "[Legal System] Document Request Approved by Custody"
	msg := fmt.Sprintf("Permohonan %s telah disetujui oleh Tim Custody dan siap diproses.", requestNumber)
	if description != "" {
		msg = fmt.Sprintf("%s Catatan: %s", msg, description)
	}
	switch action {
	case models.ApprovalActionRejected:
		newStatus = models.RequestStatusRejected
		title = "[Legal System] Document Request Rejected by Custody"
		msg = fmt.Sprintf("Permohonan %s ditolak oleh Tim Custody. Alasan: %s", requestNumber, description)
	case models.ApprovalActionCancelled:
		newStatus = models.RequestStatusCancelled
		title = "[Legal System] Document Request Cancelled by Custody"
		msg = fmt.Sprintf("Permohonan %s dibatalkan oleh Tim Custody. Alasan: %s", requestNumber, description)
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE lending_requests
		SET status = $1
		WHERE id = $2
	`, newStatus, requestID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update lending request status"})
		return
	}

	if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
		return
	}

	if action == models.ApprovalActionRejected || action == models.ApprovalActionCancelled {
		if err := syncRequestDocumentsAvailabilityTx(ctx, tx, requestID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to release document availability"})
			return
		}
	}

	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to commit custody approval"})
		return
	}

	if h.EmailService != nil && h.Cfg != nil {
		if detail, detailErr := h.fetchRequestDetail(ctx, requestID); detailErr == nil {
			actionURL := fmt.Sprintf("%s/lending/%d", h.Cfg.AppFrontendURL, requestID)
			docRows := services.BuildEmailDocumentRows(detail.Items)
			switch action {
			case models.ApprovalActionApproved:
				h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
					ToEmail:       detail.Header.RequestorEmail,
					RecipientName: detail.Header.RequestorName,
					Subject:       "[Legal System] Document Request Approved by Custody",
					Message:       fmt.Sprintf("Your document lending request %s has been approved by Custody (%s) and is now being prepared.", requestNumber, approverName),
					RequestNumber: requestNumber,
					RequestorName: detail.Header.RequestorName,
					CurrentStatus: models.RequestStatusApproved,
					Documents:     docRows,
					NotesTitle:    "Custody Notes",
					Notes:         description,
					ActionURL:     actionURL,
				})
			case models.ApprovalActionRejected:
				h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
					ToEmail:       detail.Header.RequestorEmail,
					RecipientName: detail.Header.RequestorName,
					Subject:       "[Legal System] Document Request Rejected by Custody",
					Message:       fmt.Sprintf("Your document lending request %s was rejected by Custody (%s).", requestNumber, approverName),
					RequestNumber: requestNumber,
					RequestorName: detail.Header.RequestorName,
					CurrentStatus: models.RequestStatusRejected,
					Documents:     docRows,
					Notes:         description,
					ActionURL:     actionURL,
				})
			case models.ApprovalActionCancelled:
				h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
					ToEmail:       detail.Header.RequestorEmail,
					RecipientName: detail.Header.RequestorName,
					Subject:       "[Legal System] Document Request Cancelled by Custody",
					Message:       fmt.Sprintf("Your document lending request %s was cancelled by Custody (%s).", requestNumber, approverName),
					RequestNumber: requestNumber,
					RequestorName: detail.Header.RequestorName,
					CurrentStatus: models.RequestStatusCancelled,
					Documents:     docRows,
					Notes:         description,
					ActionURL:     actionURL,
				})
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message":        fmt.Sprintf("Lending request %s by custody.", strings.ToLower(action)),
		"request_number": requestNumber,
		"status":         newStatus,
	})
}

// UpdateItemsStatus handles PUT /api/lending-requests/:id/items-status (role: custody).
func (h *LendingHandler) UpdateItemsStatus(c *gin.Context) {
	requestID, err := parseIDParam(c, "id")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid lending request id"})
		return
	}

	var req models.UpdateItemsStatusInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request payload"})
		return
	}

	if len(req.Items) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "At least one item status update is required"})
		return
	}

	for i, item := range req.Items {
		if item.ItemID <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].item_id is required", i)})
			return
		}
		status := strings.TrimSpace(item.ItemStatus)
		if _, valid := validCustodyItemStatuses[status]; !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("items[%d].item_status must be one of 'Document Ready', 'Borrowed', 'Returned', 'Not Returned'", i)})
			return
		}
	}

	ctx := c.Request.Context()
	tx, err := h.DB.BeginTx(ctx, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to start database transaction"})
		return
	}
	defer func() {
		_ = tx.Rollback()
	}()

	var requestNumber, currentStatus string
	var requestorID int64
	if err := tx.QueryRowContext(ctx, `
		SELECT request_number, status, requestor_id
		FROM lending_requests
		WHERE id = $1
		FOR UPDATE
	`, requestID).Scan(&requestNumber, &currentStatus, &requestorID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Lending request not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load lending request"})
		return
	}

	if currentStatus != models.RequestStatusApproved && currentStatus != models.RequestStatusBorrowed {
		c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Cannot update item statuses while header status is '%s'", currentStatus)})
		return
	}

	changedItemIDs := make(map[int64]bool)
	changedStatuses := make(map[string]bool)
	partialReturnedItems := make([]struct {
		DocName string
		CertNo  string
	}, 0)
	touchedDocIDs := make(map[int64]bool)

	for _, item := range req.Items {
		newItemStatus := strings.TrimSpace(item.ItemStatus)

		var docID int64
		var docName, certNo, currentItemStatus string
		if err := tx.QueryRowContext(ctx, `
			SELECT d.id, d.document_name, d.certificate_no, lri.item_status
			FROM lending_request_items lri
			JOIN documents d ON d.id = lri.document_id
			WHERE lri.id = $1 AND lri.lending_request_id = $2
			FOR UPDATE OF lri
		`, item.ItemID, requestID).Scan(&docID, &docName, &certNo, &currentItemStatus); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				c.JSON(http.StatusNotFound, gin.H{"error": fmt.Sprintf("Item %d not found in lending request %d", item.ItemID, requestID)})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load lending request item"})
			return
		}

		// Skip unchanged items so saving without edits never sends duplicate notifications/emails.
		if currentItemStatus == newItemStatus {
			continue
		}

		switch newItemStatus {
		case models.ItemStatusDocumentReady:
			if _, err := tx.ExecContext(ctx, `
				UPDATE lending_request_items
				SET item_status = $1
				WHERE id = $2 AND lending_request_id = $3
			`, newItemStatus, item.ItemID, requestID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update item status"})
				return
			}
			title := "[Legal System] Document Ready for Pickup"
			msg := fmt.Sprintf("Dokumen %s (No. Sertifikat: %s) pada permohonan %s sudah siap diambil.", docName, certNo, requestNumber)
			if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
				return
			}
		case models.ItemStatusBorrowed:
			if _, err := tx.ExecContext(ctx, `
				UPDATE lending_request_items
				SET item_status = $1,
				    received_date = COALESCE(received_date, CURRENT_DATE)
				WHERE id = $2 AND lending_request_id = $3
			`, newItemStatus, item.ItemID, requestID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update item status"})
				return
			}
			title := "[Legal System] Document Status Updated: Borrowed"
			msg := fmt.Sprintf("Dokumen %s (No. Sertifikat: %s) pada permohonan %s kini berstatus Borrowed.", docName, certNo, requestNumber)
			if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
				return
			}
		case models.ItemStatusReturned:
			if _, err := tx.ExecContext(ctx, `
				UPDATE lending_request_items
				SET item_status = $1,
				    actual_return_date = CURRENT_DATE
				WHERE id = $2 AND lending_request_id = $3
			`, newItemStatus, item.ItemID, requestID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update item status"})
				return
			}
			partialReturnedItems = append(partialReturnedItems, struct {
				DocName string
				CertNo  string
			}{DocName: docName, CertNo: certNo})
		case models.ItemStatusNotReturned:
			if _, err := tx.ExecContext(ctx, `
				UPDATE lending_request_items
				SET item_status = $1
				WHERE id = $2 AND lending_request_id = $3
			`, newItemStatus, item.ItemID, requestID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update item status"})
				return
			}
			title := "[Legal System] Document Return Reminder (Not Returned)"
			msg := fmt.Sprintf("Pengingat: dokumen %s (No. Sertifikat: %s) pada permohonan %s ditandai belum dikembalikan (Not Returned).", docName, certNo, requestNumber)
			if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
				return
			}
		}

		changedItemIDs[item.ItemID] = true
		changedStatuses[newItemStatus] = true
		touchedDocIDs[docID] = true
	}

	for docID := range touchedDocIDs {
		if err := syncDocumentAvailabilityTx(ctx, tx, docID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to synchronize document availability"})
			return
		}
	}

	// Recompute header status across all items in this request.
	rows, err := tx.QueryContext(ctx, `
		SELECT item_status
		FROM lending_request_items
		WHERE lending_request_id = $1
	`, requestID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to evaluate lending request items"})
		return
	}

	totalItems := 0
	returnedCount := 0
	hasBorrowedOrNotReturned := false
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			_ = rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to scan item status"})
			return
		}
		totalItems++
		if s == models.ItemStatusReturned {
			returnedCount++
		}
		if s == models.ItemStatusBorrowed || s == models.ItemStatusNotReturned {
			hasBorrowedOrNotReturned = true
		}
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to read item statuses"})
		return
	}
	_ = rows.Close()

	newHeaderStatus := models.RequestStatusApproved
	if totalItems > 0 && returnedCount == totalItems {
		newHeaderStatus = models.RequestStatusFinished
	} else if hasBorrowedOrNotReturned {
		newHeaderStatus = models.RequestStatusBorrowed
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE lending_requests
		SET status = $1
		WHERE id = $2
	`, newHeaderStatus, requestID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to synchronize header status"})
		return
	}

	if newHeaderStatus == models.RequestStatusFinished && currentStatus != models.RequestStatusFinished {
		title := "[Legal System] Document Lending Finished"
		msg := fmt.Sprintf("Seluruh dokumen pada permohonan %s telah dikembalikan. Status permohonan selesai (Finished).", requestNumber)
		if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
			return
		}
	} else {
		for _, ret := range partialReturnedItems {
			title := "[Legal System] Document Returned Confirmation"
			msg := fmt.Sprintf("Dokumen %s (No. Sertifikat: %s) pada permohonan %s telah dikembalikan ke Custody.", ret.DocName, ret.CertNo, requestNumber)
			if err := insertNotificationTx(ctx, tx, requestorID, requestID, title, msg); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to notify requestor"})
				return
			}
		}
	}

	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to commit item status updates"})
		return
	}

	detail, err := h.fetchRequestDetail(ctx, requestID)
	if err == nil && h.EmailService != nil && h.Cfg != nil && len(changedItemIDs) > 0 {
		actionURL := fmt.Sprintf("%s/lending/%d", h.Cfg.AppFrontendURL, requestID)
		changedItems := filterDetailItemsByID(detail.Items, changedItemIDs)

		if newHeaderStatus == models.RequestStatusFinished && currentStatus != models.RequestStatusFinished {
			h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
				ToEmail:        detail.Header.RequestorEmail,
				RecipientName:  detail.Header.RequestorName,
				Subject:        "[Legal System] Document Lending Finished",
				Message:        fmt.Sprintf("All borrowed documents for request %s have been returned. This lending request is now marked as Finished.", requestNumber),
				RequestNumber:  requestNumber,
				RequestorName:  detail.Header.RequestorName,
				CurrentStatus:  models.RequestStatusFinished,
				Documents:      services.BuildEmailDocumentRows(detail.Items),
				ShowItemStatus: true,
				ActionURL:      actionURL,
			})
		} else if len(changedStatuses) > 1 {
			h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
				ToEmail:        detail.Header.RequestorEmail,
				RecipientName:  detail.Header.RequestorName,
				Subject:        "[Legal System] Document Status Updated",
				Message:        fmt.Sprintf("Custody has updated the status of %d document(s) in your request %s. Please review the latest document statuses below.", len(changedItems), requestNumber),
				RequestNumber:  requestNumber,
				RequestorName:  detail.Header.RequestorName,
				CurrentStatus:  newHeaderStatus,
				Documents:      services.BuildEmailDocumentRows(changedItems),
				ShowItemStatus: true,
				ActionURL:      actionURL,
			})
		} else {
			var singleStatus string
			for s := range changedStatuses {
				singleStatus = s
			}

			var subject, message string
			switch singleStatus {
			case models.ItemStatusDocumentReady:
				subject = "[Legal System] Document Ready for Pickup"
				message = fmt.Sprintf("Your requested document(s) for %s are ready for pickup. Please confirm receipt in LendCore when you receive them.", requestNumber)
			case models.ItemStatusBorrowed:
				subject = "[Legal System] Document Status Updated: Borrowed"
				message = fmt.Sprintf("Custody has marked the following document(s) in request %s as Borrowed.", requestNumber)
			case models.ItemStatusReturned:
				subject = "[Legal System] Document Returned Confirmation"
				message = fmt.Sprintf("Thank you. Custody has confirmed the return of the following document(s) for request %s.", requestNumber)
			case models.ItemStatusNotReturned:
				subject = "[Legal System] Document Return Reminder (Not Returned)"
				message = fmt.Sprintf("Reminder: the following document(s) for request %s have been marked as Not Returned. Please return them to Custody promptly.", requestNumber)
			}

			if subject != "" {
				h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
					ToEmail:        detail.Header.RequestorEmail,
					RecipientName:  detail.Header.RequestorName,
					Subject:        subject,
					Message:        message,
					RequestNumber:  requestNumber,
					RequestorName:  detail.Header.RequestorName,
					CurrentStatus:  newHeaderStatus,
					Documents:      services.BuildEmailDocumentRows(changedItems),
					ShowItemStatus: true,
					ActionURL:      actionURL,
				})
			}
		}
	}
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"message": "Item statuses updated successfully.",
			"status":  newHeaderStatus,
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "Item statuses updated successfully.",
		"status":  newHeaderStatus,
		"data":    detail,
	})
}

// ReceiveItem handles POST /api/lending-requests/:id/items/:itemId/receive (role: requestor).
func (h *LendingHandler) ReceiveItem(c *gin.Context) {
	userID, _, ok := getCurrentUser(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	requestID, err := parseIDParam(c, "id")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid lending request id"})
		return
	}

	itemID, err := parseIDParam(c, "itemId")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid item id"})
		return
	}

	ctx := c.Request.Context()
	tx, err := h.DB.BeginTx(ctx, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to start database transaction"})
		return
	}
	defer func() {
		_ = tx.Rollback()
	}()

	var requestNumber, currentStatus string
	var requestorID int64
	if err := tx.QueryRowContext(ctx, `
		SELECT request_number, status, requestor_id
		FROM lending_requests
		WHERE id = $1
		FOR UPDATE
	`, requestID).Scan(&requestNumber, &currentStatus, &requestorID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Lending request not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load lending request"})
		return
	}

	if requestorID != userID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Anda tidak memiliki akses untuk menerima dokumen pada permohonan ini"})
		return
	}
	if currentStatus != models.RequestStatusApproved && currentStatus != models.RequestStatusBorrowed {
		c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Cannot receive document while header status is '%s'", currentStatus)})
		return
	}

	var currentItemStatus string
	if err := tx.QueryRowContext(ctx, `
		SELECT item_status
		FROM lending_request_items
		WHERE id = $1 AND lending_request_id = $2
		FOR UPDATE
	`, itemID, requestID).Scan(&currentItemStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Lending request item not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load lending request item"})
		return
	}

	if currentItemStatus != models.ItemStatusDocumentReady && currentItemStatus != models.ItemStatusBooked {
		c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Cannot receive item while item_status is '%s'", currentItemStatus)})
		return
	}

	var receivedDate time.Time
	if err := tx.QueryRowContext(ctx, `
		UPDATE lending_request_items
		SET item_status = $1,
		    received_date = CURRENT_DATE
		WHERE id = $2 AND lending_request_id = $3
		RETURNING received_date
	`, models.ItemStatusBorrowed, itemID, requestID).Scan(&receivedDate); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update item status"})
		return
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE lending_requests
		SET status = $1
		WHERE id = $2
	`, models.RequestStatusBorrowed, requestID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update header status"})
		return
	}

	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to commit receipt confirmation"})
		return
	}

	if h.EmailService != nil && h.Cfg != nil {
		if detail, detailErr := h.fetchRequestDetail(ctx, requestID); detailErr == nil {
			receivedItems := filterDetailItemsByID(detail.Items, map[int64]bool{itemID: true})
			receivedDateFormatted := receivedDate.Format("02/01/2006")
			actionURL := fmt.Sprintf("%s/lending/%d", h.Cfg.AppFrontendURL, requestID)

			returnReminder := "No return date is required for Fotocopy documents."
			if len(receivedItems) > 0 && receivedItems[0].DocumentCategory == models.CategorySertifikatAsli && receivedItems[0].ReturnDate != nil {
				if parsedRet, parseErr := time.Parse("2006-01-02", strings.TrimSpace(*receivedItems[0].ReturnDate)); parseErr == nil {
					returnReminder = fmt.Sprintf("Please return the original certificate on or before %s.", parsedRet.Format("02/01/2006"))
				}
			}

			h.EmailService.SendLendingNotificationAsync(services.LendingEmailPayload{
				ToEmail:        detail.Header.RequestorEmail,
				RecipientName:  detail.Header.RequestorName,
				Subject:        "[Legal System] Document Received Confirmation",
				Message:        fmt.Sprintf("You have confirmed receipt of the document below for request %s on %s. %s", requestNumber, receivedDateFormatted, returnReminder),
				RequestNumber:  requestNumber,
				RequestorName:  detail.Header.RequestorName,
				CurrentStatus:  models.RequestStatusBorrowed,
				Documents:      services.BuildEmailDocumentRows(receivedItems),
				ShowItemStatus: true,
				ActionURL:      actionURL,
			})
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message":        "Document received successfully.",
		"request_number": requestNumber,
		"item_id":        itemID,
		"item_status":    models.ItemStatusBorrowed,
		"received_date":  receivedDate.Format("2006-01-02"),
		"status":         models.RequestStatusBorrowed,
	})
}

func (h *LendingHandler) fetchRequestDetail(ctx context.Context, requestID int64) (*models.LendingRequestDetailResponse, error) {
	var header models.LendingRequestDetailHeader
	var reqDate time.Time
	if err := h.DB.QueryRowContext(ctx, `
		SELECT
			lr.id,
			lr.request_number,
			lr.requestor_id,
			lr.entity_id,
			e.name AS entity_name,
			lr.division_id,
			d.name AS division_name,
			lr.superior_id,
			lr.request_date,
			lr.requestor_name,
			lr.requestor_email,
			lr.requestor_username,
			lr.superior_email,
			lr.status,
			lr.created_at,
			lr.updated_at
		FROM lending_requests lr
		JOIN entities e ON e.id = lr.entity_id
		JOIN divisions d ON d.id = lr.division_id
		WHERE lr.id = $1
	`, requestID).Scan(
		&header.ID,
		&header.RequestNumber,
		&header.RequestorID,
		&header.EntityID,
		&header.EntityName,
		&header.DivisionID,
		&header.DivisionName,
		&header.SuperiorID,
		&reqDate,
		&header.RequestorName,
		&header.RequestorEmail,
		&header.RequestorUsername,
		&header.SuperiorEmail,
		&header.Status,
		&header.CreatedAt,
		&header.UpdatedAt,
	); err != nil {
		return nil, err
	}
	header.RequestDate = reqDate.Format("2006-01-02")

	itemRows, err := h.DB.QueryContext(ctx, `
		SELECT
			lri.id,
			lri.lending_request_id,
			lri.document_id,
			doc.certificate_no,
			doc.desa,
			doc.document_name,
			doc.company_name,
			doc.is_available,
			lri.request_type,
			lri.document_category,
			lri.request_purpose,
			lri.other_purpose,
			lri.return_date,
			lri.received_date,
			lri.actual_return_date,
			lri.item_status,
			lri.created_at,
			lri.updated_at
		FROM lending_request_items lri
		JOIN documents doc ON doc.id = lri.document_id
		WHERE lri.lending_request_id = $1
		ORDER BY lri.id ASC
	`, requestID)
	if err != nil {
		return nil, err
	}
	defer itemRows.Close()

	items := make([]models.LendingRequestItemDetail, 0)
	for itemRows.Next() {
		var item models.LendingRequestItemDetail
		var retDate, recDate, actDate sql.NullTime
		if err := itemRows.Scan(
			&item.ID,
			&item.LendingRequestID,
			&item.DocumentID,
			&item.CertificateNo,
			&item.Desa,
			&item.DocumentName,
			&item.CompanyName,
			&item.IsAvailable,
			&item.RequestType,
			&item.DocumentCategory,
			&item.RequestPurpose,
			&item.OtherPurpose,
			&retDate,
			&recDate,
			&actDate,
			&item.ItemStatus,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		item.ReturnDate = formatNullDate(retDate)
		item.ReceivedDate = formatNullDate(recDate)
		item.ActualReturnDate = formatNullDate(actDate)
		items = append(items, item)
	}
	if err := itemRows.Err(); err != nil {
		return nil, err
	}

	approvalRows, err := h.DB.QueryContext(ctx, `
		SELECT
			id,
			lending_request_id,
			approver_id,
			approver_role,
			approver_name,
			approver_email,
			action,
			description,
			approval_date
		FROM lending_approvals
		WHERE lending_request_id = $1
		ORDER BY approval_date ASC, id ASC
	`, requestID)
	if err != nil {
		return nil, err
	}
	defer approvalRows.Close()

	approvals := make([]models.LendingApproval, 0)
	for approvalRows.Next() {
		var ap models.LendingApproval
		if err := approvalRows.Scan(
			&ap.ID,
			&ap.LendingRequestID,
			&ap.ApproverID,
			&ap.ApproverRole,
			&ap.ApproverName,
			&ap.ApproverEmail,
			&ap.Action,
			&ap.Description,
			&ap.ApprovalDate,
		); err != nil {
			return nil, err
		}
		approvals = append(approvals, ap)
	}
	if err := approvalRows.Err(); err != nil {
		return nil, err
	}

	return &models.LendingRequestDetailResponse{
		Header:    header,
		Items:     items,
		Approvals: approvals,
	}, nil
}

func canAccessRequest(role string, userID int64, header models.LendingRequestDetailHeader) bool {
	switch role {
	case models.RoleRequestor:
		return header.RequestorID == userID
	case models.RoleSuperior:
		return header.SuperiorID == userID
	case models.RoleCustody:
		switch header.Status {
		case models.RequestStatusPendingCustody,
			models.RequestStatusApproved,
			models.RequestStatusBorrowed,
			models.RequestStatusFinished,
			models.RequestStatusRejected:
			return true
		default:
			return false
		}
	default:
		return false
	}
}

func getCurrentUser(c *gin.Context) (int64, string, bool) {
	idVal, okID := c.Get(middleware.ContextUserID)
	roleVal, okRole := c.Get(middleware.ContextRole)
	if !okID || !okRole {
		return 0, "", false
	}
	userID, okIDType := idVal.(int64)
	role, okRoleType := roleVal.(string)
	if !okIDType || !okRoleType {
		return 0, "", false
	}
	return userID, role, true
}

func parseIDParam(c *gin.Context, name string) (int64, error) {
	raw := strings.TrimSpace(c.Param(name))
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return 0, errors.New("invalid id")
	}
	return id, nil
}

func formatNullDate(nt sql.NullTime) *string {
	if !nt.Valid {
		return nil
	}
	s := nt.Time.Format("2006-01-02")
	return &s
}

func insertNotificationTx(ctx context.Context, tx *sql.Tx, userID, lendingRequestID int64, title, message string) error {
	_, err := tx.ExecContext(ctx, `
		INSERT INTO notifications (user_id, lending_request_id, title, message, is_read)
		VALUES ($1, $2, $3, $4, FALSE)
	`, userID, lendingRequestID, title, message)
	return err
}

type custodyRecipient struct {
	ID       int64
	FullName string
	Email    string
}

func getActiveCustodyUsersTx(ctx context.Context, tx *sql.Tx) ([]custodyRecipient, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT id, full_name, email
		FROM users
		WHERE role = $1 AND is_active = TRUE
	`, models.RoleCustody)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	recipients := make([]custodyRecipient, 0)
	for rows.Next() {
		var r custodyRecipient
		if err := rows.Scan(&r.ID, &r.FullName, &r.Email); err != nil {
			return nil, err
		}
		recipients = append(recipients, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return recipients, nil
}

func extractApprovalToken(c *gin.Context) string {
	if headerToken := strings.TrimSpace(c.GetHeader("X-Approval-Token")); headerToken != "" {
		return headerToken
	}
	return strings.TrimSpace(c.Query("token"))
}

func filterDetailItemsByID(items []models.LendingRequestItemDetail, allowed map[int64]bool) []models.LendingRequestItemDetail {
	filtered := make([]models.LendingRequestItemDetail, 0, len(allowed))
	for _, item := range items {
		if allowed[item.ID] {
			filtered = append(filtered, item)
		}
	}
	return filtered
}

func currentJakartaDateString() string {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return time.Now().In(loc).Format("2006-01-02")
}

func syncDocumentAvailabilityTx(ctx context.Context, tx *sql.Tx, documentID int64) error {
	_, err := tx.ExecContext(ctx, `
		UPDATE documents
		SET is_available = NOT EXISTS (
			SELECT 1
			FROM lending_request_items lri
			JOIN lending_requests lr ON lr.id = lri.lending_request_id
			WHERE lri.document_id = $1
			  AND lri.document_category = $2
			  AND lr.status NOT IN ('Rejected', 'Cancelled', 'Finished')
			  AND lri.item_status IN ('Booked', 'Document Ready', 'Borrowed', 'Not Returned')
		)
		WHERE id = $1
	`, documentID, models.CategorySertifikatAsli)
	return err
}

func syncRequestDocumentsAvailabilityTx(ctx context.Context, tx *sql.Tx, requestID int64) error {
	rows, err := tx.QueryContext(ctx, `
		SELECT DISTINCT document_id
		FROM lending_request_items
		WHERE lending_request_id = $1
	`, requestID)
	if err != nil {
		return err
	}

	var docIDs []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return err
		}
		docIDs = append(docIDs, id)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return err
	}
	_ = rows.Close()

	for _, docID := range docIDs {
		if err := syncDocumentAvailabilityTx(ctx, tx, docID); err != nil {
			return err
		}
	}
	return nil
}
