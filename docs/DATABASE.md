-- ============================================================================
-- LENDCORE - DOCUMENT LENDING SYSTEM (PostgreSQL)
-- Eksekusi manual di DBeaver pada database: lendcore
-- ============================================================================

-- 1. Aktifkan pgcrypto untuk hashing password bcrypt (kompatibel dengan Go bcrypt)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 2. MASTER DATA TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS entities (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS divisions (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('requestor', 'superior', 'custody')),
    entity_id INT REFERENCES entities(id) ON DELETE SET NULL,
    division_id INT REFERENCES divisions(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS documents (
    id BIGSERIAL PRIMARY KEY,
    certificate_no VARCHAR(100) NOT NULL UNIQUE,
    desa VARCHAR(150) NOT NULL,
    document_name VARCHAR(255) NOT NULL,
    company_name VARCHAR(255) NOT NULL,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 3. TRANSACTION TABLES
-- ============================================================================

-- Header Permohonan (Document Lending Form & Document Lending List)
CREATE TABLE IF NOT EXISTS lending_requests (
    id BIGSERIAL PRIMARY KEY,
    request_number VARCHAR(50) NOT NULL UNIQUE,
    requestor_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    entity_id INT NOT NULL REFERENCES entities(id) ON DELETE RESTRICT,
    division_id INT NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
    superior_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    request_date DATE NOT NULL DEFAULT CURRENT_DATE,
    requestor_name VARCHAR(150) NOT NULL,
    requestor_email VARCHAR(150) NOT NULL,
    requestor_username VARCHAR(100) NOT NULL,
    superior_email VARCHAR(150) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Submitted'
        CHECK (status IN (
            'Submitted',
            'Pending Custody',
            'Approved',
            'Borrowed',
            'Finished',
            'Rejected',
            'Cancelled'
        )),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Detail Dokumen per Permohonan (Selected Document)
-- Catatan: return_date bernilai NULL jika document_category = 'Fotocopy'
CREATE TABLE IF NOT EXISTS lending_request_items (
    id BIGSERIAL PRIMARY KEY,
    lending_request_id BIGINT NOT NULL REFERENCES lending_requests(id) ON DELETE CASCADE,
    document_id BIGINT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
    request_type VARCHAR(50) NOT NULL
        CHECK (request_type IN ('Peminjaman', 'Pengeluaran')),
    document_category VARCHAR(50) NOT NULL
        CHECK (document_category IN ('Sertifikat Asli', 'Fotocopy')),
    request_purpose VARCHAR(100) NOT NULL
        CHECK (request_purpose IN (
            'AJB',
            'Pemecahan Sertipikat',
            'Penggabungan Sertipikat',
            'Pemecahan PBB',
            'Jaminan',
            'Other'
        )),
    other_purpose TEXT,
    return_date DATE,
    received_date DATE,
    actual_return_date DATE,
    item_status VARCHAR(30) NOT NULL DEFAULT 'Booked'
        CHECK (item_status IN (
            'Booked',
            'Document Ready',
            'Borrowed',
            'Returned',
            'Not Returned'
        )),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_other_purpose_required CHECK (
        request_purpose <> 'Other' OR (other_purpose IS NOT NULL AND BTRIM(other_purpose) <> '')
    ),
    CONSTRAINT chk_return_date_fotocopy CHECK (
        document_category <> 'Fotocopy' OR return_date IS NULL
    )
);

-- Riwayat Persetujuan (Popup Approval List di halaman Atasan & Custody)
CREATE TABLE IF NOT EXISTS lending_approvals (
    id BIGSERIAL PRIMARY KEY,
    lending_request_id BIGINT NOT NULL REFERENCES lending_requests(id) ON DELETE CASCADE,
    approver_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    approver_role VARCHAR(20) NOT NULL CHECK (approver_role IN ('superior', 'custody')),
    approver_name VARCHAR(150) NOT NULL,
    approver_email VARCHAR(150) NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('Approved', 'Rejected', 'Cancelled')),
    description TEXT,
    approval_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Notifikasi In-App (Ikon Lonceng di Navbar)
CREATE TABLE IF NOT EXISTS notifications (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lending_request_id BIGINT REFERENCES lending_requests(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 4. INDEXES & AUTO-UPDATE TRIGGER
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_documents_search ON documents(certificate_no, desa, document_name, company_name);
CREATE INDEX IF NOT EXISTS idx_lending_requests_status ON lending_requests(status);
CREATE INDEX IF NOT EXISTS idx_lending_requests_requestor ON lending_requests(requestor_id);
CREATE INDEX IF NOT EXISTS idx_lending_requests_superior ON lending_requests(superior_id);
CREATE INDEX IF NOT EXISTS idx_lending_items_request ON lending_request_items(lending_request_id);
CREATE INDEX IF NOT EXISTS idx_lending_items_status ON lending_request_items(item_status);
CREATE INDEX IF NOT EXISTS idx_lending_approvals_request ON lending_approvals(lending_request_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_documents_updated_at ON documents;
CREATE TRIGGER trg_documents_updated_at
BEFORE UPDATE ON documents
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_lending_requests_updated_at ON lending_requests;
CREATE TRIGGER trg_lending_requests_updated_at
BEFORE UPDATE ON lending_requests
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_lending_items_updated_at ON lending_request_items;
CREATE TRIGGER trg_lending_items_updated_at
BEFORE UPDATE ON lending_request_items
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 5. SEED DATA AWAL
-- ============================================================================

-- Master Entities
INSERT INTO entities (name) VALUES
    ('Lippo Karawaci'),
    ('Lippo Cikarang'),
    ('Tanjung Bunga')
ON CONFLICT (name) DO NOTHING;

-- Master Divisions
INSERT INTO divisions (name) VALUES
    ('Legal'),
    ('PSAS'),
    ('Corsec'),
    ('LAC'),
    ('Permit'),
    ('Finance'),
    ('Planning')
ON CONFLICT (name) DO NOTHING;

-- Demo Users (Password semua akun demo: password123)
INSERT INTO users (username, password_hash, full_name, email, role, entity_id, division_id)
VALUES
    (
        'viookta.intern',
        crypt('password123', gen_salt('bf', 10)),
        'Karyawan Intern',
        'viookta.intern@lippoland.id',
        'requestor',
        (SELECT id FROM entities WHERE name = 'Lippo Karawaci'),
        (SELECT id FROM divisions WHERE name = 'Corsec')
    ),
    (
        'it.intern',
        crypt('password123', gen_salt('bf', 10)),
        'IT Intern',
        'it.intern@lippokarawaci.co.id',
        'requestor',
        (SELECT id FROM entities WHERE name = 'Lippo Karawaci'),
        (SELECT id FROM divisions WHERE name = 'PSAS')
    ),
    (
        'alifia.superior',
        crypt('password123', gen_salt('bf', 10)),
        'Alifia Oktavianingsih',
        'oktaviaalifia5@gmail.com',
        'superior',
        (SELECT id FROM entities WHERE name = 'Lippo Karawaci'),
        (SELECT id FROM divisions WHERE name = 'Legal')
    ),
    (
        'dian.eryanto',
        crypt('password123', gen_salt('bf', 10)),
        'Dian Eryanto',
        'Dian.Eryanto@lippoland.id',
        'superior',
        (SELECT id FROM entities WHERE name = 'Lippo Karawaci'),
        (SELECT id FROM divisions WHERE name = 'Corsec')
    ),
    (
        'nicholas.suryatama',
        crypt('password123', gen_salt('bf', 10)),
        'Nicholas Suryatama',
        'Nicholas.Suryatama@lippoland.id',
        'superior',
        (SELECT id FROM entities WHERE name = 'Lippo Cikarang'),
        (SELECT id FROM divisions WHERE name = 'PSAS')
    ),
    (
        'custody.admin',
        crypt('password123', gen_salt('bf', 10)),
        'Tim Custody',
        'custody@lippoland.id',
        'custody',
        (SELECT id FROM entities WHERE name = 'Lippo Karawaci'),
        (SELECT id FROM divisions WHERE name = 'Legal')
    )
ON CONFLICT (username) DO NOTHING;

-- Master Documents (Contoh data untuk modal Search Document)
INSERT INTO documents (certificate_no, desa, document_name, company_name) VALUES
    ('951', 'Kelapa Dua', 'Kemang West 6', 'PT ADHI UTAMA DINAMIKA'),
    ('954', 'Cipete Utara', 'Kemang West 10', 'PT ADHI UTAMA DINAMIKA'),
    ('955', 'Cipete Utara', 'Kemang West 11', 'PT ADHI UTAMA DINAMIKA'),
    ('956', 'Cipete Utara', 'Kemang West 12', 'PT ADHI UTAMA DINAMIKA'),
    ('957', 'Cipete Utara', 'Kemang West 13', 'PT ADHI UTAMA DINAMIKA'),
    ('958', 'Cipete Utara', 'Kemang West 14', 'PT ADHI UTAMA DINAMIKA'),
    ('959', 'Cipete Utara', 'Kemang West 15', 'PT ADHI UTAMA DINAMIKA'),
    ('960', 'Cipete Utara', 'Kemang West 16', 'PT ADHI UTAMA DINAMIKA'),
    ('2991', 'Kelapa Dua', '2991/Kelapa Dua', 'PT PRUDENTIAL APARTEMENT DEVELOPMENT'),
    ('2722', 'Kembangan Selatan', 'Kembangan Selatan 13', 'PT MANDIRI CIPTA GEMILANG'),
    ('2623', 'Kembangan Selatan', 'Kembangan Selatan 14', 'PT MANDIRI CIPTA GEMILANG'),
    ('2685', 'Kembangan Selatan', 'Kembangan Selatan 10', 'PT MANDIRI CIPTA GEMILANG'),
    ('2686', 'Kembangan Selatan', 'Kembangan Selatan 11', 'PT MANDIRI CIPTA GEMILANG'),
    ('Cicau 57', 'Cicau', 'Cicau 57', 'PT Lippo Cikarang Tbk'),
    ('SUKARESMI 204', 'Sukaresmi', 'Sukaresmi 204', 'PT Lippo Cikarang Tbk'),
    ('785', 'Cipete Utara', 'Cipete Utara 2', 'PT PERSADA MANDIRI ABADI'),
    ('MTD-101', 'Tanjung Bunga', 'Tanjung Bunga Blok A1', 'PT Makassar Tourism Development')
ON CONFLICT (certificate_no) DO NOTHING;

-- Contoh 1 Transaksi Awal (Status: Submitted - Siap di-review Atasan)
INSERT INTO lending_requests (
    request_number, requestor_id, entity_id, division_id, superior_id,
    request_date, requestor_name, requestor_email, requestor_username, superior_email, status
)
SELECT
    'LND-2026-0001',
    u_req.id,
    e.id,
    d.id,
    u_sup.id,
    CURRENT_DATE,
    u_req.full_name,
    u_req.email,
    u_req.username,
    u_sup.email,
    'Submitted'
FROM users u_req, entities e, divisions d, users u_sup
WHERE u_req.username = 'viookta.intern'
  AND e.name = 'Lippo Karawaci'
  AND d.name = 'Corsec'
  AND u_sup.username = 'alifia.superior'
ON CONFLICT (request_number) DO NOTHING;

INSERT INTO lending_request_items (
    lending_request_id, document_id, request_type, document_category,
    request_purpose, return_date, item_status
)
SELECT
    lr.id,
    doc.id,
    'Peminjaman',
    'Sertifikat Asli',
    'AJB',
    CURRENT_DATE + INTERVAL '14 days',
    'Booked'
FROM lending_requests lr
JOIN documents doc ON doc.certificate_no = '951'
WHERE lr.request_number = 'LND-2026-0001'
  AND NOT EXISTS (
      SELECT 1 FROM lending_request_items lri
      WHERE lri.lending_request_id = lr.id AND lri.document_id = doc.id
  );

-- Contoh 1 Transaksi Awal (Status: Borrowed - Muncul di List & Report)
INSERT INTO lending_requests (
    request_number, requestor_id, entity_id, division_id, superior_id,
    request_date, requestor_name, requestor_email, requestor_username, superior_email, status
)
SELECT
    'LND-2026-0002',
    u_req.id,
    e.id,
    d.id,
    u_sup.id,
    CURRENT_DATE - INTERVAL '3 days',
    u_req.full_name,
    u_req.email,
    u_req.username,
    u_sup.email,
    'Borrowed'
FROM users u_req, entities e, divisions d, users u_sup
WHERE u_req.username = 'it.intern'
  AND e.name = 'Lippo Karawaci'
  AND d.name = 'PSAS'
  AND u_sup.username = 'dian.eryanto'
ON CONFLICT (request_number) DO NOTHING;

INSERT INTO lending_request_items (
    lending_request_id, document_id, request_type, document_category,
    request_purpose, return_date, received_date, item_status
)
SELECT
    lr.id,
    doc.id,
    'Peminjaman',
    'Sertifikat Asli',
    'Pemecahan PBB',
    CURRENT_DATE + INTERVAL '30 days',
    CURRENT_DATE - INTERVAL '1 day',
    'Borrowed'
FROM lending_requests lr
JOIN documents doc ON doc.certificate_no = '2685'
WHERE lr.request_number = 'LND-2026-0002'
  AND NOT EXISTS (
      SELECT 1 FROM lending_request_items lri
      WHERE lri.lending_request_id = lr.id AND lri.document_id = doc.id
  );

INSERT INTO lending_approvals (
    lending_request_id, approver_id, approver_role, approver_name, approver_email, action, description
)
SELECT
    lr.id, u.id, 'superior', u.full_name, u.email, 'Approved', 'oke'
FROM lending_requests lr, users u
WHERE lr.request_number = 'LND-2026-0002' AND u.username = 'dian.eryanto'
  AND NOT EXISTS (
      SELECT 1 FROM lending_approvals la
      WHERE la.lending_request_id = lr.id AND la.approver_role = 'superior'
  );

INSERT INTO lending_approvals (
    lending_request_id, approver_id, approver_role, approver_name, approver_email, action, description
)
SELECT
    lr.id, u.id, 'custody', u.full_name, u.email, 'Approved', 'Dokumen tersedia dan disetujui'
FROM lending_requests lr, users u
WHERE lr.request_number = 'LND-2026-0002' AND u.username = 'custody.admin'
  AND NOT EXISTS (
      SELECT 1 FROM lending_approvals la
      WHERE la.lending_request_id = lr.id AND la.approver_role = 'custody'
  );