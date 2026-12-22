import { useEffect, useMemo, useState } from 'react'
import { todayWibISO } from '../../utils/dateWib.js'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import Icon from '../../components/Icon.jsx'
import DocumentPreviewPanel from '../../components/DocumentPreviewPanel.jsx'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input, Select } from '@/components/ui/input'
import {
  useSimPres,
  selectSelfStaff,
  selectCurrentUserRole,
  selectTeacherHomeroomClasses,
  selectTeacherSchedules,
  selectScopedClasses,
  selectScopedSchedules,
  selectScopedStudents,
  selectScopedStudentAttendances,
  selectActiveUnitLabel,
  ROLE_ADMIN_UNIT,
  ROLE_KEPALA_SEKOLAH,
  ROLE_SUPERADMIN,
} from '../../store/simPresStore.jsx'
import { STUDENT_ATTENDANCE_STATUSES, DEFAULT_ACADEMIC_YEAR } from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'
import { resolveClassAttendanceRows } from '../../services/attendanceSyncService.js'
import {
  ATTENDANCE_RECAP_PERIODS,
  resolveAttendancePeriodRange,
  buildStudentAttendanceRecap,
  buildUnitAttendanceMonitoringSummary,
  exportStudentAttendanceRecapExcel,
  exportStudentAttendanceRecapPdf,
  exportStudentAttendanceRecapWord,
  buildStudentAttendanceRecapWordHtml,
  buildStudentAttendanceRecapExcelSheets,
} from '../../services/studentAttendanceRecapService.js'

const STATUS_STYLE = {
  Hadir: {
    box: 'border-emerald-600 bg-emerald-600 text-white shadow-2xs',
    idle: 'border-border bg-background hover:border-emerald-400',
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  Sakit: {
    box: 'border-amber-500 bg-amber-500 text-white shadow-2xs',
    idle: 'border-border bg-background hover:border-amber-400',
    pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  Izin: {
    box: 'border-blue-600 bg-blue-600 text-white shadow-2xs',
    idle: 'border-border bg-background hover:border-blue-400',
    pill: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  },
  Alpa: {
    box: 'border-rose-600 bg-rose-600 text-white shadow-2xs',
    idle: 'border-border bg-background hover:border-rose-400',
    pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
}

/**
 * Halaman Input & Rekap Kehadiran Siswa (Mobile):
 * - Deteksi otomatis peran Wali Kelas / Guru Mapel / Peran Ganda.
 * - Mode Tabel Rapi (otomatis Hadir, centang manual H/S/I/A, dan uncheck siswa tidak hadir)
 *   serta Mode Kartu.
 * - Unduh Rekap Kehadiran Harian, Mingguan, Bulanan, Semester Ganjil, & Semester Genap (Excel/PDF).
 */
function MobileKehadiranSiswaPage() {
  const { state, dispatch } = useSimPres()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const staff = selectSelfStaff(state)
  const currentRole = selectCurrentUserRole(state)
  const unitLabel = selectActiveUnitLabel(state)
  const isPrincipal = currentRole === ROLE_KEPALA_SEKOLAH
  const isUnitManager = [ROLE_KEPALA_SEKOLAH, ROLE_ADMIN_UNIT, ROLE_SUPERADMIN].includes(currentRole)

  const personalHomerooms = selectTeacherHomeroomClasses(state)
  const personalSchedules = selectTeacherSchedules(state)
  const unitClasses = selectScopedClasses(state).filter((c) => c.isActive !== false)
  const unitSchedules = selectScopedSchedules(state)
  const unitStudents = isUnitManager ? selectScopedStudents(state) : (state.students || [])
  const scopedAttendances = isUnitManager ? selectScopedStudentAttendances(state) : (state.studentAttendances || [])

  // Pimpinan & Admin Unit dapat melihat seluruh kelas/jadwal unitnya
  const homeroomClasses = isUnitManager ? unitClasses : personalHomerooms
  const mySchedules = isUnitManager ? unitSchedules : personalSchedules

  const hasHomeroom = homeroomClasses.length > 0
  const hasSubjectSchedules = mySchedules.length > 0

  const today = useMemo(() => todayWibISO(), [])
  const currentMonth = useMemo(() => today.slice(0, 7), [today])

  const initialModeParam = searchParams.get('mode')
  const initialDateParam = searchParams.get('date')
  const initialClassParam = searchParams.get('classId')
  const initialScheduleParam = searchParams.get('scheduleId')
  const initialSectionParam = searchParams.get('section')

  const [mode, setMode] = useState(() => {
    if (initialModeParam === 'subject' && hasSubjectSchedules) return 'subject'
    if (initialModeParam === 'homeroom_daily' && hasHomeroom) return 'homeroom_daily'
    return hasHomeroom ? 'homeroom_daily' : 'subject'
  })
  const [activeSection, setActiveSection] = useState(() => {
    if (initialSectionParam === 'recap') return 'recap'
    if (initialSectionParam === 'monitor' && isUnitManager) return 'monitor'
    if (isPrincipal) return 'monitor'
    return 'input'
  })
  const [monitorMode, setMonitorMode] = useState('all') // 'all' | 'homeroom_daily' | 'subject'
  const [monitorQuery, setMonitorQuery] = useState('')
  const [viewLayout, setViewLayout] = useState('table') // 'table' | 'card'
  const [attendanceDate, setAttendanceDate] = useState(() => initialDateParam || today)
  const [selectedHomeroomClassId, setSelectedHomeroomClassId] = useState(() => initialClassParam || homeroomClasses[0]?.id || '')
  const [selectedScheduleId, setSelectedScheduleId] = useState(() => initialScheduleParam || mySchedules[0]?.id || '')
  const [draftMap, setDraftMap] = useState({})
  const [expandedNotes, setExpandedNotes] = useState({})
  const [savedBannerVisible, setSavedBannerVisible] = useState(false)
  const [syncKind, setSyncKind] = useState('none') // 'exact' | 'fallback' | 'none'

  // State Rekap & Unduh Periode
  const [periodType, setPeriodType] = useState('daily')
  const [recapMonth, setRecapMonth] = useState(currentMonth)
  const [recapAcademicYear, setRecapAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'excel' | 'word' | 'pdf'

  useEffect(() => {
    if (isPrincipal && activeSection === 'input') {
      setActiveSection('monitor')
    }
  }, [isPrincipal, activeSection])

  useEffect(() => {
    if (hasHomeroom && !hasSubjectSchedules) setMode('homeroom_daily')
    else if (!hasHomeroom && hasSubjectSchedules) setMode('subject')
  }, [hasHomeroom, hasSubjectSchedules])

  useEffect(() => {
    if (!selectedHomeroomClassId && homeroomClasses[0]?.id) {
      setSelectedHomeroomClassId(homeroomClasses[0].id)
    }
  }, [homeroomClasses, selectedHomeroomClassId])

  useEffect(() => {
    if (!selectedScheduleId && mySchedules[0]?.id) {
      setSelectedScheduleId(mySchedules[0].id)
    }
  }, [mySchedules, selectedScheduleId])

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])
  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])

  const activeSchedule = useMemo(
    () => mySchedules.find((s) => s.id === selectedScheduleId) || mySchedules[0] || null,
    [mySchedules, selectedScheduleId],
  )

  const activeClassId =
    mode === 'homeroom_daily'
      ? selectedHomeroomClassId || homeroomClasses[0]?.id || ''
      : activeSchedule?.classId || ''

  const activeClass = classMap.get(activeClassId) || null

  const academicYearOptions = useMemo(() => {
    const set = new Set([DEFAULT_ACADEMIC_YEAR, '2025/2026', '2026/2027', '2027/2028'])
    if (activeClass?.academicYear) set.add(activeClass.academicYear)
    return Array.from(set).sort()
  }, [activeClass?.academicYear])

  useEffect(() => {
    if (activeClass?.academicYear) {
      setRecapAcademicYear(activeClass.academicYear)
    }
  }, [activeClass?.academicYear])

  const classStudents = useMemo(
    () =>
      (state.students || [])
        .filter((s) => s.classId === activeClassId && s.status === 'Aktif')
        .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), 'id')),
    [state.students, activeClassId],
  )

  // Hydrate draft: otomatis 'Hadir' apabila belum ada data tersimpan pada tanggal & sesi terpilih
  useEffect(() => {
    const resolved = resolveClassAttendanceRows(state.studentAttendances || [], {
      mode,
      classId: activeClassId,
      scheduleId: mode === 'subject' ? activeSchedule?.id || null : null,
      subjectId: mode === 'subject' ? activeSchedule?.subjectId || null : null,
      date: attendanceDate,
    })
    setSyncKind(resolved.kind)
    const rowByStudent = new Map(resolved.rows.map((r) => [r.studentId, r]))
    const exactByStudent = new Map((resolved.exactRows || []).map((r) => [r.studentId, r]))
    const nextDraft = {}
    classStudents.forEach((std) => {
      // Terisi otomatis dari Jurnal / sesi lain pada hari yang sama (fallback), tetap bisa diedit.
      const existing = rowByStudent.get(std.id)
      const exactRec = exactByStudent.get(std.id)
      nextDraft[std.id] = {
        status: existing?.status || 'Hadir',
        notes: existing?.notes || '',
        existingId: exactRec?.id || null,
      }
    })
    setDraftMap(nextDraft)
  }, [classStudents, state.studentAttendances, attendanceDate, mode, activeSchedule?.id, activeSchedule?.subjectId, activeClassId])

  const setStudentField = (studentId, field, value) => {
    setDraftMap((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || { status: 'Hadir', notes: '' }),
        [field]: value,
      },
    }))
  }

  /**
   * Klik kotak yang sedang tercentang akan melepas centang (status = '') untuk menandai
   * siswa tidak hadir; klik kotak lain akan memindahkan centang ke status tersebut.
   */
  const toggleStudentStatus = (studentId, clickedStatus) => {
    setDraftMap((prev) => {
      const current = prev[studentId] || { status: 'Hadir', notes: '' }
      const nextStatus = current.status === clickedStatus ? '' : clickedStatus
      return {
        ...prev,
        [studentId]: {
          ...current,
          status: nextStatus,
        },
      }
    })
  }

  const markAllPresent = () => {
    setDraftMap((prev) => {
      const copy = { ...prev }
      classStudents.forEach((s) => {
        copy[s.id] = { ...(copy[s.id] || {}), status: 'Hadir' }
      })
      return copy
    })
    toast.success('Semua siswa dicentang Hadir')
  }

  const uncheckAllStudents = () => {
    setDraftMap((prev) => {
      const copy = { ...prev }
      classStudents.forEach((s) => {
        copy[s.id] = { ...(copy[s.id] || {}), status: '' }
      })
      return copy
    })
    toast.success('Semua centang dikosongkan untuk pengisian manual')
  }

  const toggleNoteRow = (studentId) => {
    setExpandedNotes((prev) => ({ ...prev, [studentId]: !prev[studentId] }))
  }

  const handleSave = () => {
    if (!activeClassId || classStudents.length === 0) {
      toast.error('Tidak ada siswa aktif pada kelas terpilih.')
      return
    }
    let uncheckedConvertedCount = 0
    const records = classStudents.map((std) => {
      const d = draftMap[std.id] || { status: 'Hadir', notes: '' }
      const resolvedStatus = d.status || 'Alpa'
      if (!d.status) uncheckedConvertedCount += 1
      return {
        id: d.existingId || newRecordId('satt'),
        unitId: activeClass?.unitId || std.unitId || staff?.unitId || 'sd',
        studentId: std.id,
        classId: activeClassId,
        attendanceMode: mode,
        scheduleId: mode === 'subject' ? activeSchedule?.id || null : null,
        subjectId: mode === 'subject' ? activeSchedule?.subjectId || null : null,
        attendanceDate,
        status: resolvedStatus,
        notes: String(d.notes || '').trim(),
        recordedByStaffId: staff?.id || null,
        recordedByName: staff?.name || 'Guru',
      }
    })

    dispatch({ type: 'UPSERT_STUDENT_ATTENDANCES', payload: records })
    setSavedBannerVisible(true)
    if (uncheckedConvertedCount > 0) {
      toast.success(
        `Kehadiran ${records.length} siswa disimpan (${uncheckedConvertedCount} tanpa centang dicatat Alpa)`,
      )
    } else {
      toast.success(`Kehadiran ${records.length} siswa berhasil disimpan`)
    }
  }

  const counts = useMemo(() => {
    const c = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, Kosong: 0 }
    classStudents.forEach((s) => {
      const st = draftMap[s.id]?.status
      if (!st) c.Kosong += 1
      else if (c[st] !== undefined) c[st] += 1
    })
    return c
  }, [classStudents, draftMap])

  // Kalkulasi Rekap Periode (Harian, Mingguan, Bulanan, Semester Ganjil & Genap)
  const periodRange = useMemo(
    () =>
      resolveAttendancePeriodRange({
        periodType,
        date: attendanceDate,
        month: recapMonth,
        academicYear: recapAcademicYear,
      }),
    [periodType, attendanceDate, recapMonth, recapAcademicYear],
  )

  const recap = useMemo(
    () =>
      buildStudentAttendanceRecap({
        students: state.students || [],
        attendances: state.studentAttendances || [],
        classId: activeClassId,
        mode,
        subjectId: activeSchedule?.subjectId || null,
        scheduleId: activeSchedule?.id || null,
        periodType,
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
      }),
    [
      state.students,
      state.studentAttendances,
      activeClassId,
      mode,
      activeSchedule?.subjectId,
      activeSchedule?.id,
      periodType,
      periodRange.startDate,
      periodRange.endDate,
    ],
  )

  const recapMeta = useMemo(() => {
    const targetUnitId = activeClass?.unitId || staff?.unitId || 'sd'
    const unitObj = unitMap.get(targetUnitId)
    const subName = activeSchedule?.subjectId ? subjectMap.get(activeSchedule.subjectId)?.name : null
    return {
      className: activeClass?.name || '-',
      subjectOrModeLabel: mode === 'homeroom_daily' ? 'Harian Wali Kelas' : `Mapel ${subName || '-'}`,
      periodType,
      periodLabel: periodRange.label,
      startDate: periodRange.startDate,
      endDate: periodRange.endDate,
      teacherName: staff?.name || 'Guru',
      unitId: targetUnitId,
      unitObj,
      settings: state.settings,
      unitName: unitObj?.nama || unitObj?.name || 'SDIT Attin Sumbar',
      principalName: unitObj?.kepalaSekolah || '',
    }
  }, [unitMap, activeClass, staff, activeSchedule?.subjectId, subjectMap, mode, periodType, periodRange, state.settings])

  const handleDownloadExcel = () => {
    if (!activeClassId || recap.rows.length === 0) {
      toast.error('Belum ada data siswa pada kelas terpilih')
      return
    }
    exportStudentAttendanceRecapExcel({ recap, meta: recapMeta })
    toast.success(`Rekap ${periodRange.label} diunduh (Excel)`)
  }

  const handleDownloadWord = () => {
    if (!activeClassId || recap.rows.length === 0) {
      toast.error('Belum ada data siswa pada kelas terpilih')
      return
    }
    exportStudentAttendanceRecapWord({ recap, meta: recapMeta })
    toast.success(`Rekap ${periodRange.label} diunduh (Word Portrait)`)
  }

  const handleDownloadPdf = () => {
    if (!activeClassId || recap.rows.length === 0) {
      toast.error('Belum ada data siswa pada kelas terpilih')
      return
    }
    exportStudentAttendanceRecapPdf({ recap, meta: recapMeta })
    toast.success(`Rekap ${periodRange.label} diunduh (PDF Portrait)`)
  }

  const togglePreviewFormat = (fmt) => {
    if (!activeClassId || recap.rows.length === 0) {
      toast.error('Belum ada data siswa pada kelas terpilih')
      return
    }
    setPreviewFormat((prev) => (prev === fmt ? null : fmt))
  }

  const previewWordOrPdfHtml = useMemo(() => {
    if (previewFormat !== 'word' && previewFormat !== 'pdf') return ''
    return buildStudentAttendanceRecapWordHtml({ recap, meta: recapMeta })
  }, [previewFormat, recap, recapMeta])

  const previewExcelSheets = useMemo(() => {
    if (previewFormat !== 'excel') return []
    return buildStudentAttendanceRecapExcelSheets({ recap })
  }, [previewFormat, recap])

  const monitoringSummary = useMemo(() => {
    if (!isUnitManager) return { totals: { totalClasses: 0, reportedClasses: 0, unreportedClasses: 0, totalStudents: 0, Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, totalRecorded: 0, unitAttendancePct: 0 }, classSummaries: [] }
    return buildUnitAttendanceMonitoringSummary({
      classes: unitClasses,
      students: unitStudents,
      attendances: scopedAttendances,
      startDate: periodRange.startDate,
      endDate: periodRange.endDate,
      mode: monitorMode,
    })
  }, [isUnitManager, unitClasses, unitStudents, scopedAttendances, periodRange.startDate, periodRange.endDate, monitorMode])

  const filteredMonitorClasses = useMemo(() => {
    const q = monitorQuery.trim().toLowerCase()
    if (!q) return monitoringSummary.classSummaries
    return monitoringSummary.classSummaries.filter((c) => {
      if (
        String(c.className || '').toLowerCase().includes(q) ||
        String(c.homeroomTeacherName || '').toLowerCase().includes(q)
      ) {
        return true
      }
      return c.attentionStudents.some(
        (s) =>
          String(s.fullName || '').toLowerCase().includes(q) ||
          String(s.nis || '').toLowerCase().includes(q),
      )
    })
  }, [monitoringSummary.classSummaries, monitorQuery])

  const handleOpenClassRecapFromMonitor = (classId) => {
    setSelectedHomeroomClassId(classId)
    if (monitorMode === 'subject') {
      const sch = unitSchedules.find((s) => s.classId === classId)
      if (sch) {
        setSelectedScheduleId(sch.id)
        setMode('subject')
      } else {
        setMode('homeroom_daily')
      }
    } else {
      setMode('homeroom_daily')
    }
    setActiveSection('recap')
  }

  const handleConfirmDownload = () => {
    if (previewFormat === 'excel') handleDownloadExcel()
    else if (previewFormat === 'word') handleDownloadWord()
    else if (previewFormat === 'pdf') handleDownloadPdf()
  }

  const roleBadgeText = isPrincipal
    ? 'Monitoring Unit'
    : hasHomeroom && hasSubjectSchedules
      ? 'Wali & Mapel'
      : hasHomeroom
        ? 'Wali Kelas'
        : hasSubjectSchedules
          ? 'Guru Mapel'
          : 'Belum Ada Tugas'

  return (
    <div className="sp-page pb-24">
      {/* Header Mobile Konsisten */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali ke beranda">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[18px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              {isPrincipal ? 'Pantau Presensi Siswa' : 'Kehadiran Siswa'}
            </h1>
            <span className="font-label-sm text-[11.5px] text-muted-foreground truncate">
              {isPrincipal && activeSection === 'monitor'
                ? `Seluruh Kelas • ${unitLabel}`
                : activeClass
                  ? `Kelas ${activeClass.name}`
                  : 'Absensi & Rekap Siswa'}
            </span>
          </div>
          <Badge variant="default" className="shrink-0">
            {roleBadgeText}
          </Badge>
        </div>
      </section>

      <div className="px-4 flex flex-col gap-3.5">
        {!hasHomeroom && !hasSubjectSchedules ? (
          <Card className="p-6 text-center text-xs text-muted-foreground">
            {isPrincipal
              ? 'Belum ada kelas aktif yang terdaftar di unit Anda.'
              : 'Anda belum ditugaskan sebagai Wali Kelas maupun Guru Mapel. Hubungi Admin atau Kepala Sekolah untuk mengatur Kelas & Jadwal Pelajaran.'}
          </Card>
        ) : (
          <>
            {/* Mode Switcher bila merangkap Wali Kelas & Guru Mapel (hanya saat Input / Rekap per kelas) */}
            {activeSection !== 'monitor' && hasHomeroom && hasSubjectSchedules && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-card border border-border">
                <button
                  type="button"
                  onClick={() => setMode('homeroom_daily')}
                  className={`py-2 px-2.5 rounded-xl text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                    mode === 'homeroom_daily'
                      ? 'bg-[var(--sp-min-navy)] text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon name="meeting_room" className="text-[15px]" />
                  <span>{isUnitManager ? 'Harian Kelas' : 'Wali Kelas'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('subject')}
                  className={`py-2 px-2.5 rounded-xl text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                    mode === 'subject'
                      ? 'bg-[var(--sp-min-navy)] text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon name="menu_book" className="text-[15px]" />
                  <span>{isUnitManager ? 'Per Mapel' : 'Guru Mapel'}</span>
                </button>
              </div>
            )}

            {/* Tab Utama: Kepala Sekolah = Pantau Unit & Rekap; Guru/Admin = Input, (opsional Pantau), & Rekap */}
            <TabsList>
              {isPrincipal ? (
                <>
                  <TabsTrigger active={activeSection === 'monitor'} onClick={() => setActiveSection('monitor')}>
                    <Icon name="monitoring" className="text-[15px]" />
                    <span>Pantau Kelas Unit</span>
                  </TabsTrigger>
                  <TabsTrigger active={activeSection === 'recap'} onClick={() => setActiveSection('recap')}>
                    <Icon name="download" className="text-[15px]" />
                    <span>Rekap &amp; Unduh</span>
                  </TabsTrigger>
                </>
              ) : (
                <>
                  <TabsTrigger active={activeSection === 'input'} onClick={() => setActiveSection('input')}>
                    <Icon name="fact_check" className="text-[15px]" />
                    <span>Input Kehadiran</span>
                  </TabsTrigger>
                  {isUnitManager && (
                    <TabsTrigger active={activeSection === 'monitor'} onClick={() => setActiveSection('monitor')}>
                      <Icon name="monitoring" className="text-[15px]" />
                      <span>Pantau Unit</span>
                    </TabsTrigger>
                  )}
                  <TabsTrigger active={activeSection === 'recap'} onClick={() => setActiveSection('recap')}>
                    <Icon name="download" className="text-[15px]" />
                    <span>Rekap &amp; Unduh</span>
                  </TabsTrigger>
                </>
              )}
            </TabsList>

            {/* ===== TAB MONITORING SELURUH KELAS UNIT (KHUSUS KEPALA SEKOLAH / UNIT MANAGER) ===== */}
            {activeSection === 'monitor' && isUnitManager && (
              <div className="space-y-3">
                <Card className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-foreground">Monitoring Kehadiran Siswa Unit</p>
                      <p className="text-[11px] text-muted-foreground">
                        Pantau status absensi harian &amp; mapel seluruh kelas di {unitLabel}
                      </p>
                    </div>
                    <Badge variant="secondary">{monitoringSummary.totals.totalClasses} Kelas</Badge>
                  </div>

                  {/* Pill Periode */}
                  <div className="flex flex-wrap gap-1.5">
                    {ATTENDANCE_RECAP_PERIODS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setPeriodType(p.value)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                          periodType === p.value
                            ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                        {periodType === 'monthly'
                          ? 'Bulan'
                          : periodType === 'semester_ganjil' || periodType === 'semester_genap'
                            ? 'Tahun Ajaran'
                            : periodType === 'weekly'
                              ? 'Acuan Minggu'
                              : 'Tanggal Pantau'}
                      </label>
                      {periodType === 'monthly' ? (
                        <Input
                          type="month"
                          value={recapMonth}
                          onChange={(e) => setRecapMonth(e.target.value)}
                        />
                      ) : periodType === 'semester_ganjil' || periodType === 'semester_genap' ? (
                        <Select
                          value={recapAcademicYear}
                          onChange={(e) => setRecapAcademicYear(e.target.value)}
                        >
                          {academicYearOptions.map((ay) => (
                            <option key={ay} value={ay}>{ay}</option>
                          ))}
                        </Select>
                      ) : (
                        <Input
                          type="date"
                          value={attendanceDate}
                          onChange={(e) => setAttendanceDate(e.target.value)}
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-muted-foreground mb-1">Mode Absensi</label>
                      <Select value={monitorMode} onChange={(e) => setMonitorMode(e.target.value)}>
                        <option value="all">Semua Mode</option>
                        <option value="homeroom_daily">Harian Wali Kelas</option>
                        <option value="subject">Per Mata Pelajaran</option>
                      </Select>
                    </div>
                  </div>

                  <Input
                    type="search"
                    value={monitorQuery}
                    onChange={(e) => setMonitorQuery(e.target.value)}
                    placeholder="Cari nama kelas, wali kelas, atau siswa tidak hadir..."
                  />

                  <div className="rounded-xl bg-muted/50 px-3 py-1.5 flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-semibold text-foreground truncate">{periodRange.label}</span>
                    <span className="font-mono text-muted-foreground shrink-0 tabular-nums">
                      {periodRange.startDate} s.d. {periodRange.endDate}
                    </span>
                  </div>
                </Card>

                {/* KPI Agregat Seluruh Unit */}
                <div className="grid grid-cols-2 gap-2.5">
                  <Card className="p-3.5">
                    <span className="text-[11px] font-medium text-muted-foreground">Kehadiran Rata-rata Unit</span>
                    <p className="text-2xl font-bold text-primary tabular-nums mt-0.5">
                      {monitoringSummary.totals.unitAttendancePct}%
                    </p>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {monitoringSummary.totals.reportedClasses}/{monitoringSummary.totals.totalClasses} kelas sudah input
                    </span>
                  </Card>
                  <Card className="p-3.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Total Siswa ({monitoringSummary.totals.totalStudents} Aktif)
                    </span>
                    <div className="grid grid-cols-4 gap-1 mt-1.5 text-center tabular-nums">
                      <div>
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">H</p>
                        <p className="text-sm font-bold text-foreground">{monitoringSummary.totals.Hadir}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">S</p>
                        <p className="text-sm font-bold text-foreground">{monitoringSummary.totals.Sakit}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold">I</p>
                        <p className="text-sm font-bold text-foreground">{monitoringSummary.totals.Izin}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-rose-700 dark:text-rose-300 font-semibold">A</p>
                        <p className="text-sm font-bold text-foreground">{monitoringSummary.totals.Alpa}</p>
                      </div>
                    </div>
                  </Card>
                </div>

                {/* Daftar Kartu Monitoring Per Kelas */}
                {filteredMonitorClasses.length === 0 ? (
                  <Card className="p-6 text-center text-xs text-muted-foreground">
                    Tidak ada kelas yang cocok dengan filter pencarian.
                  </Card>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {filteredMonitorClasses.map((clsSum) => (
                      <Card key={clsSum.classId} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-xs font-bold text-foreground">{clsSum.className}</h3>
                              <span className="text-[10px] text-muted-foreground font-medium">
                                ({clsSum.studentCount} siswa)
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                              Wali Kelas: {clsSum.homeroomTeacherName}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                clsSum.isReported
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {clsSum.isReported
                                ? `Sudah Input (${clsSum.recordedStudentCount}/${clsSum.studentCount})`
                                : 'Belum Ada Absensi'}
                            </span>
                            {clsSum.totalRecorded > 0 && (
                              <span className="text-[11px] font-bold text-primary tabular-nums">
                                Hadir {clsSum.attendancePct}%
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5 text-center rounded-xl bg-muted/40 p-2 text-[11px] tabular-nums">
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
                        </div>

                        {clsSum.attentionStudents.length > 0 ? (
                          <div className="rounded-xl border border-border/70 bg-background/60 p-2.5 space-y-1.5">
                            <p className="text-[10.5px] font-bold text-muted-foreground">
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
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${STATUS_STYLE[att.status]?.pill || ''}`}>
                                  {att.status}
                                </span>
                              </div>
                            ))}
                            {clsSum.attentionStudents.length > 4 && (
                              <p className="text-[10px] text-primary font-semibold">
                                +{clsSum.attentionStudents.length - 4} catatan lain di Rekap Detail
                              </p>
                            )}
                          </div>
                        ) : clsSum.isReported ? (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                            Semua siswa tercatat hadir pada periode ini.
                          </p>
                        ) : null}

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenClassRecapFromMonitor(clsSum.classId)}
                          className="w-full font-semibold"
                        >
                          <span>Lihat Rekap &amp; Unduh Kelas {clsSum.className}</span>
                          <Icon name="chevron_right" className="text-[16px]" />
                        </Button>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Selector Kelas / Jadwal bersama (Tab Input & Tab Rekap) */}
            {activeSection !== 'monitor' && (
              <Card className="p-3.5 space-y-2.5 text-xs">
                {mode === 'homeroom_daily' ? (
                  <div>
                    <label className="block font-semibold text-foreground mb-1">
                      {isUnitManager ? 'Pilih Kelas Unit' : 'Kelas Binaan (Wali Kelas)'}
                    </label>
                    <Select
                      value={selectedHomeroomClassId}
                      onChange={(e) => setSelectedHomeroomClassId(e.target.value)}
                    >
                      {homeroomClasses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Tingkat {c.gradeLevel})
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-foreground mb-1">
                      {isUnitManager ? 'Pilih Jadwal Pelajaran Unit' : 'Jadwal Mata Pelajaran Diampu'}
                    </label>
                    <Select
                      value={selectedScheduleId}
                      onChange={(e) => setSelectedScheduleId(e.target.value)}
                    >
                      {mySchedules.map((sch) => {
                        const cls = classMap.get(sch.classId)
                        const sub = subjectMap.get(sch.subjectId)
                        return (
                          <option key={sch.id} value={sch.id}>
                            {sch.dayName} ({String(sch.startTime).slice(0, 5)}) • {sub?.name || 'Mapel'} — Kelas {cls?.name || '-'}
                          </option>
                        )
                      })}
                    </Select>
                  </div>
                )}

                {activeSection === 'input' && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-semibold text-foreground">Tanggal Absensi</span>
                    <Input
                      type="date"
                      value={attendanceDate}
                      onChange={(e) => setAttendanceDate(e.target.value)}
                      aria-label="Tanggal absensi siswa"
                      className="w-[152px] shrink-0"
                    />
                  </div>
                )}
              </Card>
            )}

            {/* ===== TAB 1: INPUT KEHADIRAN (MODE TABEL & MODE KARTU) ===== */}
            {activeSection === 'input' && !isPrincipal && (
              <div className="space-y-3">
                {/* Kontrol Layout + Aksi Cepat + Ringkasan Live */}
                <Card className="p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex rounded-xl border border-border bg-muted/50 p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewLayout('table')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer ${
                          viewLayout === 'table'
                            ? 'bg-primary text-primary-foreground shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Icon name="table_rows" className="text-[14px]" />
                        <span>Mode Tabel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewLayout('card')}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer ${
                          viewLayout === 'card'
                            ? 'bg-primary text-primary-foreground shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Icon name="view_agenda" className="text-[14px]" />
                        <span>Mode Kartu</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={markAllPresent}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] cursor-pointer active:scale-[0.98]"
                      >
                        Semua Hadir
                      </button>
                      <button
                        type="button"
                        onClick={uncheckAllStudents}
                        className="px-2.5 py-1.5 rounded-lg bg-muted text-muted-foreground hover:text-foreground font-semibold text-[11px] cursor-pointer active:scale-[0.98]"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap text-[10.5px] font-bold pt-2 border-t border-border/60 tabular-nums">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      H: {counts.Hadir}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                      S: {counts.Sakit}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300">
                      I: {counts.Izin}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300">
                      A: {counts.Alpa}
                    </span>
                    {syncKind === 'fallback' && (
                      <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                        Terisi otomatis dari Jurnal/Presensi hari ini • Dapat diedit
                      </span>
                    )}
                    {counts.Kosong > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-700 dark:text-slate-300">
                        Belum Centang: {counts.Kosong} (→ Alpa)
                      </span>
                    )}
                  </div>
                </Card>

                {classStudents.length === 0 ? (
                  <Card className="p-6 text-center text-xs text-muted-foreground">
                    Belum ada siswa aktif terdaftar di kelas ini.
                  </Card>
                ) : viewLayout === 'table' ? (
                  /* ===== MODE TABEL RAPI (CENTANG OTOMATIS HADIR + MANUAL / UNCHECK) ===== */
                  <Card className="overflow-hidden">
                    <div
                      role="region"
                      aria-label="Tabel kehadiran siswa"
                      tabIndex={0}
                      className="max-h-[62dvh] overflow-auto overscroll-contain"
                    >
                      <table className="w-full border-separate border-spacing-0 text-xs">
                        <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs border-b border-border text-[11px] font-bold text-foreground">
                          <tr>
                            <th scope="col" className="py-2.5 pl-3 pr-2 text-left border-b border-border">
                              Nama Siswa
                            </th>
                            <th scope="col" className="py-2.5 px-1 text-center w-11 border-b border-border text-emerald-700 dark:text-emerald-300" title="Hadir">
                              H
                            </th>
                            <th scope="col" className="py-2.5 px-1 text-center w-11 border-b border-border text-amber-700 dark:text-amber-300" title="Sakit">
                              S
                            </th>
                            <th scope="col" className="py-2.5 px-1 text-center w-11 border-b border-border text-blue-700 dark:text-blue-300" title="Izin">
                              I
                            </th>
                            <th scope="col" className="py-2.5 px-1 pr-2 text-center w-11 border-b border-border text-rose-700 dark:text-rose-300" title="Alpa">
                              A
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {classStudents.map((std, idx) => {
                            const draft = draftMap[std.id] || { status: 'Hadir', notes: '' }
                            const isUnchecked = !draft.status
                            const noteOpen = Boolean(expandedNotes[std.id] || draft.notes)
                            return (
                              <tr
                                key={std.id}
                                className={`transition-colors ${
                                  isUnchecked
                                    ? 'bg-rose-50/55 dark:bg-rose-950/20'
                                    : idx % 2 === 1
                                      ? 'bg-muted/20'
                                      : 'bg-card'
                                }`}
                              >
                                <td className="py-2 pl-3 pr-2 border-b border-border/60 align-top">
                                  <div className="flex items-start justify-between gap-1">
                                    <div className="min-w-0">
                                      <p className="font-semibold text-foreground leading-snug">
                                        {idx + 1}. {std.fullName}
                                      </p>
                                      <p className="text-[10px] text-muted-foreground font-mono tabular-nums">
                                        NIS {std.nis}
                                      </p>
                                      {isUnchecked && (
                                        <p className="text-[10px] font-medium text-rose-600 dark:text-rose-300 mt-0.5">
                                          Tidak hadir (pilih S/I/A atau otomatis Alpa)
                                        </p>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleNoteRow(std.id)}
                                      aria-label={`Catatan untuk ${std.fullName}`}
                                      title="Tambah catatan"
                                      className={`p-1 rounded-md shrink-0 transition-colors cursor-pointer ${
                                        draft.notes
                                          ? 'text-primary bg-primary/10'
                                          : 'text-muted-foreground hover:text-foreground'
                                      }`}
                                    >
                                      <Icon name="edit_note" className="text-[15px]" />
                                    </button>
                                  </div>

                                  {noteOpen && (
                                    <input
                                      type="text"
                                      value={draft.notes || ''}
                                      onChange={(e) => setStudentField(std.id, 'notes', e.target.value)}
                                      placeholder="Catatan (surat sakit / izin)…"
                                      className="mt-1.5 w-full h-7 px-2 rounded-lg border border-input bg-background text-[11px] text-foreground outline-none focus:border-primary"
                                    />
                                  )}
                                </td>

                                {STUDENT_ATTENDANCE_STATUSES.map((st, colIdx) => {
                                  const checked = draft.status === st.value
                                  const sty = STATUS_STYLE[st.value]
                                  return (
                                    <td
                                      key={st.value}
                                      className={`py-1.5 px-0.5 border-b border-border/60 text-center align-middle ${
                                        colIdx === STUDENT_ATTENDANCE_STATUSES.length - 1 ? 'pr-2' : ''
                                      }`}
                                    >
                                      <label
                                        className="inline-flex items-center justify-center w-9 h-9 rounded-xl cursor-pointer select-none active:scale-95 transition-transform"
                                        title={`${std.fullName} — ${st.label}`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => toggleStudentStatus(std.id, st.value)}
                                          aria-label={`${std.fullName} ${st.label}`}
                                          className="sr-only"
                                        />
                                        <span
                                          className={`w-6 h-6 rounded-lg border flex items-center justify-center transition-all ${
                                            checked ? sty.box : sty.idle
                                          }`}
                                        >
                                          {checked && <Icon name="check" className="text-[14px]" strokeWidth={2.5} />}
                                        </span>
                                      </label>
                                    </td>
                                  )
                                })}
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="px-3.5 py-2 bg-muted/40 border-t border-border text-[10.5px] text-muted-foreground">
                      Ketuk kotak tercentang untuk melepas centang siswa yang tidak hadir, atau pilih kolom <strong>S</strong>/<strong>I</strong>/<strong>A</strong>.
                    </div>
                  </Card>
                ) : (
                  /* ===== MODE KARTU ===== */
                  <div className="flex flex-col gap-2.5">
                    {classStudents.map((std, idx) => {
                      const draft = draftMap[std.id] || { status: 'Hadir', notes: '' }
                      return (
                        <Card key={std.id} className="p-3.5 flex flex-col gap-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground truncate">
                                {idx + 1}. {std.fullName}
                              </p>
                              <p className="text-[11px] text-muted-foreground font-mono tabular-nums">NIS {std.nis}</p>
                            </div>
                            {!draft.status && <Badge variant="destructive">Belum dicentang</Badge>}
                          </div>

                          <div className="grid grid-cols-4 gap-1.5">
                            {STUDENT_ATTENDANCE_STATUSES.map((st) => {
                              const active = draft.status === st.value
                              return (
                                <button
                                  key={st.value}
                                  type="button"
                                  onClick={() => toggleStudentStatus(std.id, st.value)}
                                  className={`min-h-[44px] py-2 rounded-xl border text-[11px] font-bold transition-all cursor-pointer active:scale-[0.98] ${
                                    active
                                      ? STATUS_STYLE[st.value].box
                                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                                  }`}
                                >
                                  {st.label}
                                </button>
                              )
                            })}
                          </div>

                          <Input
                            value={draft.notes || ''}
                            onChange={(e) => setStudentField(std.id, 'notes', e.target.value)}
                            placeholder="Catatan opsional (misal: surat sakit, izin orang tua)…"
                          />
                        </Card>
                      )
                    })}
                  </div>
                )}

                {classStudents.length > 0 && (
                  <Button onClick={handleSave} size="lg" className="w-full font-bold shadow-md">
                    <Icon name="save" className="text-[18px]" />
                    <span>Simpan Kehadiran ({classStudents.length} Siswa)</span>
                  </Button>
                )}

                {savedBannerVisible && (
                  <Card className="p-3.5 border-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/30 flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                        Absensi Tersimpan &amp; Siap untuk Jurnal
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        Angka H/S/I/A otomatis ditarik ke Jurnal Mengajar sesi ini.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        const tab = mode === 'homeroom_daily' ? 'homeroom' : 'subject'
                        const qs = new URLSearchParams({
                          date: attendanceDate,
                          tab,
                          classId: activeClassId || '',
                          scheduleId: activeSchedule?.id || '',
                        })
                        navigate(`/mobile/jurnal-mengajar?${qs.toString()}`)
                      }}
                      className="shrink-0"
                    >
                      Lanjut Isi Jurnal →
                    </Button>
                  </Card>
                )}
              </div>
            )}

            {/* ===== TAB 2: REKAP & UNDUH (HARIAN, MINGGUAN, BULANAN, SEMESTER GANJIL/GENAP) ===== */}
            {activeSection === 'recap' && (
              <div className="space-y-3">
                <Card className="p-3.5 space-y-3">
                  <div>
                    <p className="text-xs font-bold text-foreground">Pilih Periode Rekap</p>
                    <p className="text-[11px] text-muted-foreground">
                      Unduh laporan kehadiran siswa per kelas atau mata pelajaran
                    </p>
                  </div>

                  {/* Pill Switcher 5 Periode */}
                  <div className="flex flex-wrap gap-1.5">
                    {ATTENDANCE_RECAP_PERIODS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setPeriodType(p.value)}
                        className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border transition-all cursor-pointer active:scale-[0.98] ${
                          periodType === p.value
                            ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {/* Parameter Kontekstual Periode */}
                  <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
                    {(periodType === 'daily' || periodType === 'weekly') && (
                      <>
                        <span className="text-xs font-semibold text-foreground">
                          {periodType === 'daily' ? 'Tanggal Rekap' : 'Tanggal Acuan Minggu'}
                        </span>
                        <Input
                          type="date"
                          value={attendanceDate}
                          onChange={(e) => setAttendanceDate(e.target.value)}
                          className="w-[152px] shrink-0"
                        />
                      </>
                    )}

                    {periodType === 'monthly' && (
                      <>
                        <span className="text-xs font-semibold text-foreground">Pilih Bulan</span>
                        <Input
                          type="month"
                          value={recapMonth}
                          onChange={(e) => setRecapMonth(e.target.value)}
                          className="w-[158px] shrink-0"
                        />
                      </>
                    )}

                    {(periodType === 'semester_ganjil' || periodType === 'semester_genap') && (
                      <>
                        <span className="text-xs font-semibold text-foreground">Tahun Ajaran</span>
                        <Select
                          value={recapAcademicYear}
                          onChange={(e) => setRecapAcademicYear(e.target.value)}
                          className="w-[140px] shrink-0"
                        >
                          {academicYearOptions.map((ay) => (
                            <option key={ay} value={ay}>
                              {ay}
                            </option>
                          ))}
                        </Select>
                      </>
                    )}
                  </div>

                  <div className="rounded-xl bg-muted/50 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-foreground">{periodRange.label}</span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {periodRange.startDate} s.d. {periodRange.endDate}
                    </span>
                  </div>
                </Card>

                {/* KPI Ringkasan Rekap */}
                <div className="grid grid-cols-2 gap-2.5">
                  <Card className="p-3.5">
                    <span className="text-[11px] font-medium text-muted-foreground">Rata-rata Kehadiran</span>
                    <p className="text-2xl font-bold text-primary tabular-nums mt-0.5">
                      {recap.totals.classAttendancePct}%
                    </p>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {recap.totals.distinctDates} hari/sesi tercatat
                    </span>
                  </Card>
                  <Card className="p-3.5">
                    <span className="text-[11px] font-medium text-muted-foreground">Akumulasi Kelas</span>
                    <div className="grid grid-cols-4 gap-1 mt-1.5 text-center tabular-nums">
                      <div>
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">H</p>
                        <p className="text-sm font-bold text-foreground">{recap.totals.Hadir}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">S</p>
                        <p className="text-sm font-bold text-foreground">{recap.totals.Sakit}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold">I</p>
                        <p className="text-sm font-bold text-foreground">{recap.totals.Izin}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-rose-700 dark:text-rose-300 font-semibold">A</p>
                        <p className="text-sm font-bold text-foreground">{recap.totals.Alpa}</p>
                      </div>
                    </div>
                  </Card>
                </div>

                {/* Tombol Pilih Format Pratinjau: Biru mengikuti tombol yang diklik */}
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant={previewFormat === 'excel' ? 'default' : 'outline'}
                    onClick={() => togglePreviewFormat('excel')}
                    className="w-full font-semibold px-2"
                  >
                    <Icon
                      name="download"
                      className={`text-[15px] ${previewFormat === 'excel' ? 'text-white' : 'text-emerald-700 dark:text-emerald-300'}`}
                    />
                    <span>Excel</span>
                  </Button>
                  <Button
                    variant={previewFormat === 'word' ? 'default' : 'outline'}
                    onClick={() => togglePreviewFormat('word')}
                    className="w-full font-semibold px-2"
                  >
                    <Icon
                      name="description"
                      className={`text-[15px] ${previewFormat === 'word' ? 'text-white' : 'text-primary'}`}
                    />
                    <span>Word</span>
                  </Button>
                  <Button
                    variant={previewFormat === 'pdf' ? 'default' : 'outline'}
                    onClick={() => togglePreviewFormat('pdf')}
                    className="w-full font-semibold px-2"
                  >
                    <Icon
                      name="picture_as_pdf"
                      className={`text-[15px] ${previewFormat === 'pdf' ? 'text-white' : 'text-rose-700 dark:text-rose-300'}`}
                    />
                    <span>PDF</span>
                  </Button>
                </div>

                {previewFormat && (
                  <DocumentPreviewPanel
                    format={previewFormat}
                    orientation="portrait"
                    previewHtml={previewWordOrPdfHtml}
                    excelSheets={previewExcelSheets}
                    fileNameLabel={`Kelas ${activeClass?.name || '-'} • ${periodRange.label}`}
                    onDownload={handleConfirmDownload}
                    onClose={() => setPreviewFormat(null)}
                  />
                )}

                {/* Pratinjau Tabel Rekap Siswa */}
                <Card className="overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">
                      Pratinjau Rekap ({recap.rows.length} Siswa)
                    </span>
                    <Badge variant="secondary">
                      {mode === 'homeroom_daily' ? 'Harian Kelas' : 'Per Mapel'}
                    </Badge>
                  </div>

                  {recap.rows.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                      Belum ada siswa aktif pada kelas terpilih.
                    </div>
                  ) : (
                    <div role="region" aria-label="Tabel pratinjau rekap kehadiran siswa" tabIndex={0} className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/60 text-[11px] font-bold text-muted-foreground border-b border-border">
                          <tr>
                            <th className="py-2 pl-3 pr-2 text-left">Siswa</th>
                            <th className="py-2 px-1.5 text-center text-emerald-700">H</th>
                            <th className="py-2 px-1.5 text-center text-amber-700">S</th>
                            <th className="py-2 px-1.5 text-center text-blue-700">I</th>
                            <th className="py-2 px-1.5 text-center text-rose-700">A</th>
                            <th className="py-2 pl-1.5 pr-3 text-right">%</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {recap.rows.map((r) => (
                            <tr key={r.studentId}>
                              <td className="py-2 pl-3 pr-2">
                                <p className="font-semibold text-foreground truncate max-w-[165px]">
                                  {r.no}. {r.fullName}
                                </p>
                                <p className="text-[10px] text-muted-foreground font-mono tabular-nums">NIS {r.nis}</p>
                              </td>
                              <td className="py-2 px-1.5 text-center font-semibold tabular-nums text-emerald-700">{r.hadir}</td>
                              <td className="py-2 px-1.5 text-center font-semibold tabular-nums text-amber-700">{r.sakit}</td>
                              <td className="py-2 px-1.5 text-center font-semibold tabular-nums text-blue-700">{r.izin}</td>
                              <td className="py-2 px-1.5 text-center font-semibold tabular-nums text-rose-700">{r.alpa}</td>
                              <td className="py-2 pl-1.5 pr-3 text-right font-bold tabular-nums text-foreground">
                                {r.attendancePct}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default MobileKehadiranSiswaPage
