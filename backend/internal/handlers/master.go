package handlers

import (
	"database/sql"
	"math"
	"net/http"
	"strconv"
	"strings"

	"lendcore-backend/internal/models"

	"github.com/gin-gonic/gin"
)

// MasterHandler handles master data and document search endpoints.
type MasterHandler struct {
	DB *sql.DB
}

// NewMasterHandler constructs a new MasterHandler.
func NewMasterHandler(db *sql.DB) *MasterHandler {
	return &MasterHandler{DB: db}
}

// GetEntities handles GET /api/master/entities.
func (h *MasterHandler) GetEntities(c *gin.Context) {
	const query = `
		SELECT id, name, created_at
		FROM entities
		ORDER BY name ASC
	`

	rows, err := h.DB.QueryContext(c.Request.Context(), query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to fetch entities",
		})
		return
	}
	defer rows.Close()

	entities := make([]models.Entity, 0)
	for rows.Next() {
		var entity models.Entity
		if err := rows.Scan(&entity.ID, &entity.Name, &entity.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to scan entity row",
			})
			return
		}
		entities = append(entities, entity)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to read entities",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data": entities,
	})
}

// GetDivisions handles GET /api/master/divisions.
func (h *MasterHandler) GetDivisions(c *gin.Context) {
	const query = `
		SELECT id, name, created_at
		FROM divisions
		ORDER BY name ASC
	`

	rows, err := h.DB.QueryContext(c.Request.Context(), query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to fetch divisions",
		})
		return
	}
	defer rows.Close()

	divisions := make([]models.Division, 0)
	for rows.Next() {
		var division models.Division
		if err := rows.Scan(&division.ID, &division.Name, &division.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to scan division row",
			})
			return
		}
		divisions = append(divisions, division)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to read divisions",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data": divisions,
	})
}

// GetSuperiors handles GET /api/master/superiors (users with role = 'superior').
func (h *MasterHandler) GetSuperiors(c *gin.Context) {
	const query = `
		SELECT
			u.id,
			u.username,
			u.full_name,
			u.email,
			u.role,
			u.entity_id,
			e.name AS entity_name,
			u.division_id,
			d.name AS division_name
		FROM users u
		LEFT JOIN entities e ON e.id = u.entity_id
		LEFT JOIN divisions d ON d.id = u.division_id
		WHERE u.role = $1 AND u.is_active = TRUE
		ORDER BY u.full_name ASC
	`

	rows, err := h.DB.QueryContext(c.Request.Context(), query, models.RoleSuperior)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to fetch superiors",
		})
		return
	}
	defer rows.Close()

	superiors := make([]models.SuperiorOption, 0)
	for rows.Next() {
		var sup models.SuperiorOption
		if err := rows.Scan(
			&sup.ID,
			&sup.Username,
			&sup.FullName,
			&sup.Email,
			&sup.Role,
			&sup.EntityID,
			&sup.Entity,
			&sup.DivisionID,
			&sup.Division,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to scan superior row",
			})
			return
		}
		superiors = append(superiors, sup)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to read superiors",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data": superiors,
	})
}

// GetDocuments handles GET /api/documents?search=&page=1&limit=10.
func (h *MasterHandler) GetDocuments(c *gin.Context) {
	search := strings.TrimSpace(c.Query("search"))
	if len(search) > 150 {
		search = search[:150]
	}

	page := parsePositiveInt(c.DefaultQuery("page", "1"), 1, 100000)
	limit := parsePositiveInt(c.DefaultQuery("limit", "10"), 10, 100)
	offset := (page - 1) * limit

	ctx := c.Request.Context()

	var total int
	var rows *sql.Rows
	var err error

	if search != "" {
		pattern := "%" + search + "%"

		const countQuery = `
			SELECT COUNT(*)
			FROM documents
			WHERE certificate_no ILIKE $1
			   OR desa ILIKE $1
			   OR document_name ILIKE $1
			   OR company_name ILIKE $1
		`
		if err = h.DB.QueryRowContext(ctx, countQuery, pattern).Scan(&total); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to count documents",
			})
			return
		}

		const dataQuery = `
			SELECT
				d.id,
				d.certificate_no,
				d.desa,
				d.document_name,
				d.company_name,
				d.is_available,
				EXISTS (
					SELECT 1
					FROM lending_request_items lri
					JOIN lending_requests lr ON lr.id = lri.lending_request_id
					WHERE lri.document_id = d.id
					  AND lri.document_category = 'Sertifikat Asli'
					  AND lr.status NOT IN ('Rejected', 'Cancelled', 'Finished')
					  AND lri.item_status IN ('Booked', 'Document Ready', 'Borrowed', 'Not Returned')
				) AS original_in_use,
				d.created_at,
				d.updated_at
			FROM documents d
			WHERE d.certificate_no ILIKE $1
			   OR d.desa ILIKE $1
			   OR d.document_name ILIKE $1
			   OR d.company_name ILIKE $1
			ORDER BY d.id ASC
			LIMIT $2 OFFSET $3
		`
		rows, err = h.DB.QueryContext(ctx, dataQuery, pattern, limit, offset)
	} else {
		const countQuery = `SELECT COUNT(*) FROM documents`
		if err = h.DB.QueryRowContext(ctx, countQuery).Scan(&total); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to count documents",
			})
			return
		}

		const dataQuery = `
			SELECT
				d.id,
				d.certificate_no,
				d.desa,
				d.document_name,
				d.company_name,
				d.is_available,
				EXISTS (
					SELECT 1
					FROM lending_request_items lri
					JOIN lending_requests lr ON lr.id = lri.lending_request_id
					WHERE lri.document_id = d.id
					  AND lri.document_category = 'Sertifikat Asli'
					  AND lr.status NOT IN ('Rejected', 'Cancelled', 'Finished')
					  AND lri.item_status IN ('Booked', 'Document Ready', 'Borrowed', 'Not Returned')
				) AS original_in_use,
				d.created_at,
				d.updated_at
			FROM documents d
			ORDER BY d.id ASC
			LIMIT $1 OFFSET $2
		`
		rows, err = h.DB.QueryContext(ctx, dataQuery, limit, offset)
	}

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to fetch documents",
		})
		return
	}
	defer rows.Close()

	documents := make([]models.Document, 0)
	for rows.Next() {
		var doc models.Document
		if err := rows.Scan(
			&doc.ID,
			&doc.CertificateNo,
			&doc.Desa,
			&doc.DocumentName,
			&doc.CompanyName,
			&doc.IsAvailable,
			&doc.OriginalInUse,
			&doc.CreatedAt,
			&doc.UpdatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to scan document row",
			})
			return
		}
		if doc.OriginalInUse {
			doc.IsAvailable = false
		}
		documents = append(documents, doc)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to read documents",
		})
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}

	c.JSON(http.StatusOK, models.PaginatedDocumentsResponse{
		Data: documents,
		Pagination: models.Pagination{
			Page:       page,
			Limit:      limit,
			Total:      total,
			TotalPages: totalPages,
		},
	})
}

func parsePositiveInt(raw string, fallback, max int) int {
	val, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || val < 1 {
		return fallback
	}
	if val > max {
		return max
	}
	return val
}
