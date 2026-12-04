-- ==============================================================================
-- MIGRASI 008: ANTI-FAKE TIME & OTORITAS WAKTU SERVER (POSTGRESQL)
-- ==============================================================================
-- Melindungi presensi datang & pulang agar tidak dapat dimanipulasi dari sisi
-- klien (ubah jam HP, ubah zona waktu, atau injeksi API langsung):
--   1. RPC public.get_server_time(): sumber waktu resmi server berbasis clock_timestamp().
--   2. Trigger public.trg_enforce_server_attendance_time pada public.attendance:
--      - Memaksa tanggal, jam_masuk, jam_pulang, status, dan late_minutes
--        dihitung oleh clock_timestamp() PostgreSQL untuk semua presensi non-Manual.
--      - Menolak presensi masuk di luar jam kerja / hari libur, serta menolak
--        presensi pulang sebelum jendela pulang dibuka.
--      - Mengunci jam_masuk & status pagi agar absen pulang tidak bisa menimpa
--        status Terlambat menjadi Tepat Waktu.
-- ==============================================================================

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
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_server_time(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_server_attendance_time()
RETURNS TRIGGER AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_zona_waktu TEXT := 'WIB';
  v_tz TEXT := 'Asia/Jakarta';
  v_local TIMESTAMP;
  v_server_date DATE;
  v_server_time TIME;
  v_dow SMALLINT;
  v_jam_masuk_batas TIME;
  v_jam_pulang_batas TIME;
  v_nama_hari VARCHAR(20);
  v_late_minutes INTEGER := 0;
  v_diff_min INTEGER := 0;
BEGIN
  -- Presensi Manual / Edit Admin tetap diizinkan menggunakan jam koreksi resmi
  IF COALESCE(NEW.method::text, '') = 'Manual' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(gs.zona_waktu, 'WIB')
  INTO v_zona_waktu
  FROM public.global_settings gs
  WHERE gs.id = 1;

  v_tz := CASE UPPER(COALESCE(v_zona_waktu, 'WIB'))
    WHEN 'WITA' THEN 'Asia/Makassar'
    WHEN 'WIT' THEN 'Asia/Jayapura'
    ELSE 'Asia/Jakarta'
  END;

  v_local := v_now AT TIME ZONE v_tz;
  v_server_date := v_local::DATE;
  v_server_time := v_local::TIME(0);
  v_dow := EXTRACT(DOW FROM v_server_date)::SMALLINT;

  SELECT ws.nama_hari, ws.jam_masuk, ws.jam_pulang
  INTO v_nama_hari, v_jam_masuk_batas, v_jam_pulang_batas
  FROM public.work_schedules ws
  WHERE ws.hari_index = v_dow;

  -- Fallback aturan jam kerja global apabila tabel work_schedules belum diisi
  IF v_nama_hari IS NULL THEN
    v_nama_hari := CASE v_dow
      WHEN 0 THEN 'Minggu'
      WHEN 1 THEN 'Senin'
      WHEN 2 THEN 'Selasa'
      WHEN 3 THEN 'Rabu'
      WHEN 4 THEN 'Kamis'
      WHEN 5 THEN 'Jumat'
      WHEN 6 THEN 'Sabtu'
    END;
    IF v_dow BETWEEN 1 AND 4 THEN
      v_jam_masuk_batas := TIME '07:10:00';
      v_jam_pulang_batas := TIME '16:00:00';
    ELSIF v_dow = 5 THEN
      v_jam_masuk_batas := TIME '07:10:00';
      v_jam_pulang_batas := NULL;
    ELSIF v_dow = 6 THEN
      v_jam_masuk_batas := TIME '07:30:00';
      v_jam_pulang_batas := TIME '13:00:00';
    ELSE
      v_jam_masuk_batas := NULL;
      v_jam_pulang_batas := NULL;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_jam_masuk_batas IS NULL THEN
      RAISE EXCEPTION 'Presensi ditolak oleh server: % bukan hari kerja.', v_nama_hari;
    END IF;

    IF v_server_time < (v_jam_masuk_batas - INTERVAL '60 minutes') THEN
      RAISE EXCEPTION 'Presensi masuk belum dibuka menurut waktu resmi server (%).', TO_CHAR(v_server_time, 'HH24:MI:SS');
    END IF;

    IF v_jam_pulang_batas IS NOT NULL AND v_server_time > v_jam_pulang_batas THEN
      RAISE EXCEPTION 'Jam kerja hari ini sudah berakhir menurut waktu resmi server (%).', TO_CHAR(v_server_time, 'HH24:MI:SS');
    END IF;

    NEW.tanggal := v_server_date;
    NEW.hari := v_nama_hari;
    NEW.jam_masuk := v_server_time;

    v_diff_min := FLOOR(EXTRACT(EPOCH FROM (DATE_TRUNC('minute', NEW.jam_masuk) - v_jam_masuk_batas)) / 60.0)::INTEGER;
    v_late_minutes := GREATEST(0, v_diff_min);
    NEW.late_minutes := v_late_minutes;
    NEW.status := CASE
      WHEN v_late_minutes > 0 THEN 'Terlambat'::public.attendance_status
      ELSE 'Tepat Waktu'::public.attendance_status
    END;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Kunci tanggal, jam masuk, dan status keterlambatan asli agar tidak bisa diubah klien
    NEW.tanggal := OLD.tanggal;
    NEW.hari := OLD.hari;
    NEW.jam_masuk := OLD.jam_masuk;
    NEW.status := OLD.status;
    NEW.late_minutes := OLD.late_minutes;

    IF NEW.jam_pulang IS NOT NULL AND (OLD.jam_pulang IS NULL OR NEW.jam_pulang IS DISTINCT FROM OLD.jam_pulang) THEN
      IF v_server_date <> OLD.tanggal THEN
        RAISE EXCEPTION 'Absen pulang hanya sah pada hari yang sama menurut waktu server.';
      END IF;
      IF v_jam_pulang_batas IS NOT NULL AND v_server_time < (v_jam_pulang_batas - INTERVAL '60 minutes') THEN
        RAISE EXCEPTION 'Jendela presensi pulang belum dibuka menurut waktu resmi server (%).', TO_CHAR(v_server_time, 'HH24:MI:SS');
      END IF;
      NEW.jam_pulang := v_server_time;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_server_attendance_time ON public.attendance;
CREATE TRIGGER trg_enforce_server_attendance_time
BEFORE INSERT OR UPDATE ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.enforce_server_attendance_time();
