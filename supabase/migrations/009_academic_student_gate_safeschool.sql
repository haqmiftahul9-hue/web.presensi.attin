-- ==============================================================================
-- MIGRASI 009: MODUL AKADEMIK, KESISWAAN, PIKET GERBANG & SEKOLAH AMAN
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) untuk PostgreSQL / Supabase.
-- Meliputi:
--   1. Akademik: classes, subjects, class_schedules
--   2. Kesiswaan: students, student_attendances
--   3. Piket Gerbang: gate_duty_schedules, gate_duty_logs
--   4. Sekolah Aman: safe_school_settings, safe_school_reports, safe_school_report_logs
--   5. Keamanan 3 Lapis & Privasi:
--      - RLS ketat pada semua tabel (Admin Unit & Guru DIBLOKIR dari Sekolah Aman)
--      - Private storage bucket 'safe-school-evidence' (akses baca hanya Superadmin & Kepsek)
--      - RPC SECURITY DEFINER untuk Portal Publik (Submit Laporan & Cek Status Tiket)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Pastikan helper updated_at tersedia
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ==============================================================================
-- 1. MODUL AKADEMIK
-- ==============================================================================

-- 1.1 Tabel Kelas (classes)
CREATE TABLE IF NOT EXISTS public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  grade_level VARCHAR(30) NOT NULL,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026/2027',
  homeroom_teacher_id BIGINT REFERENCES public.staff(id) ON DELETE SET NULL,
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

-- 1.2 Tabel Mata Pelajaran (subjects)
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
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

-- 1.3 Tabel Jadwal Pelajaran (class_schedules)
CREATE TABLE IF NOT EXISTS public.class_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  teacher_id BIGINT NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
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

-- ==============================================================================
-- 2. MODUL KESISWAAN
-- ==============================================================================

-- 2.1 Tabel Data Siswa (students)
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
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

-- 2.2 Tabel Kehadiran Siswa (student_attendances)
CREATE TABLE IF NOT EXISTS public.student_attendances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  attendance_mode VARCHAR(20) NOT NULL CHECK (attendance_mode IN ('homeroom_daily', 'subject')),
  schedule_id UUID REFERENCES public.class_schedules(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('Hadir', 'Sakit', 'Izin', 'Alpa')),
  notes TEXT,
  recorded_by_staff_id BIGINT REFERENCES public.staff(id) ON DELETE SET NULL,
  recorded_by_name VARCHAR(150),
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

-- ==============================================================================
-- 3. MODUL PIKET GERBANG
-- ==============================================================================

-- 3.1 Jadwal Piket Gerbang (gate_duty_schedules)
CREATE TABLE IF NOT EXISTS public.gate_duty_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  staff_id BIGINT NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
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

-- 3.2 Log Harian Piket Gerbang (gate_duty_logs)
CREATE TABLE IF NOT EXISTS public.gate_duty_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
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
  recorded_by_staff_id BIGINT REFERENCES public.staff(id) ON DELETE SET NULL,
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

-- ==============================================================================
-- 4. MODUL SEKOLAH AMAN (SANGAT RAHASIA — KHUSUS SUPERADMIN & KEPALA SEKOLAH)
-- ==============================================================================

-- 4.1 Setelan Sekolah Aman & Kanal Publik (safe_school_settings)
CREATE TABLE IF NOT EXISTS public.safe_school_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) UNIQUE REFERENCES public.units(id) ON DELETE CASCADE,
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

-- 4.2 Laporan Sekolah Aman (safe_school_reports)
CREATE TABLE IF NOT EXISTS public.safe_school_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code VARCHAR(30) NOT NULL UNIQUE,
  unit_id VARCHAR(10) REFERENCES public.units(id) ON DELETE SET NULL,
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

-- 4.3 Riwayat Pembaruan Status Laporan (safe_school_report_logs)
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

-- ==============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_duty_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_duty_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safe_school_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safe_school_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safe_school_report_logs ENABLE ROW LEVEL SECURITY;

-- 5.1 Policies Akademik & Kesiswaan & Piket
DROP POLICY IF EXISTS "Classes select scoped" ON public.classes;
DROP POLICY IF EXISTS "Classes manage admin kepsek" ON public.classes;
CREATE POLICY "Classes select scoped" ON public.classes FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Guru', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
);
CREATE POLICY "Classes manage admin kepsek" ON public.classes FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

DROP POLICY IF EXISTS "Subjects select scoped" ON public.subjects;
DROP POLICY IF EXISTS "Subjects manage admin kepsek" ON public.subjects;
CREATE POLICY "Subjects select scoped" ON public.subjects FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Guru') AND unit_id = public.get_current_user_unit())
);
CREATE POLICY "Subjects manage admin kepsek" ON public.subjects FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

DROP POLICY IF EXISTS "Schedules select scoped" ON public.class_schedules;
DROP POLICY IF EXISTS "Schedules manage admin kepsek" ON public.class_schedules;
CREATE POLICY "Schedules select scoped" ON public.class_schedules FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id())
);
CREATE POLICY "Schedules manage admin kepsek" ON public.class_schedules FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

