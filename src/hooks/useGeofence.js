import { useCallback, useEffect, useRef, useState } from 'react'
import { jarakKeUnit, formatMeter, isWithinGeofenceRadius } from '../data/presensiMobile.js'
import { inspectGeolocationSecurity } from '../services/antiFakeGpsService.js'

const SUPPORTS_GPS = typeof navigator !== 'undefined' && 'geolocation' in navigator
const GPS_CACHE_KEY = 'simpres_last_gps_fix'
const GPS_CACHE_TTL_MS = 30 * 1000 // 30 detik validitas cache memori (mencegah perpindahan lokasi lama tanpa jeda)
const MAX_CACHEABLE_ACCURACY_M = 90 // Jangan pernah menyimpan titik kasar cell-tower/IP (>90m) ke cache

// Cache GPS tingkat modul agar perpindahan tab di mobile instan tanpa layar kosong
let cachedGpsFix = null

function getSavedFix() {
  if (
    cachedGpsFix &&
    Date.now() - cachedGpsFix.timestamp < GPS_CACHE_TTL_MS &&
    (!cachedGpsFix.accuracy || cachedGpsFix.accuracy <= MAX_CACHEABLE_ACCURACY_M)
  ) {
    return cachedGpsFix
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(GPS_CACHE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (
          Date.now() - parsed.timestamp < GPS_CACHE_TTL_MS &&
          (!parsed.accuracy || parsed.accuracy <= MAX_CACHEABLE_ACCURACY_M)
        ) {
          cachedGpsFix = parsed
          return parsed
        }
      }
    }
  } catch {
    // Abaikan kesalahan storage
  }
  return null
}

function saveFix(coords, accuracy) {
  const roundedAcc = Number.isFinite(accuracy) ? Math.round(accuracy) : null
  // Jangan timpa cache yang sudah sangat presisi dengan pembacaan fallback jaringan yang lebih kasar
  if (roundedAcc != null && roundedAcc > MAX_CACHEABLE_ACCURACY_M) {
    return
  }
  if (
    cachedGpsFix &&
    Date.now() - cachedGpsFix.timestamp < 12000 &&
    cachedGpsFix.accuracy != null &&
    roundedAcc != null &&
    roundedAcc > cachedGpsFix.accuracy * 2.2
  ) {
    return
  }
  const item = {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: roundedAcc,
    timestamp: Date.now(),
  }
  cachedGpsFix = item
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(GPS_CACHE_KEY, JSON.stringify(item))
    }
  } catch {
    // Abaikan kesalahan storage
  }
}

/**
 * Pre-warm lokasi GPS perangkat di latar belakang saat aplikasi mobile dibuka.
 * Memastikan modul GPS perangkat aktif dan koordinat sudah terkunci sebelum
 * pegawai membuka menu presensi, sehingga presensi dapat berjalan sub-detik.
 */
