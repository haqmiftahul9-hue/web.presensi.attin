/**
 * ANTI-FAKE TIME & SERVER CLOCK AUTHORITY SERVICE
 * ATTIN SMARTSCHOOL SYSTEM
 *
 * Menutup seluruh celah manipulasi waktu presensi dari sisi klien:
 *  1. Mengunci sumber waktu ke jam resmi server (Supabase RPC / /api/server-time / HTTP Date),
 *     bukan new Date() perangkat pengguna.
 *  2. Menjangkarkan waktu server ke timer monotonik hardware (performance.now) dengan
 *     kompensasi latensi jaringan (RTT/2).
 *  3. Mengunci zona waktu presensi (default WIB / Asia/Jakarta) sehingga perubahan
 *     timezone perangkat ke zona lain langsung terdeteksi dan diblokir.
 *  4. Mendeteksi manipulasi jam manual (mundur/maju > 90 detik), lompatan jam
 *     di tengah sesi, serta monkey-patching objek Date / performance di browser.
 *  5. Menolak presensi saat offline / Mode Pesawat (wajib verifikasi server).
 */

import { isSupabaseConfigured, supabase } from '../lib/supabaseClient.js'

// Tangkap referensi native sejak modul pertama kali dimuat agar script injeksi
// yang menimpa global Date / performance tidak dapat memalsukan pengukuran internal.
const NativeDate = globalThis.Date
const nativeDateNowRef = NativeDate.now
const nativeDateNow = () => nativeDateNowRef.call(NativeDate)
const nativeGetTimezoneOffset = NativeDate.prototype.getTimezoneOffset
const nativeIntlDateTimeFormat = Intl.DateTimeFormat
const nativePerfObj = typeof globalThis.performance !== 'undefined' ? globalThis.performance : null
const nativePerfNowRef = nativePerfObj && typeof nativePerfObj.now === 'function' ? nativePerfObj.now : null
const nativePerfNow = nativePerfNowRef
  ? () => nativePerfNowRef.call(nativePerfObj)
  : () => nativeDateNow()

export const MAX_ALLOWED_CLOCK_SKEW_MS = 90 * 1000 // Toleransi selisih wajar operator seluler (90 detik)
export const MAX_ALLOWED_RTT_MS = 8 * 1000 // Abaikan respons server yang terlalu lambat (> 8 detik)
export const STALE_SYNC_THRESHOLD_MS = 60 * 1000 // Sinkron ulang otomatis tiap 60 detik
export const MAX_GPS_TIME_SKEW_MS = 5 * 60 * 1000 // Selisih maksimal timestamp GPS vs server

export const TIMEZONE_CONFIG = {
  WIB: { label: 'WIB', iana: 'Asia/Jakarta', offsetMinutes: -420, utcLabel: 'UTC+7' },
  WITA: { label: 'WITA', iana: 'Asia/Makassar', offsetMinutes: -480, utcLabel: 'UTC+8' },
  WIT: { label: 'WIT', iana: 'Asia/Jayapura', offsetMinutes: -540, utcLabel: 'UTC+9' },
}

const WEEKDAY_MAP = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

const HARI_ID_LIST = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

let clockAnchor = null
let lastDriftSample = null
let inFlightSync = null

function pad2(n) {
  return String(n).padStart(2, '0')
}

export function getTimezoneConfig(zonaWaktu = 'WIB') {
  const key = String(zonaWaktu || 'WIB').trim().toUpperCase()
  return TIMEZONE_CONFIG[key] || TIMEZONE_CONFIG.WIB
}

export function getIanaTimeZone(zonaWaktu = 'WIB') {
  return getTimezoneConfig(zonaWaktu).iana
}

/**
 * Ekstrak komponen tanggal & jam dalam zona waktu institusi (default Asia/Jakarta)
 * tanpa terpengaruh zona waktu lokal OS / peramban.
 */
