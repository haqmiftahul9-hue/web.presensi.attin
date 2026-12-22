import { useState, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional, selectSelfStaff, addActivityLog,
  selectCurrentUserRole, ROLE_SUPERADMIN,
} from '../../store/simPresStore.jsx'
import { todayWibISO, currentTimeWib } from '../../utils/dateWib.js'
import { attendanceApprovalService } from '../../services/attendanceApprovalService.js'
import { buildPengajuan } from '../../data/jenisIzinCuti.js'
import { jamKerjaRules, calculateAttendanceStatus } from '../../data/jamKerja.js'
import { LoadingState } from '../../components/mobile/Feedback.jsx'

const JENIS_DARI_STATUS = {
  'Izin': 'Izin Pribadi',
  'Sakit': 'Cuti Sakit',
  'Cuti': 'Cuti Tahunan',
  'Dinas Luar': 'Izin Dinas',
}

export default function MobileAdminPresensiManualPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const navigate = useNavigate()

  const selfStaff = state ? selectSelfStaff(state) : null
  const currentUserRole = state ? selectCurrentUserRole(state) : ''
  const isSuperadmin = currentUserRole === ROLE_SUPERADMIN

  const userUnitId = selfStaff?.unitId || state?.currentUser?.unitId || 'sd'

  const scopedStaff = useMemo(() => {
    if (!state) return []
    if (isSuperadmin) return state.staff || []
    return (state.staff || []).filter((s) => s.unitId === userUnitId && s.status === 'Aktif')
  }, [state, isSuperadmin, userUnitId])

  const [selectedStaffId, setSelectedStaffId] = useState('')
  const [tanggal, setTanggal] = useState(() => todayWibISO())
  const [statusKehadiran, setStatusKehadiran] = useState('Hadir')
  const [jamMasuk, setJamMasuk] = useState(() => currentTimeWib())
  const [jamPulang, setJamPulang] = useState('')
  const [keterangan, setKeterangan] = useState('')
  const [pesan, setPesan] = useState('')
  const [pesanTipe, setPesanTipe] = useState('info')
  const [busy, setBusy] = useState(false)

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Memuat Form" detail="Menyiapkan data presensi manual…" />
      </div>
    )
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!selectedStaffId) {
      setPesan('Pilih pegawai terlebih dahulu.')
      setPesanTipe('error')
      return
    }

    const staff = state.staff.find((s) => s.id === Number(selectedStaffId))
    if (!staff) {
      setPesan('Pegawai tidak ditemukan.')
      setPesanTipe('error')
      return
    }

    setBusy(true)
    try {
      const hariIni = todayWibISO(Date.now(), state?.settings?.zonaWaktu || 'WIB')
      const jenisIzin = JENIS_DARI_STATUS[statusKehadiran] || null
      const jamMasukTerpakai = typeof jamMasuk === 'string' && /^\d{1,2}:\d{2}/.test(jamMasuk)
        ? jamMasuk.slice(0, 5)
        : (staff.masuk || '07:10')
      const jamPulangTerpakai = jamPulang || staff.pulang || null

      if (jenisIzin) {
        const pengajuan = buildPengajuan({
          id: Date.now(),
          staffId: staff.id,
          jenis: jenisIzin,
          mulai: tanggal,
          selesai: tanggal,
          alasan: keterangan || `Input manual oleh admin: ${statusKehadiran}`,
        })
        dispatch({
          type: 'ADD_LEAVE',
          payload: isSuperadmin
            ? {
                ...pengajuan,
                status: 'Disetujui',
                tahapApproval: 3,
              }
            : pengajuan,
        })
      }

      const rules = jamKerjaRules(new Date(tanggal), staff.unitId, state.settings)
      const hasil = calculateAttendanceStatus(new Date(tanggal), jenisIzin ? null : jamMasukTerpakai, {
        unitId: staff.unitId,
        settings: state.settings,
        rules,
      })

      if (!isSuperadmin && !jenisIzin) {
        attendanceApprovalService.createApproval({
          staff_id: staff.id,
          staff_name: staff.name,
          staff_niy: staff.niy,
          unit_id: staff.unitId,
          tanggal,
          jam_masuk: jamMasukTerpakai,
          jam_pulang: jamPulangTerpakai,
          status: 'pending',
          catatan: keterangan || `Input manual mobile oleh ${state.currentUser?.name || 'Admin'} (${statusKehadiran})`,
          requested_by: state.currentUser?.name || 'Admin Mobile',
        }).catch(() => {})
        setPesan(`Pengajuan presensi manual ${staff.name} dikirim untuk persetujuan Superadmin.`)
        setPesanTipe('info')
        setBusy(false)
        return
      }

      dispatch({
        type: 'ADD_ATTENDANCE_HISTORY',
        payload: {
          id: `manual-mobile-${staff.id}-${tanggal}`,
          staffId: staff.id,
          unitId: staff.unitId,
          name: staff.name,
          niy: staff.niy,
          role: staff.role,
          date: tanggal,
          tanggal,
          hari: rules.hari,
          jamKerja: rules.jamKerja,
          jamMasuk: rules.jamMasuk,
          jamPulang: rules.jamPulang,
          masuk: jenisIzin ? null : jamMasukTerpakai,
          pulang: jenisIzin ? null : jamPulangTerpakai,
          method: 'Manual (Admin Mobile)',
          lateMinutes: jenisIzin ? 0 : hasil.lateMinutes,
          status: jenisIzin ? statusKehadiran : hasil.status,
          source: 'manual_mobile',
        },
      })

      if (tanggal === hariIni && !jenisIzin) {
        dispatch({
          type: 'UPDATE_STAFF',
          payload: {
            id: staff.id,
            masuk: jamMasukTerpakai,
            pulang: jamPulangTerpakai,
            method: 'Manual (Admin Mobile)',
            lateMinutes: hasil.lateMinutes,
          },
        })
      }

      addActivityLog(
        dispatch,
        state,
        'Presensi Manual',
        `Pegawai • ${staff.name}`,
        `Input manual presensi (${statusKehadiran}) untuk ${staff.name} pada ${tanggal}`,
        null,
        null,
        staff.unitId
      )

      setPesan(`Presensi ${staff.name} berhasil disimpan.`)
      setPesanTipe('success')
      setTimeout(() => {
        navigate('/mobile/admin-monitoring')
      }, 1200)
    } catch (err) {
      console.error(err)
      setPesan('Gagal menyimpan presensi manual.')
      setPesanTipe('error')
    } finally {
      setBusy(false)
    }
  }

  const FIELD = 'w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white focus:outline-none focus:border-primary transition-all'

  return (
    <div className="sp-page pb-12">
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[19px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Input Presensi Manual
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              Catat presensi staf yang berhalangan menggunakan HP
            </span>
          </div>
        </div>
      </section>

      <div className="px-4">
        <form onSubmit={handleSubmit} className="sp-card p-5 flex flex-col gap-4">
          {pesan && (
            <div
              className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
                pesanTipe === 'success'
                  ? 'bg-status-success-soft text-status-success-bright border-status-success-border'
                  : 'bg-status-danger-soft text-status-danger-bright border-status-danger-border'
              }`}
            >
              <Icon name={pesanTipe === 'success' ? 'check_circle' : 'error'} className="text-[16px] shrink-0" />
              <span>{pesan}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Pilih Guru / Pegawai <span className="text-status-danger-text">*</span>
            </label>
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className={FIELD}
              required
            >
              <option value="">-- Pilih Pegawai --</option>
              {scopedStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.niy}) - {s.role}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Tanggal</label>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className={FIELD}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Status Presensi</label>
            <select
              value={statusKehadiran}
              onChange={(e) => setStatusKehadiran(e.target.value)}
              className={FIELD}
            >
              <option value="Hadir">Hadir (Tepat Waktu)</option>
              <option value="Terlambat">Hadir Terlambat</option>
              <option value="Dinas Luar">Dinas Luar</option>
              <option value="Izin">Izin</option>
              <option value="Sakit">Sakit</option>
              <option value="Cuti">Cuti</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Jam Masuk</label>
              <input
                type="text"
                placeholder="07:15"
                value={jamMasuk}
                onChange={(e) => setJamMasuk(e.target.value)}
                className={FIELD}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Jam Pulang</label>
              <input
                type="text"
                placeholder="16:00 (opsional)"
                value={jamPulang}
                onChange={(e) => setJamPulang(e.target.value)}
                className={FIELD}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Keterangan / Alasan</label>
            <textarea
              rows={2}
              placeholder="Contoh: Terkendala sinyal GPS / handphone rusak"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              className="w-full p-3.5 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white focus:outline-none focus:border-primary resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="sp-btn w-full mt-2 py-3.5 rounded-full bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <Icon name="save" className="text-[17px]" />
            <span>{busy ? 'Menyimpan…' : 'Simpan Presensi Manual'}</span>
          </button>
        </form>
      </div>
    </div>
  )
}