export function prewarmGeolocation() {
  if (!SUPPORTS_GPS) return
  try {
    navigator.geolocation.getCurrentPosition(
      (hasil) => {
        const sec = inspectGeolocationSecurity(hasil, { strictMode: false })
        if (!sec.isFake) {
          saveFix(
            { latitude: hasil.coords.latitude, longitude: hasil.coords.longitude },
            hasil.coords.accuracy,
          )
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 6000 },
    )
  } catch {
    // Abaikan kegagalan latar belakang
  }
}

/**
 * Pembacaan geolokasi super cepat, presisi, dan aman untuk presensi mobile.
 *
 * Fitur Utama:
 *  1. Inisialisasi instan (< 10ms) dari cache memori aktif (< 30s) agar radar langsung muncul.
 *  2. Single-Stream Reactive `watchPosition` berakurasi tinggi (satelit) tanpa benturan polling `setInterval`.
 *  3. Multi-layer Anti-Fake GPS Security: memeriksa manipulasi mock location, tampering, lonjakan teleportasi,
 *     dan anomali kebekuan koordinat.
 *  4. Tanpa Celah Simulasi: Jika GPS dimatikan, sistem tidak lagi memalsukan jarak dalam radius;
 *     presensi nyata mewajibkan GPS riil yang valid.
 *  5. Indikator Kualitas Akurasi: Mengklasifikasikan presisi sinyal ('sangat_baik', 'baik', 'sedang', 'lemah').
 */
export function useGeofence({ unit, radius, staffId, aktif = true }) {
  const initialFix = getSavedFix()
  const [posisi, setPosisi] = useState(() => (initialFix ? { latitude: initialFix.latitude, longitude: initialFix.longitude } : null))
  const [akurasi, setAkurasi] = useState(() => initialFix?.accuracy ?? null)
  const [accuracyQuality, setAccuracyQuality] = useState(() => (initialFix?.accuracy ? (initialFix.accuracy <= 15 ? 'sangat_baik' : initialFix.accuracy <= 40 ? 'baik' : 'sedang') : 'lemah'))
  const [isFakeGps, setIsFakeGps] = useState(false)
  const [fakeReason, setFakeReason] = useState(null)
  const [errorGps, setErrorGps] = useState(null)
  const [membaca, setMembaca] = useState(false)

  const watchIdRef = useRef(null)
  const lastPos = useRef(initialFix ? { latitude: initialFix.latitude, longitude: initialFix.longitude } : null)
  const lastAccRef = useRef(initialFix?.accuracy ?? null)
  const lastFixTimeRef = useRef(initialFix?.timestamp ?? 0)
  const isMountedRef = useRef(true)

  const handlePositionSuccess = useCallback((hasil) => {
    if (!isMountedRef.current) return

    // Jalankan inspeksi keamanan Anti-Fake GPS
    const sec = inspectGeolocationSecurity(hasil, { strictMode: true })
    if (sec.isFake) {
      setIsFakeGps(true)
      setFakeReason(sec.reason)
      setErrorGps(sec.reason)
      setMembaca(false)
      return
    }

    setIsFakeGps(false)
    setFakeReason(null)

    const baru = { latitude: hasil.coords.latitude, longitude: hasil.coords.longitude }
    const acc = Number.isFinite(hasil.coords.accuracy) ? Math.round(hasil.coords.accuracy) : null
    const nowTs = Date.now()

    // Lindungi posisi satelit presisi (mis. ±12m) agar tidak ditimpa oleh fallback cell-tower/IP kasar (mis. ±350m)
    const prevAcc = lastAccRef.current
    const prevAgeMs = nowTs - (lastFixTimeRef.current || 0)
    if (
      lastPos.current &&
      prevAcc != null &&
      acc != null &&
      prevAgeMs < 20000 &&
      acc > Math.max(80, prevAcc * 2.5)
    ) {
      setMembaca(false)
      return
    }

    // Simpan ke cache modul & localStorage (hanya bila akurasinya layak)
    saveFix(baru, acc)

    // Hysteresis threshold (~1.5 meter) atau ketika akurasi membaik signifikan
    const lama = lastPos.current
    const akurasiMembaik = prevAcc == null || (acc != null && acc < prevAcc)
    const bergerak =
      !lama ||
      akurasiMembaik ||
      Math.abs(baru.latitude - lama.latitude) > 0.000015 ||
      Math.abs(baru.longitude - lama.longitude) > 0.000015

    if (bergerak) {
      lastPos.current = baru
      setPosisi(baru)
    }
    lastAccRef.current = acc
    lastFixTimeRef.current = nowTs
    setAkurasi(acc)
    setAccuracyQuality(sec.quality || 'sedang')
    setErrorGps(null)
    setMembaca(false)
  }, [])

  const handlePositionError = useCallback((salah) => {
    if (!isMountedRef.current) return
    let pesan = 'GPS tidak dapat dibaca'
    if (salah?.code === 1) {
      pesan = 'Izin akses lokasi/GPS belum diberikan pada peramban Anda'
    } else if (salah?.code === 2) {
      pesan = 'Sinyal lokasi/GPS tidak tersedia pada perangkat'
    } else if (salah?.code === 3) {
      pesan = 'Waktu pembacaan GPS habis (sinyal satelit lemah)'
    } else if (salah?.message) {
      pesan = salah.message
    }

    // Jika belum ada koordinat tersimpan sama sekali, catat error
    if (!lastPos.current) {
      setErrorGps(pesan)
    }
    setMembaca(false)
  }, [])

  const ambilPosisi = useCallback((opts = {}) => {
    if (!aktif || !SUPPORTS_GPS) {
      setErrorGps('Perangkat tidak mendukung geolokasi GPS')
      return
    }
    const forceFresh = Boolean(opts && opts.forceFresh !== false)
    setMembaca(true)

    // Pembacaan high-accuracy satelit (maximumAge: 0 saat tombol refresh ditekan agar benar-benar baca satelit baru)
    navigator.geolocation.getCurrentPosition(
      handlePositionSuccess,
      () => {
        // Jika high-accuracy timeout di dalam ruangan, coba fallback jaringan/Wi-Fi
        navigator.geolocation.getCurrentPosition(
          handlePositionSuccess,
          handlePositionError,
          { enableHighAccuracy: false, maximumAge: forceFresh ? 0 : 8000, timeout: 8000 },
        )
      },
      { enableHighAccuracy: true, maximumAge: forceFresh ? 0 : 3000, timeout: 10000 },
    )
  }, [aktif, handlePositionSuccess, handlePositionError])

  useEffect(() => {
    isMountedRef.current = true
    if (!aktif || !SUPPORTS_GPS) {
      setErrorGps('Geolokasi GPS tidak aktif atau tidak didukung')
      return undefined
    }

    ambilPosisi({ forceFresh: false })

    // Gunakan satu stream watchPosition high-accuracy satelit tanpa cache basi
    try {
      if (navigator.geolocation.watchPosition) {
        watchIdRef.current = navigator.geolocation.watchPosition(
          handlePositionSuccess,
          () => {}, // abaikan glitch sesaat pada watch stream
          { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
        )
      }
    } catch {
      // Abaikan jika watchPosition tidak didukung
    }

    return () => {
      isMountedRef.current = false
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current)
        watchIdRef.current = null
      }
      setMembaca(false)
    }
  }, [aktif, ambilPosisi, handlePositionSuccess])

  const latUnit = unit?.latitude != null && unit.latitude !== '' ? Number(unit.latitude) : null
  const lngUnit = unit?.longitude != null && unit.longitude !== '' ? Number(unit.longitude) : null
  const unitParsed = latUnit != null && lngUnit != null ? { ...unit, latitude: latUnit, longitude: lngUnit } : unit

  // Kalkulasi jarak Haversine ke titik lokasi unit
  const jarakGps = posisi && unitParsed?.latitude != null && unitParsed?.longitude != null
    ? jarakKeUnit(posisi, unitParsed)
    : null

  const memakaiGps = jarakGps !== null && !isFakeGps

  // Prioritas radius: radius aturan presensi -> radius unit -> default 50m.
  // Nilai 0/kosong/tidak valid dilewati agar radius tidak pernah menjadi 0 m.
  const effectiveRadius = [radius, unit?.radius].map(Number).find((v) => Number.isFinite(v) && v > 0) ?? 50
  const jarak = memakaiGps ? jarakGps : null

  // Geofence valid jika memakai GPS asli dan berada di dalam batas radius meter
  // (dengan toleransi ketidakpastian akurasi GPS alami perangkat di dalam gedung/ruangan)
  const geofenceWajib = unit?.geofenceActive !== false
  const dalamRadius = !geofenceWajib || (
    memakaiGps &&
    Number.isFinite(jarak) &&
    (akurasi == null || akurasi <= 150) &&
    isWithinGeofenceRadius(jarak, effectiveRadius, akurasi)
  )

  // Referensi terbaru agar pembacaan segar (di luar siklus render) memakai
  // koordinat/radius unit yang sama dengan tampilan, bukan nilai basi.
  const unitRef = useRef({ unit: unitParsed, radius: effectiveRadius, geofenceWajib })
  unitRef.current = { unit: unitParsed, radius: effectiveRadius, geofenceWajib }

  /**
   * Baca GPS segar tepat saat tombol presensi ditekan, lalu hitung ulang jarak &
   * status radius dari bacaan itu. Bila pembacaan gagal/timeout, kembali ke
   * posisi terakhir yang valid. Tidak pernah menggantung (selalu selesai ≤ timeoutMs).
   */
  const bacaPosisiSegar = useCallback((timeoutMs = 8000) => new Promise((resolve) => {
    let selesai = false
    const { unit: u, radius: r } = unitRef.current
    const susun = (pos, acc, fake = false, fakeAlasan = null) => {
      const jrk = pos && u?.latitude != null && u?.longitude != null && !fake ? jarakKeUnit(pos, u) : null
      return {
        posisi: pos,
        akurasi: acc,
        jarak: jrk,
        dalamRadius: Number.isFinite(jrk) && (acc == null || acc <= 150) && isWithinGeofenceRadius(jrk, r, acc),
        isFakeGps: fake,
        fakeReason: fakeAlasan,
        segar: true,
      }
    }
    const akhiri = (hasil) => {
      if (selesai) return
      selesai = true
      clearTimeout(timer)
      resolve(hasil)
    }
    const cadangan = () => susun(lastPos.current, lastAccRef.current)
    const timer = setTimeout(() => akhiri({ ...cadangan(), segar: false }), timeoutMs)

    if (!SUPPORTS_GPS) {
      akhiri({ ...cadangan(), segar: false })
      return
    }
    const sukses = (hasil) => {
      const sec = inspectGeolocationSecurity(hasil, { strictMode: false })
      if (sec.isFake) {
        akhiri(susun(null, null, true, sec.reason))
        return
      }
      const pos = { latitude: hasil.coords.latitude, longitude: hasil.coords.longitude }
      const acc = Number.isFinite(hasil.coords.accuracy) ? Math.round(hasil.coords.accuracy) : null
      handlePositionSuccess(hasil)
      akhiri(susun(pos, acc))
    }
    const gagal = () => akhiri({ ...cadangan(), segar: false })
    try {
      navigator.geolocation.getCurrentPosition(
        sukses,
        () => {
          try {
            navigator.geolocation.getCurrentPosition(
              sukses,
              gagal,
              { enableHighAccuracy: false, maximumAge: 5000, timeout: Math.max(2000, timeoutMs - 3500) },
            )
          } catch {
            gagal()
          }
        },
        { enableHighAccuracy: true, maximumAge: 2000, timeout: Math.max(2500, timeoutMs - 4500) },
      )
    } catch {
      gagal()
    }
  }), [handlePositionSuccess])

  return {
    jarak,
    formatJarak: formatMeter(jarak),
    radius: effectiveRadius,
    dalamRadius,
    bebasRadius: !geofenceWajib,
    lokasiAktif: Boolean(latUnit) && Boolean(lngUnit),
    posisi,
    coords: posisi, // alias untuk kompatibilitas ke fungsi lain
    latitude: posisi?.latitude ?? null,
    longitude: posisi?.longitude ?? null,
    akurasi,
    accuracyQuality,
    isFakeGps,
    fakeReason,
    errorGps,
    membaca,
    sumber: isFakeGps ? 'fake_gps' : memakaiGps ? 'gps' : 'tidak_tersedia',
    koordinatUnit: unitParsed ? { latitude: latUnit, longitude: lngUnit } : null,
    refresh: ambilPosisi,
    bacaPosisiSegar,
  }
}
