-- ==============================================================================
-- MIGRASI 022: BATASAN ADMIN UNIT & PERSETUJUAN PRESENSI MANUAL KEPALA SEKOLAH
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) & selaras praktik terbaik keamanan Postgres:
--   1. Lengkapi kolom metadata `public.attendance_approvals` & konversi kolom
--      `requested_by` / `approved_by` ke TEXT agar kompatibel lintas format ID.
--   2. Perketat RLS `public.attendance_approvals` (`TO authenticated`):
--      - Admin Unit: SELECT unit sendiri, INSERT `pending` unit sendiri,
--        DELETE `pending` unit sendiri. TIDAK ADA policy UPDATE (cegah self-approval).
--      - Kepala Sekolah: SELECT unit sendiri & UPDATE pending -> approved/rejected
--        untuk unit sendiri (anti self-approval via trigger).
--      - Superadmin: kelola & override lintas unit.
--      - Guru: hanya baca milik sendiri.
--   3. Trigger penjaga alur persetujuan manual (alasan mendesak wajib diisi,
--      anti self-approval, timestamp & role penyetuju otoritatif).
--   4. Perketat RLS `public.attendance` agar Admin Unit tidak bisa mem-bypass
--      persetujuan Kepala Sekolah dengan INSERT/UPDATE manual pegawai lain;
--      Kepala Sekolah diizinkan menulis `method = 'Manual'` untuk unitnya sendiri.
--   5. Perketat RLS & trigger `public.staff` agar Admin Unit tidak bisa menghapus
--      permanen pegawai, memindahkan unit, atau mengubah/menetapkan role struktural.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. PERBARUI SKEMA `public.attendance_approvals`
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id INTEGER NOT NULL,
  unit_id TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  requested_by_role TEXT NOT NULL DEFAULT 'Admin Unit',
  tanggal DATE NOT NULL,
  jam_masuk TIME,
  jam_pulang TIME,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  method TEXT NOT NULL DEFAULT 'Manual',
  catatan TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.attendance_approvals
  ADD COLUMN IF NOT EXISTS staff_name TEXT,
  ADD COLUMN IF NOT EXISTS staff_niy TEXT,
  ADD COLUMN IF NOT EXISTS staff_role TEXT,
  ADD COLUMN IF NOT EXISTS requested_by_name TEXT,
  ADD COLUMN IF NOT EXISTS requested_by_auth_id UUID,
  ADD COLUMN IF NOT EXISTS approved_by_name TEXT,
  ADD COLUMN IF NOT EXISTS approved_by_role TEXT,
  ADD COLUMN IF NOT EXISTS approved_by_auth_id UUID,
  ADD COLUMN IF NOT EXISTS status_kehadiran TEXT DEFAULT 'Hadir';

-- Konversi aman requested_by & approved_by ke TEXT bila sebelumnya INTEGER
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'attendance_approvals'
      AND column_name = 'requested_by'
      AND data_type IN ('integer', 'bigint', 'smallint')
  ) THEN
    ALTER TABLE public.attendance_approvals
      ALTER COLUMN requested_by TYPE TEXT USING requested_by::TEXT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'attendance_approvals'
      AND column_name = 'approved_by'
      AND data_type IN ('integer', 'bigint', 'smallint')
  ) THEN
    ALTER TABLE public.attendance_approvals
      ALTER COLUMN approved_by TYPE TEXT USING approved_by::TEXT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_attendance_approvals_unit_status_created
  ON public.attendance_approvals(unit_id, status, created_at DESC);

-- ------------------------------------------------------------------------------
-- 2. RLS & TRIGGER ALUR PERSETUJUAN `public.attendance_approvals`
-- ------------------------------------------------------------------------------
ALTER TABLE public.attendance_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.attendance_approvals FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.attendance_approvals TO authenticated;

DROP POLICY IF EXISTS "Superadmin manage all approvals" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Admin Unit manage own unit approvals" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Staff view own approvals" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Approvals select scoped" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Approvals insert admin unit or superadmin" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Approvals update kepsek or superadmin" ON public.attendance_approvals;
DROP POLICY IF EXISTS "Approvals delete pending admin unit or superadmin" ON public.attendance_approvals;

CREATE POLICY "Approvals select scoped" ON public.attendance_approvals
FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah')
    AND unit_id = public.get_current_user_unit()
  )
  OR staff_id = public.get_current_staff_id()::INTEGER
);

