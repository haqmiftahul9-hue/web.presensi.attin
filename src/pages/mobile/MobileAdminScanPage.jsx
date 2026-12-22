import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional, selectUnitById, addActivityLog,
} from '../../store/simPresStore.jsx'
import { cardQrValue, CARD_QR_PREFIX } from '../../data/employeeCard.js'
import { calculateAttendanceStatus } from '../../data/jamKerja.js'
import { useDeviceCamera } from '../../hooks/useDeviceCamera.js'
import { syncAttendanceToSupabase, logSecurityAnomalyToSupabase } from '../../services/attendancePhotoService.js'
import { verifyServerTimeStrict, extractZonedParts } from '../../services/antiFakeTimeService.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { LoadingState } from '../../components/mobile/Feedback.jsx'

function resolveStaff(state, code) {
  const trimmed = String(code || '').trim().toUpperCase()
  if (!trimmed) return null
  const full = trimmed.startsWith(CARD_QR_PREFIX) ? trimmed : `${CARD_QR_PREFIX}${trimmed}`
  return (
    state.staff.find((s) => {
      const qr = String(cardQrValue(s) || '').toUpperCase()
      return (
        qr === full ||
        String(s.niy || '').toUpperCase() === trimmed ||
        String(s.id) === trimmed
      )
    }) || null
  )
}

