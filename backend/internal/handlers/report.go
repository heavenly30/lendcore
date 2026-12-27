package handlers

import (
	"database/sql"
	"fmt"
	"math"
	"net/http"
	"strings"

	"lendcore-backend/internal/models"

	"github.com/gin-gonic/gin"
)

// ReportHandler handles lending report endpoints.
type ReportHandler struct {
	DB *sql.DB
}

// NewReportHandler constructs a new ReportHandler.
func NewReportHandler(db *sql.DB) *ReportHandler {
	return &ReportHandler{DB: db}
}

// GetLendingReport handles GET /api/reports/lending?search=&page=1&limit=100 with role-based filtering.
func (h *ReportHandler) GetLendingReport(c *gin.Context) {
	userID, role, ok := getCurrentUser(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	conditions := make([]string, 0)
	args := make([]any, 0)
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}

	switch role {
	case models.RoleRequestor:
		conditions = append(conditions, "lr.requestor_id = "+addArg(userID))
	case models.RoleSuperior:
		conditions = append(conditions, "lr.superior_id = "+addArg(userID))
	case models.RoleCustody:
		// Custody can inspect all lending report rows.
	default:
		c.JSON(http.StatusForbidden, gin.H{"error": "Forbidden: unrecognized role"})
		return
	}

	if search := strings.TrimSpace(c.Query("search")); search != "" {
		if len(search) > 150 {
			search = search[:150]
		}
		p := addArg("%" + search + "%")
		conditions = append(conditions, fmt.Sprintf(`(
			doc.certificate_no ILIKE %s
			OR doc.desa ILIKE %s
			OR doc.document_name ILIKE %s
			OR doc.company_name ILIKE %s
			OR lr.requestor_name ILIKE %s
			OR lr.request_number ILIKE %s
			OR lri.request_purpose ILIKE %s
			OR COALESCE(lri.other_purpose, '') ILIKE %s
			OR e.name ILIKE %s
			OR d.name ILIKE %s
		)`, p, p, p, p, p, p, p, p, p, p))
	}

	page := parsePositiveInt(c.DefaultQuery("page", "1"), 1, 100000)
	limit := parsePositiveInt(c.DefaultQuery("limit", "100"), 100, 100)
	offset := (page - 1) * limit

	whereClause := ""
	if len(conditions) > 0 {
		whereClause = "WHERE " + strings.Join(conditions, " AND ")
	}

	ctx := c.Request.Context()

	var total int
	countQuery := fmt.Sprintf(`
		SELECT COUNT(*)
		FROM lending_request_items lri
		JOIN lending_requests lr ON lr.id = lri.lending_request_id
		JOIN documents doc ON doc.id = lri.document_id
		JOIN entities e ON e.id = lr.entity_id
		JOIN divisions d ON d.id = lr.division_id
		%s
	`, whereClause)
	if err := h.DB.QueryRowContext(ctx, countQuery, args...).Scan(&total); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to count lending report rows"})
		return
	}

	limitArg := addArg(limit)
	offsetArg := addArg(offset)

	query := fmt.Sprintf(`
		SELECT
			lri.id,
			lri.lending_request_id,
			lr.request_number,
			doc.certificate_no,
			doc.desa,
			doc.document_name,
			doc.company_name,
			lr.requestor_name,
			lri.request_purpose,
			lri.other_purpose,
			lri.received_date,
			lri.return_date,
			lri.actual_return_date,
			lri.item_status,
			lr.status AS request_status,
			e.name AS entity_name,
			d.name AS division_name
		FROM lending_request_items lri
		JOIN lending_requests lr ON lr.id = lri.lending_request_id
		JOIN documents doc ON doc.id = lri.document_id
		JOIN entities e ON e.id = lr.entity_id
		JOIN divisions d ON d.id = lr.division_id
		%s
		ORDER BY lri.updated_at DESC, lri.id DESC
		LIMIT %s OFFSET %s
	`, whereClause, limitArg, offsetArg)

	rows, err := h.DB.QueryContext(ctx, query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch lending report"})
		return
	}
	defer rows.Close()

	report := make([]models.LendingReportRow, 0)
	for rows.Next() {
		var row models.LendingReportRow
		var recDate, retDate, actDate sql.NullTime
		if err := rows.Scan(
			&row.ID,
			&row.LendingRequestID,
			&row.RequestNumber,
			&row.CertificateNo,
			&row.Desa,
			&row.DocumentName,
			&row.CompanyName,
			&row.RequestorName,
			&row.RequestPurpose,
			&row.OtherPurpose,
			&recDate,
			&retDate,
			&actDate,
			&row.ItemStatus,
			&row.RequestStatus,
			&row.EntityName,
			&row.DivisionName,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to scan lending report row"})
			return
		}
		row.ReceivedDate = formatNullDate(recDate)
		row.ReturnDate = formatNullDate(retDate)
		row.ActualReturnDate = formatNullDate(actDate)
		report = append(report, row)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to read lending report"})
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}

	c.JSON(http.StatusOK, gin.H{
		"data": report,
		"pagination": models.Pagination{
			Page:       page,
			Limit:      limit,
			Total:      total,
			TotalPages: totalPages,
		},
	})
}
