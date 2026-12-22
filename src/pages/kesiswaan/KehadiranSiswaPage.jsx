import { useEffect, useMemo, useState } from 'react'
import { todayWibISO } from '../../utils/dateWib.js'
import toast from 'react-hot-toast'
import * as XLSX from 'xlsx'
import DocumentPreviewPanel from '../../components/DocumentPreviewPanel.jsx'
import UnitFilterBar from '../../components/UnitFilterBar.jsx'
import { DEFAULT_ACADEMIC_YEAR, STUDENT_ATTENDANCE_STATUSES } from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'
import { resolveClassAttendanceRows } from '../../services/attendanceSyncService.js'
import { JOURNAL_PERIOD_OPTIONS, resolveJournalPeriodRange } from '../../services/journalService.js'
import {
  buildStudentAttendanceRecap,
  buildUnitAttendanceMonitoringSummary,
  exportStudentAttendanceRecapExcel,
  exportStudentAttendanceRecapPdf,
  exportStudentAttendanceRecapWord,
  buildStudentAttendanceRecapWordHtml,
  buildStudentAttendanceRecapExcelSheets,
  exportStudentAttendanceLogPdf,
  exportStudentAttendanceLogWord,
  buildStudentAttendanceLogWordHtml,
  buildStudentAttendanceLogExcelSheets,
} from '../../services/studentAttendanceRecapService.js'
import {
  useSimPres,
  ALL_UNITS,
  ROLE_KEPALA_SEKOLAH,
  hasPermission,
  addActivityLog,
  selectCurrentUser,
  selectCurrentUserRole,
  selectSelfStaff,
  selectActiveUnitId,
  selectActiveUnitLabel,
  selectScopedStudentAttendances,
  selectScopedClasses,
  selectScopedStudents,
  selectScopedSubjects,
  selectScopedSchedules,
  selectScopedStaff,
} from '../../store/simPresStore.jsx'

