-- ==============================================================================
-- MIGRASI 013: SECURITY HARDENING BATCH B (OWASP TOP 10)
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) untuk menambal celah A01/A02/A04/A07/A09:
--   1. Memperbaiki helper auth context (`get_current_user_context`) & menambah
--      `SET search_path = public` pada seluruh fungsi `SECURITY DEFINER`.
--   2. Menambahkan tabel lockout percobaan login server-side + RPC:
--      `check_login_lockout`, `record_login_attempt`, `lookup_login_email`.
--   3. Mencabut akses `anon` (`REVOKE ALL`) serta menghapus seluruh policy
--      `USING (true)` / `OR auth.uid() IS NULL` / `auth.role() = 'anon'` pada
--      data pegawai, biometrik wajah, pengajuan cuti, presensi, pengumuman, dan
--      10 tabel akademik/siswa.
--   4. Menambahkan trigger penjaga persetujuan ganda pada `public.leaves`:
--      - Mencegah self-approval.
--      - Kepala Sekolah tidak dapat mengubah blok `approval_superadmin` atau
--        meloloskan status final `Disetujui` tanpa persetujuan Superadmin.
--      - Superadmin tidak dapat mem-bypass `approval_kepsek` pada pengajuan
--        non-Kepala Sekolah.
--   5. Menjadikan `public.activity_logs` append-only dengan pencatatan server.
--   6. Mengetatkan bucket Supabase Storage sensitif menjadi privat (`public = false`)
--      dengan policy baca/unggah hanya bagi sesi `authenticated`.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. FUNGSI KONTEKS PENGGUNA TERAUTENTIKASI (PERBAIKAN & SEARCH_PATH HARDENING)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS public.user_role AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_current_user_unit()
RETURNS VARCHAR(10) AS $$
  SELECT unit_id FROM public.users WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_current_staff_id()
RETURNS BIGINT AS $$
  SELECT staff_id FROM public.users WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Perbaikan bug dari schema.sql bagian 18 (sebelumnya cast auth.uid()::INTEGER)
