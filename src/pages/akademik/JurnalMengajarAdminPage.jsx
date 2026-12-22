import { todayWibISO } from '../../utils/dateWib.js'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import Icon from '../../components/Icon.jsx'
import DocumentPreviewPanel from '../../components/DocumentPreviewPanel.jsx'
import UnitFilterBar from '../../components/UnitFilterBar.jsx'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input, Select, Textarea } from '@/components/ui/input'
import { DEFAULT_ACADEMIC_YEAR, JOURNAL_EXECUTION_STATUSES, JOURNAL_LEARNING_OUTCOMES } from '../../data/academicStudentSeed.js'
import {
  useSimPres,
  ALL_UNITS,
  ROLE_SUPERADMIN,
  ROLE_KEPALA_SEKOLAH,
  selectCurrentUser,
  selectCurrentUserRole,
  selectActiveUnitId,
  selectActiveUnitLabel,
  selectScopedClasses,
  selectScopedSubjects,
  selectScopedStaff,
  selectScopedSchedules,
  selectScopedTeachingJournals,
  selectScopedHomeroomJournals,
  selectScopedStaffDailyJournals,
  selectUnfilledSchedulesForRange,
  selectPeriodJournalCompliance,
  selectPeriodStaffDailyCompliance,
  selectSelfStaff,
  selectTeacherJournalMode,
  selectStaffJournalKind,
} from '../../store/simPresStore.jsx'
import {
  JOURNAL_PERIOD_OPTIONS,
  resolveJournalPeriodRange,
  enrichJournalWithLiveAttendance,
  exportSchoolJournalExcel,
  exportSchoolCompliancePdf,
  exportSchoolComplianceWord,
  buildSchoolComplianceWordHtml,
  buildSchoolJournalExcelSheets,
} from '../../services/journalService.js'