CREATE POLICY "Approvals insert admin unit or superadmin" ON public.attendance_approvals
FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Admin Unit'
    AND unit_id = public.get_current_user_unit()
    AND status = 'pending'
  )
);

CREATE POLICY "Approvals update kepsek or superadmin" ON public.attendance_approvals
FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
    AND status = 'pending'
  )
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
    AND status IN ('approved', 'rejected')
  )
);

CREATE POLICY "Approvals delete pending admin unit or superadmin" ON public.attendance_approvals
FOR DELETE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Admin Unit'
    AND unit_id = public.get_current_user_unit()
    AND status = 'pending'
  )
);

CREATE OR REPLACE FUNCTION public.enforce_manual_attendance_approval_workflow()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT := COALESCE(public.get_current_user_role()::text, '');
  v_unit TEXT := public.get_current_user_unit();
  v_staff_id BIGINT := public.get_current_staff_id();
BEGIN
  -- Izinkan provisioning server-side (service_role / SQL Editor)
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_role = 'Admin Unit' THEN
      IF NEW.unit_id IS DISTINCT FROM v_unit THEN
        RAISE EXCEPTION 'Operasi ditolak: Admin Unit hanya dapat mengajukan presensi manual untuk unitnya sendiri.';
      END IF;
      IF LENGTH(TRIM(COALESCE(NEW.catatan, ''))) < 5 THEN
        RAISE EXCEPTION 'Alasan kondisi mendesak wajib diisi minimal 5 karakter.';
      END IF;
      NEW.status := 'pending';
      NEW.method := 'Manual';
      NEW.requested_by_role := 'Admin Unit';
      NEW.requested_by_auth_id := (SELECT auth.uid());
      NEW.approved_by := NULL;
      NEW.approved_by_name := NULL;
      NEW.approved_by_role := NULL;
      NEW.approved_by_auth_id := NULL;
      NEW.approved_at := NULL;
      NEW.rejection_reason := NULL;
    ELSIF v_role <> 'Superadmin' THEN
      RAISE EXCEPTION 'Operasi ditolak: peran % tidak dapat membuat pengajuan presensi manual.', v_role;
    END IF;
    NEW.created_at := COALESCE(NEW.created_at, clock_timestamp());
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF v_role = 'Kepala Sekolah' THEN
      IF OLD.unit_id IS DISTINCT FROM v_unit OR NEW.unit_id IS DISTINCT FROM v_unit THEN
        RAISE EXCEPTION 'Operasi ditolak: Kepala Sekolah hanya dapat memproses pengajuan unitnya sendiri.';
      END IF;
      IF v_staff_id IS NOT NULL AND OLD.staff_id IS NOT NULL AND OLD.staff_id = v_staff_id::INTEGER THEN
        RAISE EXCEPTION 'Operasi ditolak: tidak dapat menyetujui presensi manual milik sendiri.';
      END IF;
      IF OLD.status <> 'pending' OR NEW.status NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Operasi ditolak: hanya pengajuan berstatus pending yang dapat diproses.';
      END IF;
      IF NEW.status = 'rejected' AND LENGTH(TRIM(COALESCE(NEW.rejection_reason, ''))) = 0 THEN
        RAISE EXCEPTION 'Alasan penolakan wajib diisi.';
      END IF;
      -- Kunci kolom data presensi agar tidak berubah diam-diam saat approval
      NEW.staff_id := OLD.staff_id;
      NEW.unit_id := OLD.unit_id;
      NEW.tanggal := OLD.tanggal;
      NEW.jam_masuk := OLD.jam_masuk;
      NEW.jam_pulang := OLD.jam_pulang;
      NEW.approved_by_role := 'Kepala Sekolah';
      NEW.approved_by_auth_id := (SELECT auth.uid());
      NEW.approved_at := clock_timestamp();
    ELSIF v_role = 'Superadmin' THEN
      IF NEW.status IN ('approved', 'rejected') AND OLD.status IS DISTINCT FROM NEW.status THEN
        NEW.approved_by_role := 'Superadmin';
        NEW.approved_by_auth_id := (SELECT auth.uid());
        NEW.approved_at := clock_timestamp();
      END IF;
    ELSE
      RAISE EXCEPTION 'Operasi ditolak: hanya Kepala Sekolah unit atau Superadmin yang dapat memproses persetujuan.';
    END IF;
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_manual_attendance_approval_workflow ON public.attendance_approvals;
CREATE TRIGGER trg_enforce_manual_attendance_approval_workflow
BEFORE INSERT OR UPDATE ON public.attendance_approvals
FOR EACH ROW EXECUTE FUNCTION public.enforce_manual_attendance_approval_workflow();