CREATE OR REPLACE FUNCTION public.get_current_user_context()
RETURNS TABLE (
  id INTEGER,
  role TEXT,
  unit_id TEXT,
  current_unit_id TEXT
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    u.staff_id::INTEGER,
    u.role::TEXT,
    u.unit_id::TEXT,
    u.unit_id::TEXT
  FROM public.users u
  WHERE u.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  v_meta JSONB;
  v_app_meta JSONB;
BEGIN
  v_meta := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_app_meta := COALESCE(NEW.raw_app_meta_data, '{}'::jsonb);
  INSERT INTO public.users (
    id, email, name, username, niy, role, unit_id, staff_id, status
  ) VALUES (
    NEW.id,
    NEW.email,
    COALESCE(v_meta->>'name', split_part(NEW.email, '@', 1)),
    COALESCE(v_app_meta->>'username', v_meta->>'username', split_part(NEW.email, '@', 1)),
    COALESCE(v_app_meta->>'niy', v_meta->>'niy'),
    COALESCE((v_app_meta->>'role')::public.user_role, (v_meta->>'role')::public.user_role, 'Guru'::public.user_role),
    COALESCE(v_app_meta->>'unit_id', v_meta->>'unit_id'),
    COALESCE((v_app_meta->>'staff_id')::BIGINT, (v_meta->>'staff_id')::BIGINT),
    'Aktif'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = COALESCE(EXCLUDED.name, public.users.name),
    updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_server_time(p_zona_waktu TEXT DEFAULT 'WIB')
RETURNS TABLE (
  epoch_ms BIGINT,
  server_iso TEXT,
  tanggal DATE,
  jam_detik TEXT,
  iana_timezone TEXT
) AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_tz TEXT;
  v_local TIMESTAMP;
BEGIN
  v_tz := CASE UPPER(COALESCE(p_zona_waktu, 'WIB'))
    WHEN 'WITA' THEN 'Asia/Makassar'
    WHEN 'WIT' THEN 'Asia/Jayapura'
    ELSE 'Asia/Jakarta'
  END;
  v_local := v_now AT TIME ZONE v_tz;

  RETURN QUERY SELECT
    (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT,
    TO_CHAR(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    v_local::DATE,
    TO_CHAR(v_local, 'HH24:MI:SS'),
    v_tz;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 2. LOCKOUT LOGIN SERVER-SIDE & RESOLUSI IDENTITAS AMAN (OWASP A07)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auth_login_attempts (
  identifier TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.auth_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_login_attempts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_login_lockout(p_identifier TEXT)
RETURNS TABLE (
  is_locked BOOLEAN,
  remaining_seconds INTEGER,
  failed_count INTEGER
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_key TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
  v_rec public.auth_login_attempts%ROWTYPE;
BEGIN
  IF v_key = '' THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  SELECT * INTO v_rec FROM public.auth_login_attempts WHERE identifier = v_key;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  IF v_rec.locked_until IS NOT NULL AND v_rec.locked_until > clock_timestamp() THEN
    RETURN QUERY SELECT
      true,
      CEIL(EXTRACT(EPOCH FROM (v_rec.locked_until - clock_timestamp())))::INTEGER,
      v_rec.failed_count;
    RETURN;
  END IF;

  RETURN QUERY SELECT false, 0, COALESCE(v_rec.failed_count, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_login_attempt(p_identifier TEXT, p_success BOOLEAN)
RETURNS TABLE (
  is_locked BOOLEAN,
  remaining_seconds INTEGER,
  failed_count INTEGER
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_key TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
  v_count INTEGER := 0;
  v_locked TIMESTAMPTZ := NULL;
BEGIN
  IF v_key = '' THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  IF p_success THEN
    DELETE FROM public.auth_login_attempts WHERE identifier = v_key;
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  INSERT INTO public.auth_login_attempts (identifier, failed_count, last_attempt_at)
  VALUES (v_key, 1, clock_timestamp())
  ON CONFLICT (identifier) DO UPDATE SET
    failed_count = CASE
      WHEN public.auth_login_attempts.locked_until IS NOT NULL AND public.auth_login_attempts.locked_until <= clock_timestamp()
      THEN 1
      ELSE public.auth_login_attempts.failed_count + 1
    END,
    locked_until = CASE
      WHEN (
        CASE
          WHEN public.auth_login_attempts.locked_until IS NOT NULL AND public.auth_login_attempts.locked_until <= clock_timestamp()
          THEN 1
          ELSE public.auth_login_attempts.failed_count + 1
        END
      ) >= 5 THEN clock_timestamp() + INTERVAL '5 minutes'
      ELSE public.auth_login_attempts.locked_until
    END,
    last_attempt_at = clock_timestamp()
  RETURNING public.auth_login_attempts.failed_count, public.auth_login_attempts.locked_until
  INTO v_count, v_locked;

  IF v_locked IS NOT NULL AND v_locked > clock_timestamp() THEN
    INSERT INTO public.activity_logs (actor, role, action, target, desc_text)
    VALUES ('Keamanan Auth', 'Sistem', 'Lockout', v_key, 'Akun terkunci sementara setelah 5 percobaan login gagal');

    RETURN QUERY SELECT
      true,
      CEIL(EXTRACT(EPOCH FROM (v_locked - clock_timestamp())))::INTEGER,
      v_count;
    RETURN;
  END IF;

  RETURN QUERY SELECT false, 0, v_count;
END;
$$;

-- Hanya mengembalikan email auth + status (tidak pernah mengembalikan role, password, atau PII lain)
CREATE OR REPLACE FUNCTION public.lookup_login_email(p_identifier TEXT)
RETURNS TABLE (
  auth_email TEXT,
  account_status TEXT
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_key TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
  v_locked BOOLEAN := false;
BEGIN
  IF v_key = '' THEN
    RETURN;
  END IF;

  SELECT l.is_locked INTO v_locked FROM public.check_login_lockout(v_key) l;
  IF COALESCE(v_locked, false) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT u.email::TEXT, u.status::TEXT
  FROM public.users u
  WHERE LOWER(COALESCE(u.niy, '')) = v_key
     OR LOWER(COALESCE(u.username, '')) = v_key
     OR LOWER(COALESCE(u.email, '')) = v_key
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.check_login_lockout(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_login_attempt(TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lookup_login_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_login_lockout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_login_attempt(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_login_email(TEXT) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. PENCABUTAN HAK ANON & PENGETATAN RLS DATA INTI (F-03, OWASP A01)
-- ------------------------------------------------------------------------------
REVOKE ALL ON
  public.staff,
  public.staff_faces,
  public.users,
  public.attendance,
  public.leaves,
  public.activity_logs,
  public.announcements,
  public.two_factor_secrets,
  public.attendance_approvals,
  public.classes,
  public.subjects,
  public.class_schedules,
  public.students,
  public.student_attendances,
  public.gate_duty_schedules,
  public.gate_duty_logs,
  public.teaching_journals,
  public.homeroom_journals,
  public.homeroom_journal_student_notes
FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.staff,
  public.staff_faces,
  public.users,
  public.attendance,
  public.leaves,
  public.activity_logs,
  public.announcements,
  public.two_factor_secrets,
  public.attendance_approvals,
  public.classes,
  public.subjects,
  public.class_schedules,
  public.students,
  public.student_attendances,
  public.gate_duty_schedules,
  public.gate_duty_logs,
  public.teaching_journals,
  public.homeroom_journals,
  public.homeroom_journal_student_notes
TO authenticated;

-- 3.1 announcements
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon read announcements" ON public.announcements;
DROP POLICY IF EXISTS "anon insert announcements" ON public.announcements;
DROP POLICY IF EXISTS "anon delete announcements" ON public.announcements;
DROP POLICY IF EXISTS "Auth read scoped announcements" ON public.announcements;
DROP POLICY IF EXISTS "Admin manage announcements" ON public.announcements;

CREATE POLICY "Auth read scoped announcements" ON public.announcements
FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    (target = 'all' OR target = (SELECT u.niy FROM public.users u WHERE u.id = auth.uid()))
    AND (target_unit IS NULL OR target_unit = public.get_current_user_unit())
  )
);

CREATE POLICY "Admin manage announcements" ON public.announcements
FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah')
    AND (target_unit IS NULL OR target_unit = public.get_current_user_unit())
  )
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah')
    AND target_unit = public.get_current_user_unit()
  )
);

-- 3.2 staff (hapus OR auth.uid() IS NULL)
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff dibaca oleh Superadmin, Admin Unit (sesuai unit), Kepala Sekolah (sesuai unit), atau Guru (diri sendiri)" ON public.staff;
CREATE POLICY "Staff dibaca oleh Superadmin, Admin Unit (sesuai unit), Kepala Sekolah (sesuai unit), atau Guru (diri sendiri)"
ON public.staff FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Petugas Presensi', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (id = public.get_current_staff_id())
);

-- 3.3 staff_faces (biometrik wajib terautentikasi, hapus semua policy anon)
ALTER TABLE public.staff_faces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Wajah biometrik dapat dibaca Superadmin, Admin Unit, atau diri sendiri" ON public.staff_faces;
DROP POLICY IF EXISTS "Admin dapat mengelola wajah biometrik" ON public.staff_faces;
DROP POLICY IF EXISTS "Anon dapat mendaftar & membaca wajah sendiri (mobile)" ON public.staff_faces;
DROP POLICY IF EXISTS "Anon dapat menyimpan pendaftaran wajah (mobile)" ON public.staff_faces;
DROP POLICY IF EXISTS "Anon dapat memperbarui wajah sendiri (mobile)" ON public.staff_faces;
DROP POLICY IF EXISTS "Self manage own face biometric" ON public.staff_faces;

CREATE POLICY "Wajah biometrik dapat dibaca Superadmin, Admin Unit, atau diri sendiri"
ON public.staff_faces FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Petugas Presensi', 'Kepala Sekolah')
    AND EXISTS (
      SELECT 1 FROM public.staff s WHERE s.id = staff_faces.staff_id AND s.unit_id = public.get_current_user_unit()
    )
  )
  OR staff_id = public.get_current_staff_id()
);

CREATE POLICY "Admin dapat mengelola wajah biometrik"
ON public.staff_faces FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (
    public.get_current_user_role()::text IN ('Admin Unit', 'Petugas Presensi')
    AND EXISTS (
      SELECT 1 FROM public.staff s WHERE s.id = staff_faces.staff_id AND s.unit_id = public.get_current_user_unit()
    )
  )
);

CREATE POLICY "Self manage own face biometric"
ON public.staff_faces FOR ALL TO authenticated USING (
  staff_id = public.get_current_staff_id()
) WITH CHECK (
  staff_id = public.get_current_staff_id()
);

-- 3.4 public.users (cegah mutasi kolom role/unit/staff_id oleh non-Superadmin)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Pengguna hanya dapat dimutasi oleh Superadmin" ON public.users;
DROP POLICY IF EXISTS "Users select own or admin" ON public.users;
DROP POLICY IF EXISTS "Users superadmin manage" ON public.users;

CREATE POLICY "Users superadmin manage" ON public.users
FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
);

CREATE OR REPLACE FUNCTION public.prevent_user_privilege_escalation()
RETURNS TRIGGER AS $$
BEGIN
  IF public.get_current_user_role() IS DISTINCT FROM 'Superadmin' THEN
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

DROP TRIGGER IF EXISTS trg_prevent_user_privilege_escalation ON public.users;
CREATE TRIGGER trg_prevent_user_privilege_escalation
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.prevent_user_privilege_escalation();

-- ------------------------------------------------------------------------------
-- 4. PUBLIC.LEAVES: HAPUS POLICY PERMISIF & PASANG GUARD APPROVAL GANDA (F-13)
-- ------------------------------------------------------------------------------
ALTER TABLE public.leaves ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cuti dibaca aplikasi (portal & mobile)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti ditambah aplikasi (portal & mobile)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti diubah aplikasi (portal & mobile)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti dihapus aplikasi (Superadmin & Admin Unit)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti dibaca Superadmin, Admin Unit (unitnya), Kepala Sekolah (unitnya), atau Guru (milik sendiri)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti diajukan oleh Guru/Kepala Sekolah (diri sendiri) atau Admin" ON public.leaves;
DROP POLICY IF EXISTS "Cuti disetujui/ditolak oleh Superadmin, Admin Unit, atau Kepala Sekolah (unitnya)" ON public.leaves;
DROP POLICY IF EXISTS "Cuti dihapus oleh Superadmin" ON public.leaves;

CREATE POLICY "Cuti dibaca Superadmin, Admin Unit (unitnya), Kepala Sekolah (unitnya), atau Guru (milik sendiri)"
ON public.leaves FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Petugas Presensi', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR staff_id = public.get_current_staff_id()
);

CREATE POLICY "Cuti diajukan oleh Guru/Kepala Sekolah (diri sendiri) atau Admin"
ON public.leaves FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Admin Unit' AND unit_id = public.get_current_user_unit())
  OR (
    public.get_current_user_role()::text IN ('Guru', 'Kepala Sekolah')
    AND staff_id = public.get_current_staff_id()
    AND unit_id = public.get_current_user_unit()
  )
);

