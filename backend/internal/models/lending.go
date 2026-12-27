package models

import "time"

// Status constants matching CHECK constraints in docs/DATABASE.md.
const (
	RequestStatusSubmitted      = "Submitted"
	RequestStatusPendingCustody = "Pending Custody"
	RequestStatusApproved       = "Approved"
	RequestStatusBorrowed       = "Borrowed"
	RequestStatusFinished       = "Finished"
	RequestStatusRejected       = "Rejected"
	RequestStatusCancelled      = "Cancelled"

	ItemStatusBooked        = "Booked"
	ItemStatusDocumentReady = "Document Ready"
	ItemStatusBorrowed      = "Borrowed"
	ItemStatusReturned      = "Returned"
	ItemStatusNotReturned   = "Not Returned"

	RequestTypePeminjaman  = "Peminjaman"
	RequestTypePengeluaran = "Pengeluaran"

	CategorySertifikatAsli = "Sertifikat Asli"
	CategoryFotocopy       = "Fotocopy"

	PurposeAJB              = "AJB"
	PurposePemecahanSert    = "Pemecahan Sertipikat"
	PurposePenggabunganSert = "Penggabungan Sertipikat"
	PurposePemecahanPBB     = "Pemecahan PBB"
	PurposeJaminan          = "Jaminan"
	PurposeOther            = "Other"

	ApprovalActionApproved  = "Approved"
	ApprovalActionRejected  = "Rejected"
	ApprovalActionCancelled = "Cancelled"
)