export function extractZonedParts(epochMs = getTrustedNowOrFallback(), zonaWaktu = 'WIB') {
  const ms = Number.isFinite(Number(epochMs)) ? Number(epochMs) : nativeDateNow()
  const cfg = getTimezoneConfig(zonaWaktu)
  const formatter = new nativeIntlDateTimeFormat('en-US', {
    timeZone: cfg.iana,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })

  const parts = {}
  for (const p of formatter.formatToParts(new NativeDate(ms))) {
    if (p.type !== 'literal') parts[p.type] = p.value
  }

  const year = Number(parts.year)
  const month = Number(parts.month)
  const day = Number(parts.day)
  const hour = Number(parts.hour) % 24
  const minute = Number(parts.minute)
  const second = Number(parts.second)
  const hariIndex = WEEKDAY_MAP[parts.weekday] ?? new NativeDate(ms).getUTCDay()

  return {
    epochMs: ms,
    zonaWaktu: cfg.label,
    iana: cfg.iana,
    year,
    month,
    day,
    hour,
    minute,
    second,
    hariIndex,
    hariNama: HARI_ID_LIST[hariIndex] || '-',
    tanggalISO: `${year}-${pad2(month)}-${pad2(day)}`,
    bulanKey: `${year}-${pad2(month)}`,
    jamPendek: `${pad2(hour)}:${pad2(minute)}`,
    jamDetik: `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
    menitSekarang: hour * 60 + minute,
  }
}

/**
 * Hitung JS timezone offset (menit, negatif = timur UTC) dari nama zona IANA pada timestamp tertentu.
 */
export function getOffsetMinutesForIanaZone(ianaZone, epochMs = nativeDateNow()) {
  try {
    const formatter = new nativeIntlDateTimeFormat('en-US', {
      timeZone: ianaZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    const parts = {}
    for (const p of formatter.formatToParts(new NativeDate(epochMs))) {
      if (p.type !== 'literal') parts[p.type] = p.value
    }
    const wallUtc = NativeDate.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour) % 24,
      Number(parts.minute),
      Number(parts.second),
    )
    const roundedEpoch = Math.floor(epochMs / 1000) * 1000
    return Math.round((roundedEpoch - wallUtc) / 60000)
  } catch {
    return null
  }
}

export function getDeviceTimeZone() {
  try {
    return new nativeIntlDateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}

/**
 * 1. Deteksi Monkey-Patching / Script Injection pada API Waktu Browser
 */
export function checkTimeApiTampering() {
  const isTestEnv = typeof window !== 'undefined' && Boolean(window.__TEST_ENV__)
  const isBrowser = typeof window !== 'undefined'
  if (isTestEnv) return { detected: false }

  try {
    if (globalThis.Date !== NativeDate) {
      return {
        detected: true,
        code: 'API_TAMPERED',
        reason: 'Objek global Date telah dimodifikasi oleh ekstensi atau skrip pihak ketiga',
      }
    }

    if (
      Date.now !== nativeDateNowRef ||
      (isBrowser && !/\[native code\]/.test(Function.prototype.toString.call(Date.now)))
    ) {
      return {
        detected: true,
        code: 'API_TAMPERED',
        reason: 'Fungsi Date.now telah dimodifikasi oleh skrip peramban',
      }
    }

    if (
      Date.prototype.getTimezoneOffset !== nativeGetTimezoneOffset ||
      (isBrowser && !/\[native code\]/.test(Function.prototype.toString.call(Date.prototype.getTimezoneOffset)))
    ) {
      return {
        detected: true,
        code: 'API_TAMPERED',
        reason: 'Fungsi zona waktu peramban telah dimanipulasi',
      }
    }

    if (nativePerfNowRef && typeof globalThis.performance?.now === 'function') {
      if (
        globalThis.performance.now !== nativePerfNowRef ||
        (isBrowser && !/\[native code\]/.test(Function.prototype.toString.call(globalThis.performance.now)))
      ) {
        return {
          detected: true,
          code: 'API_TAMPERED',
          reason: 'Timer hardware performance.now telah dimodifikasi',
        }
      }
    }
  } catch {
    // Abaikan error refleksi pada environment terbatas
  }

  return { detected: false }
}

function createTimeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms)
  }
  if (typeof AbortController !== 'undefined') {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), ms)
    return controller.signal
  }
  return undefined
}

async function fetchFromSupabaseRpc(supabaseClient, zonaWaktu) {
  if (!supabaseClient || typeof supabaseClient.rpc !== 'function') return null
  const perfStart = nativePerfNow()
  const { data, error } = await supabaseClient.rpc('get_server_time', {
    p_zona_waktu: zonaWaktu,
  })
  const perfEnd = nativePerfNow()
  if (error || !data) return null

  const row = Array.isArray(data) ? data[0] : data
  const rawEpoch = Number(row?.epoch_ms ?? (row?.server_iso ? NativeDate.parse(row.server_iso) : NaN))
  if (!Number.isFinite(rawEpoch) || rawEpoch < 1_700_000_000_000) return null

  const rttMs = Math.max(0, perfEnd - perfStart)
  if (rttMs > MAX_ALLOWED_RTT_MS) return null

  return {
    serverEpochMs: rawEpoch + Math.round(rttMs / 2),
    anchorPerfMs: perfEnd,
    rttMs: Math.round(rttMs),
    source: 'supabase_rpc',
  }
}

async function fetchFromApiServerTime(fetchImpl, url) {
  if (typeof fetchImpl !== 'function' || !url) return null
  const perfStart = nativePerfNow()
  const res = await fetchImpl(`${url}?_t=${nativeDateNow()}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
    },
    signal: createTimeoutSignal(6000),
  })
  const perfEnd = nativePerfNow()
  if (!res || !res.ok) return null

  const json = await res.json().catch(() => null)
  const rawEpoch = Number(json?.epochMs ?? (json?.iso ? NativeDate.parse(json.iso) : NaN))
  if (!Number.isFinite(rawEpoch) || rawEpoch < 1_700_000_000_000) return null

  const rttMs = Math.max(0, perfEnd - perfStart)
  if (rttMs > MAX_ALLOWED_RTT_MS) return null

  return {
    serverEpochMs: rawEpoch + Math.round(rttMs / 2),
    anchorPerfMs: perfEnd,
    rttMs: Math.round(rttMs),
    source: 'api_server_time',
  }
}

