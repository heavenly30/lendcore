# Design System — LendCore

## 01 Brand Identity
**Corporate, Clean, Structured, Authoritative, Warm-Neutral.**
Desain menggunakan palet warna korporat yang hangat (Maroon gelap & Olive-Gold/Taupe) di atas latar belakang abu-abu kebiruan yang bersih, persis seperti mockup Figma **LendCore**.

## 02 Colour Palette

| Name | Hex Code | Usage |
| :--- | :--- | :--- |
| **Brand Maroon** | `#6B2D26` | Logo `LendCore`, heading `Hi, Welcome Back`, judul card `Document Lending Form`, tombol `Sign In` |
| **Brand Maroon Hover** | `#57231D` | Hover state tombol `Sign In` |
| **Primary Accent (Olive-Gold)** | `#8E805E` | Tombol utama (`Submit`, `Select`, `Approve`, `Save`, `Receive`, `Yes`, `Ok`), tombol nav dropdown (`Document Lending Form/List`), tombol `your account`, ikon lonceng notifikasi |
| **Primary Accent Hover** | `#7A6D4E` | Hover state tombol Olive-Gold |
| **Destructive / Error Red** | `#EF0000` | Tombol `Reject`, tombol `Cancel` (approver), teks validasi error (`Required`, `There must be at least one document...`), teks tombol `No`, ikon trash/delete, tombol `Logout`, badge `Not Return` |
| **Destructive Hover** | `#CC0000` | Hover state tombol merah |
| **Page Background** | `#E8EEF5` | Latar belakang utama halaman di belakang card form/tabel |
| **Login Background** | `#F4F6F9` | Latar belakang halaman Sign In |
| **Surface / Card** | `#FFFFFF` | Latar belakang card form, modal, navbar, dan dropdown menu |
| **Input Disabled BG** | `#E2E8F0` | Latar belakang input read-only / disabled (`Username`, dan header form di view Custody) |
| **Input Border** | `#CBD5E1` | Border standar untuk input, select, dan textarea |
| **Table Row Selected BG** | `#EBF1F6` | Highlight baris yang dicentang di modal Search Document |
| **Text Primary** | `#1E293B` | Teks isi tabel, nilai input, judul modal |
| **Text Muted / Label** | `#64748B` | Label form (`Entity*`, `Nama Pemohon*`, dll), placeholder, subtitle |
| **Divider / Border Light** | `#E2E8F0` | Garis pemisah horizontal di bawah judul form dan antar baris tabel |

## 03 Typography
- **Font Family:** `Inter` (via `next/font/google`).
- **Brand Logo (`LendCore`):** 20px (Navbar) / 28px (Login), Bold (`700`), warna `#6B2D26`.
- **Card / Section Title (`Document Lending Form`):** 18px, Bold (`700`), warna `#6B2D26`.
- **Modal Title (`Search Document`, `Submit`, `Success`):** 16px, Bold (`700`), warna `#1E293B`.
- **Form Label:** 12px–13px, Medium (`500`), warna `#64748B`.
- **Table Header:** 12px, Semibold (`600`), warna `#334155`.
- **Body / Input / Table Cell:** 13px–14px, Regular (`400`), warna `#1E293B`.
- **Validation Error:** 12px, Medium (`500`), warna `#EF0000`.

## 04 Spacing
Gunakan skala berbasis **4px / 8px**:
- Padding card utama: `24px` (`p-6`).
- Gap antar kolom form grid: `16px` – `24px` (`gap-4` / `gap-6`).
- Padding internal input: `8px 12px` (`py-2 px-3`).
- Margin antar section (header form ke tabel dokumen): `24px` (`mt-6`).

## 05 Border Radius
- **Card / Modal:** `8px` – `12px` (`rounded-lg` / `rounded-xl`) dengan shadow lembut (`shadow-sm` / `shadow-md`).
- **Buttons:** `6px` (`rounded-md`).
- **Inputs / Dropdowns / Textarea:** `6px` (`rounded-md`) dengan shadow tipis (`shadow-xs`).
- **Status Badge (`Not Return`):** `9999px` (`rounded-full`) atau `6px` (`rounded-md`).

## 06 Layout & Components

### Top Navigation Bar
- Full-width, background `#FFFFFF`, tinggi `56px` (`h-14`), border bawah `#E2E8F0`.
- **Kiri:** Teks logo `LendCore` (`#6B2D26`, bold).
- **Kanan:** Tombol ikon lonceng (`#8E805E`, square rounded) + tombol `your account` (`#8E805E`, teks putih).
- **Sub-Navbar:** Di bawah top bar (kiri), tombol dropdown `#8E805E` dengan ikon menu + panah (`Document Lending Form` / `Document Lending List`) yang membuka pilihan: `List`, `Input`, `Report`.

### Account Dropdown Card
- Muncul di bawah tombol `your account`: Card putih dengan shadow, ikon user bulat di tengah, Nama + Sub-role (`Karyawan` / `Requestor`), baris `Username` & `Role`, dan tombol `Logout` berlatar merah muda lembut (`#FEE2E2`) dengan teks & ikon merah (`#EF0000`).

### Buttons
- **Primary Action (`Submit`, `Approve`, `Save`, `Select`, `Receive`, `Yes`, `Ok`):** Background `#8E805E`, teks `#FFFFFF`, ikon Lucide di kiri (opsional).
- **Sign In Button:** Background `#6B2D26`, teks `#FFFFFF`, full-width di card login.
- **Destructive Action (`Reject`, `Cancel`):** Background `#EF0000`, teks `#FFFFFF`, ikon `X` di kiri.
- **Secondary / Outline (`Cancel` di Search Modal, `Search`):** Background `#FFFFFF`, border `1px solid #8E805E`, teks `#8E805E`.
- **Ghost / Text Action (`+Add Document`, `Approval List`, `No`):** Tanpa background, teks `#8E805E` (atau `#EF0000` untuk `No`, `#334155` untuk `Approval List`).

### Inputs & Selects
- Border `1px solid #CBD5E1`, background `#FFFFFF`, focus ring `#8E805E`.
- State `disabled` / `readOnly`: Background `#E2E8F0`, teks `#475569`, cursor `not-allowed`.
- State `error`: Border `1px solid #EF0000`, teks error `#EF0000` di bawah input.

### Modals
- Backdrop blur/gelap tipis (`bg-black/40`).
- Card putih di tengah layar, padding `24px`, tombol aksi rata kanan di bagian bawah.

## 07 Icons
- Gunakan **Lucide React** (`lucide-react`), ketebalan stroke `1.5px` atau `2px`.
- Ikon utama: `Bell`, `User`, `LogOut`, `Eye`, `EyeOff`, `Calendar`, `Trash2`, `Plus`, `Search`, `Check`, `X`, `Save`, `FileText`, `Download`, `Filter`, `Columns`, `Menu`.

## 08 Breakpoints
- **Desktop (Utama):** `> 1024px` (form menggunakan 2–3 kolom grid, tabel tampil penuh dengan horizontal scroll jika diperlukan).
- **Tablet:** `640px` – `1024px`.
- **Mobile:** `< 640px` (form stack 1 kolom, tabel dalam container `overflow-x-auto`).

## Rules
- **Dilarang keras** menggunakan warna biru default Tailwind/shadcn untuk tombol utama—selalu gunakan `#6B2D26` (Maroon) dan `#8E805E` (Olive-Gold) sesuai desain Figma.
- Setiap halaman setelah login wajib menggunakan layout Top Navbar + Sub-Navbar Dropdown yang konsisten.