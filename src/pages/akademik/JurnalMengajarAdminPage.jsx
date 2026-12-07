import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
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
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ROLE_KEPALA_SEKOLAH,
  selectCurrentUser,
  selectCurrentUserRole,
  selectActiveUnitLabel,
  selectScopedClasses,
  selectScopedSubjects,
  selectScopedStaff,
  selectScopedSchedules,
  selectScopedTeachingJournals,
  selectScopedHomeroomJournals,
  selectUnfilledSchedulesForDate,
  selectMonthlyJournalCompliance,
  selectSelfStaff,
  selectTeacherJournalMode,
} from '../../store/simPresStore.jsx'
import {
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
  const unitLabel = selectActiveUnitLabel(state)
  const selfStaff = selectSelfStaff(state)
  const selfMode = selectTeacherJournalMode(state)

  // Sesuai sifat modul: Jurnal Mengajar adalah laporan mengajar guru (tanpa persetujuan/menunggu).
  // Kepala Sekolah & Superadmin dapat menambahkan catatan pembinaan opsional.
  const canWriteNote = currentRole === ROLE_SUPERADMIN || currentRole === ROLE_KEPALA_SEKOLAH

  const classes = selectScopedClasses(state)
  const subjects = selectScopedSubjects(state)
  const scopedStaff = selectScopedStaff(state)
  const scopedSchedules = selectScopedSchedules(state)
  const teachingJournals = selectScopedTeachingJournals(state)
  const homeroomJournals = selectScopedHomeroomJournals(state)

  const today = useMemo(() => new Date().toISOString().slice(0, 10), [])
  const currentMonth = useMemo(() => today.slice(0, 7), [today])

  const [activeView, setActiveView] = useState('journals') // 'journals' | 'unfilled' | 'compliance'
  const [monitorDate, setMonitorDate] = useState(today)
  const [complianceMonth, setComplianceMonth] = useState(currentMonth)

  // Filters
  const [showFilters, setShowFilters] = useState(!compactMobile)
  const [filterKind, setFilterKind] = useState('all')
  const [filterTeacherId, setFilterTeacherId] = useState('all')
  const [filterClassId, setFilterClassId] = useState('all')
  const [filterSubjectId, setFilterSubjectId] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  // Detail modal
  const [detailItem, setDetailItem] = useState(null)
  const [modalNote, setModalNote] = useState('')
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'excel' | 'word' | 'pdf'

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])
  const staffMap = useMemo(() => new Map((state.staff || []).map((s) => [s.id, s])), [state.staff])
  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])

  const unfilledToday = useMemo(
    () => selectUnfilledSchedulesForDate(state, monitorDate),
    [state, monitorDate],
  )

  const complianceRows = useMemo(
    () => selectMonthlyJournalCompliance(state, complianceMonth),
    [state, complianceMonth],
  )

  const kpi = useMemo(() => {
    const dow = new Date(`${monitorDate}T00:00:00`).getDay()
    const todaySchedules = scopedSchedules.filter((s) => Number(s.dayOfWeek) === dow)
    const expectedTeacherIds = new Set(todaySchedules.map((s) => String(s.teacherId)))
    const tToday = teachingJournals.filter((j) => j.journalDate === monitorDate)
    const hToday = homeroomJournals.filter((h) => h.journalDate === monitorDate)
    const submittedTeacherIds = new Set([
      ...tToday.map((j) => String(j.teacherId)),
      ...hToday.map((h) => String(h.homeroomTeacherId)),
    ])
    const matchedSubmitted = Array.from(expectedTeacherIds).filter((id) => submittedTeacherIds.has(id)).length
    const compliancePct =
      expectedTeacherIds.size > 0
        ? Math.round((matchedSubmitted / expectedTeacherIds.size) * 100)
        : tToday.length + hToday.length > 0
          ? 100
          : 0
    return {
      compliancePct,
      expectedTeachers: expectedTeacherIds.size,
      submittedTeachers: matchedSubmitted,
      journalsToday: tToday.length + hToday.length,
      totalReports: teachingJournals.length + homeroomJournals.length,
      unfilledCount: unfilledToday.length,
    }
  }, [monitorDate, scopedSchedules, teachingJournals, homeroomJournals, unfilledToday.length])

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (filterKind !== 'all') count++
    if (filterTeacherId !== 'all') count++
    if (filterClassId !== 'all') count++
    if (filterSubjectId !== 'all') count++
    if (dateFrom) count++
    if (dateTo) count++
    return count
  }, [filterKind, filterTeacherId, filterClassId, filterSubjectId, dateFrom, dateTo])

  const resetFilters = () => {
    setFilterKind('all')
    setFilterTeacherId('all')
    setFilterClassId('all')
    setFilterSubjectId('all')
    setDateFrom('')
    setDateTo('')
    setSearchQuery('')
  }

  const filteredJournals = useMemo(() => {
    const merged = []
    if (filterKind === 'all' || filterKind === 'teaching') {
      teachingJournals.forEach((j) =>
        merged.push({
          ...j,
          _kind: 'teaching',
          _teacherId: j.teacherId,
          _teacherName: j.teacherName,
          _summaryText: j.topic,
        }),
      )
    }
    if (filterKind === 'all' || filterKind === 'homeroom') {
      homeroomJournals.forEach((h) =>
        merged.push({
          ...h,
          _kind: 'homeroom',
          _teacherId: h.homeroomTeacherId,
          _teacherName: h.homeroomTeacherName,
          _summaryText: h.classCondition,
        }),
      )
    }
    const q = searchQuery.trim().toLowerCase()
    return merged
      .filter((row) => {
        if (filterTeacherId !== 'all' && String(row._teacherId) !== String(filterTeacherId)) return false
        if (filterClassId !== 'all' && row.classId !== filterClassId) return false
        if (filterSubjectId !== 'all') {
          if (row._kind !== 'teaching' || row.subjectId !== filterSubjectId) return false
        }
        if (dateFrom && row.journalDate < dateFrom) return false
        if (dateTo && row.journalDate > dateTo) return false
        if (q) {
          const hay = [
            row._teacherName,
            classMap.get(row.classId)?.name,
            subjectMap.get(row.subjectId)?.name,
            row._summaryText,
            row.notesObstacles,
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
    filterKind,
    filterTeacherId,
    filterClassId,
    filterSubjectId,
    dateFrom,
    dateTo,
    searchQuery,
    classMap,
    subjectMap,
  ])

  const rowKey = (item) => `${item._kind}:${item.id}`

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

  const handleExportExcel = () => {
    const tList = teachingJournals.filter((j) =>
      complianceMonth ? String(j.journalDate || '').startsWith(complianceMonth) : true,
    )
    const hList = homeroomJournals.filter((h) =>
      complianceMonth ? String(h.journalDate || '').startsWith(complianceMonth) : true,
    )
    if (tList.length === 0 && hList.length === 0 && complianceRows.length === 0) {
      toast.error('Tidak ada data jurnal pada bulan terpilih')
      return
    }
    exportSchoolJournalExcel({
      teachingJournals: tList,
      homeroomJournals: hList,
      complianceRows,
      classMap,
      subjectMap,
      yearMonth: complianceMonth || currentMonth,
    })
    toast.success('Rekap Excel Jurnal Sekolah diunduh')
  }

  const buildSchoolExportPayload = () => {
    const tList = teachingJournals.filter((j) =>
      complianceMonth ? String(j.journalDate || '').startsWith(complianceMonth) : true,
    )
    const hList = homeroomJournals.filter((h) =>
      complianceMonth ? String(h.journalDate || '').startsWith(complianceMonth) : true,
    )
    const activeUnitId = state.selectedUnitId !== 'all' ? state.selectedUnitId : (selfStaff?.unitId || 'all')
    const activeUnitObj = activeUnitId !== 'all' ? unitMap.get(activeUnitId) : null
    return {
      unitLabel,
      unitId: activeUnitId,
      unitObj: activeUnitObj,
      settings: state.settings,
      yearMonth: complianceMonth || currentMonth,
      complianceRows,
      teachingJournals: tList,
      homeroomJournals: hList,
      classMap,
      subjectMap,
      principalName: activeUnitObj?.kepalaSekolah || '',
    }
  }

  const handleExportPdf = () => {
    const payload = buildSchoolExportPayload()
    if (payload.complianceRows.length === 0 && payload.teachingJournals.length === 0 && payload.homeroomJournals.length === 0) {
      toast.error('Tidak ada data jurnal pada bulan terpilih untuk dicetak')
      return
    }
    exportSchoolCompliancePdf(payload)
    toast.success('Rekap PDF Jurnal Sekolah diunduh (Landscape)')
  }

  const handleExportWord = () => {
    const payload = buildSchoolExportPayload()
    if (payload.complianceRows.length === 0 && payload.teachingJournals.length === 0 && payload.homeroomJournals.length === 0) {
      toast.error('Tidak ada data jurnal pada bulan terpilih untuk diunduh')
      return
    }
    exportSchoolComplianceWord(payload)
    toast.success('Rekap Word Jurnal Sekolah diunduh (Landscape)')
  }

  const toggleSchoolPreview = (fmt) => {
    const payload = buildSchoolExportPayload()
    if (payload.complianceRows.length === 0 && payload.teachingJournals.length === 0 && payload.homeroomJournals.length === 0) {
      toast.error('Tidak ada data jurnal pada bulan terpilih untuk dipratinjau')
      return
    }
    setPreviewFormat((prev) => (prev === fmt ? null : fmt))
  }

  const schoolPreviewHtml = useMemo(() => {
    if (previewFormat !== 'word' && previewFormat !== 'pdf') return ''
    return buildSchoolComplianceWordHtml(buildSchoolExportPayload())
  }, [previewFormat, complianceMonth, complianceRows, teachingJournals, homeroomJournals, unitLabel, state.selectedUnitId, selfStaff?.unitId, state.settings, classMap, subjectMap])

  const schoolPreviewExcelSheets = useMemo(() => {
    if (previewFormat !== 'excel') return []
    const p = buildSchoolExportPayload()
    return buildSchoolJournalExcelSheets({
      teachingJournals: p.teachingJournals,
      homeroomJournals: p.homeroomJournals,
      complianceRows: p.complianceRows,
      classMap,
      subjectMap,
    })
  }, [previewFormat, complianceMonth, complianceRows, teachingJournals, homeroomJournals, classMap, subjectMap])

  const handleConfirmSchoolDownload = () => {
    if (previewFormat === 'excel') handleExportExcel()
    else if (previewFormat === 'word') handleExportWord()
    else if (previewFormat === 'pdf') handleExportPdf()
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
                Jurnal Mengajar Guru
              </h1>
              <span className="font-label-sm text-[11.5px] text-muted-foreground truncate">
                {unitLabel} • Laporan Mengajar Guru
              </span>
            </div>
            {currentRole === ROLE_KEPALA_SEKOLAH && selfMode.mode !== 'none' && (
              <Button size="sm" onClick={() => navigate('/mobile/jurnal-mengajar')} className="shrink-0">
                <Icon name="edit_note" className="text-[15px]" />
                Isi Jurnal
              </Button>
            )}
          </div>

          {/* Bar Aksi Pilih Format (biru hanya pada tombol yang diklik, lalu pratinjau di layar) */}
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
              <span>Jurnal Mengajar & Supervisi</span>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-white font-semibold">{unitLabel}</span>
            </div>
            <h1 className="text-xl font-bold mt-1 tracking-tight">Monitoring &amp; Rekap Jurnal Mengajar</h1>
            <p className="text-xs text-white/85 mt-1 max-w-2xl">
              Pantau kepatuhan pengisian laporan mengajar guru, tinjau catatan kelas, serta ekspor rekap bulanan sekolah.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {currentRole === ROLE_KEPALA_SEKOLAH && selfMode.mode !== 'none' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/mobile/jurnal-mengajar')}
                className="bg-white/15 text-white hover:bg-white/25 border-0"
              >
                Isi Jurnal Saya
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

      <div className={compactMobile ? 'px-4 space-y-4' : 'space-y-5'}>
        {previewFormat && (
          <DocumentPreviewPanel
            format={previewFormat}
            orientation="landscape"
            previewHtml={schoolPreviewHtml}
            excelSheets={schoolPreviewExcelSheets}
            fileNameLabel={`${unitLabel} • ${complianceMonth || currentMonth}`}
            onDownload={handleConfirmSchoolDownload}
            onClose={() => setPreviewFormat(null)}
          />
        )}

        {/* Kontrol Tanggal Referensi + KPI */}
        <div className="space-y-2.5">
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground">Tanggal Pemantauan</p>
              <p className="text-[11px] text-muted-foreground">Ringkasan harian &amp; jadwal belum terisi</p>
            </div>
            <Input
              type="date"
              value={monitorDate}
              onChange={(e) => setMonitorDate(e.target.value)}
              aria-label="Tanggal pemantauan"
              className="w-full min-[360px]:w-[156px] shrink-0"
            />
          </Card>

          {/* KPI Grid: 2x2 di compactMobile (tidak pernah terjepit 4 kolom!) */}
          <div className={compactMobile ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-2 lg:grid-cols-4 gap-3'}>
            <Card className="p-3.5 flex flex-col justify-between gap-1">
              <span className="text-[11px] font-medium text-muted-foreground">Kepatuhan Hari Ini</span>
              <span className="text-2xl font-bold text-[#323d8f] dark:text-blue-300 tabular-nums leading-tight">
                {kpi.compliancePct}%
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {kpi.submittedTeachers} dari {kpi.expectedTeachers} guru terjadwal
              </span>
            </Card>

            <Card className="p-3.5 flex flex-col justify-between gap-1">
              <span className="text-[11px] font-medium text-muted-foreground">Jurnal Masuk</span>
              <span className="text-2xl font-bold text-foreground tabular-nums leading-tight">
                {kpi.journalsToday}
              </span>
              <span className="text-[11px] text-muted-foreground">Mapel &amp; Wali Kelas</span>
            </Card>

            <Card className="p-3.5 flex flex-col justify-between gap-1">
              <span className="text-[11px] font-medium text-muted-foreground">Total Laporan</span>
              <span className="text-2xl font-bold text-foreground tabular-nums leading-tight">
                {kpi.totalReports}
              </span>
              <span className="text-[11px] text-muted-foreground">Seluruh jurnal tercatat</span>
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
              <span className="text-[11px] text-primary font-medium">Ketuk lihat jadwal →</span>
            </Card>
          </div>
        </div>

        {/* Tab Switcher (Shadcn Tabs) */}
        <TabsList>
          <TabsTrigger active={activeView === 'journals'} onClick={() => setActiveView('journals')}>
            <span>Jurnal</span>
            <span className="opacity-80 tabular-nums">({filteredJournals.length})</span>
          </TabsTrigger>
          <TabsTrigger active={activeView === 'unfilled'} onClick={() => setActiveView('unfilled')}>
            <span>Belum Isi</span>
            <span className="opacity-80 tabular-nums">({unfilledToday.length})</span>
          </TabsTrigger>
          <TabsTrigger active={activeView === 'compliance'} onClick={() => setActiveView('compliance')}>
            <span>Kepatuhan</span>
            <span className="opacity-80 tabular-nums">({complianceRows.length})</span>
          </TabsTrigger>
        </TabsList>

        {/* ===== VIEW 1: DAFTAR JURNAL ===== */}
        {activeView === 'journals' && (
          <div className="space-y-3">
            {/* Search & Toggle Filter */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[16px]" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari guru, materi, kelas…"
                  className="pl-10 rounded-full"
                />
              </div>
              <Button
                variant={showFilters || activeFilterCount > 0 ? 'default' : 'outline'}
                size="sm"
                onClick={() => setShowFilters((v) => !v)}
                className="h-10 sm:h-9 rounded-full shrink-0 px-3.5"
              >
                <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                <Icon name={showFilters ? 'expand_less' : 'expand_more'} className="text-[16px]" />
              </Button>
            </div>

            {showFilters && (
              <Card className="p-4 space-y-2.5">
                <div className={compactMobile ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5'}>
                  <Select value={filterKind} onChange={(e) => setFilterKind(e.target.value)}>
                    <option value="all">Semua Jenis Jurnal</option>
                    <option value="teaching">Jurnal Mapel</option>
                    <option value="homeroom">Jurnal Wali Kelas</option>
                  </Select>
                  <Select value={filterTeacherId} onChange={(e) => setFilterTeacherId(e.target.value)}>
                    <option value="all">Semua Guru</option>
                    {scopedStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                  <Select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)}>
                    <option value="all">Semua Kelas</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name}
                      </option>
                    ))}
                  </Select>
                  <Select value={filterSubjectId} onChange={(e) => setFilterSubjectId(e.target.value)}>
                    <option value="all">Semua Mapel</option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </Select>
                  <div className={compactMobile ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-2.5 sm:col-span-2 lg:col-span-2'}>
                    <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} title="Dari tanggal" />
                    <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} title="Sampai tanggal" />
                  </div>
                </div>
                {activeFilterCount > 0 && (
                  <div className="flex justify-end">
                    <Button variant="ghost" size="sm" onClick={resetFilters}>
                      Reset Filter
                    </Button>
                  </div>
                )}
              </Card>
            )}

            {/* Mobile: Stacked Cards | Desktop: Clean Table */}
            {compactMobile ? (
              filteredJournals.length === 0 ? (
                <Card className="p-6 text-center text-xs text-muted-foreground">
                  Tidak ada data jurnal sesuai filter yang dipilih.
                </Card>
              ) : (
                <div className="space-y-2.5">
                  {filteredJournals.map((item) => {
                    const key = rowKey(item)
                    const cls = classMap.get(item.classId)?.name || '-'
                    const sub = item._kind === 'teaching' ? (subjectMap.get(item.subjectId)?.name || '-') : 'Wali Kelas'
                    const att = item.attendanceSummary || { hadir: 0, sakit: 0, izin: 0, alpa: 0 }

                    return (
                      <Card key={key} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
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
                              Kelas {cls} • {sub}
                            </p>
                          </div>

                          <Badge variant={item._kind === 'teaching' ? 'success' : 'default'} className="shrink-0">
                            {item._kind === 'teaching' ? (item.executionStatus || 'Terlaksana') : 'Wali Kelas'}
                          </Badge>
                        </div>

                        {item.isSubstitute && (
                          <Badge variant="purple">Inval: {item.replacedTeacherName || '-'}</Badge>
                        )}

                        <p className="text-xs text-foreground/90 leading-relaxed line-clamp-2">
                          {item._summaryText}
                        </p>

                        {item._kind === 'homeroom' && (item.studentNotes || []).length > 0 && (
                          <Badge variant="warning">{item.studentNotes.length} catatan khusus siswa</Badge>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                          <div className="inline-flex items-center gap-1.5 rounded-lg bg-muted/70 px-2.5 py-1 text-[11px] font-mono tabular-nums text-muted-foreground">
                            <span>H:{att.hadir}</span>
                            <span>S:{att.sakit}</span>
                            <span>I:{att.izin}</span>
                            <span>A:{att.alpa}</span>
                          </div>
                          <Button variant="outline" size="sm" onClick={() => openDetailModal(item)}>
                            Lihat Detail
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
                        <th className="p-3 text-left font-semibold">Tanggal</th>
                        <th className="p-3 text-left font-semibold">Guru</th>
                        <th className="p-3 text-left font-semibold">Jenis / Kelas</th>
                        <th className="p-3 text-left font-semibold">Ringkasan Materi / Kelas</th>
                        <th className="p-3 text-left font-semibold">H/S/I/A</th>
                        <th className="p-3 text-left font-semibold">Pelaksanaan</th>
                        <th className="p-3 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredJournals.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-muted-foreground">
                            Tidak ada data jurnal sesuai filter yang dipilih.
                          </td>
                        </tr>
                      ) : (
                        filteredJournals.map((item) => {
                          const key = rowKey(item)
                          const cls = classMap.get(item.classId)?.name || '-'
                          const sub = item._kind === 'teaching' ? (subjectMap.get(item.subjectId)?.name || '-') : 'Wali Kelas'
                          const att = item.attendanceSummary || { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
                          return (
                            <tr key={key} className="hover:bg-muted/30 transition-colors">
                              <td className="p-3 whitespace-nowrap font-medium text-foreground tabular-nums">
                                <div>{item.journalDate}</div>
                                {item.timeSlot && <div className="text-[10px] text-muted-foreground">{item.timeSlot}</div>}
                              </td>
                              <td className="p-3">
                                <div className="font-semibold text-foreground">{item._teacherName}</div>
                                {item.isSubstitute && (
                                  <Badge variant="purple" className="mt-1">
                                    Inval ({item.replacedTeacherName || '-'})
                                  </Badge>
                                )}
                              </td>
                              <td className="p-3">
                                <div className="font-semibold text-foreground">Kelas {cls}</div>
                                <div className="text-[11px] text-muted-foreground">{sub}</div>
                              </td>
                              <td className="p-3 max-w-[260px]">
                                <p className="text-foreground line-clamp-2">{item._summaryText}</p>
                                {item._kind === 'homeroom' && (item.studentNotes || []).length > 0 && (
                                  <Badge variant="warning" className="mt-1">
                                    {item.studentNotes.length} catatan siswa
                                  </Badge>
                                )}
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                <span className="font-mono text-[11px] tabular-nums">
                                  {att.hadir}/{att.sakit}/{att.izin}/{att.alpa}
                                </span>
                                <div className="text-[10px] text-muted-foreground">
                                  {att.isAttendanceComplete ? 'Otomatis' : 'Manual'}
                                </div>
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                <Badge variant={item._kind === 'teaching' ? 'success' : 'default'}>
                                  {item._kind === 'teaching' ? (item.executionStatus || 'Terlaksana') : 'Wali Kelas'}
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

        {/* ===== VIEW 2: JADWAL BELUM DIISI HARI INI ===== */}
        {activeView === 'unfilled' && (
          <Card className="overflow-hidden">
            <div className="p-4 border-b border-border flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Jadwal Belum Mengisi ({monitorDate})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Sesi aktif yang belum memiliki entri jurnal mengajar.
                </p>
              </div>
              <Input
                type="date"
                value={monitorDate}
                onChange={(e) => setMonitorDate(e.target.value)}
                className="w-[148px]"
              />
            </div>
            {unfilledToday.length === 0 ? (
              <div className="p-8 text-center text-xs text-emerald-700 font-semibold">
                Semua sesi mengajar terjadwal pada tanggal {monitorDate} sudah terisi atau bukan hari aktif mengajar.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {unfilledToday.map((sch) => {
                  const teacher = staffMap.get(sch.teacherId)
                  const cls = classMap.get(sch.classId)
                  const sub = subjectMap.get(sch.subjectId)
                  return (
                    <div key={sch.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {teacher?.name || sch.teacherNiy || 'Guru'} • {sub?.name || '-'}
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

        {/* ===== VIEW 3: REKAP KEPATUHAN BULANAN ===== */}
        {activeView === 'compliance' && (
          <div className="space-y-3">
            <Card className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-bold text-foreground">Kepatuhan Bulanan</h2>
                <p className="text-[11px] text-muted-foreground">Total laporan Mapel &amp; Wali Kelas tiap guru</p>
              </div>
              <Input
                type="month"
                value={complianceMonth}
                onChange={(e) => setComplianceMonth(e.target.value)}
                className="w-[155px]"
              />
            </Card>

            {compactMobile ? (
              complianceRows.length === 0 ? (
                <Card className="p-6 text-center text-xs text-muted-foreground">
                  Belum ada guru dengan jadwal atau jurnal pada bulan ini.
                </Card>
              ) : (
                <div className="space-y-2.5">
                  {complianceRows.map((row) => (
                    <Card key={row.staffId} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-[13px] font-bold text-foreground truncate">{row.name}</h3>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            NIY {row.niy} • {row.weeklySchedules} jadwal/mg
                          </p>
                        </div>
                        {row.isHomeroom && <Badge variant="default">Wali Kelas</Badge>}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-muted/60 p-2">
                          <p className="text-[10px] text-muted-foreground">Mapel</p>
                          <p className="text-sm font-bold text-foreground tabular-nums">{row.teachingCount}</p>
                        </div>
                        <div className="rounded-xl bg-muted/60 p-2">
                          <p className="text-[10px] text-muted-foreground">Wali Kelas</p>
                          <p className="text-sm font-bold text-foreground tabular-nums">{row.homeroomCount}</p>
                        </div>
                        <div className="rounded-xl bg-primary/10 p-2">
                          <p className="text-[10px] text-primary font-medium">Total</p>
                          <p className="text-sm font-bold text-primary tabular-nums">{row.totalJournals}</p>
                        </div>
                      </div>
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
                        <th className="p-3 text-left font-semibold">Nama Guru</th>
                        <th className="p-3 text-center font-semibold">Jadwal/Mg</th>
                        <th className="p-3 text-center font-semibold">Wali Kelas</th>
                        <th className="p-3 text-center font-semibold">Jurnal Mapel</th>
                        <th className="p-3 text-center font-semibold">Jurnal Wali</th>
                        <th className="p-3 text-center font-semibold">Total Laporan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {complianceRows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-muted-foreground">
                            Belum ada guru dengan jadwal atau jurnal pada bulan ini.
                          </td>
                        </tr>
                      ) : (
                        complianceRows.map((row) => (
                          <tr key={row.staffId} className="hover:bg-muted/30">
                            <td className="p-3">
                              <div className="font-semibold text-foreground">{row.name}</div>
                              <div className="text-[10px] text-muted-foreground tabular-nums">NIY {row.niy}</div>
                            </td>
                            <td className="p-3 text-center tabular-nums">{row.weeklySchedules}</td>
                            <td className="p-3 text-center">{row.isHomeroom ? 'Ya' : '-'}</td>
                            <td className="p-3 text-center font-semibold tabular-nums">{row.teachingCount}</td>
                            <td className="p-3 text-center font-semibold tabular-nums">{row.homeroomCount}</td>
                            <td className="p-3 text-center font-bold text-[#323d8f] dark:text-blue-300 tabular-nums">
                              {row.totalJournals}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}
      </div>

      {/* ===== MODAL DETAIL & VERIFIKASI ===== */}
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
                  <Badge variant="default">
                    {detailItem._kind === 'teaching' ? 'Jurnal Mata Pelajaran' : 'Jurnal Wali Kelas'}
                  </Badge>
                  {detailItem._kind === 'teaching' && (
                    <Badge variant="success">{detailItem.executionStatus || 'Terlaksana'}</Badge>
                  )}
                </div>
                <h3 className="text-base font-bold text-foreground mt-1.5">
                  {detailItem._teacherName} • Kelas {classMap.get(detailItem.classId)?.name || '-'}
                </h3>
                <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                  {detailItem.journalDate}
                  {detailItem._kind === 'teaching'
                    ? ` • ${subjectMap.get(detailItem.subjectId)?.name || '-'} (${detailItem.timeSlot || '-'})`
                    : ''}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setDetailItem(null)} className="shrink-0">
                Tutup
              </Button>
            </div>

            {detailItem._kind === 'teaching' ? (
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

            <div className="rounded-xl bg-muted/50 border border-border p-3 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">Ringkasan Kehadiran</span>
              <span className="font-mono font-bold tabular-nums">
                H:{detailItem.attendanceSummary?.hadir ?? 0} • S:{detailItem.attendanceSummary?.sakit ?? 0} • I:
                {detailItem.attendanceSummary?.izin ?? 0} • A:{detailItem.attendanceSummary?.alpa ?? 0} (
                {detailItem.attendanceSummary?.isAttendanceComplete ? 'Otomatis' : 'Manual'})
              </span>
            </div>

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
                  placeholder="Tulis apresiasi atau arahan pembinaan untuk guru…"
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