CREATE POLICY "Cuti disetujui/ditolak oleh Superadmin, Admin Unit, atau Kepala Sekolah (unitnya)"
ON public.leaves FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

CREATE POLICY "Cuti dihapus oleh Superadmin"
ON public.leaves FOR DELETE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
);

-- Trigger penjaga aturan bisnis approval dua pihak (Kepala Sekolah + Superadmin)
CREATE OR REPLACE FUNCTION public.enforce_leave_dual_approval()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT := COALESCE(public.get_current_user_role()::text, '');
  v_actor_staff BIGINT := public.get_current_staff_id();
  v_kepsek_status TEXT := COALESCE(NEW.approval_kepsek->>'status', 'Menunggu');
  v_superadmin_status TEXT := COALESCE(NEW.approval_superadmin->>'status', 'Menunggu');
  v_old_kepsek_status TEXT := COALESCE(OLD.approval_kepsek->>'status', 'Menunggu');
  v_old_superadmin_status TEXT := COALESCE(OLD.approval_superadmin->>'status', 'Menunggu');
BEGIN
  -- 1. Cegah penyetujuan pengajuan milik diri sendiri
  IF v_actor_staff IS NOT NULL AND OLD.staff_id IS NOT NULL AND v_actor_staff = OLD.staff_id THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR v_kepsek_status IS DISTINCT FROM v_old_kepsek_status
       OR v_superadmin_status IS DISTINCT FROM v_old_superadmin_status THEN
      RAISE EXCEPTION 'Operasi ditolak: pemohon tidak dapat menyetujui atau menolak pengajuannya sendiri.';
    END IF;
  END IF;

  -- 2. Batasi perubahan blok approval sesuai peran
  IF v_role = 'Kepala Sekolah' THEN
    IF NEW.approval_superadmin IS DISTINCT FROM OLD.approval_superadmin THEN
      RAISE EXCEPTION 'Operasi ditolak: Kepala Sekolah tidak berwenang mengubah keputusan Superadmin.';
    END IF;
    IF NEW.status::text = 'Disetujui' AND v_superadmin_status <> 'Disetujui' THEN
      RAISE EXCEPTION 'Operasi ditolak: status Disetujui hanya sah setelah Superadmin juga menyetujui.';
    END IF;
  ELSIF v_role = 'Superadmin' THEN
    -- Superadmin tidak boleh langsung menandai Disetujui apabila approval_kepsek belum Disetujui
    IF NEW.status::text = 'Disetujui' AND v_kepsek_status <> 'Disetujui' THEN
      RAISE EXCEPTION 'Operasi ditolak: persetujuan Kepala Sekolah wajib terpenuhi sebelum status final Disetujui.';
    END IF;
  ELSIF v_role = 'Admin Unit' THEN
    IF (NEW.approval_kepsek IS DISTINCT FROM OLD.approval_kepsek)
       OR (NEW.approval_superadmin IS DISTINCT FROM OLD.approval_superadmin) THEN
      RAISE EXCEPTION 'Operasi ditolak: Admin Unit tidak dapat memalsukan tanda tangan approval Kepala Sekolah/Superadmin.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Operasi ditolak: peran % tidak memiliki otoritas mengubah keputusan cuti.', v_role;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_leave_dual_approval ON public.leaves;
