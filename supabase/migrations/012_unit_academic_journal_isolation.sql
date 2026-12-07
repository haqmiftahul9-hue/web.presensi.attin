-- ==============================================================================
-- MIGRASI 012: ISOLASI MULTI-UNIT AKADEMIK, PRESENSI SISWA & INDEKS JURNAL
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) untuk memastikan data Kelas, Mapel,
-- Jadwal, Siswa, Presensi Siswa, dan Jurnal Guru konsisten di unit masing-masing
-- serta mengoptimalkan query filter per guru & periode semesteran.
-- ==============================================================================

-- 1. Indeks Komposit untuk Filter Periode (Harian, Mingguan, Bulanan, Semester) & Per Guru
CREATE INDEX IF NOT EXISTS idx_teaching_journals_unit_teacher_date
  ON public.teaching_journals(unit_id, teacher_id, journal_date DESC);

CREATE INDEX IF NOT EXISTS idx_homeroom_journals_unit_teacher_date
  ON public.homeroom_journals(unit_id, homeroom_teacher_id, journal_date DESC);

CREATE INDEX IF NOT EXISTS idx_student_att_unit_class_date
  ON public.student_attendances(unit_id, class_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_class_schedules_unit_teacher_day
  ON public.class_schedules(unit_id, teacher_id, day_of_week);

-- 2. Fungsi Trigger Penjaga Konsistensi Unit Antar Relasi Akademik & Kesiswaan
CREATE OR REPLACE FUNCTION public.enforce_academic_unit_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_class_unit VARCHAR(10);
  v_subject_unit VARCHAR(10);
BEGIN
  IF TG_TABLE_NAME = 'class_schedules' THEN
    IF NEW.class_id IS NOT NULL THEN
      SELECT unit_id INTO v_class_unit FROM public.classes WHERE id = NEW.class_id;
      IF v_class_unit IS NOT NULL AND v_class_unit <> NEW.unit_id THEN
        RAISE EXCEPTION 'Jadwal ditolak: kelas berasal dari unit %, bukan unit %.', v_class_unit, NEW.unit_id;
      END IF;
    END IF;
    IF NEW.subject_id IS NOT NULL THEN
      SELECT unit_id INTO v_subject_unit FROM public.subjects WHERE id = NEW.subject_id;
      IF v_subject_unit IS NOT NULL AND v_subject_unit <> NEW.unit_id THEN
        RAISE EXCEPTION 'Jadwal ditolak: mata pelajaran berasal dari unit %, bukan unit %.', v_subject_unit, NEW.unit_id;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME IN ('students', 'student_attendances', 'teaching_journals', 'homeroom_journals') THEN
    IF NEW.class_id IS NOT NULL THEN
      SELECT unit_id INTO v_class_unit FROM public.classes WHERE id = NEW.class_id;
      IF v_class_unit IS NOT NULL AND v_class_unit <> NEW.unit_id THEN
        RAISE EXCEPTION 'Operasi ditolak pada %: kelas milik unit %, tidak sesuai dengan unit %.', TG_TABLE_NAME, v_class_unit, NEW.unit_id;
      END IF;
    END IF;
    IF TG_TABLE_NAME = 'teaching_journals' AND NEW.subject_id IS NOT NULL THEN
      SELECT unit_id INTO v_subject_unit FROM public.subjects WHERE id = NEW.subject_id;
      IF v_subject_unit IS NOT NULL AND v_subject_unit <> NEW.unit_id THEN
        RAISE EXCEPTION 'Jurnal ditolak: mata pelajaran milik unit %, bukan unit %.', v_subject_unit, NEW.unit_id;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_unit_consistency_class_schedules ON public.class_schedules;
CREATE TRIGGER trg_unit_consistency_class_schedules
BEFORE INSERT OR UPDATE ON public.class_schedules
FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_students ON public.students;
CREATE TRIGGER trg_unit_consistency_students
BEFORE INSERT OR UPDATE ON public.students
FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_student_attendances ON public.student_attendances;
CREATE TRIGGER trg_unit_consistency_student_attendances
BEFORE INSERT OR UPDATE ON public.student_attendances
FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_teaching_journals ON public.teaching_journals;
CREATE TRIGGER trg_unit_consistency_teaching_journals
BEFORE INSERT OR UPDATE ON public.teaching_journals
FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_unit_consistency();

DROP TRIGGER IF EXISTS trg_unit_consistency_homeroom_journals ON public.homeroom_journals;
CREATE TRIGGER trg_unit_consistency_homeroom_journals
BEFORE INSERT OR UPDATE ON public.homeroom_journals
FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_unit_consistency();
