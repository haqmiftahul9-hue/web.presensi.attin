-- ==============================================================================
-- ATTIN SMARTSCHOOL SYSTEM - SKEMA DATABASE SUPABASE LENGKAP & IDEMPOTENT (POSTGRESQL)
-- ==============================================================================
-- Skema ini dirancang khusus agar aman dijalankan berkali-kali (Re-run Safe /
-- Idempotent) di Supabase SQL Editor tanpa error "already exists".
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. EKSTENSI DATABASE
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 2. TIPE ENUM (DOMAIN VALUES)
-- ------------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM (
    'Superadmin',
    'Admin Unit',
    'Guru',
    'Kepala Sekolah',
    'Petugas Presensi'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Tambah nilai enum untuk database yang sudah ada (idempotent)
DO $$ BEGIN
  ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'Kepala Sekolah';
  ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'Petugas Presensi';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.employment_status AS ENUM (
    'Guru Magang',
    'Guru Kontrak',
    'Guru Tetap Yayasan',
    'Pegawai Magang',
    'Pegawai Kontrak',
    'Pegawai Tetap Yayasan'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_status AS ENUM (
    'Tepat Waktu',
    'Terlambat',
    'Alpha',
    'Izin',
    'Sakit',
    'Hari Libur'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_method AS ENUM (
    'Face Recognition',
    'QR Code',
    'Manual'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.leave_status AS ENUM (
    'Menunggu',
    'Menunggu Kepsek',
    'Menunggu Superadmin',
    'Disetujui',
    'Ditolak'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Tambah nilai enum leave_status untuk database yang sudah ada (idempotent)
DO $$ BEGIN
  ALTER TYPE public.leave_status ADD VALUE IF NOT EXISTS 'Menunggu Kepsek';
  ALTER TYPE public.leave_status ADD VALUE IF NOT EXISTS 'Menunggu Superadmin';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------------------
-- 3. FUNGSI UTILITAS: AUTO-UPDATE TIMESTAMP
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------------------------
-- 4. TABEL: UNIT SEKOLAH (TKIT, SDIT, SMPIT, SMAIT)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.units (
  id VARCHAR(10) PRIMARY KEY, -- 'tk', 'sd', 'smp', 'sma'
  kode VARCHAR(50) NOT NULL UNIQUE,
  nama VARCHAR(150) NOT NULL,
  alamat TEXT,
  telepon VARCHAR(50),
  email VARCHAR(100),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  radius_meter INTEGER NOT NULL DEFAULT 50,
  geofence_active BOOLEAN NOT NULL DEFAULT true,
  icon VARCHAR(50) DEFAULT 'school',
  logo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_units_updated_at ON public.units;
CREATE TRIGGER set_units_updated_at
BEFORE UPDATE ON public.units
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 5. TABEL: ATURAN JAM KERJA GLOBAL (WIB)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.work_schedules (
  id SERIAL PRIMARY KEY,
  hari_index SMALLINT NOT NULL UNIQUE, -- 0=Minggu, 1=Senin, ..., 6=Sabtu
  nama_hari VARCHAR(20) NOT NULL,
  jam_masuk TIME,
  jam_pulang TIME,
  is_hari_kerja BOOLEAN NOT NULL DEFAULT true,
  toleransi_menit INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 6. TABEL: DATA GURU & PEGAWAI
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff (
  id BIGSERIAL PRIMARY KEY,
  niy VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  role VARCHAR(100) NOT NULL, -- Jabatan manual, e.g. "Guru PAI", "Guru Sentra"
  unit_id VARCHAR(10) REFERENCES public.units(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Aktif' CHECK (status IN ('Aktif', 'Nonaktif')),
  status_pegawai public.employment_status NOT NULL DEFAULT 'Guru Tetap Yayasan',
  pendidikan_asal VARCHAR(150), -- Pendidikan Asal kampus/instansi
  pend_terakhir VARCHAR(50),    -- Jenjang: D3, S1, S2, S3
  jurusan VARCHAR(150),
  gelar VARCHAR(50),
  tempat_lahir VARCHAR(100),
  tanggal_lahir DATE,
  jenis_kelamin VARCHAR(20) CHECK (jenis_kelamin IN ('Laki-laki', 'Perempuan')),
  alamat TEXT,
  kontak VARCHAR(30),
  email VARCHAR(150),
  tanggal_masuk DATE,
  foto_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_niy ON public.staff(niy);
CREATE INDEX IF NOT EXISTS idx_staff_unit ON public.staff(unit_id);
CREATE INDEX IF NOT EXISTS idx_staff_status ON public.staff(status);

DROP TRIGGER IF EXISTS set_staff_updated_at ON public.staff;
CREATE TRIGGER set_staff_updated_at
BEFORE UPDATE ON public.staff
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 6b. TABEL: PENGUMUMAN (ANNOUNCEMENTS) SUPERADMIN/ADMIN → MOBILE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.announcements (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author TEXT,
  target TEXT NOT NULL DEFAULT 'all', -- 'all' atau NIY pegawai (target tertentu)
  target_unit TEXT, -- null = semua unit, atau id unit
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ
);

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon read announcements" ON public.announcements;
DROP POLICY IF EXISTS "anon insert announcements" ON public.announcements;
DROP POLICY IF EXISTS "anon delete announcements" ON public.announcements;
CREATE POLICY "anon read announcements" ON public.announcements FOR SELECT USING (true);
CREATE POLICY "anon insert announcements" ON public.announcements FOR INSERT WITH CHECK (true);
CREATE POLICY "anon delete announcements" ON public.announcements FOR DELETE USING (true);

-- ------------------------------------------------------------------------------
-- 7. TABEL: BIOMETRIK PENDAFTARAN WAJAH (FACE-API.JS 128-D EMBEDDINGS)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_faces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id BIGINT NOT NULL UNIQUE REFERENCES public.staff(id) ON DELETE CASCADE,
  niy VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  descriptor JSONB NOT NULL, -- Array 128 float biometrik wajah
  photo_url TEXT,           -- Snapshot foto wajah saat registrasi
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_faces_staff_id ON public.staff_faces(staff_id);
CREATE INDEX IF NOT EXISTS idx_staff_faces_niy ON public.staff_faces(niy);

DROP TRIGGER IF EXISTS set_staff_faces_updated_at ON public.staff_faces;
CREATE TRIGGER set_staff_faces_updated_at
BEFORE UPDATE ON public.staff_faces
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 8. TABEL: PENGGUNA APLIKASI (SINKRON DENGAN AUTH.USERS SUPABASE)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username VARCHAR(50) UNIQUE,
  niy VARCHAR(30) UNIQUE,
  email VARCHAR(150) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  role public.user_role NOT NULL DEFAULT 'Guru',
  unit_id VARCHAR(10) REFERENCES public.units(id) ON DELETE SET NULL,
  staff_id BIGINT REFERENCES public.staff(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Aktif' CHECK (status IN ('Aktif', 'Nonaktif')),
  must_change_password BOOLEAN NOT NULL DEFAULT false,
  avatar_url TEXT,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_niy ON public.users(niy);
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users(role);
CREATE INDEX IF NOT EXISTS idx_users_unit_id ON public.users(unit_id);

DROP TRIGGER IF EXISTS set_users_updated_at ON public.users;
CREATE TRIGGER set_users_updated_at
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 9. TABEL: PRESENSI & RIWAYAT KEHADIRAN PEGAWAI
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance (
  id BIGSERIAL PRIMARY KEY,
  staff_id BIGINT NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  tanggal DATE NOT NULL,
  hari VARCHAR(20) NOT NULL,
  jam_kerja VARCHAR(50) NOT NULL DEFAULT '07:10 - 16:00',
  jam_masuk TIME,
  jam_pulang TIME,
  status public.attendance_status NOT NULL DEFAULT 'Tepat Waktu',
  late_minutes INTEGER NOT NULL DEFAULT 0,
  method public.attendance_method NOT NULL DEFAULT 'Face Recognition',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  distance_meters DOUBLE PRECISION,
  outside_radius BOOLEAN NOT NULL DEFAULT false,
  face_confidence NUMERIC(5, 2),        -- Skor kecocokan wajah saat datang (persen)
  face_snapshot_url TEXT,               -- Foto verifikasi check-in (kompatibilitas bawaan)
  face_snapshot_masuk_url TEXT,         -- Foto scan wajah terkompresi saat datang
  face_snapshot_pulang_url TEXT,        -- Foto scan wajah terkompresi saat pulang
  face_confidence_masuk NUMERIC(5, 2),  -- Skor kecocokan wajah saat datang (%)
  face_confidence_pulang NUMERIC(5, 2), -- Skor kecocokan wajah saat pulang (%)
  photo_bucket VARCHAR(50),             -- Nama storage bucket per unit (misal: 'presensi-sd')
  presensi_id TEXT UNIQUE,             -- Kunci idempotensi untuk presensi bersamaan
  catatan TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT attendance_staff_date_unique UNIQUE (staff_id, tanggal)
);

-- Kolom tambahan idempotent jika tabel attendance sudah ada sebelumnya di Supabase
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS face_snapshot_masuk_url TEXT;
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS face_snapshot_pulang_url TEXT;
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS face_confidence_masuk NUMERIC(5, 2);
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS face_confidence_pulang NUMERIC(5, 2);
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS photo_bucket VARCHAR(50);
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS presensi_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_presensi_id ON public.attendance(presensi_id) WHERE presensi_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_attendance_staff_id ON public.attendance(staff_id);
CREATE INDEX IF NOT EXISTS idx_attendance_unit_id ON public.attendance(unit_id);
CREATE INDEX IF NOT EXISTS idx_attendance_tanggal ON public.attendance(tanggal);
CREATE INDEX IF NOT EXISTS idx_attendance_status ON public.attendance(status);
CREATE INDEX IF NOT EXISTS idx_attendance_photo_bucket ON public.attendance(photo_bucket);

DROP TRIGGER IF EXISTS set_attendance_updated_at ON public.attendance;
CREATE TRIGGER set_attendance_updated_at
BEFORE UPDATE ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 10. TABEL: PENGAJUAN IZIN & CUTI PEGAWAI
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leaves (
  id BIGSERIAL PRIMARY KEY,
  staff_id BIGINT NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  jenis VARCHAR(50) NOT NULL, -- 'Sakit', 'Izin Pribadi', 'Cuti Tahunan', 'Cuti Melahirkan', dll
  tanggal_mulai DATE NOT NULL,
  tanggal_selesai DATE NOT NULL,
  durasi_hari INTEGER NOT NULL DEFAULT 1,
  periode VARCHAR(100) NOT NULL, -- Format display, misal: "16-18 Sep 2026"
  alasan TEXT NOT NULL,
  lampiran_url TEXT,
  lampiran_nama TEXT,
  lampiran_tipe VARCHAR(100),
  lampiran_ukuran INTEGER,
  status public.leave_status NOT NULL DEFAULT 'Menunggu',
  tahap_approval INTEGER NOT NULL DEFAULT 1,
  approval_kepsek JSONB DEFAULT '{"status": "Menunggu", "approverName": null, "approverRole": "Kepala Sekolah", "tanggal": null, "catatan": null}'::jsonb,
  approval_superadmin JSONB DEFAULT '{"status": "Menunggu", "approverName": null, "approverRole": "Superadmin", "tanggal": null, "catatan": null}'::jsonb,
  rejected_stage VARCHAR(50),
  catatan_penolakan TEXT,
  -- Kolom data formulir permohonan cuti resmi (PDF)
  tanggal_masuk_kembali DATE,
  alamat_cuti TEXT,
  telp_cuti VARCHAR(30),
  kategori_cuti VARCHAR(30),
  sub_jenis_dispensasi VARCHAR(100),
  anak_ke INTEGER,
  hak_cuti INTEGER,
  durasi_diambil INTEGER,
  sisa_cuti INTEGER,
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Kolom tambahan idempotent jika tabel leaves sudah ada sebelumnya di Supabase
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS lampiran_nama TEXT;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS lampiran_tipe VARCHAR(100);
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS lampiran_ukuran INTEGER;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS tahap_approval INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS approval_kepsek JSONB DEFAULT '{"status": "Menunggu", "approverName": null, "approverRole": "Kepala Sekolah", "tanggal": null, "catatan": null}'::jsonb;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS approval_superadmin JSONB DEFAULT '{"status": "Menunggu", "approverName": null, "approverRole": "Superadmin", "tanggal": null, "catatan": null}'::jsonb;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS rejected_stage VARCHAR(50);
-- Kolom data formulir permohonan cuti resmi (PDF)
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS tanggal_masuk_kembali DATE;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS alamat_cuti TEXT;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS telp_cuti VARCHAR(30);
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS kategori_cuti VARCHAR(30);
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS sub_jenis_dispensasi VARCHAR(100);
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS anak_ke INTEGER;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS hak_cuti INTEGER;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS durasi_diambil INTEGER;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS sisa_cuti INTEGER;

CREATE INDEX IF NOT EXISTS idx_leaves_staff_id ON public.leaves(staff_id);
CREATE INDEX IF NOT EXISTS idx_leaves_unit_id ON public.leaves(unit_id);
CREATE INDEX IF NOT EXISTS idx_leaves_status ON public.leaves(status);
CREATE INDEX IF NOT EXISTS idx_leaves_tahap_approval ON public.leaves(tahap_approval);
CREATE INDEX IF NOT EXISTS idx_leaves_tanggal_mulai ON public.leaves(tanggal_mulai);
CREATE INDEX IF NOT EXISTS idx_leaves_lampiran_url ON public.leaves(lampiran_url) WHERE lampiran_url IS NOT NULL;

DROP TRIGGER IF EXISTS set_leaves_updated_at ON public.leaves;
CREATE TRIGGER set_leaves_updated_at
BEFORE UPDATE ON public.leaves
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 11. TABEL: LOG AKTIVITAS & AUDIT TRAIL
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor VARCHAR(150) NOT NULL,
  role VARCHAR(50) NOT NULL,
  action VARCHAR(50) NOT NULL, -- 'Tambah', 'Ubah', 'Hapus', 'Setujui', 'Tolak', 'Reset Password', 'Login'
  target VARCHAR(150),
  desc_text TEXT,
  ip_address VARCHAR(45),
  unit_id VARCHAR(10) REFERENCES public.units(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_logs_created_at ON public.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_user_id ON public.activity_logs(user_id);

-- ------------------------------------------------------------------------------
-- 12. TABEL: PENGATURAN GLOBAL SISTEM (SINGLE ROW)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.global_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nama_aplikasi VARCHAR(100) NOT NULL DEFAULT 'Attin Smartschool System',
  tagline VARCHAR(200) NOT NULL DEFAULT 'Sistem Presensi Kepegawaian Terpadu',
  nama_yayasan VARCHAR(150) NOT NULL DEFAULT 'Yayasan Islam Attin Indonesia',
  alamat_yayasan TEXT NOT NULL DEFAULT 'Jl. Raya Cendekia No. 45, Jakarta Selatan',
  no_whatsapp VARCHAR(30) NOT NULL DEFAULT '+62 811-9876-5432',
  email_sekretariat VARCHAR(100) NOT NULL DEFAULT 'sekretariat@attinsumbar.sch.id',
  zona_waktu VARCHAR(20) NOT NULL DEFAULT 'WIB',
  logo_yayasan_url TEXT,
  logo_per_unit JSONB NOT NULL DEFAULT '{"tk": null, "sd": null, "smp": null, "sma": null}'::jsonb,
  presensi_settings JSONB NOT NULL DEFAULT '{
    "radiusGeofenceDefault": 50,
    "lokasiAktif": true,
    "jamMasukDefault": "07:10",
    "jamPulangDefault": "16:00",
    "radiusGeofencePerUnit": {"tk": 50, "sd": 75, "smp": 50, "sma": 80}
  }'::jsonb,
  rekap_settings JSONB NOT NULL DEFAULT '{
    "formatNomorLaporan": "LPR/{UNIT}/{TAHUN}/{BULAN}/{URUT:04d}",
    "prefixDokumen": "Attin Smartschool System",
    "defaultPeriodeLaporan": "Bulanan"
  }'::jsonb,
  notifikasi_settings JSONB NOT NULL DEFAULT '{
    "emailAktif": true,
    "whatsappAktif": true,
    "approvalIzinAktif": true
  }'::jsonb,
  keamanan_settings JSONB NOT NULL DEFAULT '{
    "minimalPassword": 8,
    "wajibGantiPasswordPertama": true,
    "durasiSession": 8,
    "autoLogout": 30
  }'::jsonb,
  penandatangan JSONB NOT NULL DEFAULT '{
    "kepalaYayasan": { "nama": "", "jabatan": "Ketua Yayasan" },
    "kepalaSekolah": {
      "tk": { "nama": "", "jabatan": "Kepala TKIT Attin Sumbar" },
      "sd": { "nama": "", "jabatan": "Kepala SDIT Attin Sumbar" },
      "smp": { "nama": "", "jabatan": "Kepala SMPIT Attin Sumbar" },
      "sma": { "nama": "", "jabatan": "Kepala SMAIT Attin Sumbar" }
    },
    "petugasPresensi": {
      "yayasan": { "nama": "", "jabatan": "Petugas Presensi Yayasan" },
      "tk": { "nama": "", "jabatan": "Petugas Presensi TKIT" },
      "sd": { "nama": "", "jabatan": "Petugas Presensi SDIT" },
      "smp": { "nama": "", "jabatan": "Petugas Presensi SMPIT" },
      "sma": { "nama": "", "jabatan": "Petugas Presensi SMAIT" }
    },
    "adminTU": {
      "kepalaTU": { "nama": "", "jabatan": "Kepala Tata Usaha" },
      "operatorSistem": { "nama": "", "jabatan": "Operator Sistem" }
    }
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_global_settings_updated_at ON public.global_settings;
CREATE TRIGGER set_global_settings_updated_at
BEFORE UPDATE ON public.global_settings
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 13. PROSEDUR DATABASE: KALKULASI STATUS KEHADIRAN OTOMATIS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calculate_attendance_status(
  p_tanggal DATE,
  p_jam_masuk TIME
)
RETURNS TABLE (
  status public.attendance_status,
  late_minutes INTEGER,
  hari_nama VARCHAR(20),
  jam_kerja_teks VARCHAR(50)
) AS $$
DECLARE
  v_hari_idx SMALLINT;
  v_jam_batas TIME;
  v_jam_pulang TIME;
  v_nama_hari VARCHAR(20);
  v_diff_seconds INTEGER;
  v_late_m INTEGER := 0;
  v_status public.attendance_status;
BEGIN
  v_hari_idx := EXTRACT(DOW FROM p_tanggal)::SMALLINT;

  SELECT ws.nama_hari, ws.jam_masuk, ws.jam_pulang
  INTO v_nama_hari, v_jam_batas, v_jam_pulang
  FROM public.work_schedules ws
  WHERE ws.hari_index = v_hari_idx;

  -- Jika hari Minggu atau tidak ada jam masuk (Hari Libur)
  IF v_jam_batas IS NULL THEN
    RETURN QUERY SELECT 'Hari Libur'::public.attendance_status, 0, v_nama_hari, 'Hari Libur'::VARCHAR;
    RETURN;
  END IF;

  -- Jika belum ada jam masuk
  IF p_jam_masuk IS NULL THEN
    RETURN QUERY SELECT 'Alpha'::public.attendance_status, 0, v_nama_hari, (v_jam_batas || ' - ' || COALESCE(v_jam_pulang::text, 'Selesai'))::VARCHAR;
    RETURN;
  END IF;

  -- Hitung selisih detik jam masuk vs batas jam masuk
  v_diff_seconds := EXTRACT(EPOCH FROM (p_jam_masuk - v_jam_batas))::INTEGER;

  IF v_diff_seconds > 0 THEN
    v_late_m := CEIL(v_diff_seconds / 60.0)::INTEGER;
    v_status := 'Terlambat'::public.attendance_status;
  ELSE
    v_late_m := 0;
    v_status := 'Tepat Waktu'::public.attendance_status;
  END IF;

  RETURN QUERY SELECT 
    v_status, 
    v_late_m, 
    v_nama_hari, 
    (TO_CHAR(v_jam_batas, 'HH24:MI') || ' - ' || COALESCE(TO_CHAR(v_jam_pulang, 'HH24:MI'), 'Bebas Pulang'))::VARCHAR;
END;
$$ LANGUAGE plpgsql STABLE;

-- ------------------------------------------------------------------------------
-- 14. TRIGGER: AUTO SINKRON AUTH.USERS -> PUBLIC.USERS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  v_meta JSONB;
BEGIN
  v_meta := NEW.raw_user_meta_data;
  INSERT INTO public.users (
    id,
    email,
    name,
    username,
    niy,
    role,
    unit_id,
    staff_id,
    status
  ) VALUES (
    NEW.id,
    NEW.email,
    COALESCE(v_meta->>'name', split_part(NEW.email, '@', 1)),
    COALESCE(v_meta->>'username', split_part(NEW.email, '@', 1)),
    v_meta->>'niy',
    COALESCE((v_meta->>'role')::public.user_role, 'Guru'::public.user_role),
    v_meta->>'unit_id',
    (v_meta->>'staff_id')::BIGINT,
    'Aktif'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = COALESCE(EXCLUDED.name, public.users.name),
    updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ------------------------------------------------------------------------------
-- 15. ROW LEVEL SECURITY (RLS) POLICIES
-- ------------------------------------------------------------------------------

-- Fungsi Helper Role & Unit Pengguna
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS public.user_role AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_current_user_unit()
RETURNS VARCHAR(10) AS $$
  SELECT unit_id FROM public.users WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_current_staff_id()
RETURNS BIGINT AS $$
  SELECT staff_id FROM public.users WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Enable RLS pada seluruh tabel
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_faces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_settings ENABLE ROW LEVEL SECURITY;

-- 15.1 Units Policies
DROP POLICY IF EXISTS "Units dapat dibaca semua pengguna" ON public.units;
CREATE POLICY "Units dapat dibaca semua pengguna" 
ON public.units FOR SELECT USING (true);

DROP POLICY IF EXISTS "Units hanya dapat dikelola Superadmin" ON public.units;
CREATE POLICY "Units hanya dapat dikelola Superadmin" 
ON public.units FOR ALL 
USING (public.get_current_user_role() = 'Superadmin');

-- 15.2 Work Schedules Policies
DROP POLICY IF EXISTS "Jadwal kerja dapat dibaca semua pengguna" ON public.work_schedules;
CREATE POLICY "Jadwal kerja dapat dibaca semua pengguna" 
ON public.work_schedules FOR SELECT USING (true);

DROP POLICY IF EXISTS "Jadwal kerja hanya dapat diubah Superadmin" ON public.work_schedules;
CREATE POLICY "Jadwal kerja hanya dapat diubah Superadmin" 
ON public.work_schedules FOR ALL 
USING (public.get_current_user_role() = 'Superadmin');

-- 15.3 Global Settings Policies
DROP POLICY IF EXISTS "Pengaturan global dapat dibaca semua pengguna" ON public.global_settings;
CREATE POLICY "Pengaturan global dapat dibaca semua pengguna" 
ON public.global_settings FOR SELECT USING (true);

DROP POLICY IF EXISTS "Pengaturan global hanya dapat diubah Superadmin" ON public.global_settings;
CREATE POLICY "Pengaturan global hanya dapat diubah Superadmin" 
ON public.global_settings FOR ALL 
USING (public.get_current_user_role() = 'Superadmin');

-- 15.4 Staff Policies
DROP POLICY IF EXISTS "Staff dibaca oleh Superadmin, Admin Unit (sesuai unit), atau Guru (diri sendiri)" ON public.staff;
DROP POLICY IF EXISTS "Staff dibaca oleh Superadmin, Admin Unit (sesuai unit), Kepala Sekolah (sesuai unit), atau Guru (diri sendiri)" ON public.staff;
CREATE POLICY "Staff dibaca oleh Superadmin, Admin Unit (sesuai unit), Kepala Sekolah (sesuai unit), atau Guru (diri sendiri)" 
ON public.staff FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Petugas Presensi', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND id = public.get_current_staff_id())
  OR auth.uid() IS NULL
);

DROP POLICY IF EXISTS "Staff dikelola Superadmin & Admin Unit (sesuai unit)" ON public.staff;
CREATE POLICY "Staff dikelola Superadmin & Admin Unit (sesuai unit)" 
ON public.staff FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() = 'Admin Unit' AND (unit_id = public.get_current_user_unit() OR unit_id IS NULL))
);

-- 15.5 Staff Faces Policies (Biometrik Wajah)
DROP POLICY IF EXISTS "Wajah biometrik dapat dibaca Superadmin, Admin Unit, atau diri sendiri" ON public.staff_faces;
CREATE POLICY "Wajah biometrik dapat dibaca Superadmin, Admin Unit, atau diri sendiri" 
ON public.staff_faces FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah') AND staff_id = public.get_current_staff_id())
  OR public.get_current_user_role() IN ('Admin Unit', 'Petugas Presensi')
  OR auth.uid() IS NULL  -- izin baca untuk anon (mobile app tanpa login Supabase)
);

DROP POLICY IF EXISTS "Pendaftaran wajah dapat dilakukan oleh user yang bersangkutan atau Admin" ON public.staff_faces;
DROP POLICY IF EXISTS "Admin dapat mengelola wajah biometrik" ON public.staff_faces;
DROP POLICY IF EXISTS "Anon dapat mendaftar & membaca wajah sendiri (mobile)" ON public.staff_faces;
DROP POLICY IF EXISTS "Anon dapat menyimpan pendaftaran wajah (mobile)" ON public.staff_faces;
DROP POLICY IF EXISTS "Anon dapat memperbarui wajah sendiri (mobile)" ON public.staff_faces;
CREATE POLICY "Admin dapat mengelola wajah biometrik" 
ON public.staff_faces FOR ALL USING (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
);
CREATE POLICY "Anon dapat mendaftar & membaca wajah sendiri (mobile)" 
ON public.staff_faces FOR SELECT USING (auth.uid() IS NULL);
CREATE POLICY "Anon dapat menyimpan pendaftaran wajah (mobile)" 
ON public.staff_faces FOR INSERT WITH CHECK (auth.uid() IS NULL);
CREATE POLICY "Anon dapat memperbarui wajah sendiri (mobile)" 
ON public.staff_faces FOR UPDATE USING (auth.uid() IS NULL);

-- 15.6 Users Policies
DROP POLICY IF EXISTS "Pengguna dapat membaca profil sendiri atau Superadmin/Admin Unit" ON public.users;
CREATE POLICY "Pengguna dapat membaca profil sendiri atau Superadmin/Admin Unit" 
ON public.users FOR SELECT USING (
  id = auth.uid()
  OR public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() = 'Admin Unit' AND unit_id = public.get_current_user_unit())
);

DROP POLICY IF EXISTS "Pengguna hanya dapat dimutasi oleh Superadmin" ON public.users;
CREATE POLICY "Pengguna hanya dapat dimutasi oleh Superadmin" 
ON public.users FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR id = auth.uid()
);

-- 15.7 Attendance Policies
DROP POLICY IF EXISTS "Presensi dibaca Superadmin, Admin Unit (unitnya), atau Guru (milik sendiri)" ON public.attendance;
DROP POLICY IF EXISTS "Presensi dibaca Superadmin, Admin Unit (unitnya), Kepala Sekolah (milik sendiri), atau Guru (milik sendiri)" ON public.attendance;
CREATE POLICY "Presensi dibaca Superadmin, Admin Unit (unitnya), Kepala Sekolah (milik sendiri), atau Guru (milik sendiri)" 
ON public.attendance FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() IN ('Admin Unit', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah') AND staff_id = public.get_current_staff_id())
);

DROP POLICY IF EXISTS "Presensi ditambahkan oleh Pegawai bersangkutan atau Admin" ON public.attendance;
DROP POLICY IF EXISTS "Presensi ditambahkan oleh Pegawai bersangkutan atau Admin (Kepala Sekolah)" ON public.attendance;
CREATE POLICY "Presensi ditambahkan oleh Pegawai bersangkutan atau Admin (Kepala Sekolah)" 
ON public.attendance FOR INSERT WITH CHECK (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit', 'Petugas Presensi')
  OR (public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah') AND staff_id = public.get_current_staff_id())
);

DROP POLICY IF EXISTS "Presensi diubah oleh Superadmin atau Admin Unit" ON public.attendance;
CREATE POLICY "Presensi diubah oleh Superadmin atau Admin Unit" 
ON public.attendance FOR UPDATE USING (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
);

-- 15.8 Leaves Policies (Cuti & Izin)
DROP POLICY IF EXISTS "Cuti dibaca Superadmin, Admin Unit (unitnya), atau Guru (milik sendiri)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti dibaca Superadmin, Admin Unit (unitnya), Kepala Sekolah (unitnya), atau Guru (milik sendiri)" ON public.leaves;
CREATE POLICY "Cuti dibaca Superadmin, Admin Unit (unitnya), Kepala Sekolah (unitnya), atau Guru (milik sendiri)" 
ON public.leaves FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Petugas Presensi', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND staff_id = public.get_current_staff_id())
);

DROP POLICY IF EXISTS "Cuti diajukan oleh Guru (diri sendiri) atau Admin" ON public.leaves;
DROP POLICY IF EXISTS "Cuti diajukan oleh Guru/Kepala Sekolah (diri sendiri) atau Admin" ON public.leaves;
CREATE POLICY "Cuti diajukan oleh Guru/Kepala Sekolah (diri sendiri) atau Admin" 
ON public.leaves FOR INSERT WITH CHECK (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
  OR (public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah') AND staff_id = public.get_current_staff_id())
);

DROP POLICY IF EXISTS "Cuti disetujui/ditolak oleh Superadmin atau Admin Unit" ON public.leaves;
DROP POLICY IF EXISTS "Cuti disetujui/ditolak oleh Superadmin, Admin Unit, atau Kepala Sekolah (unitnya)" ON public.leaves;
CREATE POLICY "Cuti disetujui/ditolak oleh Superadmin, Admin Unit, atau Kepala Sekolah (unitnya)" 
ON public.leaves FOR UPDATE USING (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
);

-- 15.9 Activity Logs Policies
DROP POLICY IF EXISTS "Log aktivitas dibaca Superadmin dan Admin Unit" ON public.activity_logs;
CREATE POLICY "Log aktivitas dibaca Superadmin dan Admin Unit" 
ON public.activity_logs FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() = 'Admin Unit' AND (unit_id = public.get_current_user_unit() OR unit_id IS NULL))
);

DROP POLICY IF EXISTS "Log aktivitas dibuat oleh semua sesi terautentikasi" ON public.activity_logs;
CREATE POLICY "Log aktivitas dibuat oleh semua sesi terautentikasi" 
ON public.activity_logs FOR INSERT WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 16. STORAGE BUCKETS & POLICIES (SUPABASE STORAGE)
-- ------------------------------------------------------------------------------
-- Bucket dipisahkan per unit sekolah (TK, SD, SMP, SMA, Yayasan) untuk menyimpan
-- foto scan wajah presensi (datang dan pulang) secara terstruktur & terorganisir.
-- Format foto: WebP terkompresi (< 30KB) dengan struktur folder:
-- [bucket-unit] / [masuk|pulang] / [YYYY-MM-DD] / [NIY]_[HHMMSS].webp
INSERT INTO storage.buckets (id, name, public)
VALUES 
  ('avatars', 'avatars', true),
  ('unit-logos', 'unit-logos', true),
  ('face-snapshots', 'face-snapshots', true),
  ('leave-attachments', 'leave-attachments', true),
  -- Bucket per unit sekolah untuk bukti foto presensi scan wajah datang & pulang
  ('presensi-tk', 'presensi-tk', true),
  ('presensi-sd', 'presensi-sd', true),
  ('presensi-smp', 'presensi-smp', true),
  ('presensi-sma', 'presensi-sma', true),
  ('presensi-yayasan', 'presensi-yayasan', true)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

-- Atur batas ukuran file (1MB max per foto terkompresi, 5MB max untuk lampiran berkas izin/cuti)
DO $$ BEGIN
  UPDATE storage.buckets 
  SET file_size_limit = 1048576,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']
  WHERE id IN ('presensi-tk', 'presensi-sd', 'presensi-smp', 'presensi-sma', 'presensi-yayasan', 'face-snapshots');

  UPDATE storage.buckets 
  SET file_size_limit = 5242880,
      allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  WHERE id = 'leave-attachments';
EXCEPTION
  WHEN undefined_column THEN null;
END $$;

-- Bersihkan policy storage lama bila ada agar tidak terjadi error duplicate
DROP POLICY IF EXISTS "Public Read Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Insert Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Update Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Delete Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Read Logos" ON storage.objects;
DROP POLICY IF EXISTS "Auth Upload Face Snapshots" ON storage.objects;
DROP POLICY IF EXISTS "Auth Read Face Snapshots" ON storage.objects;
DROP POLICY IF EXISTS "Anon Upload Face Snapshots" ON storage.objects;
DROP POLICY IF EXISTS "Anon Read Face Snapshots" ON storage.objects;
DROP POLICY IF EXISTS "Public Read Presensi Photos" ON storage.objects;
DROP POLICY IF EXISTS "Auth Upload Presensi Photos" ON storage.objects;
DROP POLICY IF EXISTS "Anon Upload Presensi Photos" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete Presensi Photos" ON storage.objects;
DROP POLICY IF EXISTS "Public Read Leave Attachments" ON storage.objects;
DROP POLICY IF EXISTS "Auth Upload Leave Attachments" ON storage.objects;
DROP POLICY IF EXISTS "Anon Upload Leave Attachments" ON storage.objects;
DROP POLICY IF EXISTS "Auth Read Leave Attachments" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete Leave Attachments" ON storage.objects;

-- Buat ulang policy storage
CREATE POLICY "Public Read Avatars" ON storage.objects
FOR SELECT USING (bucket_id = 'avatars');

CREATE POLICY "Public Insert Avatars" ON storage.objects
FOR INSERT WITH CHECK (bucket_id = 'avatars');

CREATE POLICY "Public Update Avatars" ON storage.objects
FOR UPDATE USING (bucket_id = 'avatars');

CREATE POLICY "Public Delete Avatars" ON storage.objects
FOR DELETE USING (bucket_id = 'avatars');

CREATE POLICY "Public Read Logos" ON storage.objects
FOR SELECT USING (bucket_id = 'unit-logos');

-- Policy untuk foto bukti presensi per unit & face-snapshots:
-- 1. Baca foto publik (dashboard monitoring, rekap kehadiran, audit)
CREATE POLICY "Public Read Presensi Photos" ON storage.objects
FOR SELECT USING (bucket_id IN ('face-snapshots', 'presensi-tk', 'presensi-sd', 'presensi-smp', 'presensi-sma', 'presensi-yayasan'));

-- 2. Unggah foto oleh user terautentikasi (Guru, Petugas Presensi, Admin)
CREATE POLICY "Auth Upload Presensi Photos" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id IN ('face-snapshots', 'presensi-tk', 'presensi-sd', 'presensi-smp', 'presensi-sma', 'presensi-yayasan')
  AND auth.role() = 'authenticated'
);

-- 3. Izin anon untuk upload face snapshots (kiosk sekolah / mobile app scan presensi)
CREATE POLICY "Anon Upload Presensi Photos" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id IN ('face-snapshots', 'presensi-tk', 'presensi-sd', 'presensi-smp', 'presensi-sma', 'presensi-yayasan')
  AND auth.role() = 'anon'
);

