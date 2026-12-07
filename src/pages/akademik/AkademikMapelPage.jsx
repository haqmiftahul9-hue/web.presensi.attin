import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  useSimPres,
  selectScopedSubjects,
  selectScopedSchedules,
  selectVisibleUnits,
  selectActiveUnitId,
  selectSearchTerm,
  selectCurrentUser,
  selectCurrentUserRole,
  hasPermission,
  addActivityLog,
  ALL_UNITS,
} from '../../store/simPresStore.jsx'
import { newRecordId } from '../../services/schoolModulesService.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import UnitFilterBar from '../../components/UnitFilterBar.jsx'

function AkademikMapelPage() {
  const { state, dispatch } = useSimPres()
  const subjects = selectScopedSubjects(state)
  const schedules = selectScopedSchedules(state)
  const visibleUnits = selectVisibleUnits(state)
  const activeUnitId = selectActiveUnitId(state)
  const searchTerm = selectSearchTerm(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)

  const canAdd = hasPermission(state, currentRole, 'akademikMapel', 'add')
  const canEdit = hasPermission(state, currentRole, 'akademikMapel', 'edit')
  const canDelete = hasPermission(state, currentRole, 'akademikMapel', 'delete')

  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const defaultUnitId =
    activeUnitId !== ALL_UNITS ? activeUnitId : (visibleUnits[0]?.id || 'sd')

  const [form, setForm] = useState({
    unitId: defaultUnitId,
    code: '',
    name: '',
    level: '',
    description: '',
    isActive: true,
  })

  const filtered = useMemo(() => {
    const q = String(searchTerm || '').trim().toLowerCase()
    return subjects.filter((s) => {
      if (!q) return true
      return (
        String(s.code || '').toLowerCase().includes(q) ||
        String(s.name || '').toLowerCase().includes(q) ||
        String(s.level || '').toLowerCase().includes(q) ||
        String(s.description || '').toLowerCase().includes(q)
      )
    })
  }, [subjects, searchTerm])

  const openCreate = () => {
    setEditing(null)
    setForm({
      unitId: defaultUnitId,
      code: '',
      name: '',
      level: '',
      description: '',
      isActive: true,
    })
    setShowModal(true)
  }

  const openEdit = (sub) => {
    setEditing(sub)
    setForm({
      unitId: sub.unitId || defaultUnitId,
      code: sub.code || '',
      name: sub.name || '',
      level: sub.level || '',
      description: sub.description || '',
      isActive: sub.isActive !== false,
    })
    setShowModal(true)
  }

  const handleSave = (e) => {
    e.preventDefault()
    if (!form.code.trim() || !form.name.trim()) {
      toast.error('Kode mapel dan nama mata pelajaran wajib diisi.')
      return
    }
    const cleanCode = form.code.trim().toUpperCase()
    const duplicateCode = (state.subjects || []).some(
      (s) =>
        s.unitId === form.unitId &&
        String(s.code || '').trim().toUpperCase() === cleanCode &&
        (!editing || s.id !== editing.id)
    )
    if (duplicateCode) {
      toast.error(`Kode mapel "${cleanCode}" sudah terdaftar pada unit ini.`)
      return
    }
    const payload = {
      id: editing ? editing.id : newRecordId('sub'),
      unitId: form.unitId,
      code: cleanCode,
      name: form.name.trim(),
      level: form.level.trim(),
      description: form.description.trim(),
      isActive: Boolean(form.isActive),
    }
    if (editing) {
      dispatch({ type: 'UPDATE_SUBJECT', payload })
      addActivityLog(dispatch, state, 'Ubah', `Mapel • ${payload.name}`, `Memperbarui mata pelajaran ${payload.code} - ${payload.name}`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Mata pelajaran ${payload.name} diperbarui.`)
    } else {
      dispatch({ type: 'ADD_SUBJECT', payload })
      addActivityLog(dispatch, state, 'Tambah', `Mapel • ${payload.name}`, `Menambahkan mata pelajaran ${payload.code} - ${payload.name}`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Mata pelajaran ${payload.name} ditambahkan.`)
    }
    setShowModal(false)
  }

  const handleDelete = () => {
    if (!deleteTarget) return
    dispatch({ type: 'DELETE_SUBJECT', payload: deleteTarget.id })
    addActivityLog(dispatch, state, 'Hapus', `Mapel • ${deleteTarget.name}`, `Menghapus mata pelajaran ${deleteTarget.code}`, currentUser?.name, currentRole, deleteTarget.unitId)
    toast.success(`Mata pelajaran ${deleteTarget.name} dihapus.`)
    setDeleteTarget(null)
  }

  const getUnitName = (uid) => state.units.find((u) => u.id === uid)?.nama || uid?.toUpperCase() || '-'

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-6 w-full min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Akademik</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Mata Pelajaran</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">menu_book</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Daftar Mata Pelajaran
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Kelola kurikulum mata pelajaran per unit dan jenjang sekolah
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-card border border-border shadow-xs flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[18px] text-primary">menu_book</span>
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Total Mapel</span>
              <span className="text-sm font-bold text-foreground">{subjects.length} Mapel</span>
            </div>
          </div>
          {canAdd && (
            <button
              type="button"
              onClick={openCreate}
              className="h-10 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold text-xs shadow-sm flex items-center gap-2 transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>Tambah Mapel</span>
            </button>
          )}
        </div>
      </div>

      {/* Unit Filter Bar (Superadmin interaktif / Unit terkunci) */}
      <UnitFilterBar
        items={state.subjects || []}
        countLabel="mapel"
      />

      {/* Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3.5 shadow-2xs">
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[17px]">search</span>
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => dispatch({ type: 'SET_SEARCH_TERM', payload: e.target.value })}
            placeholder="Cari kode mapel, nama mapel, jenjang..."
            className="h-9 pl-9 pr-3 w-72 max-w-full rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          />
        </div>
        <div className="text-xs text-muted-foreground">
          Menampilkan <span className="font-semibold text-foreground">{filtered.length}</span> mata pelajaran
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4">Kode</th>
                <th className="py-3 px-4">Nama Mata Pelajaran</th>
                <th className="py-3 px-4">Unit / Jenjang</th>
                <th className="py-3 px-4">Deskripsi Singkat</th>
                <th className="py-3 px-4 text-center">Jadwal Aktif</th>
                <th className="py-3 px-4">Status</th>
                {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    Belum ada data mata pelajaran.
                  </td>
                </tr>
              ) : (
                filtered.map((sub) => {
                  const schCount = schedules.filter((sch) => sch.subjectId === sub.id).length
                  return (
                    <tr key={sub.id} className="hover:bg-muted/25 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#323d8f] dark:text-primary">{sub.code}</td>
                      <td className="py-3 px-4 font-semibold text-foreground">{sub.name}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">{getUnitName(sub.unitId)}</div>
                        <div className="text-[11px] text-muted-foreground">{sub.level || '-'}</div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="text-muted-foreground line-clamp-2">{sub.description || '-'}</p>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold">
                          {schCount}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${sub.isActive !== false ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                          {sub.isActive !== false ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEdit(sub)}
                                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-accent text-foreground font-medium text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit</span>
                                <span>Ubah</span>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(sub)}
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

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowModal(false)}>
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px]">menu_book</span>
                <h2 className="text-sm font-bold">{editing ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}</h2>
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
                    onChange={(e) => setForm({ ...form, unitId: e.target.value })}
                    disabled={visibleUnits.length <= 1}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Kode Mapel *</label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="Contoh: MTK-SD"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground font-mono uppercase outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Nama Mata Pelajaran *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Contoh: Matematika"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jenjang / Tingkat</label>
                  <input
                    type="text"
                    value={form.level}
                    onChange={(e) => setForm({ ...form, level: e.target.value })}
                    placeholder="Contoh: SDIT Kelas 1-6"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Deskripsi Singkat</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Ringkasan materi atau fokus pembelajaran..."
                  className="w-full p-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                />
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="rounded border-input text-[#323d8f]"
                />
                <span className="font-medium text-foreground">Mata pelajaran aktif</span>
              </label>

              <div className="pt-3 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="h-9 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold cursor-pointer">
                  Batal
                </button>
                <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold cursor-pointer">
                  {editing ? 'Simpan Perubahan' : 'Simpan Mapel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        show={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Mata Pelajaran"
        message={`Hapus mata pelajaran "${deleteTarget?.name}" (${deleteTarget?.code})?`}
        confirmLabel="Hapus"
        confirmIcon="delete"
        variant="danger"
      />
    </div>
  )
}

export default AkademikMapelPage
