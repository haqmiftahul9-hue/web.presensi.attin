import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPres,
  selectSelfStaff,
  selectTeacherHomeroomClasses,
  selectTeacherSchedules,
  selectTeacherAssignedClasses,
  selectTeacherStudents,
  selectUnitById,
} from '../../store/simPresStore.jsx'
import { DAYS_OF_WEEK } from '../../data/academicStudentSeed.js'

function MobileAkademikPage() {
  const { state } = useSimPres()
  const staff = selectSelfStaff(state)
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const homeroomClasses = selectTeacherHomeroomClasses(state)
  const mySchedules = selectTeacherSchedules(state)
  const assignedClasses = selectTeacherAssignedClasses(state)
  const myStudents = selectTeacherStudents(state)

  const [tab, setTab] = useState('jadwal') // 'jadwal' | 'kelas' | 'siswa'
  const [selectedClassId, setSelectedClassId] = useState('all')
  const [studentQuery, setStudentQuery] = useState('')

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])

  const todayDow = new Date().getDay() || 7

  const schedulesByDay = useMemo(() => {
    return DAYS_OF_WEEK.map((d) => ({
      ...d,
      isToday: d.value === todayDow,
      items: mySchedules
        .filter((s) => Number(s.dayOfWeek) === d.value)
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))),
    })).filter((g) => g.items.length > 0)
  }, [mySchedules, todayDow])

  const uniqueSubjects = useMemo(() => {
    const ids = new Set(mySchedules.map((s) => s.subjectId))
    return (state.subjects || []).filter((sub) => ids.has(sub.id))
  }, [mySchedules, state.subjects])

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase()
    return myStudents.filter((s) => {
      if (selectedClassId !== 'all' && s.classId !== selectedClassId) return false
      if (!q) return true
      return (
        String(s.fullName || '').toLowerCase().includes(q) ||
        String(s.nis || '').toLowerCase().includes(q)
      )
    })
  }, [myStudents, selectedClassId, studentQuery])

  return (
    <div className="sp-page pb-6">
      <div className="px-4 pt-3 flex flex-col gap-4">
        {/* Hero Card */}
        <section className="rounded-3xl bg-[#323d8f] text-white p-4 shadow-md flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] text-white/75 font-medium">Akademik & Penugasan Mengajar</span>
              <h1 className="text-lg font-bold leading-snug mt-0.5">{staff?.name || 'Guru / Pegawai'}</h1>
              <p className="text-[11.5px] text-white/80">{unit?.nama || 'Unit Sekolah'}</p>
            </div>
            <span className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Icon name="menu_book" className="text-[22px] text-white" />
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {homeroomClasses.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-white text-[#323d8f] text-[11px] font-bold inline-flex items-center gap-1">
                <Icon name="verified_user" className="text-[13px]" />
                Wali Kelas: {homeroomClasses.map((c) => c.name).join(', ')}
              </span>
            )}
            {uniqueSubjects.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                <Icon name="auto_stories" className="text-[13px]" />
                {uniqueSubjects.length} Mapel • {mySchedules.length} Sesi/Minggu
              </span>
            )}
          </div>

          <Link
            to="/mobile/kehadiran-siswa"
            className="mt-1 py-2.5 px-4 rounded-full bg-white text-[#323d8f] font-bold text-xs flex items-center justify-between shadow-sm active:scale-[0.98] transition-transform"
          >
            <span className="flex items-center gap-2">
              <Icon name="fact_check" className="text-[18px]" />
              <span>Input Kehadiran Siswa Sekarang</span>
            </span>
            <Icon name="chevron_right" className="text-[18px]" />
          </Link>
        </section>

        {/* Tab Switcher */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-card border border-border">
          {[
            { id: 'jadwal', label: 'Jadwal Saya', icon: 'calendar_view_week' },
            { id: 'kelas', label: 'Kelas & Mapel', icon: 'meeting_room' },
            { id: 'siswa', label: `Siswa (${myStudents.length})`, icon: 'groups' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2 px-2 rounded-xl text-[11.5px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                tab === t.id ? 'bg-[#323d8f] text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name={t.icon} className="text-[15px]" />
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>

        {/* Tab Content: Jadwal Mengajar */}
        {tab === 'jadwal' && (
          <div className="flex flex-col gap-3">
            {schedulesByDay.length === 0 ? (
              <div className="sp-card p-6 text-center text-xs text-muted-foreground">
                Belum ada jadwal pelajaran yang ditugaskan kepada Anda. Hubungi Admin atau Kepala Sekolah unit Anda.
              </div>
            ) : (
              schedulesByDay.map((group) => (
                <div key={group.value} className="sp-card p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#323d8f]" />
                      {group.label}
                    </span>
                    {group.isToday && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        Hari Ini
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    {group.items.map((sch) => {
                      const cls = classMap.get(sch.classId)
                      const sub = subjectMap.get(sch.subjectId)
                      return (
                        <div key={sch.id} className="p-3 rounded-2xl bg-muted/40 border border-border flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">{sub?.name || 'Mata Pelajaran'}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              Kelas {cls?.name || '-'} {cls?.roomName ? `• ${cls.roomName}` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 px-2.5 py-1 rounded-xl bg-[#323d8f]/10 text-[#323d8f] dark:text-primary font-mono text-[11px] font-bold tabular-nums">
                            {String(sch.startTime).slice(0, 5)} - {String(sch.endTime).slice(0, 5)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab Content: Kelas & Mapel */}
        {tab === 'kelas' && (
          <div className="flex flex-col gap-3">
            <div className="sp-card p-3.5 flex flex-col gap-2.5">
              <h2 className="text-xs font-bold text-foreground">Kelas Ampuhan Anda ({assignedClasses.length})</h2>
              {assignedClasses.length === 0 ? (
                <p className="text-xs text-muted-foreground">Belum ada penugasan kelas.</p>
              ) : (
                assignedClasses.map((cls) => {
                  const count = myStudents.filter((s) => s.classId === cls.id).length
                  return (
                    <div key={cls.id} className="p-3 rounded-2xl bg-muted/40 border border-border flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-foreground">{cls.name}</span>
                          {cls.isHomeroom && (
                            <span className="px-2 py-0.5 rounded-full bg-[#323d8f] text-white text-[10px] font-bold">
                              Wali Kelas
                            </span>
                          )}
                          {cls.isSubjectTeacher && (
                            <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-semibold">
                              Guru Mapel
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Tingkat {cls.gradeLevel} • {cls.roomName || 'Ruang kelas'} • {count} Siswa
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setSelectedClassId(cls.id); setTab('siswa') }}
                        className="px-2.5 py-1.5 rounded-xl bg-card border border-border text-[11px] font-semibold text-primary cursor-pointer"
                      >
                        Lihat Siswa
                      </button>
                    </div>
                  )
                })
              )}
            </div>

            <div className="sp-card p-3.5 flex flex-col gap-2">
              <h2 className="text-xs font-bold text-foreground">Mata Pelajaran Diampu ({uniqueSubjects.length})</h2>
              {uniqueSubjects.length === 0 ? (
                <p className="text-xs text-muted-foreground">Tidak ada mata pelajaran yang diampu.</p>
              ) : (
                uniqueSubjects.map((sub) => (
                  <div key={sub.id} className="p-3 rounded-2xl bg-muted/40 border border-border">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">{sub.name}</span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-primary/10 text-primary">{sub.code}</span>
                    </div>
                    {sub.description && <p className="text-[11px] text-muted-foreground mt-1">{sub.description}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab Content: Siswa Ampuhan */}
        {tab === 'siswa' && (
          <div className="flex flex-col gap-3">
            <div className="sp-card p-3 flex flex-col gap-2">
              <input
                type="search"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Cari nama siswa atau NIS..."
                className="w-full h-9 px-3 rounded-xl border border-input bg-background text-xs outline-none focus:border-[#323d8f]"
              />
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-input bg-background text-xs outline-none focus:border-[#323d8f]"
              >
                <option value="all">Semua Kelas Ampuhan ({assignedClasses.length})</option>
                {assignedClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="sp-card p-6 text-center text-xs text-muted-foreground">
                Tidak ada siswa pada filter kelas ini.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredStudents.map((std) => {
                  const cls = classMap.get(std.classId)
                  return (
                    <div key={std.id} className="sp-card p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{std.fullName}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          NIS {std.nis} • {cls?.name || '-'} • {std.gender}
                        </p>
                        {std.parentPhone && (
                          <p className="text-[10.5px] text-muted-foreground">
                            Wali: {std.parentName || '-'} ({std.parentPhone})
                          </p>
                        )}
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${std.status === 'Aktif' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                        {std.status}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default MobileAkademikPage
