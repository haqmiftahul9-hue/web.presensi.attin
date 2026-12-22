import { useEffect, useState } from 'react'
import { useSimPres } from '../store/simPresStore.jsx'
import { cardQrValue, CARD_QR_PREFIX, initialsForCard } from '../data/employeeCard.js'
import { calculateAttendanceStatus } from '../data/jamKerja.js'
import { useDeviceCamera } from '../hooks/useDeviceCamera.js'
import {
  uploadAttendanceFacePhoto,
  syncAttendanceToSupabase,
  logSecurityAnomalyToSupabase,
} from '../services/attendancePhotoService.js'
import { verifyServerTimeStrict, extractZonedParts } from '../services/antiFakeTimeService.js'
import {
  loadFaceApiModels,
  isFaceApiLoaded,
  detectSingleFaceAndDescriptor,
  detectFaceRobustly,
  compareFaceDescriptors,
  verifyFaceAgainstRecord,
  getRegisteredFaceForVerification,
  getRegisteredFaceData,
} from '../services/faceRecognitionService.js'

function resolveStaff(state, code) {
  const trimmed = String(code || '').trim().toUpperCase()
  if (!trimmed) return null
  const full = trimmed.startsWith(CARD_QR_PREFIX) ? trimmed : `${CARD_QR_PREFIX}${trimmed}`
  return state.staff.find((s) => {
    const qr = String(cardQrValue(s) || '').toUpperCase()
    return (
      qr === full ||
      String(s.niy || '').toUpperCase() === trimmed ||
      String(s.id) === trimmed
    )
  }) || null
}