CREATE TRIGGER trg_enforce_leave_dual_approval
BEFORE UPDATE ON public.leaves
FOR EACH ROW EXECUTE FUNCTION public.enforce_leave_dual_approval();

-- ------------------------------------------------------------------------------
-- 5. LOG AKTIVITAS: APPEND-ONLY & TERAUTENTIKASI (F-12, OWASP A09)
-- ------------------------------------------------------------------------------
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Log aktivitas dibuat oleh semua sesi terautentikasi" ON public.activity_logs;
DROP POLICY IF EXISTS "Log aktivitas dibaca Superadmin dan Admin Unit" ON public.activity_logs;

CREATE POLICY "Log aktivitas dibaca Superadmin dan Admin Unit"
ON public.activity_logs FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND (unit_id = public.get_current_user_unit() OR unit_id IS NULL))
  OR user_id = auth.uid()
);

CREATE POLICY "Log aktivitas dibuat oleh semua sesi terautentikasi"
ON public.activity_logs FOR INSERT TO authenticated WITH CHECK (
  auth.uid() IS NOT NULL
);

CREATE OR REPLACE FUNCTION public.enforce_activity_log_integrity()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    RAISE EXCEPTION 'Log audit bersifat append-only dan tidak dapat diubah atau dihapus.';
  END IF;
  IF auth.uid() IS NOT NULL THEN
    NEW.user_id := auth.uid();
  END IF;
  NEW.created_at := clock_timestamp();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_activity_log_integrity ON public.activity_logs;