-- 4. Hapus foto presensi hanya oleh Superadmin
CREATE POLICY "Admin Delete Presensi Photos" ON storage.objects
FOR DELETE USING (
  bucket_id IN ('face-snapshots', 'presensi-tk', 'presensi-sd', 'presensi-smp', 'presensi-sma', 'presensi-yayasan')
  AND public.get_current_user_role() = 'Superadmin'
);

-- Policy untuk surat bukti pengajuan izin/cuti:
CREATE POLICY "Public Read Leave Attachments" ON storage.objects
FOR SELECT USING (bucket_id = 'leave-attachments');

CREATE POLICY "Auth Upload Leave Attachments" ON storage.objects
FOR INSERT WITH CHECK (bucket_id = 'leave-attachments' AND auth.role() = 'authenticated');

CREATE POLICY "Anon Upload Leave Attachments" ON storage.objects
FOR INSERT WITH CHECK (bucket_id = 'leave-attachments' AND auth.role() = 'anon');

CREATE POLICY "Admin Delete Leave Attachments" ON storage.objects
FOR DELETE USING (
  bucket_id = 'leave-attachments'
  AND public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
);

-- ------------------------------------------------------------------------------
-- 17. SEED DATA AWAL (INITIAL DATA SET)
-- ------------------------------------------------------------------------------