function JurnalMengajarAdminPage({ compactMobile = false }) {
  const navigate = useNavigate()
  const { state, dispatch } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const activeUnitId = selectActiveUnitId(state)
  const unitLabel = selectActiveUnitLabel(state)
  const selfStaff = selectSelfStaff(state)
  const selfMode = selectTeacherJournalMode(state)
  const selfJournalKind = selectStaffJournalKind(state)

  // Kepala Sekolah & Superadmin dapat menambahkan catatan pembinaan (individual maupun massal).
  const canWriteNote = currentRole === ROLE_SUPERADMIN || currentRole === ROLE_KEPALA_SEKOLAH

  const classes = selectScopedClasses(state)
  const subjects = selectScopedSubjects(state)
  const scopedStaff = selectScopedStaff(state).filter((s) => s.status === 'Aktif')
  const scopedSchedules = selectScopedSchedules(state)
  const teachingJournals = selectScopedTeachingJournals(state)
  const homeroomJournals = selectScopedHomeroomJournals(state)
  const staffDailyJournals = selectScopedStaffDailyJournals(state)

  const today = useMemo(() => todayWibISO(), [])
  const currentMonth = useMemo(() => today.slice(0, 7), [today])

  const [activeView, setActiveView] = useState('journals') // 'journals' | 'unfilled' | 'compliance'
  const [detailMode, setDetailMode] = useState('detailed') // 'detailed' | 'compact'

  // Periode terpadu: Harian, Mingguan, Bulanan, Sem. Ganjil, Sem. Genap, Kustom
  const [periodType, setPeriodType] = useState('monthly')
  const [refDate, setRefDate] = useState(today)
  const [refMonth, setRefMonth] = useState(currentMonth)
  const [academicYear, setAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  // Filters
  const [showFilters, setShowFilters] = useState(!compactMobile)
  const [filterKind, setFilterKind] = useState('all') // 'all' | 'teaching' | 'homeroom' | 'substitute'
  const [filterTeacherId, setFilterTeacherId] = useState('all')
  const [filterClassId, setFilterClassId] = useState('all')
  const [filterSubjectId, setFilterSubjectId] = useState('all')
  const [filterOutcome, setFilterOutcome] = useState('all')
  const [filterExecStatus, setFilterExecStatus] = useState('all')
  const [filterSupervision, setFilterSupervision] = useState('all') // 'all' | 'supervised' | 'unsupervised'
  const [searchQuery, setSearchQuery] = useState('')

  // Bulk Supervision selection
  const [selectedKeys, setSelectedKeys] = useState(() => new Set())
  const [bulkModalOpen, setBulkModalOpen] = useState(false)
  const [bulkNoteText, setBulkNoteText] = useState('')

  // Detail modal
  const [detailItem, setDetailItem] = useState(null)
  const [modalNote, setModalNote] = useState('')
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'excel' | 'word' | 'pdf'

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])
  const staffMap = useMemo(() => new Map((state.staff || []).map((s) => [s.id, s])), [state.staff])
  const studentMap = useMemo(() => new Map((state.students || []).map((s) => [s.id, s])), [state.students])
  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])

  const academicYearOptions = useMemo(() => {
    const set = new Set([DEFAULT_ACADEMIC_YEAR, '2025/2026', '2026/2027', '2027/2028'])
    ;(classes || []).forEach((c) => {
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

  const selectedTeacher = useMemo(
    () => (filterTeacherId !== 'all' ? scopedStaff.find((s) => String(s.id) === String(filterTeacherId)) || null : null),
    [filterTeacherId, scopedStaff],
  )

  const allUnitJournalsForCounter = useMemo(
    () => [
      ...(state.teachingJournals || []),
      ...(state.homeroomJournals || []),
      ...(state.staffDailyJournals || []),
    ],
    [state.teachingJournals, state.homeroomJournals, state.staffDailyJournals],
  )

  const inPeriod = (dateStr) => {
    const d = String(dateStr || '').slice(0, 10)
    if (periodRange.startDate && d < periodRange.startDate) return false
    if (periodRange.endDate && d > periodRange.endDate) return false
    return true
  }

  const unfilledInPeriod = useMemo(
    () =>
      selectUnfilledSchedulesForRange(state, {
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
        teacherId: filterTeacherId,
        classId: filterClassId,
        subjectId: filterSubjectId,
        maxDate: today,
      }),
    [state, periodRange.startDate, periodRange.endDate, filterTeacherId, filterClassId, filterSubjectId, today],
  )

  const complianceRows = useMemo(
    () =>
      selectPeriodJournalCompliance(state, {
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
        teacherId: filterTeacherId,
        maxDate: today,
      }),
    [state, periodRange.startDate, periodRange.endDate, filterTeacherId, today],
  )

  const staffComplianceRows = useMemo(
    () =>
      selectPeriodStaffDailyCompliance(state, {
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
        staffId: filterTeacherId,
        maxDate: today,
      }),
    [state, periodRange.startDate, periodRange.endDate, filterTeacherId, today],
  )

  const kpi = useMemo(() => {
    const totalExpected = complianceRows.reduce((s, c) => s + (c.expectedTeachingSessions || 0), 0)
    const totalMissing = complianceRows.reduce((s, c) => s + (c.missingTeachingSessions || 0), 0)
    const totalMatched = Math.max(0, totalExpected - totalMissing)
    const periodT = teachingJournals.filter((j) => inPeriod(j.journalDate) && (filterTeacherId === 'all' || String(j.teacherId) === String(filterTeacherId)))
    const periodH = homeroomJournals.filter((h) => inPeriod(h.journalDate) && (filterTeacherId === 'all' || String(h.homeroomTeacherId) === String(filterTeacherId)))
    const periodS = staffDailyJournals.filter((s) => inPeriod(s.journalDate) && (filterTeacherId === 'all' || String(s.staffId) === String(filterTeacherId)))
    const supervisedCount = [...periodT, ...periodH, ...periodS].filter((x) => String(x.supervisionNote || '').trim().length > 0).length
    const compliancePct =
      totalExpected > 0
        ? Math.min(100, Math.round((totalMatched / totalExpected) * 100))
        : periodT.length + periodH.length + periodS.length > 0
          ? 100
          : 0
    return {
      compliancePct,
      totalExpected,
      totalMatched,
      periodReports: periodT.length + periodH.length + periodS.length,
      teachingCount: periodT.length,
      homeroomCount: periodH.length,
      staffDailyCount: periodS.length,
      unfilledCount: unfilledInPeriod.length,
      supervisedCount,
    }
  }, [complianceRows, teachingJournals, homeroomJournals, staffDailyJournals, unfilledInPeriod.length, periodRange, filterTeacherId])

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (filterKind !== 'all') count++
    if (filterTeacherId !== 'all') count++
    if (filterClassId !== 'all') count++
    if (filterSubjectId !== 'all') count++
    if (filterOutcome !== 'all') count++
    if (filterExecStatus !== 'all') count++
    if (filterSupervision !== 'all') count++
    return count
  }, [filterKind, filterTeacherId, filterClassId, filterSubjectId, filterOutcome, filterExecStatus, filterSupervision])

  const resetFilters = () => {
    setFilterKind('all')
    setFilterTeacherId('all')
    setFilterClassId('all')
    setFilterSubjectId('all')
    setFilterOutcome('all')
    setFilterExecStatus('all')
    setFilterSupervision('all')
    setSearchQuery('')
    setSelectedKeys(new Set())
  }

  const filteredJournals = useMemo(() => {
    const merged = []
    if (filterKind === 'all' || filterKind === 'teaching' || filterKind === 'substitute') {
      teachingJournals.forEach((j) => {
        if (filterKind === 'substitute' && !j.isSubstitute) return
        const live = enrichJournalWithLiveAttendance(j, {
          kind: 'teaching',
          studentAttendances: state.studentAttendances || [],
          studentMap,
        })
        merged.push({
          ...j,
          attendanceSummary: live.summary,
          _absentStudents: live.absentStudents,
          _kind: 'teaching',
          _teacherId: j.teacherId,
          _teacherName: j.teacherName,
          _summaryText: j.topic,
        })
      })
    }
    if (filterKind === 'all' || filterKind === 'homeroom') {
      homeroomJournals.forEach((h) => {
        const live = enrichJournalWithLiveAttendance(h, {
          kind: 'homeroom',
          studentAttendances: state.studentAttendances || [],
          studentMap,
        })
        merged.push({
          ...h,
          attendanceSummary: live.summary,
          _absentStudents: live.absentStudents,
          _kind: 'homeroom',
          _teacherId: h.homeroomTeacherId,
          _teacherName: h.homeroomTeacherName,
          _summaryText: h.classCondition,
        })
      })
    }
    if (filterKind === 'all' || filterKind === 'staff_daily') {
      staffDailyJournals.forEach((s) => {
        merged.push({
          ...s,
          timeSlot: `${s.startTime || '07:10'} - ${s.endTime || '16:00'}`,
          _kind: 'staff_daily',
          _teacherId: s.staffId,
          _teacherName: s.staffName,
          _summaryText: s.activityTitle,
        })
      })
    }
    const q = searchQuery.trim().toLowerCase()
    return merged
      .filter((row) => {
        if (!inPeriod(row.journalDate)) return false
        if (filterTeacherId !== 'all' && String(row._teacherId) !== String(filterTeacherId)) return false
        if (filterClassId !== 'all' && (row._kind === 'staff_daily' || row.classId !== filterClassId)) return false
        if (filterSubjectId !== 'all') {
          if (row._kind !== 'teaching' || row.subjectId !== filterSubjectId) return false
        }
        if (filterOutcome !== 'all') {
          if (row._kind !== 'teaching' || row.learningOutcome !== filterOutcome) return false
        }
        if (filterExecStatus !== 'all') {
          if (row._kind !== 'teaching' || row.executionStatus !== filterExecStatus) return false
        }
        if (filterSupervision === 'supervised' && !String(row.supervisionNote || '').trim()) return false
        if (filterSupervision === 'unsupervised' && String(row.supervisionNote || '').trim()) return false
        if (q) {
          const hay = [
            row._teacherName,
            row.teacherNiy,
            row.homeroomTeacherNiy,
            row.staffNiy,
            row.staffPosition,
            row.workCategory,
            row.activityTitle,
            row.activityDetails,
            row.outputResult,
            classMap.get(row.classId)?.name,
            subjectMap.get(row.subjectId)?.name,
            row._summaryText,
            row.activitiesMethods,
            row.notesObstacles,
            row.supervisionNote,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => String(b.journalDate).localeCompare(String(a.journalDate)))
  }, [
    teachingJournals,
    homeroomJournals,
    staffDailyJournals,
    state.studentAttendances,
    studentMap,
    filterKind,
    filterTeacherId,
    filterClassId,
    filterSubjectId,
    filterOutcome,
    filterExecStatus,
    filterSupervision,
    periodRange,
    searchQuery,
    classMap,
    subjectMap,
  ])

  const rowKey = (item) => `${item._kind}:${item.id}`

  const toggleSelectRow = (item) => {
    const k = rowKey(item)
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }

  const allFilteredSelected =
    filteredJournals.length > 0 && filteredJournals.every((item) => selectedKeys.has(rowKey(item)))

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedKeys(new Set())
    } else {
      setSelectedKeys(new Set(filteredJournals.map(rowKey)))
    }
  }

  const handleConfirmBulkSupervision = () => {
    if (!canWriteNote || selectedKeys.size === 0) return
    if (!bulkNoteText.trim()) {
      toast.error('Isi catatan pembinaan terlebih dahulu.')
      return
    }
    const teachingIds = []
    const homeroomIds = []
    const staffDailyIds = []
    selectedKeys.forEach((k) => {
      const [kind, id] = k.split(':')
      if (kind === 'teaching') teachingIds.push(id)
      else if (kind === 'homeroom') homeroomIds.push(id)
      else if (kind === 'staff_daily') staffDailyIds.push(id)
    })
    const actorName = currentUser?.name || selfStaff?.name || currentRole
    dispatch({
      type: 'BULK_SAVE_JOURNAL_SUPERVISION_NOTE',
      payload: {
        teachingIds,
        homeroomIds,
        staffDailyIds,
        supervisionNote: bulkNoteText.trim(),
        actorName,
      },
    })
    toast.success(`Catatan pembinaan diterapkan ke ${selectedKeys.size} jurnal sekaligus`)
    setBulkModalOpen(false)
    setBulkNoteText('')
    setSelectedKeys(new Set())
  }

  const openDetailModal = (item) => {
    setDetailItem(item)
    setModalNote(item.supervisionNote || '')
  }

  const handleSaveSupervisionNote = () => {
    if (!detailItem || !canWriteNote) return
    const actorName = currentUser?.name || selfStaff?.name || currentRole
    dispatch({
      type: 'SAVE_JOURNAL_SUPERVISION_NOTE',
      payload: {
        journalType: detailItem._kind,
        id: detailItem.id,
        supervisionNote: modalNote,
        actorName,
      },
    })
    setDetailItem((prev) => (prev ? { ...prev, supervisionNote: modalNote, noteAuthor: actorName } : null))
    toast.success('Catatan pembinaan berhasil disimpan')
  }

  const buildSchoolExportPayload = () => {
    const tList = filteredJournals.filter((r) => r._kind === 'teaching')
    const hList = filteredJournals.filter((r) => r._kind === 'homeroom')
    const sList = filteredJournals.filter((r) => r._kind === 'staff_daily')
    const resolvedUnitId = activeUnitId !== ALL_UNITS ? activeUnitId : (selfStaff?.unitId || 'all')
    const activeUnitObj = resolvedUnitId !== 'all' ? unitMap.get(resolvedUnitId) : null
    return {
      unitLabel,
      unitId: resolvedUnitId,
      unitObj: activeUnitObj,
      settings: state.settings,
      yearMonth: refMonth || currentMonth,
      periodLabel: periodRange.label,
      selectedTeacher,
      selectedTeacherName: selectedTeacher?.name || '',
      detailMode,
      complianceRows,
      staffComplianceRows,
      unfilledSchedules: unfilledInPeriod,
      teachingJournals: tList,
      homeroomJournals: hList,
      staffDailyJournals: sList,
      classMap,
      subjectMap,
      unitMap,
      studentAttendances: state.studentAttendances || [],
      studentMap,
      principalName: activeUnitObj?.kepalaSekolah || '',
    }
  }

  const hasExportableData = (payload) =>
    payload.complianceRows.length > 0 ||
    payload.staffComplianceRows.length > 0 ||
    payload.teachingJournals.length > 0 ||
    payload.homeroomJournals.length > 0 ||
    payload.staffDailyJournals.length > 0

  const handleExportExcel = () => {
    const payload = buildSchoolExportPayload()
    if (!hasExportableData(payload)) {
      toast.error('Tidak ada data jurnal pada filter & periode terpilih')
      return
    }
    exportSchoolJournalExcel(payload)
    toast.success(`Rekap Excel (${periodRange.label}) diunduh`)
  }

  const handleExportPdf = () => {
    const payload = buildSchoolExportPayload()
    if (!hasExportableData(payload)) {
      toast.error('Tidak ada data jurnal pada filter & periode terpilih untuk dicetak')
      return
    }
    exportSchoolCompliancePdf(payload)
    toast.success(`Rekap PDF (${periodRange.label}) diunduh (Landscape)`)
  }

  const handleExportWord = () => {
    const payload = buildSchoolExportPayload()
    if (!hasExportableData(payload)) {
      toast.error('Tidak ada data jurnal pada filter & periode terpilih untuk diunduh')
      return
    }
    exportSchoolComplianceWord(payload)
    toast.success(`Rekap Word (${periodRange.label}) diunduh (Landscape)`)
  }

  const toggleSchoolPreview = (fmt) => {
    const payload = buildSchoolExportPayload()
    if (!hasExportableData(payload)) {
      toast.error('Tidak ada data jurnal pada filter & periode terpilih untuk dipratinjau')
      return
    }
    setPreviewFormat((prev) => (prev === fmt ? null : fmt))
  }

  const schoolPreviewHtml = useMemo(() => {
    if (previewFormat !== 'word' && previewFormat !== 'pdf') return ''
    return buildSchoolComplianceWordHtml(buildSchoolExportPayload())
  }, [
    previewFormat, periodRange.label, complianceRows, staffComplianceRows, filteredJournals, selectedTeacher, detailMode,
    unitLabel, activeUnitId, selfStaff?.unitId, state.settings, state.studentAttendances, classMap, subjectMap, studentMap,
  ])

  const schoolPreviewExcelSheets = useMemo(() => {
    if (previewFormat !== 'excel') return []
    return buildSchoolJournalExcelSheets(buildSchoolExportPayload())
  }, [
    previewFormat, complianceRows, staffComplianceRows, filteredJournals, unfilledInPeriod, detailMode,
    state.studentAttendances, classMap, subjectMap, unitMap, studentMap,
  ])

  const handleConfirmSchoolDownload = () => {
    if (previewFormat === 'excel') handleExportExcel()
    else if (previewFormat === 'word') handleExportWord()
    else if (previewFormat === 'pdf') handleExportPdf()
  }

  const inspectTeacherInJournal = (teacherId) => {
    setFilterTeacherId(String(teacherId))
    setActiveView('journals')
    setDetailMode('detailed')
  }

  return (
    <div
      className={
        compactMobile
          ? 'sp-page pb-24'
          : 'px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-5 w-full min-w-0 max-w-[1600px] mx-auto'
      }
    >
      {/* ===== HEADER ===== */}
      {compactMobile ? (
        <section className="sp-hero sp-page-container pt-3 pb-3 space-y-3">
          <div className="flex items-center gap-3">
            <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
              <Icon name="arrow_back" className="text-[18px]" />
            </Link>
            <div className="flex flex-col min-w-0 flex-1">
              <h1 className="font-headline-md text-[18px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
                Supervisi &amp; Rekap Jurnal
              </h1>
              <span className="font-label-sm text-[11.5px] text-muted-foreground truncate">
                {unitLabel} • {periodRange.label}
              </span>
            </div>
            {currentRole === ROLE_KEPALA_SEKOLAH && selfMode.mode !== 'none' && (
              <Button size="sm" onClick={() => navigate('/mobile/jurnal-mengajar')} className="shrink-0">
                <Icon name="edit_note" className="text-[15px]" />
                Isi Jurnal
              </Button>
            )}
            {selfJournalKind === 'staff_daily' && (
              <Button size="sm" onClick={() => navigate('/mobile/jurnal-harian')} className="shrink-0">
                <Icon name="assignment" className="text-[15px]" />
                Isi Jurnal
              </Button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Button
              variant={previewFormat === 'excel' ? 'default' : 'outline'}
              onClick={() => toggleSchoolPreview('excel')}
              className="w-full font-semibold px-2"
            >
              <Icon
                name="download"
                className={`text-[15px] ${previewFormat === 'excel' ? 'text-white' : 'text-emerald-700 dark:text-emerald-300'}`}
              />
              Excel
            </Button>
            <Button
              variant={previewFormat === 'word' ? 'default' : 'outline'}
              onClick={() => toggleSchoolPreview('word')}
              className="w-full font-semibold px-2"
            >
              <Icon
                name="description"
                className={`text-[15px] ${previewFormat === 'word' ? 'text-white' : 'text-[#323d8f] dark:text-blue-300'}`}
              />
              Word
            </Button>
            <Button
              variant={previewFormat === 'pdf' ? 'default' : 'outline'}
              onClick={() => toggleSchoolPreview('pdf')}
              className="w-full font-semibold px-2"
            >
              <Icon
                name="picture_as_pdf"
                className={`text-[15px] ${previewFormat === 'pdf' ? 'text-white' : 'text-rose-700 dark:text-rose-300'}`}
              />
              PDF
            </Button>
          </div>
        </section>
      ) : (
        <div className="rounded-2xl bg-[#323d8f] text-white p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-white/80 font-medium flex-wrap">
              <span>Akademik</span>
              <span>/</span>
              <span>Jurnal Mengajar &amp; Supervisi</span>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-white font-semibold">{unitLabel}</span>
            </div>
            <h1 className="text-xl font-bold mt-1 tracking-tight">Monitoring &amp; Supervisi Jurnal Guru &amp; Pegawai</h1>
            <p className="text-xs text-white/85 mt-1 max-w-2xl">
              Filter laporan Jurnal Mengajar guru maupun Jurnal Harian pegawai non-guru (TU, Operator, Staf) pada periode Harian hingga Semester.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(currentRole === ROLE_KEPALA_SEKOLAH && selfMode.mode !== 'none') && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/mobile/jurnal-mengajar')}
                className="bg-white/15 text-white hover:bg-white/25 border-0"
              >
                Isi Jurnal Saya
              </Button>
            )}
            {selfJournalKind === 'staff_daily' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/mobile/jurnal-harian')}
                className="bg-white/15 text-white hover:bg-white/25 border-0"
              >
                Isi Jurnal Harian
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => toggleSchoolPreview('excel')}
              className={previewFormat === 'excel' ? 'bg-white text-[#323d8f] font-bold ring-2 ring-white' : 'bg-white/15 text-white hover:bg-white/25 border border-white/30 font-semibold'}
            >
              Ekspor Excel
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => toggleSchoolPreview('word')}
              className={previewFormat === 'word' ? 'bg-white text-[#323d8f] font-bold ring-2 ring-white' : 'bg-white/15 text-white hover:bg-white/25 border border-white/30 font-semibold'}
            >
              Unduh Word
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => toggleSchoolPreview('pdf')}
              className={previewFormat === 'pdf' ? 'bg-white text-[#323d8f] font-bold ring-2 ring-white' : 'bg-white/15 text-white hover:bg-white/25 border border-white/30 font-semibold'}
            >
              Cetak PDF
            </Button>
          </div>
        </div>
      )}

      <div className={compactMobile ? 'px-4 space-y-4' : 'space-y-4'}>
        {/* Bar Filter Unit (Superadmin interaktif / Unit Terkunci) */}
        <UnitFilterBar
          items={allUnitJournalsForCounter}
          countLabel="jurnal"
          compact={compactMobile}
          onUnitChange={() => {
            setFilterTeacherId('all')
            setFilterClassId('all')
            setFilterSubjectId('all')
            setSelectedKeys(new Set())
          }}
        />

        {previewFormat && (
          <DocumentPreviewPanel
            format={previewFormat}
            orientation="landscape"
            previewHtml={schoolPreviewHtml}
            excelSheets={schoolPreviewExcelSheets}
            fileNameLabel={`${unitLabel} • ${selectedTeacher ? selectedTeacher.name : 'Massal'} • ${periodRange.label}`}
            onDownload={handleConfirmSchoolDownload}
            onClose={() => setPreviewFormat(null)}
          />
        )}

        {/* ===== PANEL PERIODE TERPADU & MODE CAKUPAN ===== */}
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <p className="text-xs font-bold text-foreground">
                Periode Pemantauan &amp; Rekap: <span className="text-[#323d8f] dark:text-primary">{periodRange.label}</span>
              </p>
              <p className="text-[11px] text-muted-foreground">
                Berlaku serentak untuk daftar jurnal mendetail, jadwal belum diisi, kepatuhan, dan ekspor dokumen
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-border bg-muted/50 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setDetailMode('detailed')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                  detailMode === 'detailed' ? 'bg-[#323d8f] text-white shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Mendetail
              </button>
              <button
                type="button"
                onClick={() => setDetailMode('compact')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                  detailMode === 'compact' ? 'bg-[#323d8f] text-white shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Ringkas
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Pill Switcher 6 Periode */}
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

            {/* Kontrol Kontekstual Periode */}
            <div className="flex flex-wrap items-center gap-2">
              {(periodType === 'daily' || periodType === 'weekly') && (
                <Input
                  type="date"
                  value={refDate}
                  onChange={(e) => setRefDate(e.target.value)}
                  aria-label={periodType === 'daily' ? 'Tanggal pemantauan' : 'Tanggal acuan minggu'}
                  className="w-[155px]"
                />
              )}
              {periodType === 'monthly' && (
                <Input
                  type="month"
                  value={refMonth}
                  onChange={(e) => setRefMonth(e.target.value)}
                  aria-label="Bulan pemantauan"
                  className="w-[155px]"
                />
              )}
              {(periodType === 'semester_ganjil' || periodType === 'semester_genap') && (
                <Select
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  aria-label="Tahun Ajaran"
                  className="w-[140px]"
                >
                  {academicYearOptions.map((y) => (
                    <option key={y} value={y}>TA {y}</option>
                  ))}
                </Select>
              )}
              {periodType === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} title="Dari tanggal" className="w-[140px]" />
                  <span className="text-xs text-muted-foreground">s/d</span>
                  <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} title="Sampai tanggal" className="w-[140px]" />
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* ===== KARTU RINGKASAN FOKUS GURU (SAAT FILTER PER GURU AKTIF) ===== */}
        {selectedTeacher && (
          <Card className="p-4 border-[#323d8f]/30 bg-[#323d8f]/[0.04] dark:bg-primary/5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="default">Mode Fokus Per Guru</Badge>
                <span className="text-xs text-muted-foreground font-mono">NIY {selectedTeacher.niy}</span>
                <span className="text-xs text-muted-foreground">• {selectedTeacher.role}</span>
              </div>
              <h2 className="text-base font-bold text-foreground truncate">{selectedTeacher.name}</h2>
              <p className="text-xs text-muted-foreground">
                Menampilkan seluruh jurnal &amp; kepatuhan individual pada periode <strong>{periodRange.label}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={() => setFilterTeacherId('all')}>
                Kembali ke Mode Massal
              </Button>
              <Button size="sm" onClick={() => toggleSchoolPreview('pdf')}>
                Cetak Laporan Guru Ini
              </Button>
            </div>
          </Card>
        )}

        {/* ===== KPI GRID ===== */}
        <div className={compactMobile ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-2 lg:grid-cols-4 gap-3'}>
          <Card className="p-3.5 flex flex-col justify-between gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">Kepatuhan Periode</span>
            <span className="text-2xl font-bold text-[#323d8f] dark:text-blue-300 tabular-nums leading-tight">
              {kpi.compliancePct}%
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {kpi.totalMatched} dari {kpi.totalExpected} sesi efektif
            </span>
          </Card>

          <Card className="p-3.5 flex flex-col justify-between gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">Jurnal Masuk (Periode)</span>
            <span className="text-2xl font-bold text-foreground tabular-nums leading-tight">
              {kpi.periodReports}
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {kpi.teachingCount} Mapel • {kpi.homeroomCount} Wali • {kpi.staffDailyCount} Pegawai
            </span>
          </Card>

          <Card className="p-3.5 flex flex-col justify-between gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">Sudah Dibina Kepsek</span>
            <span className="text-2xl font-bold text-emerald-600 tabular-nums leading-tight">
              {kpi.supervisedCount}
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              Dari {kpi.periodReports} jurnal periode ini
            </span>
          </Card>

          <Card
            role="button"
            tabIndex={0}
            onClick={() => setActiveView('unfilled')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setActiveView('unfilled')
            }}
            className="p-3.5 flex flex-col justify-between gap-1 cursor-pointer hover:border-primary/40 active:scale-[0.98] transition-all"
          >
            <span className="text-[11px] font-medium text-muted-foreground">Belum Diisi</span>
            <span className={`text-2xl font-bold tabular-nums leading-tight ${kpi.unfilledCount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
              {kpi.unfilledCount}
            </span>
            <span className="text-[11px] text-primary font-medium">Sesi jadwal terlewat →</span>
          </Card>
        </div>

        {/* Tab Switcher */}
        <TabsList>
          <TabsTrigger active={activeView === 'journals'} onClick={() => setActiveView('journals')}>
            <span>Jurnal</span>
            <span className="opacity-80 tabular-nums">({filteredJournals.length})</span>
          </TabsTrigger>
          <TabsTrigger active={activeView === 'unfilled'} onClick={() => setActiveView('unfilled')}>
            <span>Belum Isi</span>
            <span className="opacity-80 tabular-nums">({unfilledInPeriod.length})</span>
          </TabsTrigger>
          <TabsTrigger active={activeView === 'compliance'} onClick={() => setActiveView('compliance')}>
            <span>Kepatuhan</span>
            <span className="opacity-80 tabular-nums">({complianceRows.length})</span>
          </TabsTrigger>
        </TabsList>

        {/* ===== VIEW 1: DAFTAR JURNAL (PER GURU & MASSAL MENDETAIL) ===== */}
        {activeView === 'journals' && (
          <div className="space-y-3">
            {/* Search & Toggle Filter */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[200px]">
                <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[16px]" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari guru, NIY, materi, kegiatan, kendala, kelas…"
                  className="pl-10 rounded-full"
                />
              </div>
              <Button
                variant={showFilters || activeFilterCount > 0 ? 'default' : 'outline'}
                size="sm"
                onClick={() => setShowFilters((v) => !v)}
                className="h-10 sm:h-9 rounded-full shrink-0 px-3.5"
              >
                <span>Filter Mendetail{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                <Icon name={showFilters ? 'expand_less' : 'expand_more'} className="text-[16px]" />
              </Button>
            </div>

            {showFilters && (
              <Card className="p-4 space-y-2.5">
                <div className={compactMobile ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5'}>
                  <Select value={filterTeacherId} onChange={(e) => setFilterTeacherId(e.target.value)} aria-label="Filter Guru">
                    <option value="all">Semua Guru/Pegawai (Massal)</option>
                    {scopedStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.niy})
                      </option>
                    ))}
                  </Select>
                  <Select value={filterKind} onChange={(e) => setFilterKind(e.target.value)} aria-label="Jenis Jurnal">
                    <option value="all">Semua Jenis Jurnal</option>
                    <option value="teaching">Jurnal Mapel</option>
                    <option value="homeroom">Jurnal Wali Kelas</option>
                    <option value="substitute">Hanya Guru Pengganti (Inval)</option>
                    <option value="staff_daily">Jurnal Harian Pegawai (Non-Guru)</option>
                  </Select>
                  <Select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)} aria-label="Filter Kelas">
                    <option value="all">Semua Kelas</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name}
                      </option>
                    ))}
                  </Select>
                  <Select value={filterSubjectId} onChange={(e) => setFilterSubjectId(e.target.value)} aria-label="Filter Mapel">
                    <option value="all">Semua Mata Pelajaran</option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </Select>
                  <Select value={filterExecStatus} onChange={(e) => setFilterExecStatus(e.target.value)} aria-label="Status Pelaksanaan">
                    <option value="all">Semua Status Pelaksanaan</option>
                    {JOURNAL_EXECUTION_STATUSES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </Select>
                  <Select value={filterOutcome} onChange={(e) => setFilterOutcome(e.target.value)} aria-label="Capaian Tujuan">
                    <option value="all">Semua Capaian Tujuan</option>
                    {JOURNAL_LEARNING_OUTCOMES.map((lo) => (
                      <option key={lo} value={lo}>{lo}</option>
                    ))}
                  </Select>
                  <Select value={filterSupervision} onChange={(e) => setFilterSupervision(e.target.value)} aria-label="Status Pembinaan">
                    <option value="all">Semua Status Pembinaan</option>
                    <option value="supervised">Sudah Ada Catatan Pembinaan</option>
                    <option value="unsupervised">Belum Ada Catatan Pembinaan</option>
                  </Select>
                  {activeFilterCount > 0 && (
                    <div className="flex items-center justify-end">
                      <Button variant="ghost" size="sm" onClick={resetFilters}>
                        Reset Semua Filter
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            )}

            {/* Bar Aksi Supervisi Massal (Khusus Kepala Sekolah & Superadmin) */}
            {canWriteNote && filteredJournals.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs">
                <label className="inline-flex items-center gap-2 font-semibold text-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    className="rounded border-input text-[#323d8f] focus:ring-[#323d8f]"
                  />
                  <span>Pilih Semua Hasil Filter ({filteredJournals.length})</span>
                </label>

                <div className="flex items-center gap-2">
                  {selectedKeys.size > 0 && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => setSelectedKeys(new Set())}>
                        Batal Pilih ({selectedKeys.size})
                      </Button>
                      <Button size="sm" onClick={() => setBulkModalOpen(true)}>
                        <Icon name="rate_review" className="text-[15px]" />
                        <span>Beri Pembinaan Massal ({selectedKeys.size})</span>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Mobile vs Desktop */}
            {compactMobile ? (
              filteredJournals.length === 0 ? (
                <Card className="p-6 text-center text-xs text-muted-foreground">
                  Tidak ada data jurnal pada periode {periodRange.label} sesuai filter yang dipilih.
                </Card>
              ) : (
                <div className="space-y-2.5">
                  {filteredJournals.map((item) => {
                    const key = rowKey(item)
                    const cls = classMap.get(item.classId)?.name || '-'
                    const sub = item._kind === 'teaching' ? (subjectMap.get(item.subjectId)?.name || '-') : 'Wali Kelas'
                    const att = item.attendanceSummary || { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
                    const isChecked = selectedKeys.has(key)

                    return (
                      <Card key={key} className={`p-3.5 space-y-2.5 ${isChecked ? 'ring-2 ring-[#323d8f]/50' : ''}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            {canWriteNote && (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectRow(item)}
                                aria-label={`Pilih jurnal ${item._teacherName}`}
                                className="mt-1 rounded border-input text-[#323d8f]"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-semibold text-primary tabular-nums">
                                  {item.journalDate}
                                </span>
                                {item.timeSlot && (
                                  <span className="text-[11px] text-muted-foreground tabular-nums">• {item.timeSlot}</span>
                                )}
                              </div>
                              <h3 className="text-[13px] font-bold text-foreground truncate">{item._teacherName}</h3>
                              <p className="text-xs text-muted-foreground">
                                {item._kind === 'staff_daily'
                                  ? `${item.staffPosition || 'Pegawai'} • ${item.workCategory || 'Lainnya'}`
                                  : `Kelas ${cls} • ${sub}`}
                              </p>
                            </div>
                          </div>

                          <Badge
                            variant={
                              item._kind === 'staff_daily'
                                ? item.workStatus === 'Selesai'
                                  ? 'success'
                                  : item.workStatus === 'Tertunda'
                                    ? 'destructive'
                                    : 'warning'
                                : item._kind === 'teaching'
                                  ? 'success'
                                  : 'default'
                            }
                            className="shrink-0"
                          >
                            {item._kind === 'staff_daily'
                              ? (item.workStatus || 'Selesai')
                              : item._kind === 'teaching'
                                ? (item.executionStatus || 'Terlaksana')
                                : 'Wali Kelas'}
                          </Badge>
                        </div>

                        {item._kind === 'staff_daily' && (
                          <Badge variant="secondary">Jurnal Harian Pegawai</Badge>
                        )}
                        {item.isSubstitute && (
                          <Badge variant="purple">Inval: {item.replacedTeacherName || '-'}</Badge>
                        )}

                        <p className={`text-xs text-foreground/90 leading-relaxed ${detailMode === 'compact' ? 'line-clamp-2' : ''}`}>
                          {item._summaryText}
                        </p>

                        {detailMode === 'detailed' && item._kind === 'staff_daily' && (
                          <div className="space-y-1 text-[11px] text-muted-foreground bg-muted/40 rounded-xl p-2.5">
                            {item.activityDetails && (
                              <p><strong className="text-foreground">Rincian:</strong> {item.activityDetails}</p>
                            )}
                            {item.outputResult && (
                              <p className="text-emerald-700 dark:text-emerald-300"><strong>Hasil/Output:</strong> {item.outputResult}</p>
                            )}
                            {item.notesObstacles && (
                              <p className="text-amber-700 dark:text-amber-300"><strong>Kendala:</strong> {item.notesObstacles}</p>
                            )}
                          </div>
                        )}

                        {detailMode === 'detailed' && item._kind === 'teaching' && (
                          <div className="space-y-1 text-[11px] text-muted-foreground bg-muted/40 rounded-xl p-2.5">
                            {item.activitiesMethods && (
                              <p><strong className="text-foreground">Kegiatan:</strong> {item.activitiesMethods}</p>
                            )}
                            <p><strong className="text-foreground">Capaian:</strong> {item.learningOutcome || '-'}</p>
                            {item.notesObstacles && (
                              <p className="text-amber-700 dark:text-amber-300"><strong>Kendala:</strong> {item.notesObstacles}</p>
                            )}
                          </div>
                        )}

                        {detailMode === 'detailed' && item._absentStudents?.length > 0 && (
                          <div className="text-[11px] rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-300 px-2.5 py-1.5">
                            <strong>Tidak Hadir:</strong> {item._absentStudents.map((a) => `${a.name} (${a.status})`).join(', ')}
                          </div>
                        )}

                        {item.supervisionNote && (
                          <div className="text-[11px] rounded-xl bg-amber-500/10 text-amber-800 dark:text-amber-200 px-2.5 py-1.5">
                            <strong>Pembinaan Kepsek:</strong> {item.supervisionNote}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                          {item._kind === 'staff_daily' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-muted/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                              {item.workCategory || 'Tugas Harian'}
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 rounded-lg bg-muted/70 px-2.5 py-1 text-[11px] font-mono tabular-nums text-muted-foreground">
                              <span>H:{att.hadir}</span>
                              <span>S:{att.sakit}</span>
                              <span>I:{att.izin}</span>
                              <span>A:{att.alpa}</span>
                            </div>
                          )}
                          <Button variant="outline" size="sm" onClick={() => openDetailModal(item)}>
                            Detail
                          </Button>
                        </div>
                      </Card>
                    )
                  })}
                </div>
              )
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/60 text-muted-foreground border-b border-border">
                      <tr>
                        {canWriteNote && (
                          <th className="p-3 w-10 text-center">
                            <input
                              type="checkbox"
                              checked={allFilteredSelected}
                              onChange={toggleSelectAllFiltered}
                              aria-label="Pilih semua jurnal"
                              className="rounded border-input text-[#323d8f]"
                            />
                          </th>
                        )}
                        <th className="p-3 text-left font-semibold">Tanggal</th>
                        {activeUnitId === ALL_UNITS && <th className="p-3 text-left font-semibold">Unit</th>}
                        <th className="p-3 text-left font-semibold">Guru / Pegawai</th>
                        <th className="p-3 text-left font-semibold">Kelas / Mapel</th>
                        <th className="p-3 text-left font-semibold">
                          {detailMode === 'detailed' ? 'Rincian Materi, Kegiatan & Pembinaan' : 'Ringkasan Materi / Kelas'}
                        </th>
                        <th className="p-3 text-left font-semibold">Kehadiran Siswa</th>
                        <th className="p-3 text-left font-semibold">Pelaksanaan</th>
                        <th className="p-3 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredJournals.length === 0 ? (
                        <tr>
                          <td colSpan={activeUnitId === ALL_UNITS ? 9 : 8} className="p-8 text-center text-muted-foreground">
                            Tidak ada data jurnal pada periode {periodRange.label} sesuai filter yang dipilih.
                          </td>
                        </tr>
                      ) : (
                        filteredJournals.map((item) => {
                          const key = rowKey(item)
                          const cls = classMap.get(item.classId)?.name || '-'
                          const sub = item._kind === 'teaching' ? (subjectMap.get(item.subjectId)?.name || '-') : 'Wali Kelas'
                          const att = item.attendanceSummary || { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
                          const unitName = unitMap.get(item.unitId)?.nama || String(item.unitId || '-').toUpperCase()
                          const isChecked = selectedKeys.has(key)

                          return (
                            <tr key={key} className={`hover:bg-muted/30 transition-colors align-top ${isChecked ? 'bg-[#323d8f]/[0.04]' : ''}`}>
                              {canWriteNote && (
                                <td className="p-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleSelectRow(item)}
                                    aria-label={`Pilih jurnal ${item._teacherName}`}
                                    className="mt-0.5 rounded border-input text-[#323d8f]"
                                  />
                                </td>
                              )}
                              <td className="p-3 whitespace-nowrap font-medium text-foreground tabular-nums">
                                <div>{item.journalDate}</div>
                                {item.timeSlot && <div className="text-[10px] text-muted-foreground">{item.timeSlot}</div>}
                              </td>
                              {activeUnitId === ALL_UNITS && (
                                <td className="p-3 whitespace-nowrap">
                                  <span className="inline-flex px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-semibold">
                                    {unitName.replace(/\s+Attin.*$/i, '')}
                                  </span>
                                </td>
                              )}
                              <td className="p-3">
                                <button
                                  type="button"
                                  onClick={() => inspectTeacherInJournal(item._teacherId)}
                                  className="font-semibold text-foreground hover:text-[#323d8f] hover:underline text-left cursor-pointer"
                                  title="Klik untuk fokus ke jurnal guru ini"
                                >
                                  {item._teacherName}
                                </button>
                                {item.isSubstitute && (
                                  <div className="mt-1">
                                    <Badge variant="purple">Inval ({item.replacedTeacherName || '-'})</Badge>
                                  </div>
                                )}
                              </td>
                              <td className="p-3">
                                {item._kind === 'staff_daily' ? (
                                  <>
                                    <div className="font-semibold text-foreground">{item.staffPosition || 'Pegawai'}</div>
                                    <div className="text-[11px] text-muted-foreground">{item.workCategory || 'Lainnya'}</div>
                                  </>
                                ) : (
                                  <>
                                    <div className="font-semibold text-foreground">Kelas {cls}</div>
                                    <div className="text-[11px] text-muted-foreground">{sub}</div>
                                  </>
                                )}
                              </td>
                              <td className="p-3 max-w-[380px] space-y-1.5">
                                <p className={`text-foreground font-medium ${detailMode === 'compact' ? 'line-clamp-2' : ''}`}>
                                  {item._summaryText}
                                </p>
                                {detailMode === 'detailed' && item._kind === 'staff_daily' && (
                                  <div className="text-[11px] text-muted-foreground space-y-0.5">
                                    {item.activityDetails && (
                                      <p><span className="font-semibold text-foreground/80">Rincian:</span> {item.activityDetails}</p>
                                    )}
                                    {item.outputResult && (
                                      <p className="text-emerald-700 dark:text-emerald-300"><span className="font-semibold">Output:</span> {item.outputResult}</p>
                                    )}
                                    {item.notesObstacles && (
                                      <p className="text-amber-700 dark:text-amber-300"><span className="font-semibold">Kendala:</span> {item.notesObstacles}</p>
                                    )}
                                  </div>
                                )}
                                {detailMode === 'detailed' && item._kind === 'teaching' && (
                                  <div className="text-[11px] text-muted-foreground space-y-0.5">
                                    {item.activitiesMethods && (
                                      <p><span className="font-semibold text-foreground/80">Kegiatan:</span> {item.activitiesMethods}</p>
                                    )}
                                    <p><span className="font-semibold text-foreground/80">Capaian:</span> {item.learningOutcome || '-'}</p>
                                    {item.notesObstacles && (
                                      <p className="text-amber-700 dark:text-amber-300"><span className="font-semibold">Kendala:</span> {item.notesObstacles}</p>
                                    )}
                                  </div>
                                )}
                                {detailMode === 'detailed' && item._kind === 'homeroom' && (
                                  <div className="text-[11px] text-muted-foreground space-y-0.5">
                                    {(item.habituationItems || []).length > 0 && (
                                      <p><span className="font-semibold text-foreground/80">Pembiasaan:</span> {item.habituationItems.join(', ')}</p>
                                    )}
                                    {(item.studentNotes || []).map((sn) => (
                                      <p key={sn.id} className="text-amber-700 dark:text-amber-300">
                                        • {sn.studentName} [{sn.category}]: {sn.description}
                                      </p>
                                    ))}
                                  </div>
                                )}
                                {item.supervisionNote && (
                                  <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-2 py-1 text-[11px] text-amber-800 dark:text-amber-200">
                                    <strong>Pembinaan:</strong> {item.supervisionNote}
                                  </div>
                                )}
                              </td>
                              <td className="p-3">
                                {item._kind === 'staff_daily' ? (
                                  <span className="text-[11px] text-muted-foreground italic">Non-Guru</span>
                                ) : (
                                  <>
                                    <span className="font-mono text-[11px] tabular-nums font-semibold">
                                      H:{att.hadir} / S:{att.sakit} / I:{att.izin} / A:{att.alpa}
                                    </span>
                                    <div className="text-[10px] text-muted-foreground">
                                      {att.isAttendanceComplete ? 'Sinkron Absensi' : 'Input Manual'}
                                    </div>
                                    {detailMode === 'detailed' && item._absentStudents?.length > 0 && (
                                      <div className="mt-1 text-[10.5px] text-rose-700 dark:text-rose-300 space-y-0.5">
                                        {item._absentStudents.map((a) => (
                                          <div key={a.studentId}>• {a.name} ({a.status})</div>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                <Badge
                                  variant={
                                    item._kind === 'staff_daily'
                                      ? item.workStatus === 'Selesai'
                                        ? 'success'
                                        : item.workStatus === 'Tertunda'
                                          ? 'destructive'
                                          : 'warning'
                                      : item._kind === 'teaching'
                                        ? 'success'
                                        : 'default'
                                  }
                                >
                                  {item._kind === 'staff_daily'
                                    ? (item.workStatus || 'Selesai')
                                    : item._kind === 'teaching'
                                      ? (item.executionStatus || 'Terlaksana')
                                      : 'Wali Kelas'}
                                </Badge>
                              </td>
                              <td className="p-3 text-right whitespace-nowrap">
                                <Button variant="outline" size="sm" onClick={() => openDetailModal(item)}>
                                  Detail
                                </Button>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ===== VIEW 2: JADWAL BELUM DIISI PADA PERIODE TERPILIH ===== */}
        {activeView === 'unfilled' && (
          <Card className="overflow-hidden">
            <div className="p-4 border-b border-border flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Sesi Mengajar Belum Terisi ({periodRange.label})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Sesi aktif Senin–Sabtu (mengecualikan hari libur) hingga hari ini yang belum memiliki entri jurnal.
                </p>
              </div>
              <Badge variant={unfilledInPeriod.length > 0 ? 'destructive' : 'success'}>
                {unfilledInPeriod.length} Sesi Terlewat
              </Badge>
            </div>
            {unfilledInPeriod.length === 0 ? (
              <div className="p-8 text-center text-xs text-emerald-700 font-semibold">
                Semua sesi mengajar terjadwal pada periode {periodRange.label} sudah terisi atau belum memasuki hari efektif.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {unfilledInPeriod.map((sch) => {
                  const teacher = staffMap.get(sch.teacherId)
                  const cls = classMap.get(sch.classId)
                  const sub = subjectMap.get(sch.subjectId)
                  const uName = unitMap.get(sch.unitId)?.nama || String(sch.unitId || '').toUpperCase()
                  return (
                    <div key={`${sch.id}:${sch.missingDate}`} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono font-bold text-rose-700 dark:text-rose-300">
                            {sch.missingDate} ({sch.dayName})
                          </span>
                          {activeUnitId === ALL_UNITS && (
                            <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-semibold">
                              {uName.replace(/\s+Attin.*$/i, '')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-foreground truncate mt-0.5">
                          {teacher?.name || sch.teacherName || sch.teacherNiy || 'Guru'} • {sub?.name || '-'}
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                          Kelas {cls?.name || '-'} • {sch.startTime} - {sch.endTime}
                        </p>
                      </div>
                      <Badge variant="destructive" className="shrink-0">
                        Belum Diisi
                      </Badge>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        )}

        {/* ===== VIEW 3: REKAP KEPATUHAN PERIODE ===== */}
        {activeView === 'compliance' && (
          <div className="space-y-3">
            <Card className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-bold text-foreground">Rekap Kepatuhan Guru — {periodRange.label}</h2>
                <p className="text-[11px] text-muted-foreground">
                  Membandingkan target sesi efektif terhadap jurnal Mapel, Inval, &amp; Wali Kelas yang telah diisi
                </p>
              </div>
              <Badge variant="default">{complianceRows.length} Guru / Pegawai</Badge>
            </Card>

            {compactMobile ? (
              complianceRows.length === 0 ? (
                <Card className="p-6 text-center text-xs text-muted-foreground">
                  Belum ada guru dengan jadwal atau jurnal pada periode ini.
                </Card>
              ) : (
                <div className="space-y-2.5">
                  {complianceRows.map((row) => (
                    <Card key={row.staffId} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-[13px] font-bold text-foreground truncate">{row.name}</h3>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            NIY {row.niy} • {row.weeklySchedules} jadwal/mg • Target {row.expectedTeachingSessions} sesi
                          </p>
                        </div>
                        <Badge variant={row.complianceRate >= 80 ? 'success' : 'warning'}>
                          {row.complianceRate}%
                        </Badge>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-center">
                        <div className="rounded-xl bg-muted/60 p-2">
                          <p className="text-[10px] text-muted-foreground">Mapel</p>
                          <p className="text-sm font-bold text-foreground tabular-nums">{row.teachingCount}</p>
                        </div>
                        <div className="rounded-xl bg-muted/60 p-2">
                          <p className="text-[10px] text-muted-foreground">Wali</p>
                          <p className="text-sm font-bold text-foreground tabular-nums">{row.homeroomCount}</p>
                        </div>
                        <div className="rounded-xl bg-rose-500/10 p-2">
                          <p className="text-[10px] text-rose-700 dark:text-rose-300">Terlewat</p>
                          <p className="text-sm font-bold text-rose-700 dark:text-rose-300 tabular-nums">{row.missingTeachingSessions}</p>
                        </div>
                        <div className="rounded-xl bg-primary/10 p-2">
                          <p className="text-[10px] text-primary font-medium">Total</p>
                          <p className="text-sm font-bold text-primary tabular-nums">{row.totalJournals}</p>
                        </div>
                      </div>

                      <Button variant="outline" size="sm" onClick={() => inspectTeacherInJournal(row.staffId)} className="w-full">
                        Lihat Jurnal Mendetail Guru Ini
                      </Button>
                    </Card>
                  ))}
                </div>
              )
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/60 text-muted-foreground border-b border-border">
                      <tr>
                        <th className="p-3 text-left font-semibold">Nama Guru / Pegawai</th>
                        {activeUnitId === ALL_UNITS && <th className="p-3 text-left font-semibold">Unit</th>}
                        <th className="p-3 text-center font-semibold">Jadwal/Mg</th>
                        <th className="p-3 text-center font-semibold">Target Sesi</th>
                        <th className="p-3 text-center font-semibold">Jurnal Mapel</th>
                        <th className="p-3 text-center font-semibold">Jurnal Wali</th>
                        <th className="p-3 text-center font-semibold">Belum Diisi</th>
                        <th className="p-3 text-center font-semibold">Kepatuhan</th>
                        <th className="p-3 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {complianceRows.length === 0 ? (
                        <tr>
                          <td colSpan={activeUnitId === ALL_UNITS ? 9 : 8} className="p-6 text-center text-muted-foreground">
                            Belum ada guru dengan jadwal atau jurnal pada periode ini.
                          </td>
                        </tr>
                      ) : (
                        complianceRows.map((row) => {
                          const uName = unitMap.get(row.unitId)?.nama || String(row.unitId || '-').toUpperCase()
                          return (
                            <tr key={row.staffId} className="hover:bg-muted/30">
                              <td className="p-3">
                                <div className="font-semibold text-foreground">{row.name}</div>
                                <div className="text-[10px] text-muted-foreground tabular-nums">
                                  NIY {row.niy}{row.isHomeroom ? ` • Wali ${row.homeroomNames.join(', ')}` : ''}
                                </div>
                              </td>
                              {activeUnitId === ALL_UNITS && (
                                <td className="p-3 text-xs font-medium text-muted-foreground">
                                  {uName.replace(/\s+Attin.*$/i, '')}
                                </td>
                              )}
                              <td className="p-3 text-center tabular-nums">{row.weeklySchedules}</td>
                              <td className="p-3 text-center tabular-nums">{row.expectedTeachingSessions}</td>
                              <td className="p-3 text-center font-semibold tabular-nums">
                                {row.teachingCount}
                                {row.substituteCount > 0 && (
                                  <span className="text-[10px] text-purple-600 ml-1">(+{row.substituteCount} inval)</span>
                                )}
                              </td>
                              <td className="p-3 text-center font-semibold tabular-nums">{row.homeroomCount}</td>
                              <td className="p-3 text-center tabular-nums">
                                <span className={row.missingTeachingSessions > 0 ? 'font-bold text-rose-600' : 'text-emerald-600 font-semibold'}>
                                  {row.missingTeachingSessions}
                                </span>
                              </td>
                              <td className="p-3 text-center">
                                <Badge variant={row.complianceRate >= 80 ? 'success' : row.complianceRate >= 50 ? 'warning' : 'destructive'}>
                                  {row.complianceRate}% ({row.totalJournals})
                                </Badge>
                              </td>
                              <td className="p-3 text-right">
                                <Button variant="outline" size="sm" onClick={() => inspectTeacherInJournal(row.staffId)}>
                                  Tinjau Jurnal
                                </Button>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* Kepatuhan Jurnal Harian Pegawai (Non-Guru) */}
            {staffComplianceRows.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <Card className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h2 className="text-sm font-bold text-foreground">Kepatuhan Jurnal Harian Pegawai (Non-Guru) — {periodRange.label}</h2>
                    <p className="text-[11px] text-muted-foreground">
                      Pegawai TU, Operator, &amp; Staf Administrasi dihitung per hari kerja efektif dengan minimal 1 catatan kegiatan
                    </p>
                  </div>
                  <Badge variant="secondary">{staffComplianceRows.length} Pegawai</Badge>
                </Card>

                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/60 text-muted-foreground border-b border-border">
                        <tr>
                          <th className="p-3 text-left font-semibold">Nama Pegawai / Jabatan</th>
                          <th className="p-3 text-center font-semibold">Hari Efektif</th>
                          <th className="p-3 text-center font-semibold">Hari Terisi</th>
                          <th className="p-3 text-center font-semibold">Total Kegiatan</th>
                          <th className="p-3 text-center font-semibold">Selesai</th>
                          <th className="p-3 text-center font-semibold">Kepatuhan</th>
                          <th className="p-3 text-right font-semibold">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {staffComplianceRows.map((row) => (
                          <tr key={row.staffId} className="hover:bg-muted/30">
                            <td className="p-3">
                              <div className="font-semibold text-foreground">{row.name}</div>
                              <div className="text-[10px] text-muted-foreground tabular-nums">
                                NIY {row.niy} • {row.role}
                              </div>
                            </td>
                            <td className="p-3 text-center tabular-nums">{row.expectedDays}</td>
                            <td className="p-3 text-center font-semibold tabular-nums">{row.filledDays}</td>
                            <td className="p-3 text-center font-semibold tabular-nums">{row.totalEntries}</td>
                            <td className="p-3 text-center tabular-nums">{row.completedCount}</td>
                            <td className="p-3 text-center">
                              <Badge variant={row.complianceRate >= 80 ? 'success' : row.complianceRate >= 50 ? 'warning' : 'destructive'}>
                                {row.complianceRate}%
                              </Badge>
                            </td>
                            <td className="p-3 text-right">
                              <Button variant="outline" size="sm" onClick={() => inspectTeacherInJournal(row.staffId)}>
                                Tinjau Jurnal
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===== MODAL PEMBINAAN MASSAL ===== */}
      {bulkModalOpen && (() => {
        const modalNode = (
          <div
            className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setBulkModalOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-2xl bg-card border border-border p-5 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-foreground">Catatan Pembinaan Massal</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Akan diterapkan ke <strong>{selectedKeys.size} jurnal terpilih</strong> sekaligus.
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setBulkModalOpen(false)}>
                  Tutup
                </Button>
              </div>
              <Textarea
                rows={3}
                value={bulkNoteText}
                onChange={(e) => setBulkNoteText(e.target.value)}
                placeholder="Misal: Alhamdulillah pelaksanaan pembelajaran tertib dan sesuai RPP. Pertahankan ketepatan pengisian jurnal & tindak lanjut siswa."
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setBulkModalOpen(false)}>
                  Batal
                </Button>
                <Button size="sm" onClick={handleConfirmBulkSupervision}>
                  Simpan ke {selectedKeys.size} Jurnal
                </Button>
              </div>
            </div>
          </div>
        )
        if (typeof document === 'undefined') return modalNode
        return createPortal(modalNode, document.body)
      })()}

      {/* ===== MODAL DETAIL & PEMBINAAN ===== */}
      {detailItem && (() => {
        const mobileColumn =
          compactMobile && typeof document !== 'undefined'
            ? document.querySelector('.sp-mobile-column')
            : null
        const backdropCls = mobileColumn
          ? 'absolute inset-0 z-[60]'
          : 'fixed inset-0 z-[60]'
        const modalNode = (
          <div
            className={`${backdropCls} bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4`}
            onClick={() => setDetailItem(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[84dvh] overflow-y-auto overscroll-contain rounded-2xl bg-card border border-border p-4 sm:p-5 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={detailItem._kind === 'staff_daily' ? 'secondary' : 'default'}>
                      {detailItem._kind === 'staff_daily'
                        ? 'Jurnal Harian Pegawai'
                        : detailItem._kind === 'teaching'
                          ? 'Jurnal Mata Pelajaran'
                          : 'Jurnal Wali Kelas'}
                    </Badge>
                    {detailItem._kind === 'teaching' && (
                      <Badge variant="success">{detailItem.executionStatus || 'Terlaksana'}</Badge>
                    )}
                    {detailItem._kind === 'staff_daily' && (
                      <Badge
                        variant={
                          detailItem.workStatus === 'Selesai'
                            ? 'success'
                            : detailItem.workStatus === 'Tertunda'
                              ? 'destructive'
                              : 'warning'
                        }
                      >
                        {detailItem.workStatus || 'Selesai'}
                      </Badge>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-foreground mt-1.5">
                    {detailItem._kind === 'staff_daily'
                      ? `${detailItem._teacherName} • ${detailItem.staffPosition || 'Pegawai'}`
                      : `${detailItem._teacherName} • Kelas ${classMap.get(detailItem.classId)?.name || '-'}`}
                  </h3>
                  <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                    {detailItem.journalDate}
                    {detailItem._kind === 'staff_daily'
                      ? ` • ${detailItem.startTime || '07:10'} - ${detailItem.endTime || '16:00'} • ${detailItem.workCategory || 'Lainnya'}`
                      : detailItem._kind === 'teaching'
                        ? ` • ${subjectMap.get(detailItem.subjectId)?.name || '-'} (${detailItem.timeSlot || '-'})`
                        : ''}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setDetailItem(null)} className="shrink-0">
                  Tutup
                </Button>
              </div>

              {detailItem._kind === 'staff_daily' ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-muted/50 border border-border/60 p-3">
                      <p className="text-[10px] text-muted-foreground">Kategori Tugas</p>
                      <p className="font-bold text-foreground mt-0.5">{detailItem.workCategory || 'Lainnya'}</p>
                    </div>
                    <div className="rounded-xl bg-muted/50 border border-border/60 p-3">
                      <p className="text-[10px] text-muted-foreground">Status Pekerjaan</p>
                      <p className="font-bold text-foreground mt-0.5">{detailItem.workStatus || 'Selesai'}</p>
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-muted-foreground">Kegiatan / Pekerjaan Utama</p>
                    <p className="text-foreground font-semibold mt-1 leading-relaxed">{detailItem.activityTitle}</p>
                  </div>
                  {detailItem.activityDetails && (
                    <div>
                      <p className="font-semibold text-muted-foreground">Rincian Pekerjaan</p>
                      <p className="text-foreground mt-1 whitespace-pre-line leading-relaxed">{detailItem.activityDetails}</p>
                    </div>
                  )}
                  {detailItem.outputResult && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3">
                      <p className="font-semibold text-emerald-700 dark:text-emerald-300">Hasil / Output Pekerjaan</p>
                      <p className="text-foreground mt-0.5 leading-relaxed">{detailItem.outputResult}</p>
                    </div>
                  )}
                  {detailItem.notesObstacles && (
                    <div>
                      <p className="font-semibold text-muted-foreground">Kendala / Tindak Lanjut</p>
                      <p className="text-amber-700 dark:text-amber-300 mt-1 whitespace-pre-line leading-relaxed">{detailItem.notesObstacles}</p>
                    </div>
                  )}
                </div>
              ) : detailItem._kind === 'teaching' ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-muted/50 border border-border/60 p-3">
                      <p className="text-[10px] text-muted-foreground">Status Pelaksanaan</p>
                      <p className="font-bold text-foreground mt-0.5">{detailItem.executionStatus}</p>
                    </div>
                    <div className="rounded-xl bg-muted/50 border border-border/60 p-3">
                      <p className="text-[10px] text-muted-foreground">Ketercapaian Tujuan</p>
                      <p className="font-bold text-foreground mt-0.5">{detailItem.learningOutcome}</p>
                    </div>
                  </div>
                  {detailItem.isSubstitute && (
                    <Card className="p-3 bg-purple-50/70 dark:bg-purple-900/20 border-purple-200 shadow-none">
                      <strong>Guru Pengganti (Inval):</strong> Menggantikan {detailItem.replacedTeacherName || '-'}
                    </Card>
                  )}
                  <div>
                    <p className="font-semibold text-muted-foreground">Materi Pokok / Topik</p>
                    <p className="text-foreground mt-1 leading-relaxed">{detailItem.topic}</p>
                  </div>
                  {detailItem.activitiesMethods && (
                    <div>
                      <p className="font-semibold text-muted-foreground">Kegiatan &amp; Metode Pembelajaran</p>
                      <p className="text-foreground mt-1 whitespace-pre-line leading-relaxed">
                        {detailItem.activitiesMethods}
                      </p>
                    </div>
                  )}
                  {detailItem.notesObstacles && (
                    <div>
                      <p className="font-semibold text-muted-foreground">Catatan / Kendala / Tindak Lanjut</p>
                      <p className="text-foreground mt-1 whitespace-pre-line leading-relaxed">
                        {detailItem.notesObstacles}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="font-semibold text-muted-foreground">Pembiasaan Harian Terlaksana</p>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {(detailItem.habituationItems || []).map((hb) => (
                        <Badge key={hb} variant="success">
                          {hb}
                        </Badge>
                      ))}
                    </div>
                    {detailItem.additionalHabituation && (
                      <p className="mt-1.5 text-foreground">Tambahan: {detailItem.additionalHabituation}</p>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-muted-foreground">Kondisi &amp; Suasana Kelas</p>
                    <p className="text-foreground mt-1 whitespace-pre-line leading-relaxed">
                      {detailItem.classCondition}
                    </p>
                  </div>
                  {(detailItem.studentNotes || []).length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold text-muted-foreground">Catatan Khusus Siswa</p>
                      {detailItem.studentNotes.map((sn) => (
                        <div key={sn.id} className="rounded-xl bg-muted/50 border border-border p-3 space-y-1">
                          <p className="font-bold text-foreground">
                            {sn.studentName} ({sn.studentNis}) —{' '}
                            <span className="text-[#323d8f] dark:text-blue-300">{sn.category}</span>
                          </p>
                          <p className="text-foreground leading-relaxed">{sn.description}</p>
                          {sn.followUp && <p className="text-muted-foreground">Tindak lanjut: {sn.followUp}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {detailItem._kind !== 'staff_daily' && (
                <div className="rounded-xl bg-muted/50 border border-border p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">Ringkasan Kehadiran Siswa</span>
                    <span className="font-mono font-bold tabular-nums">
                      H:{detailItem.attendanceSummary?.hadir ?? 0} • S:{detailItem.attendanceSummary?.sakit ?? 0} • I:
                      {detailItem.attendanceSummary?.izin ?? 0} • A:{detailItem.attendanceSummary?.alpa ?? 0} (
                      {detailItem.attendanceSummary?.isAttendanceComplete ? 'Sinkron Absensi' : 'Manual'})
                    </span>
                  </div>
                  {detailItem._absentStudents?.length > 0 && (
                    <div className="pt-1.5 border-t border-border/60 text-[11px] space-y-0.5">
                      <p className="font-semibold text-rose-700 dark:text-rose-300">Daftar Siswa Tidak Hadir:</p>
                      {detailItem._absentStudents.map((a) => (
                        <p key={a.studentId} className="text-foreground">
                          • {a.name} (NIS {a.nis}) — <strong>{a.status}</strong>{a.notes ? `: ${a.notes}` : ''}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {(detailItem.photoUrls || []).length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Foto Dokumentasi</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {detailItem.photoUrls.map((p) => (
                      <img
                        key={p.id}
                        src={p.url}
                        alt={p.name || 'Dokumentasi pembelajaran kelas'}
                        className="w-full h-36 object-cover rounded-xl outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                      />
                    ))}
                  </div>
                </div>
              )}

              {canWriteNote ? (
                <div className="border-t border-border pt-3.5 space-y-3">
                  <label className="text-xs font-bold text-foreground block">
                    Catatan Pembinaan Kepala Sekolah (Opsional)
                  </label>
                  <Textarea
                    rows={2}
                    value={modalNote}
                    onChange={(e) => setModalNote(e.target.value)}
                    placeholder="Tulis apresiasi atau arahan pembinaan untuk guru / pegawai…"
                  />
                  <div className="flex items-center justify-end">
                    <Button size="sm" onClick={handleSaveSupervisionNote}>
                      Simpan Catatan
                    </Button>
                  </div>
                </div>
              ) : (
                detailItem.supervisionNote && (
                  <Card className="p-3 border-amber-200 bg-amber-50/70 dark:bg-amber-900/20 shadow-none text-xs">
                    <p className="font-bold text-amber-800 dark:text-amber-200">Catatan Pembinaan</p>
                    <p className="text-amber-700 dark:text-amber-300 mt-1">{detailItem.supervisionNote}</p>
                  </Card>
                )
              )}
            </div>
          </div>
        )
        if (typeof document === 'undefined') return modalNode
        return createPortal(modalNode, mobileColumn || document.body)
      })()}
    </div>
  )
}

export default JurnalMengajarAdminPage
