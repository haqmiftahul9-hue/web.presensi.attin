-- ==============================================================================
-- MIGRASI 020: PERBAIKAN RLS AVATARS, KOLOM FOTO_PATH, HARI LIBUR,
--              MATRIKS HAK AKSES, DAN RIWAYAT SANDI
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) & selaras dengan Security Hardening Batch B:
--   1. Storage bucket `avatars` diseragamkan menjadi privat (`public = false`)
--      dengan RLS lengkap:
--      - SELECT: seluruh sesi terautentikasi (untuk menampilkan foto profil/kartu).
--      - INSERT / UPDATE: pengguna terautentikasi untuk folder miliknya sendiri
--        (`{staff_id}/...` atau `owner = auth.uid()`), Admin Unit untuk unitnya,
--        atau Superadmin lintas unit.
--      - DELETE: pemilik file (Guru/Pegawai, Kepala Sekolah, Petugas Presensi)
--        untuk fotonya sendiri, Admin Unit terbatas pada unitnya, atau Superadmin.
--   2. Tambah kolom `foto_path` pada `public.staff` untuk penghapusan & penyegaran
--      signed URL foto profil yang akurat lintas perangkat.
--   3. Tambah tabel `public.holidays` (CRUD Hari Libur Nasional/Yayasan).
--   4. Tambah kolom `permission_matrix` pada `public.global_settings`.
--   5. Tambah tabel `public.password_change_history` (referensi PasswordPolicyService).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. STORAGE BUCKET `avatars` (PRIVAT + RLS SELF-SERVICE & UNIT SCOPED)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DO $$ BEGIN
  UPDATE storage.buckets
  SET file_size_limit = 2097152, -- 2 MB
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
  WHERE id = 'avatars';
EXCEPTION
  WHEN undefined_column THEN null;
END $$;

DROP POLICY IF EXISTS "Public Read Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Insert Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Update Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Delete Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth Read Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth Upload Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth Update Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth Delete Avatars" ON storage.objects;

CREATE POLICY "Auth Read Avatars" ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id = 'avatars'
);

-- Format path baru: {unit_id}/{staff_id}/avatar-{timestamp}.{ext}
-- Tetap mendukung format lama berbasis owner = auth.uid() untuk kompatibilitas mundur.
CREATE POLICY "Auth Upload Avatars" ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'avatars'
  AND (
    public.get_current_user_role() = 'Superadmin'
    OR (
      public.get_current_user_role()::text = 'Admin Unit'
      AND (storage.foldername(name))[1] = public.get_current_user_unit()
    )
    OR (
      (storage.foldername(name))[1] = public.get_current_user_unit()
      AND (storage.foldername(name))[2] = public.get_current_staff_id()::text
    )
    OR (
      array_length(storage.foldername(name), 1) IS NULL
    )
  )
);

CREATE POLICY "Auth Update Avatars" ON storage.objects
FOR UPDATE TO authenticated USING (
  bucket_id = 'avatars'
  AND (
    public.get_current_user_role() = 'Superadmin'
    OR (
      public.get_current_user_role()::text = 'Admin Unit'
      AND (storage.foldername(name))[1] = public.get_current_user_unit()
    )
    OR owner = (SELECT auth.uid())
    OR (storage.foldername(name))[2] = public.get_current_staff_id()::text
  )
) WITH CHECK (
  bucket_id = 'avatars'
  AND (
    public.get_current_user_role() = 'Superadmin'
    OR (
      public.get_current_user_role()::text = 'Admin Unit'
      AND (storage.foldername(name))[1] = public.get_current_user_unit()
    )
    OR owner = (SELECT auth.uid())
    OR (storage.foldername(name))[2] = public.get_current_staff_id()::text
  )
);

CREATE POLICY "Auth Delete Avatars" ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id = 'avatars'
  AND (
    public.get_current_user_role() = 'Superadmin'
    OR (
      public.get_current_user_role()::text = 'Admin Unit'
      AND (storage.foldername(name))[1] = public.get_current_user_unit()
    )
    OR owner = (SELECT auth.uid())
    OR (storage.foldername(name))[2] = public.get_current_staff_id()::text
  )
);

-- ------------------------------------------------------------------------------
-- 2. KOLOM `foto_path` PADA `public.staff`
-- ------------------------------------------------------------------------------
ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS foto_path TEXT;

-- Pastikan Superadmin/Admin Unit/Self dapat memperbarui foto profil di public.staff
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff self update profile" ON public.staff;
CREATE POLICY "Staff self update profile" ON public.staff
FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Admin Unit' AND unit_id = public.get_current_user_unit())
  OR id = public.get_current_staff_id()
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Admin Unit' AND unit_id = public.get_current_user_unit())
  OR id = public.get_current_staff_id()
);

-- ------------------------------------------------------------------------------
-- 3. TABEL `public.holidays` (HARI LIBUR NASIONAL & YAYASAN)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  is_national BOOLEAN NOT NULL DEFAULT true,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_holidays_date ON public.holidays(holiday_date);

DROP TRIGGER IF EXISTS set_holidays_updated_at ON public.holidays;
CREATE TRIGGER set_holidays_updated_at
BEFORE UPDATE ON public.holidays
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.holidays TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.holidays TO authenticated;

DROP POLICY IF EXISTS "Holidays select all" ON public.holidays;
CREATE POLICY "Holidays select all" ON public.holidays
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Holidays superadmin manage" ON public.holidays;
CREATE POLICY "Holidays superadmin manage" ON public.holidays
FOR ALL TO authenticated
USING (public.get_current_user_role() = 'Superadmin')
WITH CHECK (public.get_current_user_role() = 'Superadmin');

-- ------------------------------------------------------------------------------
-- 4. KOLOM `permission_matrix` PADA `public.global_settings`
-- ------------------------------------------------------------------------------
ALTER TABLE public.global_settings
  ADD COLUMN IF NOT EXISTS permission_matrix JSONB;

-- ------------------------------------------------------------------------------
-- 5. TABEL `public.password_change_history` (AUDIT KEBIJAKAN KATA SANDI)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.password_change_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id BIGINT,
  password_hash TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_history_auth_user
  ON public.password_change_history(auth_user_id, changed_at DESC);

ALTER TABLE public.password_change_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_change_history FROM anon;
GRANT SELECT, INSERT ON TABLE public.password_change_history TO authenticated;

DROP POLICY IF EXISTS "Password history select own or superadmin" ON public.password_change_history;
CREATE POLICY "Password history select own or superadmin" ON public.password_change_history
FOR SELECT TO authenticated USING (
  auth_user_id = (SELECT auth.uid())
  OR public.get_current_user_role() = 'Superadmin'
);

DROP POLICY IF EXISTS "Password history insert own" ON public.password_change_history;
CREATE POLICY "Password history insert own" ON public.password_change_history
FOR INSERT TO authenticated WITH CHECK (
  auth_user_id = (SELECT auth.uid())
  OR public.get_current_user_role() = 'Superadmin'
);

-- ==============================================================================
-- AKHIR MIGRASI 020
-- ==============================================================================