-- 17.1 Unit Sekolah
INSERT INTO public.units (id, kode, nama, alamat, radius_meter, geofence_active, icon, latitude, longitude)
VALUES 
  ('tk', 'UNT-TK-01', 'TKIT Attin Sumbar', 'Jl. Cendekia No. 41', 50, true, 'child_care', -6.289450, 106.792340),
  ('sd', 'UNT-SD-02', 'SDIT Attin Sumbar', 'Jl. Cendekia No. 43, Cilandak', 75, true, 'school', -6.289550, 106.792440),
  ('smp', 'UNT-SMP-03', 'SMPIT Attin Sumbar', 'Jl. Cendekia No. 45', 50, true, 'school', -6.289650, 106.792540),
  ('sma', 'UNT-SMA-04', 'SMAIT Attin Sumbar', 'Jl. Cendekia No. 47', 80, true, 'school', -6.289750, 106.792640)
ON CONFLICT (id) DO UPDATE SET
  nama = EXCLUDED.nama,
  radius_meter = EXCLUDED.radius_meter,
  latitude = EXCLUDED.latitude,
  longitude = EXCLUDED.longitude;

-- 17.2 Jadwal Jam Kerja Global
INSERT INTO public.work_schedules (hari_index, nama_hari, jam_masuk, jam_pulang, is_hari_kerja)
VALUES
  (1, 'Senin', '07:10:00', '16:00:00', true),
  (2, 'Selasa', '07:10:00', '16:00:00', true),
  (3, 'Rabu', '07:10:00', '16:00:00', true),
  (4, 'Kamis', '07:10:00', '16:00:00', true),
  (5, 'Jumat', '07:10:00', NULL, true),        -- Bebas pulang
  (6, 'Sabtu', '07:30:00', '13:00:00', true),
  (0, 'Minggu', NULL, NULL, false)              -- Hari libur
ON CONFLICT (hari_index) DO UPDATE SET
  jam_masuk = EXCLUDED.jam_masuk,
  jam_pulang = EXCLUDED.jam_pulang,
  is_hari_kerja = EXCLUDED.is_hari_kerja;

-- 17.3 Pengaturan Global Yayasan
INSERT INTO public.global_settings (id, nama_aplikasi, tagline, nama_yayasan, alamat_yayasan, no_whatsapp, email_sekretariat, zona_waktu)
VALUES (
  1,
  'Attin Smartschool System',
  'Sistem Presensi Kepegawaian Terpadu',
  'Yayasan Islam Attin Indonesia',
  'Jl. Raya Cendekia No. 45, Jakarta Selatan',
  '+62 811-9876-5432',
  'sekretariat@attinsumbar.sch.id',
  'WIB'
)
ON CONFLICT (id) DO NOTHING;

