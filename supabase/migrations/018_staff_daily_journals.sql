-- ==============================================================================
-- MIGRASI 018: JURNAL HARIAN PEGAWAI (NON-GURU: TU, OPERATOR, STAF, DLL.)
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) & selaras dengan Security Hardening Batch B:
--   1. Tabel `public.staff_daily_journals` khusus pegawai non-pendidik
--      (Tata Usaha, Operator Sekolah, Staf Administrasi, dsb.).
--      Format terpisah dari `teaching_journals` / `homeroom_journals` karena
--      pegawai tidak mengajar (tanpa kelas, mapel, jadwal mengajar, atau absen siswa).
--   2. Mendukung lebih dari satu catatan kegiatan kerja per hari.
--   3. RLS ketat `TO authenticated`:
--      - Pegawai hanya melihat, menambah, mengubah, & menghapus jurnal miliknya
--        sendiri di unitnya.
--      - Kepala Sekolah & Admin Unit melihat jurnal unitnya sendiri; Kepala Sekolah
--        dapat menambahkan catatan pembinaan pada unitnya.
--      - Superadmin dapat mengelola & membina lintas unit.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.staff_daily_journals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  staff_id BIGINT NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  staff_niy VARCHAR(30),
  staff_name VARCHAR(200) NOT NULL,
  staff_position VARCHAR(120),
  journal_date DATE NOT NULL,
  start_time VARCHAR(10) NOT NULL DEFAULT '07:10',
  end_time VARCHAR(10) NOT NULL DEFAULT '16:00',
  work_category VARCHAR(80) NOT NULL,
  activity_title VARCHAR(250) NOT NULL,
  activity_details TEXT,
  output_result TEXT,
  work_status VARCHAR(30) NOT NULL DEFAULT 'Selesai' CHECK (
    work_status IN ('Selesai', 'Dalam Proses', 'Tertunda')
  ),
  notes_obstacles TEXT,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  supervision_note TEXT,
  note_author VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT staff_daily_journals_max_photos CHECK (
    jsonb_typeof(photo_urls) = 'array' AND jsonb_array_length(photo_urls) <= 2
  )
);

-- Indeks performa untuk filter unit, periode, pegawai & kategori
CREATE INDEX IF NOT EXISTS idx_staff_daily_journals_unit_date
  ON public.staff_daily_journals(unit_id, journal_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_daily_journals_staff_date
  ON public.staff_daily_journals(staff_id, journal_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_daily_journals_unit_staff_date
  ON public.staff_daily_journals(unit_id, staff_id, journal_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_daily_journals_category
  ON public.staff_daily_journals(work_category);

DROP TRIGGER IF EXISTS set_staff_daily_journals_updated_at ON public.staff_daily_journals;
CREATE TRIGGER set_staff_daily_journals_updated_at
BEFORE UPDATE ON public.staff_daily_journals
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) & HAK AKSES
-- ==============================================================================
ALTER TABLE public.staff_daily_journals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.staff_daily_journals FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_daily_journals TO authenticated;

DROP POLICY IF EXISTS "Staff daily journals select scoped" ON public.staff_daily_journals;
DROP POLICY IF EXISTS "Staff daily journals insert scoped" ON public.staff_daily_journals;
DROP POLICY IF EXISTS "Staff daily journals update scoped" ON public.staff_daily_journals;
DROP POLICY IF EXISTS "Staff daily journals delete scoped" ON public.staff_daily_journals;

CREATE POLICY "Staff daily journals select scoped"
ON public.staff_daily_journals FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah')
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
);

CREATE POLICY "Staff daily journals insert scoped"
ON public.staff_daily_journals FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah')
    AND unit_id = public.get_current_user_unit()
    AND staff_id = public.get_current_staff_id()
  )
  OR (
    public.get_current_user_role() = 'Guru'
    AND staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
);

CREATE POLICY "Staff daily journals update scoped"
ON public.staff_daily_journals FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
);

CREATE POLICY "Staff daily journals delete scoped"
ON public.staff_daily_journals FOR DELETE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
);

-- ==============================================================================
-- AKHIR MIGRASI 018
-- ==============================================================================
