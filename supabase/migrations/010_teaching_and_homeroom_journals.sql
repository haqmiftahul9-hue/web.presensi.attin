-- ==============================================================================
-- MIGRASI 010: MODUL JURNAL HARIAN MENGAJAR (GURU MAPEL & WALI KELAS)
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) untuk PostgreSQL / Supabase.
-- Meliputi:
--   1. public.teaching_journals (Jurnal Harian Guru Mata Pelajaran & Inval)
--   2. public.homeroom_journals (Jurnal Harian Wali Kelas)
--   3. public.homeroom_journal_student_notes (Catatan Khusus Siswa oleh Wali Kelas)
--   4. Trigger penguncian jurnal berstatus 'Disetujui' (hanya Kepsek/Superadmin
--      yang bisa membatalkan menjadi 'Perlu Revisi')
--   5. RLS policies per role & unit + Storage Bucket 'journal-photos'
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 1. TABEL: JURNAL HARIAN GURU MATA PELAJARAN (teaching_journals)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.teaching_journals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  teacher_niy VARCHAR(30),
  teacher_name VARCHAR(200) NOT NULL,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  schedule_id UUID REFERENCES public.class_schedules(id) ON DELETE SET NULL,
  journal_date DATE NOT NULL,
  time_slot VARCHAR(60) NOT NULL,
  is_substitute BOOLEAN NOT NULL DEFAULT false,
  replaced_teacher_id BIGINT REFERENCES public.staff(id) ON DELETE SET NULL,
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
  verification_status VARCHAR(25) NOT NULL DEFAULT 'Menunggu' CHECK (
    verification_status IN ('Menunggu', 'Disetujui', 'Perlu Revisi')
  ),
  supervision_note TEXT,
  verified_by_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  verified_by_name VARCHAR(200),
  verified_by_role VARCHAR(50),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT teaching_journals_max_photos CHECK (jsonb_typeof(photo_urls) = 'array' AND jsonb_array_length(photo_urls) <= 2)
);

-- Mencegah duplikasi 2 jurnal ganda untuk jadwal rutin & tanggal yang sama
CREATE UNIQUE INDEX IF NOT EXISTS idx_teaching_journals_schedule_date_unique
  ON public.teaching_journals(schedule_id, journal_date)
  WHERE schedule_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_teaching_journals_unit_date ON public.teaching_journals(unit_id, journal_date DESC);
CREATE INDEX IF NOT EXISTS idx_teaching_journals_teacher ON public.teaching_journals(teacher_id, journal_date DESC);
CREATE INDEX IF NOT EXISTS idx_teaching_journals_status ON public.teaching_journals(verification_status);

DROP TRIGGER IF EXISTS set_teaching_journals_updated_at ON public.teaching_journals;
CREATE TRIGGER set_teaching_journals_updated_at
BEFORE UPDATE ON public.teaching_journals
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ==============================================================================
-- 2. TABEL: JURNAL HARIAN WALI KELAS (homeroom_journals)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.homeroom_journals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  homeroom_teacher_id BIGINT NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  homeroom_teacher_niy VARCHAR(30),
  homeroom_teacher_name VARCHAR(200) NOT NULL,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  journal_date DATE NOT NULL,
  habituation_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  additional_habituation TEXT,
  class_condition TEXT NOT NULL,
  attendance_summary JSONB NOT NULL DEFAULT '{"hadir":0,"sakit":0,"izin":0,"alpa":0,"totalActive":0,"source":"auto","isAttendanceComplete":false}'::jsonb,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  verification_status VARCHAR(25) NOT NULL DEFAULT 'Menunggu' CHECK (
    verification_status IN ('Menunggu', 'Disetujui', 'Perlu Revisi')
  ),
  supervision_note TEXT,
  verified_by_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  verified_by_name VARCHAR(200),
  verified_by_role VARCHAR(50),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT homeroom_journals_class_date_unique UNIQUE (class_id, journal_date),
  CONSTRAINT homeroom_journals_max_photos CHECK (jsonb_typeof(photo_urls) = 'array' AND jsonb_array_length(photo_urls) <= 2)
);

CREATE INDEX IF NOT EXISTS idx_homeroom_journals_unit_date ON public.homeroom_journals(unit_id, journal_date DESC);
CREATE INDEX IF NOT EXISTS idx_homeroom_journals_teacher ON public.homeroom_journals(homeroom_teacher_id, journal_date DESC);
CREATE INDEX IF NOT EXISTS idx_homeroom_journals_status ON public.homeroom_journals(verification_status);

DROP TRIGGER IF EXISTS set_homeroom_journals_updated_at ON public.homeroom_journals;
CREATE TRIGGER set_homeroom_journals_updated_at
BEFORE UPDATE ON public.homeroom_journals
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ==============================================================================
-- 3. TABEL: CATATAN KHUSUS SISWA WALI KELAS (homeroom_journal_student_notes)
-- ==============================================================================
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