-- 17.4 Data Contoh Staff (Guru & Pegawai)
INSERT INTO public.staff (id, niy, name, role, unit_id, status, status_pegawai, pendidikan_asal, pend_terakhir, jurusan, gelar, kontak, email)
VALUES
  (1, '049005069', 'Erianto, S.Ag, M.Pd.I', 'Guru PAI', 'smp', 'Aktif', 'Guru Tetap Yayasan', 'UIN Imam Bonjol', 'S2', 'Pendidikan Agama Islam', 'S.Ag, M.Pd.I', '081234567890', 'erianto@simpres.sch.id'),
  (5, '029011052', 'Irmawati, S.Pd', 'Guru Sentra', 'tk', 'Aktif', 'Guru Magang', 'Universitas Negeri Padang', 'S1', 'PAUD', 'S.Pd', '081234567894', 'irmawati@simpres.sch.id'),
  (6, '029012056', 'Risa Fadillah, S.Pd', 'Guru Biologi & Laboran', 'sma', 'Nonaktif', 'Guru Kontrak', 'Universitas Andalas', 'S1', 'Biologi', 'S.Pd', '081234567895', 'risa@simpres.sch.id'),
  (8, '049023183', 'Silvana Monica, S.Ak', 'Staf Administrasi', 'sma', 'Aktif', 'Pegawai Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'Akuntansi', 'S.Ak', '081234567897', 'silvana@simpres.sch.id'),
  (101, '021717001', 'Yulmaidar, S.Pd', 'Kepala Sekolah', 'sd', 'Aktif', 'Pegawai Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'PGSD', 'S.Pd', '081267001001', 'yulmaidar@sdit.attinsumbar.sch.id'),
  (102, '021719002', 'Mega Puspa Rina, S.Pd', 'Pegawai TU', 'sd', 'Aktif', 'Pegawai Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'Administrasi Pendidikan', 'S.Pd', '081267001002', 'mega.puspa@sdit.attinsumbar.sch.id'),
  (103, '021722003', 'Gea Ovitriyani, S.Pd', 'Pegawai TU', 'sd', 'Aktif', 'Pegawai Kontrak', 'Universitas Bung Hatta', 'S1', 'Pendidikan Ekonomi', 'S.Pd', '081267001003', 'gea.ovitriyani@sdit.attinsumbar.sch.id'),
  (104, '021720004', 'Elisa Pitriani, S.Pd', 'Operator/Pegawai', 'sd', 'Aktif', 'Pegawai Tetap Yayasan', 'STKIP PGRI Sumatera Barat', 'S1', 'Pendidikan Informatika', 'S.Pd', '081267001004', 'elisa.pitriani@sdit.attinsumbar.sch.id'),
  (105, '021719005', 'Safira Martin, S.Pd', 'Guru Kelas 1', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'PGSD', 'S.Pd', '081267001005', 'safira.martin@sdit.attinsumbar.sch.id'),
  (106, '021720006', 'Yesi Dania, S.Pd', 'Guru Kelas 2', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'PGSD', 'S.Pd', '081267001006', 'yesi.dania@sdit.attinsumbar.sch.id'),
  (107, '021721007', 'Silfha Al Jannah, S.Pd', 'Guru Kelas 3', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'UIN Imam Bonjol Padang', 'S1', 'PGMI', 'S.Pd', '081267001007', 'silfha.jannah@sdit.attinsumbar.sch.id'),
  (108, '021723008', 'Rahayu Nuraisyah, S.Pd', 'Guru Kelas 4', 'sd', 'Aktif', 'Guru Kontrak', 'Universitas Negeri Padang', 'S1', 'PGSD', 'S.Pd', '081267001008', 'rahayu.nuraisyah@sdit.attinsumbar.sch.id'),
  (109, '021720009', 'Rima Melati, S.Pd', 'Guru Kelas 5', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'Universitas Bung Hatta', 'S1', 'PGSD', 'S.Pd', '081267001009', 'rima.melati@sdit.attinsumbar.sch.id'),
  (110, '021718010', 'Aprilia Sri Wayhuni, S.Pd', 'Guru Kelas 6', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'Pendidikan Matematika', 'S.Pd', '081267001010', 'aprilia.wayhuni@sdit.attinsumbar.sch.id'),
  (111, '021722011', 'Nova Putri Ayu, S.Pd', 'Guru Tematik & Literasi', 'sd', 'Aktif', 'Guru Kontrak', 'STKIP PGRI Sumatera Barat', 'S1', 'Pendidikan Bahasa Indonesia', 'S.Pd', '081267001011', 'nova.putri@sdit.attinsumbar.sch.id'),
  (112, '021723012', 'Bella Shantika, S.Pd', 'Guru Bahasa Inggris', 'sd', 'Aktif', 'Guru Kontrak', 'Universitas Negeri Padang', 'S1', 'Pendidikan Bahasa Inggris', 'S.Pd', '081267001012', 'bella.shantika@sdit.attinsumbar.sch.id'),
  (113, '021718013', 'Nasrul, S.Pd.I.Gr', 'Guru PAI', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'UIN Imam Bonjol Padang', 'S1', 'Pendidikan Agama Islam', 'S.Pd.I.Gr', '081267001013', 'nasrul@sdit.attinsumbar.sch.id'),
  (114, '021721014', 'Reni Defrianti, S.Pd', 'Guru Tahfidz', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'UIN Imam Bonjol Padang', 'S1', 'Ilmu Al-Quran & Tafsir', 'S.Pd', '081267001014', 'reni.defrianti@sdit.attinsumbar.sch.id'),
  (115, '021719015', 'Diana Mardatillah, S.Pd.GSD', 'Guru Kelas', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'PGSD', 'S.Pd.GSD', '081267001015', 'diana.mardatillah@sdit.attinsumbar.sch.id'),
  (116, '021720016', 'Budi Prabowo, S.Pd.Gr', 'Guru PJOK', 'sd', 'Aktif', 'Guru Tetap Yayasan', 'Universitas Negeri Padang', 'S1', 'PJOK', 'S.Pd.Gr', '081267001016', 'budi.prabowo@sdit.attinsumbar.sch.id'),
  (117, '021725017', 'Shinta Harzona, S.Pd', 'Guru Seni Budaya', 'sd', 'Aktif', 'Guru Magang', 'Universitas Negeri Padang', 'S1', 'Pendidikan Seni Rupa', 'S.Pd', '081267001017', 'shinta.harzona@sdit.attinsumbar.sch.id'),
  (118, '021725018', 'Tazkia Febrina, S.Pd', 'Guru Tahfidz & Kelas', 'sd', 'Aktif', 'Guru Magang', 'UIN Imam Bonjol Padang', 'S1', 'PAI', 'S.Pd', '081267001018', 'tazkia.febrina@sdit.attinsumbar.sch.id')
ON CONFLICT (id) DO NOTHING;

-- 17.5 Data Contoh Cuti & Izin
INSERT INTO public.leaves (id, staff_id, unit_id, jenis, tanggal_mulai, tanggal_selesai, durasi_hari, periode, alasan, status)
VALUES
  (1, 108, 'sd', 'Cuti Sakit', '2026-12-03', '2026-12-04', 2, '03 Des 2026 - 04 Des 2026', 'Demam tinggi dan radang tenggorokan, anjuran istirahat dokter', 'Disetujui'),
  (2, 103, 'sd', 'Izin Pribadi', '2026-12-08', '2026-12-08', 1, '08 Des 2026', 'Mengurus administrasi kependudukan keluarga', 'Disetujui'),
  (3, 112, 'sd', 'Cuti Tahunan', '2026-12-14', '2026-12-15', 2, '14 Des 2026 - 15 Des 2026', 'Keperluan keluarga penting ke luar kota', 'Menunggu Superadmin'),
  (4, 113, 'sd', 'Izin Dinas', '2026-12-15', '2026-12-15', 1, '15 Des 2026', 'Mengikuti Workshop Kurikulum Merdeka KKG PAI', 'Menunggu Kepsek'),
  (5, 107, 'sd', 'Cuti Menikah', '2026-12-02', '2026-12-04', 3, '02 Des 2026 - 04 Des 2026', 'Pernikahan sepupu keluarga di luar kota', 'Ditolak')
ON CONFLICT (id) DO NOTHING;

-- 17.6 Data Contoh Log Aktivitas
INSERT INTO public.activity_logs (id, actor, role, action, target, desc_text, ip_address, unit_id, created_at)
VALUES
  (1, 'Yulmaidar, S.Pd', 'Kepala Sekolah', 'Setujui Tahap 1', 'Cuti • Bella Shantika, S.Pd', 'Persetujuan tahap 1 Cuti Tahunan 14–15 Des 2026', '103.144.12.8', 'sd', now() - interval '1 days'),
  (2, 'Elisa Pitriani, S.Pd', 'Admin Unit', 'Sinkron', 'Data Pegawai • SDIT Attin Sumbar', 'Pembaruan data 18 guru, pegawai TU, dan kepala sekolah SD', '103.144.12.10', 'sd', now() - interval '2 days'),
  (3, 'Bambang Hidayat, S.Kom', 'Superadmin', 'Setujui', 'Izin • Gea Ovitriyani, S.Pd', 'Setujui izin pribadi tanggal 08 Des 2026', '103.144.12.8', 'sd', now() - interval '3 days'),
  (4, 'Bambang Hidayat, S.Kom', 'Superadmin', 'Setujui', 'Sakit • Rahayu Nuraisyah, S.Pd', 'Verifikasi surat dokter & setujui cuti sakit 2 hari', '103.144.12.14', 'sd', now() - interval '5 days'),
  (5, 'Yulmaidar, S.Pd', 'Kepala Sekolah', 'Tolak', 'Cuti • Silfha Al Jannah, S.Pd', 'Penolakan cuti menikah untuk keluarga sesuai SK Yayasan', '103.144.12.8', 'sd', now() - interval '7 days')
ON CONFLICT (id) DO NOTHING;

-- Sinkronisasi Sequence ID
DO $$ BEGIN
  PERFORM setval('public.staff_id_seq', (SELECT COALESCE(MAX(id), 1) FROM public.staff));
  PERFORM setval('public.leaves_id_seq', (SELECT COALESCE(MAX(id), 1) FROM public.leaves));
  PERFORM setval('public.activity_logs_id_seq', (SELECT COALESCE(MAX(id), 1) FROM public.activity_logs));
END $$;

-- ==============================================================================
-- 18. TABEL BARU: Presensi Manual Approval, 2FA, Password Policy, Push Subscription
-- ==============================================================================

-- 18.0 Fungsi get_current_user_context untuk RLS (harus dibuat sebelum policy)
CREATE OR REPLACE FUNCTION public.get_current_user_context()
RETURNS TABLE (
    id INTEGER,
    role TEXT,
    unit_id TEXT,
    current_unit_id TEXT
) LANGUAGE plpgsql AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.id,
        s.role,
        s.unit_id,
        COALESCE(s.current_unit_id, s.unit_id)
    FROM public.staff s
    WHERE s.id = auth.uid()::INTEGER;
END $$;

-- 18.1 attendance_approvals - Persetujuan presensi manual oleh Superadmin
CREATE TABLE IF NOT EXISTS public.attendance_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id INTEGER NOT NULL,
    unit_id TEXT NOT NULL,
    requested_by INTEGER NOT NULL,
    requested_by_role TEXT NOT NULL DEFAULT 'Admin Unit',
    tanggal DATE NOT NULL,
    jam_masuk TIME,
    jam_pulang TIME,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    approved_by INTEGER,
    approved_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    method TEXT NOT NULL DEFAULT 'Manual',
    catatan TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_approvals_status ON public.attendance_approvals(status);
CREATE INDEX IF NOT EXISTS idx_attendance_approvals_staff_date ON public.attendance_approvals(staff_id, tanggal);
CREATE INDEX IF NOT EXISTS idx_attendance_approvals_created ON public.attendance_approvals(created_at);

ALTER TABLE public.attendance_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Superadmin manage all approvals" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Admin Unit manage own unit approvals" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Staff view own approvals" ON public.attendance_approvals;

CREATE POLICY "Superadmin manage all approvals" ON public.attendance_approvals
FOR ALL USING (public.get_current_user_role() = 'Superadmin');

CREATE POLICY "Admin Unit manage own unit approvals" ON public.attendance_approvals
FOR ALL USING (
    public.get_current_user_role() = 'Admin Unit'
    AND unit_id = (SELECT current_unit_id FROM public.get_current_user_context())
);

CREATE POLICY "Staff view own approvals" ON public.attendance_approvals
FOR SELECT USING (
    staff_id = (SELECT id FROM public.get_current_user_context())
    AND public.get_current_user_role() IN ('Guru', 'Kepala Sekolah')
);

-- 18.2 two_factor_secrets - Simpan secret 2FA per user
CREATE TABLE IF NOT EXISTS public.two_factor_secrets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id INTEGER NOT NULL UNIQUE,
    secret TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    backup_codes JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.two_factor_secrets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own 2FA" ON public.two_factor_secrets;
DROP POLICY IF EXISTS "Superadmin manage all 2FA" ON public.two_factor_secrets;

CREATE POLICY "Users manage own 2FA" ON public.two_factor_secrets
FOR ALL USING (
    user_id = (SELECT id FROM public.get_current_user_context())
);

CREATE POLICY "Superadmin manage all 2FA" ON public.two_factor_secrets
FOR ALL USING (public.get_current_user_role() = 'Superadmin');

-- 18.3 password_policies - Kebijakan password sistem
CREATE TABLE IF NOT EXISTS public.password_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    min_length INTEGER NOT NULL DEFAULT 8,
    require_uppercase BOOLEAN NOT NULL DEFAULT TRUE,
    require_lowercase BOOLEAN NOT NULL DEFAULT TRUE,
    require_numbers BOOLEAN NOT NULL DEFAULT TRUE,
    require_symbols BOOLEAN NOT NULL DEFAULT TRUE,
    max_age_days INTEGER NOT NULL DEFAULT 90,
    prevent_reuse_count INTEGER NOT NULL DEFAULT 5,
    lockout_attempts INTEGER NOT NULL DEFAULT 5,
    lockout_duration_minutes INTEGER NOT NULL DEFAULT 30,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

INSERT INTO public.password_policies (min_length, require_uppercase, require_lowercase, require_numbers, require_symbols, max_age_days, prevent_reuse_count, lockout_attempts, lockout_duration_minutes)
VALUES (8, TRUE, TRUE, TRUE, TRUE, 90, 5, 5, 30)
ON CONFLICT DO NOTHING;

ALTER TABLE public.password_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Superadmin manage password policies" ON public.password_policies;
DROP POLICY IF EXISTS "All view active policies" ON public.password_policies;

CREATE POLICY "Superadmin manage password policies" ON public.password_policies
FOR ALL USING (public.get_current_user_role() = 'Superadmin');

CREATE POLICY "All view active policies" ON public.password_policies
FOR SELECT USING (is_active = TRUE);

-- 18.4 push_subscriptions - Web Push subscriptions
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id INTEGER NOT NULL,
    endpoint TEXT NOT NULL,
    p256dh_key TEXT NOT NULL,
    auth_key TEXT NOT NULL,
    device_info TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Superadmin manage all push subscriptions" ON public.push_subscriptions;

CREATE POLICY "Users manage own push subscriptions" ON public.push_subscriptions
FOR ALL USING (
    user_id = (SELECT id FROM public.get_current_user_context())
);

CREATE POLICY "Superadmin manage all push subscriptions" ON public.push_subscriptions
FOR ALL USING (public.get_current_user_role() = 'Superadmin');

-- 18.6 Update RLS pada tabel attendance untuk mendukung approval flow
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff view own attendance" ON public.attendance;
DROP POLICY IF EXISTS "Admin Unit manage own unit attendance" ON public.attendance;
DROP POLICY IF EXISTS "Superadmin manage all attendance" ON public.attendance;

CREATE POLICY "Staff view own attendance" ON public.attendance
FOR SELECT USING (
    staff_id = (SELECT id FROM public.get_current_user_context())
);

CREATE POLICY "Admin Unit manage own unit attendance" ON public.attendance
FOR ALL USING (
    public.get_current_user_role() = 'Admin Unit'
    AND unit_id = (SELECT current_unit_id FROM public.get_current_user_context())
);

CREATE POLICY "Superadmin manage all attendance" ON public.attendance
FOR ALL USING (public.get_current_user_role() = 'Superadmin');

-- ==============================================================================
-- 19. BUKTI SURAT IZIN/CUTI BERSAMA ANTAR PERANGKAT (Kepala Sekolah, Admin
--     Unit, dan Superadmin)
-- ==============================================================================
-- LATAR BELAKANG
--   Berkas surat izin diunggah ke Supabase Storage (bucket `leave-attachments`),
--   sedangkan baris pengajuannya hanya tersimpan di localStorage browser.
--   Akibatnya approver yang memakai perangkat lain tidak pernah melihat berkas
--   yang diunggah pemohon.
--
--   Bagian ini membuat tabel public.leaves menjadi tempat pertukaran baris
--   pengajuan antar perangkat. Yang perlu ditambahkan HANYA kolom kunci
--   pencocokan; kolom lampiran_url / lampiran_nama / lampiran_tipe /
--   lampiran_ukuran sudah ada sejak versi skema sebelumnya.
--
-- YANG TIDAK BERUBAH
--   - Tabel public.leaves dipakai apa adanya (tidak ada tabel baru).
--   - Bucket `leave-attachments` beserta policy storage-nya tetap dipakai.
--   - Skema tetap idempotent: aman dijalankan berkali-kali di SQL Editor.
--
-- CATATAN KEAMANAN
--   Aplikasi Attin Smartschool System berjalan memakai anon key (kios/mobile tidak login ke
--   Supabase Auth), jadi peran aplikasi tidak bisa dipetakan ke auth.uid().
--   Karena itu policy di bawah mengizinkan aplikasi membaca/menulis baris
--   pengajuan. Pembatasan unit & peran tetap ditegakkan di sisi aplikasi
--   (selectScopedLeaves() di src/store/simPresStore.jsx). Bila aplikasi nanti
--   memakai Supabase Auth, policy "Cuti ... aplikasi" bisa dihapus dan hanya
--   policy berbasis peran yang dipakai.
-- ==============================================================================

-- 19.1 Kunci pencocokan antar perangkat
--   ref_id    : id pengajuan versi aplikasi (dibuat sekali saat pengajuan
--               dibuat). Dipakai sebagai target ON CONFLICT saat menyimpan.
--   staff_niy : NIY pemohon. Identifier yang stabil lintas perangkat, dipakai
--               untuk memetakan baris server ke data pegawai lokal.
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS ref_id TEXT;
ALTER TABLE public.leaves ADD COLUMN IF NOT EXISTS staff_niy VARCHAR(30);

-- 19.2 Relasi ke tabel staff & units dilepas
--   Data pegawai & unit di aplikasi adalah sumber kebenaran; tabel
--   public.staff / public.units di Supabase hanya berisi data contoh, sehingga
--   relasi wajib akan menggagalkan penyimpanan pengajuan dari perangkat lain.
ALTER TABLE public.leaves ALTER COLUMN staff_id DROP NOT NULL;
ALTER TABLE public.leaves ALTER COLUMN unit_id DROP NOT NULL;
ALTER TABLE public.leaves DROP CONSTRAINT IF EXISTS leaves_staff_id_fkey;
ALTER TABLE public.leaves DROP CONSTRAINT IF EXISTS leaves_unit_id_fkey;

CREATE UNIQUE INDEX IF NOT EXISTS idx_leaves_ref_id ON public.leaves(ref_id);
CREATE INDEX IF NOT EXISTS idx_leaves_staff_niy ON public.leaves(staff_niy);
CREATE INDEX IF NOT EXISTS idx_leaves_unit_status ON public.leaves(unit_id, status);

-- 19.3 Policy RLS untuk pertukaran data antar perangkat
DROP POLICY IF EXISTS "Cuti dibaca aplikasi (portal & mobile)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti ditambah aplikasi (portal & mobile)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti diubah aplikasi (portal & mobile)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti dihapus aplikasi (Superadmin & Admin Unit)" ON public.leaves;

CREATE POLICY "Cuti dibaca aplikasi (portal & mobile)" ON public.leaves
FOR SELECT USING (true);

CREATE POLICY "Cuti ditambah aplikasi (portal & mobile)" ON public.leaves
FOR INSERT WITH CHECK (true);

CREATE POLICY "Cuti diubah aplikasi (portal & mobile)" ON public.leaves
FOR UPDATE USING (true);

CREATE POLICY "Cuti dihapus aplikasi (Superadmin & Admin Unit)" ON public.leaves
FOR DELETE USING (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
  OR auth.role() = 'anon'
);

-- 19.4 Sinkronisasi urutan kolom id
--   Kolom id tetap menjadi kunci surrogat (dikirim server), sedangkan aplikasi
--   mencocokkan baris lewat ref_id. Tidak ada id yang diinsert manual, jadi
--   sequence tidak perlu disentuh. Bila ada INSERT manual ke public.leaves,
--   jalankan perintah berikut agar urutannya tetap benar:
--   SELECT setval('public.leaves_id_seq', (SELECT COALESCE(MAX(id), 1) FROM public.leaves));

-- ==============================================================================
-- 20. ANTI-FAKE TIME: RPC WAKTU SERVER & TRIGGER PENEGAKAN JAM POSTGRESQL
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.get_server_time(p_zona_waktu TEXT DEFAULT 'WIB')
RETURNS TABLE (
  epoch_ms BIGINT,
  server_iso TEXT,
  tanggal DATE,
  jam_detik TEXT,
  iana_timezone TEXT
) AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_tz TEXT;
  v_local TIMESTAMP;
BEGIN
  v_tz := CASE UPPER(COALESCE(p_zona_waktu, 'WIB'))
    WHEN 'WITA' THEN 'Asia/Makassar'
    WHEN 'WIT' THEN 'Asia/Jayapura'
    ELSE 'Asia/Jakarta'
  END;
  v_local := v_now AT TIME ZONE v_tz;

  RETURN QUERY SELECT
    (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT,
    TO_CHAR(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    v_local::DATE,
    TO_CHAR(v_local, 'HH24:MI:SS'),
    v_tz;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_server_time(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_server_attendance_time()
RETURNS TRIGGER AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_zona_waktu TEXT := 'WIB';
  v_tz TEXT := 'Asia/Jakarta';
  v_local TIMESTAMP;
  v_server_date DATE;
  v_server_time TIME;
  v_dow SMALLINT;
  v_jam_masuk_batas TIME;
  v_jam_pulang_batas TIME;
  v_nama_hari VARCHAR(20);
  v_late_minutes INTEGER := 0;
  v_diff_min INTEGER := 0;
BEGIN
  IF COALESCE(NEW.method::text, '') = 'Manual' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(gs.zona_waktu, 'WIB')
  INTO v_zona_waktu
  FROM public.global_settings gs
  WHERE gs.id = 1;

  v_tz := CASE UPPER(COALESCE(v_zona_waktu, 'WIB'))
    WHEN 'WITA' THEN 'Asia/Makassar'
    WHEN 'WIT' THEN 'Asia/Jayapura'
    ELSE 'Asia/Jakarta'
  END;

  v_local := v_now AT TIME ZONE v_tz;
  v_server_date := v_local::DATE;
  v_server_time := v_local::TIME(0);
  v_dow := EXTRACT(DOW FROM v_server_date)::SMALLINT;

  SELECT ws.nama_hari, ws.jam_masuk, ws.jam_pulang
  INTO v_nama_hari, v_jam_masuk_batas, v_jam_pulang_batas
  FROM public.work_schedules ws
  WHERE ws.hari_index = v_dow;

  IF v_nama_hari IS NULL THEN
    v_nama_hari := CASE v_dow
      WHEN 0 THEN 'Minggu'
      WHEN 1 THEN 'Senin'
      WHEN 2 THEN 'Selasa'
      WHEN 3 THEN 'Rabu'
      WHEN 4 THEN 'Kamis'
      WHEN 5 THEN 'Jumat'
      WHEN 6 THEN 'Sabtu'
    END;
    IF v_dow BETWEEN 1 AND 4 THEN
      v_jam_masuk_batas := TIME '07:10:00';
      v_jam_pulang_batas := TIME '16:00:00';
    ELSIF v_dow = 5 THEN
      v_jam_masuk_batas := TIME '07:10:00';
      v_jam_pulang_batas := NULL;
    ELSIF v_dow = 6 THEN
      v_jam_masuk_batas := TIME '07:30:00';
      v_jam_pulang_batas := TIME '13:00:00';
    ELSE
      v_jam_masuk_batas := NULL;
      v_jam_pulang_batas := NULL;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_jam_masuk_batas IS NULL THEN
      RAISE EXCEPTION 'Presensi ditolak oleh server: % bukan hari kerja.', v_nama_hari;
    END IF;
    IF v_server_time < (v_jam_masuk_batas - INTERVAL '60 minutes') THEN
      RAISE EXCEPTION 'Presensi masuk belum dibuka menurut waktu resmi server (%).', TO_CHAR(v_server_time, 'HH24:MI:SS');
    END IF;
    IF v_jam_pulang_batas IS NOT NULL AND v_server_time > v_jam_pulang_batas THEN
      RAISE EXCEPTION 'Jam kerja hari ini sudah berakhir menurut waktu resmi server (%).', TO_CHAR(v_server_time, 'HH24:MI:SS');
    END IF;

    NEW.tanggal := v_server_date;
    NEW.hari := v_nama_hari;
    NEW.jam_masuk := v_server_time;
    v_diff_min := FLOOR(EXTRACT(EPOCH FROM (DATE_TRUNC('minute', NEW.jam_masuk) - v_jam_masuk_batas)) / 60.0)::INTEGER;
    v_late_minutes := GREATEST(0, v_diff_min);
    NEW.late_minutes := v_late_minutes;
    NEW.status := CASE
      WHEN v_late_minutes > 0 THEN 'Terlambat'::public.attendance_status
      ELSE 'Tepat Waktu'::public.attendance_status
    END;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.tanggal := OLD.tanggal;
    NEW.hari := OLD.hari;
    NEW.jam_masuk := OLD.jam_masuk;
    NEW.status := OLD.status;
    NEW.late_minutes := OLD.late_minutes;

    IF NEW.jam_pulang IS NOT NULL AND (OLD.jam_pulang IS NULL OR NEW.jam_pulang IS DISTINCT FROM OLD.jam_pulang) THEN
      IF v_server_date <> OLD.tanggal THEN
        RAISE EXCEPTION 'Absen pulang hanya sah pada hari yang sama menurut waktu server.';
      END IF;
      IF v_jam_pulang_batas IS NOT NULL AND v_server_time < (v_jam_pulang_batas - INTERVAL '60 minutes') THEN
        RAISE EXCEPTION 'Jendela presensi pulang belum dibuka menurut waktu resmi server (%).', TO_CHAR(v_server_time, 'HH24:MI:SS');
      END IF;
      NEW.jam_pulang := v_server_time;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_server_attendance_time ON public.attendance;
CREATE TRIGGER trg_enforce_server_attendance_time
BEFORE INSERT OR UPDATE ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.enforce_server_attendance_time();

-- ==============================================================================
-- 21. MODUL AKADEMIK, KESISWAAN, PIKET GERBANG & SEKOLAH AMAN
-- ==============================================================================
-- Tabel: classes, subjects, class_schedules, students, student_attendances,
-- gate_duty_schedules, gate_duty_logs, safe_school_settings, safe_school_reports,
-- safe_school_report_logs + private bucket 'safe-school-evidence' + RPC portal
-- publik Sekolah Aman. (Sumber: migrasi 009, disatukan agar schema.sql mandiri.)
--
-- CATATAN RELASI
--   Data pegawai (staff) & unit di aplikasi adalah sumber kebenaran dan disimpan
--   di perangkat, sedangkan public.staff / public.units di Supabase hanya berisi
--   data contoh (lihat bagian 19.2). Karena itu kolom unit_id / *_staff_id /
--   teacher_id pada modul ini TIDAK diberi FOREIGN KEY ke staff/units, agar
--   penyimpanan dari perangkat tidak gagal. Relasi antar tabel modul (kelas,
--   mapel, jadwal, siswa) tetap dijaga dengan FOREIGN KEY.
-- ==============================================================================

-- 21.1 Kelas (classes)
CREATE TABLE IF NOT EXISTS public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  name VARCHAR(100) NOT NULL,
  grade_level VARCHAR(30) NOT NULL,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026/2027',
  homeroom_teacher_id BIGINT,
  homeroom_teacher_niy VARCHAR(30),
  homeroom_teacher_name VARCHAR(200),
  room_name VARCHAR(50),
  capacity INTEGER NOT NULL DEFAULT 32 CHECK (capacity > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT classes_unit_name_year_unique UNIQUE (unit_id, name, academic_year)
);

CREATE INDEX IF NOT EXISTS idx_classes_unit_id ON public.classes(unit_id);
CREATE INDEX IF NOT EXISTS idx_classes_homeroom ON public.classes(homeroom_teacher_id);

DROP TRIGGER IF EXISTS set_classes_updated_at ON public.classes;
CREATE TRIGGER set_classes_updated_at
BEFORE UPDATE ON public.classes
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.2 Mata Pelajaran (subjects)
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(150) NOT NULL,
  level VARCHAR(50),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT subjects_unit_code_unique UNIQUE (unit_id, code)
);

CREATE INDEX IF NOT EXISTS idx_subjects_unit_id ON public.subjects(unit_id);

DROP TRIGGER IF EXISTS set_subjects_updated_at ON public.subjects;
CREATE TRIGGER set_subjects_updated_at
BEFORE UPDATE ON public.subjects
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.3 Jadwal Pelajaran (class_schedules)
CREATE TABLE IF NOT EXISTS public.class_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL,
  teacher_niy VARCHAR(30),
  teacher_name VARCHAR(200),
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
  day_name VARCHAR(20) NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026/2027',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT class_schedules_time_valid CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_class_schedules_unit ON public.class_schedules(unit_id);
CREATE INDEX IF NOT EXISTS idx_class_schedules_class ON public.class_schedules(class_id);
CREATE INDEX IF NOT EXISTS idx_class_schedules_teacher ON public.class_schedules(teacher_id);
CREATE INDEX IF NOT EXISTS idx_class_schedules_day ON public.class_schedules(day_of_week);

DROP TRIGGER IF EXISTS set_class_schedules_updated_at ON public.class_schedules;
CREATE TRIGGER set_class_schedules_updated_at
BEFORE UPDATE ON public.class_schedules
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.4 Data Siswa (students)
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  nis VARCHAR(30) NOT NULL,
  nisn VARCHAR(30),
  full_name VARCHAR(200) NOT NULL,
  gender VARCHAR(20) NOT NULL CHECK (gender IN ('Laki-laki', 'Perempuan')),
  status VARCHAR(20) NOT NULL DEFAULT 'Aktif' CHECK (status IN ('Aktif', 'Pindah', 'Lulus', 'Nonaktif')),
  parent_name VARCHAR(150),
  parent_phone VARCHAR(30),
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT students_unit_nis_unique UNIQUE (unit_id, nis)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_nisn_unique
  ON public.students(nisn) WHERE nisn IS NOT NULL AND char_length(trim(nisn)) > 0;
CREATE INDEX IF NOT EXISTS idx_students_unit_id ON public.students(unit_id);
CREATE INDEX IF NOT EXISTS idx_students_class_id ON public.students(class_id);
CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(status);

DROP TRIGGER IF EXISTS set_students_updated_at ON public.students;
CREATE TRIGGER set_students_updated_at
BEFORE UPDATE ON public.students
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.5 Kehadiran Siswa (student_attendances)
--   attendance_key = mode:student_id:schedule_id|-:YYYY-MM-DD, diisi otomatis
--   oleh trigger dan menjadi target ON CONFLICT saat aplikasi menyimpan, supaya
--   simpan ulang presensi hari yang sama (dari perangkat mana pun) memperbarui
--   baris yang sama, bukan gagal karena duplikat.
--   class_id ON DELETE SET NULL: riwayat presensi tidak ikut terhapus saat kelas dihapus.
CREATE TABLE IF NOT EXISTS public.student_attendances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  attendance_mode VARCHAR(20) NOT NULL CHECK (attendance_mode IN ('homeroom_daily', 'subject')),
  schedule_id UUID REFERENCES public.class_schedules(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('Hadir', 'Sakit', 'Izin', 'Alpa')),
  notes TEXT,
  recorded_by_staff_id BIGINT,
  recorded_by_name VARCHAR(150),
  attendance_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_att_homeroom_unique
  ON public.student_attendances(student_id, attendance_date)
  WHERE attendance_mode = 'homeroom_daily';

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_att_subject_unique
  ON public.student_attendances(student_id, schedule_id, attendance_date)
  WHERE attendance_mode = 'subject' AND schedule_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_att_unit_date ON public.student_attendances(unit_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_student_att_class_date ON public.student_attendances(class_id, attendance_date);

DROP TRIGGER IF EXISTS set_student_attendances_updated_at ON public.student_attendances;
CREATE TRIGGER set_student_attendances_updated_at
BEFORE UPDATE ON public.student_attendances
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.6 Jadwal Piket Gerbang (gate_duty_schedules)
CREATE TABLE IF NOT EXISTS public.gate_duty_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  staff_id BIGINT NOT NULL,
  staff_niy VARCHAR(30),
  staff_name VARCHAR(200),
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
  day_name VARCHAR(20) NOT NULL,
  shift_name VARCHAR(50) NOT NULL DEFAULT 'Pagi',
  start_time TIME NOT NULL DEFAULT '06:30:00',
  end_time TIME NOT NULL DEFAULT '07:45:00',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT gate_duty_time_valid CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_gate_duty_unit_day ON public.gate_duty_schedules(unit_id, day_of_week);
CREATE INDEX IF NOT EXISTS idx_gate_duty_staff ON public.gate_duty_schedules(staff_id);

DROP TRIGGER IF EXISTS set_gate_duty_schedules_updated_at ON public.gate_duty_schedules;
CREATE TRIGGER set_gate_duty_schedules_updated_at
BEFORE UPDATE ON public.gate_duty_schedules
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.7 Log Harian Piket Gerbang (gate_duty_logs)
CREATE TABLE IF NOT EXISTS public.gate_duty_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  duty_schedule_id UUID REFERENCES public.gate_duty_schedules(id) ON DELETE SET NULL,
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  event_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  log_type VARCHAR(30) NOT NULL CHECK (log_type IN ('Siswa Terlambat', 'Izin Keluar', 'Izin Masuk', 'Kejadian Harian')),
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  student_name VARCHAR(200),
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  class_name VARCHAR(100),
  late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  reason TEXT NOT NULL,
  follow_up TEXT,
  recorded_by_staff_id BIGINT,
  recorded_by_name VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gate_logs_unit_date ON public.gate_duty_logs(unit_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_gate_logs_type ON public.gate_duty_logs(log_type);
CREATE INDEX IF NOT EXISTS idx_gate_logs_student ON public.gate_duty_logs(student_id);

DROP TRIGGER IF EXISTS set_gate_duty_logs_updated_at ON public.gate_duty_logs;
CREATE TRIGGER set_gate_duty_logs_updated_at
BEFORE UPDATE ON public.gate_duty_logs
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.8 Setelan Sekolah Aman & Kanal Publik (safe_school_settings)
CREATE TABLE IF NOT EXISTS public.safe_school_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) UNIQUE,
  channel_slug VARCHAR(60) NOT NULL UNIQUE,
  is_channel_active BOOLEAN NOT NULL DEFAULT true,
  welcome_message TEXT DEFAULT 'Laporkan kejadian secara aman dan rahasia. Identitas Anda dilindungi oleh sistem Sekolah Aman.',
  locations JSONB NOT NULL DEFAULT '["Ruang Kelas","Kantin","Lapangan","Toilet","Koridor","Area Parkir","Media Sosial/Online","Lainnya"]'::jsonb,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_safe_school_settings_updated_at ON public.safe_school_settings;
CREATE TRIGGER set_safe_school_settings_updated_at
BEFORE UPDATE ON public.safe_school_settings
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.9 Laporan Sekolah Aman (safe_school_reports)
CREATE TABLE IF NOT EXISTS public.safe_school_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code VARCHAR(30) NOT NULL UNIQUE,
  unit_id VARCHAR(10),
  reporter_role VARCHAR(40) NOT NULL CHECK (
    reporter_role IN ('Siswa', 'Orang Tua/Wali', 'Guru', 'Tenaga Kependidikan', 'Lainnya')
  ),
  involvement_type VARCHAR(40) NOT NULL CHECK (
    involvement_type IN ('Terjadi pada saya', 'Saya melihat/mendengar')
  ),
  category VARCHAR(60) NOT NULL CHECK (
    category IN (
      'Perundungan (Bullying)',
      'Kekerasan Fisik',
      'Kekerasan Psikis/Verbal',
      'Kekerasan Seksual',
      'Perundungan Siber',
      'Diskriminasi dan Intoleransi',
      'Lainnya'
    )
  ),
  incident_date DATE NOT NULL,
  location VARCHAR(100) NOT NULL,
  incident_time_period VARCHAR(30) NOT NULL CHECK (
    incident_time_period IN ('Pagi', 'Siang', 'Sore', 'Malam', 'Tidak Ingat')
  ),
  location_detail VARCHAR(200),
  chronology TEXT NOT NULL CHECK (char_length(trim(chronology)) >= 10),
  involved_parties JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_anonymous BOOLEAN NOT NULL DEFAULT true,
  reporter_name VARCHAR(200),
  reporter_phone VARCHAR(40),
  reporter_relation_detail VARCHAR(150),
  is_urgent BOOLEAN NOT NULL DEFAULT false,
  status VARCHAR(30) NOT NULL DEFAULT 'Masuk' CHECK (
    status IN ('Masuk', 'Diverifikasi', 'Ditangani', 'Selesai', 'Tidak Terbukti')
  ),
  internal_notes TEXT,
  public_notes TEXT,
  handled_by_name VARCHAR(200),
  handled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT safe_school_identity_consistency CHECK (
    (is_anonymous = true AND reporter_name IS NULL AND reporter_phone IS NULL AND reporter_relation_detail IS NULL)
    OR
    (is_anonymous = false AND char_length(trim(coalesce(reporter_name, ''))) > 0 AND char_length(trim(coalesce(reporter_phone, ''))) > 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_safe_reports_ticket ON public.safe_school_reports(ticket_code);
CREATE INDEX IF NOT EXISTS idx_safe_reports_unit_status ON public.safe_school_reports(unit_id, status);
CREATE INDEX IF NOT EXISTS idx_safe_reports_urgent ON public.safe_school_reports(is_urgent, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_safe_reports_created ON public.safe_school_reports(created_at DESC);

DROP TRIGGER IF EXISTS set_safe_school_reports_updated_at ON public.safe_school_reports;
CREATE TRIGGER set_safe_school_reports_updated_at
BEFORE UPDATE ON public.safe_school_reports
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 21.10 Riwayat Status Laporan (safe_school_report_logs)
CREATE TABLE IF NOT EXISTS public.safe_school_report_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.safe_school_reports(id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL CHECK (
    status IN ('Masuk', 'Diverifikasi', 'Ditangani', 'Selesai', 'Tidak Terbukti')
  ),
  internal_note TEXT,
  public_note TEXT,
  actor_name VARCHAR(200),
  actor_role VARCHAR(50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safe_report_logs_report_id ON public.safe_school_report_logs(report_id, created_at ASC);

-- 21.11 Private bucket bukti Sekolah Aman
INSERT INTO storage.buckets (id, name, public)
VALUES ('safe-school-evidence', 'safe-school-evidence', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DO $$ BEGIN
  UPDATE storage.buckets
  SET file_size_limit = 2097152, -- 2 MB
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']
  WHERE id = 'safe-school-evidence';
EXCEPTION
  WHEN undefined_column THEN null;
END $$;

DROP POLICY IF EXISTS "Public upload safe school evidence" ON storage.objects;
DROP POLICY IF EXISTS "Only Superadmin & Kepsek read safe school evidence" ON storage.objects;
DROP POLICY IF EXISTS "Only Superadmin delete safe school evidence" ON storage.objects;

-- Pelapor publik hanya bisa mengunggah bukti gambar baru ke folder reports/
CREATE POLICY "Public upload safe school evidence" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'safe-school-evidence'
  AND name LIKE 'reports/%'
  AND auth.role() IN ('anon', 'authenticated')
);

-- Hanya Superadmin dan Kepala Sekolah (login Supabase Auth) yang boleh membaca / membuat signed URL
CREATE POLICY "Only Superadmin & Kepsek read safe school evidence" ON storage.objects
FOR SELECT USING (
  bucket_id = 'safe-school-evidence'
  AND public.get_current_user_role()::text IN ('Superadmin', 'Kepala Sekolah')
);

CREATE POLICY "Only Superadmin delete safe school evidence" ON storage.objects
FOR DELETE USING (
  bucket_id = 'safe-school-evidence'
  AND public.get_current_user_role() = 'Superadmin'
);

-- 21.12 RPC Portal Publik Sekolah Aman (tanpa login)
CREATE OR REPLACE FUNCTION public.get_public_safe_school_config(p_unit_id TEXT DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_settings RECORD;
  v_unit_name TEXT;
BEGIN
  SELECT * INTO v_settings
  FROM public.safe_school_settings s
  WHERE (p_unit_id IS NOT NULL AND s.unit_id = p_unit_id)
     OR s.unit_id IS NULL
  ORDER BY (s.unit_id IS NOT NULL) DESC
  LIMIT 1;

  IF p_unit_id IS NOT NULL THEN
    SELECT nama INTO v_unit_name FROM public.units WHERE id = p_unit_id;
  END IF;

  RETURN jsonb_build_object(
    'is_channel_active', COALESCE(v_settings.is_channel_active, true),
    'unit_id', p_unit_id,
    'unit_name', COALESCE(v_unit_name, 'Yayasan Islam Attin Indonesia'),
    'welcome_message', COALESCE(v_settings.welcome_message, 'Laporkan kejadian secara aman dan rahasia. Identitas Anda dilindungi oleh sistem Sekolah Aman.'),
    'locations', COALESCE(v_settings.locations, '["Ruang Kelas","Kantin","Lapangan","Toilet","Koridor","Area Parkir","Media Sosial/Online","Lainnya"]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_public_safe_school_config(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.generate_safe_school_ticket_code()
RETURNS VARCHAR(30) AS $$
DECLARE
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_year TEXT := TO_CHAR(now(), 'YYYY');
  v_code VARCHAR(30);
  v_i INTEGER;
  v_suffix TEXT;
  v_exists BOOLEAN;
BEGIN
  LOOP
    v_suffix := '';
    FOR v_i IN 1..4 LOOP
      v_suffix := v_suffix || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    END LOOP;
    v_code := 'SA-' || v_year || '-' || v_suffix;
    SELECT EXISTS(SELECT 1 FROM public.safe_school_reports WHERE ticket_code = v_code) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_code;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.submit_safe_school_report(
  p_unit_id TEXT DEFAULT NULL,
  p_reporter_role TEXT DEFAULT 'Siswa',
  p_involvement_type TEXT DEFAULT 'Terjadi pada saya',
  p_category TEXT DEFAULT 'Lainnya',
  p_incident_date DATE DEFAULT CURRENT_DATE,
  p_location TEXT DEFAULT 'Lainnya',
  p_incident_time_period TEXT DEFAULT 'Tidak Ingat',
  p_location_detail TEXT DEFAULT NULL,
  p_chronology TEXT DEFAULT '',
  p_involved_parties JSONB DEFAULT '[]'::jsonb,
  p_evidence_files JSONB DEFAULT '[]'::jsonb,
  p_is_anonymous BOOLEAN DEFAULT true,
  p_reporter_name TEXT DEFAULT NULL,
  p_reporter_phone TEXT DEFAULT NULL,
  p_reporter_relation_detail TEXT DEFAULT NULL,
  p_is_urgent BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
  v_is_active BOOLEAN := true;
  v_ticket VARCHAR(30);
  v_report_id UUID;
  v_clean_chronology TEXT := trim(coalesce(p_chronology, ''));
  v_clean_name TEXT := NULLIF(trim(coalesce(p_reporter_name, '')), '');
  v_clean_phone TEXT := NULLIF(trim(coalesce(p_reporter_phone, '')), '');
  v_clean_rel TEXT := NULLIF(trim(coalesce(p_reporter_relation_detail, '')), '');
BEGIN
  SELECT COALESCE(s.is_channel_active, true) INTO v_is_active
  FROM public.safe_school_settings s
  WHERE (p_unit_id IS NOT NULL AND s.unit_id = p_unit_id) OR s.unit_id IS NULL
  ORDER BY (s.unit_id IS NOT NULL) DESC
  LIMIT 1;

  IF COALESCE(v_is_active, true) = false THEN
    RAISE EXCEPTION 'Kanal pelaporan Sekolah Aman sedang dinonaktifkan sementara.';
  END IF;

  IF char_length(v_clean_chronology) < 10 THEN
    RAISE EXCEPTION 'Kronologi kejadian wajib diisi minimal 10 karakter.';
  END IF;

  IF COALESCE(p_is_anonymous, true) = true THEN
    v_clean_name := NULL;
    v_clean_phone := NULL;
    v_clean_rel := NULL;
  ELSE
    IF v_clean_name IS NULL OR v_clean_phone IS NULL THEN
      RAISE EXCEPTION 'Nama lengkap dan nomor WhatsApp/HP wajib diisi jika tidak anonim.';
    END IF;
  END IF;

  v_ticket := public.generate_safe_school_ticket_code();

  INSERT INTO public.safe_school_reports (
    ticket_code, unit_id, reporter_role, involvement_type, category,
    incident_date, location, incident_time_period, location_detail,
    chronology, involved_parties, evidence_files,
    is_anonymous, reporter_name, reporter_phone, reporter_relation_detail,
    is_urgent, status
  ) VALUES (
    v_ticket, p_unit_id, p_reporter_role, p_involvement_type, p_category,
    COALESCE(p_incident_date, CURRENT_DATE), COALESCE(NULLIF(trim(p_location), ''), 'Lainnya'),
    COALESCE(p_incident_time_period, 'Tidak Ingat'), NULLIF(trim(coalesce(p_location_detail, '')), ''),
    v_clean_chronology, COALESCE(p_involved_parties, '[]'::jsonb), COALESCE(p_evidence_files, '[]'::jsonb),
    COALESCE(p_is_anonymous, true), v_clean_name, v_clean_phone, v_clean_rel,
    COALESCE(p_is_urgent, false), 'Masuk'
  )
  RETURNING id INTO v_report_id;

  INSERT INTO public.safe_school_report_logs (
    report_id, status, public_note, actor_name, actor_role
  ) VALUES (
    v_report_id, 'Masuk', 'Laporan telah diterima oleh sistem Sekolah Aman dan menunggu verifikasi tim berwenang.', 'Sistem Sekolah Aman', 'Sistem'
  );

  RETURN jsonb_build_object(
    'id', v_report_id,
    'ticket_code', v_ticket,
    'status', 'Masuk',
    'created_at', now()
  );
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.submit_safe_school_report(
  TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT, TEXT, TEXT, BOOLEAN
) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_safe_school_report_status(p_ticket_code TEXT)
RETURNS JSONB AS $$
DECLARE
  v_code TEXT := UPPER(TRIM(COALESCE(p_ticket_code, '')));
  v_report RECORD;
  v_timeline JSONB;
BEGIN
  IF v_code = '' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    r.id, r.ticket_code, r.category, r.status, r.is_urgent,
    r.incident_date, r.location, r.public_notes, r.created_at, r.updated_at
  INTO v_report
  FROM public.safe_school_reports r
  WHERE UPPER(r.ticket_code) = v_code
  LIMIT 1;

  IF v_report.id IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'status', l.status,
        'public_note', l.public_note,
        'created_at', l.created_at
      )
      ORDER BY l.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_timeline
  FROM public.safe_school_report_logs l
  WHERE l.report_id = v_report.id;

  RETURN jsonb_build_object(
    'found', true,
    'ticket_code', v_report.ticket_code,
    'category', v_report.category,
    'status', v_report.status,
    'is_urgent', v_report.is_urgent,
    'incident_date', v_report.incident_date,
    'location', v_report.location,
    'public_notes', v_report.public_notes,
    'created_at', v_report.created_at,
    'updated_at', v_report.updated_at,
    'timeline', v_timeline
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.check_safe_school_report_status(TEXT) TO anon, authenticated;

INSERT INTO public.safe_school_settings (unit_id, channel_slug, is_channel_active)
VALUES (NULL, 'yayasan', true)
ON CONFLICT (channel_slug) DO NOTHING;

-- ==============================================================================
-- 22. MODUL JURNAL HARIAN MENGAJAR (GURU MAPEL & WALI KELAS)
-- ==============================================================================
-- Tabel: teaching_journals, homeroom_journals, homeroom_journal_student_notes +
-- bucket publik 'journal-photos'. (Sumber: migrasi 010, disatukan di sini.)
-- Jurnal TIDAK memakai alur persetujuan/penguncian: Kepala Sekolah/Superadmin
-- hanya memberi catatan pembinaan opsional (supervision_note & note_author).
-- class_id / subject_id ON DELETE SET NULL agar riwayat jurnal tidak hilang
-- saat kelas atau mapel dihapus.
-- ==============================================================================

-- 22.1 Jurnal Harian Guru Mata Pelajaran (teaching_journals)
CREATE TABLE IF NOT EXISTS public.teaching_journals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  teacher_id BIGINT NOT NULL,
  teacher_niy VARCHAR(30),
  teacher_name VARCHAR(200) NOT NULL,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  schedule_id UUID REFERENCES public.class_schedules(id) ON DELETE SET NULL,
  journal_date DATE NOT NULL,
  time_slot VARCHAR(60) NOT NULL,
  is_substitute BOOLEAN NOT NULL DEFAULT false,
  replaced_teacher_id BIGINT,
  replaced_teacher_name VARCHAR(200),
  execution_status VARCHAR(40) NOT NULL DEFAULT 'Terlaksana' CHECK (
    execution_status IN ('Terlaksana', 'Penugasan Mandiri', 'Digantikan / Tidak Terlaksana')
  ),
  topic TEXT NOT NULL,
  activities_methods TEXT,
  learning_outcome VARCHAR(30) NOT NULL DEFAULT 'Tercapai' CHECK (
    learning_outcome IN ('Tercapai', 'Tercapai Sebagian', 'Belum Tercapai')
  ),
  attendance_summary JSONB NOT NULL DEFAULT '{"hadir":0,"sakit":0,"izin":0,"alpa":0,"source":"auto","isAttendanceComplete":false}'::jsonb,
  notes_obstacles TEXT,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  supervision_note TEXT,
  note_author VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT teaching_journals_max_photos CHECK (jsonb_typeof(photo_urls) = 'array' AND jsonb_array_length(photo_urls) <= 2)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_teaching_journals_schedule_date_unique
  ON public.teaching_journals(schedule_id, journal_date)
  WHERE schedule_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_teaching_journals_unit_date ON public.teaching_journals(unit_id, journal_date DESC);
CREATE INDEX IF NOT EXISTS idx_teaching_journals_teacher ON public.teaching_journals(teacher_id, journal_date DESC);

DROP TRIGGER IF EXISTS set_teaching_journals_updated_at ON public.teaching_journals;
CREATE TRIGGER set_teaching_journals_updated_at
BEFORE UPDATE ON public.teaching_journals
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 22.2 Jurnal Harian Wali Kelas (homeroom_journals)
CREATE TABLE IF NOT EXISTS public.homeroom_journals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  homeroom_teacher_id BIGINT NOT NULL,
  homeroom_teacher_niy VARCHAR(30),
  homeroom_teacher_name VARCHAR(200) NOT NULL,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  journal_date DATE NOT NULL,
  habituation_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  additional_habituation TEXT,
  class_condition TEXT NOT NULL,
  attendance_summary JSONB NOT NULL DEFAULT '{"hadir":0,"sakit":0,"izin":0,"alpa":0,"totalActive":0,"source":"auto","isAttendanceComplete":false}'::jsonb,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  supervision_note TEXT,
  note_author VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT homeroom_journals_class_date_unique UNIQUE (class_id, journal_date),
  CONSTRAINT homeroom_journals_max_photos CHECK (jsonb_typeof(photo_urls) = 'array' AND jsonb_array_length(photo_urls) <= 2)
);

CREATE INDEX IF NOT EXISTS idx_homeroom_journals_unit_date ON public.homeroom_journals(unit_id, journal_date DESC);
CREATE INDEX IF NOT EXISTS idx_homeroom_journals_teacher ON public.homeroom_journals(homeroom_teacher_id, journal_date DESC);

DROP TRIGGER IF EXISTS set_homeroom_journals_updated_at ON public.homeroom_journals;
CREATE TRIGGER set_homeroom_journals_updated_at
BEFORE UPDATE ON public.homeroom_journals
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 22.3 Catatan Khusus Siswa oleh Wali Kelas (homeroom_journal_student_notes)
CREATE TABLE IF NOT EXISTS public.homeroom_journal_student_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  homeroom_journal_id UUID NOT NULL REFERENCES public.homeroom_journals(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  student_name VARCHAR(200),
  student_nis VARCHAR(30),
  category VARCHAR(50) NOT NULL CHECK (
    category IN (
      'Apresiasi / Prestasi',
      'Pembinaan Perilaku',
      'Kesulitan Belajar',
      'Kesehatan / Izin',
      'Komunikasi Orang Tua'
    )
  ),
  description TEXT NOT NULL,
  follow_up TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_homeroom_student_notes_journal ON public.homeroom_journal_student_notes(homeroom_journal_id);
CREATE INDEX IF NOT EXISTS idx_homeroom_student_notes_student ON public.homeroom_journal_student_notes(student_id);

-- 22.4 Bucket publik 'journal-photos' (journal-photos/{unit}/{tahun}/{bulan}/{file})
INSERT INTO storage.buckets (id, name, public)
VALUES ('journal-photos', 'journal-photos', true)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

DO $$ BEGIN
  UPDATE storage.buckets
  SET file_size_limit = 1048576, -- 1 MB batas server (target kompresi klien < 300 KB)
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']
  WHERE id = 'journal-photos';
EXCEPTION
  WHEN undefined_column THEN null;
END $$;

DROP POLICY IF EXISTS "Public read journal photos" ON storage.objects;
DROP POLICY IF EXISTS "Auth upload journal photos" ON storage.objects;
DROP POLICY IF EXISTS "Anon upload journal photos" ON storage.objects;
DROP POLICY IF EXISTS "Delete journal photos scoped" ON storage.objects;

CREATE POLICY "Public read journal photos" ON storage.objects
FOR SELECT USING (bucket_id = 'journal-photos');

CREATE POLICY "Auth upload journal photos" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'journal-photos'
  AND auth.role() = 'authenticated'
);

CREATE POLICY "Anon upload journal photos" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'journal-photos'
  AND auth.role() = 'anon'
);

CREATE POLICY "Delete journal photos scoped" ON storage.objects
FOR DELETE USING (
  bucket_id = 'journal-photos'
  AND public.get_current_user_role()::text IN ('Superadmin', 'Kepala Sekolah', 'Guru')
);

-- ==============================================================================
-- 23. PENYESUAIAN SINKRONISASI APLIKASI (AKADEMIK, KESISWAAN, PIKET & JURNAL)
-- ==============================================================================
-- Bagian ini membuat database yang SUDAH pernah menjalankan migrasi 009/010
-- versi awal identik dengan definisi tabel di atas (aman dijalankan ulang).
-- Isinya sama dengan supabase/migrations/011_school_modules_app_sync.sql.
--
-- CATATAN KEAMANAN (sama seperti modul cuti, bagian 19)
--   Aplikasi memakai anon key tanpa login Supabase Auth, sehingga auth.uid()
--   selalu NULL dan policy berbasis peran akan menolak semua baca/tulis.
--   Policy "... aplikasi" di bawah mengizinkan aplikasi membaca/menulis tabel
--   operasional; pembatasan unit & peran ditegakkan di sisi aplikasi
--   (src/store/simPresStore.jsx). Modul SEKOLAH AMAN sengaja TIDAK dibuka:
--   tabelnya tetap hanya untuk Superadmin/Kepsek berbasis Supabase Auth, dan
--   portal publik hanya memakai RPC SECURITY DEFINER (kirim & cek tiket).
-- ==============================================================================

-- 23.1 Lepas FOREIGN KEY ke public.units / public.staff (data contoh di server)
ALTER TABLE public.classes DROP CONSTRAINT IF EXISTS classes_unit_id_fkey;
ALTER TABLE public.classes DROP CONSTRAINT IF EXISTS classes_homeroom_teacher_id_fkey;
ALTER TABLE public.subjects DROP CONSTRAINT IF EXISTS subjects_unit_id_fkey;
ALTER TABLE public.class_schedules DROP CONSTRAINT IF EXISTS class_schedules_unit_id_fkey;
ALTER TABLE public.class_schedules DROP CONSTRAINT IF EXISTS class_schedules_teacher_id_fkey;
ALTER TABLE public.students DROP CONSTRAINT IF EXISTS students_unit_id_fkey;
ALTER TABLE public.student_attendances DROP CONSTRAINT IF EXISTS student_attendances_unit_id_fkey;
ALTER TABLE public.student_attendances DROP CONSTRAINT IF EXISTS student_attendances_recorded_by_staff_id_fkey;
ALTER TABLE public.gate_duty_schedules DROP CONSTRAINT IF EXISTS gate_duty_schedules_unit_id_fkey;
ALTER TABLE public.gate_duty_schedules DROP CONSTRAINT IF EXISTS gate_duty_schedules_staff_id_fkey;
ALTER TABLE public.gate_duty_logs DROP CONSTRAINT IF EXISTS gate_duty_logs_unit_id_fkey;
ALTER TABLE public.gate_duty_logs DROP CONSTRAINT IF EXISTS gate_duty_logs_recorded_by_staff_id_fkey;
ALTER TABLE public.safe_school_settings DROP CONSTRAINT IF EXISTS safe_school_settings_unit_id_fkey;
ALTER TABLE public.safe_school_reports DROP CONSTRAINT IF EXISTS safe_school_reports_unit_id_fkey;
ALTER TABLE public.teaching_journals DROP CONSTRAINT IF EXISTS teaching_journals_unit_id_fkey;
ALTER TABLE public.teaching_journals DROP CONSTRAINT IF EXISTS teaching_journals_teacher_id_fkey;
ALTER TABLE public.teaching_journals DROP CONSTRAINT IF EXISTS teaching_journals_replaced_teacher_id_fkey;
ALTER TABLE public.homeroom_journals DROP CONSTRAINT IF EXISTS homeroom_journals_unit_id_fkey;
ALTER TABLE public.homeroom_journals DROP CONSTRAINT IF EXISTS homeroom_journals_homeroom_teacher_id_fkey;

-- 23.2 Riwayat presensi & jurnal tetap tersimpan saat kelas/mapel dihapus
ALTER TABLE public.student_attendances ALTER COLUMN class_id DROP NOT NULL;
ALTER TABLE public.student_attendances DROP CONSTRAINT IF EXISTS student_attendances_class_id_fkey;
ALTER TABLE public.student_attendances ADD CONSTRAINT student_attendances_class_id_fkey
  FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;

ALTER TABLE public.teaching_journals ALTER COLUMN class_id DROP NOT NULL;
ALTER TABLE public.teaching_journals ALTER COLUMN subject_id DROP NOT NULL;
ALTER TABLE public.teaching_journals DROP CONSTRAINT IF EXISTS teaching_journals_class_id_fkey;
ALTER TABLE public.teaching_journals ADD CONSTRAINT teaching_journals_class_id_fkey
  FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;
ALTER TABLE public.teaching_journals DROP CONSTRAINT IF EXISTS teaching_journals_subject_id_fkey;
ALTER TABLE public.teaching_journals ADD CONSTRAINT teaching_journals_subject_id_fkey
  FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL;

ALTER TABLE public.homeroom_journals ALTER COLUMN class_id DROP NOT NULL;
ALTER TABLE public.homeroom_journals DROP CONSTRAINT IF EXISTS homeroom_journals_class_id_fkey;
ALTER TABLE public.homeroom_journals ADD CONSTRAINT homeroom_journals_class_id_fkey
  FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;

-- 23.3 Kunci simpan ulang presensi siswa (target ON CONFLICT aplikasi)
ALTER TABLE public.student_attendances ADD COLUMN IF NOT EXISTS attendance_key TEXT;

CREATE OR REPLACE FUNCTION public.set_student_attendance_key()
RETURNS TRIGGER AS $$
BEGIN
  NEW.attendance_key := NEW.attendance_mode || ':' || NEW.student_id::text || ':'
    || COALESCE(NEW.schedule_id::text, '-') || ':' || to_char(NEW.attendance_date, 'YYYY-MM-DD');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_set_student_attendance_key ON public.student_attendances;
CREATE TRIGGER trg_set_student_attendance_key
BEFORE INSERT OR UPDATE ON public.student_attendances
FOR EACH ROW EXECUTE FUNCTION public.set_student_attendance_key();

UPDATE public.student_attendances
SET attendance_key = attendance_mode || ':' || student_id::text || ':'
  || COALESCE(schedule_id::text, '-') || ':' || to_char(attendance_date, 'YYYY-MM-DD')
WHERE attendance_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_att_key_unique
  ON public.student_attendances(attendance_key);

-- 23.4 Jurnal tanpa persetujuan/penguncian: hapus trigger kunci 'Disetujui'
DROP TRIGGER IF EXISTS trg_lock_approved_teaching_journal ON public.teaching_journals;
DROP TRIGGER IF EXISTS trg_lock_approved_homeroom_journal ON public.homeroom_journals;
DROP FUNCTION IF EXISTS public.prevent_approved_journal_mutation_by_teacher();
ALTER TABLE public.teaching_journals ADD COLUMN IF NOT EXISTS note_author VARCHAR(200);
ALTER TABLE public.homeroom_journals ADD COLUMN IF NOT EXISTS note_author VARCHAR(200);

-- 23.5 Row Level Security tabel operasional
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_duty_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_duty_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teaching_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homeroom_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homeroom_journal_student_notes ENABLE ROW LEVEL SECURITY;

-- Hapus policy berbasis peran versi awal (selalu menolak tanpa Supabase Auth)
DROP POLICY IF EXISTS "Classes select scoped" ON public.classes;
DROP POLICY IF EXISTS "Classes manage admin kepsek" ON public.classes;
DROP POLICY IF EXISTS "Subjects select scoped" ON public.subjects;
DROP POLICY IF EXISTS "Subjects manage admin kepsek" ON public.subjects;
DROP POLICY IF EXISTS "Schedules select scoped" ON public.class_schedules;
DROP POLICY IF EXISTS "Schedules manage admin kepsek" ON public.class_schedules;
DROP POLICY IF EXISTS "Students select scoped" ON public.students;
DROP POLICY IF EXISTS "Students manage admin superadmin" ON public.students;
DROP POLICY IF EXISTS "Student attendances select scoped" ON public.student_attendances;
DROP POLICY IF EXISTS "Student attendances write guru admin" ON public.student_attendances;
DROP POLICY IF EXISTS "Gate duty schedules select scoped" ON public.gate_duty_schedules;
DROP POLICY IF EXISTS "Gate duty schedules manage admin kepsek" ON public.gate_duty_schedules;
DROP POLICY IF EXISTS "Gate duty logs select scoped" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs insert duty staff" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs update admin" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Teaching journals select scoped" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals insert teacher kepsek" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals update scoped" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals delete scoped" ON public.teaching_journals;
DROP POLICY IF EXISTS "Homeroom journals select scoped" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals insert teacher kepsek" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals update scoped" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals delete scoped" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom student notes select scoped" ON public.homeroom_journal_student_notes;
DROP POLICY IF EXISTS "Homeroom student notes manage teacher" ON public.homeroom_journal_student_notes;

-- Policy aplikasi (portal & mobile, anon key)
DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'classes', 'subjects', 'class_schedules', 'students', 'student_attendances',
    'gate_duty_schedules', 'gate_duty_logs', 'teaching_journals', 'homeroom_journals',
    'homeroom_journal_student_notes'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_table || ' dibaca aplikasi', v_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_table || ' ditulis aplikasi', v_table);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (true)', v_table || ' dibaca aplikasi', v_table);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL USING (true) WITH CHECK (true)', v_table || ' ditulis aplikasi', v_table);
  END LOOP;
END $$;

-- 23.6 Sekolah Aman tetap ketat (hanya Superadmin & Kepsek via Supabase Auth)
ALTER TABLE public.safe_school_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safe_school_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safe_school_report_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Safe school settings Superadmin & Kepsek only" ON public.safe_school_settings;
CREATE POLICY "Safe school settings Superadmin & Kepsek only" ON public.safe_school_settings
FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND (unit_id = public.get_current_user_unit() OR unit_id IS NULL))
);

DROP POLICY IF EXISTS "Safe school reports Superadmin & Kepsek select" ON public.safe_school_reports;
DROP POLICY IF EXISTS "Safe school reports Superadmin & Kepsek update" ON public.safe_school_reports;
CREATE POLICY "Safe school reports Superadmin & Kepsek select" ON public.safe_school_reports
FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND (unit_id = public.get_current_user_unit() OR unit_id IS NULL))
);
CREATE POLICY "Safe school reports Superadmin & Kepsek update" ON public.safe_school_reports
FOR UPDATE USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND (unit_id = public.get_current_user_unit() OR unit_id IS NULL))
);

DROP POLICY IF EXISTS "Safe school report logs Superadmin & Kepsek" ON public.safe_school_report_logs;
CREATE POLICY "Safe school report logs Superadmin & Kepsek" ON public.safe_school_report_logs
FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.safe_school_reports r
    WHERE r.id = safe_school_report_logs.report_id
      AND (
        public.get_current_user_role() = 'Superadmin'
        OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND (r.unit_id = public.get_current_user_unit() OR r.unit_id IS NULL))
      )
  )
);

-- 23.7 Hak akses tabel untuk role API Supabase
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.classes, public.subjects, public.class_schedules, public.students,
  public.student_attendances, public.gate_duty_schedules, public.gate_duty_logs,
  public.teaching_journals, public.homeroom_journals, public.homeroom_journal_student_notes
TO anon, authenticated;

REVOKE ALL ON
  public.safe_school_settings, public.safe_school_reports, public.safe_school_report_logs
FROM anon;

-- 23.8 Data awal contoh modul sekolah (hanya diisi bila tabel masih kosong)

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.classes) THEN
    INSERT INTO public.classes (id, unit_id, name, grade_level, academic_year, homeroom_teacher_id, homeroom_teacher_niy, homeroom_teacher_name, room_name, capacity, is_active) VALUES
    ('921fada1-5826-5217-b262-3ca34c923654', 'sd', '6A Al-Fatih', '6', '2026/2027', 110, '021718010', 'Aprilia Sri Wayhuni, S.Pd', 'Gedung A Lt. 2', 28, true),
    ('5e170d00-ad64-5b78-8e3c-e6e6d706d595', 'sd', '3A Al-Kautsar', '3', '2026/2027', 107, '021721007', 'Silfha Al Jannah, S.Pd', 'Gedung A Lt. 1', 28, true),
    ('9212e1ae-f6b6-5896-8c03-96c456e89393', 'sd', '1A Ar-Rahman', '1', '2026/2027', 105, '021719005', 'Safira Martin, S.Pd', 'Gedung B Lt. 1', 26, true),
    ('7a14fa7d-77d9-50a3-9a76-32170c2f80d8', 'sd', '2A Al-Ikhlas', '2', '2026/2027', 106, '021720006', 'Yesi Dania, S.Pd', 'Gedung B Lt. 2', 28, true),
    ('5ba2af01-da59-523a-b884-aa088c2b3b0e', 'smp', 'VII-A Ibnu Sina', '7', '2026/2027', 1, '049005069', 'Erianto, S.Ag, M.Pd.I', 'Gedung SMP Lt. 1', 30, true),
    ('364a01a3-4505-587f-b96a-224353559952', 'tk', 'TK-B Sentra Persiapan', 'TK-B', '2026/2027', 5, '029011052', 'Irmawati, S.Pd', 'Ruang Sentra 1', 20, true)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.subjects) THEN
    INSERT INTO public.subjects (id, unit_id, code, name, level, description, is_active) VALUES
    ('59d6f6ec-f939-5a3f-aacf-c9adef174457', 'sd', 'MTK-SD', 'Matematika', 'SDIT Kelas 1-6', 'Berhitung, logika matematika dasar, dan pemecahan masalah.', true),
    ('6158ffe0-e7a4-52c9-900c-4fc3040ee31b', 'sd', 'PAI-SD', 'Pendidikan Agama Islam & Budi Pekerti', 'SDIT Kelas 1-6', 'Aqidah, akhlak, fiqih ibadah, dan pembiasaan adab Islami.', true),
    ('bc0d3624-1159-5867-af34-4225e4da9cff', 'sd', 'THF-SD', 'Tahfidz Al-Quran', 'SDIT Kelas 1-6', 'Hafalan Al-Quran juz 29-30 dan perbaikan bacaan (tahsin).', true),
    ('bc04e75f-713a-520c-a548-5cf2a1398170', 'sd', 'TMT-SD', 'Tematik Terpadu', 'SDIT Kelas 1-6', 'Pembelajaran terpadu Bahasa Indonesia, PPKn, dan IPAS dasar.', true),
    ('a0a229e3-4dd1-508e-a831-4ba9d3feabd6', 'smp', 'PAI-SMP', 'Pendidikan Agama Islam', 'SMPIT Kelas 7-9', 'Pendalaman syariah, sirah nabawiyah, dan akhlak remaja.', true),
    ('4392856f-51db-5970-a319-769a48f1f404', 'tk', 'STR-TK', 'Sentra Persiapan & Ibadah', 'TKIT', 'Pengembangan motorik, keaksaraan awal, dan pembiasaan doa harian.', true)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.class_schedules) THEN
    INSERT INTO public.class_schedules (id, unit_id, class_id, subject_id, teacher_id, teacher_niy, teacher_name, day_of_week, day_name, start_time, end_time, academic_year, notes) VALUES
    ('189d8ce1-d80b-5fcb-ba5d-79a2c1ddfca6', 'sd', '921fada1-5826-5217-b262-3ca34c923654', '59d6f6ec-f939-5a3f-aacf-c9adef174457', 110, '021718010', 'Aprilia Sri Wayhuni, S.Pd', 1, 'Senin', '07:30', '09:00', '2026/2027', 'Matematika kelas 6A'),
    ('159d8828-521f-5560-a2a1-804d9a091177', 'sd', '921fada1-5826-5217-b262-3ca34c923654', '6158ffe0-e7a4-52c9-900c-4fc3040ee31b', 113, '021718013', 'Nasrul, S.Pd.I.Gr', 1, 'Senin', '09:30', '11:00', '2026/2027', NULL),
    ('169d89bb-e3e2-54a1-8999-0b7872342648', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', 'bc0d3624-1159-5867-af34-4225e4da9cff', 107, '021721007', 'Silfha Al Jannah, S.Pd', 2, 'Selasa', '07:30', '09:00', '2026/2027', 'Setoran hafalan juz 30'),
    ('1b9d919a-5df6-5a36-9f7d-22cb89069491', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', '59d6f6ec-f939-5a3f-aacf-c9adef174457', 110, '021718010', 'Aprilia Sri Wayhuni, S.Pd', 3, 'Rabu', '08:00', '09:30', '2026/2027', NULL),
    ('1c9d932d-efba-5977-8674-adf66131a962', 'sd', '9212e1ae-f6b6-5896-8c03-96c456e89393', 'bc04e75f-713a-520c-a548-5cf2a1398170', 105, '021719005', 'Safira Martin, S.Pd', 1, 'Senin', '07:30', '09:30', '2026/2027', NULL),
    ('199d8e74-69ce-5f0c-9415-1ea1395cbe33', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', '6158ffe0-e7a4-52c9-900c-4fc3040ee31b', 113, '021718013', 'Nasrul, S.Pd.I.Gr', 5, 'Jumat', '07:30', '09:00', '2026/2027', NULL),
    ('9d36f58a-b390-5e0e-8301-fd60dc96f0fb', 'smp', '5ba2af01-da59-523a-b884-aa088c2b3b0e', 'a0a229e3-4dd1-508e-a831-4ba9d3feabd6', 1, '049005069', 'Erianto, S.Ag, M.Pd.I', 1, 'Senin', '08:00', '09:30', '2026/2027', NULL),
    ('56ebf00f-fef6-5a7f-b682-55d681e72398', 'tk', '364a01a3-4505-587f-b96a-224353559952', '4392856f-51db-5970-a319-769a48f1f404', 5, '029011052', 'Irmawati, S.Pd', 2, 'Selasa', '08:00', '10:00', '2026/2027', NULL)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.students) THEN
    INSERT INTO public.students (id, unit_id, class_id, nis, nisn, full_name, gender, status, parent_name, parent_phone, address) VALUES
    ('952013ea-6c60-5d4c-a2fb-53060f368d7b', 'sd', '921fada1-5826-5217-b262-3ca34c923654', '2106001', '0134567801', 'Muhammad Farhan Al-Aziz', 'Laki-laki', 'Aktif', 'Hendra Wijaya', '081270001101', 'Jl. Cendekia No. 12'),
    ('94201257-fe23-5c8d-853c-b1f1370b78aa', 'sd', '921fada1-5826-5217-b262-3ca34c923654', '2106002', '0134567802', 'Aisyah Humaira Putri', 'Perempuan', 'Aktif', 'Ratna Dewi', '081270001102', 'Jl. Melati No. 8'),
    ('932010c4-7837-5222-98df-ca5c5ee063d9', 'sd', '921fada1-5826-5217-b262-3ca34c923654', '2106003', '0134567803', 'Zaidan Hakim Pratama', 'Laki-laki', 'Aktif', 'Ahmad Ridwan', '081270001103', 'Komplek Attin Asri Blok B2'),
    ('92200f31-da9c-5e0b-932b-c847480df590', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', '2403001', '0164567804', 'Khadijah Azzahra', 'Perempuan', 'Aktif', 'Siti Aminah', '081270001104', 'Jl. Anggrek No. 19'),
    ('91200d9e-54b1-53a0-a6ce-e0b26fe2e0bf', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', '2403002', '0164567805', 'Rayyan Malik Ibrahim', 'Laki-laki', 'Aktif', 'Budi Santoso', '081270001105', 'Jl. Kenanga No. 5'),
    ('90200c0b-e674-52e1-93c9-139d97b7cbee', 'sd', '9212e1ae-f6b6-5896-8c03-96c456e89393', '2601001', '0184567806', 'Nayla Syifa Kamila', 'Perempuan', 'Aktif', 'Yulia Fitri', '081270001106', 'Jl. Cempaka No. 14'),
    ('8f200a78-6088-5876-a76c-2c08bf8cb71d', 'sd', '7a14fa7d-77d9-50a3-9a76-32170c2f80d8', '2502001', '0174567807', 'Umar Al-Faruq', 'Laki-laki', 'Aktif', 'Ridwan Kamil', '081270001107', 'Jl. Flamboyan No. 3'),
    ('8e2008e5-47fb-599f-8ce3-0d432608fbc4', 'sd', '7a14fa7d-77d9-50a3-9a76-32170c2f80d8', '2502002', '0174567808', 'Maryam Az-Zahra', 'Perempuan', 'Aktif', 'Fatimah Azhari', '081270001108', 'Jl. Mawar No. 9'),
    ('8c61edb9-f34e-5cb2-87c7-9108d3b7e696', 'smp', '5ba2af01-da59-523a-b884-aa088c2b3b0e', '2607001', '0124567901', 'Fathan Abdillah', 'Laki-laki', 'Aktif', 'Zulfikar', '081270002201', 'Jl. Merdeka No. 31'),
    ('8961e900-793a-571d-a635-6247abe2fb67', 'smp', '5ba2af01-da59-523a-b884-aa088c2b3b0e', '2607002', '0124567902', 'Hafshah Maulida', 'Perempuan', 'Aktif', 'Nadia Rahma', '081270002202', 'Jl. Sudirman No. 10'),
    ('5f3a25ac-a15e-5e10-adc4-e172566ce331', 'tk', '364a01a3-4505-587f-b96a-224353559952', '2600001', NULL, 'Arkananta Bilal', 'Laki-laki', 'Aktif', 'Dian Permata', '081270003301', 'Jl. Cendekia No. 7')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.student_attendances) THEN
    INSERT INTO public.student_attendances (id, unit_id, student_id, class_id, attendance_mode, schedule_id, subject_id, attendance_date, status, notes, recorded_by_staff_id, recorded_by_name, attendance_key) VALUES
    ('009bf297-0391-5a28-8e0d-fb4a2db289c8', 'sd', '952013ea-6c60-5d4c-a2fb-53060f368d7b', '921fada1-5826-5217-b262-3ca34c923654', 'homeroom_daily', NULL, NULL, '2026-12-07', 'Hadir', NULL, 110, 'Aprilia Sri Wayhuni, S.Pd', 'homeroom_daily:952013ea-6c60-5d4c-a2fb-53060f368d7b:-:2026-12-07'),
    ('019bf42a-897c-5493-89a6-74b5a5314b55', 'sd', '94201257-fe23-5c8d-853c-b1f1370b78aa', '921fada1-5826-5217-b262-3ca34c923654', 'homeroom_daily', NULL, NULL, '2026-12-07', 'Hadir', NULL, 110, 'Aprilia Sri Wayhuni, S.Pd', 'homeroom_daily:94201257-fe23-5c8d-853c-b1f1370b78aa:-:2026-12-07'),
    ('029bf5bd-f7b9-5552-9d49-8d207d5c6026', 'sd', '932010c4-7837-5222-98df-ca5c5ee063d9', '921fada1-5826-5217-b262-3ca34c923654', 'homeroom_daily', NULL, NULL, '2026-12-07', 'Sakit', 'Demam ringan, konfirmasi orang tua via WA', 110, 'Aprilia Sri Wayhuni, S.Pd', 'homeroom_daily:932010c4-7837-5222-98df-ca5c5ee063d9:-:2026-12-07')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.gate_duty_schedules) THEN
    INSERT INTO public.gate_duty_schedules (id, unit_id, staff_id, staff_niy, staff_name, day_of_week, day_name, shift_name, start_time, end_time, is_active, notes) VALUES
    ('4e572675-a81a-5767-b7a8-525b989ce454', 'sd', 116, '021720016', 'Budi Prabowo, S.Pd.Gr', 1, 'Senin', 'Pagi', '06:30', '07:15', true, 'Penyambutan siswa gerbang utama'),
    ('4b5721bc-2e06-51d2-8a9c-3a9c101ba5e1', 'sd', 102, '021719002', 'Mega Puspa Rina, S.Pd', 1, 'Senin', 'Pagi', '06:30', '07:15', true, 'Gerbang selatan'),
    ('4c57234f-b3f2-5c3d-b6f9-2231e846bab2', 'sd', 105, '021719005', 'Safira Martin, S.Pd', 2, 'Selasa', 'Pagi', '06:30', '07:15', true, NULL),
    ('49571e96-39dd-56a8-b1e2-6b72211e22c7', 'sd', 106, '021720006', 'Yesi Dania, S.Pd', 3, 'Rabu', 'Pagi', '06:30', '07:15', true, NULL),
    ('4a572029-bfc9-5113-9e3f-5307f9493798', 'sd', 113, '021718013', 'Nasrul, S.Pd.I.Gr', 4, 'Kamis', 'Pagi', '06:30', '07:15', true, NULL),
    ('47571b70-45b5-5b7e-a67a-674870c7f925', 'sd', 109, '021720009', 'Rima Melati, S.Pd', 5, 'Jumat', 'Pagi', '06:30', '07:15', true, NULL),
    ('48571d03-cba1-55e9-92d7-4edd48f30df6', 'sd', 110, '021718010', 'Aprilia Sri Wayhuni, S.Pd', 6, 'Sabtu', 'Pagi', '06:30', '07:15', true, NULL),
    ('5557317a-518d-5054-b8eb-7b6e81ca760b', 'smp', 1, '049005069', 'Erianto, S.Ag, M.Pd.I', 1, 'Senin', 'Pagi', '06:30', '07:15', true, NULL)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.gate_duty_logs) THEN
    INSERT INTO public.gate_duty_logs (id, unit_id, duty_schedule_id, log_date, event_time, log_type, student_id, student_name, class_id, class_name, late_minutes, reason, follow_up, recorded_by_staff_id, recorded_by_name) VALUES
    ('a51162e8-0b0e-5972-9119-5bf8cfae1e1d', 'sd', '4e572675-a81a-5767-b7a8-525b989ce454', '2026-12-07', '2026-12-07T07:12:00+07:00', 'Siswa Terlambat', '932010c4-7837-5222-98df-ca5c5ee063d9', 'Zaidan Hakim Pratama', '921fada1-5826-5217-b262-3ca34c923654', '6A Al-Fatih', 12, 'Ban kendaraan orang tua bocor di perjalanan', 'Sudah dicatat & diarahkan mengikuti baris masuk kelas', 116, 'Budi Prabowo, S.Pd.Gr'),
    ('a81167a1-8522-5f07-9d7f-35f7582f5c90', 'sd', '4e572675-a81a-5767-b7a8-525b989ce454', '2026-12-07', '2026-12-07T07:15:00+07:00', 'Kejadian Harian', NULL, NULL, NULL, NULL, 0, 'Arus antar jemput pagi berjalan tertib hingga batas piket pukul 07:15 WIB.', 'Kondusif', 102, 'Mega Puspa Rina, S.Pd')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.teaching_journals) THEN
    INSERT INTO public.teaching_journals (id, unit_id, teacher_id, teacher_niy, teacher_name, class_id, subject_id, schedule_id, journal_date, time_slot, is_substitute, replaced_teacher_id, replaced_teacher_name, execution_status, topic, activities_methods, learning_outcome, attendance_summary, notes_obstacles, photo_urls, supervision_note, note_author) VALUES
    ('3985ac71-aaed-582f-b67a-d4d70aa4eae8', 'sd', 110, '021718010', 'Aprilia Sri Wayhuni, S.Pd', '921fada1-5826-5217-b262-3ca34c923654', '59d6f6ec-f939-5a3f-aacf-c9adef174457', '189d8ce1-d80b-5fcb-ba5d-79a2c1ddfca6', '2026-12-07', '07:30 - 09:00', false, NULL, NULL, 'Terlaksana', 'Operasi Hitung Campuran Bilangan Bulat & Soal Cerita', 'Apersepsi kontekstual, diskusi kelompok 4 siswa, dan latihan 5 soal HOTS.', 'Tercapai', '{"hadir":2,"sakit":1,"izin":0,"alpa":0,"source":"auto","isAttendanceComplete":true}'::jsonb, NULL, '[]'::jsonb, 'Pelaksanaan pembelajaran tertib, metode variatif dan siswa aktif.', 'Yulmaidar, S.Pd'),
    ('3685a7b8-30d9-529a-896e-bd188223ac75', 'sd', 113, '021718013', 'Nasrul, S.Pd.I.Gr', '921fada1-5826-5217-b262-3ca34c923654', '6158ffe0-e7a4-52c9-900c-4fc3040ee31b', '159d8828-521f-5560-a2a1-804d9a091177', '2026-12-07', '09:30 - 11:00', false, NULL, NULL, 'Terlaksana', 'Adab Menghormati Orang Tua dan Guru (QS. Luqman: 14)', 'Tadarus bersama, kisah teladan sahabat, dan refleksi sikap harian.', 'Tercapai', '{"hadir":2,"sakit":1,"izin":0,"alpa":0,"source":"auto","isAttendanceComplete":true}'::jsonb, NULL, '[]'::jsonb, NULL, NULL)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.homeroom_journals) THEN
    INSERT INTO public.homeroom_journals (id, unit_id, homeroom_teacher_id, homeroom_teacher_niy, homeroom_teacher_name, class_id, journal_date, habituation_items, additional_habituation, class_condition, attendance_summary, photo_urls, supervision_note, note_author) VALUES
    ('588cb84d-cb32-52e3-80a6-7bbb1ba6694c', 'sd', 110, '021718010', 'Aprilia Sri Wayhuni, S.Pd', '921fada1-5826-5217-b262-3ca34c923654', '2026-12-07', '["Apel / Doa Pagi","Kebersihan & Kerapian Kelas","Literasi / Pembiasaan Ibadah","Pengecekan Atribut / Seragam"]'::jsonb, 'Murojaah Surah Al-Mulk ayat 1-15 bersama sebelum jam pertama.', 'Suasana kelas kondusif, piket kebersihan pagi sudah tuntas sebelum bel masuk.', '{"hadir":2,"sakit":1,"izin":0,"alpa":0,"totalActive":3,"source":"auto","isAttendanceComplete":true}'::jsonb, '[]'::jsonb, 'Pembiasaan pagi berjalan disiplin dan catatan siswa tertata baik.', 'Yulmaidar, S.Pd')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.homeroom_journal_student_notes) THEN
    INSERT INTO public.homeroom_journal_student_notes (id, homeroom_journal_id, student_id, student_name, student_nis, category, description, follow_up) VALUES
    ('1b7f74d0-5407-554d-a94a-b39bb1b10e3b', '588cb84d-cb32-52e3-80a6-7bbb1ba6694c', '932010c4-7837-5222-98df-ca5c5ee063d9', 'Zaidan Hakim Pratama', '2106003', 'Kesehatan / Izin', 'Tidak masuk karena demam ringan sejak tadi malam.', 'Orang tua sudah mengirim kabar via WhatsApp; akan dikirimkan tugas ringkas besok.')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- ==============================================================================