CREATE TRIGGER trg_enforce_activity_log_integrity
BEFORE INSERT OR UPDATE OR DELETE ON public.activity_logs
FOR EACH ROW EXECUTE FUNCTION public.enforce_activity_log_integrity();

-- ------------------------------------------------------------------------------
-- 6. 10 TABEL AKADEMIK, SISWA, PIKET & JURNAL: KEMBALIKAN RLS KETAT (F-03)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'classes', 'subjects', 'class_schedules', 'students', 'student_attendances',
    'gate_duty_schedules', 'gate_duty_logs', 'teaching_journals', 'homeroom_journals',
    'homeroom_journal_student_notes'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_table || ' dibaca aplikasi', v_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_table || ' ditulis aplikasi', v_table);
  END LOOP;
END $$;

-- 6.1 classes
DROP POLICY IF EXISTS "Classes select scoped" ON public.classes;
DROP POLICY IF EXISTS "Classes manage admin kepsek" ON public.classes;
CREATE POLICY "Classes select scoped" ON public.classes FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR unit_id = public.get_current_user_unit()
);
CREATE POLICY "Classes manage admin kepsek" ON public.classes FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

-- 6.2 subjects
DROP POLICY IF EXISTS "Subjects select scoped" ON public.subjects;
DROP POLICY IF EXISTS "Subjects manage admin kepsek" ON public.subjects;
CREATE POLICY "Subjects select scoped" ON public.subjects FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR unit_id = public.get_current_user_unit()
);
CREATE POLICY "Subjects manage admin kepsek" ON public.subjects FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