// LendingRequest maps to the `lending_requests` table.
type LendingRequest struct {
	ID                int64     `json:"id"`
	RequestNumber     string    `json:"request_number"`
	RequestorID       int64     `json:"requestor_id"`
	EntityID          int       `json:"entity_id"`
	DivisionID        int       `json:"division_id"`
	SuperiorID        int64     `json:"superior_id"`
	RequestDate       time.Time `json:"request_date"`
	RequestorName     string    `json:"requestor_name"`
	RequestorEmail    string    `json:"requestor_email"`
	RequestorUsername string    `json:"requestor_username"`
	SuperiorEmail     string    `json:"superior_email"`
	Status            string    `json:"status"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

// LendingRequestItem maps to the `lending_request_items` table.
type LendingRequestItem struct {
	ID               int64      `json:"id"`
	LendingRequestID int64      `json:"lending_request_id"`
	DocumentID       int64      `json:"document_id"`
	RequestType      string     `json:"request_type"`
	DocumentCategory string     `json:"document_category"`
	RequestPurpose   string     `json:"request_purpose"`
	OtherPurpose     *string    `json:"other_purpose"`
	ReturnDate       *time.Time `json:"return_date"`
	ReceivedDate     *time.Time `json:"received_date"`
	ActualReturnDate *time.Time `json:"actual_return_date"`
	ItemStatus       string     `json:"item_status"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

// LendingApproval maps to the `lending_approvals` table.
type LendingApproval struct {
	ID               int64     `json:"id"`
	LendingRequestID int64     `json:"lending_request_id"`
	ApproverID       int64     `json:"approver_id"`
	ApproverRole     string    `json:"approver_role"`
	ApproverName     string    `json:"approver_name"`
	ApproverEmail    string    `json:"approver_email"`
	Action           string    `json:"action"`
	Description      *string   `json:"description"`
	ApprovalDate     time.Time `json:"approval_date"`
}

// Notification maps to the `notifications` table.
type Notification struct {
	ID               int64     `json:"id"`
	UserID           int64     `json:"user_id"`
	LendingRequestID *int64    `json:"lending_request_id"`
	Title            string    `json:"title"`
	Message          string    `json:"message"`
	IsRead           bool      `json:"is_read"`
	CreatedAt        time.Time `json:"created_at"`
}

// CreateLendingRequestItemInput is a single document item in POST /api/lending-requests.
type CreateLendingRequestItemInput struct {
	DocumentID       int64   `json:"document_id"`
	RequestType      string  `json:"request_type"`
	DocumentCategory string  `json:"document_category"`
	RequestPurpose   string  `json:"request_purpose"`
	OtherPurpose     *string `json:"other_purpose"`
	ReturnDate       *string `json:"return_date"`
}

// CreateLendingRequestInput is the payload for POST /api/lending-requests.
type CreateLendingRequestInput struct {
	EntityID   int                             `json:"entity_id"`
	DivisionID int                             `json:"division_id"`
	SuperiorID int64                           `json:"superior_id"`
	Items      []CreateLendingRequestItemInput `json:"items"`
}

// LendingRequestListItem represents a summary row for GET /api/lending-requests.
type LendingRequestListItem struct {
	ID               int64     `json:"id"`
	RequestNumber    string    `json:"request_number"`
	EntityName       string    `json:"entity_name"`
	RequestorName    string    `json:"requestor_name"`
	RequestorEmail   string    `json:"requestor_email"`
	DivisionName     string    `json:"division_name"`
	RequestDate      string    `json:"request_date"`
	SuperiorEmail    string    `json:"superior_email"`
	TotalDoc         int       `json:"total_doc"`
	Status           string    `json:"status"`
	HasNotReturned   bool      `json:"has_not_returned"`
	HasDocumentReady bool      `json:"has_document_ready"`
	UpdatedAt        time.Time `json:"updated_at"`
}

// LendingListSummary holds role-scoped KPI counts for GET /api/lending-requests.
type LendingListSummary struct {
	PendingApproval int `json:"pending_approval"`
	ReadyForPickup  int `json:"ready_for_pickup"`
	Borrowed        int `json:"borrowed"`
	NotReturned     int `json:"not_returned"`
}

// LendingRequestDetailHeader holds header info with joined entity & division names.
type LendingRequestDetailHeader struct {
	ID                int64     `json:"id"`
	RequestNumber     string    `json:"request_number"`
	RequestorID       int64     `json:"requestor_id"`
	EntityID          int       `json:"entity_id"`
	EntityName        string    `json:"entity_name"`
	DivisionID        int       `json:"division_id"`
	DivisionName      string    `json:"division_name"`
	SuperiorID        int64     `json:"superior_id"`
	RequestDate       string    `json:"request_date"`
	RequestorName     string    `json:"requestor_name"`
	RequestorEmail    string    `json:"requestor_email"`
	RequestorUsername string    `json:"requestor_username"`
	SuperiorEmail     string    `json:"superior_email"`
	Status            string    `json:"status"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

// LendingRequestItemDetail joins lending_request_items with documents.
type LendingRequestItemDetail struct {
	ID               int64     `json:"id"`
	LendingRequestID int64     `json:"lending_request_id"`
	DocumentID       int64     `json:"document_id"`
	CertificateNo    string    `json:"certificate_no"`
	Desa             string    `json:"desa"`
	DocumentName     string    `json:"document_name"`
	CompanyName      string    `json:"company_name"`
	IsAvailable      bool      `json:"is_available"`
	RequestType      string    `json:"request_type"`
	DocumentCategory string    `json:"document_category"`
	RequestPurpose   string    `json:"request_purpose"`
	OtherPurpose     *string   `json:"other_purpose"`
	ReturnDate       *string   `json:"return_date"`
	ReceivedDate     *string   `json:"received_date"`
	ActualReturnDate *string   `json:"actual_return_date"`
	ItemStatus       string    `json:"item_status"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

// LendingRequestDetailResponse is returned by GET /api/lending-requests/:id.
type LendingRequestDetailResponse struct {
	Header    LendingRequestDetailHeader `json:"header"`
	Items     []LendingRequestItemDetail `json:"items"`
	Approvals []LendingApproval          `json:"approvals"`
}

// ApprovalActionInput is the payload for superior-action and custody-approval endpoints.
type ApprovalActionInput struct {
	Action      string `json:"action"`
	Description string `json:"description"`
}

// ItemStatusUpdateInput represents one item status change in PUT /api/lending-requests/:id/items-status.
type ItemStatusUpdateInput struct {
	ItemID     int64  `json:"item_id"`
	ItemStatus string `json:"item_status"`
}

// UpdateItemsStatusInput is the payload for PUT /api/lending-requests/:id/items-status.
type UpdateItemsStatusInput struct {
	Items []ItemStatusUpdateInput `json:"items"`
}

// LendingReportRow is a flat row returned by GET /api/reports/lending.
type LendingReportRow struct {
	ID               int64   `json:"id"`
	LendingRequestID int64   `json:"lending_request_id"`
	RequestNumber    string  `json:"request_number"`
	CertificateNo    string  `json:"certificate_no"`
	Desa             string  `json:"desa"`
	DocumentName     string  `json:"document_name"`
	CompanyName      string  `json:"company_name"`
	RequestorName    string  `json:"requestor_name"`
	RequestPurpose   string  `json:"request_purpose"`
	OtherPurpose     *string `json:"other_purpose"`
	ReceivedDate     *string `json:"received_date"`
	ReturnDate       *string `json:"return_date"`
	ActualReturnDate *string `json:"actual_return_date"`
	ItemStatus       string  `json:"item_status"`
	RequestStatus    string  `json:"request_status"`
	EntityName       string  `json:"entity_name"`
	DivisionName     string  `json:"division_name"`
}
