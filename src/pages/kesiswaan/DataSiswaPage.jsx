import { useMemo, useRef, useState } from 'react'
import { todayWibISO } from '../../utils/dateWib.js'
import toast from 'react-hot-toast'
import * as XLSX from 'xlsx'
import {
  useSimPres,
  selectScopedStudents,
  selectScopedClasses,
  selectVisibleUnits,
  selectActiveUnitId,
  selectSearchTerm,
  selectCurrentUser,
  selectCurrentUserRole,
  hasPermission,
  addActivityLog,
  ALL_UNITS,
} from '../../store/simPresStore.jsx'
import { STUDENT_STATUS_OPTIONS } from '../../data/academicStudentSeed.js'
import {
  downloadStudentImportTemplate,
  newRecordId,
  parseStudentsSpreadsheet,
} from '../../services/schoolModulesService.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import UnitFilterBar from '../../components/UnitFilterBar.jsx'

function DataSiswaPage() {
  const { state, dispatch } = useSimPres()
  const students = selectScopedStudents(state)
  const classes = selectScopedClasses(state)
  const visibleUnits = selectVisibleUnits(state)
  const activeUnitId = selectActiveUnitId(state)
  const searchTerm = selectSearchTerm(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)

  const canAdd = hasPermission(state, currentRole, 'kesiswaanSiswa', 'add')
  const canEdit = hasPermission(state, currentRole, 'kesiswaanSiswa', 'edit')
  const canDelete = hasPermission(state, currentRole, 'kesiswaanSiswa', 'delete')

  const [filterClassId, setFilterClassId] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [importPreview, setImportPreview] = useState({ valid: [], errors: [], fileName: '' })
  const fileInputRef = useRef(null)

  const defaultUnitId =
    activeUnitId !== ALL_UNITS ? activeUnitId : (visibleUnits[0]?.id || 'sd')

  const [form, setForm] = useState({
    unitId: defaultUnitId,
    classId: '',
    nis: '',
    nisn: '',
    fullName: '',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: '',
    parentPhone: '',
    address: '',
  })

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])

  const filtered = useMemo(() => {
    const q = String(searchTerm || '').trim().toLowerCase()
    return students.filter((s) => {
      if (filterClassId !== 'all' && s.classId !== filterClassId) return false
      if (filterStatus !== 'all' && s.status !== filterStatus) return false
      if (!q) return true
      const clsName = classMap.get(s.classId)?.name || ''
      return (
        String(s.fullName || '').toLowerCase().includes(q) ||
        String(s.nis || '').toLowerCase().includes(q) ||
        String(s.nisn || '').toLowerCase().includes(q) ||
        clsName.toLowerCase().includes(q) ||
        String(s.parentName || '').toLowerCase().includes(q)
      )
    })
  }, [students, filterClassId, filterStatus, searchTerm, classMap])

  const unitClassesForForm = useMemo(
    () => (state.classes || []).filter((c) => c.unitId === form.unitId),
    [state.classes, form.unitId]
  )

  const openCreate = () => {
    const firstCls = (state.classes || []).find((c) => c.unitId === defaultUnitId)?.id || ''
    setEditing(null)
    setForm({
      unitId: defaultUnitId,
      classId: firstCls,
      nis: '',
      nisn: '',
      fullName: '',
      gender: 'Laki-laki',
      status: 'Aktif',
      parentName: '',
      parentPhone: '',
      address: '',
    })
    setShowModal(true)
  }

  const openEdit = (std) => {
    setEditing(std)
    setForm({
      unitId: std.unitId || defaultUnitId,
      classId: std.classId || '',
      nis: std.nis || '',
      nisn: std.nisn || '',
      fullName: std.fullName || '',
      gender: std.gender || 'Laki-laki',
      status: std.status || 'Aktif',
      parentName: std.parentName || '',
      parentPhone: std.parentPhone || '',
      address: std.address || '',
    })
    setShowModal(true)
  }

  const handleSave = (e) => {
    e.preventDefault()
    if (!form.nis.trim() || !form.fullName.trim()) {
      toast.error('NIS dan Nama Lengkap siswa wajib diisi.')
      return
    }
    const duplicateNis = (state.students || []).some(
      (s) => s.unitId === form.unitId && s.nis === form.nis.trim() && (!editing || s.id !== editing.id)
    )
    if (duplicateNis) {
      toast.error(`NIS ${form.nis.trim()} sudah terdaftar pada unit ini.`)
      return
    }
    const cleanNisn = form.nisn.trim()
    if (cleanNisn) {
      const duplicateNisn = (state.students || []).some(
        (s) => String(s.nisn || '').trim() === cleanNisn && (!editing || s.id !== editing.id)
      )
      if (duplicateNisn) {
        toast.error(`NISN ${cleanNisn} sudah terdaftar pada siswa lain.`)
        return
      }
    }

    const payload = {
      id: editing ? editing.id : newRecordId('std'),
      unitId: form.unitId,
      classId: form.classId || '',
      nis: form.nis.trim(),
      nisn: form.nisn.trim(),
      fullName: form.fullName.trim(),
      gender: form.gender,
      status: form.status,
      parentName: form.parentName.trim(),
      parentPhone: form.parentPhone.trim(),
      address: form.address.trim(),
    }

    if (editing) {
      dispatch({ type: 'UPDATE_STUDENT', payload })
      addActivityLog(dispatch, state, 'Ubah', `Siswa • ${payload.fullName}`, `Memperbarui data siswa NIS ${payload.nis}`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Data siswa ${payload.fullName} diperbarui.`)
    } else {
      dispatch({ type: 'ADD_STUDENT', payload })
      addActivityLog(dispatch, state, 'Tambah', `Siswa • ${payload.fullName}`, `Menambahkan siswa baru ${payload.fullName} (NIS ${payload.nis})`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Siswa ${payload.fullName} berhasil ditambahkan.`)
    }
    setShowModal(false)
  }

  const handleDelete = () => {
    if (!deleteTarget) return
    dispatch({ type: 'DELETE_STUDENT', payload: deleteTarget.id })
    addActivityLog(dispatch, state, 'Hapus', `Siswa • ${deleteTarget.fullName}`, `Menghapus data siswa NIS ${deleteTarget.nis}`, currentUser?.name, currentRole, deleteTarget.unitId)
    toast.success(`Data siswa ${deleteTarget.fullName} dihapus.`)
    setDeleteTarget(null)
  }

  const handleImportFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const res = await parseStudentsSpreadsheet(file, {
        classes: state.classes || [],
        defaultUnitId,
      })
      setImportPreview({ ...res, fileName: file.name })
    } catch (err) {
      toast.error(err.message || 'Gagal membaca file impor.')
    }
  }

  const handleConfirmImport = () => {
    if (!importPreview.valid.length) return
    dispatch({ type: 'BULK_ADD_STUDENTS', payload: importPreview.valid })
    addActivityLog(dispatch, state, 'Tambah', 'Impor Siswa', `Mengimpor ${importPreview.valid.length} data siswa dari ${importPreview.fileName}`, currentUser?.name, currentRole, defaultUnitId)
    toast.success(`${importPreview.valid.length} siswa berhasil diimpor.`)
    setImportPreview({ valid: [], errors: [], fileName: '' })
    setShowImportModal(false)
  }

  const handleExportExcel = () => {
    const rows = filtered.map((s, idx) => ({
      No: idx + 1,
      NIS: s.nis,
      NISN: s.nisn || '-',
      'Nama Lengkap': s.fullName,
      'Jenis Kelamin': s.gender,
      Kelas: classMap.get(s.classId)?.name || '-',
      Unit: state.units.find((u) => u.id === s.unitId)?.nama || s.unitId,
      Status: s.status,
      'Orang Tua/Wali': s.parentName || '-',
      'Kontak Wali': s.parentPhone || '-',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa')
    XLSX.writeFile(wb, `Data_Siswa_${todayWibISO()}.xlsx`)
    toast.success('Data siswa diekspor ke Excel.')
  }

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-6 w-full min-w-0">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Kesiswaan</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Data Siswa</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">school</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Data Induk Siswa
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Manajemen data peserta didik per unit dan kelas, kontak wali murid, serta impor massal
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3.5 py-2 rounded-xl bg-card border border-border shadow-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-emerald-600">groups</span>
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Siswa Aktif</span>
              <span className="text-sm font-bold text-foreground">
                {students.filter((s) => s.status === 'Aktif').length} / {students.length}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            className="h-10 px-3.5 rounded-xl border border-border bg-card hover:bg-accent text-foreground font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">download</span>
            <span>Ekspor Excel</span>
          </button>

          {canAdd && (
            <>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="h-10 px-3.5 rounded-xl border border-[#323d8f]/30 bg-[#323d8f]/10 hover:bg-[#323d8f]/15 text-[#323d8f] dark:text-primary font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px]">upload_file</span>
                <span>Impor</span>
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="h-10 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                <span>Tambah Siswa</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Unit Filter Bar (Superadmin interaktif / Unit terkunci) */}
      <UnitFilterBar
        items={state.students || []}
        countLabel="siswa"
        onUnitChange={() => setFilterClassId('all')}
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[17px]">search</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => dispatch({ type: 'SET_SEARCH_TERM', payload: e.target.value })}
              placeholder="Cari nama, NIS, NISN, orang tua..."
              className="h-9 pl-9 pr-3 w-64 max-w-full rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
            />
          </div>
          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Status</option>
            {STUDENT_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
        <div className="text-xs text-muted-foreground">
          Menampilkan <span className="font-semibold text-foreground">{filtered.length}</span> siswa
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4">NIS / NISN</th>
                <th className="py-3 px-4">Nama Lengkap</th>
                <th className="py-3 px-4">L/P</th>
                <th className="py-3 px-4">Kelas</th>
                <th className="py-3 px-4">Kontak Orang Tua / Wali</th>
                <th className="py-3 px-4">Status</th>
                {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    Belum ada data siswa yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((std) => {
                  const cls = classMap.get(std.classId)
                  const unitName = state.units.find((u) => u.id === std.unitId)?.nama || std.unitId
                  return (
                    <tr key={std.id} className="hover:bg-muted/25 transition-colors">
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-foreground">{std.nis}</div>
                        <div className="text-[11px] text-muted-foreground">NISN: {std.nisn || '-'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{std.fullName}</div>
                        <div className="text-[11px] text-muted-foreground">{unitName}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${std.gender === 'Perempuan' ? 'bg-pink-500/10 text-pink-700 dark:text-pink-300' : 'bg-blue-500/10 text-blue-700 dark:text-blue-300'}`}>
                          {std.gender === 'Perempuan' ? 'P' : 'L'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-foreground">{cls?.name || <span className="text-amber-600 italic">Belum ada kelas</span>}</span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">{std.parentName || '-'}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">{std.parentPhone || '-'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            std.status === 'Aktif'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {std.status}
                        </span>
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEdit(std)}
                                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-accent text-foreground font-medium text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit</span>
                                <span>Ubah</span>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(std)}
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

      {/* Modal Add/Edit Siswa */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowModal(false)}>
          <div className="w-full max-w-xl bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px]">school</span>
                <h2 className="text-sm font-bold">{editing ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}</h2>
              </div>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 flex flex-col gap-3.5 text-xs max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Unit Sekolah *</label>
                  <select
                    value={form.unitId}
                    onChange={(e) => setForm({ ...form, unitId: e.target.value, classId: '' })}
                    disabled={visibleUnits.length <= 1}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Kelas</label>
                  <select
                    value={form.classId}
                    onChange={(e) => setForm({ ...form, classId: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    <option value="">-- Pilih Kelas --</option>
                    {unitClassesForForm.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">NIS *</label>
                  <input
                    type="text"
                    required
                    value={form.nis}
                    onChange={(e) => setForm({ ...form, nis: e.target.value })}
                    placeholder="Contoh: 2606001"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground font-mono outline-none focus:border-[#323d8f]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">NISN</label>
                  <input
                    type="text"
                    value={form.nisn}
                    onChange={(e) => setForm({ ...form, nisn: e.target.value })}
                    placeholder="10 digit NISN"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground font-mono outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Nama Lengkap Siswa *</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Nama sesuai akta / rapor"
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jenis Kelamin *</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    <option value="Laki-laki">Laki-laki</option>
                    <option value="Perempuan">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Status Siswa *</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    {STUDENT_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Nama Orang Tua / Wali</label>
                  <input
                    type="text"
                    value={form.parentName}
                    onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">No. HP / WhatsApp Orang Tua</label>
                  <input
                    type="tel"
                    value={form.parentPhone}
                    onChange={(e) => setForm({ ...form, parentPhone: e.target.value })}
                    placeholder="08xxxxxxxxxx"
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Alamat</label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                />
              </div>

              <div className="pt-3 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="h-9 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold cursor-pointer">
                  Batal
                </button>
                <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold cursor-pointer">
                  {editing ? 'Simpan Perubahan' : 'Simpan Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Impor Siswa */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowImportModal(false)}>
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px]">upload_file</span>
                <h2 className="text-sm font-bold">Impor Data Siswa (Excel / CSV)</h2>
              </div>
              <button type="button" onClick={() => setShowImportModal(false)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="p-5 flex flex-col gap-4 text-xs">
              <div className="p-3 rounded-xl bg-muted/50 border border-border flex items-center justify-between gap-2">
                <span>Unduh template Excel agar kolom sesuai format sistem.</span>
                <button
                  type="button"
                  onClick={() => downloadStudentImportTemplate(defaultUnitId)}
                  className="shrink-0 h-8 px-3 rounded-lg bg-card border border-border font-semibold text-[#323d8f] dark:text-primary cursor-pointer"
                >
                  Unduh Template
                </button>
              </div>

              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportFileChange}
                  className="block w-full text-xs text-muted-foreground file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#323d8f] file:text-white hover:file:bg-[#273075] cursor-pointer"
                />
              </div>

              {importPreview.fileName && (
                <div className="p-3 rounded-xl border border-border bg-background flex flex-col gap-1.5">
                  <div className="font-semibold text-foreground">
                    File: {importPreview.fileName}
                  </div>
                  <div className="text-emerald-600 dark:text-emerald-400 font-medium">
                    {importPreview.valid.length} baris siap diimpor.
                  </div>
                  {importPreview.errors.length > 0 && (
                    <div className="text-destructive text-[11px] max-h-24 overflow-y-auto">
                      {importPreview.errors.map((err, i) => <div key={i}>{err}</div>)}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowImportModal(false)} className="h-9 px-4 rounded-xl border border-border bg-background font-semibold cursor-pointer">
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={!importPreview.valid.length}
                  onClick={handleConfirmImport}
                  className="h-9 px-4 rounded-xl bg-[#323d8f] disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  Impor {importPreview.valid.length || ''} Siswa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        show={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Data Siswa"
        message={`Hapus data siswa "${deleteTarget?.fullName}" (NIS ${deleteTarget?.nis})?`}
        confirmLabel="Hapus"
        confirmIcon="delete"
        variant="danger"
      />
    </div>
  )
}

export default DataSiswaPage
