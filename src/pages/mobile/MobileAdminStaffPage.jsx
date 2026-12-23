import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional,
  selectActiveUnitId,
  selectUnitById,
  selectScopedStaff,
  selectCurrentUserRole,
  canAdminUnitManageStaff,
  addActivityLog,
  ROLE_SUPERADMIN,
} from '../../store/simPresStore.jsx'
import { getEmployeeGreeting } from '../../data/sapaanPegawai.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { EmptyState, LoadingState } from '../../components/mobile/Feedback.jsx'
import AddEmployeeModal from '../../components/AddEmployeeModal.jsx'
import EditEmployeeModal from '../../components/EditEmployeeModal.jsx'
import DetailEmployeeModal from '../../components/DetailEmployeeModal.jsx'
import DeleteConfirmationModal from '../../components/DeleteConfirmationModal.jsx'
import ResetStaffPasswordModal from '../../components/ResetStaffPasswordModal.jsx'
import ImportModal from '../../components/ImportModal.jsx'

export default function MobileAdminStaffPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const currentRole = state ? selectCurrentUserRole(state) : ''
  const activeUnitId = state ? selectActiveUnitId(state) : null
  const unit = state && activeUnitId ? selectUnitById(state, activeUnitId) : null
  const isSuperadmin = currentRole === ROLE_SUPERADMIN

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [modal, setModal] = useState(null)
  const [modalStaff, setModalStaff] = useState(null)
  const [showImport, setShowImport] = useState(false)
  const [pesan, setPesan] = useState('')

  const scopedStaff = useMemo(() => (state ? selectScopedStaff(state) : []), [state])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return scopedStaff.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false
      if (!q) return true
      return (
        String(s.name || '').toLowerCase().includes(q) ||
        String(s.niy || '').toLowerCase().includes(q) ||
        String(s.role || '').toLowerCase().includes(q)
      )
    })
  }, [scopedStaff, search, statusFilter])

  const aktifCount = useMemo(
    () => scopedStaff.filter((s) => s.status === 'Aktif').length,
    [scopedStaff],
  )

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Memuat Data Pegawai" detail="Mengambil daftar guru & pegawai unit…" />
      </div>
    )
  }

  const closeAll = () => {
    setModal(null)
    setModalStaff(null)
  }

  const flash = (msg) => {
    setPesan(msg)
    setTimeout(() => setPesan(''), 4000)
  }

  const handleAdd = (newStaff) => {
    dispatch({ type: 'ADD_STAFF', payload: newStaff })
    addActivityLog(
      dispatch,
      state,
      'Tambah',
      `Pegawai • ${newStaff.name}`,
      `Tambah pegawai baru NIY ${newStaff.niy} (${newStaff.role}) di unit ${unit?.nama || activeUnitId}`,
      null,
      null,
      activeUnitId,
    )
    closeAll()
    flash(`Pegawai ${newStaff.name} berhasil ditambahkan.`)
  }

  const handleSaveEdit = (updated) => {
    dispatch({ type: 'UPDATE_STAFF', payload: updated })
    addActivityLog(
      dispatch,
      state,
      'Ubah',
      `Pegawai • ${updated.name}`,
      `Perbarui data pegawai NIY ${updated.niy} di unit ${unit?.nama || activeUnitId}`,
      null,
      null,
      updated.unitId,
    )
    closeAll()
    flash(`Data ${getEmployeeGreeting(updated)} berhasil diperbarui.`)
  }

  const handleToggleStatus = (staff) => {
    const nextStatus = staff.status === 'Aktif' ? 'Nonaktif' : 'Aktif'
    dispatch({ type: 'UPDATE_STAFF', payload: { ...staff, status: nextStatus } })
    addActivityLog(
      dispatch,
      state,
      nextStatus === 'Nonaktif' ? 'Nonaktifkan' : 'Aktifkan',
      `Pegawai • ${staff.name}`,
      `Ubah status pegawai NIY ${staff.niy} menjadi ${nextStatus}`,
      null,
      null,
      staff.unitId,
    )
    closeAll()
    flash(`Status ${getEmployeeGreeting(staff)} diubah menjadi ${nextStatus}.`)
  }

  const handleDelete = (staff) => {
    dispatch({ type: 'DELETE_STAFF', payload: staff.id })
    addActivityLog(
      dispatch,
      state,
      'Hapus',
      `Pegawai • ${staff.name}`,
      `Hapus permanen pegawai NIY ${staff.niy}`,
      null,
      null,
      staff.unitId,
    )
    closeAll()
    flash(`Pegawai ${getEmployeeGreeting(staff)} dihapus.`)
  }

  const handleResetPassword = ({ staff, password, resetAttendance }) => {
    dispatch({
      type: 'RESET_STAFF_PASSWORD',
      payload: { staffId: staff.id, niy: staff.niy, password, mustChangePassword: false },
    })
    if (resetAttendance) {
      dispatch({
        type: 'UPDATE_STAFF',
        payload: { ...staff, masuk: null, method: null, lateMinutes: 0, alpha: false, outsideRadius: false },
      })
    }
    addActivityLog(
      dispatch,
      state,
      'Reset Sandi',
      `Pegawai • ${staff.name}`,
      `Reset kata sandi mobile pegawai NIY ${staff.niy}${resetAttendance ? ' & reset presensi hari ini' : ''}`,
      null,
      null,
      staff.unitId,
    )
    closeAll()
    flash(`Kata sandi mobile ${getEmployeeGreeting(staff)} berhasil direset.`)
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
              Data Guru & Pegawai
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              Khusus unit {unit?.nama || '-'} • {aktifCount} aktif / {scopedStaff.length} total
            </span>
          </div>
        </div>
      </section>

      <div className="px-4 flex flex-col gap-3.5">
        {pesan && (
          <div
            role="status"
            className="rounded-2xl bg-status-success-soft text-status-success-bright border border-status-success-border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2"
          >
            <Icon name="check_circle" className="text-[16px] shrink-0" />
            <span>{pesan}</span>
          </div>
        )}

        {/* Tombol Aksi Utama */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setModal('add')}
            className="h-11 rounded-2xl bg-[var(--sp-min-navy)] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Icon name="person_add" className="text-[17px]" />
            <span>Tambah Pegawai</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="h-11 rounded-2xl bg-status-success-soft text-status-success-text border border-status-success-border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Icon name="upload_file" className="text-[17px]" />
            <span>Import Excel</span>
          </button>
        </div>

        {/* Search & Filter */}
        <div className="relative">
          <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-[17px]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, NIY, atau jabatan…"
            className="w-full h-11 pl-11 pr-4 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-[14px] text-sp-ink dark:text-white"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {[
              { id: 'all', label: `Semua (${scopedStaff.length})` },
              { id: 'Aktif', label: `Aktif (${aktifCount})` },
              { id: 'Nonaktif', label: `Nonaktif (${scopedStaff.length - aktifCount})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                  statusFilter === t.id
                    ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)]'
                    : 'bg-white dark:bg-card text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Link to="/data-guru-dan-pegawai" className="text-[11px] font-semibold text-primary shrink-0">
            Desktop
          </Link>
        </div>

        {/* Info Pembatasan */}
        {!isSuperadmin && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 px-0.5 leading-snug">
            Admin Unit hanya mengelola pegawai non-struktural di unitnya sendiri. Hapus permanen & perubahan jabatan Kepala Sekolah/Admin khusus Superadmin.
          </p>
        )}

        {/* Daftar Kartu Pegawai */}
        <div className="flex flex-col gap-2.5">
          {filtered.length === 0 ? (
            <EmptyState
              ikon="badge"
              judul="Tidak ada pegawai"
              detail="Tidak ada pegawai di unit ini yang cocok dengan filter Anda."
            />
          ) : (
            filtered.map((s) => {
              const canManage = isSuperadmin || canAdminUnitManageStaff(state, s)
              const isAktif = s.status === 'Aktif'
              return (
                <article key={s.id} className="sp-card p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center gap-3">
                    <StaffAvatar
                      staff={s}
                      size="w-10 h-10"
                      textClass="font-label-sm text-xs font-bold"
                      ring="ring-1 ring-[var(--sp-min-line)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold text-sp-ink dark:text-white truncate">{s.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {s.role} • <span className="font-mono">{s.niy}</span>
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      isAktif
                        ? 'bg-status-success-soft text-status-success-text border-status-success-border'
                        : 'bg-[var(--sp-min-muted)] text-slate-500 border-[var(--sp-min-line)]'
                    }`}>
                      {s.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--sp-min-line)]">
                    <button
                      type="button"
                      onClick={() => { setModalStaff(s); setModal('detail') }}
                      className="h-8 px-3 rounded-full bg-[var(--sp-min-muted)] text-sp-ink dark:text-white border border-[var(--sp-min-line)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Icon name="visibility" className="text-[14px]" />
                      <span>Detail</span>
                    </button>
                    {canManage ? (
                      <>
                        <button
                          type="button"
                          onClick={() => { setModalStaff(s); setModal('edit') }}
                          className="h-8 px-3 rounded-full bg-[var(--sp-min-ice)] text-primary border border-[var(--sp-min-ice-border)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Icon name="edit" className="text-[14px]" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setModalStaff(s); setModal('reset') }}
                          className="h-8 px-3 rounded-full bg-status-warning-soft text-status-warning-text border border-status-warning-border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Icon name="lock_reset" className="text-[14px]" />
                          <span>Reset Sandi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setModalStaff(s); setModal('delete') }}
                          className={`h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 border cursor-pointer ${
                            isAktif
                              ? 'bg-status-danger-soft text-status-danger-text border-status-danger-border'
                              : 'bg-status-success-soft text-status-success-text border-status-success-border'
                          }`}
                        >
                          <Icon name={isAktif ? 'block' : 'check_circle'} className="text-[14px]" />
                          <span>{isAktif ? 'Nonaktif' : 'Aktifkan'}</span>
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 ml-auto">
                        <Icon name="lock" className="text-[13px]" />
                        <span>Akun Struktural</span>
                      </span>
                    )}
                  </div>
                </article>
              )
            })
          )}
        </div>
      </div>

      {typeof document !== 'undefined' && createPortal(
        <>
          {modal === 'add' && (
            <AddEmployeeModal onClose={closeAll} onSave={handleAdd} />
          )}
          {modal === 'detail' && modalStaff && (
            <DetailEmployeeModal staff={modalStaff} onClose={closeAll} />
          )}
          {modal === 'edit' && modalStaff && (
            <EditEmployeeModal staff={modalStaff} onClose={closeAll} onSave={handleSaveEdit} />
          )}
          {modal === 'reset' && modalStaff && (
            <ResetStaffPasswordModal staff={modalStaff} onClose={closeAll} onConfirm={handleResetPassword} />
          )}
          {modal === 'delete' && modalStaff && (
            <DeleteConfirmationModal
              staff={modalStaff}
              canHardDelete={isSuperadmin}
              onCancel={closeAll}
              onDelete={handleDelete}
              onToggleStatus={handleToggleStatus}
            />
          )}
          <ImportModal
            show={showImport}
            onClose={() => setShowImport(false)}
            onImported={() => flash('Data pegawai berhasil diimpor ke unit ini.')}
          />
        </>,
        document.body,
      )}
    </div>
  )
}