-- ==============================================================================
-- 4. TRIGGER PENGUNCIAN: JURNAL BERSTATUS 'Disetujui' TIDAK BISA DIUBAH GURU
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.prevent_approved_journal_mutation_by_teacher()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
BEGIN
  v_role := COALESCE(public.get_current_user_role()::text, '');
  IF OLD.verification_status = 'Disetujui' AND v_role NOT IN ('Superadmin', 'Kepala Sekolah') THEN
    RAISE EXCEPTION 'Jurnal yang sudah disetujui/diparaf oleh Kepala Sekolah terkunci dan tidak dapat diubah atau dihapus.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_lock_approved_teaching_journal ON public.teaching_journals;
CREATE TRIGGER trg_lock_approved_teaching_journal
BEFORE UPDATE OR DELETE ON public.teaching_journals
FOR EACH ROW EXECUTE FUNCTION public.prevent_approved_journal_mutation_by_teacher();

DROP TRIGGER IF EXISTS trg_lock_approved_homeroom_journal ON public.homeroom_journals;
CREATE TRIGGER trg_lock_approved_homeroom_journal
BEFORE UPDATE OR DELETE ON public.homeroom_journals
FOR EACH ROW EXECUTE FUNCTION public.prevent_approved_journal_mutation_by_teacher();

-- ==============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
ALTER TABLE public.teaching_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homeroom_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homeroom_journal_student_notes ENABLE ROW LEVEL SECURITY;

-- 5.1 Policies teaching_journals
DROP POLICY IF EXISTS "Teaching journals select scoped" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals insert teacher kepsek" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals update scoped" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals delete scoped" ON public.teaching_journals;

CREATE POLICY "Teaching journals select scoped" ON public.teaching_journals FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id())
);

CREATE POLICY "Teaching journals insert teacher kepsek" ON public.teaching_journals FOR INSERT WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);

CREATE POLICY "Teaching journals update scoped" ON public.teaching_journals FOR UPDATE USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (
    public.get_current_user_role() = 'Guru'
    AND teacher_id = public.get_current_staff_id()
    AND verification_status <> 'Disetujui'
  )
);

CREATE POLICY "Teaching journals delete scoped" ON public.teaching_journals FOR DELETE USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role() = 'Guru'
    AND teacher_id = public.get_current_staff_id()
    AND verification_status <> 'Disetujui'
  )
);

-- 5.2 Policies homeroom_journals
DROP POLICY IF EXISTS "Homeroom journals select scoped" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals insert teacher kepsek" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals update scoped" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals delete scoped" ON public.homeroom_journals;

CREATE POLICY "Homeroom journals select scoped" ON public.homeroom_journals FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND homeroom_teacher_id = public.get_current_staff_id())
);

CREATE POLICY "Homeroom journals insert teacher kepsek" ON public.homeroom_journals FOR INSERT WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND homeroom_teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);

CREATE POLICY "Homeroom journals update scoped" ON public.homeroom_journals FOR UPDATE USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (
    public.get_current_user_role() = 'Guru'
    AND homeroom_teacher_id = public.get_current_staff_id()
    AND verification_status <> 'Disetujui'
  )
);

CREATE POLICY "Homeroom journals delete scoped" ON public.homeroom_journals FOR DELETE USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role() = 'Guru'
    AND homeroom_teacher_id = public.get_current_staff_id()
    AND verification_status <> 'Disetujui'
  )
);

-- 5.3 Policies homeroom_journal_student_notes
DROP POLICY IF EXISTS "Homeroom student notes select scoped" ON public.homeroom_journal_student_notes;
DROP POLICY IF EXISTS "Homeroom student notes manage teacher" ON public.homeroom_journal_student_notes;

CREATE POLICY "Homeroom student notes select scoped" ON public.homeroom_journal_student_notes FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.homeroom_journals hj
    WHERE hj.id = homeroom_journal_student_notes.homeroom_journal_id
      AND (
        public.get_current_user_role() = 'Superadmin'
        OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND hj.unit_id = public.get_current_user_unit())
        OR (public.get_current_user_role() = 'Guru' AND hj.homeroom_teacher_id = public.get_current_staff_id())
      )
  )
);

CREATE POLICY "Homeroom student notes manage teacher" ON public.homeroom_journal_student_notes FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.homeroom_journals hj
    WHERE hj.id = homeroom_journal_student_notes.homeroom_journal_id
      AND (
        public.get_current_user_role() = 'Superadmin'
        OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND hj.unit_id = public.get_current_user_unit())
        OR (
          public.get_current_user_role() = 'Guru'
          AND hj.homeroom_teacher_id = public.get_current_staff_id()
          AND hj.verification_status <> 'Disetujui'
        )
      )
  )
);

-- ==============================================================================
-- 6. STORAGE BUCKET: 'journal-photos' (TERSTRUKTUR PER UNIT/TAHUN/BULAN)
-- ==============================================================================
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
