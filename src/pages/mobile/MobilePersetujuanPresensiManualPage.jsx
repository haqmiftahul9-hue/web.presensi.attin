import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional,
  selectCurrentUser,
  selectCurrentUserRole,
  selectActiveUnitId,
  selectUnitById,
  canActOnManualAttendanceApproval,
  addActivityLog,
  ROLE_SUPERADMIN,
  ALL_UNITS,
} from '../../store/simPresStore.jsx'
import { attendanceApprovalService } from '../../services/attendanceApprovalService.js'
import { todayWibISO } from '../../utils/dateWib.js'
import { EmptyState, LoadingState } from '../../components/mobile/Feedback.jsx'

const TABS = [
  { id: 'pending', label: 'Menunggu' },
  { id: 'approved', label: 'Disetujui' },
  { id: 'rejected', label: 'Ditolak' },
  { id: 'all', label: 'Semua' },
]

export default function MobilePersetujuanPresensiManualPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const currentUser = state ? selectCurrentUser(state) : null
  const currentRole = state ? selectCurrentUserRole(state) : ''
  const activeUnitId = state ? selectActiveUnitId(state) : null
  const isSuperadmin = currentRole === ROLE_SUPERADMIN
  const unit = state && activeUnitId && activeUnitId !== ALL_UNITS ? selectUnitById(state, activeUnitId) : null

  const [approvals, setApprovals] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('pending')
  const [processingId, setProcessingId] = useState(null)
  const [pesan, setPesan] = useState('')
  const [pesanTipe, setPesanTipe] = useState('success')
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState('')
  const rejectDialogRef = useRef(null)

  useEffect(() => {
    const dlg = rejectDialogRef.current
    if (!dlg) return
    if (rejectTarget && !dlg.open) dlg.showModal()
    else if (!rejectTarget && dlg.open) dlg.close()
  }, [rejectTarget])

  const staffListRef = useRef([])
  const unitsRef = useRef([])
  staffListRef.current = state?.staff || []
  unitsRef.current = state?.units || []

  const loadApprovals = useCallback(async () => {
    setLoading(true)
    try {
      const params = { order: 'created_at.desc' }
      if (!isSuperadmin && activeUnitId && activeUnitId !== ALL_UNITS) {
        params.unit_id = activeUnitId
      }
      const data = await attendanceApprovalService.listApprovals(params)
      const list = Array.isArray(data) ? data : []
      const scoped = isSuperadmin
        ? list
        : list.filter((a) => (a.unit_id || a.unitId) === activeUnitId)
      const staffMap = new Map((staffListRef.current || []).map((s) => [String(s.id), s]))
      const unitMap = new Map((unitsRef.current || []).map((u) => [u.id, u.nama]))
      const enriched = scoped.map((a) => {
        const sid = a.staff_id ?? a.staffId
        const uid = a.unit_id || a.unitId
        const s = staffMap.get(String(sid))
        return {
          ...a,
          staff_id: sid,
          unit_id: uid,
          staff_name: s ? s.name : (a.staff_name || '-'),
          staff_niy: s ? s.niy : (a.staff_niy || '-'),
          unit_name: unitMap.get(uid) || uid || '-',
        }
      })
      setApprovals(enriched)
      dispatch?.({ type: 'SYNC_ATTENDANCE_APPROVALS', payload: enriched })
    } catch {
      setPesan('Gagal memuat pengajuan presensi manual.')
      setPesanTipe('error')
    } finally {
      setLoading(false)
    }
  }, [isSuperadmin, activeUnitId, dispatch])

  useEffect(() => {
    loadApprovals()
  }, [loadApprovals])

  const counts = useMemo(() => ({
    pending: approvals.filter((a) => a.status === 'pending').length,
    approved: approvals.filter((a) => a.status === 'approved').length,
    rejected: approvals.filter((a) => a.status === 'rejected').length,
    all: approvals.length,
  }), [approvals])

  const visibleList = useMemo(() => {
    if (activeTab === 'all') return approvals
    return approvals.filter((a) => a.status === activeTab)
  }, [approvals, activeTab])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Memuat Persetujuan" detail="Mengambil pengajuan presensi manual…" />
      </div>
    )
  }

  const processDecision = async (approval, decision, reason = '') => {
    if (!approval || !canActOnManualAttendanceApproval(state, approval)) {
      setPesan('Anda tidak berwenang memproses pengajuan ini.')
      setPesanTipe('error')
      return
    }
    setProcessingId(approval.id)
    setPesan('')
    try {
      const changes = {
        status: decision,
        approved_by: String(currentUser?.id ?? currentUser?.username ?? ''),
        approved_by_name: currentUser?.name || currentRole,
        approved_by_role: currentRole,
        approved_at: new Date().toISOString(),
        rejection_reason: decision === 'rejected' ? reason.trim() : null,
        updated_at: new Date().toISOString(),
      }
      const updated = await attendanceApprovalService.updateApproval(approval.id, changes)
      const merged = updated && updated[0] ? { ...approval, ...updated[0], ...changes } : { ...approval, ...changes }

      if (decision === 'approved') {
        const staff = (state.staff || []).find((s) => String(s.id) === String(merged.staff_id))
        const { historyEntry } = await attendanceApprovalService.upsertApprovedAttendance(
          merged,
          staff,
          state.settings,
          { name: currentUser?.name, role: currentRole },
        )
        dispatch({
          type: 'APPLY_APPROVED_MANUAL_ATTENDANCE',
          payload: {
            approval: merged,
            historyEntry,
            todayIso: todayWibISO(Date.now(), state?.settings?.zonaWaktu || 'WIB'),
            changes,
          },
        })
        addActivityLog(
          dispatch,
          state,
          'Setujui',
          'Presensi Manual',
          `Presensi manual ${merged.staff_name} (${merged.tanggal}) disetujui (${currentRole})`,
          currentUser?.name,
          currentRole,
          merged.unit_id,
        )
        setPesan(`Presensi manual ${merged.staff_name} disetujui & masuk ke Rekap.`)
        setPesanTipe('success')
      } else {
        dispatch({
          type: 'UPDATE_ATTENDANCE_APPROVAL_STATUS',
          payload: { id: approval.id, changes },
        })
        addActivityLog(
          dispatch,
          state,
          'Tolak',
          'Presensi Manual',
          `Presensi manual ${merged.staff_name} (${merged.tanggal}) ditolak: ${reason.trim()}`,
          currentUser?.name,
          currentRole,
          merged.unit_id,
        )
        setPesan(`Pengajuan ${merged.staff_name} ditolak.`)
        setPesanTipe('info')
      }
      setRejectTarget(null)
      setRejectReason('')
      setRejectError('')
      await loadApprovals()
    } catch (err) {
      setPesan(err?.message || 'Gagal memproses keputusan.')
      setPesanTipe('error')
    } finally {
      setProcessingId(null)
    }
  }

  return (
    <div className="sp-page pb-10">
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[19px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Persetujuan Presensi
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              {isSuperadmin ? 'Lintas Unit (Override)' : (unit?.nama || 'Unit Sekolah')}
            </span>
          </div>
        </div>
      </section>

      <div className="px-4 flex flex-col gap-3.5">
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
            <Icon name={pesanTipe === 'success' ? 'check_circle' : 'info'} className="text-[16px] shrink-0 mt-0.5" />
            <span>{pesan}</span>
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sp-x-scroll">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap border cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)]'
                  : 'bg-white dark:bg-card text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)]'
              }`}
            >
              {t.label} ({counts[t.id]})
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-center text-xs text-slate-500 py-8">Memuat daftar pengajuan…</p>
        ) : visibleList.length === 0 ? (
          <EmptyState
            ikon="check_circle"
            judul="Tidak ada pengajuan"
            detail={activeTab === 'pending' ? 'Semua presensi manual telah diproses.' : 'Belum ada data pada tab ini.'}
          />
        ) : (
          visibleList.map((a) => {
            const canAct = a.status === 'pending' && canActOnManualAttendanceApproval(state, a)
            const isBusy = processingId === a.id
            return (
              <article key={a.id} className="sp-card p-4 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold text-sp-ink dark:text-white truncate">{a.staff_name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      NIY {a.staff_niy}{isSuperadmin ? ` • ${a.unit_name}` : ''}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border shrink-0 ${
                    a.status === 'approved'
                      ? 'bg-status-success-soft text-status-success-text border-status-success-border'
                      : a.status === 'rejected'
                        ? 'bg-status-danger-soft text-status-danger-text border-status-danger-border'
                        : 'bg-status-warning-soft text-status-warning-text border-status-warning-border'
                  }`}>
                    {a.status === 'approved' ? 'Disetujui' : a.status === 'rejected' ? 'Ditolak' : 'Menunggu'}
                  </span>
                </div>

                <div className="rounded-xl bg-[var(--sp-min-muted)] px-3 py-2 text-[11.5px] flex items-center justify-between tabular-nums">
                  <span className="font-semibold text-sp-ink dark:text-white">{a.tanggal}</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Masuk {a.jam_masuk || '--:--'} • Pulang {a.jam_pulang || '--:--'}
                  </span>
                </div>

                <div className="text-[12px] text-slate-700 dark:text-slate-200 leading-snug">
                  <span className="font-semibold">Alasan: </span>
                  {a.catatan || '-'}
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Diajukan oleh: {a.requested_by_name || 'Admin Unit'}
                </p>

                {a.status === 'rejected' && a.rejection_reason && (
                  <p className="text-[11px] text-status-danger-text bg-status-danger-soft border border-status-danger-border rounded-xl px-2.5 py-1.5">
                    Alasan tolak: {a.rejection_reason}
                  </p>
                )}

                {a.status === 'pending' && (
                  canAct ? (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => { setRejectTarget(a); setRejectReason(''); setRejectError('') }}
                        className="h-10 rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => processDecision(a, 'approved')}
                        className="h-10 rounded-full bg-emerald-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? 'Memproses…' : 'Setujui'}
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 italic">Tidak dapat menyetujui pengajuan milik sendiri.</p>
                  )
                )}
              </article>
            )
          })
        )}
      </div>

      <dialog
        ref={rejectDialogRef}
        aria-labelledby="m-reject-title"
        onClose={() => { setRejectTarget(null); setRejectReason(''); setRejectError('') }}
        className="w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white dark:bg-card text-sp-ink dark:text-white border border-[var(--sp-min-line)] shadow-2xl p-0 backdrop:bg-black/60"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!rejectReason.trim()) {
              setRejectError('Alasan penolakan wajib diisi.')
              return
            }
            processDecision(rejectTarget, 'rejected', rejectReason)
          }}
          className="p-4 flex flex-col gap-3"
        >
          <div>
            <h2 id="m-reject-title" className="text-sm font-bold">Tolak Pengajuan Presensi</h2>
            {rejectTarget && (
              <p className="text-[11px] text-slate-500 mt-0.5">{rejectTarget.staff_name} • {rejectTarget.tanggal}</p>
            )}
          </div>
          <textarea
            rows={3}
            autoFocus
            value={rejectReason}
            onChange={(e) => { setRejectReason(e.target.value); setRejectError('') }}
            placeholder="Tuliskan alasan penolakan…"
            className="w-full p-3 rounded-xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs focus:outline-none focus:border-primary"
          />
          {rejectError && <p role="alert" className="text-[11px] text-status-danger-text">{rejectError}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => { setRejectTarget(null); setRejectReason(''); setRejectError('') }}
              className="h-10 rounded-full bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={processingId === rejectTarget?.id}
              className="h-10 rounded-full bg-rose-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Konfirmasi Tolak
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}
