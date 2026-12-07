import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  useSimPres,
  selectScopedSchedules,
  selectScopedClasses,
  selectScopedSubjects,
  selectVisibleUnits,
  selectActiveUnitId,
  selectSearchTerm,
  selectCurrentUser,
  selectCurrentUserRole,
  hasPermission,
  addActivityLog,
  ALL_UNITS,
} from '../../store/simPresStore.jsx'
import { DAYS_OF_WEEK, DEFAULT_ACADEMIC_YEAR } from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import UnitFilterBar from '../../components/UnitFilterBar.jsx'

function AkademikJadwalPage() {
  const { state, dispatch } = useSimPres()
  const schedules = selectScopedSchedules(state)
  const classes = selectScopedClasses(state)
  const subjects = selectScopedSubjects(state)
  const visibleUnits = selectVisibleUnits(state)
  const activeUnitId = selectActiveUnitId(state)
  const searchTerm = selectSearchTerm(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)

  const canAdd = hasPermission(state, currentRole, 'akademikJadwal', 'add')
  const canEdit = hasPermission(state, currentRole, 'akademikJadwal', 'edit')
  const canDelete = hasPermission(state, currentRole, 'akademikJadwal', 'delete')

  const [filterDay, setFilterDay] = useState('all')
  const [filterClassId, setFilterClassId] = useState('all')
  const [filterTeacherId, setFilterTeacherId] = useState('all')
  const [filterSubjectId, setFilterSubjectId] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const defaultUnitId =
    activeUnitId !== ALL_UNITS ? activeUnitId : (visibleUnits[0]?.id || 'sd')

  const [form, setForm] = useState({
    unitId: defaultUnitId,
    classId: '',
    subjectId: '',
    teacherId: '',
    dayOfWeek: 1,
    startTime: '07:30',
    endTime: '09:00',
    academicYear: DEFAULT_ACADEMIC_YEAR,
    notes: '',
  })

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])
  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])
  const scopedTeachers = useMemo(() => {
    const uid = activeUnitId
    return (state.staff || []).filter((s) => s.status === 'Aktif' && (uid === ALL_UNITS || s.unitId === uid))
  }, [state.staff, activeUnitId])

  const filtered = useMemo(() => {
    const q = String(searchTerm || '').trim().toLowerCase()
    return schedules
      .filter((sch) => {
        if (filterDay !== 'all' && Number(sch.dayOfWeek) !== Number(filterDay)) return false
        if (filterClassId !== 'all' && sch.classId !== filterClassId) return false
        if (filterTeacherId !== 'all' && String(sch.teacherId) !== String(filterTeacherId)) return false
        if (filterSubjectId !== 'all' && sch.subjectId !== filterSubjectId) return false
        if (!q) return true
        const clsName = classMap.get(sch.classId)?.name || ''
        const subName = subjectMap.get(sch.subjectId)?.name || ''
        return (
          clsName.toLowerCase().includes(q) ||
          subName.toLowerCase().includes(q) ||
          String(sch.teacherName || '').toLowerCase().includes(q) ||
          String(sch.dayName || '').toLowerCase().includes(q)
        )
      })
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || String(a.startTime).localeCompare(String(b.startTime)))
  }, [schedules, filterDay, filterClassId, filterTeacherId, filterSubjectId, searchTerm, classMap, subjectMap])

  const unitClasses = useMemo(
    () => (state.classes || []).filter((c) => c.unitId === form.unitId && c.isActive !== false),
    [state.classes, form.unitId]
  )
  const unitSubjects = useMemo(
    () => (state.subjects || []).filter((s) => s.unitId === form.unitId && s.isActive !== false),
    [state.subjects, form.unitId]
  )
  const unitTeachers = useMemo(
    () => (state.staff || []).filter((s) => s.unitId === form.unitId && s.status === 'Aktif'),
    [state.staff, form.unitId]
  )

  const openCreate = () => {
    const uClasses = (state.classes || []).filter((c) => c.unitId === defaultUnitId)
    const uSubjects = (state.subjects || []).filter((s) => s.unitId === defaultUnitId)
    setEditing(null)
    setForm({
      unitId: defaultUnitId,
      classId: uClasses[0]?.id || '',
      subjectId: uSubjects[0]?.id || '',
      teacherId: '',
      dayOfWeek: 1,
      startTime: '07:30',
      endTime: '09:00',
      academicYear: DEFAULT_ACADEMIC_YEAR,
      notes: '',
    })
    setShowModal(true)
  }

  const openEdit = (sch) => {
    setEditing(sch)
    setForm({
      unitId: sch.unitId || defaultUnitId,
      classId: sch.classId || '',
      subjectId: sch.subjectId || '',
      teacherId: sch.teacherId ? String(sch.teacherId) : '',
      dayOfWeek: sch.dayOfWeek || 1,
      startTime: String(sch.startTime || '07:30').slice(0, 5),
      endTime: String(sch.endTime || '09:00').slice(0, 5),
      academicYear: sch.academicYear || DEFAULT_ACADEMIC_YEAR,
      notes: sch.notes || '',
    })
    setShowModal(true)
  }

  const handleSave = (e) => {
    e.preventDefault()
    if (!form.classId || !form.subjectId || !form.teacherId) {
      toast.error('Kelas, Mata Pelajaran, dan Guru Pengampu wajib dipilih.')
      return
    }
    if (form.endTime <= form.startTime) {
      toast.error('Jam selesai harus lebih besar dari jam mulai.')
      return
    }

    // Cek bentrok jadwal kelas atau guru pada hari dan jam yang sama
    const conflict = (state.classSchedules || []).find((other) => {
      if (editing && other.id === editing.id) return false
      if (Number(other.dayOfWeek) !== Number(form.dayOfWeek)) return false
      const overlap = form.startTime < other.endTime && form.endTime > other.startTime
      if (!overlap) return false
      return other.classId === form.classId || String(other.teacherId) === String(form.teacherId)
    })
    if (conflict) {
      const reason = conflict.classId === form.classId ? 'kelas tersebut' : `guru ${conflict.teacherName}`
      toast.error(`Jadwal bentrok dengan jadwal ${reason} pada ${conflict.dayName} (${conflict.startTime}-${conflict.endTime}).`)
      return
    }

    const teacher = (state.staff || []).find((s) => String(s.id) === String(form.teacherId))
    const dayObj = DAYS_OF_WEEK.find((d) => d.value === Number(form.dayOfWeek))
    const payload = {
      id: editing ? editing.id : newRecordId('sch'),
      unitId: form.unitId,
      classId: form.classId,
      subjectId: form.subjectId,
      teacherId: teacher ? teacher.id : Number(form.teacherId),
      teacherNiy: teacher?.niy || '',
      teacherName: teacher?.name || '',
      dayOfWeek: Number(form.dayOfWeek),
      dayName: dayObj?.label || 'Senin',
      startTime: form.startTime,
      endTime: form.endTime,
      academicYear: form.academicYear || DEFAULT_ACADEMIC_YEAR,
      notes: form.notes.trim(),
    }

    const clsName = classMap.get(payload.classId)?.name || ''
    const subName = subjectMap.get(payload.subjectId)?.name || ''

    if (editing) {
      dispatch({ type: 'UPDATE_CLASS_SCHEDULE', payload })
      addActivityLog(dispatch, state, 'Ubah', `Jadwal • ${clsName}`, `Memperbarui jadwal ${subName} (${payload.teacherName}) hari ${payload.dayName}`, currentUser?.name, currentRole, payload.unitId)
      toast.success('Jadwal pelajaran diperbarui & disinkronkan ke guru.')
    } else {
      dispatch({ type: 'ADD_CLASS_SCHEDULE', payload })
      addActivityLog(dispatch, state, 'Tambah', `Jadwal • ${clsName}`, `Menambahkan jadwal ${subName} (${payload.teacherName}) hari ${payload.dayName} ${payload.startTime}-${payload.endTime}`, currentUser?.name, currentRole, payload.unitId)
      toast.success('Jadwal pelajaran ditambahkan & disinkronkan ke akun guru.')
    }
    setShowModal(false)
  }

  const handleDelete = () => {
    if (!deleteTarget) return
    dispatch({ type: 'DELETE_CLASS_SCHEDULE', payload: deleteTarget.id })
    toast.success('Jadwal pelajaran dihapus.')
    setDeleteTarget(null)
  }

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-6 w-full min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Akademik</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Jadwal Pelajaran</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">calendar_view_week</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Jadwal Pelajaran
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Pemetaan Kelas, Mata Pelajaran, dan Guru Pengampu — otomatis tersinkron ke halaman mobile Guru/Pegawai
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-card border border-border shadow-xs flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[18px] text-primary">schedule</span>
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Total Sesi</span>
              <span className="text-sm font-bold text-foreground">{schedules.length} Jadwal</span>
            </div>
          </div>
          {canAdd && (
            <button
              type="button"
              onClick={openCreate}
              className="h-10 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold text-xs shadow-sm flex items-center gap-2 transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>Tambah Jadwal</span>
            </button>
          )}
        </div>
      </div>

      {/* Unit Filter Bar (Superadmin interaktif / Unit terkunci) */}
      <UnitFilterBar
        items={state.classSchedules || []}
        countLabel="jadwal"
        onUnitChange={() => {
          setFilterClassId('all')
          setFilterTeacherId('all')
          setFilterSubjectId('all')
        }}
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
              placeholder="Cari kelas, mapel, atau guru..."
              className="h-9 pl-9 pr-3 w-56 max-w-full rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
            />
          </div>
          <select
            value={filterDay}
            onChange={(e) => setFilterDay(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Hari (Senin - Sabtu)</option>
            {DAYS_OF_WEEK.map((d) => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </select>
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
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Mapel</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>{sub.name}</option>
            ))}
          </select>
          <select
            value={filterTeacherId}
            onChange={(e) => setFilterTeacherId(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Guru</option>
            {scopedTeachers.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          {(filterDay !== 'all' || filterClassId !== 'all' || filterSubjectId !== 'all' || filterTeacherId !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setFilterDay('all')
                setFilterClassId('all')
                setFilterSubjectId('all')
                setFilterTeacherId('all')
              }}
              className="h-9 px-3 rounded-xl text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Reset Filter
            </button>
          )}
        </div>
        <div className="text-xs text-muted-foreground">
          Menampilkan <span className="font-semibold text-foreground">{filtered.length}</span> sesi pelajaran
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4">Hari & Jam</th>
                <th className="py-3 px-4">Kelas</th>
                <th className="py-3 px-4">Mata Pelajaran</th>
                <th className="py-3 px-4">Guru Pengampu</th>
                <th className="py-3 px-4">Catatan</th>
                {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    Belum ada jadwal pelajaran yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((sch) => {
                  const cls = classMap.get(sch.classId)
                  const sub = subjectMap.get(sch.subjectId)
                  return (
                    <tr key={sch.id} className="hover:bg-muted/25 transition-colors">
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#323d8f]/10 text-[#323d8f] dark:text-primary font-bold text-[11px] mr-2">
                          {sch.dayName}
                        </span>
                        <span className="font-mono font-semibold text-foreground tabular-nums">
                          {String(sch.startTime).slice(0, 5)} - {String(sch.endTime).slice(0, 5)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{cls?.name || '-'}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {activeUnitId === ALL_UNITS ? `${unitMap.get(sch.unitId)?.nama || sch.unitId?.toUpperCase()} • ` : ''}
                          {cls?.roomName || ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{sub?.name || '-'}</div>
                        <div className="text-[11px] font-mono text-muted-foreground">{sub?.code || ''}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">{sch.teacherName}</div>
                        <div className="text-[11px] text-muted-foreground">NIY {sch.teacherNiy || '-'}</div>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">{sch.notes || '-'}</td>
                      {(canEdit || canDelete) && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEdit(sch)}
                                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-accent text-foreground font-medium text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit</span>
                                <span>Ubah</span>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(sch)}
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
                <span className="material-symbols-outlined text-[20px]">calendar_view_week</span>
                <h2 className="text-sm font-bold">{editing ? 'Edit Jadwal Pelajaran' : 'Tambah Jadwal Pelajaran'}</h2>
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
                    onChange={(e) => {
                      const nextU = e.target.value
                      const firstCls = (state.classes || []).find((c) => c.unitId === nextU)?.id || ''
                      const firstSub = (state.subjects || []).find((s) => s.unitId === nextU)?.id || ''
                      setForm({ ...form, unitId: nextU, classId: firstCls, subjectId: firstSub, teacherId: '' })
                    }}
                    disabled={visibleUnits.length <= 1}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Kelas *</label>
                  <select
                    required
                    value={form.classId}
                    onChange={(e) => setForm({ ...form, classId: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    <option value="">-- Pilih Kelas --</option>
                    {unitClasses.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Mata Pelajaran *</label>
                  <select
                    required
                    value={form.subjectId}
                    onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    <option value="">-- Pilih Mata Pelajaran --</option>
                    {unitSubjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.code} - {s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Guru Pengampu *</label>
                  <select
                    required
                    value={form.teacherId}
                    onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    <option value="">-- Pilih Guru --</option>
                    {unitTeachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.name} ({t.niy})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Hari *</label>
                  <select
                    value={form.dayOfWeek}
                    onChange={(e) => setForm({ ...form, dayOfWeek: Number(e.target.value) })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jam Mulai *</label>
                  <input
                    type="time"
                    required
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jam Selesai *</label>
                  <input
                    type="time"
                    required
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Catatan (Opsional)</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Misal: Praktikum lab / hafalan juz 30"
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                />
              </div>

              <div className="pt-3 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="h-9 px-4 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold cursor-pointer">
                  Batal
                </button>
                <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold cursor-pointer">
                  {editing ? 'Simpan Perubahan' : 'Simpan Jadwal'}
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
        title="Hapus Jadwal Pelajaran"
        message={`Hapus jadwal hari ${deleteTarget?.dayName} (${deleteTarget?.startTime}-${deleteTarget?.endTime}) oleh ${deleteTarget?.teacherName}?`}
        confirmLabel="Hapus Jadwal"
        confirmIcon="delete"
        variant="danger"
      />
    </div>
  )
}

export default AkademikJadwalPage
