/**
 * Utilitas pembacaan titik koordinat GPS terkini & presisi tinggi untuk konfigurasi lokasi sekolah.
 *
 * Menjamin:
 * 1. Tidak pernah berputar selamanya: selalu berhenti paling lambat pada `maxWaitMs`.
 * 2. Menolak bacaan basi (stale cache), koordinat (0, 0), akurasi 0/negatif, dan sinyal mock/Fake GPS.
 * 3. Mengunci bacaan terbaik (akurasi terkecil) dan menolak sinyal kasar IP/cell-tower (> maxAcceptableAccuracyM)
 *    agar koordinat sekolah tidak tertimpa lokasi yang meleset jauh.
 */

export const DEFAULT_TARGET_ACCURACY_M = 15
export const DEFAULT_GOOD_ACCURACY_M = 65
export const DEFAULT_MAX_ACCEPTABLE_ACCURACY_M = 250
export const DEFAULT_MIN_SAMPLE_WINDOW_MS = 3000
export const DEFAULT_MAX_WAIT_MS = 10000
export const MAX_READING_AGE_MS = 30000

/**
 * Validasi satu pembacaan GeolocationPosition.
 * Mengembalikan `{ valid: true, coords }` atau `{ valid: false, isFake, reason }`.
 */
export function validateGpsReading(pos, nowMs = Date.now()) {
  if (!pos || !pos.coords) {
    return { valid: false, isFake: false, reason: 'Data koordinat GPS kosong' }
  }

  if (pos.coords.isMock === true || pos.isMock === true || pos.mocked === true) {
    return {
      valid: false,
      isFake: true,
      reason: 'Sinyal GPS tiruan (Mock Location) terdeteksi. Matikan aplikasi Fake GPS terlebih dahulu.',
    }
  }

  const lat = Number(pos.coords.latitude)
  const lng = Number(pos.coords.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { valid: false, isFake: false, reason: 'Koordinat lintang/bujur tidak valid' }
  }

  if (lat === 0 && lng === 0) {
    return { valid: false, isFake: false, reason: 'Koordinat (0, 0) tidak valid' }
  }

  const rawAcc = pos.coords.accuracy
  const accuracy = rawAcc != null ? Number(rawAcc) : NaN
  if (!Number.isFinite(accuracy) || accuracy <= 0) {
    return {
      valid: false,
      isFake: true,
      reason: 'Nilai akurasi GPS tidak wajar (<= 0 m).',
    }
  }

  const ts = Number(pos.timestamp)
  if (Number.isFinite(ts) && ts > 0 && nowMs - ts > MAX_READING_AGE_MS) {
    return { valid: false, isFake: false, stale: true, reason: 'Pembacaan GPS lama (kedaluwarsa)' }
  }

  return {
    valid: true,
    isFake: false,
    reading: {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      rawLatitude: lat,
      rawLongitude: lng,
      accuracy: Math.round(accuracy),
      timestamp: Number.isFinite(ts) && ts > 0 ? ts : nowMs,
    },
  }
}

function mapGeolocationError(err) {
  if (!err) {
    return { code: 'GPS_ERROR', reason: 'Gagal membaca sinyal GPS perangkat.' }
  }
  if (err.code === 1) {
    return {
      code: 'PERMISSION_DENIED',
      reason: 'Izin akses lokasi/GPS ditolak oleh peramban. Aktifkan izin lokasi di pengaturan situs lalu coba lagi.',
    }
  }
  if (err.code === 2) {
    return {
      code: 'POSITION_UNAVAILABLE',
      reason: 'Sinyal GPS/lokasi tidak tersedia. Pastikan GPS perangkat aktif dan tidak diblokir.',
    }
  }
  if (err.code === 3) {
    return {
      code: 'TIMEOUT',
      reason: 'Waktu pembacaan GPS habis. Dekati area terbuka atau periksa sinyal lokasi perangkat.',
    }
  }
  return {
    code: 'GPS_ERROR',
    reason: err.message || 'Gagal membaca lokasi GPS perangkat.',
  }
}