function AdminPresensiScanPage() {
  const { state, dispatch } = useSimPres()
  const [code, setCode] = useState('')
  const [staff, setStaff] = useState(null)
  const [pesan, setPesan] = useState('')
  const [busy, setBusy] = useState(false)
  const [facing, setFacing] = useState('environment')
  const [verifikasiMode, setVerifikasiMode] = useState('qr') // 'qr' | 'face'
  const [facePhotoUrl, setFacePhotoUrl] = useState(null)
  const [modelSiap, setModelSiap] = useState(() => isFaceApiLoaded())
  const [faceConfidence, setFaceConfidence] = useState(null)

  // Preload model Face-api di latar belakang supaya mode "Wajah" bisa dipakai
  // tanpa menunggu saat operator memindai kartu.
  useEffect(() => {
    let aktif = true
    if (!isFaceApiLoaded()) {
      loadFaceApiModels()
        .then(() => { if (aktif) setModelSiap(true) })
        .catch((err) => console.warn('[AdminKiosk] Gagal memuat model Face-api:', err))
    }
    return () => { aktif = false }
  }, [])

  const unitId = state?.currentUser?.unitId || 'sd'
  const unit = state?.units?.find((u) => u.id === unitId) || null

  const kamera = useDeviceCamera({
    facingMode: facing,
    aktif: true,
    onQrValue: (value) => {
      const cleaned = String(value || '').replace(/^(SIMPEG-|SIMPRESPEG-)/i, '').trim()
      setCode(cleaned)
      const found = resolveStaff(state, cleaned)
      if (found) {
        setStaff(found)
        setPesan('')
      } else {
        setStaff(null)
        setPesan('QR tidak dikenali. Pastikan kartu ID pegawai valid.')
      }
    },
  })

  const handleCari = (e) => {
    e?.preventDefault?.()
    const found = resolveStaff(state, code)
    if (!found) {
      setStaff(null)
      setPesan('Kode tidak ditemukan. Pastikan kode sesuai kartu ID pegawai.')
      return
    }
    setStaff(found)
    setPesan('')
  }

  // Validasi geofence: cek apakah koordinat terakhir dalam radius unit
  const cekGeofence = (koordinat) => {
    if (!unit || !unit.latitude || !unit.longitude) return { ok: true, detail: 'Koordinat unit belum diatur, dilewati.' }
    if (!koordinat || !koordinat.latitude || !koordinat.longitude) return { ok: false, detail: 'Koordinat GPS tidak tersedia.' }
    const R = 6371000
    const dLat = ((koordinat.latitude - unit.latitude) * Math.PI) / 180
    const dLon = ((koordinat.longitude - unit.longitude) * Math.PI) / 180
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((unit.latitude * Math.PI) / 180) *
        Math.cos((koordinat.latitude * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    const jarak = R * c
    const radius = unit.radius ?? unit.radius_meter ?? 50
    return {
      ok: jarak <= radius,
      detail: `Jarak ${jarak.toFixed(0)} m dari titik presensi (radius ${radius} m)`,
      jarak,
    }
  }

  const handlePresensi = async (tipe) => {
    if (!staff || busy) return
    setBusy(true)
    try {
      const zonaWaktu = state?.settings?.zonaWaktu || 'WIB'
      const timeVerify = await verifyServerTimeStrict({ zonaWaktu })
      if (!timeVerify.ok || !timeVerify.serverNowMs) {
        setPesan(`${timeVerify.reason || 'Verifikasi waktu server gagal.'} Presensi tidak disimpan.`)
        if (timeVerify.isTampered) {
          logSecurityAnomalyToSupabase({
            staff,
            unitId: staff.unitId || unitId,
            action: 'Keamanan Waktu',
            desc: `Percobaan presensi Kios Admin dengan jam/zona waktu tidak valid (${timeVerify.code}): ${timeVerify.reason}`,
          })
        }
        setBusy(false)
        return
      }

      const saat = new Date(timeVerify.serverNowMs)
      const zoned = timeVerify.zoned || extractZonedParts(timeVerify.serverNowMs, zonaWaktu)
      const jam = zoned.jamDetik
      const statusHadir = calculateAttendanceStatus(saat, zoned.jamPendek, { unitId: staff.unitId || unitId, settings: state?.settings })

      // Validasi geofence (gunakan koordinat dummy jika tidak ada GPS di kiosk)
      const geofenceHasil = cekGeofence({
        latitude: unit?.latitude,
        longitude: unit?.longitude,
      })
      if (!geofenceHasil.ok) {
        setPesan(`${geofenceHasil.detail}. Presensi tidak disimpan.`)
        setBusy(false)
        return
      }

      // Verifikasi biometrik: pada mode "Wajah" WAJIB ada pencocokan
      // descriptor wajah dengan data biometrik terdaftar. Tanpa itu, mode
      // tersebut hanya mencatat foto tanpa memverifikasi siapa yang memindai.
      let faceBox = null
      let confidence = null

      if (verifikasiMode === 'face') {
        let terdaftar = null
        try {
          terdaftar = await getRegisteredFaceForVerification(staff)
        } catch {
          // diabaikan: dilanjutkan ke fallback lokal
        }
        if (!terdaftar?.descriptor) {
          terdaftar = getRegisteredFaceData(staff)
        }

        if (!terdaftar?.descriptor) {
          setPesan(`Wajah ${staff.name} (NIY ${staff.niy}) belum terdaftar, sehingga verifikasi biometrik tidak dapat dilakukan.`)
          setBusy(false)
          return
        }

        const video = kamera.videoRef?.current
        if (!video) {
          setPesan('Kamera tidak aktif sehingga wajah tidak dapat diverifikasi.')
          setBusy(false)
          return
        }

        let det = null
        try {
          det = await detectFaceRobustly(video)
        } catch (err) {
          console.warn('[AdminKiosk] Deteksi wajah gagal:', err)
          setPesan(`Pencocokan wajah gagal: ${err?.message || 'terjadi kesalahan pada modul AI pengenalan wajah'}.`)
          setBusy(false)
          return
        }

        if (!det?.detected || !det?.descriptor) {
          setPesan('Tidak ada wajah terdeteksi di depan kamera. Presensi tidak disimpan.')
          setBusy(false)
          return
        }

        const compPrimary = await compareFaceDescriptors(det.descriptor, terdaftar.descriptor)
        let finalComp = compPrimary.match
          ? compPrimary
          : await verifyFaceAgainstRecord(det.descriptor, terdaftar)
        if (!finalComp.match) {
          const retryDet = await detectFaceRobustly(video, { maxRetries: 1, retryDelayMs: 120 })
          const liveSet = [det.descriptor, retryDet?.descriptor].filter(Boolean)
          const retry = await verifyFaceAgainstRecord(liveSet, terdaftar, 0.62)
          if (retry.match || retry.distance < finalComp.distance) {
            finalComp = retry
          }
        }
        const comp = finalComp

        if (!finalComp.match) {
          setPesan(`Akses Ditolak/Wajah Tidak Cocok — wajah di depan kamera bukan ${staff.name} (NIY ${staff.niy}). Jarak Euclidean ${comp.distance}. Presensi tidak disimpan.`)
          setBusy(false)
          return
        }

        faceBox = det.box
        confidence = finalComp.confidence
        setFaceConfidence(confidence)
      }

      // Upload foto bukti wajah jika mode face dan kamera aktif
      let fotoUrl = null
      let bucketName = null
      if (verifikasiMode === 'face' && kamera.videoRef?.current) {
        const uploadRes = await uploadAttendanceFacePhoto({
          staff,
          unitId: staff.unitId || unitId,
          type: tipe,
          imageSource: kamera.videoRef.current,
          detectionBox: faceBox,
          date: saat,
        })
        if (uploadRes?.url) {
          fotoUrl = uploadRes.url
          bucketName = uploadRes.bucket
          setFacePhotoUrl(uploadRes.url)
        }
      }

      const presensiId = `${staff.id}-${zoned.tanggalISO}`

      if (tipe === 'masuk') {
        await syncAttendanceToSupabase({
          staff,
          unitId: staff.unitId || unitId,
          tanggal: saat,
          zonaWaktu,
          jamMasuk: jam,
          presensiId,
          status: statusHadir.lateMinutes > 0 ? 'Terlambat' : 'Tepat Waktu',
          lateMinutes: statusHadir.lateMinutes || 0,
          method: verifikasiMode === 'face' ? 'Face Recognition' : 'QR Code (Admin Kios)',
          faceSnapshotUrl: fotoUrl,
          faceSnapshotMasukUrl: fotoUrl,
          faceConfidence: confidence,
          photoBucket: bucketName,
          coordinates: {
            latitude: unit?.latitude,
            longitude: unit?.longitude,
            distance: 0,
            outsideRadius: false,
          },
        })
        dispatch({
          type: 'CHECK_IN',
          payload: {
            id: staff.id,
            masuk: jam,
            tanggal: zoned.tanggalISO,
            method: verifikasiMode === 'face' ? 'Face Recognition' : 'QR Code (Admin Kios)',
            faceSnapshotUrl: fotoUrl || null,
            faceConfidence: confidence ?? null,
            photoBucket: bucketName || null,
          },
        })
        setStaff({ ...staff, masuk: jam, method: verifikasiMode === 'face' ? 'Face Recognition' : 'QR Code (Admin Kios)' })
      } else {
        await syncAttendanceToSupabase({
          staff,
          unitId: staff.unitId || unitId,
          tanggal: saat,
          zonaWaktu,
          jamPulang: jam,
          presensiId,
          method: verifikasiMode === 'face' ? 'Face Recognition' : 'QR Code (Admin Kios)',
          faceSnapshotPulangUrl: fotoUrl,
          faceConfidence: confidence,
          photoBucket: bucketName,
          coordinates: {
            latitude: unit?.latitude,
            longitude: unit?.longitude,
            distance: 0,
            outsideRadius: false,
          },
        })
        dispatch({
          type: 'CHECK_OUT',
          payload: {
            id: staff.id,
            pulang: jam,
            tanggal: zoned.tanggalISO,
            method: verifikasiMode === 'face' ? 'Face Recognition' : 'QR Code (Admin Kios)',
            faceSnapshotPulangUrl: fotoUrl || null,
            faceConfidence: confidence ?? null,
          },
        })
        setStaff({ ...staff, pulang: jam })
      }

      setPesan(
        tipe === 'masuk'
          ? `Presensi masuk ${staff.name} tercatat pukul ${jam} ${zonaWaktu}.`
          : `Presensi pulang ${staff.name} tercatat pukul ${jam} ${zonaWaktu}.`,
      )
    } catch (err) {
      console.error('[AdminKiosk] Gagal menyimpan presensi:', err)
      setPesan('Gagal menyimpan presensi. Silakan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  const sudahMasuk = Boolean(staff?.masuk)
  const sudahPulang = Boolean(staff?.pulang)

  return (
    <div className="px-space-xl py-space-lg flex flex-col gap-space-lg w-full min-w-0">
      <div>
        <h1 className="text-xl font-bold text-foreground">Scan Presensi (Kios Admin)</h1>
        <p className="text-xs text-muted-foreground mt-1">
          Pindai atau ketik kode QR/Barcode pada kartu ID pegawai untuk mencatat presensi masuk/pulang dari perangkat sekolah.
        </p>
      </div>

      <div className="p-4 bg-card rounded-xl border border-border flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground">Scan Kamera</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFacing('user')}
              className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border ${
                facing === 'user'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted text-foreground border-border hover:bg-muted/80'
              }`}
            >
              Kamera Depan
            </button>
            <button
              type="button"
              onClick={() => setFacing('environment')}
              className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border ${
                facing === 'environment'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted text-foreground border-border hover:bg-muted/80'
              }`}
            >
              Kamera Belakang
            </button>
            <span className="text-[11px] text-muted-foreground">
              {kamera.status === 'aktif' ? 'Kamera aktif' : kamera.status === 'ditolak' ? 'Kamera tidak dapat diakses' : 'Memuat kamera...'}
            </span>
          </div>
        </div>

        {/* Pemilih verifikasi: QR atau Face */}
        <div className="flex gap-1 p-1 bg-muted rounded-xl mb-2 border border-border/60">
          <button
            type="button"
            onClick={() => setVerifikasiMode('qr')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
              verifikasiMode === 'qr' ? 'bg-card text-primary shadow-sm border border-border/60' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            QR / Barcode
          </button>
          <button
            type="button"
            onClick={() => setVerifikasiMode('face')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
              verifikasiMode === 'face' ? 'bg-card text-primary shadow-sm border border-border/60' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Wajah
          </button>
        </div>

        <div className="flex justify-center">
          <video
            ref={kamera.videoRef}
            className="w-full max-w-[320px] rounded-lg bg-black/80"
            autoPlay
            playsInline
            muted
          />
        </div>
        {kamera.status === 'ditolak' && (
          <p className="text-[11px] text-destructive">
            {kamera.error || 'Kamera tidak dapat diakses.'} Gunakan input manual di bawah.
          </p>
        )}
        {!kamera.supportsDetector && kamera.status === 'aktif' && verifikasiMode === 'qr' && (
          <p className="text-[11px] text-muted-foreground">
            Peramban ini tidak mendukung pembacaan QR otomatis. Gunakan input manual.
          </p>
        )}
        {verifikasiMode === 'face' && facePhotoUrl && (
          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-1 rounded border border-emerald-200 dark:border-emerald-500/30">
            Foto bukti presensi tercatat
            {faceConfidence ? ` (kecocokan wajah ${faceConfidence}%)` : ''}
          </p>
        )}
        {verifikasiMode === 'face' && !modelSiap && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-2 py-1 rounded border border-amber-200 dark:border-amber-500/30">
            Memuat model pengenalan wajah... verifikasi biometrik belum bisa dilakukan.
          </p>
        )}
        {verifikasiMode === 'face' && modelSiap && (
          <p className="text-[11px] text-muted-foreground">
            Wajah wajib cocok dengan biometrik terdaftar pegawai sebelum presensi disimpan.
          </p>
        )}
      </div>

      <form onSubmit={handleCari} className="flex flex-col sm:flex-row gap-2.5">
        <div className="flex-1 flex items-center gap-2 px-3 h-10 rounded-lg bg-card border border-input">
          <span className="text-xs text-muted-foreground font-mono">{CARD_QR_PREFIX}</span>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="NIY pegawai"
            className="flex-1 h-full bg-transparent outline-none text-xs text-foreground"
          />
        </div>
        <button
          type="submit"
          className="h-10 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold"
        >
          Cari Pegawai
        </button>
      </form>

      {pesan && (
        <div className={`px-3.5 py-2 border border-border rounded-lg text-xs ${
          pesan.startsWith('Gagal') || pesan.includes('tidak disimpan') ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-500/30' : 'bg-muted/40 text-foreground border-border'
        }`}>
          {pesan}
        </div>
      )}

      {staff && (
        <div className="p-4 bg-card rounded-xl border border-border flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-sm overflow-hidden">
              {initialsForCard(staff.name)}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">{staff.name}</p>
              <p className="text-[11px] text-muted-foreground truncate">
                NIY {staff.niy} &middot; {staff.role} &middot; {staff.unitId}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 bg-muted/40 rounded-lg">
              <span className="block text-[11px] text-muted-foreground">Jam Masuk</span>
              <span className="font-semibold text-foreground">{staff.masuk || 'Belum presensi'}</span>
            </div>
            <div className="p-2.5 bg-muted/40 rounded-lg">
              <span className="block text-[11px] text-muted-foreground">Jam Pulang</span>
              <span className="font-semibold text-foreground">{staff.pulang || 'Belum pulang'}</span>
            </div>
          </div>

          {unit && (
            <div className="p-2.5 bg-primary-soft rounded-lg border border-primary-border text-xs">
              <span className="block text-[11px] text-primary font-medium">Unit: {unit.nama}</span>
              <span className="block text-[10px] text-primary-muted">Radius: {unit.radius ?? unit.radius_meter ?? 50}m</span>
            </div>
          )}

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => handlePresensi('masuk')}
              disabled={busy || sudahMasuk}
              className="flex-1 h-9 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Presensi Masuk
            </button>
            <button
              type="button"
              onClick={() => handlePresensi('pulang')}
              disabled={busy || !sudahMasuk || sudahPulang}
              className="flex-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Presensi Pulang
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminPresensiScanPage
