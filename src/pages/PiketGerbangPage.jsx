import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  useSimPres,
  selectScopedGateDutySchedules,
  selectScopedGateDutyLogs,
  selectScopedStudents,
  selectScopedClasses,
  selectVisibleUnits,
  selectActiveUnitId,
  selectCurrentUser,
  selectCurrentUserRole,
  selectSelfStaff,
  hasPermission,
  addActivityLog,
  ALL_UNITS,
} from '../store/simPresStore.jsx'
import { DAYS_OF_WEEK, GATE_LOG_TYPES, GATE_SHIFT_OPTIONS } from '../data/academicStudentSeed.js'
import { newRecordId } from '../services/schoolModulesService.js'

function PiketGerbangPage() {
  const { state, dispatch } = useSimPres()
  const schedules = selectScopedGateDutySchedules(state)
  const logs = selectScopedGateDutyLogs(state)
  const students = selectScopedStudents(state)
  const classes = selectScopedClasses(state)
  const visibleUnits = selectVisibleUnits(state)
  const activeUnitId = selectActiveUnitId(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)

  const canManageSchedule = hasPermission(state, currentRole, 'piketGerbang', 'edit') || hasPermission(state, currentRole, 'piketGerbang', 'delete')
  const defaultUnitId = activeUnitId !== ALL_UNITS ? activeUnitId : (visibleUnits[0]?.id || 'sd')

  const [tab, setTab] = useState('pencatatan') // 'pencatatan' | 'jadwal' | 'rekap'

  // Form Jadwal Piket (mendukung multi-hari, misal >3x dalam seminggu)
  const [showScheduleModal, setShowScheduleModal] = useState(false)
  const [editingSchedule, setEditingSchedule] = useState(null)
  const [schForm, setSchForm] = useState({
    unitId: defaultUnitId,
    staffId: '',
    selectedDays: [1],
    shiftName: 'Pagi',
    startTime: '06:30',
    endTime: '07:45',
    notes: '',
  })

  // Form Log Piket Harian
  const [logForm, setLogForm] = useState({
    unitId: defaultUnitId,
    logDate: new Date().toISOString().slice(0, 10),
    logType: 'Siswa Terlambat',
    studentId: '',
    lateMinutes: 10,
    reason: '',
    followUp: '',
  })

  // Filter Rekap
  const [filterStartDate, setFilterStartDate] = useState('')
  const [filterEndDate, setFilterEndDate] = useState('')
  const [filterClassId, setFilterClassId] = useState('all')
  const [filterType, setFilterType] = useState('all')

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const unitStaffForSchedule = useMemo(
    () => (state.staff || []).filter((s) => s.status === 'Aktif' && (!schForm.unitId || s.unitId === schForm.unitId)),
    [state.staff, schForm.unitId]
  )
  const unitStudentsForLog = useMemo(
    () => (state.students || []).filter((s) => s.status === 'Aktif' && (!logForm.unitId || s.unitId === logForm.unitId)),
    [state.students, logForm.unitId]
  )

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (filterStartDate && l.logDate < filterStartDate) return false
      if (filterEndDate && l.logDate > filterEndDate) return false
      if (filterClassId !== 'all' && l.classId !== filterClassId) return false
      if (filterType !== 'all' && l.logType !== filterType) return false
      return true
    })
  }, [logs, filterStartDate, filterEndDate, filterClassId, filterType])

  // Ringkasan jadwal piket mingguan per guru/pegawai (mendukung >3x/minggu)
  const weeklyStaffSummary = useMemo(() => {
    const map = new Map()
    schedules.forEach((g) => {
      if (g.isActive === false) return
      const key = String(g.staffId || g.staffNiy || g.staffName)
      if (!map.has(key)) {
        map.set(key, {
          staffId: g.staffId,
          staffName: g.staffName,
          staffNiy: g.staffNiy,
          unitId: g.unitId,
          items: [],
        })
      }
      map.get(key).items.push(g)
    })
    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        items: entry.items.sort((a, b) => a.dayOfWeek - b.dayOfWeek),
      }))
      .sort((a, b) => b.items.length - a.items.length || String(a.staffName).localeCompare(String(b.staffName), 'id'))
  }, [schedules])

  const openCreateSchedule = (prefillStaffId = '') => {
    setEditingSchedule(null)
    setSchForm({
      unitId: defaultUnitId,
      staffId: prefillStaffId ? String(prefillStaffId) : '',
      selectedDays: [1],
      shiftName: 'Pagi',
      startTime: '06:30',
      endTime: '07:45',
      notes: '',
    })
    setShowScheduleModal(true)
  }

  const openEditSchedule = (item) => {
    setEditingSchedule(item)
    setSchForm({
      unitId: item.unitId || defaultUnitId,
      staffId: String(item.staffId || ''),
      selectedDays: [Number(item.dayOfWeek) || 1],
      shiftName: item.shiftName || 'Pagi',
      startTime: String(item.startTime || '06:30').slice(0, 5),
      endTime: String(item.endTime || '07:45').slice(0, 5),
      notes: item.notes || '',
    })
    setShowScheduleModal(true)
  }

  const toggleDaySelection = (dayVal) => {
    setSchForm((prev) => {
      const exists = prev.selectedDays.includes(dayVal)
      if (editingSchedule) {
        return { ...prev, selectedDays: [dayVal] }
      }
      const next = exists
        ? prev.selectedDays.filter((d) => d !== dayVal)
        : [...prev.selectedDays, dayVal].sort((a, b) => a - b)
      return { ...prev, selectedDays: next }
    })
  }

  const handleSaveSchedule = (e) => {
    e.preventDefault()
    if (!canManageSchedule) {
      toast.error('Hanya Kepala Sekolah atau Admin yang dapat mengisi jadwal piket.')
      return
    }
    if (!schForm.staffId) {
      toast.error('Pilih guru/pegawai yang bertugas piket gerbang.')
      return
    }
    if (!schForm.selectedDays.length) {
      toast.error('Pilih minimal 1 hari piket.')
      return
    }
    if (schForm.endTime <= schForm.startTime) {
      toast.error('Jam selesai harus lebih besar dari jam mulai.')
      return
    }

    const staffObj = (state.staff || []).find((s) => String(s.id) === String(schForm.staffId))

    if (editingSchedule) {
      const dayVal = Number(schForm.selectedDays[0])
      const dayObj = DAYS_OF_WEEK.find((d) => d.value === dayVal)
      const payload = {
        ...editingSchedule,
        unitId: schForm.unitId,
        staffId: staffObj ? staffObj.id : Number(schForm.staffId),
        staffNiy: staffObj?.niy || editingSchedule.staffNiy || '',
        staffName: staffObj?.name || editingSchedule.staffName || '-',
        dayOfWeek: dayVal,
        dayName: dayObj?.label || 'Senin',
        shiftName: schForm.shiftName,
        startTime: schForm.startTime,
        endTime: schForm.endTime,
        notes: schForm.notes.trim(),
      }
      dispatch({ type: 'UPDATE_GATE_DUTY_SCHEDULE', payload })
      addActivityLog(dispatch, state, 'Ubah', `Piket Gerbang • ${payload.staffName}`, `Mengubah jadwal piket gerbang hari ${payload.dayName} (${payload.shiftName})`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Jadwal piket ${payload.staffName} (${payload.dayName}) diperbarui.`)
      setShowScheduleModal(false)
      return
    }

    const itemsToCreate = schForm.selectedDays.map((dayVal) => {
      const dayObj = DAYS_OF_WEEK.find((d) => d.value === Number(dayVal))
      return {
        id: newRecordId('gds'),
        unitId: schForm.unitId,
        staffId: staffObj ? staffObj.id : Number(schForm.staffId),
        staffNiy: staffObj?.niy || '',
        staffName: staffObj?.name || '-',
        dayOfWeek: Number(dayVal),
        dayName: dayObj?.label || 'Senin',
        shiftName: schForm.shiftName,
        startTime: schForm.startTime,
        endTime: schForm.endTime,
        isActive: true,
        notes: schForm.notes.trim(),
      }
    })

    const existingSet = new Set(
      (state.gateDutySchedules || []).map(
        (g) => `${g.unitId}|${g.staffId}|${g.dayOfWeek}|${g.shiftName}`
      )
    )
    const freshItems = itemsToCreate.filter(
      (it) => !existingSet.has(`${it.unitId}|${it.staffId}|${it.dayOfWeek}|${it.shiftName}`)
    )

    if (freshItems.length === 0) {
      toast.error('Seluruh hari & shift yang dipilih sudah ada untuk pegawai tersebut.')
      return
    }

    dispatch({ type: 'BULK_ADD_GATE_DUTY_SCHEDULES', payload: freshItems })
    const dayLabels = freshItems.map((i) => i.dayName).join(', ')
    addActivityLog(dispatch, state, 'Tambah', `Piket Gerbang • ${freshItems[0].staffName}`, `Menjadwalkan piket ${freshItems.length} hari (${dayLabels}) — ${schForm.shiftName}`, currentUser?.name, currentRole, schForm.unitId)
    toast.success(`${freshItems.length} jadwal piket (${dayLabels}) untuk ${freshItems[0].staffName} berhasil disimpan.`)
    setShowScheduleModal(false)
  }

  const handleSaveLog = (e) => {
    e.preventDefault()
    if (!logForm.reason.trim()) {
      toast.error('Keterangan / alasan wajib diisi.')
      return
    }
    const isStudentRelated = logForm.logType !== 'Kejadian Harian'
    const std = isStudentRelated
      ? unitStudentsForLog.find((s) => s.id === logForm.studentId)
      : null
    if (isStudentRelated && !std) {
      toast.error('Pilih siswa terlebih dahulu untuk log keterlambatan/izin.')
      return
    }
    const cls = std ? classMap.get(std.classId) : null
    const payload = {
      id: newRecordId('gdl'),
      unitId: std?.unitId || logForm.unitId,
      dutyScheduleId: null,
      logDate: logForm.logDate,
      eventTime: new Date().toISOString(),
      logType: logForm.logType,
      studentId: std?.id || null,
      studentName: std?.fullName || '',
      classId: std?.classId || null,
      className: cls?.name || '',
      lateMinutes: logForm.logType === 'Siswa Terlambat' ? Math.max(0, Number(logForm.lateMinutes) || 0) : 0,
      reason: logForm.reason.trim(),
      followUp: logForm.followUp.trim(),
      recordedByStaffId: selfStaff?.id || null,
      recordedByName: currentUser?.name || selfStaff?.name || 'Petugas Piket',
    }
    dispatch({ type: 'ADD_GATE_DUTY_LOG', payload })
    addActivityLog(dispatch, state, 'Tambah', `Piket Gerbang • ${payload.logType}`, `${payload.studentName ? payload.studentName + ' — ' : ''}${payload.reason}`, currentUser?.name, currentRole, payload.unitId)
    toast.success('Catatan piket gerbang berhasil direkam.')
    setLogForm((prev) => ({ ...prev, studentId: '', reason: '', followUp: '' }))
  }

  const exportRekapExcel = () => {
    const rows = filteredLogs.map((l, i) => ({
      No: i + 1,
      Tanggal: l.logDate,
      Waktu: l.eventTime ? new Date(l.eventTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-',
      Kategori: l.logType,
      Siswa: l.studentName || '-',
      Kelas: l.className || '-',
      'Terlambat (mnt)': l.lateMinutes || 0,
      Keterangan: l.reason,
      'Tindak Lanjut': l.followUp || '-',
      Petugas: l.recordedByName,
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Piket Gerbang')
    XLSX.writeFile(wb, `Rekap_Piket_Gerbang_${new Date().toISOString().slice(0, 10)}.xlsx`)
    toast.success('Rekap piket gerbang diekspor ke Excel.')
  }

  const exportRekapPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape' })
    doc.setFontSize(14)
    doc.text('REKAP PIKET GERBANG SEKOLAH', 14, 15)
    autoTable(doc, {
      startY: 22,
      head: [['No', 'Tanggal', 'Kategori', 'Siswa / Kelas', 'Terlambat', 'Keterangan', 'Petugas']],
      body: filteredLogs.map((l, i) => [
        i + 1,
        l.logDate,
        l.logType,
        l.studentName ? `${l.studentName} (${l.className || '-'})` : '-',
        l.lateMinutes ? `${l.lateMinutes} mnt` : '-',
        l.reason,
        l.recordedByName,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [50, 61, 143] },
    })
    doc.save(`Rekap_Piket_Gerbang_${new Date().toISOString().slice(0, 10)}.pdf`)
    toast.success('Rekap piket gerbang diekspor ke PDF.')
  }

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-6 w-full min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Operasional</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Piket Gerbang</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">door_front</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Piket Gerbang Sekolah
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Pengaturan jadwal petugas piket, pencatatan siswa terlambat & izin keluar/masuk, serta rekap kejadian harian
          </p>
        </div>

        {/* Sub-navigasi Tab */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-card border border-border self-start md:self-auto">
          {[
            { id: 'pencatatan', label: 'Pencatatan Harian', icon: 'edit_note' },
            { id: 'jadwal', label: 'Jadwal Piket', icon: 'calendar_month' },
            { id: 'rekap', label: 'Rekap Piket', icon: 'summarize' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                tab === t.id ? 'bg-[#323d8f] text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: PENCATATAN HARIAN */}
      {tab === 'pencatatan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-card border border-border rounded-2xl p-5 shadow-xs flex flex-col gap-4">
            <div className="flex items-center gap-2 pb-2 border-b border-border">
              <span className="material-symbols-outlined text-[#323d8f] text-[20px]">add_circle</span>
              <h2 className="text-sm font-bold text-foreground">Catat Aktivitas Gerbang</h2>
            </div>

            <form onSubmit={handleSaveLog} className="flex flex-col gap-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={logForm.logDate}
                    onChange={(e) => setLogForm({ ...logForm, logDate: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jenis Aktivitas</label>
                  <select
                    value={logForm.logType}
                    onChange={(e) => setLogForm({ ...logForm, logType: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                  >
                    {GATE_LOG_TYPES.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>
              </div>

              {visibleUnits.length > 1 && (
                <div>
                  <label className="block font-semibold text-foreground mb-1">Unit Sekolah</label>
                  <select
                    value={logForm.unitId}
                    onChange={(e) => setLogForm({ ...logForm, unitId: e.target.value, studentId: '' })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
              )}

              {logForm.logType !== 'Kejadian Harian' && (
                <>
                  <div>
                    <label className="block font-semibold text-foreground mb-1">Pilih Siswa *</label>
                    <select
                      value={logForm.studentId}
                      onChange={(e) => setLogForm({ ...logForm, studentId: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                    >
                      <option value="">-- Cari / Pilih Siswa --</option>
                      {unitStudentsForLog.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} — {classMap.get(s.classId)?.name || 'Tanpa Kelas'} (NIS {s.nis})
                        </option>
                      ))}
                    </select>
                  </div>

                  {logForm.logType === 'Siswa Terlambat' && (
                    <div>
                      <label className="block font-semibold text-foreground mb-1">Durasi Keterlambatan (menit)</label>
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={logForm.lateMinutes}
                        onChange={(e) => setLogForm({ ...logForm, lateMinutes: e.target.value })}
                        className="w-full h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                      />
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block font-semibold text-foreground mb-1">Alasan / Kronologi Kejadian *</label>
                <textarea
                  rows={3}
                  required
                  value={logForm.reason}
                  onChange={(e) => setLogForm({ ...logForm, reason: e.target.value })}
                  placeholder="Tuliskan alasan keterlambatan, keperluan izin keluar/masuk, atau catatan gerbang..."
                  className="w-full p-2.5 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                />
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Tindak Lanjut (Opsional)</label>
                <input
                  type="text"
                  value={logForm.followUp}
                  onChange={(e) => setLogForm({ ...logForm, followUp: e.target.value })}
                  placeholder="Contoh: Diizinkan masuk kelas / dijemput orang tua"
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                />
              </div>

              <button
                type="submit"
                className="h-10 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-bold cursor-pointer transition-colors"
              >
                Simpan Catatan Piket
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-card border border-border rounded-2xl p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="text-sm font-bold text-foreground">Log Aktivitas Gerbang Terbaru</h2>
              <span className="text-xs text-muted-foreground">{logs.length} entri</span>
            </div>

            <div className="flex flex-col gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              {logs.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">Belum ada catatan piket gerbang.</p>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="p-3.5 rounded-2xl border border-border bg-background/60 flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                            l.logType === 'Siswa Terlambat'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : l.logType === 'Izin Keluar'
                                ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                : l.logType === 'Izin Masuk'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-500/15 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {l.logType}
                        </span>
                        {l.lateMinutes > 0 && (
                          <span className="text-[11px] font-bold text-rose-600">+{l.lateMinutes} menit</span>
                        )}
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {l.logDate} • {l.eventTime ? new Date(l.eventTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''}
                        </span>
                      </div>
                      {l.studentName && (
                        <p className="text-xs font-bold text-foreground">
                          {l.studentName} <span className="font-normal text-muted-foreground">({l.className || '-'})</span>
                        </p>
                      )}
                      <p className="text-xs text-foreground/90">{l.reason}</p>
                      {l.followUp && <p className="text-[11px] text-muted-foreground">Tindak lanjut: {l.followUp}</p>}
                      <p className="text-[10.5px] text-muted-foreground">Dicatat oleh: {l.recordedByName}</p>
                    </div>
                    {canManageSchedule && (
                      <button
                        type="button"
                        onClick={() => {
                          dispatch({ type: 'DELETE_GATE_DUTY_LOG', payload: l.id })
                          toast.success('Catatan piket gerbang dihapus.')
                        }}
                        className="shrink-0 h-7 px-2 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/15 text-[10.5px] font-semibold cursor-pointer"
                        title="Hapus catatan"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: JADWAL PIKET */}
      {tab === 'jadwal' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Diisi oleh <strong>Kepala Sekolah / Admin</strong>. Guru atau pegawai dapat ditugaskan piket <strong>lebih dari 3 kali dalam seminggu</strong> (1–6 hari/minggu).
            </p>
            {canManageSchedule && (
              <button
                type="button"
                onClick={() => openCreateSchedule()}
                className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px]">add</span>
                <span>Tambah / Atur Jadwal Piket</span>
              </button>
            )}
          </div>

          {/* Ringkasan Frekuensi Piket Mingguan per Petugas */}
          {weeklyStaffSummary.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {weeklyStaffSummary.map((entry) => (
                <div key={entry.staffId || entry.staffName} className="p-3.5 rounded-2xl bg-card border border-border shadow-2xs flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{entry.staffName}</p>
                      <p className="text-[11px] text-muted-foreground">NIY {entry.staffNiy || '-'}</p>
                    </div>
                    <span className={`shrink-0 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                      entry.items.length > 3
                        ? 'bg-[#323d8f] text-white'
                        : 'bg-[#323d8f]/10 text-[#323d8f] dark:text-primary'
                    }`}>
                      {entry.items.length}x / minggu
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {entry.items.map((it) => (
                      <span key={it.id} className="px-2 py-0.5 rounded-md bg-muted text-[10.5px] font-semibold text-foreground">
                        {it.dayName} ({it.shiftName})
                      </span>
                    ))}
                  </div>
                  {canManageSchedule && (
                    <button
                      type="button"
                      onClick={() => openCreateSchedule(entry.staffId)}
                      className="self-start text-[11px] font-semibold text-[#323d8f] dark:text-primary hover:underline cursor-pointer"
                    >
                      + Tambah Hari Piket
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Hari</th>
                    <th className="py-3 px-4">Shift & Jam</th>
                    <th className="py-3 px-4">Petugas Piket</th>
                    <th className="py-3 px-4">Catatan</th>
                    {canManageSchedule && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {schedules
                    .slice()
                    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
                    .map((g) => (
                      <tr key={g.id} className="hover:bg-muted/25">
                        <td className="py-3 px-4 font-bold text-[#323d8f] dark:text-primary">{g.dayName}</td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-foreground">{g.shiftName}</span>
                          <span className="ml-2 font-mono text-muted-foreground">
                            {String(g.startTime).slice(0, 5)} - {String(g.endTime).slice(0, 5)}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{g.staffName}</div>
                          <div className="text-[11px] text-muted-foreground">NIY {g.staffNiy || '-'}</div>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">{g.notes || '-'}</td>
                        {canManageSchedule && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditSchedule(g)}
                                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-accent text-foreground text-[11px] font-medium cursor-pointer"
                              >
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  dispatch({ type: 'DELETE_GATE_DUTY_SCHEDULE', payload: g.id })
                                  toast.success('Jadwal piket dihapus.')
                                }}
                                className="h-8 px-2.5 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/15 text-[11px] cursor-pointer"
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REKAP PIKET */}
      {tab === 'rekap' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
                className="h-9 px-3 rounded-xl border border-input bg-background"
              />
              <span className="text-muted-foreground">s/d</span>
              <input
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
                className="h-9 px-3 rounded-xl border border-input bg-background"
              />
              <select
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                className="h-9 px-3 rounded-xl border border-input bg-background"
              >
                <option value="all">Semua Kelas</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="h-9 px-3 rounded-xl border border-input bg-background"
              >
                <option value="all">Semua Kategori</option>
                {GATE_LOG_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportRekapExcel}
                className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-accent text-xs font-semibold cursor-pointer"
              >
                Ekspor Excel
              </button>
              <button
                type="button"
                onClick={exportRekapPdf}
                className="h-9 px-3 rounded-xl bg-[#323d8f] text-white text-xs font-semibold cursor-pointer"
              >
                Ekspor PDF
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-muted-foreground">Total Catatan</span>
              <div className="text-2xl font-bold text-foreground mt-1">{filteredLogs.length}</div>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-amber-600">Siswa Terlambat</span>
              <div className="text-2xl font-bold text-amber-600 mt-1">
                {filteredLogs.filter((l) => l.logType === 'Siswa Terlambat').length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-blue-600">Izin Keluar / Masuk</span>
              <div className="text-2xl font-bold text-blue-600 mt-1">
                {filteredLogs.filter((l) => l.logType === 'Izin Keluar' || l.logType === 'Izin Masuk').length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-muted-foreground">Kejadian Harian</span>
              <div className="text-2xl font-bold text-foreground mt-1">
                {filteredLogs.filter((l) => l.logType === 'Kejadian Harian').length}
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Tanggal & Jam</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Siswa / Kelas</th>
                    <th className="py-3 px-4">Keterangan</th>
                    <th className="py-3 px-4">Petugas Piket</th>
                    {canManageSchedule && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={canManageSchedule ? 6 : 5} className="py-10 text-center text-muted-foreground">Tidak ada data rekap piket pada filter ini.</td>
                    </tr>
                  ) : (
                    filteredLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-muted/25">
                        <td className="py-3 px-4 font-mono">
                          <div className="font-semibold text-foreground">{l.logDate}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {l.eventTime ? new Date(l.eventTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-foreground">{l.logType}</span>
                          {l.lateMinutes > 0 && <div className="text-[11px] text-rose-600 font-bold">+{l.lateMinutes} menit</div>}
                        </td>
                        <td className="py-3 px-4">
                          {l.studentName ? (
                            <>
                              <div className="font-semibold text-foreground">{l.studentName}</div>
                              <div className="text-[11px] text-muted-foreground">{l.className || '-'}</div>
                            </>
                          ) : '-'}
                        </td>
                        <td className="py-3 px-4 max-w-sm">
                          <div className="text-foreground">{l.reason}</div>
                          {l.followUp && <div className="text-[11px] text-muted-foreground">Tindak lanjut: {l.followUp}</div>}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">{l.recordedByName}</td>
                        {canManageSchedule && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                dispatch({ type: 'DELETE_GATE_DUTY_LOG', payload: l.id })
                                toast.success('Log piket gerbang dihapus.')
                              }}
                              className="h-8 px-2.5 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/15 text-[11px] cursor-pointer"
                            >
                              Hapus
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Jadwal Piket (Multi-Hari > 3x/minggu untuk Kepala Sekolah / Admin) */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowScheduleModal(false)}>
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white">
              <h2 className="text-sm font-bold">
                {editingSchedule ? 'Ubah Jadwal Piket Gerbang' : 'Atur Jadwal Piket Gerbang (Multi-Hari)'}
              </h2>
              <button type="button" onClick={() => setShowScheduleModal(false)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveSchedule} className="p-5 flex flex-col gap-3.5 text-xs">
              {visibleUnits.length > 1 && (
                <div>
                  <label className="block font-semibold text-foreground mb-1">Unit</label>
                  <select
                    value={schForm.unitId}
                    onChange={(e) => setSchForm({ ...schForm, unitId: e.target.value, staffId: '' })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-foreground mb-1">Guru / Pegawai Bertugas *</label>
                <select
                  required
                  value={schForm.staffId}
                  onChange={(e) => setSchForm({ ...schForm, staffId: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                >
                  <option value="">-- Pilih Guru/Pegawai --</option>
                  {unitStaffForSchedule.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.niy}) — {s.role}</option>
                  ))}
                </select>
              </div>

              {/* Pilihan Multi-Hari (1 - 6 hari dalam seminggu) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                  <label className="font-semibold text-foreground">
                    Pilih Hari Piket ({schForm.selectedDays.length} hari dipilih) *
                  </label>
                  {!editingSchedule && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSchForm((p) => ({ ...p, selectedDays: [1, 2, 3, 4, 5] }))}
                        className="px-2 py-0.5 rounded-md bg-muted hover:bg-accent text-[10.5px] font-semibold cursor-pointer"
                      >
                        Sen–Jum (5x)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSchForm((p) => ({ ...p, selectedDays: [1, 2, 3, 4, 5, 6] }))}
                        className="px-2 py-0.5 rounded-md bg-[#323d8f]/10 text-[#323d8f] dark:text-primary text-[10.5px] font-semibold cursor-pointer"
                      >
                        Sen–Sab (6x)
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {DAYS_OF_WEEK.map((d) => {
                    const selected = schForm.selectedDays.includes(d.value)
                    return (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => toggleDaySelection(d.value)}
                        className={`h-9 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                            : 'bg-background border-input text-foreground hover:bg-accent'
                        }`}
                      >
                        {d.label}
                      </button>
                    )
                  })}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {editingSchedule
                    ? 'Pilih hari pengganti untuk entri jadwal ini.'
                    : 'Anda dapat memilih lebih dari 3 hari sekaligus (hingga 6 hari dalam seminggu).'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Shift</label>
                  <select
                    value={schForm.shiftName}
                    onChange={(e) => setSchForm({ ...schForm, shiftName: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                  >
                    {GATE_SHIFT_OPTIONS.map((sh) => (
                      <option key={sh} value={sh}>{sh}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jam Mulai</label>
                  <input type="time" value={schForm.startTime} onChange={(e) => setSchForm({ ...schForm, startTime: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-input bg-background" />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jam Selesai</label>
                  <input type="time" value={schForm.endTime} onChange={(e) => setSchForm({ ...schForm, endTime: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-input bg-background" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-foreground mb-1">Catatan (Opsional)</label>
                <input type="text" value={schForm.notes} onChange={(e) => setSchForm({ ...schForm, notes: e.target.value })} placeholder="Pos gerbang utama" className="w-full h-9 px-3 rounded-xl border border-input bg-background" />
              </div>
              <div className="pt-2 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowScheduleModal(false)} className="h-9 px-4 rounded-xl border border-border font-semibold cursor-pointer">Batal</button>
                <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] text-white font-semibold cursor-pointer">
                  {editingSchedule ? 'Simpan Perubahan' : `Simpan (${schForm.selectedDays.length} Hari)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default PiketGerbangPage
