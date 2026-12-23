import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional,
  selectSelfStaff,
  selectCurrentUser,
  selectCurrentUserRole,
  selectActiveUnitId,
  selectUnitById,
  addActivityLog,
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ALL_UNITS,
} from '../../store/simPresStore.jsx'
import { todayWibISO } from '../../utils/dateWib.js'
import { attendanceApprovalService } from '../../services/attendanceApprovalService.js'
import { LoadingState, EmptyState } from '../../components/mobile/Feedback.jsx'

const STATUS_BADGE = {
  approved: 'bg-status-success-soft text-status-success-bright border-status-success-border',
  rejected: 'bg-status-danger-soft text-status-danger-bright border-status-danger-border',
  pending: 'bg-status-warning-soft text-status-warning-bright border-status-warning-border',
}

function statusText(status) {
  if (status === 'approved') return 'Disetujui'
  if (status === 'rejected') return 'Ditolak'
  return 'Menunggu Kepsek'
}

export default function MobileAdminPresensiManualPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null

  const currentUser = state ? selectCurrentUser(state) : null
  const selfStaff = state ? selectSelfStaff(state) : null
  const currentUserRole = state ? selectCurrentUserRole(state) : ''
  const isSuperadmin = currentUserRole === ROLE_SUPERADMIN
  const isAdminUnit = currentUserRole === ROLE_ADMIN_UNIT
  const activeUnitId = state ? selectActiveUnitId(state) : null
  const userUnitId = isAdminUnit ? activeUnitId : (selfStaff?.unitId || currentUser?.unitId || 'sd')
  const unit = state ? selectUnitById(state, userUnitId) : null

  const scopedStaff = useMemo(() => {
    if (!state) return []
    if (isSuperadmin) return (state.staff || []).filter((s) => s.status === 'Aktif')
    return (state.staff || []).filter((s) => s.unitId === userUnitId && s.status === 'Aktif')
  }, [state, isSuperadmin, userUnitId])

  const [selectedStaffId, setSelectedStaffId] = useState('')
  const [tanggal, setTanggal] = useState(() => todayWibISO())
  const [statusKehadiran, setStatusKehadiran] = useState('Hadir')
  const [jamMasuk, setJamMasuk] = useState('')
  const [jamPulang, setJamPulang] = useState('')
  const [keterangan, setKeterangan] = useState('')
  const [pesan, setPesan] = useState('')
  const [pesanTipe, setPesanTipe] = useState('info')
  const [busy, setBusy] = useState(false)

  const [approvals, setApprovals] = useState([])
  const [loadingList, setLoadingList] = useState(false)
  const [filterTab, setFilterTab] = useState('all')

  const staffListRef = useRef([])
  staffListRef.current = state?.staff || []

  const loadApprovals = useCallback(async () => {
    setLoadingList(true)
    try {
      const params = { order: 'created_at.desc' }
      if (!isSuperadmin && userUnitId && userUnitId !== ALL_UNITS) {
        params.unit_id = userUnitId
      }
      const data = await attendanceApprovalService.listApprovals(params)
      const list = Array.isArray(data) ? data : []
      const filtered = isSuperadmin
        ? list
        : list.filter((a) => (a.unit_id || a.unitId) === userUnitId)
      const staffMap = new Map((staffListRef.current || []).map((s) => [String(s.id), s]))
      const enriched = filtered.map((a) => {
        const sid = a.staff_id ?? a.staffId
        const s = staffMap.get(String(sid))
        return {
          ...a,
          staff_id: sid,
          unit_id: a.unit_id || a.unitId,
          staff_name: s ? s.name : (a.staff_name || '-'),
          staff_niy: s ? s.niy : (a.staff_niy || '-'),
        }
      })
      setApprovals(enriched)
      dispatch?.({ type: 'SYNC_ATTENDANCE_APPROVALS', payload: enriched })
    } catch {
      /* tetap tampilkan daftar lokal bila offline */
    } finally {
      setLoadingList(false)
    }
  }, [isSuperadmin, userUnitId, dispatch])

  useEffect(() => {
    loadApprovals()
  }, [loadApprovals])

  const filteredApprovals = useMemo(() => {
    if (filterTab === 'all') return approvals
    return approvals.filter((a) => a.status === filterTab)
  }, [approvals, filterTab])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Memuat Form" detail="Menyiapkan data pengajuan presensi manual…" />
      </div>
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setPesan('')

    if (!selectedStaffId) {
      setPesan('Pilih guru atau pegawai terlebih dahulu.')
      setPesanTipe('error')
      return
    }
    const staff = scopedStaff.find((s) => String(s.id) === String(selectedStaffId))
    if (!staff) {
      setPesan('Pegawai tidak ditemukan pada unit Anda.')
      setPesanTipe('error')
      return
    }
    if (!tanggal) {
      setPesan('Tanggal presensi wajib diisi.')
      setPesanTipe('error')
      return
    }
    if (!jamMasuk && !jamPulang) {
      setPesan('Minimal isi jam masuk atau jam pulang.')
      setPesanTipe('error')
      return
    }
    const reason = keterangan.trim()
    if (reason.length < 5) {
      setPesan('Alasan kondisi mendesak wajib diisi minimal 5 karakter.')
      setPesanTipe('error')
      return
    }

    setBusy(true)
    try {
      const targetUnitId = isAdminUnit ? userUnitId : staff.unitId
      const payload = {
        staff_id: staff.id,
        staff_name: staff.name,
        staff_niy: staff.niy,
        staff_role: staff.role,
        unit_id: targetUnitId,
        requested_by: String(currentUser?.id ?? currentUser?.username ?? ''),
        requested_by_role: currentUserRole,
        requested_by_name: currentUser?.name || currentUserRole,
        tanggal,
        jam_masuk: jamMasuk || null,
        jam_pulang: jamPulang || null,
        status_kehadiran: statusKehadiran,
        status: 'pending',
        method: 'Manual',
        catatan: reason,
        created_at: new Date().toISOString(),
      }

      if (isSuperadmin) {
        const created = await attendanceApprovalService.createApproval(payload)
        const approvalRow = (created && created[0]) || { ...payload, id: `sa-${Date.now()}` }
        const { historyEntry } = await attendanceApprovalService.upsertApprovedAttendance(
          approvalRow,
          staff,
          state.settings,
          { name: currentUser?.name, role: ROLE_SUPERADMIN },
        )
        await attendanceApprovalService.updateApproval(approvalRow.id, {
          status: 'approved',
          approved_by: String(currentUser?.id ?? ''),
          approved_by_name: currentUser?.name || 'Superadmin',
          approved_by_role: ROLE_SUPERADMIN,
          approved_at: new Date().toISOString(),
        }).catch(() => {})
        dispatch({
          type: 'APPLY_APPROVED_MANUAL_ATTENDANCE',
          payload: {
            approval: { ...approvalRow, status: 'approved' },
            historyEntry,
            todayIso: todayWibISO(Date.now(), state?.settings?.zonaWaktu || 'WIB'),
            changes: { status: 'approved', approved_by_role: ROLE_SUPERADMIN },
          },
        })
        addActivityLog(
          dispatch,
          state,
          'Presensi Manual',
          `Pegawai • ${staff.name}`,
          `Superadmin mencatat presensi manual ${staff.name} (${tanggal})`,
          currentUser?.name,
          currentUserRole,
          targetUnitId,
        )
        setPesan(`Presensi manual ${staff.name} langsung disetujui & tercatat ke Rekap.`)
        setPesanTipe('success')
      } else {
        const created = await attendanceApprovalService.createApproval(payload)
        const row = (created && created[0]) || { ...payload, id: `loc-${Date.now()}` }
        setApprovals((prev) => [row, ...prev.filter((a) => String(a.id) !== String(row.id))])
        dispatch?.({ type: 'SYNC_ATTENDANCE_APPROVALS', payload: [row] })
        addActivityLog(
          dispatch,
          state,
          'Ajukan',
          'Presensi Manual',
          `Pengajuan presensi manual ${staff.name} (${tanggal}) menunggu persetujuan Kepala Sekolah`,
          currentUser?.name,
          currentUserRole,
          targetUnitId,
        )
        setPesan(`Pengajuan presensi manual ${staff.name} dikirim, menunggu persetujuan Kepala Sekolah unit.`)
        setPesanTipe('success')
      }

      setSelectedStaffId('')
      setJamMasuk('')
      setJamPulang('')
      setKeterangan('')
      await loadApprovals()
    } catch (err) {
      setPesan(err?.message || 'Gagal mengirim pengajuan presensi manual.')
      setPesanTipe('error')
    } finally {
      setBusy(false)
    }
  }

  const handleCancel = async (id) => {
    if (!window.confirm('Batalkan pengajuan presensi manual ini?')) return
    try {
      await attendanceApprovalService.deleteApproval(id)
      setPesan('Pengajuan presensi manual dibatalkan.')
      setPesanTipe('info')
      await loadApprovals()
    } catch (err) {
      setPesan(err?.message || 'Gagal membatalkan pengajuan.')
      setPesanTipe('error')
    }
  }

  const FIELD = 'w-full min-h-[48px] px-3.5 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-[14px] text-sp-ink dark:text-white focus:outline-none focus:border-primary transition-all'

  return (
    <div className="sp-page pb-12">
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[19px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Pengajuan Presensi Manual
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              {unit?.nama || 'Unit Sekolah'} • Wajib disetujui Kepala Sekolah
            </span>
          </div>
        </div>
      </section>

      <div className="px-4 flex flex-col gap-4">
        {/* Info Singkat */}
        <div className="rounded-2xl bg-status-warning-soft border border-status-warning-border px-3.5 py-2.5 flex items-start gap-2.5 text-[11.5px] text-status-warning-bright leading-snug">
          <Icon name="shield" className="text-[16px] shrink-0 mt-0.5 text-status-warning-text" />
          <span>
            Hanya untuk kondisi mendesak & tidak terduga. Data baru masuk ke <strong>Rekap Presensi</strong> setelah disetujui <strong>Kepala Sekolah</strong> unit.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="sp-card p-4 sm:p-5 flex flex-col gap-3.5" noValidate>
          {pesan && (
            <div
              role="status"
              className={`p-3 rounded-2xl border text-xs font-medium flex items-start gap-2 ${
                pesanTipe === 'success'
                  ? 'bg-status-success-soft text-status-success-bright border-status-success-border'
                  : pesanTipe === 'error'
                    ? 'bg-status-danger-soft text-status-danger-bright border-status-danger-border'
                    : 'bg-[var(--sp-min-ice)] text-primary border-[var(--sp-min-ice-border)]'
              }`}
            >
              <Icon
                name={pesanTipe === 'success' ? 'check_circle' : pesanTipe === 'error' ? 'error' : 'info'}
                className="text-[16px] shrink-0 mt-0.5"
              />
              <span>{pesan}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="m-manual-staff" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Pilih Guru / Pegawai <span className="text-status-danger-text">*</span>
            </label>
            <select
              id="m-manual-staff"
              value={selectedStaffId}
              onChange={(e) => { setSelectedStaffId(e.target.value); setPesan('') }}
              className={FIELD}
              required
            >
              <option value="">-- Pilih Pegawai Unit --</option>
              {scopedStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.niy})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-manual-tanggal" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tanggal <span className="text-status-danger-text">*</span>
              </label>
              <input
                id="m-manual-tanggal"
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className={FIELD}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-manual-status" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Status
              </label>
              <select
                id="m-manual-status"
                value={statusKehadiran}
                onChange={(e) => setStatusKehadiran(e.target.value)}
                className={FIELD}
              >
                <option value="Hadir">Hadir</option>
                <option value="Terlambat">Terlambat</option>
                <option value="Dinas Luar">Dinas Luar</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-manual-masuk" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Jam Masuk
              </label>
              <input
                id="m-manual-masuk"
                type="time"
                value={jamMasuk}
                onChange={(e) => setJamMasuk(e.target.value)}
                className={FIELD}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-manual-pulang" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Jam Pulang
              </label>
              <input
                id="m-manual-pulang"
                type="time"
                value={jamPulang}
                onChange={(e) => setJamPulang(e.target.value)}
                className={FIELD}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="m-manual-alasan" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Alasan Kondisi Mendesak / Tidak Terduga <span className="text-status-danger-text">*</span>
            </label>
            <textarea
              id="m-manual-alasan"
              rows={3}
              minLength={5}
              required
              placeholder="Contoh: Ponsel rusak/mati, gangguan jaringan sekolah, atau tugas mendadak…"
              value={keterangan}
              onChange={(e) => { setKeterangan(e.target.value); setPesan('') }}
              className="w-full p-3.5 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-[14px] text-sp-ink dark:text-white focus:outline-none focus:border-primary resize-y"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="sp-btn w-full mt-1 py-3.5 rounded-full bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
          >
            <Icon name="send" className="text-[17px]" />
            <span>{busy ? 'Mengirim…' : (isSuperadmin ? 'Simpan & Setujui Langsung' : 'Ajukan ke Kepala Sekolah')}</span>
          </button>
        </form>

        {/* Riwayat Pengajuan */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="font-headline-sm text-[14px] font-bold text-sp-ink dark:text-white">
              Riwayat Pengajuan Unit
            </h2>
            <Link to="/presensi-manual" className="text-[11px] font-semibold text-primary">
              Versi Desktop
            </Link>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sp-x-scroll">
            {[
              { id: 'all', label: `Semua (${approvals.length})` },
              { id: 'pending', label: `Menunggu (${approvals.filter((a) => a.status === 'pending').length})` },
              { id: 'approved', label: `Disetujui (${approvals.filter((a) => a.status === 'approved').length})` },
              { id: 'rejected', label: `Ditolak (${approvals.filter((a) => a.status === 'rejected').length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap border cursor-pointer ${
                  filterTab === t.id
                    ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)]'
                    : 'bg-white dark:bg-card text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {loadingList ? (
            <p className="text-center text-xs text-slate-500 py-6">Memuat riwayat…</p>
          ) : filteredApprovals.length === 0 ? (
            <EmptyState
              ikon="edit_calendar"
              judul="Belum ada pengajuan"
              detail="Riwayat pengajuan presensi manual unit akan muncul di sini."
            />
          ) : (
            filteredApprovals.map((a) => (
              <article key={a.id} className="sp-card p-3.5 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-sp-ink dark:text-white truncate">{a.staff_name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {a.tanggal} • Masuk {a.jam_masuk || '--:--'} / Pulang {a.jam_pulang || '--:--'}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border shrink-0 ${STATUS_BADGE[a.status] || STATUS_BADGE.pending}`}>
                    {statusText(a.status)}
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-snug">
                  {a.catatan || '-'}
                </p>
                {a.status === 'rejected' && a.rejection_reason && (
                  <p className="text-[11px] text-status-danger-text bg-status-danger-soft border border-status-danger-border rounded-xl px-2.5 py-1.5">
                    Alasan tolak: {a.rejection_reason}
                  </p>
                )}
                {a.status === 'pending' && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => handleCancel(a.id)}
                      className="px-3 py-1 rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border text-[11px] font-semibold cursor-pointer"
                    >
                      Batalkan
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      </div>
    </div>
  )
}