-- ------------------------------------------------------------------------------
-- 3. RLS `public.attendance`: CEGAH BYPASS MANUAL OLEH ADMIN UNIT & BUKA KEPSEK
-- ------------------------------------------------------------------------------
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin Unit manage own unit attendance" ON public.attendance;
DROP POLICY IF EXISTS "Presensi dibaca Superadmin, Admin Unit (unitnya), Kepala Sekolah (milik sendiri), atau Guru (milik sendiri)" ON public.attendance;
DROP POLICY IF EXISTS "Presensi ditambahkan oleh Pegawai bersangkutan atau Admin (Kepala Sekolah)" ON public.attendance;
DROP POLICY IF EXISTS "Presensi diubah oleh Superadmin atau Admin Unit" ON public.attendance;
DROP POLICY IF EXISTS "Presensi pulang diperbarui oleh Pegawai bersangkutan" ON public.attendance;
DROP POLICY IF EXISTS "Staff view own attendance" ON public.attendance;
DROP POLICY IF EXISTS "Superadmin manage all attendance" ON public.attendance;
DROP POLICY IF EXISTS "Attendance select scoped" ON public.attendance;
DROP POLICY IF EXISTS "Attendance insert scoped" ON public.attendance;
DROP POLICY IF EXISTS "Attendance update scoped" ON public.attendance;
DROP POLICY IF EXISTS "Attendance delete superadmin" ON public.attendance;

CREATE POLICY "Attendance select scoped" ON public.attendance
FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Petugas Presensi')
    AND unit_id = public.get_current_user_unit()
  )
  OR staff_id = public.get_current_staff_id()
);

CREATE POLICY "Attendance insert scoped" ON public.attendance
FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Petugas Presensi'
    AND unit_id = public.get_current_user_unit()
  )
  OR (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
    AND (method::text = 'Manual' OR staff_id = public.get_current_staff_id())
  )
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Guru')
    AND staff_id = public.get_current_staff_id()
  )
);

CREATE POLICY "Attendance update scoped" ON public.attendance
FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
    AND (method::text = 'Manual' OR staff_id = public.get_current_staff_id())
  )
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Guru', 'Petugas Presensi')
    AND staff_id = public.get_current_staff_id()
  )
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Kepala Sekolah'
    AND unit_id = public.get_current_user_unit()
    AND (method::text = 'Manual' OR staff_id = public.get_current_staff_id())
  )
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Guru', 'Petugas Presensi')
    AND staff_id = public.get_current_staff_id()
  )
);

CREATE POLICY "Attendance delete superadmin" ON public.attendance
FOR DELETE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
);

-- ------------------------------------------------------------------------------
-- 4. RLS & TRIGGER `public.staff`: ADMIN UNIT KHUSUS UNIT SENDIRI, NO HARD DELETE
-- ------------------------------------------------------------------------------
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff dikelola Superadmin & Admin Unit (sesuai unit)" ON public.staff;
DROP POLICY IF EXISTS "Staff self update profile" ON public.staff;
DROP POLICY IF EXISTS "Staff insert scoped" ON public.staff;
DROP POLICY IF EXISTS "Staff update scoped" ON public.staff;
DROP POLICY IF EXISTS "Staff delete superadmin only" ON public.staff;

CREATE POLICY "Staff insert scoped" ON public.staff
FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Admin Unit'
    AND unit_id = public.get_current_user_unit()
  )
);

CREATE POLICY "Staff update scoped" ON public.staff
FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Admin Unit'
    AND unit_id = public.get_current_user_unit()
  )
  OR id = public.get_current_staff_id()
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text = 'Admin Unit'
    AND unit_id = public.get_current_user_unit()
  )
  OR id = public.get_current_staff_id()
);

CREATE POLICY "Staff delete superadmin only" ON public.staff
FOR DELETE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
);

CREATE OR REPLACE FUNCTION public.enforce_admin_unit_staff_boundaries()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT := COALESCE(public.get_current_user_role()::text, '');
  v_unit TEXT := public.get_current_user_unit();