-- 24. ISOLASI MULTI-UNIT AKADEMIK, PRESENSI SISWA & INDEKS JURNAL (MIGRASI 012)
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_teaching_journals_unit_teacher_date
  ON public.teaching_journals(unit_id, teacher_id, journal_date DESC);

CREATE INDEX IF NOT EXISTS idx_homeroom_journals_unit_teacher_date
  ON public.homeroom_journals(unit_id, homeroom_teacher_id, journal_date DESC);

CREATE INDEX IF NOT EXISTS idx_student_att_unit_class_date
  ON public.student_attendances(unit_id, class_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_class_schedules_unit_teacher_day
  ON public.class_schedules(unit_id, teacher_id, day_of_week);

CREATE OR REPLACE FUNCTION public.enforce_class_unit_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_class_unit VARCHAR(10);
BEGIN
  IF NEW.class_id IS NOT NULL THEN
    SELECT unit_id INTO v_class_unit FROM public.classes WHERE id = NEW.class_id;
    IF v_class_unit IS NOT NULL AND v_class_unit <> NEW.unit_id THEN
      RAISE EXCEPTION 'Operasi ditolak pada %: kelas milik unit %, tidak sesuai dengan unit %.', TG_TABLE_NAME, v_class_unit, NEW.unit_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.enforce_class_subject_unit_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_class_unit VARCHAR(10);
  v_subject_unit VARCHAR(10);
BEGIN
  IF NEW.class_id IS NOT NULL THEN
    SELECT unit_id INTO v_class_unit FROM public.classes WHERE id = NEW.class_id;
    IF v_class_unit IS NOT NULL AND v_class_unit <> NEW.unit_id THEN
      RAISE EXCEPTION 'Operasi ditolak pada %: kelas milik unit %, bukan unit %.', TG_TABLE_NAME, v_class_unit, NEW.unit_id;
    END IF;
  END IF;
  IF NEW.subject_id IS NOT NULL THEN
    SELECT unit_id INTO v_subject_unit FROM public.subjects WHERE id = NEW.subject_id;
    IF v_subject_unit IS NOT NULL AND v_subject_unit <> NEW.unit_id THEN
      RAISE EXCEPTION 'Operasi ditolak pada %: mata pelajaran milik unit %, bukan unit %.', TG_TABLE_NAME, v_subject_unit, NEW.unit_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_unit_consistency_class_schedules ON public.class_schedules;
CREATE TRIGGER trg_unit_consistency_class_schedules
BEFORE INSERT OR UPDATE ON public.class_schedules
FOR EACH ROW EXECUTE FUNCTION public.enforce_class_subject_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_students ON public.students;
CREATE TRIGGER trg_unit_consistency_students
BEFORE INSERT OR UPDATE ON public.students
FOR EACH ROW EXECUTE FUNCTION public.enforce_class_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_student_attendances ON public.student_attendances;
CREATE TRIGGER trg_unit_consistency_student_attendances
BEFORE INSERT OR UPDATE ON public.student_attendances
FOR EACH ROW EXECUTE FUNCTION public.enforce_class_subject_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_teaching_journals ON public.teaching_journals;
CREATE TRIGGER trg_unit_consistency_teaching_journals
BEFORE INSERT OR UPDATE ON public.teaching_journals
FOR EACH ROW EXECUTE FUNCTION public.enforce_class_subject_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_homeroom_journals ON public.homeroom_journals;
CREATE TRIGGER trg_unit_consistency_homeroom_journals
BEFORE INSERT OR UPDATE ON public.homeroom_journals
FOR EACH ROW EXECUTE FUNCTION public.enforce_class_unit_consistency();

DROP FUNCTION IF EXISTS public.enforce_academic_unit_consistency();

-- ==============================================================================
-- 25. MODUL UPLOAD, PRATINJAU, CATATAN PERBAIKAN & APPROVAL RPP/RPM (MIGRASI 017)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.rpp_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  teacher_id BIGINT NOT NULL,
  teacher_niy VARCHAR(30),
  teacher_name VARCHAR(200) NOT NULL,
  teacher_role_type VARCHAR(30) NOT NULL DEFAULT 'Guru Mapel' CHECK (
    teacher_role_type IN ('Wali Kelas', 'Guru Mapel')
  ),
  doc_type VARCHAR(30) NOT NULL DEFAULT 'RPM' CHECK (
    doc_type IN ('RPM', 'RPP', 'Modul Ajar')
  ),
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026/2027',
  semester VARCHAR(15) NOT NULL CHECK (
    semester IN ('Ganjil', 'Genap')
  ),
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  class_name VARCHAR(120),
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_name VARCHAR(150),
  title VARCHAR(250) NOT NULL,
  description TEXT,
  file_url TEXT,
  file_path TEXT,
  file_name VARCHAR(255) NOT NULL,
  file_mime VARCHAR(150),
  file_size BIGINT NOT NULL DEFAULT 0 CHECK (file_size >= 0 AND file_size <= 10485760),
  status VARCHAR(25) NOT NULL DEFAULT 'Menunggu Review' CHECK (
    status IN ('Menunggu Review', 'Perlu Perbaikan', 'Disetujui')
  ),
  revision_count INTEGER NOT NULL DEFAULT 0 CHECK (revision_count >= 0),
  principal_note TEXT,
  reviewed_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_by_name VARCHAR(200),
  reviewed_at TIMESTAMPTZ,
  review_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rpp_unit_period_status
  ON public.rpp_submissions(unit_id, academic_year, semester, status);
CREATE INDEX IF NOT EXISTS idx_rpp_teacher_period
  ON public.rpp_submissions(teacher_id, academic_year, semester);
CREATE INDEX IF NOT EXISTS idx_rpp_unit_created
  ON public.rpp_submissions(unit_id, created_at DESC);

DROP TRIGGER IF EXISTS set_rpp_submissions_updated_at ON public.rpp_submissions;
CREATE TRIGGER set_rpp_submissions_updated_at
BEFORE UPDATE ON public.rpp_submissions
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_unit_consistency_rpp_submissions ON public.rpp_submissions;
CREATE TRIGGER trg_unit_consistency_rpp_submissions
BEFORE INSERT OR UPDATE ON public.rpp_submissions
FOR EACH ROW EXECUTE FUNCTION public.enforce_class_subject_unit_consistency();

CREATE OR REPLACE FUNCTION public.enforce_rpp_review_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT := COALESCE(public.get_current_user_role()::text, '');
  v_unit TEXT := public.get_current_user_unit();
  v_staff BIGINT := public.get_current_staff_id();
BEGIN
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'Menunggu Review' THEN
      RAISE EXCEPTION 'Dokumen RPP/RPM baru wajib dimulai dengan status Menunggu Review.';
    END IF;
    NEW.reviewed_by_user_id := NULL;
    NEW.reviewed_by_name := NULL;
    NEW.reviewed_at := NULL;
    NEW.principal_note := NULL;
    RETURN NEW;
  END IF;

  IF NEW.unit_id IS DISTINCT FROM OLD.unit_id OR NEW.teacher_id IS DISTINCT FROM OLD.teacher_id THEN
    RAISE EXCEPTION 'Operasi ditolak: unit dan pemilik dokumen RPP/RPM tidak dapat dipindahkan.';
  END IF;

  IF OLD.status = 'Disetujui' THEN
    RAISE EXCEPTION 'Operasi ditolak: dokumen RPP/RPM yang sudah Disetujui telah terkunci dan tidak dapat diubah.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('Disetujui', 'Perlu Perbaikan') THEN
    IF v_role <> 'Kepala Sekolah' OR v_unit IS NULL OR v_unit IS DISTINCT FROM OLD.unit_id THEN
      RAISE EXCEPTION 'Operasi ditolak: hanya Kepala Sekolah dari unit yang sama yang berwenang mereview RPP/RPM.';
    END IF;
    IF NEW.status = 'Perlu Perbaikan' AND char_length(trim(coalesce(NEW.principal_note, ''))) = 0 THEN
      RAISE EXCEPTION 'Catatan perbaikan wajib diisi saat meminta revisi RPP/RPM.';
    END IF;
    NEW.reviewed_by_user_id := v_uid;
    NEW.reviewed_at := clock_timestamp();
    RETURN NEW;
  END IF;

  IF v_role = 'Guru' THEN
    IF v_staff IS NULL OR OLD.teacher_id IS DISTINCT FROM v_staff THEN
      RAISE EXCEPTION 'Operasi ditolak: Anda hanya dapat memperbarui RPP/RPM milik Anda sendiri.';
    END IF;
    IF OLD.status = 'Perlu Perbaikan' AND NEW.file_name IS DISTINCT FROM OLD.file_name THEN
      NEW.status := 'Menunggu Review';
      NEW.revision_count := COALESCE(OLD.revision_count, 0) + 1;
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'Menunggu Review' THEN
      RAISE EXCEPTION 'Operasi ditolak: guru tidak dapat mengubah status persetujuan dokumen.';
    END IF;
    RETURN NEW;
  END IF;

  IF v_role = 'Kepala Sekolah' AND v_unit IS NOT DISTINCT FROM OLD.unit_id THEN
    IF OLD.teacher_id = v_staff AND OLD.status = 'Perlu Perbaikan' AND NEW.file_name IS DISTINCT FROM OLD.file_name THEN
      NEW.status := 'Menunggu Review';
      NEW.revision_count := COALESCE(OLD.revision_count, 0) + 1;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Operasi ditolak: peran % tidak berwenang mengubah dokumen RPP/RPM ini.', v_role;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_rpp_review_rules ON public.rpp_submissions;
CREATE TRIGGER trg_enforce_rpp_review_rules
BEFORE INSERT OR UPDATE ON public.rpp_submissions
FOR EACH ROW EXECUTE FUNCTION public.enforce_rpp_review_rules();

ALTER TABLE public.rpp_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rpp_submissions FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rpp_submissions TO authenticated;

DROP POLICY IF EXISTS "RPP select scoped" ON public.rpp_submissions;
DROP POLICY IF EXISTS "RPP insert own unit" ON public.rpp_submissions;
DROP POLICY IF EXISTS "RPP update scoped" ON public.rpp_submissions;
DROP POLICY IF EXISTS "RPP delete own draft" ON public.rpp_submissions;

CREATE POLICY "RPP select scoped" ON public.rpp_submissions FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Kepala Sekolah', 'Admin Unit') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);

CREATE POLICY "RPP insert own unit" ON public.rpp_submissions FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah')
  AND teacher_id = public.get_current_staff_id()
  AND unit_id = public.get_current_user_unit()
);