function KehadiranSiswaPage() {
  const { state, dispatch } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)
  const activeUnitId = selectActiveUnitId(state)
  const unitLabel = selectActiveUnitLabel(state)

  const attendances = useMemo(
    () => selectScopedStudentAttendances(state),
    [state.studentAttendances, activeUnitId, currentRole, currentUser?.unitId],
  )
  const classes = useMemo(
    () => selectScopedClasses(state),
    [state.classes, activeUnitId, currentRole, currentUser?.unitId],
  )
  const students = useMemo(
    () => selectScopedStudents(state),
    [state.students, activeUnitId, currentRole, currentUser?.unitId],
  )
  const subjects = useMemo(
    () => selectScopedSubjects(state),
    [state.subjects, activeUnitId, currentRole, currentUser?.unitId],
  )
  const schedules = useMemo(
    () => selectScopedSchedules(state),
    [state.classSchedules, activeUnitId, currentRole, currentUser?.unitId],
  )
  const scopedStaff = useMemo(
    () => selectScopedStaff(state).filter((s) => s.status === 'Aktif'),
    [state.staff, activeUnitId, currentRole, currentUser?.unitId],
  )

  const isPrincipal = currentRole === ROLE_KEPALA_SEKOLAH
  const canManageAttendance =
    hasPermission(state, currentRole, 'kesiswaanKehadiran', 'edit') ||
    hasPermission(state, currentRole, 'kesiswaanKehadiran', 'add')
  const canInputUnitAttendance = !isPrincipal && canManageAttendance

  const today = useMemo(() => todayWibISO(), [])
  const currentMonth = useMemo(() => today.slice(0, 7), [today])

  const [activeTab, setActiveTab] = useState(() => (currentRole === ROLE_KEPALA_SEKOLAH ? 'monitor' : 'recap')) // 'monitor' | 'recap' | 'logs' | 'input'

  useEffect(() => {
    if (isPrincipal && activeTab === 'input') {
      setActiveTab('monitor')
    }
  }, [isPrincipal, activeTab])

  // Periode terpadu (Harian, Mingguan, Bulanan, Sem. Ganjil, Sem. Genap, Kustom)
  const [periodType, setPeriodType] = useState('monthly')
  const [refDate, setRefDate] = useState(today)
  const [refMonth, setRefMonth] = useState(currentMonth)
  const [academicYear, setAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  // Filters
  const [filterClassId, setFilterClassId] = useState(() =>
    currentRole === ROLE_KEPALA_SEKOLAH ? 'all' : (classes[0]?.id || 'all'),
  )
  const [filterMode, setFilterMode] = useState(() =>
    currentRole === ROLE_KEPALA_SEKOLAH ? 'all' : 'homeroom_daily',
  ) // 'all' | 'homeroom_daily' | 'subject'
  const [filterSubjectId, setFilterSubjectId] = useState('all')
  const [filterTeacherId, setFilterTeacherId] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'excel' | 'word' | 'pdf'

  // State Input / Koreksi Presensi Unit (Kepsek / Admin Unit / Superadmin)
  const [inputClassId, setInputClassId] = useState(() => classes[0]?.id || '')
  const [inputMode, setInputMode] = useState('homeroom_daily')
  const [inputScheduleId, setInputScheduleId] = useState('')
  const [inputSubjectId, setInputSubjectId] = useState('')
  const [inputDate, setInputDate] = useState(today)
  const [inputSearch, setInputSearch] = useState('')
  const [draftMap, setDraftMap] = useState({})
  const [draftDirty, setDraftDirty] = useState(false)
  const [hydratedContextKey, setHydratedContextKey] = useState('')
  const [saveNonce, setSaveNonce] = useState(0)

  useEffect(() => {
    if (classes.length > 0) {
      if (filterClassId !== 'all' && !classes.some((c) => c.id === filterClassId)) {
        setFilterClassId(classes[0].id)
      }
      if (!inputClassId || !classes.some((c) => c.id === inputClassId)) {
        setInputClassId(classes[0].id)
      }
    } else {
      setInputClassId('')
    }
  }, [classes, filterClassId, inputClassId])

  const studentMap = useMemo(() => new Map((state.students || []).map((s) => [s.id, s])), [state.students])
  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])
  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])

  const academicYearOptions = useMemo(() => {
    const set = new Set([DEFAULT_ACADEMIC_YEAR, '2025/2026', '2026/2027', '2027/2028'])
    classes.forEach((c) => {
      if (c.academicYear) set.add(c.academicYear)
    })
    return Array.from(set).sort()
  }, [classes])

  const periodRange = useMemo(
    () =>
      resolveJournalPeriodRange({
        periodType,
        date: refDate,
        month: refMonth,
        academicYear,
        dateFrom,
        dateTo,
      }),
    [periodType, refDate, refMonth, academicYear, dateFrom, dateTo],
  )

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return attendances
      .filter((a) => {
        if (periodRange.startDate && a.attendanceDate < periodRange.startDate) return false
        if (periodRange.endDate && a.attendanceDate > periodRange.endDate) return false
        if (filterClassId !== 'all' && a.classId !== filterClassId) return false
        if (filterMode !== 'all' && a.attendanceMode !== filterMode) return false
        if (filterSubjectId !== 'all' && a.subjectId !== filterSubjectId) return false
        if (filterTeacherId !== 'all' && String(a.recordedByStaffId) !== String(filterTeacherId)) return false
        if (filterStatus !== 'all' && a.status !== filterStatus) return false
        if (q) {
          const std = studentMap.get(a.studentId)
          const hay = [std?.fullName, std?.nis, classMap.get(a.classId)?.name, a.recordedByName, a.notes]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => String(b.attendanceDate).localeCompare(String(a.attendanceDate)))
  }, [
    attendances, periodRange, filterClassId, filterMode, filterSubjectId,
    filterTeacherId, filterStatus, searchQuery, studentMap, classMap,
  ])

  const summary = useMemo(() => {
    const count = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 }
    filteredLogs.forEach((r) => {
      if (count[r.status] !== undefined) count[r.status] += 1
    })
    return count
  }, [filteredLogs])

  const monitoringSummary = useMemo(
    () =>
      buildUnitAttendanceMonitoringSummary({
        classes,
        students,
        attendances,
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
        mode: filterMode,
        subjectId: filterSubjectId,
      }),
    [classes, students, attendances, periodRange.startDate, periodRange.endDate, filterMode, filterSubjectId],
  )

  const filteredMonitorClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return monitoringSummary.classSummaries.filter((clsSum) => {
      if (filterClassId !== 'all' && clsSum.classId !== filterClassId) return false
      if (!q) return true
      if (
        String(clsSum.className || '').toLowerCase().includes(q) ||
        String(clsSum.homeroomTeacherName || '').toLowerCase().includes(q)
      ) {
        return true
      }
      return clsSum.attentionStudents.some(
        (s) =>
          String(s.fullName || '').toLowerCase().includes(q) ||
          String(s.nis || '').toLowerCase().includes(q),
      )
    })
  }, [monitoringSummary.classSummaries, filterClassId, searchQuery])

  // Rekap Matriks per Kelas
  const recapTargetClassId = filterClassId !== 'all' ? filterClassId : (classes[0]?.id || '')
  const recapClassObj = classMap.get(recapTargetClassId) || null
  const recapMode = filterMode === 'subject' ? 'subject' : 'homeroom_daily'

  const recap = useMemo(
    () =>
      buildStudentAttendanceRecap({
        students,
        attendances,
        classId: recapTargetClassId,
        mode: recapMode,
        subjectId: filterSubjectId !== 'all' ? filterSubjectId : null,
        periodType: periodType === 'custom' ? 'monthly' : periodType,
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
      }),
    [students, attendances, recapTargetClassId, recapMode, filterSubjectId, periodType, periodRange],
  )

  const warningStudents = useMemo(
    () => recap.rows.filter((r) => r.totalRecorded > 0 && (r.alpa >= 3 || r.attendancePct < 80)),
    [recap.rows],
  )

  const resolveUnitExportCtx = (targetClass = null) => {
    const unitId = targetClass?.unitId || (activeUnitId !== ALL_UNITS ? activeUnitId : (currentUser?.unitId || 'all'))
    const unitObj = unitId !== 'all' ? unitMap.get(unitId) : null
    return { unitId, unitObj, settings: state.settings }
  }

  const recapMeta = useMemo(() => {
    const ctx = resolveUnitExportCtx(recapClassObj)
    const subName = filterSubjectId !== 'all' ? subjectMap.get(filterSubjectId)?.name : 'Semua Mapel'
    return {
      className: recapClassObj?.name || '-',
      subjectOrModeLabel: recapMode === 'homeroom_daily' ? 'Harian Wali Kelas' : `Mapel: ${subName}`,
      periodType,
      periodLabel: periodRange.label,
      startDate: periodRange.startDate,
      endDate: periodRange.endDate,
      teacherName: recapClassObj?.homeroomTeacherName || currentUser?.name || 'Pimpinan / Admin Unit',
      unitName: ctx.unitObj?.nama || unitLabel,
      principalName: ctx.unitObj?.kepalaSekolah || '',
      ...ctx,
    }
  }, [recapClassObj, recapMode, filterSubjectId, subjectMap, periodType, periodRange, currentUser?.name, unitLabel, activeUnitId, unitMap, state.settings])

  // Input / Koreksi Presensi Unit
  const selectedInputClass = useMemo(
    () => classMap.get(inputClassId) || null,
    [classMap, inputClassId],
  )

  const inputClassSchedules = useMemo(
    () => schedules.filter((sch) => sch.classId === inputClassId),
    [schedules, inputClassId],
  )

  const inputUnitSubjects = useMemo(() => {
    const unitId = selectedInputClass?.unitId
    return subjects.filter((sub) => !unitId || sub.unitId === unitId)
  }, [subjects, selectedInputClass?.unitId])

  useEffect(() => {
    if (inputMode !== 'subject') return
    if (inputClassSchedules.length > 0) {
      const validSelection =
        inputScheduleId === '__manual_subject__' ||
        inputClassSchedules.some((s) => s.id === inputScheduleId)
      if (!inputScheduleId || !validSelection) {
        setInputScheduleId(inputClassSchedules[0].id)
      }
    } else if (inputScheduleId !== '__manual_subject__') {
      setInputScheduleId('__manual_subject__')
    }
  }, [inputMode, inputClassSchedules, inputScheduleId])

  useEffect(() => {
    if (inputMode !== 'subject') return
    if (inputUnitSubjects.length > 0) {
      if (!inputSubjectId || !inputUnitSubjects.some((s) => s.id === inputSubjectId)) {
        setInputSubjectId(inputUnitSubjects[0].id)
      }
    } else if (inputSubjectId) {
      setInputSubjectId('')
    }
  }, [inputMode, inputUnitSubjects, inputSubjectId])

  const activeInputSchedule = useMemo(() => {
    if (inputMode !== 'subject' || inputScheduleId === '__manual_subject__') return null
    return inputClassSchedules.find((s) => s.id === inputScheduleId) || null
  }, [inputMode, inputClassSchedules, inputScheduleId])

  const activeInputSubjectId = useMemo(() => {
    if (inputMode !== 'subject') return ''
    return activeInputSchedule?.subjectId || inputSubjectId || ''
  }, [inputMode, activeInputSchedule?.subjectId, inputSubjectId])

  const inputClassStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === inputClassId && s.status === 'Aktif')
        .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), 'id')),
    [students, inputClassId],
  )

  const filteredInputStudents = useMemo(() => {
    const q = inputSearch.trim().toLowerCase()
    if (!q) return inputClassStudents
    return inputClassStudents.filter((std) =>
      [std.fullName, std.nis].filter(Boolean).join(' ').toLowerCase().includes(q),
    )
  }, [inputClassStudents, inputSearch])

  const inputContextKey = useMemo(
    () =>
      [
        inputClassId || '',
        inputMode,
        inputMode === 'subject'
          ? activeInputSchedule?.id || `sub:${activeInputSubjectId}`
          : 'daily',
        inputDate || '',
        saveNonce,
      ].join('|'),
    [inputClassId, inputMode, activeInputSchedule?.id, activeInputSubjectId, inputDate, saveNonce],
  )

  const findExistingAttendance = (studentId) =>
    attendances.find((a) => {
      if (a.studentId !== studentId || a.attendanceDate !== inputDate) return false
      if (inputMode === 'homeroom_daily') return a.attendanceMode === 'homeroom_daily'
      if (a.attendanceMode !== 'subject') return false
      if (activeInputSchedule?.id) return a.scheduleId === activeInputSchedule.id
      return !a.scheduleId && (a.subjectId || '') === activeInputSubjectId
    })

  const buildFreshDraftFromAttendances = () => {
    const next = {}
    const resolved = resolveClassAttendanceRows(attendances, {
      mode: inputMode,
      classId: inputClassId,
      scheduleId: inputMode === 'subject' ? activeInputSchedule?.id || null : null,
      subjectId: inputMode === 'subject' ? activeInputSubjectId || null : null,
      date: inputDate,
    })
    const rowByStudent = new Map(resolved.rows.map((r) => [r.studentId, r]))
    const exactByStudent = new Map((resolved.exactRows || []).map((r) => [r.studentId, r]))
    inputClassStudents.forEach((std) => {
      const existing = rowByStudent.get(std.id)
      const exactRec = exactByStudent.get(std.id)
      next[std.id] = {
        status: existing?.status || 'Hadir',
        notes: existing?.notes || '',
        existingId: exactRec?.id || null,
      }
    })
    return next
  }

  useEffect(() => {
    const contextChanged = inputContextKey !== hydratedContextKey
    // Jangan timpa pilihan yang sedang diedit user sebelum disimpan
    if (!contextChanged && draftDirty) return
    const next = buildFreshDraftFromAttendances()
    setDraftMap(next)
    setHydratedContextKey(inputContextKey)
    if (contextChanged && draftDirty) {
      setDraftDirty(false)
    }
  }, [inputContextKey, hydratedContextKey, draftDirty, inputClassStudents, attendances, inputDate, inputMode, activeInputSchedule?.id, activeInputSubjectId])

  const existingSavedCount = useMemo(
    () => inputClassStudents.filter((std) => Boolean(findExistingAttendance(std.id))).length,
    [inputClassStudents, attendances, inputDate, inputMode, activeInputSchedule?.id, activeInputSubjectId],
  )

  const draftSummary = useMemo(() => {
    const counts = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 }
    inputClassStudents.forEach((std) => {
      const st = draftMap[std.id]?.status || 'Hadir'
      if (counts[st] !== undefined) counts[st] += 1
    })
    return counts
  }, [inputClassStudents, draftMap])

  const updateStudentDraft = (studentId, patch) => {
    setDraftDirty(true)
    setDraftMap((prev) => ({
      ...prev,
      [studentId]: { status: 'Hadir', notes: '', ...(prev[studentId] || {}), ...patch },
    }))
  }

  const handleSetAllStatus = (targetStatus) => {
    if (inputClassStudents.length === 0) return
    setDraftDirty(true)
    setDraftMap((prev) => {
      const next = { ...prev }
      inputClassStudents.forEach((std) => {
        next[std.id] = {
          ...(next[std.id] || {}),
          status: targetStatus,
          notes: next[std.id]?.notes || '',
        }
      })
      return next
    })
  }

  const handleReloadDraftFromStore = () => {
    setDraftMap(buildFreshDraftFromAttendances())
    setDraftDirty(false)
    toast.success('Draft dikembalikan ke data tersimpan di sistem.')
  }

  const handleSaveUnitAttendance = (goToRecap = false) => {
    if (!canManageAttendance) return
    if (!inputClassId || inputClassStudents.length === 0) {
      toast.error('Tidak ada siswa aktif pada kelas terpilih.')
      return
    }
    if (!inputDate) {
      toast.error('Pilih tanggal presensi terlebih dahulu.')
      return
    }
    if (inputMode === 'subject' && !activeInputSchedule && !activeInputSubjectId) {
      toast.error('Pilih jadwal atau mata pelajaran untuk kelas ini terlebih dahulu.')
      return
    }
    const cls = classMap.get(inputClassId)
    const records = inputClassStudents.map((std) => {
      const existing = findExistingAttendance(std.id)
      const d = draftMap[std.id] || { status: 'Hadir', notes: '' }
      return {
        id: d.existingId || existing?.id || newRecordId('satt'),
        unitId: cls?.unitId || std.unitId || currentUser?.unitId || 'sd',
        studentId: std.id,
        classId: inputClassId,
        attendanceMode: inputMode,
        scheduleId: inputMode === 'subject' ? activeInputSchedule?.id || null : null,
        subjectId: inputMode === 'subject' ? activeInputSubjectId || null : null,
        attendanceDate: inputDate,
        status: d.status || 'Hadir',
        notes: String(d.notes || '').trim(),
        recordedByStaffId: selfStaff?.id || null,
        recordedByName: currentUser?.name || selfStaff?.name || currentRole,
      }
    })
    dispatch({ type: 'UPSERT_STUDENT_ATTENDANCES', payload: records })
    addActivityLog(
      dispatch,
      state,
      'Ubah',
      `Presensi Siswa • ${cls?.name || '-'}`,
      `Menyimpan/mengoreksi kehadiran ${records.length} siswa (${inputMode === 'homeroom_daily' ? 'Harian Kelas' : `Mapel ${subjectMap.get(activeInputSubjectId)?.name || ''}`}) tanggal ${inputDate}`,
      currentUser?.name,
      currentRole,
      cls?.unitId,
    )
    // Sinkronkan filter Rekap & Log agar data yang baru disimpan langsung terlihat
    setFilterClassId(inputClassId)
    setFilterMode(inputMode)
    setFilterSubjectId(inputMode === 'subject' && activeInputSubjectId ? activeInputSubjectId : 'all')
    setRefDate(inputDate)
    setRefMonth(inputDate.slice(0, 7))
    setDraftDirty(false)
    setSaveNonce((n) => n + 1)
    toast.success(`Kehadiran ${records.length} siswa kelas ${cls?.name || '-'} (${inputDate}) disimpan`)
    if (goToRecap === true) {
      setActiveTab('recap')
    }
  }

  // Ekspor
  const exportExcel = () => {
    if (activeTab === 'recap') {
      if (!recapTargetClassId || recap.rows.length === 0) {
        toast.error('Belum ada data siswa pada kelas terpilih.')
        return
      }
      exportStudentAttendanceRecapExcel({ recap, meta: recapMeta })
      toast.success(`Rekap ${periodRange.label} diunduh (Excel).`)
      return
    }
    const rows = filteredLogs.map((r, i) => ({
      No: i + 1,
      Unit: unitMap.get(r.unitId)?.nama || String(r.unitId || '-').toUpperCase(),
      Tanggal: r.attendanceDate,
      NIS: studentMap.get(r.studentId)?.nis || '-',
      'Nama Siswa': studentMap.get(r.studentId)?.fullName || '-',
      Kelas: classMap.get(r.classId)?.name || '-',
      Mode: r.attendanceMode === 'homeroom_daily' ? 'Harian Wali Kelas' : 'Per Mata Pelajaran',
      'Mata Pelajaran': r.subjectId ? (subjectMap.get(r.subjectId)?.name || '-') : 'Harian Kelas',
      Status: r.status,
      Catatan: r.notes || '-',
      'Dicatat Oleh': r.recordedByName || '-',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Kehadiran Siswa')
    XLSX.writeFile(wb, `Log_Kehadiran_Siswa_${new Date().toISOString().slice(0, 10)}.xlsx`)
    toast.success('Log kehadiran siswa diekspor ke Excel.')
  }

  const exportWord = () => {
    if (activeTab === 'recap') {
      if (!recapTargetClassId || recap.rows.length === 0) {
        toast.error('Belum ada data siswa pada kelas terpilih.')
        return
      }
      exportStudentAttendanceRecapWord({ recap, meta: recapMeta })
      toast.success(`Rekap ${periodRange.label} diunduh (Word Portrait).`)
      return
    }
    exportStudentAttendanceLogWord({
      rows: filteredLogs,
      unitLabel,
      ...resolveUnitExportCtx(),
      studentMap,
      classMap,
      subjectMap,
    })
    toast.success('Log kehadiran siswa diekspor ke Word (Portrait).')
  }

  const exportPdf = () => {
    if (activeTab === 'recap') {
      if (!recapTargetClassId || recap.rows.length === 0) {
        toast.error('Belum ada data siswa pada kelas terpilih.')
        return
      }
      exportStudentAttendanceRecapPdf({ recap, meta: recapMeta })
      toast.success(`Rekap ${periodRange.label} diunduh (PDF Portrait).`)
      return
    }
    exportStudentAttendanceLogPdf({
      rows: filteredLogs,
      unitLabel,
      ...resolveUnitExportCtx(),
      studentMap,
      classMap,
      subjectMap,
    })
    toast.success('Log kehadiran siswa diekspor ke PDF (Portrait).')
  }

  const previewWordHtml = useMemo(() => {
    if (previewFormat !== 'word' && previewFormat !== 'pdf') return ''
    if (activeTab === 'recap') {
      return buildStudentAttendanceRecapWordHtml({ recap, meta: recapMeta })
    }
    return buildStudentAttendanceLogWordHtml({
      rows: filteredLogs,
      unitLabel,
      ...resolveUnitExportCtx(),
      studentMap,
      classMap,
      subjectMap,
    })
  }, [previewFormat, activeTab, recap, recapMeta, filteredLogs, unitLabel, activeUnitId, currentUser?.unitId, unitMap, state.settings, studentMap, classMap, subjectMap])

  const previewExcelSheets = useMemo(() => {
    if (previewFormat !== 'excel') return []
    if (activeTab === 'recap') {
      return buildStudentAttendanceRecapExcelSheets({ recap })
    }
    return buildStudentAttendanceLogExcelSheets({
      rows: filteredLogs,
      studentMap,
      classMap,
      subjectMap,
    })
  }, [previewFormat, activeTab, recap, filteredLogs, studentMap, classMap, subjectMap])

  const handleConfirmDownload = () => {
    if (previewFormat === 'excel') exportExcel()
    else if (previewFormat === 'word') exportWord()
    else if (previewFormat === 'pdf') exportPdf()
  }

  const statusBadge = (st) => {
    if (st === 'Hadir') return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    if (st === 'Sakit') return 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    if (st === 'Izin') return 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
  }

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-5 w-full min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Kesiswaan</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Kehadiran Siswa</span>
            <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">{unitLabel}</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">fact_check</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Pemantauan, Rekap &amp; Koreksi Kehadiran Siswa
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Rekap matriks Harian, Mingguan, Bulanan, Semester Ganjil/Genap serta pengelolaan absensi siswa per unit
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewFormat((prev) => (prev === 'excel' ? null : 'excel'))}
            className={`h-9 px-3.5 rounded-xl border font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              previewFormat === 'excel'
                ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                : 'border-border bg-card hover:bg-accent text-foreground'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">table_view</span>
            <span>Ekspor Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewFormat((prev) => (prev === 'word' ? null : 'word'))}
            className={`h-9 px-3.5 rounded-xl border font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              previewFormat === 'word'
                ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                : 'border-border bg-card hover:bg-accent text-foreground'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">description</span>
            <span>Ekspor Word</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewFormat((prev) => (prev === 'pdf' ? null : 'pdf'))}
            className={`h-9 px-3.5 rounded-xl border font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              previewFormat === 'pdf'
                ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                : 'border-border bg-card hover:bg-accent text-foreground'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">picture_as_pdf</span>
            <span>Ekspor PDF</span>
          </button>
        </div>
      </div>

      {/* Filter Unit (Superadmin interaktif / Unit Terkunci) */}
      <UnitFilterBar
        items={state.studentAttendances || []}
        countLabel="catatan"
        onUnitChange={() => {
          setFilterSubjectId('all')
          setFilterTeacherId('all')
        }}
      />

      {previewFormat && (
        <DocumentPreviewPanel
          format={previewFormat}
          orientation="portrait"
          previewHtml={previewWordHtml}
          excelSheets={previewExcelSheets}
          fileNameLabel={
            activeTab === 'recap'
              ? `${recapClassObj?.name || unitLabel} • ${periodRange.label}`
              : `Unit ${unitLabel} • ${filteredLogs.length} Catatan`
          }
          onDownload={handleConfirmDownload}
          onClose={() => setPreviewFormat(null)}
        />
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-muted-foreground">Siswa Aktif Unit</span>
          <div className="text-2xl font-bold text-foreground mt-1">{students.filter((s) => s.status === 'Aktif').length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-emerald-600">Hadir ({periodRange.label.split(' ')[0]})</span>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{summary.Hadir}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-amber-600">Sakit</span>
          <div className="text-2xl font-bold text-amber-600 mt-1">{summary.Sakit}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-blue-600">Izin</span>
          <div className="text-2xl font-bold text-blue-600 mt-1">{summary.Izin}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-rose-600">Alpa</span>
          <div className="text-2xl font-bold text-rose-600 mt-1">{summary.Alpa}</div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        {[
          { id: 'monitor', label: `Pantau Semua Kelas (${monitoringSummary.totals.totalClasses})`, icon: 'monitoring' },
          { id: 'recap', label: 'Rekap Matriks Periode', icon: 'assessment' },
          { id: 'logs', label: `Rincian Log (${filteredLogs.length})`, icon: 'list_alt' },
          ...(canInputUnitAttendance ? [{ id: 'input', label: 'Input / Koreksi Presensi Unit', icon: 'edit_note' }] : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#323d8f] text-white shadow-xs'
                : 'bg-card border border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Panel Periode & Filter Bersama untuk Tab Recap & Logs */}
      {activeTab !== 'input' && (
        <div className="bg-card border border-border rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-1.5">
              {JOURNAL_PERIOD_OPTIONS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setPeriodType(p.value)}
                  className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border transition-all cursor-pointer ${
                    periodType === p.value
                      ? 'bg-[#323d8f] text-white border-[#323d8f] shadow-2xs'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(periodType === 'daily' || periodType === 'weekly') && (
                <input
                  type="date"
                  value={refDate}
                  onChange={(e) => setRefDate(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
                />
              )}
              {periodType === 'monthly' && (
                <input
                  type="month"
                  value={refMonth}
                  onChange={(e) => setRefMonth(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
                />
              )}
              {(periodType === 'semester_ganjil' || periodType === 'semester_genap') && (
                <select
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
                >
                  {academicYearOptions.map((y) => (
                    <option key={y} value={y}>TA {y}</option>
                  ))}
                </select>
              )}
              {periodType === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-9 px-2.5 rounded-xl border border-input bg-background text-xs" />
                  <span className="text-xs text-muted-foreground">s/d</span>
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-9 px-2.5 rounded-xl border border-input bg-background text-xs" />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border/60">
            {(activeTab === 'logs' || activeTab === 'monitor') && (
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[17px]">search</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={activeTab === 'monitor' ? 'Cari kelas, wali kelas, siswa...' : 'Cari nama siswa, NIS, pencatat...'}
                  className="h-9 pl-9 pr-3 w-56 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
                />
              </div>
            )}
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
            >
              {(activeTab === 'logs' || activeTab === 'monitor') && <option value="all">Semua Kelas</option>}
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value)}
              className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
            >
              {(activeTab === 'logs' || activeTab === 'monitor') && <option value="all">Semua Mode Input</option>}
              <option value="homeroom_daily">Harian Kelas (Wali Kelas)</option>
              <option value="subject">Per Mata Pelajaran (Guru Mapel)</option>
            </select>
            {filterMode === 'subject' && (
              <select
                value={filterSubjectId}
                onChange={(e) => setFilterSubjectId(e.target.value)}
                className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
              >
                <option value="all">Semua Mata Pelajaran</option>
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>{sub.name}</option>
                ))}
              </select>
            )}
            {activeTab === 'logs' && (
              <>
                <select
                  value={filterTeacherId}
                  onChange={(e) => setFilterTeacherId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
                >
                  <option value="all">Semua Guru Pencatat</option>
                  {scopedStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
                >
                  <option value="all">Semua Status</option>
                  <option value="Hadir">Hadir</option>
                  <option value="Sakit">Sakit</option>
                  <option value="Izin">Izin</option>
                  <option value="Alpa">Alpa</option>
                </select>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===== TAB 0: PANTAU SEMUA KELAS UNIT (MONITORING KEPALA SEKOLAH / PIMPINAN) ===== */}
      {activeTab === 'monitor' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#323d8f]/20 bg-[#323d8f]/5 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-foreground text-sm">
                  Monitoring Presensi Seluruh Kelas — {unitLabel}
                </span>
                {isPrincipal && (
                  <span className="px-2 py-0.5 rounded-full bg-[#323d8f] text-white text-[10.5px] font-bold">
                    Mode Pantau Kepala Sekolah
                  </span>
                )}
              </div>
              <p className="text-muted-foreground">
                Periode: <strong>{periodRange.label}</strong> ({periodRange.startDate} s.d. {periodRange.endDate}) •{' '}
                <strong>{monitoringSummary.totals.reportedClasses} dari {monitoringSummary.totals.totalClasses} kelas</strong> sudah tercatat absensi ({monitoringSummary.totals.unitAttendancePct}% hadir)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                Hadir: {monitoringSummary.totals.Hadir}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                Sakit: {monitoringSummary.totals.Sakit}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold">
                Izin: {monitoringSummary.totals.Izin}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold">
                Alpa: {monitoringSummary.totals.Alpa}
              </span>
            </div>
          </div>

          {filteredMonitorClasses.length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-10 text-center text-xs text-muted-foreground">
              Tidak ada kelas yang cocok dengan filter pemantauan.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredMonitorClasses.map((clsSum) => (
                <div key={clsSum.classId} className="bg-card border border-border rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3 text-xs">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm font-bold text-foreground">{clsSum.className}</h3>
                          <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-semibold">
                            {clsSum.studentCount} Siswa
                          </span>
                        </div>
                        <p className="text-[11.5px] text-muted-foreground truncate mt-0.5">
                          Wali Kelas: {clsSum.homeroomTeacherName}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0 ${
                          clsSum.isReported
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {clsSum.isReported ? `Sudah Input (${clsSum.recordedStudentCount}/${clsSum.studentCount})` : 'Belum Diabsen'}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5 text-center rounded-xl bg-muted/40 p-2.5 tabular-nums">
                      <div>
                        <span className="block text-[10px] text-emerald-700 font-semibold">Hadir</span>
                        <span className="font-bold text-foreground">{clsSum.hadir}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-amber-700 font-semibold">Sakit</span>
                        <span className="font-bold text-foreground">{clsSum.sakit}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-blue-700 font-semibold">Izin</span>
                        <span className="font-bold text-foreground">{clsSum.izin}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-rose-700 font-semibold">Alpa</span>
                        <span className="font-bold text-foreground">{clsSum.alpa}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-muted-foreground font-semibold">%</span>
                        <span className="font-bold text-[#323d8f] dark:text-blue-300">{clsSum.attendancePct}%</span>
                      </div>
                    </div>

                    {clsSum.attentionStudents.length > 0 ? (
                      <div className="rounded-xl border border-border/70 bg-background/60 p-2.5 space-y-1.5">
                        <p className="text-[11px] font-bold text-muted-foreground">
                          Siswa Tidak Hadir ({clsSum.attentionStudents.length})
                        </p>
                        {clsSum.attentionStudents.slice(0, 4).map((att) => (
                          <div key={att.id || `${att.studentId}-${att.attendanceDate}`} className="flex items-start justify-between gap-2 text-[11px]">
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground truncate">{att.fullName}</p>
                              <p className="text-[10px] text-muted-foreground truncate">
                                {att.attendanceDate}{att.notes ? ` • ${att.notes}` : ''}
                              </p>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${statusBadge(att.status)}`}>
                              {att.status}
                            </span>
                          </div>
                        ))}
                        {clsSum.attentionStudents.length > 4 && (
                          <p className="text-[10.5px] text-primary font-semibold">
                            +{clsSum.attentionStudents.length - 4} lainnya di tab Rincian Log
                          </p>
                        )}
                      </div>
                    ) : clsSum.isReported ? (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                        Semua siswa hadir pada periode ini.
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Belum ada guru/wali kelas yang menginput absensi kelas ini pada periode terpilih.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterClassId(clsSum.classId)
                        if (filterMode === 'all') setFilterMode('homeroom_daily')
                        setActiveTab('recap')
                      }}
                      className="flex-1 h-8 px-3 rounded-xl border border-[#323d8f]/30 bg-[#323d8f]/10 hover:bg-[#323d8f]/20 text-[#323d8f] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Rekap Kelas</span>
                      <span className="material-symbols-outlined text-[15px]">chevron_right</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterClassId(clsSum.classId)
                        setActiveTab('logs')
                      }}
                      className="h-8 px-3 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold cursor-pointer"
                    >
                      Log
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===== TAB 1: REKAP MATRIKS PERIODE ===== */}
      {activeTab === 'recap' && (
        <div className="space-y-4">
          {warningStudents.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/25 p-4 text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-200">
                <span className="material-symbols-outlined text-[18px]">warning</span>
                <span>Peringatan Dini Kehadiran Siswa ({warningStudents.length} Siswa Perlu Perhatian)</span>
              </div>
              <p className="text-amber-700 dark:text-amber-300">
                Siswa berikut memiliki Alpa ≥ 3 atau persentase kehadiran di bawah 80% pada {periodRange.label}:{' '}
                <strong>{warningStudents.map((w) => `${w.fullName} (${w.attendancePct}%, A:${w.alpa})`).join('; ')}</strong>
              </p>
            </div>
          )}

          <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-muted/30 text-xs">
              <div>
                <span className="font-bold text-foreground">
                  Matriks Kehadiran Kelas {recapClassObj?.name || '-'}
                </span>
                <span className="text-muted-foreground ml-2">
                  • {periodRange.label} • {recap.totals.distinctDates} hari/sesi tercatat
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#323d8f]/10 text-[#323d8f] dark:text-primary font-bold">
                Rata-rata Hadir: {recap.totals.classAttendancePct}%
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4 w-12 text-center">No</th>
                    <th className="py-3 px-4">NIS</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-3 text-center text-emerald-700">Hadir</th>
                    <th className="py-3 px-3 text-center text-amber-700">Sakit</th>
                    <th className="py-3 px-3 text-center text-blue-700">Izin</th>
                    <th className="py-3 px-3 text-center text-rose-700">Alpa</th>
                    <th className="py-3 px-3 text-center">Total</th>
                    <th className="py-3 px-4 text-right">% Hadir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recap.rows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-muted-foreground">
                        Belum ada siswa aktif pada kelas terpilih.
                      </td>
                    </tr>
                  ) : (
                    recap.rows.map((r) => (
                      <tr key={r.studentId} className="hover:bg-muted/25">
                        <td className="py-3 px-4 text-center tabular-nums">{r.no}</td>
                        <td className="py-3 px-4 font-mono text-muted-foreground">{r.nis}</td>
                        <td className="py-3 px-4 font-semibold text-foreground">{r.fullName}</td>
                        <td className="py-3 px-3 text-center font-bold text-emerald-700 tabular-nums">{r.hadir}</td>
                        <td className="py-3 px-3 text-center font-bold text-amber-700 tabular-nums">{r.sakit}</td>
                        <td className="py-3 px-3 text-center font-bold text-blue-700 tabular-nums">{r.izin}</td>
                        <td className="py-3 px-3 text-center font-bold text-rose-700 tabular-nums">{r.alpa}</td>
                        <td className="py-3 px-3 text-center tabular-nums">{r.totalRecorded}</td>
                        <td className="py-3 px-4 text-right font-bold tabular-nums">
                          <span className={`px-2 py-0.5 rounded-full ${r.totalRecorded > 0 && r.attendancePct < 80 ? 'bg-rose-500/15 text-rose-700' : 'bg-emerald-500/15 text-emerald-700'}`}>
                            {r.attendancePct}%
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===== TAB 2: RINCIAN LOG KEHADIRAN ===== */}
      {activeTab === 'logs' && (
        <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  <th className="py-3 px-4">Tanggal</th>
                  {activeUnitId === ALL_UNITS && <th className="py-3 px-4">Unit</th>}
                  <th className="py-3 px-4">Siswa</th>
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Mode / Mata Pelajaran</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Catatan</th>
                  <th className="py-3 px-4">Guru Pencatat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={activeUnitId === ALL_UNITS ? 8 : 7} className="py-12 text-center text-muted-foreground">
                      Belum ada catatan kehadiran siswa pada periode dan filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((r) => {
                    const std = studentMap.get(r.studentId)
                    const cls = classMap.get(r.classId)
                    const sub = r.subjectId ? subjectMap.get(r.subjectId) : null
                    const uName = unitMap.get(r.unitId)?.nama || String(r.unitId || '-').toUpperCase()
                    return (
                      <tr key={r.id} className="hover:bg-muted/25 transition-colors">
                        <td className="py-3 px-4 font-mono font-semibold text-foreground">{r.attendanceDate}</td>
                        {activeUnitId === ALL_UNITS && (
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-semibold">
                              {uName.replace(/\s+Attin.*$/i, '')}
                            </span>
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{std?.fullName || 'Siswa'}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">NIS {std?.nis || '-'}</div>
                        </td>
                        <td className="py-3 px-4 font-medium text-foreground">{cls?.name || '-'}</td>
                        <td className="py-3 px-4">
                          {r.attendanceMode === 'homeroom_daily' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#323d8f]/10 text-[#323d8f] dark:text-primary font-semibold text-[11px]">
                              Harian Wali Kelas
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold text-[11px]">
                              Mapel: {sub?.name || '-'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusBadge(r.status)}`}>
                            {r.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground max-w-xs">{r.notes || '-'}</td>
                        <td className="py-3 px-4 text-muted-foreground">{r.recordedByName || '-'}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===== TAB 3: INPUT / KOREKSI PRESENSI UNIT ===== */}
      {activeTab === 'input' && canInputUnitAttendance && (
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-2xl p-4 shadow-2xs space-y-3 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Kelas</label>
                <select
                  value={inputClassId}
                  onChange={(e) => setInputClassId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                >
                  {classes.length === 0 ? (
                    <option value="">-- Belum ada kelas di unit ini --</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Mode Absensi</label>
                <select
                  value={inputMode}
                  onChange={(e) => setInputMode(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                >
                  <option value="homeroom_daily">Harian Kelas (Wali Kelas)</option>
                  <option value="subject">Per Mata Pelajaran (Sesi Jadwal / Mapel)</option>
                </select>
              </div>
              {inputMode === 'subject' && (
                <>
                  {inputClassSchedules.length > 0 && (
                    <div>
                      <label className="block font-semibold text-muted-foreground mb-1">Jadwal Pelajaran</label>
                      <select
                        value={inputScheduleId}
                        onChange={(e) => setInputScheduleId(e.target.value)}
                        className="h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                      >
                        {inputClassSchedules.map((sch) => (
                          <option key={sch.id} value={sch.id}>
                            {sch.dayName} ({sch.startTime}-{sch.endTime}) • {subjectMap.get(sch.subjectId)?.name || '-'} — {sch.teacherName}
                          </option>
                        ))}
                        <option value="__manual_subject__">+ Pilih Mapel Langsung (Tanpa Jadwal)</option>
                      </select>
                    </div>
                  )}
                  {(inputClassSchedules.length === 0 || inputScheduleId === '__manual_subject__') && (
                    <div>
                      <label className="block font-semibold text-muted-foreground mb-1">
                        Mata Pelajaran {inputClassSchedules.length === 0 ? '(Fallback Non-Jadwal)' : ''}
                      </label>
                      <select
                        value={inputSubjectId}
                        onChange={(e) => setInputSubjectId(e.target.value)}
                        className="h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                      >
                        {inputUnitSubjects.length === 0 ? (
                          <option value="">-- Belum ada mata pelajaran di unit --</option>
                        ) : (
                          inputUnitSubjects.map((sub) => (
                            <option key={sub.id} value={sub.id}>{sub.name}</option>
                          ))
                        )}
                      </select>
                    </div>
                  )}
                </>
              )}
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Tanggal</label>
                <input
                  type="date"
                  value={inputDate}
                  onChange={(e) => setInputDate(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label className="block font-semibold text-muted-foreground mb-1">Cari Siswa</label>
                <input
                  type="text"
                  value={inputSearch}
                  onChange={(e) => setInputSearch(e.target.value)}
                  placeholder="Cari nama atau NIS siswa..."
                  className="h-9 w-full px-3 rounded-xl border border-input bg-background text-foreground outline-none focus:border-[#323d8f]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => handleSaveUnitAttendance(false)}
                  disabled={inputClassStudents.length === 0}
                  className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">save</span>
                  <span>Simpan Kehadiran ({inputClassStudents.length} Siswa)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveUnitAttendance(true)}
                  disabled={inputClassStudents.length === 0}
                  className="h-9 px-3.5 rounded-xl border border-[#323d8f]/30 bg-[#323d8f]/10 hover:bg-[#323d8f]/20 disabled:opacity-50 text-[#323d8f] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">table_view</span>
                  <span>Simpan & Lihat Rekap</span>
                </button>
              </div>
            </div>

            <div className="pt-2.5 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold ${
                    existingSavedCount > 0
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                      : 'bg-muted text-muted-foreground border border-border'
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {existingSavedCount > 0 ? 'check_circle' : 'pending_actions'}
                  </span>
                  {existingSavedCount > 0
                    ? `Sudah Tersimpan (${existingSavedCount}/${inputClassStudents.length} siswa)`
                    : 'Belum Ada Data Tersimpan (Default Hadir)'}
                </span>
                {draftDirty && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 font-semibold">
                    Perubahan belum disimpan
                  </span>
                )}
                <span className="text-muted-foreground">
                  Ringkasan Input: <strong className="text-emerald-600">{draftSummary.Hadir} H</strong> •{' '}
                  <strong className="text-amber-600">{draftSummary.Sakit} S</strong> •{' '}
                  <strong className="text-sky-600">{draftSummary.Izin} I</strong> •{' '}
                  <strong className="text-rose-600">{draftSummary.Alpa} A</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSetAllStatus('Hadir')}
                  disabled={inputClassStudents.length === 0}
                  className="px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Tandai Semua Hadir
                </button>
                {draftDirty && (
                  <button
                    type="button"
                    onClick={handleReloadDraftFromStore}
                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground font-semibold cursor-pointer"
                  >
                    Batalkan Perubahan
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase">
                    <th className="py-3 px-4 w-12 text-center">No</th>
                    <th className="py-3 px-4">NIS</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">Status Kehadiran</th>
                    <th className="py-3 px-4">Catatan / Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredInputStudents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-muted-foreground">
                        {inputClassStudents.length === 0
                          ? 'Tidak ada siswa aktif di kelas ini.'
                          : 'Tidak ada siswa yang cocok dengan pencarian.'}
                      </td>
                    </tr>
                  ) : (
                    filteredInputStudents.map((std, idx) => {
                      const d = draftMap[std.id] || { status: 'Hadir', notes: '' }
                      const activeStyleByStatus = {
                        Hadir: 'bg-emerald-600 text-white border-emerald-600 shadow-2xs',
                        Sakit: 'bg-amber-500 text-white border-amber-500 shadow-2xs',
                        Izin: 'bg-sky-600 text-white border-sky-600 shadow-2xs',
                        Alpa: 'bg-rose-600 text-white border-rose-600 shadow-2xs',
                      }
                      return (
                        <tr key={std.id} className="hover:bg-muted/20">
                          <td className="py-2.5 px-4 text-center tabular-nums">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-mono text-muted-foreground">{std.nis}</td>
                          <td className="py-2.5 px-4 font-semibold text-foreground">{std.fullName}</td>
                          <td className="py-2.5 px-4">
                            <div className="inline-flex gap-1.5">
                              {STUDENT_ATTENDANCE_STATUSES.map((st) => {
                                const active = d.status === st.value
                                return (
                                  <button
                                    key={st.value}
                                    type="button"
                                    onClick={() => updateStudentDraft(std.id, { status: st.value })}
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                                      active
                                        ? activeStyleByStatus[st.value] || 'bg-[#323d8f] text-white border-[#323d8f]'
                                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                                    }`}
                                  >
                                    {st.label}
                                  </button>
                                )
                              })}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <input
                              type="text"
                              value={d.notes || ''}
                              onChange={(e) => updateStudentDraft(std.id, { notes: e.target.value })}
                              placeholder="Catatan surat / keterangan..."
                              className="h-8 w-full px-2.5 rounded-lg border border-input bg-background text-xs outline-none focus:border-[#323d8f]"
                            />
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default KehadiranSiswaPage