BEGIN
  IF (SELECT auth.uid()) IS NULL OR v_role = 'Superadmin' THEN
    RETURN NEW;
  END IF;

  IF v_role = 'Admin Unit' THEN
    IF NEW.unit_id IS DISTINCT FROM v_unit THEN
      RAISE EXCEPTION 'Operasi ditolak: Admin Unit hanya dapat mengelola pegawai unitnya sendiri.';
    END IF;
    IF (
      LOWER(COALESCE(NEW.role, '')) ~ '(superadmin|super admin|kepsek|admin unit|unit admin|administrator|^admin$|^admin\s|\sadmin$)'
      OR (
        LOWER(COALESCE(NEW.role, '')) ~ 'kepala\s+sekolah'
        AND LOWER(COALESCE(NEW.role, '')) !~ 'wakil\s+kepala'
      )
    ) THEN
      RAISE EXCEPTION 'Operasi ditolak: hanya Superadmin yang dapat menetapkan atau mengubah role struktural.';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.unit_id IS DISTINCT FROM v_unit THEN
        RAISE EXCEPTION 'Operasi ditolak: tidak dapat mengubah pegawai dari unit lain.';
      END IF;
      IF (
        LOWER(COALESCE(OLD.role, '')) ~ '(superadmin|super admin|kepsek|admin unit|unit admin|administrator|^admin$|^admin\s|\sadmin$)'
        OR (
          LOWER(COALESCE(OLD.role, '')) ~ 'kepala\s+sekolah'
          AND LOWER(COALESCE(OLD.role, '')) !~ 'wakil\s+kepala'
        )
      ) THEN
        RAISE EXCEPTION 'Operasi ditolak: akun struktural hanya dapat diubah oleh Superadmin.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_admin_unit_staff_boundaries ON public.staff;
CREATE TRIGGER trg_enforce_admin_unit_staff_boundaries
BEFORE INSERT OR UPDATE ON public.staff
FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_unit_staff_boundaries();

-- ------------------------------------------------------------------------------
-- 6. PEMISAHAN `jabatan_asli` VS `role` AKSES & SINKRONISASI LINTAS PERANGKAT
--    `public.staff` -> `public.users` + SUPABASE REALTIME
-- ------------------------------------------------------------------------------
-- Pegawai/guru yang diberi akses Admin Unit / Kepala Sekolah / Petugas Presensi
-- tetap menyimpan nama jabatan aslinya (mis. 'Operator/Pegawai', 'Guru Kelas 1')
-- pada kolom `jabatan_asli`, sedangkan kolom `role` menjadi sumber hak akses.
ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS jabatan_asli TEXT;

-- Normalisasi role staf ke enum `public.user_role` (tidak pernah menaikkan ke Superadmin).
CREATE OR REPLACE FUNCTION public.normalize_staff_access_role(p_role TEXT)
RETURNS public.user_role AS $$
DECLARE
  v_lower TEXT := REGEXP_REPLACE(LOWER(TRIM(COALESCE(p_role, ''))), '\s+', ' ', 'g');
BEGIN
  IF v_lower = '' THEN
    RETURN 'Guru'::public.user_role;
  END IF;
  -- Wakil Kepala Sekolah / Wakasek tetap pada role akses Guru.
  IF v_lower ~ '\m(wakil\s+kepala|wakasek|waka)\M' THEN
    RETURN 'Guru'::public.user_role;
  END IF;
  IF v_lower ~ '(kepala\s+sekolah|kepala_sekolah|kepalasekolah|kepsek|kepala\s+unit|kepala_unit|kepalaunit)' THEN
    RETURN 'Kepala Sekolah'::public.user_role;
  END IF;
  IF v_lower IN ('admin', 'admin unit', 'adminunit', 'admin_unit', 'unit admin', 'admin sekolah', 'admin sd', 'admin smp', 'admin sma', 'admin tk', 'administrator unit', 'staf admin', 'staff admin')
     OR v_lower ~ '(admin unit|unit admin|admin sekolah|^admin\s|\sadmin$)' THEN
    RETURN 'Admin Unit'::public.user_role;
  END IF;
  IF v_lower ~ 'petugas' THEN
    RETURN 'Petugas Presensi'::public.user_role;
  END IF;
  RETURN 'Guru'::public.user_role;
END;
$$ LANGUAGE plpgsql IMMUTABLE SET search_path = public;

