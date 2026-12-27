export type UserRole = "requestor" | "superior" | "custody";

export type RequestStatus =
  | "Submitted"
  | "Pending Custody"
  | "Approved"
  | "Document Ready"
  | "Borrowed"
  | "Finished"
  | "Rejected"
  | "Cancelled";

export type ItemStatus =
  | "Booked"
  | "Document Ready"
  | "Borrowed"
  | "Returned"
  | "Not Returned";

export type RequestType = "Peminjaman" | "Pengeluaran";

export type DocumentCategory = "Sertifikat Asli" | "Fotocopy";

export type RequestPurpose =
  | "AJB"
  | "Pemecahan Sertipikat"
  | "Penggabungan Sertipikat"
  | "Pemecahan PBB"
  | "Jaminan"
  | "Other";

export type ApprovalAction = "Approved" | "Rejected" | "Cancelled";

export interface Entity {
  id: number;
  name: string;
  created_at: string;
}

export interface Division {
  id: number;
  name: string;
  created_at: string;
}

export interface User {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: UserRole;
  entity_id: number | null;
  entity: string | null;
  division_id: number | null;
  division: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SuperiorOption {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: UserRole;
  entity_id: number | null;
  entity: string | null;
  division_id: number | null;
  division: string | null;
}

export interface Document {
  id: number;
  certificate_no: string;
  desa: string;
  document_name: string;
  company_name: string;
  is_available: boolean;
  original_in_use?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface PaginatedDocumentsResponse {
  data: Document[];
  pagination: Pagination;
}

export interface LendingRequest {
  id: number;
  request_number: string;
  requestor_id: number;
  entity_id: number;
  entity_name?: string;
  division_id: number;
  division_name?: string;
  superior_id: number;
  request_date: string;
  requestor_name: string;
  requestor_email: string;
  requestor_username: string;
  superior_email: string;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
}

export interface LendingRequestListItem {
  id: number;
  request_number: string;
  entity_name: string;
  requestor_name: string;
  requestor_email: string;
  division_name: string;
  request_date: string;
  superior_email: string;
  total_doc: number;
  status: RequestStatus;
  has_not_returned?: boolean;
  has_document_ready?: boolean;
  updated_at: string;
}

export interface LendingListSummary {
  pending_approval: number;
  ready_for_pickup: number;
  borrowed: number;
  not_returned: number;
}

export interface LendingItem {
  id: number;
  lending_request_id: number;
  document_id: number;
  certificate_no?: string;
  desa?: string;
  document_name?: string;
  company_name?: string;
  is_available?: boolean;
  request_type: RequestType;
  document_category: DocumentCategory;
  request_purpose: RequestPurpose;
  other_purpose: string | null;
  return_date: string | null;
  received_date: string | null;
  actual_return_date: string | null;
  item_status: ItemStatus;
  created_at: string;
  updated_at: string;
}

export interface ApprovalLog {
  id: number;
  lending_request_id: number;
  approver_id: number;
  approver_role: UserRole;
  approver_name: string;
  approver_email: string;
  action: ApprovalAction;
  description: string | null;
  approval_date: string;
}

export interface LendingRequestDetailResponse {
  header: LendingRequest;
  items: LendingItem[];
  approvals: ApprovalLog[];
}

export interface SuperiorReviewDetailResponse
  extends LendingRequestDetailResponse {
  superior_name: string;
  superior_email: string;
}

export interface LendingReportRow {
  id: number;
  lending_request_id: number;
  request_number: string;
  certificate_no: string;
  desa: string;
  document_name: string;
  company_name: string;
  requestor_name: string;
  request_purpose: string;
  other_purpose: string | null;
  received_date: string | null;
  return_date: string | null;
  actual_return_date: string | null;
  item_status: ItemStatus;
  request_status: RequestStatus;
  entity_name: string;
  division_name: string;
}

export interface Notification {
  id: number;
  user_id: number;
  lending_request_id: number | null;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationsResponse {
  data: Notification[];
  unread_count: number;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface MeResponse {
  user: User;
}
