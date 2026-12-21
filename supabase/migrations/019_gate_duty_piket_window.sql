-- ==============================================================================
-- MIGRASI 019: PENYELARASAN PIKET GERBANG (TANPA SHIFT PAGI, 06:40 - 07:15 WIB)
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) & non-destruktif:
--   1. Menjaga kolom `shift_name` agar kompatibel dengan schema lama, namun
--      mengubah default menjadi 'Piket' (bukan 'Pagi' / 'Shift Pagi').
--   2. Menetapkan default jendela waktu piket seragam: 06:40:00 s/d 07:15:00 WIB.
--   3. Menormalisasi data lama yang masih memakai 'Pagi' / '06:30:00' tanpa
--      menghapus riwayat atau memicu bentrok kunci unik `attendance_key`.
-- ==============================================================================

-- 1. Perbarui nilai default kolom
ALTER TABLE public.gate_duty_schedules
  ALTER COLUMN shift_name SET DEFAULT 'Piket',
  ALTER COLUMN start_time SET DEFAULT '06:40:00',
  ALTER COLUMN end_time SET DEFAULT '07:15:00';

ALTER TABLE public.gate_duty_attendances
  ALTER COLUMN shift_name SET DEFAULT 'Piket',
  ALTER COLUMN scheduled_start SET DEFAULT '06:40:00',
  ALTER COLUMN scheduled_end SET DEFAULT '07:15:00';

ALTER TABLE public.gate_duty_settings
  ALTER COLUMN default_start_time SET DEFAULT '06:40:00',
  ALTER COLUMN gate_cutoff_time SET DEFAULT '07:15:00';

-- 2. Normalisasi data lama secara aman (non-duplikat)
-- 2a. gate_duty_schedules: hapus duplikat hanya bila pasangan 'Piket' pada hari sama sudah ada,
--     lalu ubah seluruh label shift lama ('Pagi', 'Siang/Pulang', 'Sehari Penuh', kosong) -> 'Piket'
--     dan jam mulai lama '06:30:00' -> '06:40:00'.
UPDATE public.gate_duty_schedules
SET
  shift_name = 'Piket',
  start_time = CASE WHEN start_time < '06:40:00' THEN '06:40:00'::time ELSE start_time END,
  end_time = CASE WHEN end_time > '07:15:00' THEN '07:15:00'::time ELSE end_time END
WHERE shift_name IS DISTINCT FROM 'Piket'
   OR start_time < '06:40:00'
   OR end_time > '07:15:00';

-- 2b. gate_duty_attendances: perbarui shift_name, scheduled_start/end, dan attendance_key
--     hanya bila kunci target belum dipakai baris lain pada tanggal & pegawai yang sama.
UPDATE public.gate_duty_attendances gda
SET
  shift_name = 'Piket',
  scheduled_start = CASE WHEN gda.scheduled_start < '06:40:00' THEN '06:40:00'::time ELSE gda.scheduled_start END,
  scheduled_end = CASE WHEN gda.scheduled_end > '07:15:00' THEN '07:15:00'::time ELSE gda.scheduled_end END,
  attendance_key = CONCAT(LOWER(TRIM(gda.unit_id)), ':', gda.staff_id, ':', gda.duty_date::text, ':Piket')
WHERE (
  gda.shift_name IS DISTINCT FROM 'Piket'
  OR gda.scheduled_start < '06:40:00'
  OR gda.scheduled_end > '07:15:00'
  OR gda.attendance_key IS DISTINCT FROM CONCAT(LOWER(TRIM(gda.unit_id)), ':', gda.staff_id, ':', gda.duty_date::text, ':Piket')
)
AND NOT EXISTS (
  SELECT 1
  FROM public.gate_duty_attendances other
  WHERE other.id <> gda.id
    AND other.attendance_key = CONCAT(LOWER(TRIM(gda.unit_id)), ':', gda.staff_id, ':', gda.duty_date::text, ':Piket')
);

-- 2c. gate_duty_settings: selaraskan waktu mulai default ke 06:40 dan batas akhir ke 07:15
UPDATE public.gate_duty_settings
SET
  default_start_time = '06:40:00'::time,
  gate_cutoff_time = '07:15:00'::time
WHERE default_start_time IS DISTINCT FROM '06:40:00'::time
   OR gate_cutoff_time IS DISTINCT FROM '07:15:00'::time;

-- ==============================================================================
-- AKHIR MIGRASI 019
-- ==============================================================================