async function fetchFromHttpDateHeader(fetchImpl, url) {
  if (typeof fetchImpl !== 'function' || !url) return null
  const perfStart = nativePerfNow()
  const res = await fetchImpl(`${url}?_t=${nativeDateNow()}`, {
    method: 'HEAD',
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache' },
    signal: createTimeoutSignal(6000),
  })
  const perfEnd = nativePerfNow()
  if (!res || !res.ok) return null

  const dateHeader = res.headers?.get?.('date') || res.headers?.get?.('Date')
  if (!dateHeader) return null
  const rawEpoch = NativeDate.parse(dateHeader)
  if (!Number.isFinite(rawEpoch) || rawEpoch < 1_700_000_000_000) return null

  const rttMs = Math.max(0, perfEnd - perfStart)
  if (rttMs > MAX_ALLOWED_RTT_MS) return null

  // Header HTTP Date beresolusi 1 detik, tambahkan midpoint 500ms
  return {
    serverEpochMs: rawEpoch + 500 + Math.round(rttMs / 2),
    anchorPerfMs: perfEnd,
    rttMs: Math.round(rttMs),
    source: 'http_date_header',
  }
}

function resolveDefaultUrls() {
  if (typeof window === 'undefined' || !window.location?.origin) {
    return { apiUrl: null, headerUrl: null }
  }
  const origin = window.location.origin
  if (!/^https?:\/\//i.test(origin)) {
    return { apiUrl: null, headerUrl: null }
  }
  return {
    apiUrl: `${origin}/api/server-time`,
    headerUrl: `${origin}/version.json`,
  }
}

/**
 * Sinkronisasi waktu dengan server melalui sumber berlapis:
 *  1. Supabase RPC `get_server_time`
 *  2. Same-origin `/api/server-time`
 *  3. HTTP `Date` header dari `/version.json`
 */