CREATE POLICY "RPP update scoped" ON public.rpp_submissions FOR UPDATE TO authenticated USING (
  (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit() AND status <> 'Disetujui')
) WITH CHECK (
  (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit() AND status <> 'Disetujui')
);

CREATE POLICY "RPP delete own draft" ON public.rpp_submissions FOR DELETE TO authenticated USING (
  status <> 'Disetujui'
  AND teacher_id = public.get_current_staff_id()
  AND unit_id = public.get_current_user_unit()
);

INSERT INTO storage.buckets (id, name, public)
VALUES ('rpp-documents', 'rpp-documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DO $$ BEGIN
  UPDATE storage.buckets
  SET file_size_limit = 10485760,
      allowed_mime_types = ARRAY[
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'image/jpeg',
        'image/png',
        'image/webp'
      ]
  WHERE id = 'rpp-documents';
EXCEPTION
  WHEN undefined_column THEN null;
END $$;

DROP POLICY IF EXISTS "RPP storage read scoped" ON storage.objects;
DROP POLICY IF EXISTS "RPP storage insert own unit" ON storage.objects;
DROP POLICY IF EXISTS "RPP storage update own unit" ON storage.objects;
DROP POLICY IF EXISTS "RPP storage delete own unit" ON storage.objects;

CREATE POLICY "RPP storage read scoped" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'rpp-documents'
  AND (
    public.get_current_user_role() = 'Superadmin'
    OR (public.get_current_user_role()::text IN ('Kepala Sekolah', 'Admin Unit') AND (storage.foldername(name))[1] = public.get_current_user_unit())
    OR owner = (SELECT auth.uid())
  )
);
CREATE POLICY "RPP storage insert own unit" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'rpp-documents'
  AND public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah')
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
);
CREATE POLICY "RPP storage update own unit" ON storage.objects FOR UPDATE TO authenticated USING (
  bucket_id = 'rpp-documents'
  AND owner = (SELECT auth.uid())
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
) WITH CHECK (
  bucket_id = 'rpp-documents'
  AND owner = (SELECT auth.uid())
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
);
CREATE POLICY "RPP storage delete own unit" ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'rpp-documents'
  AND owner = (SELECT auth.uid())
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
);

-- ==============================================================================
-- AKHIR SKEMA DATABASE SUPABASE
-- ==============================================================================

-- Retensi foto scan wajah: hapus scan > 90 hari (jalankan via pg_cron / Supabase scheduled job)
-- SELECT cron.schedule('cleanup-old-face-scans', '0 2 * * *', 
--   DELETE FROM storage.objects
--   WHERE bucket_id IN ('presensi-tk','presensi-sd','presensi-smp','presensi-sma','presensi-yayasan')
--     AND created_at < now() - interval '90 days';
-- );