export function classifyAccuracyQuality(accuracy) {
  if (!Number.isFinite(accuracy)) return 'coarse'
  if (accuracy <= 15) return 'high'
  if (accuracy <= 65) return 'good'
  if (accuracy <= DEFAULT_MAX_ACCEPTABLE_ACCURACY_M) return 'medium'
  return 'coarse'
}

/**
 * Mengambil koordinat GPS terkini yang akurat dengan jaminan batas waktu (`maxWaitMs`)
 * sehingga tidak pernah berputar selamanya.
 */
export async function captureAccuratePosition({
  geolocation = typeof navigator !== 'undefined' ? navigator.geolocation : null,
  isSecureContext = typeof window !== 'undefined' ? window.isSecureContext !== false : true,
  permissions = typeof navigator !== 'undefined' ? navigator.permissions : null,
  onProgress = null,
  targetAccuracyM = DEFAULT_TARGET_ACCURACY_M,
  goodAccuracyM = DEFAULT_GOOD_ACCURACY_M,
  maxAcceptableAccuracyM = DEFAULT_MAX_ACCEPTABLE_ACCURACY_M,
  minSampleWindowMs = DEFAULT_MIN_SAMPLE_WINDOW_MS,
  maxWaitMs = DEFAULT_MAX_WAIT_MS,
  cancelSignal = null,
} = {}) {
  if (!isSecureContext) {
    return {
      ok: false,
      code: 'INSECURE_CONTEXT',
      reason: 'Pembacaan GPS hanya diizinkan pada koneksi HTTPS atau localhost.',
    }
  }

  if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
    return {
      ok: false,
      code: 'UNSUPPORTED',
      reason: 'Perangkat atau peramban Anda tidak mendukung pembacaan GPS.',
    }
  }

  // Cek cepat status izin lokasi agar langsung memberi pesan jika ditolak permanen
  if (permissions && typeof permissions.query === 'function') {
    try {
      const permStatus = await Promise.race([
        permissions.query({ name: 'geolocation' }),
        new Promise((resolve) => setTimeout(() => resolve(null), 400)),
      ])
      if (permStatus?.state === 'denied') {
        return {
          ok: false,
          code: 'PERMISSION_DENIED',
          reason: 'Izin lokasi/GPS diblokir di peramban. Buka ikon gembok di bilah alamat untuk mengizinkan Lokasi.',
        }
      }
    } catch {
      // Abaikan jika browser tidak mendukung permissions.query('geolocation')
    }
  }

  if (cancelSignal?.aborted) {
    return { ok: false, code: 'CANCELLED', reason: 'Pembacaan GPS dibatalkan.' }
  }

  return new Promise((resolve) => {
    const startTime = Date.now()
    let settled = false
    let watchId = null
    let masterTimer = null
    let settleTimer = null
    let fallbackTimer = null

    let bestAccurate = null
    let bestCoarse = null
    let lastError = null

    const cleanup = () => {
      if (watchId != null && typeof geolocation.clearWatch === 'function') {
        try {
          geolocation.clearWatch(watchId)
        } catch {
          /* abaikan */
        }
        watchId = null
      }
      if (masterTimer) {
        clearTimeout(masterTimer)
        masterTimer = null
      }
      if (settleTimer) {
        clearTimeout(settleTimer)
        settleTimer = null
      }
      if (fallbackTimer) {
        clearTimeout(fallbackTimer)
        fallbackTimer = null
      }
      if (cancelSignal && typeof cancelSignal.removeEventListener === 'function') {
        cancelSignal.removeEventListener('abort', handleAbort)
      }
    }

    const finish = (result) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(result)
    }

    const finishWithBest = (timedOut = false) => {
      if (bestAccurate) {
        finish({
          ok: true,
          ...bestAccurate,
          quality: classifyAccuracyQuality(bestAccurate.accuracy),
        })
        return
      }
      if (bestCoarse) {
        finish({
          ok: false,
          code: 'COARSE_SIGNAL',
          accuracy: bestCoarse.accuracy,
          candidate: bestCoarse,
          reason: `Sinyal lokasi terlalu kasar (±${bestCoarse.accuracy}m, kemungkinan estimasi Wi-Fi/ISP bukan GPS satelit). Gunakan perangkat ber-GPS di lokasi sekolah atau pilih titik di Google Maps.`,
        })
        return
      }
      const mapped = mapGeolocationError(lastError || (timedOut ? { code: 3 } : null))
      finish({ ok: false, ...mapped })
    }

    const handleAbort = () => {
      finish({ ok: false, code: 'CANCELLED', reason: 'Pembacaan GPS dibatalkan.' })
    }

    if (cancelSignal && typeof cancelSignal.addEventListener === 'function') {
      cancelSignal.addEventListener('abort', handleAbort, { once: true })
    }

    const handlePos = (pos) => {
      if (settled) return
      const check = validateGpsReading(pos)
      if (!check.valid) {
        if (check.isFake) {
          finish({ ok: false, code: 'MOCK_GPS', reason: check.reason })
        }
        return
      }

      const reading = check.reading
      if (reading.accuracy <= maxAcceptableAccuracyM) {
        const isBetter =
          !bestAccurate ||
          reading.accuracy < bestAccurate.accuracy ||
          (reading.accuracy === bestAccurate.accuracy && reading.timestamp > bestAccurate.timestamp)

        if (isBetter) {
          bestAccurate = reading
          onProgress?.(reading)
        }

        const elapsed = Date.now() - startTime
        if (bestAccurate.accuracy <= targetAccuracyM) {
          finishWithBest()
          return
        }

        if (bestAccurate.accuracy <= goodAccuracyM) {
          if (elapsed >= minSampleWindowMs) {
            finishWithBest()
          } else if (!settleTimer) {
            settleTimer = setTimeout(finishWithBest, Math.max(200, minSampleWindowMs - elapsed))
          }
          return
        }

        // Akurasi sedang (65m - 250m): beri sedikit ruang penyempurnaan lalu kunci agar tidak berputar lama
        if (!settleTimer) {
          const waitMore = Math.max(1200, minSampleWindowMs + 1500 - elapsed)
          settleTimer = setTimeout(finishWithBest, Math.min(waitMore, Math.max(200, maxWaitMs - elapsed - 100)))
        }
      } else {
        const isBetterCoarse = !bestCoarse || reading.accuracy < bestCoarse.accuracy
        if (isBetterCoarse) {
          bestCoarse = reading
        }
      }
    }

    const handleError = (err) => {
      if (settled) return
      lastError = err
      if (err?.code === 1) {
        finish({ ok: false, ...mapGeolocationError(err) })
      }
    }

    // Batas waktu absolut: tidak boleh berputar melebihi maxWaitMs dalam kondisi apa pun
    masterTimer = setTimeout(() => finishWithBest(true), maxWaitMs)

    // 1. Kick-start pembacaan high-accuracy langsung agar respons pertama cepat
    try {
      geolocation.getCurrentPosition(
        handlePos,
        handleError,
        { enableHighAccuracy: true, maximumAge: 0, timeout: Math.max(2500, maxWaitMs - 1000) },
      )
    } catch (err) {
      handleError(err)
    }

    // 2. Pantau stream watchPosition high-accuracy untuk mengunci perbaikan satelit
    if (typeof geolocation.watchPosition === 'function') {
      try {
        watchId = geolocation.watchPosition(
          handlePos,
          handleError,
          { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs },
        )
      } catch (err) {
        handleError(err)
      }
    }

    // 3. Jika sampai setengah waktu belum ada sinyal satelit sama sekali, coba pembacaan standar sebagai pendeteksi sinyal jaringan
    const halfWait = Math.max(1500, Math.floor(maxWaitMs * 0.55))
    fallbackTimer = setTimeout(() => {
      if (settled || bestAccurate) return
      try {
        geolocation.getCurrentPosition(
          handlePos,
          handleError,
          { enableHighAccuracy: false, maximumAge: 0, timeout: Math.max(1500, maxWaitMs - halfWait - 200) },
        )
      } catch {
        /* abaikan */
      }
    }, halfWait)
  })
}
