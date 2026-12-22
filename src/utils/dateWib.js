/**
 * Helper tanggal & waktu lokal zona institusi (default WIB / Asia/Jakarta)
 * agar tidak terjadi pergeseran tanggal 1 hari akibat `toISOString().slice(0, 10)`
 * pada rentang pukul 00:00–06:59 WIB.
 */

const TIMEZONE_IANA = {
  WIB: 'Asia/Jakarta',
  WITA: 'Asia/Makassar',
  WIT: 'Asia/Jayapura',
}

function getZoneParts(epochMs = Date.now(), zonaWaktu = 'WIB') {
  const tz = TIMEZONE_IANA[String(zonaWaktu || 'WIB').toUpperCase()] || TIMEZONE_IANA.WIB
  const d = new Date(Number.isFinite(Number(epochMs)) ? Number(epochMs) : Date.now())
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const map = {}
  for (const p of fmt.formatToParts(d)) {
    if (p.type !== 'literal') map[p.type] = p.value
  }
  const hour = String(Number(map.hour || 0) % 24).padStart(2, '0')
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  }
}

/** Tanggal hari ini format "YYYY-MM-DD" dalam zona waktu institusi (default WIB). */
export function todayWibISO(date = Date.now(), zonaWaktu = 'WIB') {
  const ms = date instanceof Date ? date.getTime() : Number(date)
  const p = getZoneParts(ms, zonaWaktu)
  return `${p.year}-${p.month}-${p.day}`
}

/** Bulan berjalan format "YYYY-MM" dalam zona waktu institusi (default WIB). */
export function currentMonthWib(date = Date.now(), zonaWaktu = 'WIB') {
  const ms = date instanceof Date ? date.getTime() : Number(date)
  const p = getZoneParts(ms, zonaWaktu)
  return `${p.year}-${p.month}`
}

/** Jam sekarang format "HH:MM" dalam zona waktu institusi (default WIB). */
export function currentTimeWib(date = Date.now(), zonaWaktu = 'WIB') {
  const ms = date instanceof Date ? date.getTime() : Number(date)
  const p = getZoneParts(ms, zonaWaktu)
  return `${p.hour}:${p.minute}`
}