DROP POLICY IF EXISTS "Students select scoped" ON public.students;
DROP POLICY IF EXISTS "Students manage admin superadmin" ON public.students;
CREATE POLICY "Students select scoped" ON public.students FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
  OR (
    public.get_current_user_role() = 'Guru'
    AND unit_id = public.get_current_user_unit()
    AND (
      EXISTS (SELECT 1 FROM public.classes c WHERE c.id = students.class_id AND c.homeroom_teacher_id = public.get_current_staff_id())
      OR EXISTS (SELECT 1 FROM public.class_schedules cs WHERE cs.class_id = students.class_id AND cs.teacher_id = public.get_current_staff_id())
    )
  )
);
CREATE POLICY "Students manage admin superadmin" ON public.students FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

DROP POLICY IF EXISTS "Student attendances select scoped" ON public.student_attendances;
DROP POLICY IF EXISTS "Student attendances write guru admin" ON public.student_attendances;
CREATE POLICY "Student attendances select scoped" ON public.student_attendances FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (
    public.get_current_user_role() = 'Guru'
    AND unit_id = public.get_current_user_unit()
    AND (
      recorded_by_staff_id = public.get_current_staff_id()
      OR EXISTS (SELECT 1 FROM public.classes c WHERE c.id = student_attendances.class_id AND c.homeroom_teacher_id = public.get_current_staff_id())
      OR EXISTS (SELECT 1 FROM public.class_schedules cs WHERE cs.class_id = student_attendances.class_id AND cs.teacher_id = public.get_current_staff_id())
    )
  )
);
CREATE POLICY "Student attendances write guru admin" ON public.student_attendances FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (
    public.get_current_user_role() = 'Guru'
    AND unit_id = public.get_current_user_unit()
    AND (
      EXISTS (SELECT 1 FROM public.classes c WHERE c.id = student_attendances.class_id AND c.homeroom_teacher_id = public.get_current_staff_id())
      OR EXISTS (SELECT 1 FROM public.class_schedules cs WHERE cs.class_id = student_attendances.class_id AND cs.teacher_id = public.get_current_staff_id())
    )
  )
);

DROP POLICY IF EXISTS "Gate duty schedules select scoped" ON public.gate_duty_schedules;
DROP POLICY IF EXISTS "Gate duty schedules manage admin kepsek" ON public.gate_duty_schedules;
CREATE POLICY "Gate duty schedules select scoped" ON public.gate_duty_schedules FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Guru', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
);
CREATE POLICY "Gate duty schedules manage admin kepsek" ON public.gate_duty_schedules FOR ALL USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

DROP POLICY IF EXISTS "Gate duty logs select scoped" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs insert duty staff" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs update admin" ON public.gate_duty_logs;
CREATE POLICY "Gate duty logs select scoped" ON public.gate_duty_logs FOR SELECT USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND recorded_by_staff_id = public.get_current_staff_id())
);
CREATE POLICY "Gate duty logs insert duty staff" ON public.gate_duty_logs FOR INSERT WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
  OR (
    public.get_current_user_role() = 'Guru'
    AND unit_id = public.get_current_user_unit()
    AND EXISTS (
      SELECT 1 FROM public.gate_duty_schedules gds
      WHERE gds.staff_id = public.get_current_staff_id() AND gds.is_active = true
    )
  )
);
CREATE POLICY "Gate duty logs update admin" ON public.gate_duty_logs FOR UPDATE USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

-- 5.2 Policies SEKOLAH AMAN — SANGAT KETAT!
-- Hanya Superadmin dan Kepala Sekolah yang bisa SELECT/UPDATE/INSERT/DELETE.
-- Role Admin Unit, Guru, Petugas Presensi, dan anon DIBLOKIR TOTAL dari tabel.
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

-- ==============================================================================
-- 6. PRIVATE STORAGE BUCKET UNTUK BUKTI SEKOLAH AMAN
-- ==============================================================================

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

-- Hanya Superadmin dan Kepala Sekolah yang boleh membaca / membuat signed URL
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

-- ==============================================================================
-- 7. RPC AMAN UNTUK PORTAL PUBLIK SEKOLAH AMAN (TANPA LOGIN)
-- ==============================================================================

-- 7.1 Ambil konfigurasi kanal publik (lokasi & status aktif)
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

-- 7.2 Generator kode tiket unik SA-YYYY-XXXX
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

-- 7.3 Kirim laporan baru dari Portal Publik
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

-- 7.4 Cek status laporan publik berdasarkan kode tiket (tanpa membocorkan identitas / catatan internal)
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

-- ==============================================================================
-- 8. SEED AWAL KONFIGURASI SEKOLAH AMAN (GLOBAL)
-- ==============================================================================
INSERT INTO public.safe_school_settings (unit_id, channel_slug, is_channel_active)
VALUES (NULL, 'yayasan', true)
ON CONFLICT (channel_slug) DO NOTHING;
