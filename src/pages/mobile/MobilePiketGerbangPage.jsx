import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import Icon from '../../components/Icon.jsx'
import {
  useSimPres,
  selectSelfStaff,
  selectCurrentUser,
  selectCurrentUserRole,
  selectTeacherGateDutySchedules,
  selectIsStaffOnGateDutyToday,
  selectScopedGateDutyLogs,
  selectScopedGateDutySchedules,
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ROLE_KEPALA_SEKOLAH,
} from '../../store/simPresStore.jsx'
import { DAYS_OF_WEEK, GATE_LOG_TYPES, GATE_SHIFT_OPTIONS } from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'

function MobilePiketGerbangPage() {
  const { state, dispatch } = useSimPres()
  const staff = selectSelfStaff(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const canManageSchedule = [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH].includes(currentRole)

  const mySchedules = selectTeacherGateDutySchedules(state)
  const unitSchedules = selectScopedGateDutySchedules(state)
  const canInputLog = selectIsStaffOnGateDutyToday(state)
  const logs = selectScopedGateDutyLogs(state)

  const [tab, setTab] = useState('catat') // 'catat' | 'jadwal' | 'riwayat'
  const [logType, setLogType] = useState('Siswa Terlambat')
  const [studentId, setStudentId] = useState('')
  const [lateMinutes, setLateMinutes] = useState(10)
  const [reason, setReason] = useState('')
  const [followUp, setFollowUp] = useState('')

  // Form Pengisian Jadwal Piket (khusus Kepala Sekolah / Admin Unit / Superadmin)
  const [showScheduleForm, setShowScheduleForm] = useState(false)
  const [schStaffId, setSchStaffId] = useState('')
  const [schDays, setSchDays] = useState([1, 2, 3, 4])
  const [schShift, setSchShift] = useState('Pagi')
  const [schStart, setSchStart] = useState('06:30')
  const [schEnd, setSchEnd] = useState('07:45')
  const [schNotes, setSchNotes] = useState('')

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const activeUnitId = currentUser?.unitId || staff?.unitId || 'sd'

  const unitStudents = useMemo(
    () => (state.students || []).filter((s) => s.status === 'Aktif' && (!activeUnitId || s.unitId === activeUnitId)),
    [state.students, activeUnitId]
  )
  const unitStaff = useMemo(
    () => (state.staff || []).filter((s) => s.status === 'Aktif' && (currentRole === ROLE_SUPERADMIN || s.unitId === activeUnitId)),
    [state.staff, currentRole, activeUnitId]
  )

  const displayedSchedules = canManageSchedule ? unitSchedules : mySchedules

  const toggleDay = (dayVal) => {
    setSchDays((prev) =>
      prev.includes(dayVal)
        ? prev.filter((d) => d !== dayVal)
        : [...prev, dayVal].sort((a, b) => a - b)
    )
  }

  const handleSaveSchedules = (e) => {
    e.preventDefault()
    if (!canManageSchedule) return
    if (!schStaffId) {
      toast.error('Pilih guru/pegawai yang bertugas piket.')
      return
    }
    if (!schDays.length) {
      toast.error('Pilih minimal 1 hari piket.')
      return
    }
    if (schEnd <= schStart) {
      toast.error('Jam selesai harus lebih besar dari jam mulai.')
      return
    }
    const targetStaff = unitStaff.find((s) => String(s.id) === String(schStaffId))
    const unitIdForSch = targetStaff?.unitId || activeUnitId

    const existingSet = new Set(
      (state.gateDutySchedules || []).map(
        (g) => `${g.unitId}|${g.staffId}|${g.dayOfWeek}|${g.shiftName}`
      )
    )

    const items = schDays
      .map((dayVal) => {
        const dayObj = DAYS_OF_WEEK.find((d) => d.value === Number(dayVal))
        return {
          id: newRecordId('gds'),
          unitId: unitIdForSch,
          staffId: targetStaff ? targetStaff.id : Number(schStaffId),
          staffNiy: targetStaff?.niy || '',
          staffName: targetStaff?.name || '-',
          dayOfWeek: Number(dayVal),
          dayName: dayObj?.label || 'Senin',
          shiftName: schShift,
          startTime: schStart,
          endTime: schEnd,
          isActive: true,
          notes: schNotes.trim(),
        }
      })
      .filter((it) => !existingSet.has(`${it.unitId}|${it.staffId}|${it.dayOfWeek}|${it.shiftName}`))

    if (items.length === 0) {
      toast.error('Seluruh hari & shift yang dipilih sudah terdaftar untuk pegawai tersebut.')
      return
    }

    dispatch({ type: 'BULK_ADD_GATE_DUTY_SCHEDULES', payload: items })
    toast.success(`${items.length} jadwal piket (${items.map((i) => i.dayName).join(', ')}) disimpan.`)
    setShowScheduleForm(false)
    setSchNotes('')
  }

  const handleSubmitLog = (e) => {
    e.preventDefault()
    if (!canInputLog) {
      toast.error('Anda tidak memiliki penugasan piket gerbang.')
      return
    }
    if (!reason.trim()) {
      toast.error('Keterangan wajib diisi.')
      return
    }
    const isStudent = logType !== 'Kejadian Harian'
    const std = isStudent ? unitStudents.find((s) => s.id === studentId) : null
    if (isStudent && !std) {
      toast.error('Pilih siswa terlebih dahulu.')
      return
    }
    const cls = std ? classMap.get(std.classId) : null
    const nowIso = new Date().toISOString()
    const payload = {
      id: newRecordId('gdl'),
      unitId: std?.unitId || activeUnitId,
      dutyScheduleId: mySchedules[0]?.id || null,
      logDate: nowIso.slice(0, 10),
      eventTime: nowIso,
      logType,
      studentId: std?.id || null,
      studentName: std?.fullName || '',
      classId: std?.classId || null,
      className: cls?.name || '',
      lateMinutes: logType === 'Siswa Terlambat' ? Math.max(0, Number(lateMinutes) || 0) : 0,
      reason: reason.trim(),
      followUp: followUp.trim(),
      recordedByStaffId: staff?.id || null,
      recordedByName: currentUser?.name || staff?.name || 'Petugas Piket',
    }
    dispatch({ type: 'ADD_GATE_DUTY_LOG', payload })
    toast.success('Log piket gerbang tersimpan.')
    setStudentId('')
    setReason('')
    setFollowUp('')
  }

  return (
    <div className="sp-page pb-6">
      <div className="px-4 pt-3 flex flex-col gap-3.5">
        <section className="rounded-3xl bg-[#323d8f] text-white p-4 shadow-md flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] text-white/75 font-medium">Operasional Sekolah</span>
            <h1 className="text-lg font-bold leading-snug">Piket Gerbang</h1>
            <p className="text-[11.5px] text-white/80 mt-0.5">
              {canManageSchedule
                ? `Mode ${currentRole}: Kelola jadwal & pantau log gerbang`
                : mySchedules.length > 0
                  ? `Jadwal Anda (${mySchedules.length}x/minggu): ${mySchedules.map((s) => s.dayName).join(', ')}`
                  : 'Pantau jadwal & catat aktivitas gerbang'}
            </p>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <Icon name="door_front" className="text-[22px]" />
          </span>
        </section>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-card border border-border">
          {[
            { id: 'catat', label: 'Catat Log', icon: 'edit_note' },
            { id: 'jadwal', label: canManageSchedule ? 'Atur Jadwal' : 'Jadwal Saya', icon: 'calendar_month' },
            { id: 'riwayat', label: `Riwayat (${logs.length})`, icon: 'history' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2 px-2 rounded-xl text-[11.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                tab === t.id ? 'bg-[#323d8f] text-white shadow-xs' : 'text-muted-foreground'
              }`}
            >
              <Icon name={t.icon} className="text-[15px]" />
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>

        {tab === 'catat' && (
          !canInputLog ? (
            <div className="sp-card p-6 text-center text-xs text-muted-foreground">
              Anda belum terjadwal sebagai petugas piket gerbang. Hubungi Kepala Sekolah atau Admin jika perlu penugasan piket.
            </div>
          ) : (
            <form onSubmit={handleSubmitLog} className="sp-card p-4 flex flex-col gap-3 text-xs">
              <div>
                <label className="block font-semibold text-foreground mb-1">Kategori Log</label>
                <select value={logType} onChange={(e) => setLogType(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-input bg-background">
                  {GATE_LOG_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              {logType !== 'Kejadian Harian' && (
                <>
                  <div>
                    <label className="block font-semibold text-foreground mb-1">Siswa *</label>
                    <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-input bg-background">
                      <option value="">-- Pilih Siswa --</option>
                      {unitStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} — {classMap.get(s.classId)?.name || '-'}
                        </option>
                      ))}
                    </select>
                  </div>

                  {logType === 'Siswa Terlambat' && (
                    <div>
                      <label className="block font-semibold text-foreground mb-1">Keterlambatan (menit)</label>
                      <input type="number" min={1} max={240} value={lateMinutes} onChange={(e) => setLateMinutes(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-input bg-background" />
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block font-semibold text-foreground mb-1">Keterangan / Alasan *</label>
                <textarea rows={3} required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tuliskan keterangan kejadian..." className="w-full p-2.5 rounded-xl border border-input bg-background" />
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Tindak Lanjut (Opsional)</label>
                <input type="text" value={followUp} onChange={(e) => setFollowUp(e.target.value)} placeholder="Contoh: Diarahkan ke kelas" className="w-full h-9 px-3 rounded-xl border border-input bg-background" />
              </div>

              <button type="submit" className="h-10 rounded-xl bg-[#323d8f] text-white font-bold cursor-pointer">
                Simpan Catatan Gerbang
              </button>
            </form>
          )
        )}

        {tab === 'jadwal' && (
          <div className="flex flex-col gap-3">
            {canManageSchedule && (
              <div className="sp-card p-3.5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-bold text-foreground">Pengaturan Jadwal Piket Unit</h2>
                    <p className="text-[11px] text-muted-foreground">Bisa pilih lebih dari 3 hari/minggu per petugas</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScheduleForm((v) => !v)}
                    className="h-8 px-3 rounded-xl bg-[#323d8f] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    {showScheduleForm ? 'Tutup' : '+ Atur Jadwal'}
                  </button>
                </div>

                {showScheduleForm && (
                  <form onSubmit={handleSaveSchedules} className="pt-3 border-t border-border flex flex-col gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-foreground mb-1">Guru / Pegawai Bertugas *</label>
                      <select
                        required
                        value={schStaffId}
                        onChange={(e) => setSchStaffId(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                      >
                        <option value="">-- Pilih Guru / Pegawai --</option>
                        {unitStaff.map((s) => (
                          <option key={s.id} value={s.id}>{s.name} ({s.niy})</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="font-semibold text-foreground">Pilih Hari ({schDays.length} hari/minggu)</label>
                        <div className="flex gap-1">
                          <button type="button" onClick={() => setSchDays([1, 2, 3, 4, 5])} className="px-2 py-0.5 rounded bg-muted text-[10px] font-semibold cursor-pointer">Sen–Jum</button>
                          <button type="button" onClick={() => setSchDays([1, 2, 3, 4, 5, 6])} className="px-2 py-0.5 rounded bg-[#323d8f]/10 text-[#323d8f] text-[10px] font-semibold cursor-pointer">Sen–Sab</button>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {DAYS_OF_WEEK.map((d) => {
                          const active = schDays.includes(d.value)
                          return (
                            <button
                              key={d.value}
                              type="button"
                              onClick={() => toggleDay(d.value)}
                              className={`h-8 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                                active ? 'bg-[#323d8f] border-[#323d8f] text-white' : 'bg-background border-input text-foreground'
                              }`}
                            >
                              {d.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block font-semibold text-foreground mb-1">Shift</label>
                        <select value={schShift} onChange={(e) => setSchShift(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-input bg-background">
                          {GATE_SHIFT_OPTIONS.map((sh) => <option key={sh} value={sh}>{sh}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-foreground mb-1">Mulai</label>
                        <input type="time" value={schStart} onChange={(e) => setSchStart(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-input bg-background" />
                      </div>
                      <div>
                        <label className="block font-semibold text-foreground mb-1">Selesai</label>
                        <input type="time" value={schEnd} onChange={(e) => setSchEnd(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-input bg-background" />
                      </div>
                    </div>

                    <input
                      type="text"
                      value={schNotes}
                      onChange={(e) => setSchNotes(e.target.value)}
                      placeholder="Catatan pos gerbang (opsional)"
                      className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                    />

                    <button type="submit" className="h-9 rounded-xl bg-[#323d8f] text-white font-bold cursor-pointer">
                      Simpan Jadwal ({schDays.length} Hari)
                    </button>
                  </form>
                )}
              </div>
            )}

            {displayedSchedules.length === 0 ? (
              <div className="sp-card p-6 text-center text-xs text-muted-foreground">Belum ada jadwal piket gerbang.</div>
            ) : (
              displayedSchedules
                .slice()
                .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
                .map((g) => (
                  <div key={g.id} className="sp-card p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground">{g.dayName} • Shift {g.shiftName}</p>
                      {canManageSchedule && (
                        <p className="text-[11px] font-semibold text-[#323d8f] dark:text-primary truncate">{g.staffName}</p>
                      )}
                      <p className="text-[11px] text-muted-foreground">{g.notes || 'Penjagaan gerbang sekolah'}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2.5 py-1 rounded-xl bg-[#323d8f]/10 text-[#323d8f] dark:text-primary font-mono text-[11px] font-bold">
                        {String(g.startTime).slice(0, 5)} - {String(g.endTime).slice(0, 5)}
                      </span>
                      {canManageSchedule && (
                        <button
                          type="button"
                          onClick={() => {
                            dispatch({ type: 'DELETE_GATE_DUTY_SCHEDULE', payload: g.id })
                            toast.success('Jadwal piket dihapus.')
                          }}
                          className="w-8 h-8 rounded-xl border border-destructive/30 text-destructive flex items-center justify-center cursor-pointer"
                          title="Hapus"
                        >
                          <Icon name="delete" className="text-[16px]" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
            )}
          </div>
        )}

        {tab === 'riwayat' && (
          <div className="flex flex-col gap-2">
            {logs.length === 0 ? (
              <div className="sp-card p-6 text-center text-xs text-muted-foreground">Belum ada riwayat piket gerbang.</div>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="sp-card p-3.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                      {l.logType} {l.lateMinutes > 0 ? `(+${l.lateMinutes} mnt)` : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-mono text-muted-foreground">{l.logDate}</span>
                      {canManageSchedule && (
                        <button
                          type="button"
                          onClick={() => {
                            dispatch({ type: 'DELETE_GATE_DUTY_LOG', payload: l.id })
                            toast.success('Log piket gerbang dihapus.')
                          }}
                          className="w-7 h-7 rounded-lg border border-destructive/30 text-destructive flex items-center justify-center cursor-pointer"
                          title="Hapus log"
                        >
                          <Icon name="delete" className="text-[14px]" />
                        </button>
                      )}
                    </div>
                  </div>
                  {l.studentName && <p className="text-xs font-bold text-foreground">{l.studentName} ({l.className || '-'})</p>}
                  <p className="text-xs text-muted-foreground">{l.reason}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default MobilePiketGerbangPage
