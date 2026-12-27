# Product Requirements Document (PRD) — LendCore

## 01 Product Overview
**Product Name:** LendCore (Document Lending System)
**Tagline:** Platform digital untuk pengajuan, persetujuan, dan pelacakan peminjaman dokumen fisik perusahaan secara terstruktur dan transparan.
**Description:** LendCore adalah aplikasi web internal perusahaan yang mendigitalisasi proses peminjaman dokumen penting (seperti Sertifikat Asli dan Fotocopy). Sistem ini menghubungkan tiga peran utama—Requestor (Karyawan), Approver (Atasan), dan Tim Custody—agar setiap peminjaman tercatat rapi, terpantau secara real-time, dan meminimalkan risiko kehilangan dokumen.

## 02 Problem
Proses peminjaman dokumen fisik secara manual rentan terhadap kehilangan dokumen, kurangnya transparansi status persetujuan, kesulitan melacak siapa yang sedang memegang dokumen, serta keterlambatan pengembalian karena tidak adanya pencatatan tanggal kembali dan riwayat persetujuan yang terpusat.

## 03 Goal
Menyediakan sistem peminjaman dokumen end-to-end dengan alur persetujuan berjenjang (Requestor → Atasan → Custody → Pengambilan → Pengembalian) yang 100% akurat sesuai SOP Document Lending, lengkap dengan pelacakan status real-time dan fitur ekspor laporan.

## 04 Target Users
- **Requestor (Karyawan):** Mengajukan permohonan peminjaman dokumen, memantau status permohonan, mengonfirmasi penerimaan dokumen (`Receive`), dan melihat/mengekspor laporan.
- **Approver (Atasan / Superior):** Meninjau permohonan dari bawahannya, memberikan persetujuan (`Approve`), penolakan (`Reject`) dengan alasan, atau membatalkan (`Cancel`), serta melihat riwayat persetujuan (`Approval List`).
- **Custody (Tim Custody):** Meninjau dan menyetujui permohonan setelah Atasan, menyiapkan dokumen fisik, memperbarui status per dokumen (`Booked` → `Document Ready` → `Borrowed` → `Returned` / `Not Returned`), dan memantau pengembalian dokumen.

## 05 Core Features (Version 1)

### 1. Authentication
- Halaman **Sign In** menggunakan `Username` dan `Password` (dengan toggle show/hide password).
- Dropdown **Your Account** di navbar kanan atas yang menampilkan Nama, Role, Username, dan tombol **Logout**.

### 2. Document Lending Form (Input — Requestor)
- **Auto-filled fields (dari akun login):** `Nama Pemohon`, `Email Pemohon`, `Username` (read-only/disabled), dan `Tanggal Permohonan` (tanggal hari ini).
- **Dropdown fields:**
  - `Entity*`: Lippo Karawaci, Lippo Cikarang, Tanjung Bunga.
  - `Divisi Pemohon*`: Legal, PSAS, Corsec, LAC, Permit, Finance, Planning.
  - `Email Superior*`: Dropdown daftar email atasan yang terdaftar.
- **Selected Document*:**
  - Validasi wajib minimal 1 dokumen (`"There must be at least one document in the request"`).
  - Klik `+ Add Document` membuka modal **Search Document** (pencarian berdasarkan keyword, tabel dengan checkbox multi-select: `Certificate No`, `Desa`, `Document Name`, `Company Name`, pagination, tombol `Cancel` & `Select`).
  - Setiap dokumen terpilih memiliki input baris:
    - `Jenis Permohonan*`: `Peminjaman`, `Pengeluaran`.
    - `Document Category*`: `Sertifikat Asli`, `Fotocopy`.
    - `Request Purpose*`: `AJB`, `Pemecahan Sertipikat`, `Penggabungan Sertipikat`, `Pemecahan PBB`, `Jaminan`, `Other`.
    - **Conditional Logic 1:** Jika `Request Purpose` = `Other`, muncul input teks `Other Purpose` (wajib diisi / `Required`).
    - **Conditional Logic 2:** Jika `Document Category` = `Fotocopy`, kolom `Return Date` **tidak ditampilkan / tidak wajib diisi**. Jika `Sertifikat Asli`, `Return Date` wajib diisi.
    - Tombol hapus (ikon tempat sampah merah) per baris dokumen.
