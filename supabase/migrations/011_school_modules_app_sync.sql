-- ==============================================================================
-- MIGRASI 011: PENYESUAIAN SINKRONISASI MODUL SEKOLAH (AKADEMIK, KESISWAAN, PIKET & JURNAL)
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) untuk database yang sudah menjalankan
-- migrasi 009 & 010 sebelumnya. (Identik dengan bagian 23 pada supabase/schema.sql.)
-- ==============================================================================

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
    ('921fada1-5826-5217-b262-3ca34c923654', 'sd', '6A Al-Fatih', '6', '2026/2027', 2, '049097021', 'Bustanul Abidin, S.Pd', 'Gedung A Lt. 2', 28, true),
    ('5e170d00-ad64-5b78-8e3c-e6e6d706d595', 'sd', '3A Al-Kautsar', '3', '2026/2027', 3, '049098034', 'Sulasmi, S.Pd', 'Gedung A Lt. 1', 28, true),
    ('9212e1ae-f6b6-5896-8c03-96c456e89393', 'sd', '1A Ar-Rahman', '1', '2026/2027', 4, '049001054', 'Wisna Yunita, S.Pd', 'Gedung B Lt. 1', 26, true),
    ('7a14fa7d-77d9-50a3-9a76-32170c2f80d8', 'sd', '2A Al-Ikhlas', '2', '2026/2027', 10, '029056134', 'Dewi Sartika, S.Pd', 'Gedung B Lt. 2', 28, true),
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
    ('bc04e75f-713a-520c-a548-5cf2a1398170', 'sd', 'TMT-SD', 'Tematik Terpadu', 'SDIT Kelas 1-3', 'Pembelajaran terpadu Bahasa Indonesia, PPKn, dan IPAS dasar.', true),
    ('a0a229e3-4dd1-508e-a831-4ba9d3feabd6', 'smp', 'PAI-SMP', 'Pendidikan Agama Islam', 'SMPIT Kelas 7-9', 'Pendalaman syariah, sirah nabawiyah, dan akhlak remaja.', true),
    ('4392856f-51db-5970-a319-769a48f1f404', 'tk', 'STR-TK', 'Sentra Persiapan & Ibadah', 'TKIT', 'Pengembangan motorik, keaksaraan awal, dan pembiasaan doa harian.', true)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.class_schedules) THEN
    INSERT INTO public.class_schedules (id, unit_id, class_id, subject_id, teacher_id, teacher_niy, teacher_name, day_of_week, day_name, start_time, end_time, academic_year, notes) VALUES
    ('189d8ce1-d80b-5fcb-ba5d-79a2c1ddfca6', 'sd', '921fada1-5826-5217-b262-3ca34c923654', '59d6f6ec-f939-5a3f-aacf-c9adef174457', 2, '049097021', 'Bustanul Abidin, S.Pd', 1, 'Senin', '07:30', '09:00', '2026/2027', 'Matematika kelas 6A'),
    ('159d8828-521f-5560-a2a1-804d9a091177', 'sd', '921fada1-5826-5217-b262-3ca34c923654', '6158ffe0-e7a4-52c9-900c-4fc3040ee31b', 7, '049033108', 'Hendra Kurniawan, S.Pd.I', 1, 'Senin', '09:30', '11:00', '2026/2027', NULL),
    ('169d89bb-e3e2-54a1-8999-0b7872342648', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', 'bc0d3624-1159-5867-af34-4225e4da9cff', 3, '049098034', 'Sulasmi, S.Pd', 2, 'Selasa', '07:30', '09:00', '2026/2027', 'Setoran hafalan juz 30'),
    ('1b9d919a-5df6-5a36-9f7d-22cb89069491', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', '59d6f6ec-f939-5a3f-aacf-c9adef174457', 2, '049097021', 'Bustanul Abidin, S.Pd', 3, 'Rabu', '08:00', '09:30', '2026/2027', NULL),
    ('1c9d932d-efba-5977-8674-adf66131a962', 'sd', '9212e1ae-f6b6-5896-8c03-96c456e89393', 'bc04e75f-713a-520c-a548-5cf2a1398170', 4, '049001054', 'Wisna Yunita, S.Pd', 4, 'Kamis', '07:30', '09:30', '2026/2027', NULL),
    ('199d8e74-69ce-5f0c-9415-1ea1395cbe33', 'sd', '5e170d00-ad64-5b78-8e3c-e6e6d706d595', '6158ffe0-e7a4-52c9-900c-4fc3040ee31b', 9, '029045122', 'Rizal Ramli, S.Pd.I', 5, 'Jumat', '07:30', '09:00', '2026/2027', NULL),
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
    ('009bf297-0391-5a28-8e0d-fb4a2db289c8', 'sd', '952013ea-6c60-5d4c-a2fb-53060f368d7b', '921fada1-5826-5217-b262-3ca34c923654', 'homeroom_daily', NULL, NULL, '2026-12-07', 'Hadir', NULL, 2, 'Bustanul Abidin, S.Pd', 'homeroom_daily:952013ea-6c60-5d4c-a2fb-53060f368d7b:-:2026-12-07'),
    ('019bf42a-897c-5493-89a6-74b5a5314b55', 'sd', '94201257-fe23-5c8d-853c-b1f1370b78aa', '921fada1-5826-5217-b262-3ca34c923654', 'homeroom_daily', NULL, NULL, '2026-12-07', 'Hadir', NULL, 2, 'Bustanul Abidin, S.Pd', 'homeroom_daily:94201257-fe23-5c8d-853c-b1f1370b78aa:-:2026-12-07'),
    ('029bf5bd-f7b9-5552-9d49-8d207d5c6026', 'sd', '932010c4-7837-5222-98df-ca5c5ee063d9', '921fada1-5826-5217-b262-3ca34c923654', 'homeroom_daily', NULL, NULL, '2026-12-07', 'Sakit', 'Demam ringan, konfirmasi orang tua via WA', 2, 'Bustanul Abidin, S.Pd', 'homeroom_daily:932010c4-7837-5222-98df-ca5c5ee063d9:-:2026-12-07')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.gate_duty_schedules) THEN
    INSERT INTO public.gate_duty_schedules (id, unit_id, staff_id, staff_niy, staff_name, day_of_week, day_name, shift_name, start_time, end_time, is_active, notes) VALUES
    ('4e572675-a81a-5767-b7a8-525b989ce454', 'sd', 2, '049097021', 'Bustanul Abidin, S.Pd', 1, 'Senin', 'Pagi', '06:30', '07:45', true, 'Penyambutan siswa gerbang utama'),
    ('4b5721bc-2e06-51d2-8a9c-3a9c101ba5e1', 'sd', 7, '049033108', 'Hendra Kurniawan, S.Pd.I', 1, 'Senin', 'Pagi', '06:30', '07:45', true, 'Gerbang selatan'),
    ('4c57234f-b3f2-5c3d-b6f9-2231e846bab2', 'sd', 3, '049098034', 'Sulasmi, S.Pd', 2, 'Selasa', 'Pagi', '06:30', '07:45', true, NULL),
    ('49571e96-39dd-56a8-b1e2-6b72211e22c7', 'sd', 4, '049001054', 'Wisna Yunita, S.Pd', 3, 'Rabu', 'Pagi', '06:30', '07:45', true, NULL),
    ('4a572029-bfc9-5113-9e3f-5307f9493798', 'sd', 9, '029045122', 'Rizal Ramli, S.Pd.I', 4, 'Kamis', 'Pagi', '06:30', '07:45', true, NULL),
    ('47571b70-45b5-5b7e-a67a-674870c7f925', 'sd', 10, '029056134', 'Dewi Sartika, S.Pd', 5, 'Jumat', 'Pagi', '06:30', '07:45', true, NULL),
    ('48571d03-cba1-55e9-92d7-4edd48f30df6', 'sd', 2, '049097021', 'Bustanul Abidin, S.Pd', 6, 'Sabtu', 'Pagi', '06:45', '07:45', true, NULL),
    ('5557317a-518d-5054-b8eb-7b6e81ca760b', 'smp', 1, '049005069', 'Erianto, S.Ag, M.Pd.I', 1, 'Senin', 'Pagi', '06:30', '07:45', true, NULL)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.gate_duty_logs) THEN
    INSERT INTO public.gate_duty_logs (id, unit_id, duty_schedule_id, log_date, event_time, log_type, student_id, student_name, class_id, class_name, late_minutes, reason, follow_up, recorded_by_staff_id, recorded_by_name) VALUES
    ('a51162e8-0b0e-5972-9119-5bf8cfae1e1d', 'sd', '4e572675-a81a-5767-b7a8-525b989ce454', '2026-12-07', '2026-12-07T07:22:00+07:00', 'Siswa Terlambat', '932010c4-7837-5222-98df-ca5c5ee063d9', 'Zaidan Hakim Pratama', '921fada1-5826-5217-b262-3ca34c923654', '6A Al-Fatih', 12, 'Ban kendaraan orang tua bocor di perjalanan', 'Sudah dicatat & diarahkan mengikuti baris masuk kelas', 2, 'Bustanul Abidin, S.Pd'),
    ('a81167a1-8522-5f07-9d7f-35f7582f5c90', 'sd', '4e572675-a81a-5767-b7a8-525b989ce454', '2026-12-07', '2026-12-07T07:40:00+07:00', 'Kejadian Harian', NULL, NULL, NULL, NULL, 0, 'Arus antar jemput pagi berjalan tertib, gerbang ditutup pukul 07:40 WIB.', 'Kondusif', 2, 'Bustanul Abidin, S.Pd')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.teaching_journals) THEN
    INSERT INTO public.teaching_journals (id, unit_id, teacher_id, teacher_niy, teacher_name, class_id, subject_id, schedule_id, journal_date, time_slot, is_substitute, replaced_teacher_id, replaced_teacher_name, execution_status, topic, activities_methods, learning_outcome, attendance_summary, notes_obstacles, photo_urls, supervision_note, note_author) VALUES
    ('3985ac71-aaed-582f-b67a-d4d70aa4eae8', 'sd', 2, '049097021', 'Bustanul Abidin, S.Pd', '921fada1-5826-5217-b262-3ca34c923654', '59d6f6ec-f939-5a3f-aacf-c9adef174457', '189d8ce1-d80b-5fcb-ba5d-79a2c1ddfca6', '2026-12-05', '07:30 - 09:00', false, NULL, NULL, 'Terlaksana', 'Operasi Hitung Campuran Bilangan Bulat & Soal Cerita', 'Apersepsi kontekstual, diskusi kelompok 4 siswa, dan latihan 5 soal HOTS.', 'Tercapai', '{"hadir":2,"sakit":1,"izin":0,"alpa":0,"source":"manual","isAttendanceComplete":false}'::jsonb, '2 siswa masih perlu bimbingan perkalian bilangan negatif.', '[]'::jsonb, 'Rencana pembelajaran berjalan baik dan terstruktur.', NULL),
    ('3685a7b8-30d9-529a-896e-bd188223ac75', 'sd', 7, '049033108', 'Hendra Kurniawan, S.Pd.I', '921fada1-5826-5217-b262-3ca34c923654', '6158ffe0-e7a4-52c9-900c-4fc3040ee31b', '159d8828-521f-5560-a2a1-804d9a091177', '2026-12-07', '09:30 - 11:00', false, NULL, NULL, 'Terlaksana', 'Adab Menghormati Orang Tua dan Guru (QS. Luqman: 14)', 'Tadarus bersama, kisah teladan sahabat, dan refleksi sikap harian.', 'Tercapai', '{"hadir":3,"sakit":0,"izin":0,"alpa":0,"source":"manual","isAttendanceComplete":false}'::jsonb, NULL, '[]'::jsonb, NULL, NULL)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.homeroom_journals) THEN
    INSERT INTO public.homeroom_journals (id, unit_id, homeroom_teacher_id, homeroom_teacher_niy, homeroom_teacher_name, class_id, journal_date, habituation_items, additional_habituation, class_condition, attendance_summary, photo_urls, supervision_note, note_author) VALUES
    ('588cb84d-cb32-52e3-80a6-7bbb1ba6694c', 'sd', 2, '049097021', 'Bustanul Abidin, S.Pd', '921fada1-5826-5217-b262-3ca34c923654', '2026-12-07', '["Apel / Doa Pagi","Kebersihan & Kerapian Kelas","Literasi / Pembiasaan Ibadah","Pengecekan Atribut / Seragam"]'::jsonb, 'Murojaah Surah Al-Mulk ayat 1-15 bersama sebelum jam pertama.', 'Suasana kelas kondusif, piket kebersihan pagi sudah tuntas sebelum bel masuk.', '{"hadir":2,"sakit":1,"izin":0,"alpa":0,"totalActive":3,"source":"auto","isAttendanceComplete":true}'::jsonb, '[]'::jsonb, NULL, NULL)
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