-- 6.3 class_schedules
DROP POLICY IF EXISTS "Schedules select scoped" ON public.class_schedules;
DROP POLICY IF EXISTS "Schedules manage admin kepsek" ON public.class_schedules;
CREATE POLICY "Schedules select scoped" ON public.class_schedules FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
  OR (teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);
CREATE POLICY "Schedules manage admin kepsek" ON public.class_schedules FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

-- 6.4 students (data siswa dilindungi ketat per unit & pengampu kelas)
DROP POLICY IF EXISTS "Students select scoped" ON public.students;
DROP POLICY IF EXISTS "Students manage admin superadmin" ON public.students;
CREATE POLICY "Students select scoped" ON public.students FOR SELECT TO authenticated USING (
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
CREATE POLICY "Students manage admin superadmin" ON public.students FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
) WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

-- 6.5 student_attendances
DROP POLICY IF EXISTS "Student attendances select scoped" ON public.student_attendances;
DROP POLICY IF EXISTS "Student attendances write guru admin" ON public.student_attendances;
CREATE POLICY "Student attendances select scoped" ON public.student_attendances FOR SELECT TO authenticated USING (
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
CREATE POLICY "Student attendances write guru admin" ON public.student_attendances FOR ALL TO authenticated USING (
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

-- 6.6 gate_duty_schedules & gate_duty_logs
DROP POLICY IF EXISTS "Gate duty schedules select scoped" ON public.gate_duty_schedules;
DROP POLICY IF EXISTS "Gate duty schedules manage admin kepsek" ON public.gate_duty_schedules;
CREATE POLICY "Gate duty schedules select scoped" ON public.gate_duty_schedules FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR unit_id = public.get_current_user_unit()
);
CREATE POLICY "Gate duty schedules manage admin kepsek" ON public.gate_duty_schedules FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

DROP POLICY IF EXISTS "Gate duty logs select scoped" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs insert duty staff" ON public.gate_duty_logs;
DROP POLICY IF EXISTS "Gate duty logs update admin" ON public.gate_duty_logs;
CREATE POLICY "Gate duty logs select scoped" ON public.gate_duty_logs FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah', 'Petugas Presensi') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND recorded_by_staff_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);
CREATE POLICY "Gate duty logs insert duty staff" ON public.gate_duty_logs FOR INSERT TO authenticated WITH CHECK (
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
CREATE POLICY "Gate duty logs update admin" ON public.gate_duty_logs FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
);

-- 6.7 teaching_journals, homeroom_journals & student notes
DROP POLICY IF EXISTS "Teaching journals select scoped" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals insert teacher kepsek" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals update scoped" ON public.teaching_journals;
DROP POLICY IF EXISTS "Teaching journals delete scoped" ON public.teaching_journals;
CREATE POLICY "Teaching journals select scoped" ON public.teaching_journals FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id())
);
CREATE POLICY "Teaching journals insert teacher kepsek" ON public.teaching_journals FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);
CREATE POLICY "Teaching journals update scoped" ON public.teaching_journals FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id())
);
CREATE POLICY "Teaching journals delete scoped" ON public.teaching_journals FOR DELETE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() = 'Guru' AND teacher_id = public.get_current_staff_id())
);

DROP POLICY IF EXISTS "Homeroom journals select scoped" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals insert teacher kepsek" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals update scoped" ON public.homeroom_journals;
DROP POLICY IF EXISTS "Homeroom journals delete scoped" ON public.homeroom_journals;
CREATE POLICY "Homeroom journals select scoped" ON public.homeroom_journals FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND homeroom_teacher_id = public.get_current_staff_id())
);
CREATE POLICY "Homeroom journals insert teacher kepsek" ON public.homeroom_journals FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text IN ('Admin Unit', 'Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND homeroom_teacher_id = public.get_current_staff_id() AND unit_id = public.get_current_user_unit())
);
CREATE POLICY "Homeroom journals update scoped" ON public.homeroom_journals FOR UPDATE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND unit_id = public.get_current_user_unit())
  OR (public.get_current_user_role() = 'Guru' AND homeroom_teacher_id = public.get_current_staff_id())
);
CREATE POLICY "Homeroom journals delete scoped" ON public.homeroom_journals FOR DELETE TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() = 'Guru' AND homeroom_teacher_id = public.get_current_staff_id())
);

