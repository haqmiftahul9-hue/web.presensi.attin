/**
 * AUTOMATED TEST SUITE: ANTI-FAKE TIME, ZONA WAKTU & OTORITAS WAKTU SERVER
 * ATTIN SMARTSCHOOL SYSTEM
 *
 * Jalankan: node scripts/test-anti-fake-time.mjs
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  extractZonedParts,
  getOffsetMinutesForIanaZone,
  checkTimeApiTampering,
  syncServerTime,
  getTrustedNowMs,
  inspectTimeSecurity,
  verifyServerTimeStrict,
  _setClockAnchorForTest,
  resetTimeSecurityCache,
} from '../src/services/antiFakeTimeService.js'
import { tanggalISO, hariIndexTanggal, calculateAttendanceStatus } from '../src/data/jamKerja.js'
import { jamDetik, jamMenitDariDate, tanggalPanjang } from '../src/data/presensiMobile.js'

console.log('================================================================================')
console.log('UJI SISTEM ANTI-FAKE TIME, KUNCI ZONA WAKTU & OTORITAS WAKTU SERVER')
console.log('================================================================================\n')

let passCount = 0
let failCount = 0

async function test(name, fn) {
  resetTimeSecurityCache()
  try {
    await fn()
    console.log(`✅ LULUS: ${name}`)
    passCount++
  } catch (err) {
    console.error(`❌ GAGAL: ${name}`)
    console.error(`   ${err.message}`)
    failCount++
  }
}

// ------------------------------------------------------------------------------
// 1. UJI PEMALSUAN JAM MANUAL (MUNDUR / MAJU)
// ------------------------------------------------------------------------------
await test('Menolak presensi jika jam HP dimundurkan 45 menit (datang 07:45, HP disetel 07:00)', () => {
  const serverNowMs = Date.parse('2026-10-05T07:45:00+07:00')
  const deviceNowMs = Date.parse('2026-10-05T07:00:00+07:00')
  const sec = inspectTimeSecurity({
    zonaWaktu: 'WIB',
    trustedNowMs: serverNowMs,
    deviceNowMs,
    deviceOffsetMinutes: -420,
    deviceTimeZone: 'Asia/Jakarta',
  })
  assert.equal(sec.ok, false)
  assert.equal(sec.isTampered, true)
  assert.equal(sec.code, 'CLOCK_SKEW')
  assert.ok(sec.reason.includes('dimundurkan'))
})

await test('Menolak presensi jika jam HP dimajukan 2 jam (pulang 14:15, HP disetel 16:15)', () => {
  const serverNowMs = Date.parse('2026-10-05T14:15:00+07:00')
  const deviceNowMs = Date.parse('2026-10-05T16:15:00+07:00')
  const sec = inspectTimeSecurity({
    zonaWaktu: 'WIB',
    trustedNowMs: serverNowMs,
    deviceNowMs,
    deviceOffsetMinutes: -420,
    deviceTimeZone: 'Asia/Jakarta',
  })
  assert.equal(sec.ok, false)
  assert.equal(sec.isTampered, true)
  assert.equal(sec.code, 'CLOCK_SKEW')
  assert.ok(sec.reason.includes('dimajukan'))
})

await test('Menolak selisih tipis di luar toleransi (> 90 detik, misal mundur 2 menit)', () => {
  const serverNowMs = Date.parse('2026-10-05T07:11:30+07:00')
  const deviceNowMs = serverNowMs - 120 * 1000
  const sec = inspectTimeSecurity({
    zonaWaktu: 'WIB',
    trustedNowMs: serverNowMs,
    deviceNowMs,
    deviceOffsetMinutes: -420,
    deviceTimeZone: 'Asia/Jakarta',
  })
  assert.equal(sec.ok, false)
  assert.equal(sec.code, 'CLOCK_SKEW')
})

await test('Meloloskan selisih wajar operator seluler (<= 90 detik, misal +8 detik) dan memakai jam server', () => {
  const serverNowMs = Date.parse('2026-10-05T07:12:00+07:00')
  const deviceNowMs = serverNowMs + 8 * 1000
  const sec = inspectTimeSecurity({
    zonaWaktu: 'WIB',
    trustedNowMs: serverNowMs,
    deviceNowMs,
    deviceOffsetMinutes: -420,
    deviceTimeZone: 'Asia/Jakarta',
  })
  assert.equal(sec.ok, true)
  assert.equal(sec.isTampered, false)
  assert.equal(sec.code, 'VALID')
  assert.equal(sec.zoned.jamDetik, '07:12:00')
  assert.equal(sec.zoned.tanggalISO, '2026-10-05')
})

// ------------------------------------------------------------------------------
// 2. UJI MANIPULASI ZONA WAKTU (TIMEZONE LOCK)
// ------------------------------------------------------------------------------
await test('Menolak jika zona waktu HP diubah ke WITA (UTC+8 / Asia/Makassar)', () => {
  const serverNowMs = Date.parse('2026-10-05T07:15:00+07:00')
  const sec = inspectTimeSecurity({
    zonaWaktu: 'WIB',
    trustedNowMs: serverNowMs,
    deviceNowMs: serverNowMs,
    deviceOffsetMinutes: -480,
    deviceTimeZone: 'Asia/Makassar',
  })
  assert.equal(sec.ok, false)
  assert.equal(sec.isTampered, true)
  assert.equal(sec.code, 'TIMEZONE_MISMATCH')
})

await test('Menolak jika zona waktu HP diubah ke UTC+5 atau UTC-11', () => {
  const serverNowMs = Date.parse('2026-10-05T07:45:00+07:00')
  for (const [offset, iana] of [[-300, 'Asia/Karachi'], [660, 'Pacific/Midway'], [0, 'UTC']]) {
    const sec = inspectTimeSecurity({
      zonaWaktu: 'WIB',
      trustedNowMs: serverNowMs,
      deviceNowMs: serverNowMs,
      deviceOffsetMinutes: offset,
      deviceTimeZone: iana,
    })
    assert.equal(sec.ok, false)
    assert.equal(sec.code, 'TIMEZONE_MISMATCH')
  }
})

await test('Menolak jika IANA timezone perangkat berbeda meski offset di-spoof sama', () => {
  const serverNowMs = Date.parse('2026-10-05T07:45:00+07:00')
  const sec = inspectTimeSecurity({
    zonaWaktu: 'WIB',
    trustedNowMs: serverNowMs,
    deviceNowMs: serverNowMs,
    deviceOffsetMinutes: -420,
    deviceTimeZone: 'Asia/Jayapura',
  })
  assert.equal(sec.ok, false)
  assert.equal(sec.code, 'TIMEZONE_MISMATCH')
})

await test('Kalkulasi offset zona IANA Asia/Jakarta konsisten -420 menit (UTC+7)', () => {
  assert.equal(getOffsetMinutesForIanaZone('Asia/Jakarta', Date.parse('2026-10-05T00:00:00Z')), -420)
  assert.equal(getOffsetMinutesForIanaZone('Asia/Makassar', Date.parse('2026-10-05T00:00:00Z')), -480)
  assert.equal(getOffsetMinutesForIanaZone('Asia/Jayapura', Date.parse('2026-10-05T00:00:00Z')), -540)
})

// ------------------------------------------------------------------------------
// 3. FORMATTER KANONIK WIB LINTAS TENGAH MALAM UTC
// ------------------------------------------------------------------------------
await test('Formatter kanonik WIB tepat pada jam dini hari (03:30 WIB = 20:30 UTC hari sebelumnya)', () => {
  const utcDate = new Date('2026-10-04T20:30:05.000Z') // Senin 03:30:05 WIB
  const parts = extractZonedParts(utcDate.getTime(), 'WIB')
  assert.equal(parts.tanggalISO, '2026-10-05')
  assert.equal(parts.hariNama, 'Senin')
  assert.equal(parts.jamDetik, '03:30:05')
  assert.equal(tanggalISO(utcDate, 'WIB'), '2026-10-05')
  assert.equal(hariIndexTanggal(utcDate, 'WIB'), 1)
  assert.equal(jamDetik(utcDate, 'WIB'), '03:30:05')
  assert.equal(jamMenitDariDate(utcDate, 'WIB'), 3 * 60 + 30)
  assert.equal(tanggalPanjang(utcDate, 'WIB'), 'Senin, 5 Oktober 2026')
  assert.equal(calculateAttendanceStatus(utcDate, '07:25').lateMinutes, 15)
})

// ------------------------------------------------------------------------------
// 4. DETEKSI LOMPATAN JAM DI TENGAH SESI & MONKEY-PATCHING
// ------------------------------------------------------------------------------
await test('Mendeteksi perubahan jam mendadak di tengah sesi aktif via timer monotonik', () => {
  const serverBase = Date.parse('2026-10-05T07:30:00+07:00')
  _setClockAnchorForTest({
    serverEpochMs: serverBase,
    anchorPerfMs: 1000,
    syncedAtDeviceMs: serverBase,
    source: 'test',
  })

  // 2 detik kemudian (perfNow=3000), user tiba-tiba memundurkan jam HP 3 menit
  const sec = inspectTimeSecurity({
    zonaWaktu: 'WIB',
    perfNowMs: 3000,
    deviceNowMs: serverBase - 180_000,
    deviceOffsetMinutes: -420,
    deviceTimeZone: 'Asia/Jakarta',
  })
  assert.equal(sec.ok, false)
  assert.equal(sec.isTampered, true)
  assert.equal(sec.code, 'MONOTONIC_DRIFT')
})

await test('Mendeteksi monkey-patching pada Date.now di lingkungan non-test', () => {
  const prevWin = globalThis.window
  const originalDateNow = Date.now
  try {
    globalThis.window = { __TEST_ENV__: false }
    Date.now = () => 1700000000000
    const res = checkTimeApiTampering()
    assert.equal(res.detected, true)
    assert.equal(res.code, 'API_TAMPERED')
  } finally {
    Date.now = originalDateNow
    globalThis.window = prevWin
  }
})

// ------------------------------------------------------------------------------
// 5. SINKRONISASI SERVER BERJENJANG & PENOLAKAN OFFLINE / MODE PESAWAT
// ------------------------------------------------------------------------------
await test('Sinkronisasi waktu via Supabase RPC & membaca getTrustedNowMs()', async () => {
  const serverMs = Date.parse('2026-10-05T07:10:00+07:00')
  const mockSupabase = {
    async rpc(fnName) {
      assert.equal(fnName, 'get_server_time')
      return { data: [{ epoch_ms: serverMs }], error: null }
    },
  }
  const res = await syncServerTime({
    force: true,
    supabaseClient: mockSupabase,
    fetchImpl: null,
    serverTimeUrl: null,
    headerTimeUrl: null,
  })
  assert.equal(res.ok, true)
  assert.equal(res.source, 'supabase_rpc')
  const trusted = getTrustedNowMs()
  assert.ok(trusted >= serverMs && trusted < serverMs + 2000)
})

await test('Fallback otomatis ke /api/server-time lalu ke HTTP Date header jika RPC tidak tersedia', async () => {
  const serverMs = Date.parse('2026-10-05T07:15:00+07:00')
  const resApi = await syncServerTime({
    force: true,
    supabaseClient: null,
    serverTimeUrl: 'https://example.test/api/server-time',
    headerTimeUrl: null,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ epochMs: serverMs }),
    }),
  })
  assert.equal(resApi.ok, true)
  assert.equal(resApi.source, 'api_server_time')

  const resHeader = await syncServerTime({
    force: true,
    supabaseClient: null,
    serverTimeUrl: null,
    headerTimeUrl: 'https://example.test/version.json',
    fetchImpl: async () => ({
      ok: true,
      headers: new Map([['date', new Date(serverMs).toUTCString()]]),
    }),
  })
  assert.equal(resHeader.ok, true)
  assert.equal(resHeader.source, 'http_date_header')
})

await test('Menolak presensi secara ketat saat offline / Mode Pesawat (semua server unreachable)', async () => {
  const verify = await verifyServerTimeStrict({
    zonaWaktu: 'WIB',
    supabaseClient: null,
    serverTimeUrl: 'https://example.test/api/server-time',
    headerTimeUrl: 'https://example.test/version.json',
    fetchImpl: async () => {
      throw new Error('Network unreachable')
    },
  })
  assert.equal(verify.ok, false)
  assert.equal(verify.isOffline, true)
  assert.equal(verify.serverNowMs, null)
})

// ------------------------------------------------------------------------------
// 6. PENGECEKAN INTEGRASI KODE & PENUTUPAN CELAH OFFLINE QUEUE
// ------------------------------------------------------------------------------
await test('MobilePresensiPage tidak lagi menyimpan presensi ke antrian offline dan wajib verifikasi server', () => {
  const mobileSrc = readFileSync('src/pages/mobile/MobilePresensiPage.jsx', 'utf8')
  assert.ok(!mobileSrc.includes("localStorage.setItem('simpres.offlineQueue'"), 'Celah offlineQueue setItem harus dihapus')
  assert.ok(mobileSrc.includes('useTrustedClock'), 'MobilePresensiPage harus memakai useTrustedClock')
  assert.ok(mobileSrc.includes('trustedClock.verifyNow'), 'MobilePresensiPage harus memanggil verifyNow saat presensi')
  assert.ok(mobileSrc.includes('logSecurityAnomalyToSupabase'), 'MobilePresensiPage harus mencatat anomali keamanan waktu')
})

await test('syncAttendanceToSupabase tidak menimpa status Terlambat saat absen pulang', () => {
  const photoServiceSrc = readFileSync('src/services/attendancePhotoService.js', 'utf8')
  assert.ok(photoServiceSrc.includes('if (jamMasuk || status !== undefined)'), 'Status tidak boleh di-default ke Tepat Waktu saat absen pulang')
  assert.ok(photoServiceSrc.includes('if (jamMasuk || lateMinutes !== undefined)'), 'late_minutes tidak boleh di-reset ke 0 saat absen pulang')
})

await test('Migrasi SQL 008_anti_fake_time.sql mendefinisikan RPC get_server_time dan trigger clock_timestamp()', () => {
  const sql = readFileSync('supabase/migrations/008_anti_fake_time.sql', 'utf8')
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.get_server_time'))
  assert.ok(sql.includes('clock_timestamp()'))
  assert.ok(sql.includes('CREATE TRIGGER trg_enforce_server_attendance_time'))
})

console.log('\n================================================================================')
console.log(`Total Pengujian: ${passCount + failCount}  |  Lulus: ${passCount}  |  Gagal: ${failCount}`)
console.log('================================================================================')

if (failCount > 0) {
  process.exit(1)
}
console.log('SELURUH SKENARIO ANTI-FAKE TIME & ZONA WAKTU BERHASIL DIVERIFIKASI 100%')
