import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  useSimPres,
  selectCurrentUser,
  selectCurrentUserRole,
  selectActiveUnitId,
  selectActiveUnitLabel,
  selectUnitById,
  addActivityLog,
  canActOnManualAttendanceApproval,
  ROLE_SUPERADMIN,
  ROLE_KEPALA_SEKOLAH,
  ALL_UNITS,
} from '../store/simPresStore.jsx'
import { attendanceApprovalService } from '../services/attendanceApprovalService.js'
import { todayWibISO } from '../utils/dateWib.js'
import UnitFilterBar from '../components/UnitFilterBar.jsx'
import { toast } from 'react-hot-toast'

const TABS = [
  { id: 'pending', label: 'Menunggu' },
  { id: 'approved', label: 'Disetujui' },
  { id: 'rejected', label: 'Ditolak' },
  { id: 'all', label: 'Semua' },
]

function AttendanceApprovalsPage() {
  const { state, dispatch } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const activeUnitId = selectActiveUnitId(state)
  const activeUnitLabel = selectActiveUnitLabel(state)
  const isSuperadmin = currentRole === ROLE_SUPERADMIN
  const isKepsek = currentRole === ROLE_KEPALA_SEKOLAH

  const [approvals, setApprovals] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('pending')
  const [processing, setProcessing] = useState(new Set())
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState('')
  const rejectDialogRef = useRef(null)

  useEffect(() => {
    const dlg = rejectDialogRef.current
    if (!dlg) return
    if (rejectTarget && !dlg.open) {
      dlg.showModal()
    } else if (!rejectTarget && dlg.open) {
      dlg.close()
    }
  }, [rejectTarget])

  const loadApprovals = useCallback(async () => {
    setLoading(true)
    try {
      const params = { order: 'created_at.desc' }
      if (!isSuperadmin && activeUnitId && activeUnitId !== ALL_UNITS) {
        params.unit_id = activeUnitId
      }
      let data = await attendanceApprovalService.listApprovals(params)
      if (!Array.isArray(data)) data = []

      const staffMap = new Map((state.staff || []).map((s) => [String(s.id), s]))
      const enriched = data.map((a) => {
        const sid = a.staff_id ?? a.staffId
        const uid = a.unit_id || a.unitId
        const staff = staffMap.get(String(sid))
        const unit = selectUnitById(state, uid)
        return {
          ...a,
          staff_id: sid,
          unit_id: uid,
          staff_name: staff ? staff.name : (a.staff_name || '-'),
          staff_niy: staff ? staff.niy : (a.staff_niy || '-'),
          staff_role: staff ? staff.role : (a.staff_role || '-'),
          unit_name: unit?.nama || uid || '-',
          requested_by_name: a.requested_by_name || '-',
        }
      })
      setApprovals(enriched)
      dispatch({ type: 'SYNC_ATTENDANCE_APPROVALS', payload: enriched })
    } catch (err) {
      toast.error('Gagal memuat persetujuan presensi manual')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [state.staff, state.units, isSuperadmin, activeUnitId, dispatch])

  useEffect(() => {
    loadApprovals()
  }, [loadApprovals])

  const unitFiltered = useMemo(() => {
    if (isSuperadmin) {
      if (activeUnitId === ALL_UNITS) return approvals
      return approvals.filter((a) => a.unit_id === activeUnitId)
    }
    return approvals.filter((a) => a.unit_id === activeUnitId)
  }, [approvals, isSuperadmin, activeUnitId])

  const counts = useMemo(() => ({
    pending: unitFiltered.filter((a) => a.status === 'pending').length,
    approved: unitFiltered.filter((a) => a.status === 'approved').length,
    rejected: unitFiltered.filter((a) => a.status === 'rejected').length,
    all: unitFiltered.length,
  }), [unitFiltered])

  const visibleApprovals = useMemo(() => {
    if (activeTab === 'all') return unitFiltered
    return unitFiltered.filter((a) => a.status === activeTab)
  }, [unitFiltered, activeTab])

  const handleAction = async (approval, action, reasonText = '') => {
    if (!approval || !canActOnManualAttendanceApproval(state, approval)) {
      toast.error('Anda tidak berwenang memproses pengajuan ini.')
      return
    }

    const approvalId = approval.id
    setProcessing((prev) => new Set([...prev, approvalId]))
    try {
      const changes = {
        status: action,
        approved_by: String(currentUser?.id ?? currentUser?.username ?? ''),
        approved_by_name: currentUser?.name || currentRole,
        approved_by_role: currentRole,
        approved_at: new Date().toISOString(),
        rejection_reason: action === 'rejected' ? reasonText.trim() : null,
        updated_at: new Date().toISOString(),
      }

      const updated = await attendanceApprovalService.updateApproval(approvalId, changes)
      const merged = updated && updated[0] ? { ...approval, ...updated[0], ...changes } : { ...approval, ...changes }

      if (action === 'approved') {
        const staff = (state.staff || []).find((s) => String(s.id) === String(merged.staff_id))
        const { historyEntry } = await attendanceApprovalService.upsertApprovedAttendance(
          merged,
          staff,
          state.settings,
          { name: currentUser?.name, role: currentRole },
        )
        const todayIso = todayWibISO(Date.now(), state?.settings?.zonaWaktu || 'WIB')
        dispatch({
          type: 'APPLY_APPROVED_MANUAL_ATTENDANCE',
          payload: { approval: merged, historyEntry, todayIso, changes },
        })
        addActivityLog(
          dispatch,
          state,
          'Setujui',
          'Presensi Manual',
          `Presensi manual ${merged.staff_name} pada ${merged.tanggal} disetujui (${currentRole})`,
          currentUser?.name,
          currentRole,
          merged.unit_id,
        )
        toast.success(`Presensi manual ${merged.staff_name} disetujui & masuk ke Rekap.`)
      } else {
        dispatch({
          type: 'UPDATE_ATTENDANCE_APPROVAL_STATUS',
          payload: { id: approvalId, changes },
        })
        addActivityLog(
          dispatch,
          state,
          'Tolak',
          'Presensi Manual',
          `Presensi manual ${merged.staff_name} pada ${merged.tanggal} ditolak: ${reasonText.trim()}`,
          currentUser?.name,
          currentRole,
          merged.unit_id,
        )
        toast.success(`Pengajuan presensi manual ${merged.staff_name} ditolak.`)
      }

      setRejectTarget(null)
      setRejectReason('')
      setRejectError('')
      await loadApprovals()
    } catch (err) {
      toast.error(err?.message || 'Gagal memproses persetujuan presensi manual.')
    } finally {
      setProcessing((prev) => {
        const next = new Set(prev)
        next.delete(approvalId)
        return next
      })
    }
  }

  const submitReject = (e) => {
    e.preventDefault()
    if (!rejectReason.trim()) {
      setRejectError('Alasan penolakan wajib diisi.')
      return
    }
    handleAction(rejectTarget, 'rejected', rejectReason)
  }

  return (
    <div className="px-space-xl py-space-lg max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">Persetujuan Presensi Manual</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {isKepsek
              ? `Tinjau pengajuan presensi manual kondisi mendesak dari Admin Unit ${activeUnitLabel}. Disetujui otomatis tercatat ke Rekap Presensi.`
              : 'Monitor dan override persetujuan presensi manual lintas seluruh unit sekolah.'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadApprovals}
          className="h-9 px-4 rounded-lg bg-card border border-border text-foreground hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          <span>Segarkan</span>
        </button>
      </div>

      <UnitFilterBar items={approvals} unitAccessor={(a) => a.unit_id} countLabel="pengajuan" compact />

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => {
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                active
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>{t.label}</span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'}`}>
                {counts[t.id]}
              </span>
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-xs text-muted-foreground">
          Memuat daftar pengajuan presensi manual…
        </div>
      ) : visibleApprovals.length === 0 ? (
        <div className="bg-card p-10 rounded-xl border border-border text-center">
          <span className="material-symbols-outlined text-[36px] text-emerald-500">check_circle</span>
          <h3 className="text-sm font-bold text-foreground mt-2">Tidak ada pengajuan</h3>
          <p className="text-xs text-muted-foreground mt-1">
            {activeTab === 'pending'
              ? 'Semua pengajuan presensi manual telah diproses.'
              : 'Belum ada data pada tab status ini.'}
          </p>
        </div>
      ) : (
        <div className="bg-card rounded-xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto" role="region" aria-label="Tabel persetujuan presensi manual" tabIndex={0}>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left bg-muted/60 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                  <th className="py-3 px-4">Pegawai</th>
                  {isSuperadmin && <th className="py-3 px-3">Unit</th>}
                  <th className="py-3 px-3">Tanggal</th>
                  <th className="py-3 px-3">Masuk / Pulang</th>
                  <th className="py-3 px-3">Alasan Mendesak</th>
                  <th className="py-3 px-3">Diajukan Oleh</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleApprovals.map((a) => {
                  const canAct = a.status === 'pending' && canActOnManualAttendanceApproval(state, a)
                  const isBusy = processing.has(a.id)
                  return (
                    <tr key={a.id} className="hover:bg-muted/40">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{a.staff_name}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">{a.staff_niy}</div>
                      </td>
                      {isSuperadmin && <td className="py-3 px-3 text-muted-foreground">{a.unit_name}</td>}
                      <td className="py-3 px-3 whitespace-nowrap text-foreground">{a.tanggal}</td>
                      <td className="py-3 px-3 whitespace-nowrap text-muted-foreground tabular-nums">
                        {a.jam_masuk || '--:--'} / {a.jam_pulang || '--:--'}
                      </td>
                      <td className="py-3 px-3 max-w-[260px]">
                        <p className="text-foreground break-words">{a.catatan || '-'}</p>
                        {a.status === 'rejected' && a.rejection_reason && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                            Alasan tolak: {a.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-muted-foreground">
                        <div>{a.requested_by_name}</div>
                        <div className="text-[10.5px]">{new Date(a.created_at).toLocaleDateString('id-ID')}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          a.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                            : a.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                              : 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                        }`}>
                          {a.status === 'approved' ? 'Disetujui' : a.status === 'rejected' ? 'Ditolak' : 'Menunggu'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {a.status === 'pending' ? (
                          canAct ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleAction(a, 'approved')}
                                disabled={isBusy}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                              >
                                {isBusy ? '…' : 'Setujui'}
                              </button>
                              <button
                                type="button"
                                onClick={() => { setRejectTarget(a); setRejectReason(''); setRejectError('') }}
                                disabled={isBusy}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                              >
                                Tolak
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Tidak dapat disetujui sendiri</span>
                          )
                        ) : (
                          <span className="text-[11px] text-muted-foreground">{a.approved_by_name || '—'}</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Alasan Penolakan (native <dialog>) */}
      <dialog
        ref={rejectDialogRef}
        aria-labelledby="reject-dialog-title"
        onClose={() => { setRejectTarget(null); setRejectReason(''); setRejectError('') }}
        className="w-full max-w-md rounded-2xl bg-card text-foreground border border-border shadow-2xl p-0 backdrop:bg-black/60 backdrop:backdrop-blur-xs"
      >
        <form onSubmit={submitReject} className="p-5 space-y-4">
          <div>
            <h2 id="reject-dialog-title" className="text-base font-bold text-foreground">
              Tolak Pengajuan Presensi Manual
            </h2>
            {rejectTarget && (
              <p className="text-xs text-muted-foreground mt-1">
                {rejectTarget.staff_name} • {rejectTarget.tanggal}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="reject-reason-input" className="block text-xs font-semibold text-foreground mb-1.5">
              Alasan Penolakan <span className="text-destructive">*</span>
            </label>
            <textarea
              id="reject-reason-input"
              rows={3}
              autoFocus
              value={rejectReason}
              onChange={(e) => { setRejectReason(e.target.value); setRejectError('') }}
              placeholder="Tuliskan alasan penolakan agar Admin Unit dapat menindaklanjuti…"
              className="w-full rounded-lg border border-input bg-background p-3 text-xs focus:ring-2 focus:ring-primary/30"
            />
            {rejectError && <p role="alert" className="text-[11px] text-destructive mt-1">{rejectError}</p>}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => { setRejectTarget(null); setRejectReason(''); setRejectError('') }}
              className="h-9 px-4 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={rejectTarget && processing.has(rejectTarget.id)}
              className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              Konfirmasi Tolak
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}

export default AttendanceApprovalsPage
