import Icon from '../../components/Icon.jsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSimPresOptional, selectSelfPresensi, selectUnitById, initialsOf, addActivityLog } from '../../store/simPresStore.jsx'
import { fetchUnitsFromSupabase, fetchGlobalSettingsFromSupabase } from '../../services/unitSettingsSyncService.js'
import { cardQrValue, CARD_QR_PREFIX } from '../../data/employeeCard.js'
import {
  tanggalPanjang, tanggalPendek, jamPendek,
  jamMenitDariDate, cekJendelaPresensi, langkahValidasi, formatMeter,
} from '../../data/presensiMobile.js'
import { calculateAttendanceStatus } from '../../data/jamKerja.js'
import { useGeofence } from '../../hooks/useGeofence.js'
import { useDeviceCamera } from '../../hooks/useDeviceCamera.js'
import { useTrustedClock } from '../../hooks/useTrustedClock.js'
import { extractZonedParts } from '../../services/antiFakeTimeService.js'
import { logSecurityAnomalyToSupabase } from '../../services/attendancePhotoService.js'
import GeofenceCard from '../../components/mobile/GeofenceCard.jsx'
import { SectionTitle, Sensor } from '../../components/mobile/AppShell.jsx'
import ScanFrame from '../../components/mobile/ScanFrame.jsx'
import SuccessSheet from '../../components/mobile/SuccessSheet.jsx'
import ValidationSteps from '../../components/mobile/ValidationSteps.jsx'
import { ErrorState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { FaceEnrollmentModal } from '../../components/mobile/FaceEnrollmentModal.jsx'
import { SwissSegmented } from '../../components/mobile/KonstaBentoPrimitives.jsx'
import {
  getRegisteredFaceData,
  getRegisteredFaceForVerification,
  detectSingleFaceWithLandmarks,
  detectSingleFaceAndDescriptor,
  detectFaceRobustly,
  compareFaceDescriptors,
  verifyFaceAgainstRecord,
  loadFaceApiModels,
  isFaceApiLoaded,
  uploadFaceProofPhoto,
  uploadAttendanceFacePhoto,
  syncAttendanceToSupabase,
} from '../../services/faceRecognitionService.js'

const TABS = [
  { id: 'face', label: 'Presensi Wajah', icon: 'face' },
]

/**
 * Batasi lama tunggu sebuah proses async. Proses yang menggantung (jaringan
 * Supabase, unduh model AI, deteksi wajah) tidak boleh membuat validasi berputar
 * selamanya: setelah `ms` promise ditolak dengan pesan yang bisa ditampilkan.
 */
function withTimeout(promise, ms, pesan) {
  let timer
  const batas = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(pesan)), ms)
  })
  return Promise.race([promise, batas]).finally(() => clearTimeout(timer))
}

/** Tunggu video kamera benar-benar punya frame (readyState >= 2 & ukuran > 0). */
async function tungguVideoSiap(video, ms = 4000) {
  const mulai = Date.now()
  while (Date.now() - mulai < ms) {
    if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) return true
    await new Promise((r) => setTimeout(r, 100))
  }
  return Boolean(video && video.readyState >= 2 && video.videoWidth > 0)
}

function langkahSiaga() {
  return langkahValidasi({ lokasi: null, waktu: null, biometri: null }).map((item) => ({
    ...item,
    status: 'menunggu',
  }))
}

