import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  captureAccuratePosition,
  validateGpsReading,
} from '../src/utils/gpsLocationCapture.js'
import { unitToRow, rowToUnit } from '../src/services/unitSettingsSyncService.js'

console.log('--- TEST 1: Validasi bacaan GPS (stale, mock, invalid, valid) ---')
const now = Date.now()
assert.equal(validateGpsReading(null, now).valid, false)
assert.equal(validateGpsReading({ coords: { latitude: 0, longitude: 0, accuracy: 10 } }, now).valid, false)
assert.equal(validateGpsReading({ coords: { latitude: -0.625, longitude: 100.123, accuracy: 0 } }, now).isFake, true)
assert.equal(validateGpsReading({ coords: { latitude: -0.625, longitude: 100.123, accuracy: 10, isMock: true } }, now).isFake, true)
assert.equal(validateGpsReading({ coords: { latitude: -0.625, longitude: 100.123, accuracy: 12 }, timestamp: now - 45000 }, now).stale, true)

const validRes = validateGpsReading({ coords: { latitude: -0.6251234, longitude: 100.1234567, accuracy: 11.4 }, timestamp: now }, now)
assert.equal(validRes.valid, true)
assert.equal(validRes.reading.latitude, -0.625123)
assert.equal(validRes.reading.longitude, 100.123457)
assert.equal(validRes.reading.accuracy, 11)
console.log('✔ validateGpsReading lulus semua kasus')

console.log('--- TEST 2: Lock cepat saat akurasi <= 15m ---')
const fastGeo = {
  getCurrentPosition(success) {
    setTimeout(() => success({ coords: { latitude: -0.625123, longitude: 100.123456, accuracy: 9 }, timestamp: Date.now() }), 20)
  },
  watchPosition() { return 1 },
  clearWatch() {},
}
const fastRes = await captureAccuratePosition({ geolocation: fastGeo, isSecureContext: true, maxWaitMs: 1000 })
assert.equal(fastRes.ok, true)
assert.equal(fastRes.quality, 'high')
assert.equal(fastRes.latitude, -0.625123)
assert.equal(fastRes.longitude, 100.123456)
console.log('✔ Lock cepat <= 15m OK')

console.log('--- TEST 3: Fix tiba setelah minSampleWindowMs dengan akurasi 28m (tidak boleh berputar selamanya) ---')
let clearedWatchId = null
const delayedGoodGeo = {
  getCurrentPosition() {},
  watchPosition(success) {
    setTimeout(() => success({ coords: { latitude: -0.625555, longitude: 100.123999, accuracy: 28 }, timestamp: Date.now() }), 180)
    return 42
  },
  clearWatch(id) { clearedWatchId = id },
}
const delayedRes = await captureAccuratePosition({
  geolocation: delayedGoodGeo,
  isSecureContext: true,
  minSampleWindowMs: 100,
  maxWaitMs: 1200,
})
assert.equal(delayedRes.ok, true)
assert.equal(delayedRes.quality, 'good')
assert.equal(delayedRes.accuracy, 28)
assert.equal(clearedWatchId, 42)
console.log('✔ Delayed fix setelah window selesai tanpa hang OK')

console.log('--- TEST 4: Bacaan basi dilewati & bacaan segar dipilih ---')
const staleThenFreshGeo = {
  getCurrentPosition(success) {
    // Kirim data lama (60 detik lalu) terlebih dahulu
    success({ coords: { latitude: -6.28945, longitude: 106.79234, accuracy: 5 }, timestamp: Date.now() - 60000 })
  },
  watchPosition(success) {
    setTimeout(() => success({ coords: { latitude: -0.624001, longitude: 100.124001, accuracy: 12 }, timestamp: Date.now() }), 40)
    return 7
  },
  clearWatch() {},
}
const freshRes = await captureAccuratePosition({ geolocation: staleThenFreshGeo, isSecureContext: true, maxWaitMs: 1000 })
assert.equal(freshRes.ok, true)
assert.equal(freshRes.latitude, -0.624001)
assert.equal(freshRes.longitude, 100.124001)
console.log('✔ Bacaan basi ditolak, bacaan terkini terkunci OK')

console.log('--- TEST 5: Sinyal kasar IP/cell-tower (>250m) tidak menimpa koordinat diam-diam ---')
const coarseGeo = {
  getCurrentPosition(success) {
    success({ coords: { latitude: -6.2, longitude: 106.8, accuracy: 2400 }, timestamp: Date.now() })
  },
  watchPosition() { return 9 },
  clearWatch() {},
}
const coarseRes = await captureAccuratePosition({
  geolocation: coarseGeo,
  isSecureContext: true,
  minSampleWindowMs: 50,
  maxWaitMs: 200,
})
assert.equal(coarseRes.ok, false)
assert.equal(coarseRes.code, 'COARSE_SIGNAL')
assert.equal(coarseRes.accuracy, 2400)
console.log('✔ Sinyal kasar >250m ditolak otomatis dengan kandidat eksplisit OK')

console.log('--- TEST 6: GPS diam tanpa callback berhenti pada maxWaitMs ---')
const silentGeo = {
  getCurrentPosition() {},
  watchPosition() { return 11 },
  clearWatch() {},
}
const timeoutRes = await captureAccuratePosition({
  geolocation: silentGeo,
  isSecureContext: true,
  minSampleWindowMs: 50,
  maxWaitMs: 180,
})
assert.equal(timeoutRes.ok, false)
assert.equal(timeoutRes.code, 'TIMEOUT')
console.log('✔ GPS diam berhenti bersih pada deadline OK')

console.log('--- TEST 7: Izin ditolak berhenti seketika ---')
const deniedRes = await captureAccuratePosition({
  geolocation: silentGeo,
  isSecureContext: true,
  permissions: { query: async () => ({ state: 'denied' }) },
  maxWaitMs: 5000,
})
assert.equal(deniedRes.ok, false)
assert.equal(deniedRes.code, 'PERMISSION_DENIED')
console.log('✔ Permission denied berhenti seketika OK')

console.log('--- TEST 8: unitToRow / rowToUnit tidak mengubah null/kosong menjadi 0 ---')
const rowNull = unitToRow({ id: 'sd', nama: 'SDIT', latitude: null, longitude: '' })
assert.notEqual(rowNull.latitude, 0)
assert.notEqual(rowNull.longitude, 0)
const hydratedNull = rowToUnit({ id: 'sd', nama: 'SDIT', latitude: null, longitude: '' }, { latitude: -0.625, longitude: 100.123 })
assert.equal(hydratedNull.latitude, -0.625)
assert.equal(hydratedNull.longitude, 100.123)
console.log('✔ Null/empty latitude/longitude aman dari bug Null Island OK')

console.log('--- TEST 9: Verifikasi wiring EditUnitModal ---')
const modalSrc = readFileSync('src/components/EditUnitModal.jsx', 'utf8')
assert.ok(modalSrc.includes('captureAccuratePosition'), 'EditUnitModal harus memakai captureAccuratePosition')
assert.ok(modalSrc.includes('google.com/maps/search/?api=1&query='), 'Google Maps harus membuka pin koordinat tepat')
assert.ok(modalSrc.includes('Gunakan titik (.) untuk desimal'), 'Validasi koma desimal harus aktif')
console.log('✔ Wiring EditUnitModal terverifikasi')

console.log('\nSEMUA PENGUJIAN GPS KOORDINAT SEKOLAH BERHASIL!')
