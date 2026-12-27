# Agent Instructions — LendCore

## 01 Purpose
File ini memberikan konteks dan aturan kerja wajib bagi AI coding agent (Claude Code, Cursor, Codex) saat membangun dan memodifikasi project **LendCore (Document Lending System)**.

## 02 Before You Start
1. Baca `docs/PRD.md` untuk memahami fitur, role, dan alur bisnis secara tepat.
2. Baca `docs/DESIGN_SYSTEM.md` sebelum membuat atau mengubah komponen UI apa pun.
3. Baca `docs/ARCHITECTURE.md` sebelum membuat file, endpoint, atau struktur folder baru.
4. Baca `docs/DATABASE.md` untuk memastikan nama tabel dan kolom SQL 100% sesuai dengan skema PostgreSQL yang dieksekusi manual oleh user di DBeaver.

## 03 General Rules
- **Tech Stack Strict:** Frontend wajib Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui. Backend wajib Go. Database wajib PostgreSQL.
- **Desain 100% Sesuai Figma:** Ikuti hex code di `docs/DESIGN_SYSTEM.md` (`#6B2D26` Maroon, `#8E805E` Olive-Gold, `#EF0000` Red, `#E8EEF5` Page BG). Jangan gunakan warna biru default shadcn.
- **Alur Bisnis Tidak Boleh Salah:**
  - `Fotocopy` tidak memiliki `Return Date`.
  - `Request Purpose = Other` wajib memunculkan input `Other Purpose` yang required.
  - Approval berjenjang: Requestor Submit → Atasan Approve → Custody Approve → Custody set `Document Ready` → Requestor klik `Receive` (`Borrowed`) → Custody set `Returned` (Header otomatis `Finished`).
- **Database Manual:** Jangan jalankan auto-migrate yang mengubah struktur tabel. Gunakan query yang sesuai persis dengan `docs/DATABASE.md`.
- Hanya bangun fitur yang ada di `docs/PRD.md`. Tanyakan dulu sebelum menambah fitur di luar scope.

## 04 Code Guidelines
- Gunakan functional components dan TypeScript strict types di frontend.
- Tangani state loading, error, dan empty state di setiap halaman/tabel.
- Gunakan parameterized query (`$1, $2, ...`) di backend Go.
- Pastikan CORS di Go mengizinkan origin frontend (`http://localhost:3000`).

## 05 Security
- Jangan pernah hardcode kredensial database atau JWT secret di dalam kode. Gunakan `.env`.
- Validasi semua input dari user baik di frontend maupun backend Go.
- Lindungi semua endpoint (kecuali `/api/auth/login`) dengan JWT middleware dan cek role sesuai hak aksesnya.

## 06 Useful Commands
```bash
# Frontend (Next.js)
cd frontend && npm install
cd frontend && npm run dev
cd frontend && npm run build

# Backend (Go)
cd backend && go mod tidy
cd backend && go run cmd/api/main.go
```

## 07 When Unsure
- Cek folder `docs/` terlebih dahulu.
- Jika ada ambiguitas alur atau kolom database, tanyakan kepada user sebelum membuat asumsi besar.