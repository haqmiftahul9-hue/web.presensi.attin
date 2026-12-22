import { useEffect, useMemo, useRef, useState } from 'react'
import { todayWibISO } from '../../utils/dateWib.js'
import { createPortal } from 'react-dom'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import Icon from '../../components/Icon.jsx'
import DocumentPreviewPanel from '../../components/DocumentPreviewPanel.jsx'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input, Select, Textarea } from '@/components/ui/input'
import {
  useSimPres,
  selectSelfStaff,
  selectTeacherJournalMode,
  selectStaffJournalKind,
  selectAttendanceSummaryForJournal,
  selectResolvedClassAttendance,
  selectScopedTeachingJournals,
  selectScopedHomeroomJournals,
  selectCurrentUser,
  ROLE_GURU,
  ROLE_KEPALA_SEKOLAH,
  ROLE_SUPERADMIN,
  selectCurrentUserRole,
} from '../../store/simPresStore.jsx'
import {
  DAYS_OF_WEEK,
  DEFAULT_ACADEMIC_YEAR,
  JOURNAL_EXECUTION_STATUSES,
  JOURNAL_LEARNING_OUTCOMES,
  HOMEROOM_HABITUATION_DEFAULTS,
  STUDENT_NOTE_CATEGORIES,
} from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'
import JournalAttendanceEditor from '../../components/mobile/JournalAttendanceEditor.jsx'
import {
  buildDraftFromRows,
  countsFromDraft,
  buildSessionAttendanceRecords,
} from '../../services/attendanceSyncService.js'
import {
  JOURNAL_PERIOD_OPTIONS,
  resolveJournalPeriodRange,
  compressJournalPhoto,
  uploadJournalPhoto,
  exportPersonalJournalPdf,
  exportPersonalJournalWord,
  buildPersonalJournalWordHtml,
} from '../../services/journalService.js'

function getDayOfWeekFromDate(dateStr) {
  if (!dateStr) return 1
  const d = new Date(`${dateStr}T00:00:00`)
  return d.getDay()
}

function emptySubjectForm(defaultDate, staff, unitId) {
  return {
    id: null,
    scheduleId: null,
    unitId: unitId || staff?.unitId || 'sd',
    journalDate: defaultDate,
    classId: '',
    subjectId: '',
    timeSlot: '',
    isSubstitute: false,
    replacedTeacherId: null,
    replacedTeacherName: '',
    executionStatus: 'Terlaksana',
    topic: '',
    activitiesMethods: '',
    learningOutcome: 'Tercapai',
    attendanceSummary: { hadir: 0, sakit: 0, izin: 0, alpa: 0, source: 'manual', isAttendanceComplete: false },
    notesObstacles: '',
    photoUrls: [],
    supervisionNote: '',
  }
}

function emptyHomeroomForm(defaultDate, classId, unitId) {
  return {
    id: null,
    unitId: unitId || 'sd',
    classId: classId || '',
    journalDate: defaultDate,
    habituationItems: [...HOMEROOM_HABITUATION_DEFAULTS],
    additionalHabituation: '',
    classCondition: '',
    attendanceSummary: { hadir: 0, sakit: 0, izin: 0, alpa: 0, source: 'manual', isAttendanceComplete: false },
    studentNotes: [],
    photoUrls: [],
    supervisionNote: '',
  }
}

function MobileJurnalMengajarPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { state, dispatch } = useSimPres()
  const staff = selectSelfStaff(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const journalModeInfo = selectTeacherJournalMode(state)
  const staffJournalKind = selectStaffJournalKind(state)
  const { mode: detectedMode, homeroomClasses, schedules } = journalModeInfo

  const today = useMemo(() => todayWibISO(), [])
  const currentMonth = useMemo(() => today.slice(0, 7), [today])

  const initialTabParam = searchParams.get('tab')
  const initialDateParam = searchParams.get('date')
  const initialClassParam = searchParams.get('classId')
  const initialScheduleParam = searchParams.get('scheduleId')

  const initialTab = useMemo(() => {
    if (initialTabParam === 'homeroom' && (detectedMode === 'homeroom_only' || detectedMode === 'both')) return 'homeroom'
    if (initialTabParam === 'subject' && detectedMode !== 'homeroom_only') return 'subject'
    if (detectedMode === 'homeroom_only') return 'homeroom'
    return 'subject'
  }, [detectedMode, initialTabParam])

  const [activeTab, setActiveTab] = useState(initialTab)
  const [selectedDate, setSelectedDate] = useState(() => initialDateParam || today)

  // Sheet form Mapel
  const [subjectFormOpen, setSubjectFormOpen] = useState(false)
  const [subjectForm, setSubjectForm] = useState(() => emptySubjectForm(initialDateParam || today, staff, staff?.unitId))
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  // Form Wali Kelas
  const [selectedHomeroomClassId, setSelectedHomeroomClassId] = useState(() => initialClassParam || homeroomClasses[0]?.id || '')
  const [homeroomForm, setHomeroomForm] = useState(() =>
    emptyHomeroomForm(initialDateParam || today, initialClassParam || homeroomClasses[0]?.id || '', staff?.unitId),
  )

  // Filter Riwayat & Cetak
  const [historyPeriodType, setHistoryPeriodType] = useState('monthly')
  const [historyRefDate, setHistoryRefDate] = useState(today)
  const [historyMonth, setHistoryMonth] = useState(currentMonth)
  const [historyAcademicYear, setHistoryAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [historyType, setHistoryType] = useState('all')
  const [historyClassId, setHistoryClassId] = useState('all')
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'word' | 'pdf'

  useEffect(() => {
    if (detectedMode === 'homeroom_only' && activeTab === 'subject') {
      setActiveTab('homeroom')
    } else if (detectedMode === 'subject_only' && activeTab === 'homeroom') {
      setActiveTab('subject')
    }
  }, [detectedMode, activeTab])

  useEffect(() => {
    if (!selectedHomeroomClassId && homeroomClasses[0]?.id) {
      setSelectedHomeroomClassId(homeroomClasses[0].id)
    }
  }, [homeroomClasses, selectedHomeroomClassId])

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])
  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])

  const unitClasses = useMemo(
    () => (state.classes || []).filter((c) => !staff?.unitId || c.unitId === staff.unitId),
    [state.classes, staff?.unitId],
  )
  const unitSubjects = useMemo(
    () => (state.subjects || []).filter((s) => !staff?.unitId || s.unitId === staff.unitId),
    [state.subjects, staff?.unitId],
  )
  const peerTeachers = useMemo(
    () =>
      (state.staff || []).filter(
        (s) => s.status === 'Aktif' && (!staff?.unitId || s.unitId === staff.unitId) && s.id !== staff?.id,
      ),
    [state.staff, staff?.unitId, staff?.id],
  )

  const myTeachingJournals = useMemo(() => {
    const scoped = selectScopedTeachingJournals(state)
    if (currentRole === ROLE_GURU) return scoped
    if (!staff) return []
    return scoped.filter((j) => j.teacherId === staff.id || (staff.niy && j.teacherNiy === staff.niy))
  }, [state, currentRole, staff])

  const myHomeroomJournals = useMemo(() => {
    const scoped = selectScopedHomeroomJournals(state)
    if (currentRole === ROLE_GURU) return scoped
    if (!staff) return []
    return scoped.filter((h) => h.homeroomTeacherId === staff.id || (staff.niy && h.homeroomTeacherNiy === staff.niy))
  }, [state, currentRole, staff])

  const selectedDow = useMemo(() => getDayOfWeekFromDate(selectedDate), [selectedDate])
  const dayLabel = useMemo(
    () => DAYS_OF_WEEK.find((d) => d.value === selectedDow)?.label || 'Hari Libur / Minggu',
    [selectedDow],
  )

  const schedulesForSelectedDate = useMemo(
    () =>
      schedules
        .filter((s) => Number(s.dayOfWeek) === selectedDow)
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))),
    [schedules, selectedDow],
  )

  const invalJournalsForSelectedDate = useMemo(
    () => myTeachingJournals.filter((j) => j.journalDate === selectedDate && (!j.scheduleId || j.isSubstitute)),
    [myTeachingJournals, selectedDate],
  )

  const autoSubjectAttendance = useMemo(() => {
    if (!subjectFormOpen || !subjectForm.classId) return null
    return selectAttendanceSummaryForJournal(state, {
      mode: 'subject',
      classId: subjectForm.classId,
      scheduleId: subjectForm.scheduleId,
      subjectId: subjectForm.subjectId,
      date: subjectForm.journalDate,
    })
  }, [state, subjectFormOpen, subjectForm.classId, subjectForm.scheduleId, subjectForm.subjectId, subjectForm.journalDate])

  const subjectStudents = useMemo(
    () =>
      subjectFormOpen && subjectForm.classId
        ? (state.students || [])
            .filter((s) => s.classId === subjectForm.classId && s.status === 'Aktif')
            .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), 'id'))
        : [],
    [state.students, subjectFormOpen, subjectForm.classId],
  )

  const subjectResolved = useMemo(
    () =>
      subjectFormOpen && subjectForm.classId
        ? selectResolvedClassAttendance(state, {
            mode: 'subject',
            classId: subjectForm.classId,
            scheduleId: subjectForm.scheduleId,
            subjectId: subjectForm.subjectId,
            date: subjectForm.journalDate,
          })
        : { rows: [], kind: 'none' },
    [state.studentAttendances, subjectFormOpen, subjectForm.classId, subjectForm.scheduleId, subjectForm.subjectId, subjectForm.journalDate],
  )

  const [subjectAttDraft, setSubjectAttDraft] = useState({})
  const [subjectAttDirty, setSubjectAttDirty] = useState(false)
  const subjectCtxRef = useRef('')

  // Pre-fill kehadiran siswa dari presensi hari yang sama; tidak menimpa edit yang belum disimpan.
  useEffect(() => {
    if (!subjectFormOpen) {
      subjectCtxRef.current = ''
      return
    }
    const ctx = [subjectForm.classId, subjectForm.scheduleId || '', subjectForm.subjectId || '', subjectForm.journalDate].join('|')
    const changed = ctx !== subjectCtxRef.current
    if (!changed && subjectAttDirty) return
    subjectCtxRef.current = ctx
    if (changed && subjectAttDirty) setSubjectAttDirty(false)
    setSubjectAttDraft(buildDraftFromRows(subjectStudents, subjectResolved.rows))
  }, [subjectFormOpen, subjectForm.classId, subjectForm.scheduleId, subjectForm.subjectId, subjectForm.journalDate, subjectStudents, subjectResolved, subjectAttDirty])

  // Kelas tanpa data siswa: tetap pakai angka H/S/I/A manual.
  useEffect(() => {
    if (!subjectFormOpen || !autoSubjectAttendance || subjectStudents.length > 0) return
    if (autoSubjectAttendance.source === 'auto') {
      setSubjectForm((prev) => ({
        ...prev,
        attendanceSummary: autoSubjectAttendance,
      }))
    }
  }, [subjectFormOpen, autoSubjectAttendance, subjectStudents.length])

  const activeHomeroomClass = useMemo(
    () => homeroomClasses.find((c) => c.id === selectedHomeroomClassId) || homeroomClasses[0] || null,
    [homeroomClasses, selectedHomeroomClassId],
  )

  const homeroomStudents = useMemo(
    () =>
      (state.students || [])
        .filter((s) => s.classId === activeHomeroomClass?.id && s.status === 'Aktif')
        .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), 'id')),
    [state.students, activeHomeroomClass?.id],
  )

  const autoHomeroomAttendance = useMemo(() => {
    if (!activeHomeroomClass?.id) {
      return { hadir: 0, sakit: 0, izin: 0, alpa: 0, totalActive: 0, source: 'manual', isAttendanceComplete: false }
    }
    return selectAttendanceSummaryForJournal(state, {
      mode: 'homeroom_daily',
      classId: activeHomeroomClass.id,
      date: selectedDate,
    })
  }, [state, activeHomeroomClass?.id, selectedDate])

  const homeroomResolved = useMemo(
    () =>
      activeHomeroomClass?.id
        ? selectResolvedClassAttendance(state, { mode: 'homeroom_daily', classId: activeHomeroomClass.id, date: selectedDate })
        : { rows: [], kind: 'none' },
    [state.studentAttendances, activeHomeroomClass?.id, selectedDate],
  )
  const [homeroomAttDraft, setHomeroomAttDraft] = useState({})
  const [homeroomAttDirty, setHomeroomAttDirty] = useState(false)
  const homeroomCtxRef = useRef('')

  useEffect(() => {
    const ctx = [activeHomeroomClass?.id || '', selectedDate].join('|')
    const changed = ctx !== homeroomCtxRef.current
    if (!changed && homeroomAttDirty) return
    homeroomCtxRef.current = ctx
    if (changed && homeroomAttDirty) setHomeroomAttDirty(false)
    setHomeroomAttDraft(buildDraftFromRows(homeroomStudents, homeroomResolved.rows))
  }, [activeHomeroomClass?.id, selectedDate, homeroomStudents, homeroomResolved, homeroomAttDirty])

  useEffect(() => {
    if (!activeHomeroomClass?.id) return
    const existing = myHomeroomJournals.find(
      (h) => h.classId === activeHomeroomClass.id && h.journalDate === selectedDate,
    )
    if (existing) {
      setHomeroomForm({
        ...existing,
        habituationItems: Array.isArray(existing.habituationItems) ? existing.habituationItems : [],
        studentNotes: Array.isArray(existing.studentNotes) ? existing.studentNotes : [],
        photoUrls: Array.isArray(existing.photoUrls) ? existing.photoUrls : [],
        attendanceSummary:
          autoHomeroomAttendance.source === 'auto'
            ? autoHomeroomAttendance
            : existing.attendanceSummary || autoHomeroomAttendance,
      })
    } else {
      setHomeroomForm({
        ...emptyHomeroomForm(selectedDate, activeHomeroomClass.id, activeHomeroomClass.unitId || staff?.unitId),
        attendanceSummary: autoHomeroomAttendance,
      })
    }
  }, [activeHomeroomClass?.id, activeHomeroomClass?.unitId, selectedDate, myHomeroomJournals, autoHomeroomAttendance, staff?.unitId])

  const openScheduleForm = (schedule) => {
    const existing = myTeachingJournals.find(
      (j) => j.scheduleId === schedule.id && j.journalDate === selectedDate,
    )
    const autoAtt = selectAttendanceSummaryForJournal(state, {
      mode: 'subject',
      classId: schedule.classId,
      scheduleId: schedule.id,
      subjectId: schedule.subjectId,
      date: selectedDate,
    })
    if (existing) {
      setSubjectForm({
        ...existing,
        photoUrls: Array.isArray(existing.photoUrls) ? existing.photoUrls : [],
        attendanceSummary: autoAtt.source === 'auto' ? autoAtt : (existing.attendanceSummary || autoAtt),
      })
    } else {
      setSubjectForm({
        ...emptySubjectForm(selectedDate, staff, schedule.unitId || staff?.unitId),
        scheduleId: schedule.id,
        classId: schedule.classId,
        subjectId: schedule.subjectId,
        timeSlot: `${schedule.startTime} - ${schedule.endTime}`,
        attendanceSummary: autoAtt,
      })
    }
    setSubjectAttDirty(false)
    setSubjectFormOpen(true)
  }

  const openInvalForm = () => {
    setSubjectForm({
      ...emptySubjectForm(selectedDate, staff, staff?.unitId),
      classId: unitClasses[0]?.id || '',
      subjectId: unitSubjects[0]?.id || '',
      timeSlot: '07:30 - 09:00',
      isSubstitute: true,
    })
    setSubjectAttDirty(false)
    setSubjectFormOpen(true)
  }

  const openEditTeachingJournal = (journal) => {
    setSubjectForm({
      ...journal,
      photoUrls: Array.isArray(journal.photoUrls) ? journal.photoUrls : [],
      attendanceSummary:
        journal.attendanceSummary || { hadir: 0, sakit: 0, izin: 0, alpa: 0, source: 'manual', isAttendanceComplete: false },
    })
    setSubjectAttDirty(false)
    setSubjectFormOpen(true)
  }

  const handlePhotoUpload = async (files, targetMode) => {
    const list = Array.from(files || [])
    if (list.length === 0) return
    const currentPhotos = targetMode === 'teaching' ? (subjectForm.photoUrls || []) : (homeroomForm.photoUrls || [])
    if (currentPhotos.length >= 2) {
      toast.error('Maksimal 2 foto dokumentasi per jurnal')
      return
    }
    const availableSlots = 2 - currentPhotos.length
    const toProcess = list.slice(0, availableSlots)
    setUploadingPhoto(true)
    try {
      const uploaded = []
      for (const file of toProcess) {
        const compressed = await compressJournalPhoto(file)
        const stored = await uploadJournalPhoto(compressed, staff?.unitId || 'sd')
        uploaded.push(stored)
      }
      if (targetMode === 'teaching') {
        setSubjectForm((prev) => ({
          ...prev,
          photoUrls: [...(prev.photoUrls || []), ...uploaded].slice(0, 2),
        }))
      } else {
        setHomeroomForm((prev) => ({
          ...prev,
          photoUrls: [...(prev.photoUrls || []), ...uploaded].slice(0, 2),
        }))
      }
      toast.success(`${uploaded.length} foto dikompresi (< 300 KB) & dilampirkan`)
    } catch (err) {
      toast.error(err?.message || 'Gagal memproses foto')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const removePhoto = (photoId, targetMode) => {
    if (targetMode === 'teaching') {
      setSubjectForm((prev) => ({
        ...prev,
        photoUrls: (prev.photoUrls || []).filter((p) => p.id !== photoId),
      }))
    } else {
      setHomeroomForm((prev) => ({
        ...prev,
        photoUrls: (prev.photoUrls || []).filter((p) => p.id !== photoId),
      }))
    }
  }

  const handleSaveSubjectJournal = (e) => {
    e.preventDefault()
    if (!staff) {
      toast.error('Profil guru belum terhubung')
      return
    }
    if (!subjectForm.classId || !subjectForm.subjectId || !subjectForm.journalDate) {
      toast.error('Pilih kelas, mata pelajaran, dan tanggal terlebih dahulu')
      return
    }
    if (!String(subjectForm.topic || '').trim()) {
      toast.error('Materi pokok / topik wajib diisi')
      return
    }
    if (subjectForm.isSubstitute && !subjectForm.replacedTeacherId && !subjectForm.replacedTeacherName) {
      toast.error('Pilih guru yang digantikan untuk mode Guru Pengganti (Inval)')
      return
    }

    const replacedStaff = peerTeachers.find((p) => String(p.id) === String(subjectForm.replacedTeacherId))
    const payload = {
      ...subjectForm,
      id: subjectForm.id || newRecordId('tj'),
      unitId: classMap.get(subjectForm.classId)?.unitId || staff.unitId || 'sd',
      teacherId: staff.id,
      teacherNiy: staff.niy,
      teacherName: staff.name,
      replacedTeacherId: subjectForm.isSubstitute ? (replacedStaff?.id || subjectForm.replacedTeacherId || null) : null,
      replacedTeacherName: subjectForm.isSubstitute
        ? (replacedStaff?.name || subjectForm.replacedTeacherName || '')
        : '',
    }

    if (subjectStudents.length > 0) {
      payload.attendanceSummary = {
        ...(subjectForm.attendanceSummary || {}),
        ...countsFromDraft(subjectStudents, subjectAttDraft),
        totalActive: subjectStudents.length,
        source: 'auto',
        isAttendanceComplete: true,
      }
      // Hanya menulis presensi siswa bila diedit di jurnal atau sesi ini belum punya catatan sendiri.
      if (subjectAttDirty || subjectResolved.kind === 'none') {
        dispatch({
          type: 'UPSERT_STUDENT_ATTENDANCES',
          payload: buildSessionAttendanceRecords({
            students: subjectStudents,
            draft: subjectAttDraft,
            existingRows: subjectResolved.exactRows || [],
            mode: 'subject',
            classId: payload.classId,
            unitId: payload.unitId,
            scheduleId: subjectForm.scheduleId || null,
            subjectId: subjectForm.subjectId || null,
            date: subjectForm.journalDate,
            staff,
          }),
        })
      }
    }

    if (subjectForm.id) {
      dispatch({ type: 'UPDATE_TEACHING_JOURNAL', payload })
      toast.success('Jurnal mengajar diperbarui')
    } else {
      dispatch({ type: 'ADD_TEACHING_JOURNAL', payload })
      toast.success('Jurnal mengajar berhasil disimpan')
    }
    setSubjectFormOpen(false)
  }

  const handleSaveHomeroomJournal = (e) => {
    e.preventDefault()
    if (!staff || !activeHomeroomClass) {
      toast.error('Kelas binaan tidak ditemukan')
      return
    }
    if (!String(homeroomForm.classCondition || '').trim()) {
      toast.error('Ringkasan kondisi & suasana kelas wajib diisi')
      return
    }

    const sanitizedNotes = (homeroomForm.studentNotes || []).filter(
      (n) => String(n.description || '').trim().length > 0,
    )

    const payload = {
      ...homeroomForm,
      id: homeroomForm.id || newRecordId('hj'),
      unitId: activeHomeroomClass.unitId || staff.unitId || 'sd',
      homeroomTeacherId: staff.id,
      homeroomTeacherNiy: staff.niy,
      homeroomTeacherName: staff.name,
      classId: activeHomeroomClass.id,
      journalDate: selectedDate,
      studentNotes: sanitizedNotes,
    }

    if (homeroomStudents.length > 0) {
      payload.attendanceSummary = {
        ...(homeroomForm.attendanceSummary || {}),
        ...countsFromDraft(homeroomStudents, homeroomAttDraft),
        totalActive: homeroomStudents.length,
        source: 'auto',
        isAttendanceComplete: true,
      }
      if (homeroomAttDirty || homeroomResolved.kind === 'none') {
        dispatch({
          type: 'UPSERT_STUDENT_ATTENDANCES',
          payload: buildSessionAttendanceRecords({
            students: homeroomStudents,
            draft: homeroomAttDraft,
            existingRows: homeroomResolved.exactRows || [],
            mode: 'homeroom_daily',
            classId: activeHomeroomClass.id,
            unitId: payload.unitId,
            date: selectedDate,
            staff,
          }),
        })
        setHomeroomAttDirty(false)
      }
    }

    if (homeroomForm.id) {
      dispatch({ type: 'UPDATE_HOMEROOM_JOURNAL', payload })
      toast.success('Jurnal Wali Kelas diperbarui')
    } else {
      dispatch({ type: 'ADD_HOMEROOM_JOURNAL', payload })
      toast.success('Jurnal Wali Kelas berhasil disimpan')
    }
  }

  const toggleHabituation = (item) => {
    setHomeroomForm((prev) => {
      const exists = (prev.habituationItems || []).includes(item)
      return {
        ...prev,
        habituationItems: exists
          ? prev.habituationItems.filter((x) => x !== item)
          : [...(prev.habituationItems || []), item],
      }
    })
  }

  const addStudentNoteRow = () => {
    const firstStudent = homeroomStudents[0]
    setHomeroomForm((prev) => ({
      ...prev,
      studentNotes: [
        ...(prev.studentNotes || []),
        {
          id: newRecordId('hjsn'),
          studentId: firstStudent?.id || '',
          studentName: firstStudent?.fullName || '',
          studentNis: firstStudent?.nis || '',
          category: STUDENT_NOTE_CATEGORIES[0],
          description: '',
          followUp: '',
        },
      ],
    }))
  }

  const updateStudentNoteRow = (noteId, field, value) => {
    setHomeroomForm((prev) => ({
      ...prev,
      studentNotes: (prev.studentNotes || []).map((n) => {
        if (n.id !== noteId) return n
        if (field === 'studentId') {
          const picked = homeroomStudents.find((s) => s.id === value)
          return {
            ...n,
            studentId: value,
            studentName: picked?.fullName || '',
            studentNis: picked?.nis || '',
          }
        }
        return { ...n, [field]: value }
      }),
    }))
  }

  const removeStudentNoteRow = (noteId) => {
    setHomeroomForm((prev) => ({
      ...prev,
      studentNotes: (prev.studentNotes || []).filter((n) => n.id !== noteId),
    }))
  }

  const handleDeleteJournal = (kind, journal) => {
    if (kind === 'teaching') {
      dispatch({ type: 'DELETE_TEACHING_JOURNAL', payload: journal.id })
    } else {
      dispatch({ type: 'DELETE_HOMEROOM_JOURNAL', payload: journal.id })
    }
    toast.success('Jurnal berhasil dihapus')
  }

  const historyPeriodRange = useMemo(
    () =>
      resolveJournalPeriodRange({
        periodType: historyPeriodType,
        date: historyRefDate,
        month: historyMonth,
        academicYear: historyAcademicYear,
      }),
    [historyPeriodType, historyRefDate, historyMonth, historyAcademicYear],
  )

  const filteredHistory = useMemo(() => {
    const combined = []
    if (historyType === 'all' || historyType === 'teaching') {
      myTeachingJournals.forEach((j) => combined.push({ ...j, _kind: 'teaching' }))
    }
    if (historyType === 'all' || historyType === 'homeroom') {
      myHomeroomJournals.forEach((h) => combined.push({ ...h, _kind: 'homeroom' }))
    }
    return combined
      .filter((item) => {
        const d = String(item.journalDate || '').slice(0, 10)
        if (historyPeriodRange.startDate && d < historyPeriodRange.startDate) return false
        if (historyPeriodRange.endDate && d > historyPeriodRange.endDate) return false
        if (historyClassId !== 'all' && item.classId !== historyClassId) return false
        return true
      })
      .sort((a, b) => String(b.journalDate).localeCompare(String(a.journalDate)))
  }, [myTeachingJournals, myHomeroomJournals, historyType, historyPeriodRange, historyClassId])

  const personalExportPayload = useMemo(() => {
    const tList = myTeachingJournals.filter((j) => {
      const d = String(j.journalDate || '').slice(0, 10)
      if (historyPeriodRange.startDate && d < historyPeriodRange.startDate) return false
      if (historyPeriodRange.endDate && d > historyPeriodRange.endDate) return false
      return true
    })
    const hList = myHomeroomJournals.filter((h) => {
      const d = String(h.journalDate || '').slice(0, 10)
      if (historyPeriodRange.startDate && d < historyPeriodRange.startDate) return false
      if (historyPeriodRange.endDate && d > historyPeriodRange.endDate) return false
      return true
    })
    const unitObj = unitMap.get(staff?.unitId || 'sd')
    return {
      teacherName: staff?.name || currentUser?.name || 'Guru',
      teacherNiy: staff?.niy || currentUser?.niy || '-',
      unitId: staff?.unitId || 'sd',
      unitObj,
      settings: state.settings,
      unitName: unitObj?.nama || unitObj?.name || 'SDIT Attin Sumbar',
      principalName: unitObj?.kepalaSekolah || '',
      yearMonth: historyMonth || currentMonth,
      periodLabel: historyPeriodRange.label,
      teachingJournals: tList,
      homeroomJournals: hList,
      classMap,
      subjectMap,
      studentAttendances: state.studentAttendances || [],
      studentMap: new Map((state.students || []).map((s) => [s.id, s])),
    }
  }, [
    myTeachingJournals, myHomeroomJournals, historyPeriodRange, historyMonth, currentMonth,
    unitMap, staff, currentUser, state.settings, state.studentAttendances, state.students, classMap, subjectMap,
  ])

  const togglePersonalPreview = (fmt) => {
    if (personalExportPayload.teachingJournals.length === 0 && personalExportPayload.homeroomJournals.length === 0) {
      toast.error('Belum ada jurnal pada bulan terpilih untuk dipratinjau')
      return
    }
    setPreviewFormat((prev) => (prev === fmt ? null : fmt))
  }

  const personalPreviewHtml = useMemo(() => {
    if (!previewFormat) return ''
    return buildPersonalJournalWordHtml(personalExportPayload)
  }, [previewFormat, personalExportPayload])

  const handleConfirmPersonalDownload = () => {
    if (previewFormat === 'word') {
      exportPersonalJournalWord(personalExportPayload)
      toast.success('Word Jurnal Pribadi berhasil diunduh (Landscape)')
    } else if (previewFormat === 'pdf') {
      exportPersonalJournalPdf(personalExportPayload)
      toast.success('PDF Jurnal Pribadi berhasil diunduh (Landscape)')
    }
  }

  const subjectLocked = false
  const homeroomLocked = false

  const modeBadgeText =
    detectedMode === 'both'
      ? 'Wali Kelas & Mapel'
      : detectedMode === 'homeroom_only'
        ? 'Wali Kelas'
        : detectedMode === 'subject_only'
          ? 'Guru Mapel'
          : 'Mode Inval'

  // Pegawai non-guru (Tata Usaha, Operator, Staf Administrasi, dll.) tidak mengisi
  // Jurnal Mengajar melainkan Jurnal Harian kerja.
  if (staffJournalKind === 'staff_daily') {
    return <Navigate to="/mobile/jurnal-harian" replace />
  }

  return (
    <div className="sp-page pb-24">
      {/* Header Mobile Bersih */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[18px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Jurnal Mengajar
            </h1>
            <span className="font-label-sm text-[11.5px] text-muted-foreground truncate">
              {staff?.name || currentUser?.name || 'Guru'}
            </span>
          </div>
          <Badge variant="default" className="shrink-0">
            {modeBadgeText}
          </Badge>
        </div>
      </section>

      <div className="px-4 space-y-4">
        {/* Tab Switcher Otomatis */}
        <TabsList>
          {detectedMode !== 'homeroom_only' && (
            <TabsTrigger active={activeTab === 'subject'} onClick={() => setActiveTab('subject')}>
              Jurnal Mapel
            </TabsTrigger>
          )}
          {(detectedMode === 'homeroom_only' || detectedMode === 'both') && (
            <TabsTrigger active={activeTab === 'homeroom'} onClick={() => setActiveTab('homeroom')}>
              Wali Kelas
            </TabsTrigger>
          )}
          <TabsTrigger active={activeTab === 'history'} onClick={() => setActiveTab('history')}>
            Riwayat ({myTeachingJournals.length + myHomeroomJournals.length})
          </TabsTrigger>
        </TabsList>

        {/* ===== TAB 1: JURNAL HARIAN GURU MAPEL ===== */}
        {activeTab === 'subject' && (
          <div className="space-y-3">
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-foreground">Jadwal Mengajar</p>
                  <p className="text-[11px] text-muted-foreground">
                    {dayLabel} • {schedulesForSelectedDate.length} sesi terjadwal
                  </p>
                </div>
                <Input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Pilih tanggal jurnal"
                  className="w-full min-[360px]:w-[152px] shrink-0"
                />
              </div>

              <Button
                variant="outline"
                onClick={openInvalForm}
                className="w-full border-dashed border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 font-semibold"
              >
                <Icon name="add" className="text-[16px]" />
                Tambah Jurnal Manual / Inval
              </Button>
            </Card>

            {schedulesForSelectedDate.length === 0 ? (
              <Card className="p-6 text-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-muted mx-auto flex items-center justify-center text-muted-foreground">
                  <Icon name="calendar_view_week" className="text-[20px]" />
                </div>
                <p className="text-xs font-semibold text-foreground">
                  Tidak ada jadwal rutin pada hari {dayLabel}
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Gunakan tombol Tambah Jurnal Manual / Inval di atas jika menggantikan rekan atau mengajar jam tambahan.
                </p>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {schedulesForSelectedDate.map((sch) => {
                  const cls = classMap.get(sch.classId)
                  const sub = subjectMap.get(sch.subjectId)
                  const filled = myTeachingJournals.find(
                    (j) => j.scheduleId === sch.id && j.journalDate === selectedDate,
                  )
                  const badge = filled
                    ? { label: 'Sudah Diisi', variant: 'success' }
                    : { label: 'Belum Diisi', variant: 'warning' }

                  return (
                    <Card key={sch.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary tabular-nums">
                              <Icon name="schedule" className="text-[13px]" />
                              {sch.startTime} - {sch.endTime}
                            </span>
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                          </div>
                          <p className="text-sm font-bold text-foreground truncate">
                            {sub?.name || 'Mata Pelajaran'}
                          </p>
                          <p className="text-xs text-muted-foreground line-clamp-1">
                            Kelas {cls?.name || '-'} • {filled ? filled.topic : 'Siap diisi cepat'}
                          </p>
                        </div>

                        <Button
                          size="sm"
                          variant={filled ? 'outline' : 'default'}
                          onClick={() => openScheduleForm(sch)}
                          className="shrink-0"
                        >
                          {filled ? 'Edit' : 'Isi Jurnal'}
                        </Button>
                      </div>
                    </Card>
                  )
                })}
              </div>
            )}

            {invalJournalsForSelectedDate.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1">
                  Jurnal Manual / Guru Pengganti Hari Ini
                </p>
                {invalJournalsForSelectedDate.map((j) => (
                    <Card key={j.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant="purple">
                            {j.isSubstitute ? `Inval: ${j.replacedTeacherName || '-'}` : 'Jam Tambahan'}
                          </Badge>
                          <Badge variant="success">Sudah Diisi</Badge>
                        </div>
                        <p className="text-xs font-bold text-foreground truncate">
                          Kelas {classMap.get(j.classId)?.name || '-'} • {subjectMap.get(j.subjectId)?.name || '-'}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">{j.topic}</p>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => openEditTeachingJournal(j)} className="shrink-0">
                        Edit
                      </Button>
                    </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===== TAB 2: JURNAL HARIAN WALI KELAS ===== */}
        {activeTab === 'homeroom' && (
          <div className="space-y-3">
            {!activeHomeroomClass ? (
              <Card className="p-6 text-center text-xs text-muted-foreground">
                Anda belum ditunjuk sebagai Wali Kelas pada tahun ajaran aktif.
              </Card>
            ) : (
              <form onSubmit={handleSaveHomeroomJournal} className="space-y-3">
                <Card className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-muted-foreground">Kelas Binaan Wali Kelas</p>
                      {homeroomClasses.length > 1 ? (
                        <Select
                          value={activeHomeroomClass.id}
                          onChange={(e) => setSelectedHomeroomClassId(e.target.value)}
                          className="mt-1 font-bold"
                        >
                          {homeroomClasses.map((c) => (
                            <option key={c.id} value={c.id}>
                              Kelas {c.name} ({c.academicYear})
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <h2 className="text-base font-bold text-foreground">
                          Kelas {activeHomeroomClass.name} • {homeroomStudents.length} Siswa
                        </h2>
                      )}
                    </div>
                    <Input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      aria-label="Tanggal jurnal wali kelas"
                      className="w-full min-[360px]:w-[152px] shrink-0"
                    />
                  </div>

                  {homeroomForm.id && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                      <Badge variant="success">Jurnal Wali Kelas Tersimpan</Badge>
                    </div>
                  )}

                  {homeroomForm.supervisionNote && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 text-xs">
                      <p className="font-semibold text-amber-800 dark:text-amber-200">Catatan Kepala Sekolah:</p>
                      <p className="text-amber-700 dark:text-amber-300 mt-0.5">{homeroomForm.supervisionNote}</p>
                    </div>
                  )}

                  {/* Rekap Kehadiran Harian Kelas */}
                  {homeroomStudents.length > 0 ? (
                    <div className="rounded-xl bg-muted/50 border border-border/80 p-3 space-y-2">
                      <span className="text-xs font-semibold text-foreground tabular-nums">
                        Kehadiran Harian ({selectedDate})
                      </span>
                      <JournalAttendanceEditor
                        students={homeroomStudents}
                        draft={homeroomAttDraft}
                        onChange={(next) => {
                          setHomeroomAttDraft(next)
                          setHomeroomAttDirty(true)
                        }}
                        sourceKind={homeroomResolved.kind}
                        disabled={homeroomLocked}
                        hasExistingRecords={homeroomResolved.kind !== 'none'}
                      />
                    </div>
                  ) : (
                  <div className="rounded-xl bg-muted/50 border border-border/80 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground tabular-nums">
                        Kehadiran Harian ({selectedDate})
                      </span>
                      {homeroomForm.attendanceSummary?.isAttendanceComplete ? (
                        <Badge variant="success">Otomatis</Badge>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => {
                            const qs = new URLSearchParams({
                              mode: 'homeroom_daily',
                              date: selectedDate,
                              classId: activeHomeroomClass?.id || '',
                            })
                            navigate(`/mobile/kehadiran-siswa?${qs.toString()}`)
                          }}
                        >
                          Isi Absensi
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {[
                        { k: 'hadir', label: 'Hadir', cls: 'text-emerald-700' },
                        { k: 'sakit', label: 'Sakit', cls: 'text-amber-700' },
                        { k: 'izin', label: 'Izin', cls: 'text-blue-700' },
                        { k: 'alpa', label: 'Alpa', cls: 'text-red-700' },
                      ].map((col) => (
                        <div key={col.k} className="rounded-xl bg-background border border-border p-2">
                          <p className="text-[10px] text-muted-foreground">{col.label}</p>
                          {homeroomForm.attendanceSummary?.isAttendanceComplete || homeroomLocked ? (
                            <p className={`text-sm font-bold tabular-nums ${col.cls}`}>
                              {homeroomForm.attendanceSummary?.[col.k] ?? 0}
                            </p>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              value={homeroomForm.attendanceSummary?.[col.k] ?? 0}
                              onChange={(e) =>
                                setHomeroomForm((prev) => ({
                                  ...prev,
                                  attendanceSummary: {
                                    ...(prev.attendanceSummary || {}),
                                    [col.k]: Number(e.target.value || 0),
                                    source: 'manual',
                                    isAttendanceComplete: false,
                                  },
                                }))
                              }
                              className={`w-full text-center text-sm font-bold tabular-nums bg-transparent outline-none ${col.cls}`}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                    {!homeroomForm.attendanceSummary?.isAttendanceComplete && (
                      <p className="text-[10.5px] text-amber-700 dark:text-amber-300 leading-relaxed">
                        Absensi detail belum diisi — menggunakan ringkasan manual sementara.
                      </p>
                    )}
                  </div>
                  )}
                </Card>

                {/* Pembiasaan Harian Kelas */}
                <Card className="p-4 space-y-2.5">
                  <p className="text-xs font-bold text-foreground">Kegiatan Pembiasaan / Harian Kelas</p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {HOMEROOM_HABITUATION_DEFAULTS.map((item) => {
                      const checked = (homeroomForm.habituationItems || []).includes(item)
                      return (
                        <label
                          key={item}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-primary/5 border-primary/40 text-foreground font-semibold'
                              : 'bg-background border-border text-muted-foreground'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={homeroomLocked}
                            onChange={() => toggleHabituation(item)}
                            className="h-4 w-4 accent-primary"
                          />
                          <span>{item}</span>
                        </label>
                      )
                    })}
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Pembiasaan / Kegiatan Tambahan (Opsional)
                    </label>
                    <Input
                      disabled={homeroomLocked}
                      value={homeroomForm.additionalHabituation || ''}
                      onChange={(e) => setHomeroomForm((p) => ({ ...p, additionalHabituation: e.target.value }))}
                      placeholder="Contoh: Murojaah Juz 30 sebelum jam pertama…"
                      className="mt-1"
                    />
                  </div>
                </Card>

                {/* Kondisi & Suasana Kelas */}
                <Card className="p-4 space-y-2">
                  <label className="text-xs font-bold text-foreground block">
                    Ringkasan Kondisi &amp; Suasana Kelas <span className="text-red-500">*</span>
                  </label>
                  <Textarea
                    rows={3}
                    required
                    disabled={homeroomLocked}
                    value={homeroomForm.classCondition || ''}
                    onChange={(e) => setHomeroomForm((p) => ({ ...p, classCondition: e.target.value }))}
                    placeholder="Deskripsikan kedisiplinan, kesiapan belajar, dan dinamika kelas hari ini…"
                  />
                </Card>

                {/* Catatan Khusus Siswa */}
                <Card className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-foreground">Catatan Khusus Siswa</p>
                      <p className="text-[11px] text-muted-foreground">
                        Apresiasi, pembinaan, belajar, kesehatan, atau orang tua.
                      </p>
                    </div>
                    {!homeroomLocked && (
                      <Button size="sm" onClick={addStudentNoteRow}>
                        <Icon name="add" className="text-[14px]" />
                        Tambah
                      </Button>
                    )}
                  </div>

                  {(homeroomForm.studentNotes || []).length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic py-1">
                      Belum ada catatan khusus siswa hari ini.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {homeroomForm.studentNotes.map((note, idx) => (
                        <div key={note.id} className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-primary">Catatan #{idx + 1}</span>
                            {!homeroomLocked && (
                              <button
                                type="button"
                                onClick={() => removeStudentNoteRow(note.id)}
                                className="px-2 py-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 text-[11px] font-semibold inline-flex items-center gap-0.5"
                              >
                                <Icon name="delete" className="text-[13px]" /> Hapus
                              </button>
                            )}
                          </div>
                          <Select
                            disabled={homeroomLocked}
                            value={note.studentId || ''}
                            onChange={(e) => updateStudentNoteRow(note.id, 'studentId', e.target.value)}
                          >
                            {homeroomStudents.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.fullName} ({st.nis})
                              </option>
                            ))}
                          </Select>
                          <Select
                            disabled={homeroomLocked}
                            value={note.category || STUDENT_NOTE_CATEGORIES[0]}
                            onChange={(e) => updateStudentNoteRow(note.id, 'category', e.target.value)}
                          >
                            {STUDENT_NOTE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </Select>
                          <Textarea
                            rows={2}
                            disabled={homeroomLocked}
                            value={note.description || ''}
                            onChange={(e) => updateStudentNoteRow(note.id, 'description', e.target.value)}
                            placeholder="Deskripsi catatan perkembangan siswa…"
                          />
                          <Input
                            disabled={homeroomLocked}
                            value={note.followUp || ''}
                            onChange={(e) => updateStudentNoteRow(note.id, 'followUp', e.target.value)}
                            placeholder="Tindak lanjut (misal: hubungi wali murid)…"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {/* Foto Dokumentasi */}
                <Card className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-foreground">Foto Dokumentasi (Maks. 2)</p>
                      <p className="text-[11px] text-muted-foreground">Kompresi otomatis ringan &lt; 300 KB</p>
                    </div>
                    {!homeroomLocked && (homeroomForm.photoUrls || []).length < 2 && (
                      <label className="px-3 py-1.5 rounded-xl bg-muted hover:bg-muted/80 text-xs font-semibold text-foreground cursor-pointer inline-flex items-center gap-1.5">
                        <Icon name="add_a_photo" className="text-[15px]" />
                        {uploadingPhoto ? 'Memproses…' : 'Unggah'}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          disabled={uploadingPhoto}
                          onChange={(e) => handlePhotoUpload(e.target.files, 'homeroom')}
                        />
                      </label>
                    )}
                  </div>
                  {(homeroomForm.photoUrls || []).length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {homeroomForm.photoUrls.map((p) => (
                        <div
                          key={p.id}
                          className="relative rounded-xl overflow-hidden outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 bg-muted"
                        >
                          <img src={p.url} alt={p.name || 'Foto dokumentasi kelas'} className="w-full h-24 object-cover" />
                          <div className="px-2 py-1 flex items-center justify-between text-[10px] bg-background/95">
                            <span className="tabular-nums">{Math.round((p.size || 0) / 1024)} KB</span>
                            {!homeroomLocked && (
                              <button
                                type="button"
                                onClick={() => removePhoto(p.id, 'homeroom')}
                                className="px-2 py-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {!homeroomLocked && (
                  <Button type="submit" size="lg" className="w-full font-bold shadow-sm">
                    <Icon name="save" className="text-[18px]" />
                    {homeroomForm.id ? 'Perbarui Jurnal Wali Kelas' : 'Simpan Jurnal Wali Kelas'}
                  </Button>
                )}
              </form>
            )}
          </div>
        )}

        {/* ===== TAB 3: RIWAYAT & CETAK PRIBADI ===== */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            <Card className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-bold text-foreground">Filter &amp; Unduh Jurnal Pribadi</p>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant={previewFormat === 'word' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => togglePersonalPreview('word')}
                  >
                    <Icon
                      name="description"
                      className={`text-[15px] ${previewFormat === 'word' ? 'text-white' : 'text-primary'}`}
                    />
                    Word
                  </Button>
                  <Button
                    variant={previewFormat === 'pdf' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => togglePersonalPreview('pdf')}
                  >
                    <Icon
                      name="picture_as_pdf"
                      className={`text-[15px] ${previewFormat === 'pdf' ? 'text-white' : 'text-rose-700 dark:text-rose-300'}`}
                    />
                    PDF
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {JOURNAL_PERIOD_OPTIONS.filter((p) => p.value !== 'custom').map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setHistoryPeriodType(p.value)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                      historyPeriodType === p.value
                        ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)] dark:border-primary/60'
                        : 'bg-background text-muted-foreground border-border'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(historyPeriodType === 'daily' || historyPeriodType === 'weekly') && (
                  <Input
                    type="date"
                    value={historyRefDate}
                    onChange={(e) => setHistoryRefDate(e.target.value)}
                    aria-label="Filter tanggal riwayat"
                    className="col-span-2"
                  />
                )}
                {historyPeriodType === 'monthly' && (
                  <Input
                    type="month"
                    value={historyMonth}
                    onChange={(e) => setHistoryMonth(e.target.value)}
                    aria-label="Filter bulan riwayat"
                    className="col-span-2"
                  />
                )}
                {(historyPeriodType === 'semester_ganjil' || historyPeriodType === 'semester_genap') && (
                  <Select
                    value={historyAcademicYear}
                    onChange={(e) => setHistoryAcademicYear(e.target.value)}
                    aria-label="Filter tahun ajaran riwayat"
                    className="col-span-2"
                  >
                    {['2025/2026', '2026/2027', '2027/2028'].map((ay) => (
                      <option key={ay} value={ay}>TA {ay}</option>
                    ))}
                  </Select>
                )}
                <Select value={historyType} onChange={(e) => setHistoryType(e.target.value)}>
                  <option value="all">Semua Jenis</option>
                  <option value="teaching">Jurnal Mapel</option>
                  <option value="homeroom">Jurnal Wali Kelas</option>
                </Select>
                <Select value={historyClassId} onChange={(e) => setHistoryClassId(e.target.value)}>
                  <option value="all">Semua Kelas</option>
                  {unitClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      Kelas {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </Card>

            {previewFormat && (
              <DocumentPreviewPanel
                format={previewFormat}
                orientation="landscape"
                previewHtml={personalPreviewHtml}
                fileNameLabel={`Periode ${historyMonth || currentMonth}`}
                onDownload={handleConfirmPersonalDownload}
                onClose={() => setPreviewFormat(null)}
              />
            )}

            {filteredHistory.length === 0 ? (
              <Card className="p-6 text-center text-xs text-muted-foreground">
                Belum ada riwayat jurnal pada filter ini.
              </Card>
            ) : (
              <div className="space-y-2.5">
                {filteredHistory.map((item) => (
                    <Card key={item.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-bold text-primary tabular-nums">{item.journalDate}</span>
                            <Badge variant="secondary">
                              {item._kind === 'teaching' ? 'Mapel' : 'Wali Kelas'}
                            </Badge>
                            {item._kind === 'teaching' && (
                              <Badge variant="success">{item.executionStatus || 'Terlaksana'}</Badge>
                            )}
                          </div>
                          <p className="text-xs font-bold text-foreground">
                            Kelas {classMap.get(item.classId)?.name || '-'}
                            {item._kind === 'teaching'
                              ? ` • ${subjectMap.get(item.subjectId)?.name || '-'}`
                              : ' • Pendampingan Wali Kelas'}
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-foreground/90 leading-relaxed">
                        {item._kind === 'teaching' ? item.topic : item.classCondition}
                      </p>

                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-mono tabular-nums">
                        <span>H:{item.attendanceSummary?.hadir ?? 0}</span>
                        <span>S:{item.attendanceSummary?.sakit ?? 0}</span>
                        <span>I:{item.attendanceSummary?.izin ?? 0}</span>
                        <span>A:{item.attendanceSummary?.alpa ?? 0}</span>
                        {item.learningOutcome && <span className="font-sans">• {item.learningOutcome}</span>}
                      </div>

                      {item.supervisionNote && (
                        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                          <strong>Catatan Pembinaan:</strong> {item.supervisionNote}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (item._kind === 'teaching') {
                              openEditTeachingJournal(item)
                            } else {
                              setSelectedDate(item.journalDate)
                              setSelectedHomeroomClassId(item.classId)
                              setActiveTab('homeroom')
                            }
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleDeleteJournal(item._kind, item)}
                        >
                          Hapus
                        </Button>
                      </div>
                    </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===== SHEET INPUT JURNAL MAPEL ===== */}
      {subjectFormOpen && (() => {
        const mobileColumn =
          typeof document !== 'undefined' ? document.querySelector('.sp-mobile-column') : null
        const backdropCls = mobileColumn
          ? 'absolute inset-0 z-[60]'
          : 'fixed inset-0 z-[60]'
        const sheetNode = (
          <div
            className={`${backdropCls} bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4`}
            onClick={() => setSubjectFormOpen(false)}
          >
            <div
              className="w-full max-w-lg max-h-[84dvh] overflow-y-auto overscroll-contain rounded-2xl bg-card border border-border p-4 pb-6 space-y-3 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between gap-2 sticky top-0 bg-card pb-2.5 border-b border-border z-10">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  {subjectForm.id ? (subjectLocked ? 'Detail Jurnal Mapel' : 'Edit Jurnal Mapel') : 'Isi Jurnal Mengajar'}
                </h3>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {subjectForm.journalDate} {subjectForm.timeSlot ? `• ${subjectForm.timeSlot}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubjectFormOpen(false)}
                className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-foreground"
                aria-label="Tutup form"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            {subjectLocked && (
              <div className="rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3 text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
                <Icon name="lock" className="text-[16px] shrink-0" />
                <span>Jurnal ini sudah diverifikasi Kepala Sekolah dan tidak dapat diubah lagi.</span>
              </div>
            )}

            {subjectForm.supervisionNote && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 text-xs">
                <p className="font-semibold text-amber-800 dark:text-amber-200">Catatan Kepala Sekolah:</p>
                <p className="text-amber-700 dark:text-amber-300 mt-0.5">{subjectForm.supervisionNote}</p>
              </div>
            )}

            <form onSubmit={handleSaveSubjectJournal} className="space-y-3">
              <div className="grid grid-cols-1 gap-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Kelas</label>
                  <Select
                    disabled={Boolean(subjectForm.scheduleId) || subjectLocked}
                    value={subjectForm.classId}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, classId: e.target.value }))}
                    className="mt-1"
                  >
                    <option value="">Pilih Kelas</option>
                    {unitClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Mata Pelajaran</label>
                  <Select
                    disabled={Boolean(subjectForm.scheduleId) || subjectLocked}
                    value={subjectForm.subjectId}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, subjectId: e.target.value }))}
                    className="mt-1"
                  >
                    <option value="">Pilih Mapel</option>
                    {unitSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div className="min-w-0">
                  <label htmlFor="journal-date" className="text-[11px] font-semibold text-muted-foreground">Tanggal</label>
                  <Input
                    id="journal-date"
                    type="date"
                    disabled={Boolean(subjectForm.id) || subjectLocked}
                    value={subjectForm.journalDate}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, journalDate: e.target.value }))}
                    className="mt-1 w-full"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="journal-timeslot" className="text-[11px] font-semibold text-muted-foreground">Jam Ke / Waktu</label>
                  <Input
                    id="journal-timeslot"
                    disabled={subjectLocked}
                    value={subjectForm.timeSlot || ''}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, timeSlot: e.target.value }))}
                    placeholder="Contoh: Jam ke-1–2 atau 07:30 - 09:00"
                    className="mt-1 w-full"
                  />
                  {!subjectLocked && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(() => {
                        const sch = subjectForm.scheduleId ? schedules.find((s) => s.id === subjectForm.scheduleId) : null
                        const chips = [
                          ...(sch ? [{ label: 'Sesuai Jadwal', value: `${sch.startTime} - ${sch.endTime}` }] : []),
                          { label: 'Jam 1–2', value: 'Jam ke-1–2' },
                          { label: 'Jam 3–4', value: 'Jam ke-3–4' },
                          { label: 'Jam 5–6', value: 'Jam ke-5–6' },
                          { label: 'Jam 7–8', value: 'Jam ke-7–8' },
                        ]
                        return chips.map((c) => (
                          <button
                            key={c.label}
                            type="button"
                            onClick={() => setSubjectForm((p) => ({ ...p, timeSlot: c.value }))}
                            className={`min-h-[44px] px-3 rounded-full border text-[11px] font-semibold cursor-pointer active:scale-[0.98] ${
                              subjectForm.timeSlot === c.value
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-background text-muted-foreground border-border'
                            }`}
                          >
                            {c.label}
                          </button>
                        ))
                      })()}
                    </div>
                  )}
                </div>
              </div>

              {!subjectForm.scheduleId && (
                <Card className="bg-purple-50/70 dark:bg-purple-900/20 border-purple-200 dark:border-purple-800 p-3 space-y-2 shadow-none">
                  <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={subjectLocked}
                      checked={Boolean(subjectForm.isSubstitute)}
                      onChange={(e) => setSubjectForm((p) => ({ ...p, isSubstitute: e.target.checked }))}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>Sebagai Guru Pengganti (Inval)</span>
                  </label>
                  {subjectForm.isSubstitute && (
                    <div>
                      <label className="text-[11px] font-semibold text-muted-foreground">Guru yang Digantikan</label>
                      <Select
                        disabled={subjectLocked}
                        value={subjectForm.replacedTeacherId || ''}
                        onChange={(e) => setSubjectForm((p) => ({ ...p, replacedTeacherId: e.target.value }))}
                        className="mt-1"
                      >
                        <option value="">-- Pilih Guru --</option>
                        {peerTeachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.niy})
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}
                </Card>
              )}

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Status Pelaksanaan</label>
                <div className="grid grid-cols-3 gap-1.5 mt-1">
                  {JOURNAL_EXECUTION_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={subjectLocked}
                      onClick={() => setSubjectForm((p) => ({ ...p, executionStatus: st }))}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold leading-tight transition-colors active:scale-[0.98] ${
                        subjectForm.executionStatus === st
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-foreground">
                  {subjectForm.executionStatus === 'Terlaksana'
                    ? 'Materi Pokok / Topik Pembelajaran'
                    : 'Alasan / Instruksi Penugasan Mandiri'}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <Input
                  required
                  disabled={subjectLocked}
                  value={subjectForm.topic || ''}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, topic: e.target.value }))}
                  placeholder={
                    subjectForm.executionStatus === 'Terlaksana'
                      ? 'Contoh: Pecahan Senilai & Penyederhanaan'
                      : 'Contoh: Siswa mengerjakan LKS halaman 24'
                  }
                  className="mt-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-foreground">Kegiatan &amp; Metode Pembelajaran</label>
                <Textarea
                  rows={2}
                  disabled={subjectLocked}
                  value={subjectForm.activitiesMethods || ''}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, activitiesMethods: e.target.value }))}
                  placeholder="Misal: Diskusi kelompok, praktik alat peraga, evaluasi formatif…"
                  className="mt-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">
                  Ketercapaian Tujuan Pembelajaran
                </label>
                <div className="grid grid-cols-3 gap-1.5 mt-1">
                  {JOURNAL_LEARNING_OUTCOMES.map((out) => (
                    <button
                      key={out}
                      type="button"
                      disabled={subjectLocked}
                      onClick={() => setSubjectForm((p) => ({ ...p, learningOutcome: out }))}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold transition-colors active:scale-[0.98] ${
                        subjectForm.learningOutcome === out
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-background text-muted-foreground border-border'
                      }`}
                    >
                      {out}
                    </button>
                  ))}
                </div>
              </div>

              {subjectStudents.length > 0 ? (
                <div className="rounded-xl bg-muted/50 border border-border p-3 space-y-2">
                  <span className="text-xs font-semibold text-foreground">Kehadiran Siswa</span>
                  <JournalAttendanceEditor
                    students={subjectStudents}
                    draft={subjectAttDraft}
                    onChange={(next) => {
                      setSubjectAttDraft(next)
                      setSubjectAttDirty(true)
                    }}
                    sourceKind={subjectResolved.kind}
                    disabled={subjectLocked}
                    hasExistingRecords={subjectResolved.kind !== 'none'}
                  />
                </div>
              ) : (
              <div className="rounded-xl bg-muted/50 border border-border p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Ringkasan Kehadiran Siswa</span>
                  {subjectForm.attendanceSummary?.isAttendanceComplete ? (
                    <Badge variant="success">Otomatis</Badge>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSubjectFormOpen(false)
                        const qs = new URLSearchParams({
                          mode: 'subject',
                          date: subjectForm.journalDate || selectedDate,
                          classId: subjectForm.classId || '',
                          scheduleId: subjectForm.scheduleId || '',
                        })
                        navigate(`/mobile/kehadiran-siswa?${qs.toString()}`)
                      }}
                    >
                      Isi Kehadiran
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { k: 'hadir', label: 'Hadir', cls: 'text-emerald-700' },
                    { k: 'sakit', label: 'Sakit', cls: 'text-amber-700' },
                    { k: 'izin', label: 'Izin', cls: 'text-blue-700' },
                    { k: 'alpa', label: 'Alpa', cls: 'text-red-700' },
                  ].map((col) => (
                    <div key={col.k} className="rounded-xl bg-background border border-border p-2">
                      <p className="text-[10px] text-muted-foreground">{col.label}</p>
                      {subjectForm.attendanceSummary?.isAttendanceComplete || subjectLocked ? (
                        <p className={`text-sm font-bold tabular-nums ${col.cls}`}>
                          {subjectForm.attendanceSummary?.[col.k] ?? 0}
                        </p>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          value={subjectForm.attendanceSummary?.[col.k] ?? 0}
                          onChange={(e) =>
                            setSubjectForm((prev) => ({
                              ...prev,
                              attendanceSummary: {
                                ...(prev.attendanceSummary || {}),
                                [col.k]: Number(e.target.value || 0),
                                source: 'manual',
                                isAttendanceComplete: false,
                              },
                            }))
                          }
                          className={`w-full text-center text-sm font-bold tabular-nums bg-transparent outline-none ${col.cls}`}
                        />
                      )}
                    </div>
                  ))}
                </div>
                {!subjectForm.attendanceSummary?.isAttendanceComplete && (
                  <p className="text-[10.5px] text-amber-700 dark:text-amber-300 leading-relaxed">
                    Absensi detail belum diisi. Isi angka sementara di atas atau klik Isi Kehadiran.
                  </p>
                )}
              </div>
              )}

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">
                  Catatan / Kendala / Tindak Lanjut (Opsional)
                </label>
                <Textarea
                  rows={2}
                  disabled={subjectLocked}
                  value={subjectForm.notesObstacles || ''}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, notesObstacles: e.target.value }))}
                  placeholder="Misal: Siswa butuh penguatan perkalian…"
                  className="mt-1"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    Foto Dokumentasi (Maks. 2, &lt; 300 KB)
                  </span>
                  {!subjectLocked && (subjectForm.photoUrls || []).length < 2 && (
                    <label className="px-3 py-1.5 rounded-xl bg-muted text-xs font-semibold text-foreground cursor-pointer inline-flex items-center gap-1.5">
                      <Icon name="add_a_photo" className="text-[14px]" />
                      {uploadingPhoto ? 'Mengompres…' : 'Tambah Foto'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        disabled={uploadingPhoto}
                        onChange={(e) => handlePhotoUpload(e.target.files, 'teaching')}
                      />
                    </label>
                  )}
                </div>
                {(subjectForm.photoUrls || []).length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {subjectForm.photoUrls.map((p) => (
                      <div
                        key={p.id}
                        className="relative rounded-xl overflow-hidden outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 bg-muted"
                      >
                        <img src={p.url} alt={p.name || 'Foto dokumentasi kelas'} className="w-full h-24 object-cover" />
                        <div className="px-2 py-1 flex items-center justify-between text-[10px] bg-background/95">
                          <span className="tabular-nums">{Math.round((p.size || 0) / 1024)} KB</span>
                          {!subjectLocked && (
                            <button
                              type="button"
                              onClick={() => removePhoto(p.id, 'teaching')}
                              className="px-2 py-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!subjectLocked && (
                <div className="flex items-center gap-2 pt-2">
                  <Button variant="outline" onClick={() => setSubjectFormOpen(false)} className="flex-1">
                    Batal
                  </Button>
                  <Button type="submit" className="flex-[2] font-bold">
                    {subjectForm.id ? 'Simpan Perubahan' : 'Simpan Jurnal'}
                  </Button>
                </div>
              )}
            </form>
            </div>
          </div>
        )
        if (typeof document === 'undefined') return sheetNode
        return createPortal(sheetNode, mobileColumn || document.body)
      })()}
    </div>
  )
}

export default MobileJurnalMengajarPage
