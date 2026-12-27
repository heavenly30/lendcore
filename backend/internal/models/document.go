package models

import "time"

// Document maps to the `documents` table.
type Document struct {
	ID            int64     `json:"id"`
	CertificateNo string    `json:"certificate_no"`
	Desa          string    `json:"desa"`
	DocumentName  string    `json:"document_name"`
	CompanyName   string    `json:"company_name"`
	IsAvailable   bool      `json:"is_available"`
	OriginalInUse bool      `json:"original_in_use"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

// Pagination holds pagination metadata for list responses.
type Pagination struct {
	Page       int `json:"page"`
	Limit      int `json:"limit"`
	Total      int `json:"total"`
	TotalPages int `json:"total_pages"`
}

// PaginatedDocumentsResponse is returned by GET /api/documents.
type PaginatedDocumentsResponse struct {
	Data       []Document `json:"data"`
	Pagination Pagination `json:"pagination"`
}