-- Trigger sinkronisasi otomatis role/unit/status dari `public.staff` ke `public.users`
-- hanya saat diubah oleh Superadmin atau provisioning server (auth.uid() IS NULL).
-- Tidak pernah menurunkan akun `Superadmin` di `public.users` dan tidak pernah
-- menaikkan akun biasa menjadi `Superadmin`.
CREATE OR REPLACE FUNCTION public.sync_staff_role_to_public_users()
RETURNS TRIGGER AS $$
DECLARE
  v_actor_role TEXT := COALESCE(public.get_current_user_role()::text, '');
  v_target_role public.user_role;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND v_actor_role <> 'Superadmin' THEN
    RETURN NEW;
  END IF;

  v_target_role := public.normalize_staff_access_role(NEW.role);

  UPDATE public.users u
  SET
    role = v_target_role,
    unit_id = COALESCE(NEW.unit_id, u.unit_id),
    staff_id = COALESCE(u.staff_id, NEW.id),
    name = COALESCE(NULLIF(TRIM(NEW.name), ''), u.name),
    status = COALESCE(NEW.status, u.status),
    updated_at = now()
  WHERE (
    u.staff_id = NEW.id
    OR (COALESCE(TRIM(NEW.niy), '') <> '' AND LOWER(TRIM(COALESCE(u.niy, ''))) = LOWER(TRIM(NEW.niy)))
  )
  AND u.role::text <> 'Superadmin'
  AND (
    u.role IS DISTINCT FROM v_target_role
    OR u.unit_id IS DISTINCT FROM COALESCE(NEW.unit_id, u.unit_id)
    OR u.staff_id IS DISTINCT FROM COALESCE(u.staff_id, NEW.id)
    OR u.name IS DISTINCT FROM COALESCE(NULLIF(TRIM(NEW.name), ''), u.name)
    OR u.status IS DISTINCT FROM COALESCE(NEW.status, u.status)
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Blokir pemanggilan langsung lewat RPC oleh anon/authenticated (hanya dipanggil trigger).
REVOKE ALL ON FUNCTION public.sync_staff_role_to_public_users() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_sync_staff_role_to_public_users ON public.staff;
CREATE TRIGGER trg_sync_staff_role_to_public_users
AFTER INSERT OR UPDATE OF role, unit_id, status, name, niy ON public.staff
FOR EACH ROW EXECUTE FUNCTION public.sync_staff_role_to_public_users();

-- Backfill idempotent: simpan jabatan asli Operator/Pegawai untuk Elisa (021720004)
-- dan pastikan role aksesnya Admin Unit bila masih tertulis sebagai jabatan.
UPDATE public.staff
SET
  jabatan_asli = COALESCE(NULLIF(TRIM(jabatan_asli), ''), 'Operator/Pegawai'),
  role = 'Admin Unit'
WHERE niy = '021720004'
  AND LOWER(TRIM(COALESCE(role, ''))) = 'operator/pegawai';

-- Backfill sinkronisasi role/unit/staff_id awal dari `public.staff` -> `public.users`
-- untuk seluruh akun non-Superadmin yang terhubung melalui staff_id atau NIY.
UPDATE public.users u
SET
  role = public.normalize_staff_access_role(s.role),
  unit_id = COALESCE(s.unit_id, u.unit_id),
  staff_id = COALESCE(u.staff_id, s.id),
  status = COALESCE(s.status, u.status),
  updated_at = now()
FROM public.staff s
WHERE (
  u.staff_id = s.id
  OR (COALESCE(TRIM(s.niy), '') <> '' AND LOWER(TRIM(COALESCE(u.niy, ''))) = LOWER(TRIM(s.niy)))
)
AND u.role::text <> 'Superadmin'
AND (
  u.role IS DISTINCT FROM public.normalize_staff_access_role(s.role)
  OR u.unit_id IS DISTINCT FROM COALESCE(s.unit_id, u.unit_id)
  OR u.staff_id IS DISTINCT FROM COALESCE(u.staff_id, s.id)
  OR u.status IS DISTINCT FROM COALESCE(s.status, u.status)
);

-- Aktifkan publikasi Supabase Realtime untuk `public.staff` dan `public.users`
-- agar perubahan role oleh Superadmin langsung diterima di HP/perangkat lain.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'staff'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.staff;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'users'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
    END IF;
  END IF;
END $$;

-- ==============================================================================
-- AKHIR MIGRASI 022
-- ==============================================================================
