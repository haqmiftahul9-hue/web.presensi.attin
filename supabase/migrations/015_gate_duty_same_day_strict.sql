-- ==============================================================================
-- MIGRASI 015: KEHADIRAN PIKET GERBANG HANYA UNTUK HARI INI (ANTI-KECURANGAN)
-- ==============================================================================
-- Idempotent. Guru/Pegawai hanya dapat mengisi kehadiran piket pada tanggal hari
-- berjalan menurut waktu server (Asia/Jakarta): tidak bisa mundur maupun maju.
-- Pengelola (Kepsek/Admin/Wakasek) hanya boleh mengoreksi data milik PEGAWAI LAIN.
-- Operasi tanpa sesi pengguna (service role/migrasi) tidak dibatasi.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.enforce_gate_duty_same_day()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_today DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_is_manager_for_others BOOLEAN;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;

  v_is_manager_for_others :=
    public.can_manage_unit_gate_duty(NEW.unit_id)
    AND NEW.staff_id IS DISTINCT FROM public.get_current_staff_id();

  IF TG_OP = 'INSERT' THEN
    IF NEW.duty_date <> v_today AND NOT v_is_manager_for_others THEN
      RAISE EXCEPTION 'Kehadiran piket hanya dapat diisi untuk hari ini (%).', v_today
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.duty_date = v_today THEN
      NEW.check_in_time := now();
    END IF;
  ELSE
    IF (NEW.duty_date IS DISTINCT FROM OLD.duty_date
        OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
        OR NEW.check_in_time IS DISTINCT FROM OLD.check_in_time)
       AND NOT v_is_manager_for_others THEN
      RAISE EXCEPTION 'Tanggal, petugas, dan jam presensi piket tidak dapat diubah.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gate_duty_same_day ON public.gate_duty_attendances;
CREATE TRIGGER trg_gate_duty_same_day
BEFORE INSERT OR UPDATE ON public.gate_duty_attendances
FOR EACH ROW EXECUTE FUNCTION public.enforce_gate_duty_same_day();

-- RLS insert: petugas terjadwal -> hanya hari ini; pengelola -> hanya untuk pegawai lain.
DROP POLICY IF EXISTS "Gate duty attendances insert scheduled staff" ON public.gate_duty_attendances;
CREATE POLICY "Gate duty attendances insert scheduled staff" ON public.gate_duty_attendances
FOR INSERT TO authenticated WITH CHECK (
  (
    public.can_manage_unit_gate_duty(unit_id)
    AND staff_id IS DISTINCT FROM (SELECT public.get_current_staff_id())
  )
  OR (
    staff_id = (SELECT public.get_current_staff_id())
    AND unit_id = (SELECT public.get_current_user_unit())
    AND duty_date = (now() AT TIME ZONE 'Asia/Jakarta')::date
    AND day_of_week = EXTRACT(ISODOW FROM (now() AT TIME ZONE 'Asia/Jakarta'))::smallint
    AND EXISTS (
      SELECT 1 FROM public.gate_duty_schedules gds
      WHERE gds.staff_id = (SELECT public.get_current_staff_id())
        AND gds.unit_id = gate_duty_attendances.unit_id
        AND gds.day_of_week = gate_duty_attendances.day_of_week
        AND gds.is_active = true
    )
  )
);

-- Catatan kejadian gerbang oleh non-pengelola: wajib tanggal hari ini.
CREATE OR REPLACE FUNCTION public.enforce_gate_log_same_day()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR public.can_manage_unit_gate_duty(NEW.unit_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.log_date <> (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Catatan kejadian gerbang hanya dapat dibuat untuk hari ini.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gate_log_same_day ON public.gate_duty_logs;
CREATE TRIGGER trg_gate_log_same_day
BEFORE INSERT ON public.gate_duty_logs
FOR EACH ROW EXECUTE FUNCTION public.enforce_gate_log_same_day();