DROP POLICY IF EXISTS "Homeroom student notes select scoped" ON public.homeroom_journal_student_notes;
DROP POLICY IF EXISTS "Homeroom student notes manage teacher" ON public.homeroom_journal_student_notes;
CREATE POLICY "Homeroom student notes select scoped" ON public.homeroom_journal_student_notes FOR SELECT TO authenticated USING (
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
CREATE POLICY "Homeroom student notes manage teacher" ON public.homeroom_journal_student_notes FOR ALL TO authenticated USING (
  EXISTS (
    SELECT 1 FROM public.homeroom_journals hj
    WHERE hj.id = homeroom_journal_student_notes.homeroom_journal_id
      AND (
        public.get_current_user_role() = 'Superadmin'
        OR (public.get_current_user_role()::text = 'Kepala Sekolah' AND hj.unit_id = public.get_current_user_unit())
        OR (public.get_current_user_role() = 'Guru' AND hj.homeroom_teacher_id = public.get_current_staff_id())
      )
  )
);

-- ------------------------------------------------------------------------------
-- 7. TWO_FACTOR_SECRETS: IKAT KE AUTH.UID() + CEGAH KEBOCORAN ANTAR USER
-- ------------------------------------------------------------------------------
ALTER TABLE public.two_factor_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.two_factor_secrets ADD COLUMN IF NOT EXISTS auth_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own 2FA" ON public.two_factor_secrets;
DROP POLICY IF EXISTS "Superadmin manage all 2FA" ON public.two_factor_secrets;

CREATE POLICY "Users manage own 2FA" ON public.two_factor_secrets
FOR ALL TO authenticated USING (
  auth_user_id = auth.uid()
  OR (auth_user_id IS NULL AND user_id = (SELECT id FROM public.get_current_user_context()))
) WITH CHECK (
  auth_user_id = auth.uid()
  OR (auth_user_id IS NULL AND user_id = (SELECT id FROM public.get_current_user_context()))
);

CREATE POLICY "Superadmin manage all 2FA" ON public.two_factor_secrets
FOR ALL TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
);

-- ------------------------------------------------------------------------------
-- 8. HARDENING SUPABASE STORAGE: BUCKET PRIVAT + HAPUS AKSES ANON (F-04)
-- ------------------------------------------------------------------------------
UPDATE storage.buckets
SET public = false
WHERE id IN ('leave-attachments', 'face-snapshots', 'presensi-tk', 'presensi-sd', 'presensi-smp', 'presensi-sma', 'presensi-yayasan');

DROP POLICY IF EXISTS "Public Read Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Insert Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Update Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public Delete Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth Read Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth Upload Avatars" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete Avatars" ON storage.objects;

DROP POLICY IF EXISTS "Public Read Presensi Photos" ON storage.objects;
DROP POLICY IF EXISTS "Anon Upload Presensi Photos" ON storage.objects;
DROP POLICY IF EXISTS "Auth Read Presensi Photos" ON storage.objects;

DROP POLICY IF EXISTS "Public Read Leave Attachments" ON storage.objects;
DROP POLICY IF EXISTS "Anon Upload Leave Attachments" ON storage.objects;
DROP POLICY IF EXISTS "Auth Read Leave Attachments" ON storage.objects;

CREATE POLICY "Auth Read Avatars" ON storage.objects
FOR SELECT TO authenticated USING (bucket_id = 'avatars');

CREATE POLICY "Auth Upload Avatars" ON storage.objects
FOR INSERT TO authenticated WITH CHECK (bucket_id = 'avatars' AND auth.role() = 'authenticated');

CREATE POLICY "Admin Delete Avatars" ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id = 'avatars' AND public.get_current_user_role() IN ('Superadmin', 'Admin Unit')
);

CREATE POLICY "Auth Read Presensi Photos" ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id IN ('face-snapshots', 'presensi-tk', 'presensi-sd', 'presensi-smp', 'presensi-sma', 'presensi-yayasan')
  AND (
    public.get_current_user_role() IN ('Superadmin', 'Admin Unit', 'Petugas Presensi', 'Kepala Sekolah')
    OR owner = auth.uid()
  )
);

CREATE POLICY "Auth Read Leave Attachments" ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id = 'leave-attachments'
  AND (
    public.get_current_user_role() IN ('Superadmin', 'Admin Unit', 'Kepala Sekolah')
    OR owner = auth.uid()
  )
);

-- ==============================================================================
-- AKHIR MIGRASI 013
-- ==============================================================================