- **Submit Flow:** Klik `Submit` → Modal konfirmasi (`"Are you sure the data entered is correct?"`, tombol `No` / `Yes`) → Simpan ke backend → Modal sukses (`"Document lending submitted successfully."`, tombol `Ok`).

### 3. Document Lending List (All Roles)
- Menampilkan daftar seluruh permohonan dalam bentuk tabel: `Entity`, `Nama Pemohon`, `Email Pemohon`, `Divisi Pemohon`, `Tanggal Permohonan`, `Email Superior`, `Total Doc`, `Status`, `Last Modified On`, `Actions` (ikon mata untuk melihat detail).
- Status permohonan (header): `Submitted`, `Approved`, `Document Ready`, `Borrowed`, `Finished`, `Rejected`, `Cancelled`.

### 4. Approval Workflow (Atasan & Custody)
- **Tahap 1 — Atasan (Superior):**
  - Membuka detail permohonan (form dalam mode read-only, status dokumen `Booked`).
  - Dapat melihat riwayat persetujuan melalui tombol/modal **Approval List** (`#`, `Name`, `Email`, `Status`, `Approval Date`, `Description`).
  - Mengisi kolom `Approval description / Reject Reason`.
  - Aksi: `Approve` (lanjut ke Custody), `Reject` (wajib/disarankan isi alasan, status permohonan menjadi `Rejected`), atau `Cancel` (membatalkan proses peninjauan).
- **Tahap 2 — Tim Custody (Approval):**
  - Meninjau permohonan yang sudah disetujui Atasan.
  - Aksi: `Approve` atau `Reject` dengan deskripsi. Jika disetujui oleh kedua pihak (Atasan & Custody), status permohonan berubah menjadi `Approved`.

### 5. Document Lifecycle Management (Custody & Requestor)
- Setelah `Approved`, seluruh field header terkunci (disabled). Tim Custody mengelola status per dokumen melalui dropdown `Status` dan tombol `Save`:
  1. `Booked` → Custody menyiapkan dokumen fisik → ubah ke `Document Ready` → klik `Save`.
  2. `Document Ready` → Dokumen siap diambil oleh Requestor.
  3. **Konfirmasi Penerimaan (`Receive`):** Saat dokumen diambil, Requestor (atau saat serah terima) menekan tombol `Receive` pada baris dokumen → status dokumen berubah menjadi `Borrowed` dan `Received Date` tercatat.
  4. **Pengembalian:** Ketika dokumen dikembalikan ke Custody, Custody mengubah status menjadi `Returned` → klik `Save`. Jika seluruh dokumen dalam permohonan berstatus `Returned`, status permohonan otomatis menjadi `Finished`.
  5. **Belum Kembali (`Not Returned`):** Jika melewati tenggat pengembalian, Custody dapat menandai status `Not Returned` (ditampilkan dengan badge merah `Not Return`).

### 6. Document Lending Report (All Roles)
- Tabel ringkasan dokumen yang dipinjam/dikembalikan: `Certificate No`, `Desa`, `Document Name`, `Company Name`, `Nama Pemohon`, `Request Purpose`, `Received Date`, `Estimate Return Date`.
- Fitur toolbar: `Columns` (toggle kolom), `Filters`, `Density` (kerapatan baris tabel), `Export` (unduh ke Excel/CSV), dan `Search`.

### 7. Notifikasi (In-App & Email Ready)
- Ikon lonceng notifikasi di navbar untuk melihat pemberitahuan terbaru (permohonan masuk, disetujui, dokumen siap diambil, pengingat pengembalian).

## 06 Out of Scope (for now)
- Integrasi Active Directory / SSO eksternal (autentikasi menggunakan tabel `users` di PostgreSQL lokal).
- Pengiriman email SMTP sungguhan (cukup log notifikasi di database & tampilkan di lonceng notifikasi UI; struktur siap disambungkan ke SMTP nanti).
- Manajemen Master Data (CRUD User, CRUD Master Dokumen) melalui UI admin—data master di-seed langsung melalui SQL di DBeaver.
- Upload file scan dokumen/PDF fisik.

## 07 Success Metrics
- Seluruh alur Requestor → Atasan → Custody → Receive → Returned berjalan tanpa error.
- Aturan kondisional (`Fotocopy` tanpa Return Date, `Other` memunculkan input teks) berfungsi 100% sesuai manual.
- Tampilan UI, warna, dan tata letak konsisten 100% dengan desain Figma (`UI KARYAWAN.docx`).