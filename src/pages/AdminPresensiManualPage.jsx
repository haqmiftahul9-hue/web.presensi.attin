import { useState, useEffect, useCallback, useRef } from 'react'
import {
  useSimPres,
  selectScopedStaff,
  selectCurrentUserRole,
  selectCurrentUser,
  selectActiveUnitId,
  selectActiveUnitLabel,
  selectUnitById,
  addActivityLog,
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ALL_UNITS,
} from '../store/simPresStore.jsx'
import { attendanceApprovalService } from '../services/attendanceApprovalService.js'
import { todayWibISO } from '../utils/dateWib.js'
import { toast } from 'react-hot-toast'

const STATUS_BADGE = {
  approved: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  rejected: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  pending: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
}

function statusLabel(status) {
  if (status === 'approved') return 'Disetujui'
  if (status === 'rejected') return 'Ditolak'
  return 'Menunggu Kepsek'
}

function AdminPresensiManualPage() {
  const { state, dispatch } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const activeUnitId = selectActiveUnitId(state)
  const activeUnitLabel = selectActiveUnitLabel(state)
  const isSuperadmin = currentRole === ROLE_SUPERADMIN
  const isAdminUnit = currentRole === ROLE_ADMIN_UNIT

  const [staffList, setStaffList] = useState([])
  const [approvals, setApprovals] = useState([])
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [selectedStaff, setSelectedStaff] = useState(null)
  const [formError, setFormError] = useState('')
  const [formData, setFormData] = useState({
    tanggal: todayWibISO(Date.now(), state?.settings?.zonaWaktu || 'WIB'),
    jamMasuk: '',
    jamPulang: '',
    statusKehadiran: 'Hadir',
    catatan: '',
  })

  const staffRef = useRef([])
  const unitsRef = useRef([])
  staffRef.current = state.staff || []
  unitsRef.current = state.units || []

  const loadStaff = useCallback(() => {
    const scoped = selectScopedStaff(state)
    const list = scoped
      .filter((s) => s.status === 'Aktif')
      .map((s) => ({
        id: s.id,
        name: s.name,
        niy: s.niy,
        role: s.role,
        unitId: s.unitId,
      }))
    setStaffList(list)
  }, [state.staff, state.currentUser?.role, state.currentUser?.unitId, activeUnitId])

  const loadApprovals = useCallback(async () => {
    setLoading(true)
    try {
      const params = { order: 'created_at.desc' }
      if (isAdminUnit && activeUnitId && activeUnitId !== ALL_UNITS) {
        params.unit_id = activeUnitId
      }
      let data = await attendanceApprovalService.listApprovals(params)
      if (!Array.isArray(data)) data = []

      let filtered = data
      if (isAdminUnit && activeUnitId && activeUnitId !== ALL_UNITS) {
        filtered = data.filter((a) => (a.unit_id || a.unitId) === activeUnitId)
      }

      const staffMap = new Map((staffRef.current || []).map((s) => [String(s.id), s]))
      const unitMap = new Map((unitsRef.current || []).map((u) => [u.id, u.nama]))
      const enriched = filtered.map((a) => {
        const sid = a.staff_id ?? a.staffId
        const uid = a.unit_id || a.unitId
        const staff = staffMap.get(String(sid))
        return {
          ...a,
          staff_id: sid,
          unit_id: uid,
          staff_name: staff ? staff.name : (a.staff_name || '-'),
          staff_niy: staff ? staff.niy : (a.staff_niy || '-'),
          unit_name: unitMap.get(uid) || uid || '-',
          requested_by_name: a.requested_by_name || '-',
        }
      })
      setApprovals(enriched)
      dispatch({ type: 'SYNC_ATTENDANCE_APPROVALS', payload: enriched })
    } catch (err) {
      toast.error('Gagal memuat riwayat pengajuan presensi manual')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [isAdminUnit, activeUnitId, dispatch])

  useEffect(() => {
    loadStaff()
    loadApprovals()
  }, [loadStaff, loadApprovals])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')

    if (!selectedStaff) {
      setFormError('Pilih guru atau pegawai unit terlebih dahulu.')
      document.getElementById('manual-staff')?.focus()
      return
    }
    if (!formData.tanggal) {
      setFormError('Tanggal presensi wajib diisi.')
      document.getElementById('manual-tanggal')?.focus()
      return
    }
    if (!formData.jamMasuk && !formData.jamPulang) {
      setFormError('Minimal isi jam masuk atau jam pulang.')
      document.getElementById('manual-jam-masuk')?.focus()
      return
    }
    const reason = formData.catatan.trim()
    if (reason.length < 5) {
      setFormError('Jelaskan alasan kondisi mendesak / tidak terduga (minimal 5 karakter).')
      document.getElementById('manual-catatan')?.focus()
      return
    }

    const targetUnitId = isAdminUnit ? activeUnitId : (selectedStaff.unitId || activeUnitId)
    if (!targetUnitId || targetUnitId === ALL_UNITS) {
      setFormError('Unit pegawai tidak valid.')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        staff_id: selectedStaff.id,
        staff_name: selectedStaff.name,
        staff_niy: selectedStaff.niy,
        staff_role: selectedStaff.role,
        unit_id: targetUnitId,
        requested_by: String(currentUser?.id ?? currentUser?.username ?? ''),
        requested_by_role: currentRole,
        requested_by_name: currentUser?.name || currentRole,
        tanggal: formData.tanggal,
        jam_masuk: formData.jamMasuk || null,
        jam_pulang: formData.jamPulang || null,
        status_kehadiran: formData.statusKehadiran || 'Hadir',
        status: 'pending',
        method: 'Manual',
        catatan: reason,
        created_at: new Date().toISOString(),
      }

      await attendanceApprovalService.createApproval(payload)

      addActivityLog(
        dispatch,
        state,
        'Ajukan',
        'Presensi Manual',
        `Pengajuan presensi manual untuk ${selectedStaff.name} (${formData.tanggal}) menunggu persetujuan Kepala Sekolah unit`,
        currentUser?.name,
        currentRole,
        targetUnitId,
      )

      toast.success('Pengajuan presensi manual berhasil dikirim, menunggu persetujuan Kepala Sekolah.')
      setFormData({
        tanggal: todayWibISO(Date.now(), state?.settings?.zonaWaktu || 'WIB'),
        jamMasuk: '',
        jamPulang: '',
        statusKehadiran: 'Hadir',
        catatan: '',
      })
      setSelectedStaff(null)
      await loadApprovals()
    } catch (err) {
      const msg = err?.message || 'Gagal mengajukan presensi manual.'
      setFormError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleCancel = async (id) => {
    if (!window.confirm('Batalkan pengajuan presensi manual ini?')) return
    try {
      await attendanceApprovalService.deleteApproval(id)
      toast.success('Pengajuan presensi manual dibatalkan.')
      await loadApprovals()
    } catch (err) {
      toast.error(err?.message || 'Gagal membatalkan pengajuan.')
    }
  }

  return (
    <div className="px-space-xl py-space-lg max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">Pengajuan Presensi Manual</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {isAdminUnit
              ? `Khusus kondisi mendesak & tidak terduga di ${activeUnitLabel}. Wajib disetujui Kepala Sekolah unit sebelum masuk ke Rekap Presensi.`
              : 'Ajukan koreksi presensi manual untuk kondisi mendesak. Menunggu persetujuan Kepala Sekolah unit (Superadmin dapat monitor/override).'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => { loadStaff(); loadApprovals() }}
          className="h-9 px-4 rounded-lg bg-card border border-border text-foreground hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          <span>Segarkan</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Pengajuan */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-card p-5 sm:p-6 rounded-xl border border-border shadow-xs">
            <h2 className="text-base font-bold text-foreground mb-4" id="manual-form-heading">
              Form Pengajuan Presensi Manual
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4" aria-labelledby="manual-form-heading" noValidate>
              {formError && (
                <div role="alert" className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="manual-staff" className="block text-xs font-semibold text-foreground mb-1.5">
                    Guru / Pegawai <span className="text-destructive">*</span>
                  </label>
                  <select
                    id="manual-staff"
                    name="staff_id"
                    value={selectedStaff?.id || ''}
                    onChange={(e) => {
                      setSelectedStaff(staffList.find((s) => String(s.id) === e.target.value) || null)
                      setFormError('')
                    }}
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm focus:ring-2 focus:ring-primary/30"
                    disabled={submitting}
                    required
                  >
                    <option value="">Pilih guru / pegawai unit...</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.niy})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="manual-tanggal" className="block text-xs font-semibold text-foreground mb-1.5">
                    Tanggal <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="manual-tanggal"
                    name="tanggal"
                    type="date"
                    value={formData.tanggal}
                    onChange={(e) => {
                      setFormData({ ...formData, tanggal: e.target.value })
                      setFormError('')
                    }}
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm focus:ring-2 focus:ring-primary/30"
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="manual-status" className="block text-xs font-semibold text-foreground mb-1.5">
                    Keterangan Status
                  </label>
                  <select
                    id="manual-status"
                    name="status_kehadiran"
                    value={formData.statusKehadiran}
                    onChange={(e) => setFormData({ ...formData, statusKehadiran: e.target.value })}
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm focus:ring-2 focus:ring-primary/30"
                    disabled={submitting}
                  >
                    <option value="Hadir">Hadir</option>
                    <option value="Terlambat">Hadir Terlambat</option>
                    <option value="Dinas Luar">Dinas Luar</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="manual-jam-masuk" className="block text-xs font-semibold text-foreground mb-1.5">
                    Jam Masuk
                  </label>
                  <input
                    id="manual-jam-masuk"
                    name="jam_masuk"
                    type="time"
                    value={formData.jamMasuk}
                    onChange={(e) => {
                      setFormData({ ...formData, jamMasuk: e.target.value })
                      setFormError('')
                    }}
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm focus:ring-2 focus:ring-primary/30"
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label htmlFor="manual-jam-pulang" className="block text-xs font-semibold text-foreground mb-1.5">
                    Jam Pulang
                  </label>
                  <input
                    id="manual-jam-pulang"
                    name="jam_pulang"
                    type="time"
                    value={formData.jamPulang}
                    onChange={(e) => {
                      setFormData({ ...formData, jamPulang: e.target.value })
                      setFormError('')
                    }}
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm focus:ring-2 focus:ring-primary/30"
                    disabled={submitting}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="manual-catatan" className="block text-xs font-semibold text-foreground mb-1.5">
                  Alasan Kondisi Mendesak / Tidak Terduga <span className="text-destructive">*</span>
                </label>
                <textarea
                  id="manual-catatan"
                  name="catatan"
                  value={formData.catatan}
                  onChange={(e) => {
                    setFormData({ ...formData, catatan: e.target.value })
                    setFormError('')
                  }}
                  aria-describedby="manual-catatan-help"
                  rows={3}
                  minLength={5}
                  required
                  className="w-full min-h-[96px] rounded-lg border border-input bg-background p-3 text-xs sm:text-sm focus:ring-2 focus:ring-primary/30"
                  placeholder="Contoh: Ponsel rusak/hilang saat tiba di sekolah, pemadaman listrik/jaringan sekolah, tugas mendadak dari dinas..."
                  disabled={submitting}
                />
                <p id="manual-catatan-help" className="text-[11px] text-muted-foreground mt-1">
                  Wajib minimal 5 karakter sebagai bahan pertimbangan Kepala Sekolah unit.
                </p>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">send</span>
                  <span>{submitting ? 'Mengirim Pengajuan…' : 'Ajukan ke Kepala Sekolah'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Riwayat Pengajuan */}
          <div className="bg-card p-5 sm:p-6 rounded-xl border border-border shadow-xs">
            <h2 className="text-base font-bold text-foreground mb-4">Riwayat Pengajuan Presensi Manual</h2>
            {loading ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
                Memuat riwayat pengajuan…
              </div>
            ) : approvals.length === 0 ? (
              <div className="text-center py-8 text-xs text-muted-foreground">
                Belum ada pengajuan presensi manual di unit ini.
              </div>
            ) : (
              <div className="overflow-x-auto" role="region" aria-label="Riwayat pengajuan presensi manual" tabIndex={0}>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left border-b border-border text-muted-foreground uppercase text-[11px]">
                      <th className="pb-2.5 pr-3 font-semibold">Pegawai</th>
                      {!isAdminUnit && <th className="pb-2.5 pr-3 font-semibold">Unit</th>}
                      <th className="pb-2.5 pr-3 font-semibold">Tanggal</th>
                      <th className="pb-2.5 pr-3 font-semibold">Masuk / Pulang</th>
                      <th className="pb-2.5 pr-3 font-semibold">Alasan</th>
                      <th className="pb-2.5 pr-3 font-semibold">Status</th>
                      <th className="pb-2.5 pr-3 font-semibold">Diproses</th>
                      <th className="pb-2.5 text-center font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {approvals.map((a) => (
                      <tr key={a.id} className="hover:bg-muted/40">
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-foreground">{a.staff_name || '-'}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">{a.staff_niy || '-'}</div>
                        </td>
                        {!isAdminUnit && <td className="py-3 pr-3 text-muted-foreground">{a.unit_name || '-'}</td>}
                        <td className="py-3 pr-3 text-foreground whitespace-nowrap">{a.tanggal}</td>
                        <td className="py-3 pr-3 text-muted-foreground whitespace-nowrap tabular-nums">
                          {a.jam_masuk || '--:--'} / {a.jam_pulang || '--:--'}
                        </td>
                        <td className="py-3 pr-3 max-w-[220px]">
                          <p className="text-foreground break-words">{a.catatan || '-'}</p>
                          {a.status === 'rejected' && a.rejection_reason && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                              Alasan tolak: {a.rejection_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_BADGE[a.status] || STATUS_BADGE.pending}`}>
                            {statusLabel(a.status)}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-[11px] text-muted-foreground whitespace-nowrap">
                          {a.approved_by_name ? `${a.approved_by_name} (${a.approved_by_role || 'Kepsek'})` : '-'}
                        </td>
                        <td className="py-3 text-center whitespace-nowrap">
                          {a.status === 'pending' && (isAdminUnit || isSuperadmin) ? (
                            <button
                              type="button"
                              onClick={() => handleCancel(a.id)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700 cursor-pointer"
                            >
                              Batalkan
                            </button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Info Alur */}
        <div className="space-y-4">
          <div className="bg-card p-5 rounded-xl border border-border shadow-xs">
            <h3 className="font-bold text-sm text-foreground mb-3">Alur Persetujuan</h3>
            <ol className="space-y-2 text-xs text-muted-foreground list-decimal list-inside leading-relaxed">
              <li>Admin Unit memilih guru/pegawai aktif di unitnya.</li>
              <li>Isi tanggal, jam masuk/pulang, dan alasan kondisi mendesak.</li>
              <li>Pengajuan dikirim dengan status <strong>Menunggu Kepsek</strong>.</li>
              <li>Kepala Sekolah unit meninjau dari Mobile atau Portal Desktop.</li>
              <li>Jika <strong>Disetujui</strong>, presensi otomatis masuk ke <strong>Rekap Presensi</strong> unit.</li>
              <li>Superadmin tetap dapat memantau dan melakukan override lintas unit bila diperlukan.</li>
            </ol>
          </div>
          <div className="bg-amber-50 dark:bg-amber-500/10 p-4 rounded-xl border border-amber-200 dark:border-amber-500/30">
            <h3 className="font-bold text-xs text-amber-900 dark:text-amber-200 mb-1.5 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px]">shield</span>
              Kontrol Keamanan
            </h3>
            <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
              Admin Unit tidak dapat menyetujui pengajuannya sendiri. Presensi manual baru dihitung pada Rekap setelah mendapat persetujuan Kepala Sekolah unit (atau override Superadmin).
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default AdminPresensiManualPage
