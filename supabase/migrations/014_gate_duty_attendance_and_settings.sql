-- ==============================================================================
-- MIGRASI 014: PRESENSI PIKET GERBANG WAJIB (BATAS 07:15 WIB), PENGATURAN POS
-- GERBANG & WEWENANG WAKIL KEPALA SEKOLAH
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) untuk PostgreSQL / Supabase.
-- Menambahkan:
--   1. public.gate_duty_attendances : Presensi kehadiran piket gerbang wajib
--      berbasis lokasi (geofence GPS), tanpa toleransi, batas 07:15 WIB.
--   2. public.gate_duty_settings    : Pengaturan lokasi pos gerbang & penunjukan
--      Wakil Kepala Sekolah / Koordinator Piket per unit.
--   3. Penyelarasan gate_duty_schedules (end_time default 07:15:00) &
--      gate_duty_logs (catatan kejadian bersifat opsional).
--   4. Helper & RLS ketat (TO authenticated, tanpa akses anon).
-- ==============================================================================

-- 1. Tabel Presensi Kehadiran Piket Gerbang (gate_duty_attendances)
CREATE TABLE IF NOT EXISTS public.gate_duty_attendances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id VARCHAR(10) NOT NULL,
  duty_schedule_id UUID REFERENCES public.gate_duty_schedules(id) ON DELETE SET NULL,
  duty_date DATE NOT NULL,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
  shift_name VARCHAR(50) NOT NULL DEFAULT 'Pagi',
  scheduled_start TIME NOT NULL DEFAULT '06:30:00',
  scheduled_end TIME NOT NULL DEFAULT '07:15:00',
  staff_id BIGINT NOT NULL,
  staff_niy VARCHAR(30),
  staff_name VARCHAR(200) NOT NULL,
  check_in_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  attendance_status VARCHAR(20) NOT NULL DEFAULT 'Hadir' CHECK (attendance_status IN ('Hadir')),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  distance_meters NUMERIC(8,2),
  radius_meters INTEGER,
  accuracy_meters INTEGER,
  location_name VARCHAR(200),
  notes TEXT,
  attendance_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gate_duty_att_unit_date
  ON public.gate_duty_attendances(unit_id, duty_date DESC);
CREATE INDEX IF NOT EXISTS idx_gate_duty_att_staff_date
  ON public.gate_duty_attendances(staff_id, duty_date DESC);
CREATE INDEX IF NOT EXISTS idx_gate_duty_att_schedule
  ON public.gate_duty_attendances(duty_schedule_id);

