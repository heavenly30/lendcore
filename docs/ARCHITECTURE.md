# Architecture — LendCore

## 01 System Overview
```text
Browser (Next.js App Router + TypeScript + Tailwind + shadcn/ui)
        │
        │  REST API (JSON + JWT Bearer Token)
        ▼
Backend API (Go + Gin/Chi + pgx)
        │
        │  SQL Queries
        ▼
Database (PostgreSQL — dikelola manual via DBeaver)
```

## 02 Tech Stack
| Area | Tool / Technology |
| :--- | :--- |
| **Frontend Framework** | Next.js (App Router) + React + TypeScript |
| **Styling & UI** | Tailwind CSS + shadcn/ui + Lucide React |
| **Form & Validation** | React Hook Form + Zod (opsional/disarankan) |
| **Export Report** | `xlsx` (SheetJS) atau CSV generator di frontend |
| **Backend API** | Go (Golang 1.22+) dengan `gin-gonic/gin` (atau `net/http` / `chi`) |
| **Auth** | JWT (`golang-jwt/jwt/v5`) + `bcrypt` untuk password hashing |
| **Database Driver (Go)** | `jackc/pgx/v5` atau `gorm.io/gorm` |
| **Database** | PostgreSQL 15+ (eksekusi DDL & seed manual via **DBeaver**) |

## 03 Project Structure

Disarankan menggunakan struktur monorepo sederhana dengan dua folder utama (`frontend/` dan `backend/`):

```text
lendcore/
├── docs/
│   ├── PRD.md
│   ├── DESIGN_SYSTEM.md
│   ├── ARCHITECTURE.md
│   └── DATABASE.md
├── AGENTS.md
├── CLAUDE.md
├── frontend/                      # Next.js (App Router)
│   ├── src/
│   │   ├── app/
│   │   │   ├── login/page.tsx                 # Halaman Sign In
│   │   │   ├── (dashboard)/
│   │   │   │   ├── layout.tsx                 # Top Navbar + Sub-Nav Dropdown
│   │   │   │   ├── lending/
│   │   │   │   │   ├── input/page.tsx         # Document Lending Form (Requestor)
│   │   │   │   │   ├── list/page.tsx          # Document Lending List (All Roles)
│   │   │   │   │   ├── [id]/page.tsx          # Detail Form (Atasan / Custody / Requestor Receive)
│   │   │   │   │   └── report/page.tsx        # Document Lending Report + Export
│   │   ├── components/
│   │   │   ├── ui/                            # shadcn/ui components (styled dengan palet LendCore)
│   │   │   ├── layout/                        # Navbar, AccountDropdown, NavMenuDropdown
│   │   │   └── lending/                       # SearchDocumentModal, ApprovalListModal, ConfirmModal
│   │   ├── lib/
│   │   │   ├── api.ts                         # Fetch wrapper + Authorization header
│   │   │   └── utils.ts
│   │   ├── hooks/                             # useAuth, dll
│   │   └── types/                             # TypeScript interfaces (User, LendingRequest, Document)
└── backend/                       # Go REST API
    ├── cmd/api/main.go            # Entry point, router, CORS, server
    ├── internal/
    │   ├── config/                # Load .env (DB_URL, JWT_SECRET, PORT)
    │   ├── db/                    # PostgreSQL connection pool
    │   ├── middleware/            # JWT Auth middleware, Role check, CORS
    │   ├── models/                # Structs (User, Document, LendingRequest, LendingItem, ApprovalLog)
    │   ├── handlers/              # HTTP Handlers (Auth, Master, Lending, Approval, Custody, Report)
    │   └── repository/            # SQL queries ke PostgreSQL
    ├── .env.example
    └── go.mod
```

## 04 API Endpoints Specification

### Auth
- `POST /api/auth/login` — Validasi `username` & `password`, kembalikan JWT token & data user (`id`, `username`, `full_name`, `email`, `role`, `division`).
- `GET /api/auth/me` — Ambil profil user yang sedang login.

### Master Data
- `GET /api/master/superiors` — Daftar user dengan role `approver` (untuk dropdown `Email Superior`).
- `GET /api/documents?search=&page=1&limit=10` — Pencarian master dokumen untuk modal `Search Document` (dengan pagination).

### Document Lending (Requestor & General)
- `POST /api/lending-requests` — Buat permohonan peminjaman baru (header + array `items`). Status awal header: `Submitted`, status awal item: `Booked`.
- `GET /api/lending-requests` — Daftar permohonan (filter otomatis atau tampilkan sesuai role: Requestor melihat miliknya, Approver melihat yang ditujukan ke emailnya, Custody melihat semua).
- `GET /api/lending-requests/:id` — Detail lengkap permohonan beserta daftar `items` dan `approval_logs`.
- `PATCH /api/lending-requests/:id/items/:itemId/receive` — Requestor mengonfirmasi penerimaan dokumen (`Document Ready` → `Borrowed`, set `received_date = CURRENT_DATE`).

### Approval (Atasan & Custody)
- `POST /api/lending-requests/:id/approve` — Body: `{ "description": "..." }`.
  - Jika dilakukan oleh `approver` (Atasan): catat di `approval_logs`, status header tetap `Submitted` (menunggu Custody) atau `Approved by Superior`.
  - Jika dilakukan oleh `custody`: catat di `approval_logs`, status header berubah menjadi `Approved`.
- `POST /api/lending-requests/:id/reject` — Body: `{ "description": "..." }`. Catat di `approval_logs`, status header menjadi `Rejected`.
- `POST /api/lending-requests/:id/cancel` — Body: `{ "description": "..." }`. Status header menjadi `Cancelled`.

### Custody Document Status Update
- `PATCH /api/lending-requests/:id/items/status` — Body: array `{ "item_id": 1, "status": "Document Ready" | "Borrowed" | "Returned" | "Not Returned" }`.
  - Backend otomatis memperbarui status header:
    - Jika ada item `Document Ready` → header `Document Ready`.
    - Jika ada item `Borrowed` → header `Borrowed`.
    - Jika **semua** item `Returned` → header `Finished`.

### Report & Notifications
- `GET /api/reports/lending?search=` — Data flat per dokumen untuk halaman Report (join `lending_items`, `lending_requests`, `documents`).
- `GET /api/notifications` — Daftar notifikasi untuk user yang sedang login.
- `PATCH /api/notifications/:id/read` — Tandai notifikasi sudah dibaca.

## 05 Data Flow
1. User login → Frontend menyimpan JWT token (di cookie/localStorage) dan user info.
2. Requestor mengisi form dan submit → `POST /api/lending-requests` → Go menyimpan ke `lending_requests`, `lending_items`, dan membuat notifikasi untuk Superior.
3. Superior membuka detail → klik `Approve` → `POST /api/lending-requests/:id/approve` → Go mencatat `approval_logs` dan membuat notifikasi untuk Custody.
4. Custody membuka detail → klik `Approve` → status menjadi `Approved` → Custody mengubah status item ke `Document Ready` → klik `Save` → notifikasi dikirim ke Requestor.
5. Requestor mengambil dokumen → klik `Receive` → status item & header menjadi `Borrowed`.
6. Requestor mengembalikan dokumen → Custody mengubah status item ke `Returned` → klik `Save` → status header otomatis menjadi `Finished`.

## 06 Scalability & Rules
- Jangan jalankan auto-migration yang menghapus/mengubah skema database tanpa izin; skema database dikelola manual melalui `docs/DATABASE.md` di DBeaver.
- Pisahkan logic bisnis di layer Go handler/service dan gunakan parameterized SQL queries (`$1, $2, ...`) untuk mencegah SQL Injection.