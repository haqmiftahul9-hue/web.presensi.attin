-- ==============================================================================
-- MIGRASI 016: SINKRONISASI UNIT & PENGATURAN GLOBAL LINTAS PERANGKAT + RLS FIX
-- ==============================================================================
-- Idempotent (Re-run Safe). Memastikan:
--   1. Trigger prevent_user_privilege_escalation mengizinkan provisioning
--      server-side (service_role / postgres dengan auth.uid() IS NULL) tanpa
--      mengurangi proteksi eskalasi hak bagi pengguna biasa.
--   2. Pengguna terautentikasi dapat membaca baris profilnya sendiri di public.users.
--   3. Policy UPDATE/INSERT pada public.units & public.global_settings memiliki
--      WITH CHECK lengkap untuk Superadmin, dan SELECT tersedia lintas perangkat
--      (termasuk layar awal & aplikasi mobile).
--   4. Pegawai terautentikasi dapat memperbarui jam pulang hariannya sendiri
--      pada tabel public.attendance (dijaga trigger enforce_server_attendance_time).
-- ==============================================================================

-- 1. Trigger proteksi eskalasi hak akun yang ramah service_role / SQL Editor
CREATE OR REPLACE FUNCTION public.prevent_user_privilege_escalation()
RETURNS TRIGGER AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND public.get_current_user_role() IS DISTINCT FROM 'Superadmin' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.unit_id IS DISTINCT FROM OLD.unit_id
       OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Operasi ditolak: hanya Superadmin yang dapat mengubah role, unit, staff_id, atau status akun.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. Policy baca profil pengguna sendiri
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users select own or admin" ON public.users;
CREATE POLICY "Users select own or admin" ON public.users
FOR SELECT TO authenticated USING (
  id = (SELECT auth.uid())
  OR public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() = 'Admin Unit' AND unit_id = public.get_current_user_unit())
);

-- 3. Policy sinkronisasi koordinat & radius unit serta pengaturan global
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.units TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.units TO authenticated;

DROP POLICY IF EXISTS "Units dapat dibaca semua pengguna" ON public.units;
CREATE POLICY "Units dapat dibaca semua pengguna"
ON public.units FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Units hanya dapat dikelola Superadmin" ON public.units;
CREATE POLICY "Units hanya dapat dikelola Superadmin"
ON public.units FOR ALL TO authenticated
USING (public.get_current_user_role() = 'Superadmin')
WITH CHECK (public.get_current_user_role() = 'Superadmin');

ALTER TABLE public.global_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.global_settings TO anon, authenticated;
GRANT INSERT, UPDATE ON public.global_settings TO authenticated;

DROP POLICY IF EXISTS "Pengaturan global dapat dibaca semua pengguna" ON public.global_settings;
CREATE POLICY "Pengaturan global dapat dibaca semua pengguna"
ON public.global_settings FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Pengaturan global hanya dapat diubah Superadmin" ON public.global_settings;
CREATE POLICY "Pengaturan global hanya dapat diubah Superadmin"
ON public.global_settings FOR ALL TO authenticated
USING (public.get_current_user_role() = 'Superadmin')
WITH CHECK (public.get_current_user_role() = 'Superadmin');

-- 4. Policy pembaruan absen pulang oleh pegawai bersangkutan
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Presensi pulang diperbarui oleh Pegawai bersangkutan" ON public.attendance;
CREATE POLICY "Presensi pulang diperbarui oleh Pegawai bersangkutan"
ON public.attendance FOR UPDATE TO authenticated
USING (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
  OR staff_id = public.get_current_staff_id()
)
WITH CHECK (
  public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
  OR staff_id = public.get_current_staff_id()
);
