import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  useSimPres,
  selectScopedClasses,
  selectScopedStudents,
  selectScopedSchedules,
  selectScopedStaff,
  selectVisibleUnits,
  selectActiveUnitId,
  selectSearchTerm,
  selectCurrentUser,
  selectCurrentUserRole,
  hasPermission,
  addActivityLog,
  ALL_UNITS,
} from '../../store/simPresStore.jsx'
import { DEFAULT_ACADEMIC_YEAR } from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import UnitFilterBar from '../../components/UnitFilterBar.jsx'

function AkademikKelasPage() {
  const { state, dispatch } = useSimPres()
  const classes = selectScopedClasses(state)
  const students = selectScopedStudents(state)
  const schedules = selectScopedSchedules(state)
  const staffList = selectScopedStaff(state).filter((s) => s.status === 'Aktif')
  const visibleUnits = selectVisibleUnits(state)
  const activeUnitId = selectActiveUnitId(state)
  const searchTerm = selectSearchTerm(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)

  const canAdd = hasPermission(state, currentRole, 'akademikKelas', 'add')
  const canEdit = hasPermission(state, currentRole, 'akademikKelas', 'edit')
  const canDelete = hasPermission(state, currentRole, 'akademikKelas', 'delete')

  const [filterYear, setFilterYear] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const defaultUnitId =
    activeUnitId !== ALL_UNITS ? activeUnitId : (visibleUnits[0]?.id || 'sd')

  const [form, setForm] = useState({
    unitId: defaultUnitId,
    name: '',
    gradeLevel: '',
    academicYear: DEFAULT_ACADEMIC_YEAR,
    homeroomTeacherId: '',
    roomName: '',
    capacity: 28,
    isActive: true,
  })

  const academicYears = useMemo(() => {
    const years = new Set([DEFAULT_ACADEMIC_YEAR, ...classes.map((c) => c.academicYear).filter(Boolean)])
    return Array.from(years)
  }, [classes])

  const filtered = useMemo(() => {
    const q = String(searchTerm || '').trim().toLowerCase()
    return classes.filter((c) => {
      if (filterYear !== 'all' && c.academicYear !== filterYear) return false
      if (filterStatus === 'active' && c.isActive === false) return false
      if (filterStatus === 'inactive' && c.isActive !== false) return false
      if (!q) return true
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.gradeLevel || '').toLowerCase().includes(q) ||
        String(c.homeroomTeacherName || '').toLowerCase().includes(q) ||
        String(c.roomName || '').toLowerCase().includes(q)
      )
    })
  }, [classes, filterYear, filterStatus, searchTerm])

  const teachersForFormUnit = useMemo(() => {
    return (state.staff || []).filter(
      (s) => s.status === 'Aktif' && (!form.unitId || s.unitId === form.unitId)
    )
  }, [state.staff, form.unitId])

  const openCreate = () => {
    setEditing(null)
    setForm({
      unitId: defaultUnitId,
      name: '',
      gradeLevel: '',
      academicYear: DEFAULT_ACADEMIC_YEAR,
      homeroomTeacherId: '',
      roomName: '',
      capacity: 28,
      isActive: true,
    })
    setShowModal(true)
  }

  const openEdit = (cls) => {
    setEditing(cls)
    setForm({
      unitId: cls.unitId || defaultUnitId,
      name: cls.name || '',
      gradeLevel: cls.gradeLevel || '',
      academicYear: cls.academicYear || DEFAULT_ACADEMIC_YEAR,
      homeroomTeacherId: cls.homeroomTeacherId ? String(cls.homeroomTeacherId) : '',
      roomName: cls.roomName || '',
      capacity: cls.capacity || 28,
      isActive: cls.isActive !== false,
    })
    setShowModal(true)
  }

  const handleSave = (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.gradeLevel.trim()) {
      toast.error('Nama kelas dan tingkat wajib diisi.')
      return
    }
    const cleanName = form.name.trim()
    const cleanYear = form.academicYear.trim() || DEFAULT_ACADEMIC_YEAR
    const duplicateClass = (state.classes || []).some(
      (c) =>
        c.unitId === form.unitId &&
        String(c.name || '').trim().toLowerCase() === cleanName.toLowerCase() &&
        String(c.academicYear || DEFAULT_ACADEMIC_YEAR).trim() === cleanYear &&
        (!editing || c.id !== editing.id)
    )
    if (duplicateClass) {
      toast.error(`Kelas "${cleanName}" pada tahun ajaran ${cleanYear} sudah ada di unit ini.`)
      return
    }
    const teacher = (state.staff || []).find((s) => String(s.id) === String(form.homeroomTeacherId)) || null
    const payload = {
      id: editing ? editing.id : newRecordId('cls'),
      unitId: form.unitId,
      name: cleanName,
      gradeLevel: form.gradeLevel.trim(),
      academicYear: cleanYear,
      homeroomTeacherId: teacher ? teacher.id : null,
      homeroomTeacherNiy: teacher ? teacher.niy : '',
      homeroomTeacherName: teacher ? teacher.name : '',
      roomName: form.roomName.trim(),
      capacity: Math.max(1, Number(form.capacity) || 28),
      isActive: Boolean(form.isActive),
    }

    if (editing) {
      dispatch({ type: 'UPDATE_CLASS', payload })
      addActivityLog(dispatch, state, 'Ubah', `Kelas • ${payload.name}`, `Memperbarui data kelas ${payload.name} (Wali Kelas: ${payload.homeroomTeacherName || '-'})`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Kelas ${payload.name} berhasil diperbarui.`)
    } else {
      dispatch({ type: 'ADD_CLASS', payload })
      addActivityLog(dispatch, state, 'Tambah', `Kelas • ${payload.name}`, `Menambahkan kelas baru ${payload.name} (${payload.academicYear})`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Kelas ${payload.name} berhasil ditambahkan & disinkronkan ke Wali Kelas.`)
    }
    setShowModal(false)
  }

  const handleConfirmDelete = () => {
    if (!deleteTarget) return
    dispatch({ type: 'DELETE_CLASS', payload: deleteTarget.id })
    addActivityLog(dispatch, state, 'Hapus', `Kelas • ${deleteTarget.name}`, `Menghapus kelas ${deleteTarget.name}`, currentUser?.name, currentRole, deleteTarget.unitId)
    toast.success(`Kelas ${deleteTarget.name} dihapus.`)
    setDeleteTarget(null)
  }

  const getUnitName = (uid) => state.units.find((u) => u.id === uid)?.nama || uid?.toUpperCase() || '-'

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-6 w-full min-w-0">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Akademik</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Manajemen Kelas</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">meeting_room</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Data Kelas & Wali Kelas
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Kelola rombongan belajar, tingkat, tahun ajaran, dan penunjukan Wali Kelas (tersinkron otomatis ke akun guru)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-card border border-border shadow-xs flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[18px] text-primary">meeting_room</span>
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Total Kelas</span>
              <span className="text-sm font-bold text-foreground">{classes.length} Kelas</span>
            </div>
          </div>
          {canAdd && (
            <button
              type="button"
              onClick={openCreate}
              className="h-10 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold text-xs shadow-sm flex items-center gap-2 transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>Tambah Kelas</span>
            </button>
          )}
        </div>
      </div>

      {/* Unit Filter Bar (Superadmin interaktif / Unit terkunci) */}
      <UnitFilterBar
        items={state.classes || []}
        countLabel="kelas"
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[17px]">search</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => dispatch({ type: 'SET_SEARCH_TERM', payload: e.target.value })}
              placeholder="Cari kelas, wali kelas, ruang..."
              className="h-9 pl-9 pr-3 w-64 max-w-full rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
            />
          </div>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Tahun Ajaran</option>
            {academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </div>
        <div className="text-xs text-muted-foreground">
          Menampilkan <span className="font-semibold text-foreground">{filtered.length}</span> kelas
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4">Nama Kelas</th>
                <th className="py-3 px-4">Tingkat / TA</th>
                <th className="py-3 px-4">Unit</th>
                <th className="py-3 px-4">Wali Kelas</th>
                <th className="py-3 px-4 text-center">Siswa</th>
                <th className="py-3 px-4 text-center">Jadwal</th>
                <th className="py-3 px-4">Status</th>
                {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    Belum ada data kelas yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((cls) => {
                  const studentCount = students.filter((s) => s.classId === cls.id && s.status === 'Aktif').length
                  const scheduleCount = schedules.filter((sch) => sch.classId === cls.id).length
                  return (
                    <tr key={cls.id} className="hover:bg-muted/25 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{cls.name}</div>
                        <div className="text-[11px] text-muted-foreground">{cls.roomName || 'Ruang belum diatur'} • Kapasitas {cls.capacity || 28}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-foreground">Tingkat {cls.gradeLevel}</span>
                        <div className="text-[11px] text-muted-foreground">{cls.academicYear}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-primary/10 text-primary font-semibold text-[11px]">
                          {getUnitName(cls.unitId)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {cls.homeroomTeacherName ? (
                          <div>
                            <div className="font-medium text-foreground">{cls.homeroomTeacherName}</div>
                            <div className="text-[11px] text-muted-foreground">NIY {cls.homeroomTeacherNiy || '-'}</div>
                          </div>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 italic">Belum ditunjuk</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-muted font-semibold text-foreground">
                          {studentCount}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold">
                          {scheduleCount}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            cls.isActive !== false
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${cls.isActive !== false ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                          {cls.isActive !== false ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEdit(cls)}
                                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-accent text-foreground font-medium text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit</span>
                                <span>Ubah</span>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(cls)}
                                className="h-8 px-2.5 rounded-lg border border-destructive/30 bg-destructive/5 hover:bg-destructive/15 text-destructive font-medium text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add/Edit */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowModal(false)}>
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px]">meeting_room</span>
                <h2 className="text-sm font-bold">{editing ? 'Edit Data Kelas' : 'Tambah Kelas Baru'}</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 flex flex-col gap-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Unit Sekolah *</label>
                  <select
                    value={form.unitId}
                    onChange={(e) => setForm({ ...form, unitId: e.target.value, homeroomTeacherId: '' })}
                    disabled={visibleUnits.length <= 1}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Tahun Ajaran *</label>
                  <input
                    type="text"
                    required
                    value={form.academicYear}
                    onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                    placeholder="2026/2027"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Nama Kelas *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Contoh: 6A Al-Fatih"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Tingkat *</label>
                  <input
                    type="text"
                    required
                    value={form.gradeLevel}
                    onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })}
                    placeholder="Contoh: 6 / VII / TK-B"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Wali Kelas (Guru/Pegawai Unit)</label>
                <select
                  value={form.homeroomTeacherId}
                  onChange={(e) => setForm({ ...form, homeroomTeacherId: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                >
                  <option value="">-- Pilih Wali Kelas (Opsional) --</option>
                  {teachersForFormUnit.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.niy}) — {t.role}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Guru yang dipilih otomatis memperoleh mode Absensi Harian Wali Kelas pada akun mobile-nya.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Ruang Kelas</label>
                  <input
                    type="text"
                    value={form.roomName}
                    onChange={(e) => setForm({ ...form, roomName: e.target.value })}
                    placeholder="Contoh: Gedung A Lt. 2"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Kapasitas Siswa</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={form.capacity}
                    onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="rounded border-input text-[#323d8f] focus:ring-[#323d8f]"
                />
                <span className="font-medium text-foreground">Kelas aktif digunakan</span>
              </label>

              <div className="pt-3 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="h-9 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold cursor-pointer">
                  Batal
                </button>
                <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold cursor-pointer">
                  {editing ? 'Simpan Perubahan' : 'Simpan Kelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        show={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Hapus Kelas"
        message={`Apakah Anda yakin ingin menghapus kelas "${deleteTarget?.name}"? Jadwal atau siswa terkait perlu disesuaikan ulang.`}
        confirmLabel="Hapus Kelas"
        confirmIcon="delete"
        variant="danger"
      />
    </div>
  )
}

export default AkademikKelasPage