export async function syncServerTime(options = {}) {
  const {
    force = false,
    zonaWaktu = 'WIB',
    fetchImpl = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null,
    supabaseClient = isSupabaseConfigured ? supabase : null,
    serverTimeUrl,
    headerTimeUrl,
  } = options

  const isCustomHarness = Boolean(options.fetchImpl || options.supabaseClient || serverTimeUrl || headerTimeUrl)

  if (!force && !isCustomHarness && clockAnchor) {
    const ageMs = Math.max(0, nativePerfNow() - clockAnchor.anchorPerfMs)
    if (ageMs < 15_000) {
      return { ok: true, ...clockAnchor, cached: true }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false && !isCustomHarness) {
    return {
      ok: false,
      code: 'OFFLINE',
      error: 'Perangkat sedang offline atau dalam Mode Pesawat. Sambungkan internet untuk verifikasi waktu server.',
    }
  }

  if (!isCustomHarness && inFlightSync) {
    return inFlightSync
  }

  const run = async () => {
    const defaults = resolveDefaultUrls()
    const apiUrl = serverTimeUrl !== undefined ? serverTimeUrl : defaults.apiUrl
    const headUrl = headerTimeUrl !== undefined ? headerTimeUrl : defaults.headerUrl

    const attempts = [
      () => fetchFromSupabaseRpc(supabaseClient, zonaWaktu),
      () => fetchFromApiServerTime(fetchImpl, apiUrl),
      () => fetchFromHttpDateHeader(fetchImpl, headUrl),
    ]

    for (const attempt of attempts) {
      try {
        const res = await attempt()
        if (res) {
          const deviceNowMs = nativeDateNow()
          clockAnchor = {
            ...res,
            syncedAtDeviceMs: deviceNowMs,
          }
          lastDriftSample = {
            perfMs: res.anchorPerfMs,
            deviceMs: deviceNowMs,
          }
          return { ok: true, ...clockAnchor }
        }
      } catch {
        // Coba sumber berikutnya
      }
    }

    return {
      ok: false,
      code: 'SYNC_FAILED',
      error: 'Gagal memverifikasi waktu resmi server. Periksa koneksi internet Anda lalu coba lagi.',
    }
  }

  if (isCustomHarness) {
    return run()
  }

  inFlightSync = run().finally(() => {
    inFlightSync = null
  })
  return inFlightSync
}

/**
 * Mengembalikan timestamp server terpercaya (ms) hasil anchor monotonik,
 * atau null jika belum pernah tersinkronisasi dengan server.
 */
export function getTrustedNowMs() {
  if (!clockAnchor) return null
  const elapsed = Math.max(0, nativePerfNow() - clockAnchor.anchorPerfMs)
  return Math.round(clockAnchor.serverEpochMs + elapsed)
}

/**
 * Mengembalikan timestamp server jika tersedia, atau Date.now() sebagai cadangan
 * tampilan non-otoritatif (misal saat SSR atau render pertama sebelum efek mount selesai).
 */
export function getTrustedNowOrFallback() {
  return getTrustedNowMs() ?? nativeDateNow()
}

export function isServerTimeSynced() {
  return Boolean(clockAnchor)
}

export function getClockAnchorSnapshot() {
  return clockAnchor ? { ...clockAnchor } : null
}

/**
 * Evaluasi komprehensif keamanan jam & zona waktu perangkat terhadap otoritas server.
 *
 * @param {object} [options]
 * @param {string} [options.zonaWaktu='WIB']
 * @param {number} [options.maxSkewMs=MAX_ALLOWED_CLOCK_SKEW_MS]
 * @param {object|null} [options.gpsPosition]
 * @param {number} [options.deviceNowMs] - override untuk unit test
 * @param {number} [options.deviceOffsetMinutes] - override untuk unit test
 * @param {string} [options.deviceTimeZone] - override untuk unit test
 * @param {number} [options.trustedNowMs] - override untuk unit test
 * @param {number} [options.perfNowMs] - override untuk unit test
 */
export function inspectTimeSecurity(options = {}) {
  const {
    zonaWaktu = 'WIB',
    maxSkewMs = MAX_ALLOWED_CLOCK_SKEW_MS,
    gpsPosition = null,
    deviceNowMs = nativeDateNow(),
    perfNowMs = nativePerfNow(),
    trustedNowMs: injectedTrustedMs,
    deviceOffsetMinutes,
    deviceTimeZone,
  } = options

  const expectedTz = getTimezoneConfig(zonaWaktu)

  // 1. Cek manipulasi API Date / Intl / performance di peramban
  const tamperCheck = checkTimeApiTampering()
  if (tamperCheck.detected) {
    return {
      ok: false,
      isTampered: true,
      isSynced: Boolean(clockAnchor || injectedTrustedMs != null),
      code: tamperCheck.code,
      reason: tamperCheck.reason,
      skewMs: null,
      skewSeconds: null,
      serverNowMs: injectedTrustedMs ?? getTrustedNowMs(),
      deviceNowMs,
      expectedZone: expectedTz,
    }
  }

  // 2. Pastikan waktu server tersedia (kecuali dalam mode offline/unsynced)
  const serverNowMs = injectedTrustedMs !== undefined ? injectedTrustedMs : getTrustedNowMs()
  if (serverNowMs == null) {
    return {
      ok: false,
      isTampered: false,
      isSynced: false,
      code: 'NOT_SYNCED',
      reason: 'Waktu server belum terverifikasi. Pastikan perangkat terhubung ke internet.',
      skewMs: null,
      skewSeconds: null,
      serverNowMs: null,
      deviceNowMs,
      expectedZone: expectedTz,
    }
  }

  // 3. Cek lompatan jam di tengah sesi aktif menggunakan timer monotonik hardware
  if (lastDriftSample && injectedTrustedMs === undefined) {
    const deltaDevice = deviceNowMs - lastDriftSample.deviceMs
    const deltaPerf = perfNowMs - lastDriftSample.perfMs
    // Jam perangkat mundur atau melompat jauh saat sesi sedang aktif tanpa tidur panjang
    if (deltaDevice < -5000 || (deltaPerf >= 0 && deltaPerf < 15_000 && Math.abs(deltaDevice - deltaPerf) > 30_000)) {
      return {
        ok: false,
        isTampered: true,
        isSynced: true,
        code: 'MONOTONIC_DRIFT',
        reason: 'Terdeteksi perubahan jam perangkat secara mendadak saat aplikasi presensi terbuka.',
        skewMs: deviceNowMs - serverNowMs,
        skewSeconds: Math.round((deviceNowMs - serverNowMs) / 1000),
        serverNowMs,
        deviceNowMs,
        expectedZone: expectedTz,
      }
    }
    lastDriftSample = { perfMs: perfNowMs, deviceMs: deviceNowMs }
  }

  // 4. Cek Zona Waktu perangkat vs Zona Waktu resmi institusi (WIB/WITA/WIT)
  const actualOffset =
    deviceOffsetMinutes !== undefined
      ? deviceOffsetMinutes
      : nativeGetTimezoneOffset.call(new NativeDate(serverNowMs))
  const actualIana = deviceTimeZone !== undefined ? deviceTimeZone : getDeviceTimeZone()

  if (actualOffset !== expectedTz.offsetMinutes) {
    const actualUtcHours = -(actualOffset / 60)
    const actualUtcText = `UTC${actualUtcHours >= 0 ? '+' : ''}${actualUtcHours}`
    return {
      ok: false,
      isTampered: true,
      isSynced: true,
      code: 'TIMEZONE_MISMATCH',
      reason: `Zona waktu perangkat (${actualIana || actualUtcText}, ${actualUtcText}) tidak sesuai dengan zona waktu resmi sistem (${expectedTz.label} / ${expectedTz.utcLabel}). Atur zona waktu perangkat ke ${expectedTz.iana}.`,
      skewMs: deviceNowMs - serverNowMs,
      skewSeconds: Math.round((deviceNowMs - serverNowMs) / 1000),
      serverNowMs,
      deviceNowMs,
      actualOffset,
      actualIana,
      expectedZone: expectedTz,
    }
  }

  if (actualIana) {
    const ianaOffset = getOffsetMinutesForIanaZone(actualIana, serverNowMs)
    if (ianaOffset !== null && ianaOffset !== expectedTz.offsetMinutes) {
      return {
        ok: false,
        isTampered: true,
        isSynced: true,
        code: 'TIMEZONE_MISMATCH',
        reason: `Zona waktu IANA perangkat (${actualIana}) tidak sesuai dengan ${expectedTz.label} (${expectedTz.iana}).`,
        skewMs: deviceNowMs - serverNowMs,
        skewSeconds: Math.round((deviceNowMs - serverNowMs) / 1000),
        serverNowMs,
        deviceNowMs,
        actualOffset,
        actualIana,
        expectedZone: expectedTz,
      }
    }
  }

  // 5. Cek selisih jam perangkat terhadap waktu resmi server
  const skewMs = deviceNowMs - serverNowMs
  const absSkewMs = Math.abs(skewMs)
  const skewSeconds = Math.round(skewMs / 1000)

  if (absSkewMs > maxSkewMs) {
    const arah = skewMs < 0 ? 'lebih lambat (dimundurkan)' : 'lebih cepat (dimajukan)'
    const absMenit = Math.floor(Math.abs(skewSeconds) / 60)
    const sisaDetik = Math.abs(skewSeconds) % 60
    const durasiTeks = absMenit > 0 ? `${absMenit} menit ${sisaDetik} detik` : `${sisaDetik} detik`
    const serverZoned = extractZonedParts(serverNowMs, expectedTz.label)
    const deviceZoned = extractZonedParts(deviceNowMs, expectedTz.label)

    return {
      ok: false,
      isTampered: true,
      isSynced: true,
      code: 'CLOCK_SKEW',
      reason: `Jam perangkat terdeteksi ${arah} ${durasiTeks} dari waktu resmi server (HP: ${deviceZoned.jamDetik}, Server: ${serverZoned.jamDetik} ${expectedTz.label}). Aktifkan "Tanggal & Waktu Otomatis" pada pengaturan HP.`,
      skewMs,
      skewSeconds,
      serverNowMs,
      deviceNowMs,
      expectedZone: expectedTz,
    }
  }

  // 6. Cross-check timestamp GPS (jika tersedia) terhadap waktu server
  if (gpsPosition?.timestamp && Number.isFinite(Number(gpsPosition.timestamp))) {
    const gpsSkew = Math.abs(Number(gpsPosition.timestamp) - serverNowMs)
    if (gpsSkew > MAX_GPS_TIME_SKEW_MS) {
      return {
        ok: false,
        isTampered: true,
        isSynced: true,
        code: 'GPS_TIME_MISMATCH',
        reason: 'Timestamp sensor GPS perangkat tidak sinkron dengan waktu server (indikasi manipulasi sistem).',
        skewMs,
        skewSeconds,
        serverNowMs,
        deviceNowMs,
        expectedZone: expectedTz,
      }
    }
  }

  return {
    ok: true,
    isTampered: false,
    isSynced: true,
    code: 'VALID',
    reason: null,
    skewMs,
    skewSeconds,
    serverNowMs,
    deviceNowMs,
    actualOffset,
    actualIana,
    expectedZone: expectedTz,
    zoned: extractZonedParts(serverNowMs, expectedTz.label),
  }
}

/**
 * Verifikasi waktu server secara ketat (Just-In-Time) tepat saat user menekan tombol presensi.
 * Selalu memaksa sinkronisasi jaringan agar mode pesawat / perubahan jam di tengah sesi
 * langsung terdeteksi.
 */
export async function verifyServerTimeStrict(options = {}) {
  const { zonaWaktu = 'WIB', gpsPosition = null, ...rest } = options
  const syncRes = await syncServerTime({ ...rest, zonaWaktu, force: true })

  if (!syncRes.ok) {
    return {
      ok: false,
      isTampered: false,
      isOffline: true,
      isSynced: false,
      code: syncRes.code || 'OFFLINE',
      reason: syncRes.error || 'Koneksi ke server waktu gagal. Presensi wajib terhubung internet.',
      serverNowMs: null,
      zoned: null,
    }
  }

  const security = inspectTimeSecurity({
    zonaWaktu,
    gpsPosition,
    trustedNowMs: syncRes.serverEpochMs,
    ...rest,
  })

  return {
    ...security,
    isOffline: false,
    source: syncRes.source,
    rttMs: syncRes.rttMs,
    zoned: extractZonedParts(syncRes.serverEpochMs, zonaWaktu),
  }
}

/**
 * Uji helper: pasang anchor manual untuk pengujian unit tanpa jaringan.
 */
export function _setClockAnchorForTest(anchor) {
  clockAnchor = anchor ? { ...anchor } : null
  lastDriftSample = anchor
    ? { perfMs: anchor.anchorPerfMs ?? nativePerfNow(), deviceMs: anchor.syncedAtDeviceMs ?? nativeDateNow() }
    : null
}

/**
 * Reset cache anchor waktu (mis. saat logout atau antar skenario test).
 */
export function resetTimeSecurityCache() {
  clockAnchor = null
  lastDriftSample = null
  inFlightSync = null
}