function PresensiHariIniCard({ presensi, zonaWaktu, tanggal }) {
  const { masuk, pulang, statusMasuk, rules, batasMasuk, method, lateMinutes, hari } = presensi

  const baris = (label, waktu, badgeClass, badgeIcon, badgeLabel) => (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex flex-col min-w-0">
        <span className="text-[12px] leading-[16px] font-medium text-slate-500 dark:text-slate-400">{label}</span>
        {waktu ? (
          <span className="font-display-lg-mobile text-[22px] font-bold text-sp-ink dark:text-white leading-[1.15] tracking-[-0.02em] tabular-nums mt-0.5">
            {jamPendek(waktu)} <span className="font-sans text-[12.5px] font-normal text-slate-500 dark:text-slate-400">{zonaWaktu}</span>
          </span>
        ) : (
          <span className="text-[13px] leading-[18px] text-slate-400 dark:text-slate-500 mt-0.5">Belum presensi</span>
        )}
      </div>
      <span className={`px-3 py-1 rounded-full text-[11.5px] leading-[16px] font-medium flex items-center gap-1 shrink-0 ${badgeClass}`}>
        <Icon name={badgeIcon} className="text-[13px] shrink-0" />
        <span>{badgeLabel}</span>
      </span>
    </div>
  )

  return (
    <section className="sp-card p-4 flex flex-col gap-3">
      <div className="sp-card-head">
        <span className="font-headline-sm text-[16px] leading-[22px] text-sp-ink dark:text-white font-semibold tracking-[-0.015em] truncate">
          Presensi Hari Ini
        </span>
        <span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 font-medium shrink-0">
          {tanggalPendek(tanggal)}
        </span>
      </div>

      {baris(
        'Jam Masuk',
        masuk,
        masuk
          ? (lateMinutes > 0
            ? 'bg-status-warning-soft text-status-warning-bright border border-status-warning-border font-semibold'
            : 'bg-status-success-soft text-status-success-text border border-status-success-border font-semibold')
          : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border border-[var(--sp-min-line)]',
        masuk ? (lateMinutes > 0 ? 'schedule' : 'task_alt') : 'hourglass_empty',
        masuk ? statusMasuk : 'Belum Masuk',
      )}

      <div className="sp-divider" />

      {baris(
        'Jam Pulang',
        pulang,
        pulang
          ? 'bg-status-success-soft text-status-success-text border border-status-success-border font-semibold'
          : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border border-[var(--sp-min-line)]',
        pulang ? 'task_alt' : 'hourglass_empty',
        pulang ? 'Sudah Absen' : (rules.pulangBebas ? 'Bebas' : `Menunggu ${rules.jamPulang}`),
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <div className="sp-subtle-tile p-3 flex flex-col gap-0.5 min-w-0">
          <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 font-normal">Hari kerja</span>
          <span className="text-[13px] leading-[18px] text-sp-ink dark:text-white font-medium truncate">{hari}</span>
        </div>
        <div className="sp-subtle-tile p-3 flex flex-col gap-0.5 min-w-0">
          <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 font-normal">Jam kerja</span>
          <span className="text-[13px] leading-[18px] text-sp-ink dark:text-white font-medium tabular-nums truncate">
            {rules.jamKerja}
          </span>
        </div>
      </div>

      <div className="p-3 rounded-2xl bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] flex items-start gap-2.5 text-primary">
        <Icon name="info" className="text-[16px] shrink-0 mt-0.5" />
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[12.5px] font-medium leading-[18px]">
            Batas presensi: {batasMasuk} {zonaWaktu}
          </span>
          <span className="text-[12px] opacity-85 leading-[17px]">
            Masuk tepat pada batas atau sebelumnya berstatus Tepat Waktu; setelahnya Terlambat.
          </span>
        </div>
      </div>

      <p className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400">
        Jam kerja {rules.hari} {rules.jamKerja} {zonaWaktu}
        {method ? ` • metode ${method}` : ''}
      </p>
    </section>
  )
}

/**
 * Halaman presensi mobile. Tombol "Ambil Presensi Sekarang" menjalankan
 * rangkaian validasi berurutan — lokasi (geofence), waktu (jam kerja global hari
 * ini), lalu biometrik (wajah atau QR kartu ID) — dan baru menulis ke store
 * bila semuanya lolos, sehingga angka di Monitoring Presensi dan Rekap tetap
 * berasal dari satu sumber data yang sama.
 */
function MobilePresensiPage() {
  // Varian opsional: store yang belum siap berarti "sedang memuat", bukan
  // render gagal. useSimPres() melempar error dan itu akan mengunci seluruh
  // modul mobile lewat pagar kesalahan.
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const navigate = useNavigate()
  // Mode bisa dibuka lewat tautan (?mode=barcode) supaya quick menu atau
  // pemindaian di pintu gerbang bisa langsung masuk ke mode yang benar.
  const [searchParams, setSearchParams] = useSearchParams()
  const presensi = state ? selectSelfPresensi(state) : null
  const staff = presensi?.staff
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const rules = presensi?.rules

  const [mode, setMode] = useState(() => 'face')
  const [facing, setFacing] = useState('user')
  const zonaWaktuAktif = state?.settings?.zonaWaktu || 'WIB'
  const trustedClock = useTrustedClock({ zonaWaktu: zonaWaktuAktif })
  const now = trustedClock.now
  const [langkah, setLangkah] = useState(langkahSiaga)
  const [statusPenutup, setStatusPenutup] = useState('siaga')
  const [pesanPenutup, setPesanPenutup] = useState('')
  const [qrTerbaca, setQrTerbaca] = useState(null)
  const [kodeManual, setKodeManual] = useState('')
  const [pesanKode, setPesanKode] = useState('')
  const [sheetTerbuka, setSheetTerbuka] = useState(false)
  const [hasilSimpan, setHasilSimpan] = useState(null)
  const timerRef = useRef(null)
  const loggedTamperKeyRef = useRef(null)

  // State Face Recognition
  const [modalDaftarWajah, setModalDaftarWajah] = useState(() => searchParams.get('enroll') === '1')
  const [isModelLoaded, setIsModelLoaded] = useState(() => isFaceApiLoaded())
  const [registeredFace, setRegisteredFace] = useState(() => (staff ? getRegisteredFaceData(staff) : null))
  const [faceDetectedLive, setFaceDetectedLive] = useState(false)
  const [focusingLive, setFocusingLive] = useState(false)
  const [faceStatus, setFaceStatus] = useState('idle')
  const [faceConfidence, setFaceConfidence] = useState(null)

  const geofence = useGeofence({ unit, radius: rules?.radius, staffId: staff?.id })
  // Kamera hanya hidup selama halaman ini dipakai; berpindah tab mematikan
  // stream supaya kamera perangkat tidak menyala di latar belakang.
  const kamera = useDeviceCamera({ facingMode: facing, aktif: true, onQrValue: setQrTerbaca })

  // Buka modal pendaftaran otomatis jika diarahkan dari Profil (?enroll=1)
  useEffect(() => {
    if (searchParams.get('enroll') === '1') {
      setMode('face')
      setModalDaftarWajah(true)
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('enroll')
      setSearchParams(nextParams, { replace: true })
    }
  }, [searchParams, setSearchParams])

  // Preload model Face-api di latar belakang sejak halaman pertama kali dibuka
  useEffect(() => {
    let isMounted = true
    loadFaceApiModels()
      .then(() => {
        if (isMounted) setIsModelLoaded(true)
      })
      .catch((err) => {
        console.warn('Background face-api model preload failed:', err)
      })
    return () => {
      isMounted = false
    }
  }, [])

  // Tutup celah Mode Pesawat: bersihkan sisa antrian offline lama jika pernah ada
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem('simpres.offlineQueue')
      }
    } catch {
      /* abaikan */
    }
  }, [])

  // Catat anomali manipulasi waktu / zona waktu ke Log Aktivitas (maks 1x per insiden di sesi ini)
  useEffect(() => {
    if (!trustedClock.isTampered || !staff || !dispatch || !state) return
    const key = `${staff.id}:${trustedClock.tamperCode}`
    if (loggedTamperKeyRef.current === key) return
    loggedTamperKeyRef.current = key

    const desc = `Percobaan presensi dengan jam/zona waktu tidak valid (${trustedClock.tamperCode}): ${trustedClock.tamperReason}`
    addActivityLog(
      dispatch,
      state,
      'Keamanan Waktu',
      `Pegawai • ${staff.name} (NIY ${staff.niy})`,
      desc,
      staff.name,
      staff.role,
      staff.unitId,
    )
    logSecurityAnomalyToSupabase({
      staff,
      unitId: staff.unitId,
      action: 'Keamanan Waktu',
      target: `Pegawai • ${staff.name} (NIY ${staff.niy})`,
      desc,
    })
  }, [trustedClock.isTampered, trustedClock.tamperCode, trustedClock.tamperReason, staff, dispatch, state])

  // Selalu baca koordinat & radius unit terbaru dari Supabase (otoritatif lintas perangkat)
  // dengan fallback localStorage agar mobile tidak pernah memakai koordinat lama yang tersimpan.
  useEffect(() => {
    if (!dispatch) return undefined
    let active = true
    try {
      const raw = window.localStorage.getItem('simpres.units')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0) {
          dispatch({ type: 'SYNC_STORAGE_UNITS', payload: parsed })
        }
      }
    } catch {
      /* abaikan */
    }

    Promise.all([fetchUnitsFromSupabase(), fetchGlobalSettingsFromSupabase()])
      .then(([remoteUnits, remoteSettings]) => {
        if (!active) return
        if (remoteSettings) {
          dispatch({ type: 'HYDRATE_SETTINGS_REMOTE', payload: remoteSettings })
        }
        if (Array.isArray(remoteUnits) && remoteUnits.length > 0) {
          dispatch({ type: 'HYDRATE_UNITS_REMOTE', payload: remoteUnits })
        }
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [dispatch])

  // Selaraskan data wajah terdaftar saat data staff diperbarui di store.
  // Coba ambil dari Supabase terlebih dahulu, fallback ke localStorage.
  useEffect(() => {
    if (!staff) return
    let mounted = true
    const sync = async () => {
      // Sumber data biometrik: Supabase (otoritatif, lintas perangkat) dengan
      // fallback ke localStorage/store.
      const supabaseData = await getRegisteredFaceForVerification(staff)
      if (!mounted) return
      setRegisteredFace(supabaseData || getRegisteredFaceData(staff))
    }
    sync()
    return () => { mounted = false }
  }, [staff])

  // Ganti mode (wajah <-> barcode) mengembalikan langkah ke keadaan semula dan
  // membersihkan QR yang tertangkap, supaya tidak dipakai ulang untuk mode lain.
  useEffect(() => {
    setLangkah(langkahSiaga)
    setStatusPenutup('siaga')
    setPesanPenutup('')
    setQrTerbaca(null)
    setKodeManual('')
    setPesanKode('')
    setFaceStatus('idle')
    setFaceConfidence(null)
    setFaceDetectedLive(false)
  }, [mode])

  // Deteksi wajah live pada kamera saat mode face aktif dengan penstabil (hysteresis)
  // Menampilkan jeda fokus 1-2 detik terlebih dahulu agar viewfinder kamera terasa instan tanpa freeze
  useEffect(() => {
    if (mode !== 'face' || !kamera.aktif) {
      setFaceDetectedLive(false)
      setFocusingLive(false)
      return undefined
    }

    let cancelled = false
    let isDetecting = false
    let missCount = 0
    let rafId = null

    // Berikan efek UI 'Sedang memfokuskan...' selama 1.5 detik saat kamera pertama bermain
    setFocusingLive(true)

    const startTimer = setTimeout(() => {
      if (cancelled) return
      setFocusingLive(false)

      // Loop deteksi face-api.js di dalam loop requestAnimationFrame
      const tick = async () => {
        if (cancelled) return

        const video = kamera.videoRef?.current
        if (video && video.readyState >= 2 && !isDetecting) {
          isDetecting = true
          try {
            const res = await detectSingleFaceWithLandmarks(video, { inputSize: 320, scoreThreshold: 0.35 })
            if (!cancelled) {
              if (res?.detected) {
                missCount = 0
                setFaceDetectedLive(true)
              } else {
                missCount += 1
                // Menghindari kedipan (flickering): hanya ubah status jika 2 frame berturut-turut tidak ada wajah
                if (missCount >= 2) {
                  setFaceDetectedLive(false)
                }
              }
            }
          } catch {
            // Frame skip
          } finally {
            isDetecting = false
          }
        }

        if (!cancelled) {
          rafId = requestAnimationFrame(tick)
        }
      }

      rafId = requestAnimationFrame(tick)
    }, 1500)

    return () => {
      cancelled = true
      clearTimeout(startTimer)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [mode, kamera.aktif, kamera.videoRef])

  const qrMilikSaya = useMemo(() => (staff ? cardQrValue(staff) : ''), [staff])
  // Inisial untuk placeholder bingkai kamera ketika kamera tidak menyala.
  const initialsFor = useMemo(() => initialsOf(staff?.name), [staff])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading Presensi" detail="Mengambil aturan jam kerja hari ini…" />
      </div>
    )
  }

  if (!presensi || !staff || !rules) {
    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="Akun ini tidak terikat pada data pegawai, jadi presensi pribadi tidak tersedia."
          onCoba={() => navigate('/mobile/profil')}
        />
      </div>
    )
  }

  const zonaWaktu = rules.zonaWaktu
  const qrValid = Boolean(qrTerbaca && qrTerbaca === qrMilikSaya)
  const qrMilikOrangLain = Boolean(qrTerbaca && !qrValid)
  const pemindaiNyata = Boolean(kamera.aktif && kamera.supportsDetector)
  const busy = statusPenutup === 'jalan' || statusPenutup === 'simpan'

  const koordinatTeks = unit?.latitude
    ? `${Number(unit.latitude).toFixed(5)}, ${Number(unit.longitude).toFixed(5)}`
    : 'Koordinat belum diatur'

  function validasiLokasi(snapshot = null) {
    const geofenceWajib = rules.lokasiAktif && unit?.geofenceActive !== false
    if (!geofenceWajib) {
      return {
        ok: true,
        dalam: true,
        dalamRadius: true,
        detail: 'Validasi radius dinonaktifkan oleh administrator unit',
      }
    }

    // Pembacaan GPS segar saat tombol ditekan diutamakan; bila tidak ada,
    // pakai keadaan terakhir dari hook geofence.
    const g = snapshot && (snapshot.posisi || snapshot.isFakeGps)
      ? snapshot
      : {
          posisi: geofence.posisi,
          akurasi: geofence.akurasi,
          jarak: geofence.jarak,
          radius: geofence.radius,
          dalamRadius: geofence.dalamRadius,
          isFakeGps: geofence.isFakeGps,
          fakeReason: geofence.fakeReason,
        }
    const radiusAktif = Number.isFinite(Number(g.radius)) && Number(g.radius) > 0
      ? Number(g.radius)
      : geofence.radius

    // 1. Cek Fake GPS / Mock Location
    if (g.isFakeGps) {
      return {
        ok: false,
        dalam: false,
        dalamRadius: false,
        detail: `Fake GPS Terdeteksi: ${g.fakeReason || 'Aplikasi pemalsu lokasi aktif'}. Matikan aplikasi untuk presensi.`,
      }
    }

    // 2. Cek apakah GPS aktif & ada koordinat
    if (!g.posisi) {
      return {
        ok: false,
        dalam: false,
        dalamRadius: false,
        detail: geofence.errorGps || 'GPS tidak aktif. Mohon aktifkan izin lokasi/GPS pada perangkat Anda.',
      }
    }

    // 3. Titik presensi unit wajib sudah diatur
    if (g.jarak == null) {
      return {
        ok: false,
        dalam: false,
        dalamRadius: false,
        detail: 'Koordinat titik presensi unit belum diatur oleh administrator',
      }
    }

    // 4. Cek batas toleransi akurasi GPS (jika > 150m, sinyal satelit belum terkunci)
    if (g.akurasi != null && g.akurasi > 150) {
      return {
        ok: false,
        dalam: false,
        dalamRadius: false,
        detail: `Akurasi sinyal GPS lemah (±${g.akurasi}m). Mohon dekati area terbuka agar terkunci satelit.`,
      }
    }

    // 5. Cek radius
    if (!g.dalamRadius) {
      return {
        ok: false,
        dalam: false,
        dalamRadius: false,
        detail: `${formatMeter(g.jarak)} dari titik presensi (di luar batas radius ${radiusAktif} m, GPS ±${g.akurasi ?? '-'}m)`,
      }
    }

    return {
      ok: true,
      dalam: true,
      dalamRadius: true,
      detail: `${formatMeter(g.jarak)} dari titik presensi (radius ${radiusAktif} m, GPS ±${g.akurasi ?? '-'}m)`,
    }
  }

  function validasiWaktu(saatPresensi, timeVerify) {
    if (!timeVerify?.ok) {
      return {
        ok: false,
        lateMinutes: 0,
        detail: timeVerify?.reason || 'Verifikasi waktu server gagal. Pastikan jam & zona waktu perangkat otomatis dan internet aktif.',
      }
    }
    const zoned = timeVerify.zoned || extractZonedParts(saatPresensi.getTime(), zonaWaktu)
    const jendela = cekJendelaPresensi(zoned.menitSekarang, rules)
    // Status & keterlambatan menit dihitung satu-satunya fungsi penentuan status,
    // yang sama dipakai monitoring, rekap, dan laporan PDF.
    const hasil = calculateAttendanceStatus(saatPresensi, zoned.jamPendek, { unitId: staff?.unitId, settings: state?.settings })
    const lateMinutes = hasil.lateMinutes
    return {
      ok: !jendela.terlaluAwal && !jendela.lewatJamPulang,
      lateMinutes,
      detail: jendela.terlaluAwal
        ? `Terlalu awal — presensi ${rules.hari} dibuka pukul ${rules.jamMasuk} ${zonaWaktu}`
        : jendela.lewatJamPulang
          ? `Jam kerja hari ini sudah selesai ${rules.jamPulang} ${zonaWaktu}`
          : lateMinutes > 0
            ? `${hasil.label} dari batas ${rules.jamMasuk} ${zonaWaktu}`
            : `Tepat waktu (Server ${zonaWaktu}) — batas ${rules.jamMasuk} ${zonaWaktu}`,
    }
  }

  function validasiBiometri() {
    if (mode === 'barcode') {
      // Pemindai nyata hanya ada bila kamera menyala dan peramban mendukung
      // BarcodeDetector. Tanpa itu, kartu dikenali lewat simulator — dan
      // statusnya ditulis terang di detail, bukan disamarkan jadi succeeded.
      if (qrValid) {
        return { ok: true, icon: 'qr_code_scanner', judul: 'Validasi Barcode', detail: `Kartu ID ${staff.niy} dikenali` }
      }
      if (qrMilikOrangLain) {
        return {
          ok: false,
          icon: 'qr_code_scanner',
          judul: 'Validasi Barcode',
          detail: `QR ${qrTerbaca} bukan kartu ID Anda`,
        }
      }
      if (pemindaiNyata) {
        return {
          ok: false,
          icon: 'qr_code_scanner',
          judul: 'Validasi Barcode',
          detail: 'Belum ada QR kartu ID yang terbaca — arahkan kamera ke kartu',
        }
      }
      return {
        ok: false,
        icon: 'qr_code_scanner',
        judul: 'Validasi Barcode',
        detail: 'Browser ini belum mendukung pemindaian QR otomatis (BarcodeDetector). Gunakan Face Recognition atau browser Chrome/Edge.',
      }
    }

    // Mode Face Recognition:
    const faceData = registeredFace || getRegisteredFaceData(staff)
    if (!faceData?.descriptor) {
      return {
        ok: false,
        icon: 'face',
        judul: 'Validasi Wajah',
        detail: 'Wajah belum terdaftar. Silakan lakukan pendaftaran wajah terlebih dahulu.',
      }
    }

    // Catatan penting: skor kecocokan HANYA boleh berasal dari perbandingan
    // descriptor yang benar-benar dijalankan terhadap kamera. Tidak ada nilai
    // cadangan sintetis di sini — bila kamera atau AI tidak dapat dipakai,
    // validasi wajib gagal, bukan lolos tanpa pemeriksaan wajah.
    return {
      ok: false,
      icon: 'face',
      judul: 'Validasi Wajah',
      detail: 'Wajah belum dicocokkan. Arahkan wajah ke kamera lalu tekan tombol presensi.',
    }
  }

  async function jalankanPresensi() {
    if (busy) return
    try {
      await jalankanPresensiInti()
    } catch (err) {
      // Jaring pengaman: kegagalan tak terduga tidak boleh meninggalkan
      // validasi berputar selamanya.
      console.error('Presensi gagal diproses:', err)
      setLangkah((prev) => prev.map((item) => (item.status === 'berjalan' ? { ...item, status: 'gagal' } : item)))
      setStatusPenutup('gagal')
      setPesanPenutup(`Presensi gagal diproses: ${err?.message || 'terjadi kesalahan tak terduga'}. Silakan coba lagi.`)
    }
  }

  async function jalankanPresensiInti() {
    setStatusPenutup('jalan')
    setPesanPenutup('Memverifikasi waktu resmi server & membaca lokasi GPS...')

    // Waktu server dan GPS segar dibaca bersamaan agar tidak saling menunggu.
    const [timeVerify, gpsSegar] = await Promise.all([
      trustedClock.verifyNow({ gpsPosition: geofence.posisi }),
      geofence.bacaPosisiSegar(8000),
    ])
    if (!timeVerify.ok || !timeVerify.serverNowMs) {
      const hasilLokasiGagal = validasiLokasi(gpsSegar)
      const daftarGagal = langkahValidasi({
        lokasi: hasilLokasiGagal,
        waktu: { ok: false, detail: timeVerify.reason },
        biometri: { ok: false, icon: mode === 'face' ? 'face' : 'qr_code_scanner', judul: mode === 'face' ? 'Validasi Wajah' : 'Validasi Barcode', detail: 'Dibatalkan karena validasi waktu server gagal' },
      })
      setLangkah(daftarGagal.map((item) => ({ ...item, status: item.key === 'waktu' ? 'gagal' : 'menunggu' })))
      setStatusPenutup('gagal')
      setPesanPenutup(`Validasi Waktu gagal — ${timeVerify.reason} Presensi tidak disimpan.`)
      return
    }

    const saatPresensi = new Date(timeVerify.serverNowMs)
    const serverZoned = timeVerify.zoned || extractZonedParts(timeVerify.serverNowMs, zonaWaktu)
    const jamMasukServer = serverZoned.jamDetik
    const tanggalServerISO = serverZoned.tanggalISO

    const hasilWaktu = validasiWaktu(saatPresensi, timeVerify)
    const hasilLokasi = validasiLokasi(gpsSegar)

    let hasilBiometri = validasiBiometri()

    // Jika mode Face Recognition: wajib ada descriptor terdaftar DAN kamera
    // aktif, lalu deskriptor wajah live dibandingkan dengan data biometrik.
    if (mode === 'face') {
      // Sumber descriptor: Supabase (otoritatif, lintas perangkat) dengan
      // fallback ke localStorage/store.
      let curRegistered = null
      try {
        curRegistered = await withTimeout(
          getRegisteredFaceForVerification(staff),
          6000,
          'Server data wajah tidak merespons',
        )
      } catch {
        // diabaikan: dilanjutkan ke fallback lokal
      }
      if (!curRegistered?.descriptor) {
        curRegistered = getRegisteredFaceData(staff)
      }

      if (!curRegistered?.descriptor) {
        setStatusPenutup('gagal')
        setPesanPenutup('Wajah belum terdaftar. Silakan daftarkan wajah Anda terlebih dahulu melalui tombol "Daftarkan Wajah Sekarang".')
        setModalDaftarWajah(true)
        return
      }

      const video = kamera.videoRef?.current
      if (!kamera.aktif || !video) {
        // Tanpa kamera tidak ada dasar untuk menyatakan wajah cocok, jadi
        // validasi biometrik gagal (tidak boleh lolos diam-diam).
        setStatusPenutup('gagal')
        setPesanPenutup('Kamera tidak aktif sehingga wajah tidak dapat diverifikasi. Aktifkan kamera, atau pilih mode QR / Barcode.')
        return
      }

      setStatusPenutup('jalan')
      setPesanPenutup('Mencocokkan wajah dengan AI Face-api.js...')
      try {
        const videoSiap = await tungguVideoSiap(video, 4000)
        if (!videoSiap) {
          throw new Error('Kamera belum menampilkan gambar. Tunggu sebentar lalu coba lagi')
        }
        // Model AI wajib siap; unduhan model dibatasi agar tidak menggantung.
        await withTimeout(loadFaceApiModels(), 20000, 'Model pengenalan wajah belum selesai dimuat. Periksa koneksi internet')
        const det = await withTimeout(
          detectFaceRobustly(video),
          15000,
          'Deteksi wajah terlalu lama',
        )
        if (det.detected && det.descriptor) {
          let finalComp = await verifyFaceAgainstRecord(det.descriptor, curRegistered)
          if (!finalComp.match) {
            // Retry 1x dengan frame segar + threshold toleran (pencahayaan redup/ekspresi)
            const retryDet = await withTimeout(
              detectFaceRobustly(video, { maxRetries: 1, retryDelayMs: 120 }),
              10000,
              'Deteksi wajah ulang terlalu lama',
            ).catch(() => null)
            const liveSet = [det.descriptor, retryDet?.descriptor].filter(Boolean)
            const retry = await verifyFaceAgainstRecord(liveSet, curRegistered, 0.62)
            if (retry.match || retry.distance < finalComp.distance) {
              finalComp = retry
            }
          }
          const comp = finalComp
          if (finalComp.match) {
            setFaceStatus('matched')
            setFaceConfidence(finalComp.confidence)
            hasilBiometri = {
              ok: true,
              icon: 'face',
              judul: 'Validasi Wajah',
              detail: `Wajah cocok ${finalComp.confidence}% dengan data biometrik ${staff.niy} (${staff.name})`,
            }
            // Upload foto bukti presensi datang hanya jika lokasi & waktu juga lolos
            if (hasilLokasi.ok && hasilWaktu.ok) {
              uploadAttendanceFacePhoto({
                staff,
                unitId: unit?.id || staff.unitId,
                type: 'masuk',
                imageSource: video,
                detectionBox: det.box,
                date: saatPresensi,
              })
                .then((uploadRes) => {
                  if (uploadRes?.url) {
                    console.info('[FaceRec] Foto bukti presensi masuk terupload ke unit bucket:', uploadRes.bucket, uploadRes.url)
                    syncAttendanceToSupabase({
                      staff,
                      unitId: unit?.id || staff.unitId,
                      tanggal: saatPresensi,
                      zonaWaktu,
                      jamMasuk: jamMasukServer,
                      presensiId: `${staff.id}-${tanggalServerISO}`,
                      status: hasilWaktu.lateMinutes > 0 ? 'Terlambat' : 'Tepat Waktu',
                      lateMinutes: hasilWaktu.lateMinutes || 0,
                      method: 'Face Recognition',
                      faceSnapshotUrl: uploadRes.url,
                      faceConfidence: finalComp.confidence,
                      photoBucket: uploadRes.bucket,
                      coordinates: {
                        latitude: gpsSegar?.posisi?.latitude ?? geofence.posisi?.latitude ?? geofence.latitude,
                        longitude: gpsSegar?.posisi?.longitude ?? geofence.posisi?.longitude ?? geofence.longitude,
                        distance: gpsSegar?.jarak ?? geofence.jarak,
                        outsideRadius: !(gpsSegar?.dalamRadius ?? geofence.dalamRadius),
                        accuracy: gpsSegar?.akurasi ?? geofence.akurasi,
                        isMockDetected: Boolean(gpsSegar?.isFakeGps ?? geofence.isFakeGps),
                      },
                    })
                  }
                })
                .catch((err) => {
                  console.warn('[FaceRec] Upload foto bukti presensi masuk gagal (non-fatal):', err)
                })
            }
          } else {
            setFaceStatus('mismatched')
            setFaceConfidence(comp.confidence)
            hasilBiometri = {
              ok: false,
              icon: 'face',
              judul: 'Akses Ditolak/Wajah Tidak Cocok',
              detail: `Wajah di depan kamera tidak cocok dengan pemilik akun (${staff.name} - NIY ${staff.niy}). Jarak Euclidean ${comp.distance}.`,
            }
          }
        } else {
          setFaceStatus('idle')
          hasilBiometri = {
            ok: false,
            icon: 'face',
            judul: 'Validasi Wajah',
            detail: 'Tidak ada wajah terdeteksi dalam kamera. Posisikan wajah tepat di depan kamera.',
          }
        }
      } catch (err) {
        // Error inferensi bukan berarti wajah cocok — validasi wajib gagal.
        console.warn('Deteksi real-time error:', err)
        setFaceStatus('idle')
        hasilBiometri = {
          ok: false,
          icon: 'face',
          judul: 'Validasi Wajah',
          detail: `Pencocokan wajah gagal: ${err?.message || 'terjadi kesalahan pada modul AI pengenalan wajah'}.`,
        }
      }
    }

    const daftar = langkahValidasi({
      lokasi: hasilLokasi,
      waktu: hasilWaktu,
      biometri: hasilBiometri,
    })
    const gagal = daftar.find((item) => !item.ok)

    setStatusPenutup('jalan')
    setPesanPenutup('')
    setLangkah(daftar.map((item) => ({ ...item, status: 'menunggu' })))

    let index = 0
    const tick = () => {
      if (index >= daftar.length) {
        // Langkah terakhir masih berstatus 'berjalan' pada tick sebelumnya; tetapkan
        // hasil akhir semua langkah supaya tidak ada ikon yang berputar selamanya.
        setLangkah(daftar.map((item) => ({ ...item, status: item.ok ? 'berhasil' : 'gagal' })))
        if (gagal) {
          setStatusPenutup('gagal')
          if (gagal.judul === 'Akses Ditolak/Wajah Tidak Cocok' || (mode === 'face' && gagal.key === 'biometri')) {
            setPesanPenutup(`Akses Ditolak/Wajah Tidak Cocok — ${gagal.detail}`)
          } else {
            setPesanPenutup(`${gagal.judul} gagal — ${gagal.detail}. Presensi tidak disimpan.`)
          }
          return
        }
        setStatusPenutup('simpan')
        setPesanPenutup('Semua validasi lolos, menyimpan presensi...')
        timerRef.current = setTimeout(() => {
          const methodName = mode === 'face' ? 'Face Recognition' : 'QR Code'
          const payload = {
            id: staff.id,
            masuk: jamMasukServer,
            tanggal: tanggalServerISO,
            method: methodName,
          }
          if (mode !== 'face') {
            syncAttendanceToSupabase({
              staff,
              unitId: unit?.id || staff.unitId,
              tanggal: saatPresensi,
              zonaWaktu,
              jamMasuk: jamMasukServer,
              presensiId: `${staff.id}-${tanggalServerISO}`,
              status: hasilWaktu.lateMinutes > 0 ? 'Terlambat' : 'Tepat Waktu',
              lateMinutes: hasilWaktu.lateMinutes || 0,
              method: methodName,
              coordinates: {
                latitude: gpsSegar?.posisi?.latitude ?? geofence.posisi?.latitude ?? geofence.latitude,
                longitude: gpsSegar?.posisi?.longitude ?? geofence.posisi?.longitude ?? geofence.longitude,
                distance: gpsSegar?.jarak ?? geofence.jarak,
                outsideRadius: !(gpsSegar?.dalamRadius ?? geofence.dalamRadius),
                accuracy: gpsSegar?.akurasi ?? geofence.akurasi,
                isMockDetected: Boolean(gpsSegar?.isFakeGps ?? geofence.isFakeGps),
              },
            })
          }
          dispatch({ type: 'CHECK_IN', payload })
          setHasilSimpan({
            judul: 'Presensi Berhasil',
            detail: hasilWaktu.lateMinutes > 0
              ? `Tercatat ${hasilWaktu.detail}. Keterlambatan tetap tercatat pada rekap.`
              : 'Kehadiran Anda sudah tercatat pada data presensi.',
            jam: jamMasukServer,
            method: methodName,
            lateMinutes: hasilWaktu.lateMinutes,
          })
          setSheetTerbuka(true)
          setStatusPenutup('berhasil')
          setPesanPenutup(
            hasilWaktu.lateMinutes > 0
              ? `Presensi tersimpan pukul ${jamMasukServer} ${zonaWaktu}, tercatat terlambat ${hasilWaktu.lateMinutes} menit.`
              : `Presensi tersimpan pukul ${jamMasukServer} ${zonaWaktu}.`,
          )
        }, 700)
        return
      }
      const aktif = index
      index += 1
      setLangkah(
        daftar.map((item, i) => ({
          ...item,
          status: i < aktif ? (item.ok ? 'berhasil' : 'gagal') : i === aktif ? 'berjalan' : 'menunggu',
        })),
      )
      timerRef.current = setTimeout(tick, 700)
    }

    timerRef.current = setTimeout(tick, 450)
  }

  async function jalankanPresensiPulang() {
    if (busy) return
    try {
      await jalankanPresensiPulangInti()
    } catch (err) {
      console.error('Absen pulang gagal diproses:', err)
      setStatusPenutup('gagal')
      setPesanPenutup(`Absen pulang gagal diproses: ${err?.message || 'terjadi kesalahan tak terduga'}. Silakan coba lagi.`)
      setSheetTerbuka(true)
    }
  }

  async function jalankanPresensiPulangInti() {
    setStatusPenutup('jalan')
    setPesanPenutup('Memverifikasi waktu resmi server...')

    const timeVerify = await trustedClock.verifyNow({ gpsPosition: geofence.posisi })
    if (!timeVerify.ok || !timeVerify.serverNowMs) {
      setStatusPenutup('gagal')
      setPesanPenutup(`${timeVerify.reason} Absen pulang tidak disimpan.`)
      setSheetTerbuka(true)
      return
    }

    const saatPresensi = new Date(timeVerify.serverNowMs)
    const serverZoned = timeVerify.zoned || extractZonedParts(timeVerify.serverNowMs, zonaWaktu)
    const jamPulangServer = serverZoned.jamDetik
    const tanggalServerISO = serverZoned.tanggalISO

    setPesanPenutup('Membaca lokasi GPS...')
    const gpsSegarPulang = await geofence.bacaPosisiSegar(8000)
    const hasilLokasi = validasiLokasi(gpsSegarPulang)
    if (!hasilLokasi.ok) {
      setStatusPenutup('gagal')
      setPesanPenutup(`${hasilLokasi.detail}. Absen pulang tidak disimpan.`)
      setSheetTerbuka(true)
      return
    }

    // Jendela pulang dihitung dari waktu resmi server WIB (bukan jam perangkat)
    const batasPulangMenit = rules.batasPulangMenit ?? presensi.jamPulangMenit ?? 15 * 60
    const jendelaPulangTerbuka = rules.pulangBebas || serverZoned.menitSekarang >= batasPulangMenit - 60

    if (!jendelaPulangTerbuka) {
      setStatusPenutup('gagal')
      setPesanPenutup(`Jam pulang belum terbuka (waktu server ${serverZoned.jamPendek} ${zonaWaktu}). Absen pulang tidak disimpan.`)
      setSheetTerbuka(true)
      return
    }

    // Absen pulang pada mode wajah juga wajib mencocokkan wajah dengan data
    // biometrik terdaftar — sama seperti absen masuk. Tanpa ini, metode
    // "Face Recognition" pada catatan pulang tidak memiliki dasar.
    let faceBoxPulang = null
    let faceConfidencePulang = null
    if (mode === 'face') {
      let curRegistered = null
      try {
        curRegistered = await withTimeout(
          getRegisteredFaceForVerification(staff),
          6000,
          'Server data wajah tidak merespons',
        )
      } catch {
        // diabaikan: dilanjutkan ke fallback lokal
      }
      if (!curRegistered?.descriptor) {
        curRegistered = getRegisteredFaceData(staff)
      }

      if (!curRegistered?.descriptor) {
        setStatusPenutup('gagal')
        setPesanPenutup('Wajah belum terdaftar, sehingga absen pulang tidak dapat diverifikasi.')
        setSheetTerbuka(true)
        return
      }

      const videoPulang = kamera.videoRef?.current
      if (!kamera.aktif || !videoPulang) {
        setStatusPenutup('gagal')
        setPesanPenutup('Kamera tidak aktif sehingga wajah tidak dapat diverifikasi. Aktifkan kamera, atau pilih mode QR / Barcode.')
        setSheetTerbuka(true)
        return
      }

      try {
        if (!(await tungguVideoSiap(videoPulang, 4000))) {
          throw new Error('Kamera belum menampilkan gambar. Tunggu sebentar lalu coba lagi')
        }
        await withTimeout(loadFaceApiModels(), 20000, 'Model pengenalan wajah belum selesai dimuat. Periksa koneksi internet')
        const det = await withTimeout(detectFaceRobustly(videoPulang), 15000, 'Deteksi wajah terlalu lama')
        if (!det.detected || !det.descriptor) {
          setFaceStatus('idle')
          setStatusPenutup('gagal')
          setPesanPenutup('Tidak ada wajah terdeteksi dalam kamera. Absen pulang tidak disimpan.')
          setSheetTerbuka(true)
          return
        }
        let finalComp = await verifyFaceAgainstRecord(det.descriptor, curRegistered)
        if (!finalComp.match) {
          const retryDet = await detectFaceRobustly(videoPulang, { maxRetries: 1, retryDelayMs: 120 })
          const liveSet = [det.descriptor, retryDet?.descriptor].filter(Boolean)
          const retry = await verifyFaceAgainstRecord(liveSet, curRegistered, 0.62)
          if (retry.match || retry.distance < finalComp.distance) {
            finalComp = retry
          }
        }
        const comp = finalComp
        if (!finalComp.match) {
          setFaceStatus('mismatched')
          setFaceConfidence(comp.confidence)
          setStatusPenutup('gagal')
          setPesanPenutup(`Akses Ditolak/Wajah Tidak Cocok — wajah di depan kamera tidak cocok dengan ${staff.name} (NIY ${staff.niy}). Absen pulang tidak disimpan.`)
          setSheetTerbuka(true)
          return
        }
        setFaceStatus('matched')
        setFaceConfidence(finalComp.confidence)
        faceBoxPulang = det.box
        faceConfidencePulang = finalComp.confidence
      } catch (err) {
        console.warn('[FaceRec] Verifikasi wajah (pulang) gagal:', err)
        setStatusPenutup('gagal')
        setPesanPenutup(`Pencocokan wajah gagal: ${err?.message || 'terjadi kesalahan pada modul AI pengenalan wajah'}.`)
        setSheetTerbuka(true)
        return
      }
    }

    setStatusPenutup('berhasil')
    setPesanPenutup(`Absen pulang tersimpan pukul ${jamPulangServer} ${zonaWaktu}.`)

    const presensiId = `${staff.id}-${tanggalServerISO}`
    const coordinates = {
      latitude: gpsSegarPulang?.posisi?.latitude ?? geofence.posisi?.latitude ?? geofence.latitude,
      longitude: gpsSegarPulang?.posisi?.longitude ?? geofence.posisi?.longitude ?? geofence.longitude,
      distance: gpsSegarPulang?.jarak ?? geofence.jarak,
      outsideRadius: !(gpsSegarPulang?.dalamRadius ?? geofence.dalamRadius),
      accuracy: gpsSegarPulang?.akurasi ?? geofence.akurasi,
      isMockDetected: Boolean(gpsSegarPulang?.isFakeGps ?? geofence.isFakeGps),
    }

    // Upload foto scan wajah presensi pulang jika mode face & kamera aktif
    let faceSnapshotPulangUrl = null
    let photoBucketPulang = null
    if (mode === 'face' && kamera.videoRef?.current) {
      try {
        const uploadRes = await uploadAttendanceFacePhoto({
          staff,
          unitId: unit?.id || staff.unitId,
          type: 'pulang',
          imageSource: kamera.videoRef.current,
          detectionBox: faceBoxPulang,
          date: saatPresensi,
        })

        if (uploadRes?.url) {
          faceSnapshotPulangUrl = uploadRes.url
          photoBucketPulang = uploadRes.bucket || null
          console.info('[FaceRec] Foto bukti presensi pulang terupload ke unit bucket:', uploadRes.bucket, uploadRes.url)
          await syncAttendanceToSupabase({
            staff,
            unitId: unit?.id || staff.unitId,
            tanggal: saatPresensi,
            zonaWaktu,
            jamPulang: jamPulangServer,
            presensiId,
            method: 'Face Recognition',
            faceSnapshotPulangUrl: uploadRes.url,
            faceConfidence: faceConfidencePulang,
            photoBucket: uploadRes.bucket,
            coordinates,
          })
        } else {
          // Fallback: simpan tanpa foto jika upload gagal
          await syncAttendanceToSupabase({
            staff,
            unitId: unit?.id || staff.unitId,
            tanggal: saatPresensi,
            zonaWaktu,
            jamPulang: jamPulangServer,
            presensiId,
            method: 'Face Recognition',
            faceConfidence: faceConfidencePulang,
            coordinates,
          })
        }
      } catch (err) {
        console.warn('[FaceRec] Upload foto bukti presensi pulang gagal:', err)
        // Tetap simpan presensi meski foto gagal
        await syncAttendanceToSupabase({
          staff,
          unitId: unit?.id || staff.unitId,
          tanggal: saatPresensi,
          zonaWaktu,
          jamPulang: jamPulangServer,
          presensiId,
          method: 'Face Recognition',
          faceConfidence: faceConfidencePulang,
          coordinates,
        })
      }
    } else {
      // Sinkronisasi record presensi pulang ke Supabase (mode barcode/manual)
      await syncAttendanceToSupabase({
        staff,
        unitId: unit?.id || staff.unitId,
        tanggal: saatPresensi,
        zonaWaktu,
        jamPulang: jamPulangServer,
        presensiId,
        method: mode === 'face' ? 'Face Recognition' : 'QR Code',
        coordinates,
      })
    }

    // Simpan ke store lokal
    dispatch({
      type: 'CHECK_OUT',
      payload: {
        id: staff.id,
        pulang: jamPulangServer,
        tanggal: tanggalServerISO,
        method: mode === 'face' ? 'Face Recognition' : 'QR Code',
        ...(faceSnapshotPulangUrl ? { faceSnapshotPulangUrl } : {}),
        ...(faceConfidencePulang != null ? { faceConfidence: faceConfidencePulang } : {}),
        ...(photoBucketPulang ? { photoBucket: photoBucketPulang } : {}),
      },
    })

    setHasilSimpan({
      judul: 'Absen Pulang Tercatat',
      detail: presensi.statusPulang?.keterangan || 'Kehadiran hari ini sudah lengkap.',
      jam: jamPulangServer,
      method: mode === 'face' ? 'Face Recognition' : 'QR Code',
      lateMinutes: 0,
    })
    setSheetTerbuka(true)
  }

  // Fallback barcode: kode kartu ID diketik manual, lalu dicocokkan dengan QR
  // yang terpasang pada kartu (cardQrValue) — tetap satu sumber kebenaran.
  function verifikasiKodeManual(event) {
    event.preventDefault()
    const kode = kodeManual.trim().toUpperCase()
    if (!kode) {
      setPesanKode(`Masukkan kode pada kartu ID, contoh ${CARD_QR_PREFIX}NIY.`)
      return
    }
    const kodeLengkap = kode.startsWith(CARD_QR_PREFIX) ? kode : `${CARD_QR_PREFIX}${kode}`
    if (kodeLengkap === qrMilikSaya.toUpperCase()) {
      setQrTerbaca(qrMilikSaya)
      setPesanKode('')
      setKodeManual('')
      return
    }
    setPesanKode(`Kode ${kode} tidak cocok dengan kartu ID Anda (${qrMilikSaya}).`)
  }

  const belumTerdaftarWajah = mode === 'face' && !registeredFace
  const belumMasuk = !presensi.sudahMasuk
  const belumPulang = !presensi.sudahPulang
  // Jumat tidak punya batas minimal jam pulang, jadi tombol pulang terbuka begitu
  // presensi masuk tercatat. Hari lain baru terbuka 1 jam sebelum jam pulang.
  const batasPulangMenit = rules.batasPulangMenit ?? presensi.jamPulangMenit ?? 15 * 60
  const jendelaPulangTerbuka = rules.pulangBebas
    || jamMenitDariDate(now, zonaWaktu) >= batasPulangMenit - 60
  const geofenceOk = !rules.lokasiAktif || unit?.geofenceActive === false || (!geofence.isFakeGps && geofence.dalamRadius)
  const waktuKeamananOk = !trustedClock.isTampered && !trustedClock.isOffline && trustedClock.isSynced

  // Tombol presensi utama hanya muncul saat wajah sudah terdaftar. Kalau belum
  // terdaftar, tombol "Daftarkan Wajah Sekarang" di banner (baris di atas) sudah
  // cukup — tidak perlu tombol duplikat di area aksi utama.
  const labelTombolAksi = trustedClock.isTampered
    ? 'Presensi Diblokir (Jam/Zona Tidak Valid)'
    : trustedClock.isOffline
      ? 'Presensi Butuh Koneksi Server'
      : !trustedClock.isSynced
        ? 'Menghubungkan Waktu Server...'
        : belumMasuk
          ? busy ? 'Memproses...' : 'Ambil Presensi Sekarang'
          : belumPulang
            ? jendelaPulangTerbuka ? 'Absen Pulang Sekarang' : 'Menunggu Jam Pulang'
            : 'Presensi Hari Ini Selesai'
  const tombolAksiDisabled = busy || !waktuKeamananOk || (!belumTerdaftarWajah && (!belumPulang || (!belumMasuk && !jendelaPulangTerbuka) || !geofenceOk))
  const onTombolAksi = belumMasuk ? jalankanPresensi : jalankanPresensiPulang

  return (
    <div className="sp-page pb-2">
      {/* 1. HEADER */}
      <section className="sp-page-container pt-4 pb-3">
        <div className="flex items-end justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <h1 className="font-display-lg-mobile text-[30px] text-sp-ink dark:text-white font-bold tracking-[-0.03em] leading-[36px]">Presensi</h1>
            <span className="text-[12.5px] text-slate-500 dark:text-slate-400 font-normal leading-[18px] truncate mt-0.5">{tanggalPanjang(now, zonaWaktu)}</span>
          </div>
          <span className="px-3 py-1 rounded-full bg-[var(--sp-surface,#ffffff)] dark:bg-card border border-[var(--sp-min-line)] text-[12px] leading-[16px] font-medium text-primary tabular-nums shrink-0">
            {rules.jamKerja} {zonaWaktu}
          </span>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        {/* 2. JAM DIGITAL + STATUS PRESENSI (Biru (#101F6A) + Putih (#FFFFFF) Focal Card) */}
        <section className="sp-hero-card sp-rise">
          <div className="relative z-[1] flex flex-col gap-3">
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-[12px] leading-[16px] font-medium text-white/80 flex items-center gap-1.5">
                  <span>Waktu server resmi ({zonaWaktu})</span>
                  {trustedClock.isSynced && !trustedClock.isTampered && !trustedClock.isOffline && (
                    <Icon name="verified" className="text-[13px] text-emerald-300" />
                  )}
                </span>
                <span className="font-display-lg text-[40px] leading-[1.05] text-white font-bold tracking-[-0.03em] tabular-nums mt-1.5">
                  {trustedClock.zoned.jamDetik}
                </span>
              </div>
              <span
                className={`px-3 py-1.5 rounded-full text-[11.5px] leading-[16px] font-medium flex items-center gap-1.5 shrink-0 ${
                  presensi.sudahMasuk
                    ? 'bg-status-success-soft text-status-success-text'
                    : 'bg-white/15 text-white border border-white/20'
                }`}
              >
                <Icon name={presensi.sudahMasuk ? (presensi.lateMinutes > 0 ? 'schedule' : 'task_alt') : 'hourglass_empty'} className="text-[14px]" />
                {presensi.sudahMasuk ? presensi.statusMasuk : `Batas ${presensi.batasMasuk}`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-[14px] bg-white/10 border border-white/15 px-3.5 py-2.5 min-w-0">
              <span className="flex items-center gap-2 text-[12.5px] leading-[18px] text-white/90 font-normal truncate">
                <Icon name="schedule" className="text-[14px] text-white/85 shrink-0" />
                <span>Jam Kerja {rules.hari}</span>
              </span>
              <span className="text-[12.5px] leading-[18px] font-medium text-white tabular-nums shrink-0">{rules.jamKerja}</span>
            </div>
          </div>
        </section>

        {/* Peringatan Keamanan Waktu / Manipulasi Jam & Zona Waktu */}
        {trustedClock.isTampered && (
          <div className="sp-card p-4 flex flex-col gap-2.5 bg-status-danger-soft border border-status-danger-border text-status-danger-bright">
            <div className="flex items-start gap-2.5">
              <span className="w-9 h-9 rounded-full bg-white/80 dark:bg-card text-status-danger-text flex items-center justify-center shrink-0">
                <Icon name="gpp_maybe" className="text-[19px]" />
              </span>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-headline-sm text-[13.5px] font-bold leading-snug">
                  Manipulasi Waktu / Zona Waktu Terdeteksi
                </span>
                <span className="font-body-sm text-[12px] leading-relaxed mt-0.5 opacity-95">
                  {trustedClock.tamperReason}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => trustedClock.syncNow({ force: true })}
              disabled={trustedClock.isSyncing}
              className="sp-btn self-start px-3.5 py-1.5 rounded-full bg-white dark:bg-card text-status-danger-bright border border-status-danger-border text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="refresh" className={`text-[14px] ${trustedClock.isSyncing ? 'animate-spin' : ''}`} />
              <span>{trustedClock.isSyncing ? 'Memeriksa...' : 'Periksa Ulang Waktu Server'}</span>
            </button>
          </div>
        )}

        {/* Peringatan Koneksi Server / Mode Pesawat */}
        {!trustedClock.isTampered && trustedClock.isOffline && (
          <div className="sp-card p-4 flex flex-col gap-2.5 bg-status-warning-soft border border-status-warning-border text-status-warning-bright">
            <div className="flex items-start gap-2.5">
              <span className="w-9 h-9 rounded-full bg-white/80 dark:bg-card text-status-warning-text flex items-center justify-center shrink-0">
                <Icon name="wifi_off" className="text-[19px]" />
              </span>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-headline-sm text-[13.5px] font-bold leading-snug">
                  Koneksi Server Waktu Terputus
                </span>
                <span className="font-body-sm text-[12px] leading-relaxed mt-0.5 opacity-90">
                  Presensi wajib terhubung internet untuk memverifikasi waktu resmi server (mode offline tidak diizinkan).
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => trustedClock.syncNow({ force: true })}
              disabled={trustedClock.isSyncing}
              className="sp-btn self-start px-3.5 py-1.5 rounded-full bg-white dark:bg-card text-status-warning-bright border border-status-warning-border text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="refresh" className={`text-[14px] ${trustedClock.isSyncing ? 'animate-spin' : ''}`} />
              <span>{trustedClock.isSyncing ? 'Menghubungkan...' : 'Hubungkan Ulang'}</span>
            </button>
          </div>
        )}

        {/* 3. STATUS SENSOR (Soft Ice-Blue Bento) */}
        <section className="sp-card sp-bento-ice p-4 flex flex-col gap-3 sp-rise">
          <SectionTitle ikon="sensors" judul="Status Sensor" />
          <div className="grid grid-cols-3 gap-2">
            <Sensor
              ikon="gps_fixed"
              label="Lokasi"
              nilai={
                unit?.geofenceActive === false || !rules.lokasiAktif
                  ? 'Bebas Radius'
                  : geofence.dalamRadius
                    ? 'Dalam radius'
                    : 'Di luar radius'
              }
              tone={
                unit?.geofenceActive === false || !rules.lokasiAktif || geofence.dalamRadius
                  ? 'baik'
                  : 'lambat'
              }
            />
            <Sensor
              ikon="schedule"
              label="Waktu"
              nilai={
                trustedClock.isTampered
                  ? 'Manipulasi!'
                  : trustedClock.isOffline
                    ? 'Offline'
                    : !trustedClock.isSynced
                      ? 'Sinkronisasi...'
                      : presensi.sudahMasuk
                        ? presensi.statusMasuk
                        : `Batas ${presensi.batasMasuk}`
              }
              tone={
                trustedClock.isTampered || trustedClock.isOffline
                  ? 'lambat'
                  : presensi.sudahMasuk
                    ? (presensi.lateMinutes > 0 ? 'lambat' : 'baik')
                    : 'netral'
              }
            />
            <Sensor
              ikon={kamera.aktif ? 'videocam' : 'videocam_off'}
              label="Kamera"
              nilai={kamera.aktif ? 'Aktif' : kamera.status === 'meminta' ? 'Meminta izin' : 'Nonaktif'}
              tone={kamera.aktif ? 'baik' : 'netral'}
            />
          </div>
        </section>

        {/* 4. Geofencing */}
        <div className="sp-rise sp-rise-1">
          <GeofenceCard
            geofence={geofence}
            namaTitik={`${unit?.nama || 'Unit'} - Gerbang Utama`}
            koordinatTeks={koordinatTeks}
          />
        </div>

        {/* 5. PILIHAN MODE + AREA KAMERA */}
        <div className="flex flex-col gap-3 sp-rise sp-rise-2">
          {kamera.status === 'ditolak' && (
            <ErrorState
              ikon="no_photography"
              judul="Kamera tidak dapat diakses"
              detail={`${kamera.error || 'Izin kamera ditolak.'} Presensi barcode memakai input kode manual.`}
              onCoba={kamera.restart}
            />
          )}

          {/* Konsta Segmented Control */}
          <SwissSegmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'face', label: 'Wajah', icon: 'face_retouch_natural' },
              { value: 'barcode', label: 'QR / Barcode', icon: 'qr_code_scanner' },
            ]}
          />

          <div className="w-full">
            <ScanFrame
              mode={mode}
              facing={facing}
              onGantiKamera={() => setFacing((v) => (v === 'user' ? 'environment' : 'user'))}
              videoRef={kamera.videoRef}
              cameraAktif={kamera.aktif}
              cameraStatus={kamera.status}
              cameraError={kamera.error}
              supportsDetector={kamera.supportsDetector}
              initials={initialsFor}
              qrValue={qrMilikSaya}
              qrTerbaca={qrValid}
              captured={statusPenutup === 'berhasil'}
              verifying={busy}
              faceStatus={faceStatus}
              faceDetected={faceDetectedLive}
              faceConfidence={faceConfidence}
              focusing={focusingLive}
            />
          </div>
        </div>

        {/* Banner Pendaftaran Wajah */}
        {mode === 'face' && !registeredFace && (
          <div className="sp-card p-4 flex flex-col gap-3 bg-status-warning-soft border-status-warning-border">
            <div className="flex items-start gap-2.5">
              <span className="w-9 h-9 rounded-[12px] bg-[var(--sp-surface,#ffffff)]/90 dark:bg-card text-status-warning-text flex items-center justify-center shrink-0">
                <Icon name="scan_face" className="text-[18px]" />
              </span>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-status-warning-bright">Wajah Belum Terdaftar</span>
                <span className="text-[12.5px] leading-[18px] text-status-warning-bright/85 mt-0.5">
                  Daftarkan wajah Anda terlebih dahulu untuk verifikasi biometrik saat presensi.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setModalDaftarWajah(true)}
              disabled={!isModelLoaded}
              className={`sp-btn w-full py-3 px-4 text-[13px] leading-[18px] font-medium rounded-full flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                isModelLoaded
                  ? 'bg-[var(--sp-min-navy)] text-white cursor-pointer border border-transparent dark:border-primary/40'
                  : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border border-[var(--sp-min-line)] cursor-not-allowed'
              }`}
            >
              <Icon
                name={isModelLoaded ? 'add_a_photo' : 'hourglass_top'}
                className={`text-[16px] ${!isModelLoaded ? 'animate-spin' : ''}`}
              />
              <span>{isModelLoaded ? 'Daftarkan Wajah Sekarang' : 'Memuat Model AI Wajah...'}</span>
            </button>
          </div>
        )}

        {mode === 'face' && registeredFace && (
          <div className="sp-card p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {registeredFace.photo ? (
                <img src={registeredFace.photo} alt="Wajah" className="w-10 h-10 rounded-[12px] object-cover border border-[var(--sp-min-line)] shrink-0" />
              ) : (
                <span className="w-10 h-10 rounded-[12px] bg-status-success-soft text-status-success-text flex items-center justify-center shrink-0">
                  <Icon name="face" className="text-[20px]" />
                </span>
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-[13px] leading-[18px] font-medium text-sp-ink dark:text-white flex items-center gap-1">
                  <Icon name="verified" className="text-status-success-text text-[14px]" />
                  Wajah Terdaftar
                </span>
                <span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 truncate">
                  Biometrik 128-d siap dicocokkan
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setModalDaftarWajah(true)}
              disabled={!isModelLoaded}
              className={`px-3.5 py-1.5 rounded-full text-[12px] leading-[16px] font-medium shrink-0 transition-all border ${
                isModelLoaded
                  ? 'text-sp-ink dark:text-white bg-[var(--sp-min-muted)] border-[var(--sp-min-line)] cursor-pointer'
                  : 'text-slate-400 bg-[var(--sp-min-muted)] border-[var(--sp-min-line)] cursor-not-allowed opacity-75'
              }`}
            >
              {isModelLoaded ? 'Perbarui' : 'Memuat AI...'}
            </button>
          </div>
        )}

        {/* Fallback input manual barcode */}
        {mode === 'barcode' && !qrValid && (
          <form onSubmit={verifikasiKodeManual} className="sp-card p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white">Kode Kartu ID</span>
              <span className="font-mono text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 shrink-0">{CARD_QR_PREFIX}</span>
            </div>
            <div className="flex gap-2">
              <input
                value={kodeManual}
                onChange={(e) => setKodeManual(e.target.value)}
                placeholder="NIY"
                inputMode="numeric"
                aria-label="Kode kartu ID"
                className="sp-field flex-1 py-2.5 bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] rounded-full text-[13px] text-sp-ink dark:text-white outline-none focus:border-primary"
              />
              <button
                type="submit"
                className="sp-btn shrink-0 px-5 py-2.5 bg-[var(--sp-min-navy)] text-white rounded-full text-[13px] leading-[18px] font-medium active:scale-[0.98] transition-transform"
              >
                Verifikasi
              </button>
            </div>
            {pesanKode ? (
              <p className="text-[12px] leading-[16px] text-status-danger-text">{pesanKode}</p>
            ) : (
              <p className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400">
                Dipakai saat kamera tidak dapat membaca QR. Kode di atas bisa disalin dari kartu ID fisik.
              </p>
            )}
          </form>
        )}

        {mode === 'barcode' && qrMilikOrangLain && (
          <p className="rounded-2xl bg-status-danger-soft text-status-danger-bright border border-status-danger-border px-3.5 py-3 text-[12.5px] leading-[18px] flex items-start gap-2">
            <Icon name="error" className="text-[16px] mt-0.5 shrink-0" />
            <span>
              QR yang terbaca ({qrTerbaca}) bukan kartu ID Anda ({CARD_QR_PREFIX}
              {staff.niy}).
            </span>
          </p>
        )}

        {/* 6. Tombol aksi presensi utama — Pil Biru (#101F6A) + Putih (#FFFFFF) */}
        <div className="flex flex-col gap-2">
          {!belumTerdaftarWajah && (
            <button
              type="button"
              onClick={onTombolAksi}
              disabled={tombolAksiDisabled}
              className={`sp-btn w-full py-3.5 px-5 rounded-full text-[13px] leading-[18px] font-semibold flex items-center justify-between gap-2 transition-all active:scale-[0.99] disabled:opacity-50 disabled:active:scale-100 ${
                !belumMasuk && !belumPulang
                  ? 'bg-status-success text-white'
                  : 'bg-[var(--sp-min-navy)] text-white shadow-[0_10px_24px_-6px_rgba(16,31,106,0.4)]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  name={busy ? 'progress_activity' : belumMasuk ? 'check_circle' : belumPulang ? 'logout' : 'task_alt'}
                  className={`text-[19px] shrink-0 ${busy ? 'animate-spin' : ''}`}
                />
                <span className="truncate leading-[1.2]">{labelTombolAksi}</span>
              </span>
              <span className="w-7 h-7 rounded-full bg-white sp-preserve-white text-[var(--primary-solid)] flex items-center justify-center shrink-0">
                <Icon name="chevron_right" className="text-[16px]" />
              </span>
            </button>
          )}
          {trustedClock.isTampered && (
            <p className="text-center font-body-sm text-[12px] text-status-danger-text leading-snug px-1">
              Presensi diblokir: atur Tanggal &amp; Waktu Otomatis serta zona waktu {zonaWaktu} di perangkat Anda.
            </p>
          )}
          {!trustedClock.isTampered && !geofenceOk && (
            <p className="text-center font-body-sm text-[12px] text-status-danger-text leading-snug px-1">
              {rules.lokasiAktif
                ? 'Presensi hanya bisa diambil di dalam radius titik lokasi sekolah.'
                : 'Presensi sedang dinonaktifkan oleh administrator unit.'}
            </p>
          )}
          {belumMasuk && geofenceOk && !busy && (
            <p className="text-center font-body-sm text-[11.5px] text-slate-500 dark:text-slate-400 leading-snug px-1">
              Hari kerja {rules.hari}: batas presensi masuk {rules.jamMasuk} {zonaWaktu}, jam pulang {rules.jamKerja.split(' - ')[1]} {zonaWaktu}.
            </p>
          )}
        </div>

        <ValidationSteps langkah={langkah} statusPenutup={statusPenutup} pesanPenutup={pesanPenutup} />

        <PresensiHariIniCard presensi={presensi} zonaWaktu={zonaWaktu} tanggal={now} />
      </div>

      <SuccessSheet
        terbuka={sheetTerbuka}
        judul={hasilSimpan?.judul || 'Presensi Berhasil'}
        detail={hasilSimpan?.detail}
        baris={[
          { label: 'Waktu tercatat', nilai: `${hasilSimpan?.jam || '-'} ${zonaWaktu}` },
          { label: 'Metode', nilai: hasilSimpan?.method || '-' },
          {
            label: 'Status',
            nilai: hasilSimpan?.lateMinutes > 0 ? `Terlambat ${hasilSimpan.lateMinutes} menit` : 'Tepat waktu',
          },
          { label: 'Lokasi', nilai: unit?.nama || '-' },
        ]}
        onTutup={() => setSheetTerbuka(false)}
        onRiwayat={() => navigate('/mobile/riwayat')}
      />

      <FaceEnrollmentModal
        terbuka={modalDaftarWajah}
        isModelLoaded={isModelLoaded}
        onTutup={() => setModalDaftarWajah(false)}
        staff={staff}
        videoRef={kamera.videoRef}
        cameraAktif={kamera.aktif}
        stream={kamera.stream}
        onRestartCamera={kamera.restart}
        onSukses={(rec) => {
          setRegisteredFace(rec)
          dispatch({
            type: 'REGISTER_FACE',
            payload: {
              staffId: staff.id,
              niy: staff.niy,
              descriptor: rec.descriptor,
              descriptors: rec.descriptors,
              photo: rec.photo,
              registeredAt: rec.registeredAt,
            },
          })
          setFaceStatus('idle')
          setStatusPenutup('siaga')
          setPesanPenutup('')
        }}
      />
    </div>
  )
}

export default MobilePresensiPage