export default function MobileAdminScanPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null

  const [code, setCode] = useState('')
  const [staff, setStaff] = useState(null)
  const [pesan, setPesan] = useState('')
  const [pesanTipe, setPesanTipe] = useState('info')
  const [busy, setBusy] = useState(false)
  const [facing, setFacing] = useState('environment')

  const kamera = useDeviceCamera({
    facingMode: facing,
    aktif: true,
    onQrValue: (value) => {
      const cleaned = String(value || '').replace(/^(SIMPEG-|SIMPRESPEG-)/i, '').trim()
      setCode(cleaned)
      if (state) {
        const found = resolveStaff(state, cleaned)
        if (found) {
          setStaff(found)
          setPesan(`Pegawai ditemukan: ${found.name}`)
          setPesanTipe('success')
        } else {
          setStaff(null)
          setPesan('QR/Barcode tidak dikenali.')
          setPesanTipe('error')
        }
      }
    },
  })

  const handleCariManual = (e) => {
    e?.preventDefault?.()
    if (!state) return
    const found = resolveStaff(state, code)
    if (!found) {
      setStaff(null)
      setPesan('Kode tidak ditemukan di data pegawai.')
      setPesanTipe('error')
      return
    }
    setStaff(found)
    setPesan(`Pegawai ditemukan: ${found.name}`)
    setPesanTipe('success')
  }

  const handlePresensi = async (tipe) => {
    if (!staff || busy || !dispatch) return
    setBusy(true)
    try {
      const zonaWaktu = state?.settings?.zonaWaktu || 'WIB'
      const timeVerify = await verifyServerTimeStrict({ zonaWaktu })
      if (!timeVerify.ok || !timeVerify.serverNowMs) {
        setPesan(timeVerify.reason || 'Verifikasi waktu server gagal. Presensi dibatalkan.')
        setPesanTipe('error')
        if (timeVerify.isTampered) {
          const desc = `Percobaan scan pos admin dengan jam/zona waktu tidak valid (${timeVerify.code}): ${timeVerify.reason}`
          addActivityLog(dispatch, state, 'Keamanan Waktu', `Scanner Pos • ${staff.name}`, desc, null, null, staff.unitId)
          logSecurityAnomalyToSupabase({ staff, unitId: staff.unitId, action: 'Keamanan Waktu', desc })
        }
        return
      }

      const saat = new Date(timeVerify.serverNowMs)
      const zoned = timeVerify.zoned || extractZonedParts(timeVerify.serverNowMs, zonaWaktu)
      const jam = zoned.jamDetik
      const presensiId = `${staff.id}-${zoned.tanggalISO}`
      const statusHadir = calculateAttendanceStatus(saat, zoned.jamPendek, { unitId: staff.unitId, settings: state?.settings })

      const isSuperadminActor = state.currentUser?.role === 'Superadmin'
      const actorUnit = state.currentUser?.unitId
      if (!isSuperadminActor && actorUnit && staff.unitId && staff.unitId !== actorUnit) {
        setPesan(`Akses ditolak: ${staff.name} bukan pegawai dari unit Anda.`)
        setPesanTipe('error')
        return
      }

      if (tipe === 'masuk') {
        let syncedRemote = true
        try {
          const syncRes = await syncAttendanceToSupabase({
            staff,
            unitId: staff.unitId || 'sd',
            tanggal: saat,
            zonaWaktu,
            jamMasuk: jam,
            presensiId,
            status: statusHadir.lateMinutes > 0 ? 'Terlambat' : 'Tepat Waktu',
            lateMinutes: statusHadir.lateMinutes || 0,
            method: 'QR Code (Admin Mobile)',
            coordinates: { distance: null, outsideRadius: false },
          })
          if (syncRes === false) syncedRemote = false
        } catch {
          syncedRemote = false
        }

        dispatch({
          type: 'CHECK_IN',
          payload: { id: staff.id, masuk: jam, tanggal: zoned.tanggalISO, method: 'QR Code (Admin Mobile)' },
        })
        setStaff((prev) => ({ ...prev, masuk: jam, method: 'QR Code (Admin Mobile)' }))
        addActivityLog(
          dispatch,
          state,
          'Presensi Masuk',
          `Pegawai • ${staff.name}`,
          `Presensi masuk dicatat oleh admin pukul ${jam} ${zonaWaktu}`,
          null,
          null,
          staff.unitId
        )
        setPesan(syncedRemote
          ? `Presensi masuk ${staff.name} berhasil dicatat pukul ${jam} ${zonaWaktu}.`
          : `Presensi masuk ${staff.name} tercatat lokal pukul ${jam} ${zonaWaktu} (gagal sinkron ke server).`)
        setPesanTipe(syncedRemote ? 'success' : 'warning')
      } else {
        if (!staff.masuk) {
          setPesan(`Presensi masuk ${staff.name} belum tercatat hari ini. Catat presensi masuk terlebih dahulu sebelum presensi pulang.`)
          setPesanTipe('error')
          return
        }
        let syncedRemote = false
        try {
          const syncRes = await syncAttendanceToSupabase({
            staff,
            unitId: staff.unitId || 'sd',
            tanggal: saat,
            zonaWaktu,
            jamPulang: jam,
            presensiId,
            method: 'QR Code (Admin Mobile)',
          })
          syncedRemote = syncRes === true
        } catch {
          syncedRemote = false
        }

        dispatch({
          type: 'CHECK_OUT',
          payload: { id: staff.id, pulang: jam, tanggal: zoned.tanggalISO, method: 'QR Code (Admin Mobile)' },
        })
        setStaff((prev) => ({ ...prev, pulang: jam }))
        addActivityLog(
          dispatch,
          state,
          'Presensi Pulang',
          `Pegawai • ${staff.name}`,
          `Presensi pulang dicatat oleh admin pukul ${jam} ${zonaWaktu}`,
          null,
          null,
          staff.unitId
        )
        setPesan(syncedRemote
          ? `Presensi pulang ${staff.name} berhasil dicatat pukul ${jam} ${zonaWaktu}.`
          : `Presensi pulang ${staff.name} tercatat lokal pukul ${jam} ${zonaWaktu} (gagal sinkron ke server).`)
        setPesanTipe(syncedRemote ? 'success' : 'warning')
      }
    } catch (err) {
      console.error(err)
      setPesan('Gagal menyimpan presensi. Silakan ulangi.')
      setPesanTipe('error')
    } finally {
      setBusy(false)
    }
  }

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Memuat Scanner" detail="Mempersiapkan kamera…" />
      </div>
    )
  }

  const sudahMasuk = Boolean(staff?.masuk)
  const sudahPulang = Boolean(staff?.pulang)

  return (
    <div className="sp-page pb-10">
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="sp-swiss-overline text-slate-400 dark:text-slate-500">Kiosk Admin Unit</span>
            <h1 className="font-headline-md text-[20px] text-sp-ink dark:text-white font-extrabold tracking-[-0.02em] truncate mt-0.5">
              Scan QR Presensi Pegawai
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              Arahkan kamera ke QR/Barcode Kartu ID
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
            className="sp-icon-btn w-10 h-10 rounded-full shrink-0 cursor-pointer"
            title="Ganti Kamera"
            aria-label="Ganti Kamera"
          >
            <Icon name="flip_camera_ios" className="text-[18px]" />
          </button>
        </div>
      </section>

      <div className="px-4 flex flex-col gap-4">
        <div className="relative aspect-4/3 w-full bg-[#0f172a] rounded-[20px] overflow-hidden border border-[var(--sp-min-line)] flex items-center justify-center">
          <video
            ref={kamera.videoRef}
            playsInline
            muted
            className="w-full h-full object-cover"
          />

          <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
            <div className="w-48 h-48 border-2 border-dashed border-white/75 rounded-[16px] relative flex items-center justify-center">
              <span className="w-full h-0.5 bg-white/80 absolute animate-pulse" />
            </div>
          </div>

          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[var(--sp-min-navy)]/85 backdrop-blur-xs text-white text-[11px] font-semibold pointer-events-none">
            {facing === 'environment' ? 'Kamera Belakang' : 'Kamera Depan'}
          </span>
        </div>

        <form onSubmit={handleCariManual} className="flex gap-2">
          <input
            type="text"
            placeholder="Atau ketik NIY pegawai…"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="flex-1 h-11 px-4 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            className="sp-btn h-[46px] px-5 py-2 rounded-[12px] bg-[var(--sp-min-navy)] text-white font-label-md text-xs font-bold active:scale-95 transition-all"
          >
            Cari
          </button>
        </form>

        {pesan && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
              pesanTipe === 'success'
                ? 'bg-status-success-soft text-status-success-bright border-status-success-border'
                : pesanTipe === 'error'
                ? 'bg-status-danger-soft text-status-danger-bright border-status-danger-border'
                : 'bg-[var(--sp-min-ice)] text-primary border-[var(--sp-min-ice-border)]'
            }`}
          >
            <Icon
              name={pesanTipe === 'success' ? 'check_circle' : pesanTipe === 'error' ? 'error' : 'info'}
              className="text-[16px] shrink-0"
            />
            <span className="flex-1">{pesan}</span>
          </div>
        )}

        {staff && (
          <div className="sp-card p-4 flex flex-col gap-3.5">
            <div className="flex items-center gap-3">
              <StaffAvatar
                staff={staff}
                size="w-12 h-12"
                textClass="font-headline-sm text-sm font-bold"
                ring="ring-1 ring-[var(--sp-min-line)]"
              />
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-headline-sm text-[14.5px] font-bold leading-[1.3] text-sp-ink dark:text-white truncate">
                  {staff.name}
                </span>
                <span className="font-label-sm text-xs text-slate-500 dark:text-slate-400 leading-[1.35] truncate">
                  {staff.role || 'Guru/Pegawai'} • NIY {staff.niy}
                </span>
                <span className="font-label-sm text-[11px] text-primary font-semibold leading-[1.3]">
                  {selectUnitById(state, staff.unitId)?.nama || '-'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-[var(--sp-min-line)] text-xs">
              <div className="sp-subtle-tile p-3 flex flex-col gap-1">
                <span className="sp-swiss-overline text-slate-500 dark:text-slate-400">Jam Masuk</span>
                <span className="text-[17px] font-extrabold tracking-[-0.02em] text-sp-ink dark:text-white tabular-nums">{staff.masuk || '--:--'}</span>
              </div>
              <div className="sp-subtle-tile p-3 flex flex-col gap-1">
                <span className="sp-swiss-overline text-slate-500 dark:text-slate-400">Jam Pulang</span>
                <span className="text-[17px] font-extrabold tracking-[-0.02em] text-sp-ink dark:text-white tabular-nums">{staff.pulang || '--:--'}</span>
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => handlePresensi('masuk')}
                className={`sp-btn flex-1 py-2.5 rounded-full font-label-md text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all ${
                  sudahMasuk
                    ? 'bg-status-success-soft text-status-success-text border border-status-success-border'
                    : 'bg-status-success text-white'
                }`}
              >
                <Icon name="login" className="text-[15px]" />
                <span>{sudahMasuk ? 'Update Masuk' : 'Presensi Masuk'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => handlePresensi('pulang')}
                className={`sp-btn flex-1 py-2.5 rounded-full font-label-md text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all ${
                  sudahPulang
                    ? 'bg-[var(--sp-min-ice)] text-primary border border-[var(--sp-min-ice-border)]'
                    : 'bg-[var(--sp-min-navy)] text-white'
                }`}
              >
                <Icon name="logout" className="text-[15px]" />
                <span>{sudahPulang ? 'Update Pulang' : 'Presensi Pulang'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
