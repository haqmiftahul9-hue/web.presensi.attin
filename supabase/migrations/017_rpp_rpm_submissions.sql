-- ==============================================================================
-- MIGRASI 017: MODUL UPLOAD, PRATINJAU, CATATAN PERBAIKAN & APPROVAL RPP/RPM
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) & selaras dengan Security Hardening Batch B:
--   1. Tabel `public.rpp_submissions` untuk dokumen RPP/RPM/Modul Ajar per semester
--      dari Guru (baik Wali Kelas maupun Guru Mata Pelajaran).
--   2. Indeks komposit per unit/semester/status & per guru/semester.
--   3. RLS ketat `TO authenticated`:
--      - Guru hanya dapat membaca, mengunggah, memperbaiki, & menghapus dokumen
--        miliknya sendiri di unitnya (selama belum berstatus 'Disetujui').
--      - Kepala Sekolah hanya dapat membaca & meninjau (Approve / Catatan Perbaikan)
--        dokumen guru di UNITNYA SENDIRI (`unit_id = get_current_user_unit()`).
--      - Admin Unit (`SELECT` unitnya) & Superadmin (`SELECT` lintas unit) untuk
--        pemantauan kepatuhan tanpa mem-bypass otoritas Kepala Sekolah unit.
--   4. Trigger penjaga integritas review (`enforce_rpp_review_rules`) + penguncian
--      dokumen yang sudah `Disetujui`.
--   5. Private Storage Bucket `rpp-documents` (maks. 10 MB) dengan isolasi folder
--      berbasis unit (`{unit_id}/{tahun}/{semester}/{file}`).
-- ==============================================================================

-- 1. TABEL UTAMA: public.rpp_submissions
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

-- 2. INDEKS PERFORMA QUERY
CREATE INDEX IF NOT EXISTS idx_rpp_unit_period_status
  ON public.rpp_submissions(unit_id, academic_year, semester, status);

CREATE INDEX IF NOT EXISTS idx_rpp_teacher_period
  ON public.rpp_submissions(teacher_id, academic_year, semester);

CREATE INDEX IF NOT EXISTS idx_rpp_unit_created
  ON public.rpp_submissions(unit_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rpp_class_id
  ON public.rpp_submissions(class_id) WHERE class_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_rpp_subject_id
  ON public.rpp_submissions(subject_id) WHERE subject_id IS NOT NULL;

DROP TRIGGER IF EXISTS set_rpp_submissions_updated_at ON public.rpp_submissions;
CREATE TRIGGER set_rpp_submissions_updated_at
BEFORE UPDATE ON public.rpp_submissions
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 3. TRIGGER KONSISTENSI UNIT KELAS & MAPEL (selaras dengan Migrasi 012)
DROP TRIGGER IF EXISTS trg_unit_consistency_rpp_submissions ON public.rpp_submissions;
CREATE TRIGGER trg_unit_consistency_rpp_submissions
BEFORE INSERT OR UPDATE ON public.rpp_submissions
FOR EACH ROW EXECUTE FUNCTION public.enforce_class_subject_unit_consistency();

-- 4. TRIGGER PENJAGA ATURAN REVIEW, APPROVAL KHUSUS KEPALA SEKOLAH PER UNIT & KUNCI DOKUMEN
CREATE OR REPLACE FUNCTION public.enforce_rpp_review_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT := COALESCE(public.get_current_user_role()::text, '');
  v_unit TEXT := public.get_current_user_unit();
  v_staff BIGINT := public.get_current_staff_id();
BEGIN
  -- Izinkan eksekusi migrasi / SQL Editor / service_role tanpa JWT pengguna
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  -- INSERT: setiap unggahan baru wajib berstatus 'Menunggu Review'
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'Menunggu Review' THEN
      RAISE EXCEPTION 'Dokumen RPP/RPM baru wajib dimulai dengan status Menunggu Review.';
    END IF;
    IF v_role = 'Kepala Sekolah' AND v_unit IS NOT NULL AND NEW.unit_id IS DISTINCT FROM v_unit THEN
      RAISE EXCEPTION 'Operasi ditolak: Anda hanya dapat mengunggah dokumen di unit Anda sendiri.';
    END IF;
    IF v_role = 'Guru' THEN
      IF v_staff IS NOT NULL AND NEW.teacher_id IS DISTINCT FROM v_staff THEN
        RAISE EXCEPTION 'Operasi ditolak: guru hanya dapat mengunggah RPP/RPM atas namanya sendiri.';
      END IF;
      IF v_unit IS NOT NULL AND NEW.unit_id IS DISTINCT FROM v_unit THEN
        RAISE EXCEPTION 'Operasi ditolak: dokumen harus berada pada unit tugas Anda.';
      END IF;
    END IF;
    NEW.reviewed_by_user_id := NULL;
    NEW.reviewed_by_name := NULL;
    NEW.reviewed_at := NULL;
    NEW.principal_note := NULL;
    RETURN NEW;
  END IF;

  -- UPDATE: blokir perubahan kepemilikan & unit
  IF NEW.unit_id IS DISTINCT FROM OLD.unit_id OR NEW.teacher_id IS DISTINCT FROM OLD.teacher_id THEN
    RAISE EXCEPTION 'Operasi ditolak: unit dan pemilik dokumen RPP/RPM tidak dapat dipindahkan.';
  END IF;

  -- Dokumen yang sudah Disetujui terkunci
  IF OLD.status = 'Disetujui' THEN
    RAISE EXCEPTION 'Operasi ditolak: dokumen RPP/RPM yang sudah Disetujui telah terkunci dan tidak dapat diubah.';
  END IF;

  -- Perubahan status menjadi Disetujui atau Perlu Perbaikan: KHUSUS Kepala Sekolah di unit yang sama
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('Disetujui', 'Perlu Perbaikan') THEN
    IF v_role <> 'Kepala Sekolah' THEN
      RAISE EXCEPTION 'Operasi ditolak: hanya Kepala Sekolah unit yang berwenang menyetujui atau memberi catatan perbaikan RPP/RPM.';
    END IF;
    IF v_unit IS NULL OR v_unit IS DISTINCT FROM OLD.unit_id THEN
      RAISE EXCEPTION 'Operasi ditolak: Kepala Sekolah hanya dapat mereview RPP/RPM di unitnya sendiri.';
    END IF;
    IF NEW.status = 'Perlu Perbaikan' AND char_length(trim(coalesce(NEW.principal_note, ''))) = 0 THEN
      RAISE EXCEPTION 'Catatan perbaikan wajib diisi saat meminta revisi RPP/RPM.';
    END IF;
    NEW.reviewed_by_user_id := v_uid;
    NEW.reviewed_at := clock_timestamp();
    RETURN NEW;
  END IF;

  -- Guru memperbarui / mengunggah ulang revisi file miliknya sendiri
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

  -- Kepala Sekolah mengunggah revisi untuk dokumen RPP/RPM miliknya sendiri (bila mengajar)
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

-- 5. HAK AKSES & ROW LEVEL SECURITY (RLS)
ALTER TABLE public.rpp_submissions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rpp_submissions FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rpp_submissions TO authenticated;

DROP POLICY IF EXISTS "RPP select scoped" ON public.rpp_submissions;
DROP POLICY IF EXISTS "RPP insert own unit" ON public.rpp_submissions;
DROP POLICY IF EXISTS "RPP update scoped" ON public.rpp_submissions;
DROP POLICY IF EXISTS "RPP delete own draft" ON public.rpp_submissions;

CREATE POLICY "RPP select scoped"
ON public.rpp_submissions FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Kepala Sekolah', 'Admin Unit')
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    public.get_current_user_role() = 'Guru'
    AND teacher_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
);