DROP TRIGGER IF EXISTS set_gate_duty_attendances_updated_at ON public.gate_duty_attendances;
CREATE TRIGGER set_gate_duty_attendances_updated_at
BEFORE UPDATE ON public.gate_duty_attendances
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 2. Tabel Pengaturan Piket Gerbang per Unit (gate_duty_settings)
CREATE TABLE IF NOT EXISTS public.gate_duty_settings (
  unit_id VARCHAR(10) PRIMARY KEY,
  gate_cutoff_time TIME NOT NULL DEFAULT '07:15:00',
  default_start_time TIME NOT NULL DEFAULT '06:30:00',
  use_custom_location BOOLEAN NOT NULL DEFAULT false,
  gate_location_name VARCHAR(150) NOT NULL DEFAULT 'Pos Gerbang Sekolah',
  custom_latitude DOUBLE PRECISION,
  custom_longitude DOUBLE PRECISION,
  custom_radius_meters INTEGER NOT NULL DEFAULT 75 CHECK (custom_radius_meters >= 10 AND custom_radius_meters <= 1000),
  vice_principal_staff_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  vice_principal_name VARCHAR(200),
  vice_principal_title VARCHAR(150) NOT NULL DEFAULT 'Wakil Kepala Sekolah',
  updated_by_name VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_gate_duty_settings_updated_at ON public.gate_duty_settings;
CREATE TRIGGER set_gate_duty_settings_updated_at
BEFORE UPDATE ON public.gate_duty_settings
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 3. Penyelarasan default waktu akhir piket & fleksibilitas log kejadian opsional
ALTER TABLE public.gate_duty_schedules
  ALTER COLUMN end_time SET DEFAULT '07:15:00';

ALTER TABLE public.gate_duty_logs
  ALTER COLUMN reason SET DEFAULT '';

-- 4. Helper otorisasi Pengelola Piket Gerbang (Superadmin, Kepala Sekolah, Admin Unit, atau Wakil Kepala Sekolah unit)
CREATE OR REPLACE FUNCTION public.can_manage_unit_gate_duty(p_unit_id TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_role TEXT := COALESCE(public.get_current_user_role()::text, '');
  v_user_unit TEXT := COALESCE(public.get_current_user_unit(), '');
  v_staff_id BIGINT := public.get_current_staff_id();
  v_staff_role TEXT := '';
  v_is_appointed_vp BOOLEAN := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF v_role = 'Superadmin' THEN
    RETURN true;
  END IF;

  IF p_unit_id IS NOT NULL AND v_user_unit <> p_unit_id THEN
    RETURN false;
  END IF;

  IF v_role IN ('Kepala Sekolah', 'Admin Unit') THEN
    RETURN true;
  END IF;

  IF v_staff_id IS NOT NULL THEN
    SELECT COALESCE(s.role, '') INTO v_staff_role
    FROM public.staff s
    WHERE s.id = v_staff_id
    LIMIT 1;

    IF v_staff_role ~* '(wakil\s+kepala|wakasek|\bwaka\b)' THEN
      RETURN true;
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.gate_duty_settings gds
      WHERE (p_unit_id IS NULL OR gds.unit_id = p_unit_id)
        AND gds.vice_principal_staff_ids @> to_jsonb(v_staff_id)
    ) INTO v_is_appointed_vp;

    IF COALESCE(v_is_appointed_vp, false) THEN
      RETURN true;
    END IF;
  END IF;

  RETURN false;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.can_manage_unit_gate_duty(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_unit_gate_duty(TEXT) TO authenticated;

-- 5. RLS & Hak Akses Ketat (Tanpa akses anon)
ALTER TABLE public.gate_duty_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_duty_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.gate_duty_attendances, public.gate_duty_settings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gate_duty_attendances, public.gate_duty_settings TO authenticated;

-- 5.1 Policies gate_duty_attendances
DROP POLICY IF EXISTS "Gate duty attendances select scoped" ON public.gate_duty_attendances;
DROP POLICY IF EXISTS "Gate duty attendances insert scheduled staff" ON public.gate_duty_attendances;
DROP POLICY IF EXISTS "Gate duty attendances manage leaders" ON public.gate_duty_attendances;

CREATE POLICY "Gate duty attendances select scoped" ON public.gate_duty_attendances
FOR SELECT TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
  OR (
    public.get_current_user_role()::text IN ('Petugas Presensi')
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
);

CREATE POLICY "Gate duty attendances insert scheduled staff" ON public.gate_duty_attendances
FOR INSERT TO authenticated WITH CHECK (
  public.can_manage_unit_gate_duty(unit_id)
  OR (
    staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
    AND EXISTS (
      SELECT 1 FROM public.gate_duty_schedules gds
      WHERE gds.staff_id = public.get_current_staff_id()
        AND gds.unit_id = gate_duty_attendances.unit_id
        AND gds.day_of_week = gate_duty_attendances.day_of_week
        AND gds.is_active = true
    )
  )
);

CREATE POLICY "Gate duty attendances manage leaders" ON public.gate_duty_attendances
FOR UPDATE TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
) WITH CHECK (
  public.can_manage_unit_gate_duty(unit_id)
);

DROP POLICY IF EXISTS "Gate duty attendances delete leaders" ON public.gate_duty_attendances;
CREATE POLICY "Gate duty attendances delete leaders" ON public.gate_duty_attendances
FOR DELETE TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
);

-- 5.2 Policies gate_duty_settings
DROP POLICY IF EXISTS "Gate duty settings select scoped" ON public.gate_duty_settings;
DROP POLICY IF EXISTS "Gate duty settings manage leaders" ON public.gate_duty_settings;

CREATE POLICY "Gate duty settings select scoped" ON public.gate_duty_settings
FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR unit_id = public.get_current_user_unit()
);

CREATE POLICY "Gate duty settings manage leaders" ON public.gate_duty_settings
FOR ALL TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
) WITH CHECK (
  public.can_manage_unit_gate_duty(unit_id)
);

-- 5.3 Perbarui policy gate_duty_schedules & gate_duty_logs agar Wakil Kepala Sekolah ikut berwenang mengelola
DROP POLICY IF EXISTS "Gate duty schedules manage admin kepsek" ON public.gate_duty_schedules;
CREATE POLICY "Gate duty schedules manage admin kepsek" ON public.gate_duty_schedules
FOR ALL TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
) WITH CHECK (
  public.can_manage_unit_gate_duty(unit_id)
);

DROP POLICY IF EXISTS "Gate duty logs select scoped" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs update admin" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs delete admin" ON public.gate_duty_logs;

CREATE POLICY "Gate duty logs select scoped" ON public.gate_duty_logs
FOR SELECT TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
  OR (public.get_current_user_role()::text = 'Petugas Presensi' AND unit_id = public.get_current_user_unit())
  OR (recorded_by_staff_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);

CREATE POLICY "Gate duty logs update admin" ON public.gate_duty_logs
FOR UPDATE TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
) WITH CHECK (
  public.can_manage_unit_gate_duty(unit_id)
);

CREATE POLICY "Gate duty logs delete admin" ON public.gate_duty_logs
FOR DELETE TO authenticated USING (
  public.can_manage_unit_gate_duty(unit_id)
);