CREATE POLICY "RPP insert own unit"
ON public.rpp_submissions FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah')
  AND teacher_id = public.get_current_staff_id()
  AND unit_id = public.get_current_user_unit()
);

CREATE POLICY "RPP update scoped"
ON public.rpp_submissions FOR UPDATE TO authenticated USING (
  (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    public.get_current_user_role() = 'Guru'
    AND teacher_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
    AND status <> 'Disetujui'
  )
) WITH CHECK (
  (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    public.get_current_user_role() = 'Guru'
    AND teacher_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
    AND status <> 'Disetujui'
  )
);

CREATE POLICY "RPP delete own draft"
ON public.rpp_submissions FOR DELETE TO authenticated USING (
  status <> 'Disetujui'
  AND teacher_id = public.get_current_staff_id()
  AND unit_id = public.get_current_user_unit()
);

-- 6. PRIVATE STORAGE BUCKET `rpp-documents` (maks. 10 MB)
INSERT INTO storage.buckets (id, name, public)
VALUES ('rpp-documents', 'rpp-documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DO $$ BEGIN
  UPDATE storage.buckets
  SET file_size_limit = 10485760, -- 10 MB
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

CREATE POLICY "RPP storage read scoped"
ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'rpp-documents'
  AND (
    public.get_current_user_role() = 'Superadmin'
    OR (
      public.get_current_user_role()::text IN ('Kepala Sekolah', 'Admin Unit')
      AND (storage.foldername(name))[1] = public.get_current_user_unit()
    )
    OR owner = (SELECT auth.uid())
  )
);

CREATE POLICY "RPP storage insert own unit"
ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'rpp-documents'
  AND public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah')
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
);

CREATE POLICY "RPP storage update own unit"
ON storage.objects FOR UPDATE TO authenticated USING (
  bucket_id = 'rpp-documents'
  AND owner = (SELECT auth.uid())
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
) WITH CHECK (
  bucket_id = 'rpp-documents'
  AND owner = (SELECT auth.uid())
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
);

CREATE POLICY "RPP storage delete own unit"
ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'rpp-documents'
  AND owner = (SELECT auth.uid())
  AND (storage.foldername(name))[1] = public.get_current_user_unit()
);

-- ==============================================================================
-- AKHIR MIGRASI 017
-- ==============================================================================
