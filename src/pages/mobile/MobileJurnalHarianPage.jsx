import { useMemo, useState } from 'react'
import { todayWibISO } from '../../utils/dateWib.js'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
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
  selectCurrentUser,
  selectCurrentUserRole,
  selectScopedStaffDailyJournals,
  ROLE_GURU,
} from '../../store/simPresStore.jsx'
import {
  DEFAULT_ACADEMIC_YEAR,
  STAFF_WORK_CATEGORIES,
  STAFF_WORK_STATUSES,
  STAFF_WORK_TIME_PRESETS,
} from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'
import {
  JOURNAL_PERIOD_OPTIONS,
  resolveJournalPeriodRange,
  compressJournalPhoto,
  uploadJournalPhoto,
  exportPersonalStaffJournalPdf,
  exportPersonalStaffJournalWord,
  buildPersonalStaffJournalWordHtml,
} from '../../services/journalService.js'

const STATUS_BADGE_VARIANT = {
  Selesai: 'success',
  'Dalam Proses': 'warning',
  Tertunda: 'destructive',
}

function emptyWorkForm(defaultDate, staff) {
  return {
    id: null,
    unitId: staff?.unitId || 'sd',
    journalDate: defaultDate,
    startTime: '07:10',
    endTime: '16:00',
    workCategory: STAFF_WORK_CATEGORIES[0],
    activityTitle: '',
    activityDetails: '',
    outputResult: '',
    workStatus: 'Selesai',
    notesObstacles: '',
    photoUrls: [],
    supervisionNote: '',
  }
}

function formatTanggalPendek(isoDate) {
  if (!isoDate) return '-'
  const dt = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(dt.getTime())) return isoDate
  return dt.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function MobileJurnalHarianPage() {
  const [searchParams] = useSearchParams()
  const { state, dispatch } = useSimPres()
  const staff = selectSelfStaff(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)

  const today = useMemo(() => todayWibISO(), [])
  const currentMonth = useMemo(() => today.slice(0, 7), [today])

  const initialTab = searchParams.get('tab') === 'history' ? 'history' : 'daily'
  const initialDate = searchParams.get('date') || today

  const [activeTab, setActiveTab] = useState(initialTab)
  const [selectedDate, setSelectedDate] = useState(initialDate)

  // Form Sheet Kegiatan Harian
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(() => emptyWorkForm(initialDate, staff))
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  // Filter Riwayat & Cetak
  const [historyPeriodType, setHistoryPeriodType] = useState('monthly')
  const [historyRefDate, setHistoryRefDate] = useState(today)
  const [historyMonth, setHistoryMonth] = useState(currentMonth)
  const [historyAcademicYear, setHistoryAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [historyCategory, setHistoryCategory] = useState('all')
  const [historyStatus, setHistoryStatus] = useState('all')
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'word' | 'pdf'

  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])

  const myEntries = useMemo(() => {
    const scoped = selectScopedStaffDailyJournals(state)
    const filtered = currentRole === ROLE_GURU
      ? scoped
      : staff
        ? scoped.filter((j) => j.staffId === staff.id || (staff.niy && j.staffNiy === staff.niy))
        : []
    return [...filtered].sort(
      (a, b) =>
        String(b.journalDate).localeCompare(String(a.journalDate)) ||
        String(b.startTime || '').localeCompare(String(a.startTime || '')),
    )
  }, [state, currentRole, staff])

  const entriesForDate = useMemo(
    () =>
      myEntries
        .filter((item) => item.journalDate === selectedDate)
        .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || ''))),
    [myEntries, selectedDate],
  )

  const dailyStats = useMemo(() => {
    const total = entriesForDate.length
    const selesai = entriesForDate.filter((i) => i.workStatus === 'Selesai').length
    const proses = entriesForDate.filter((i) => i.workStatus === 'Dalam Proses').length
    const tertunda = entriesForDate.filter((i) => i.workStatus === 'Tertunda').length
    return { total, selesai, proses, tertunda }
  }, [entriesForDate])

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
    return myEntries.filter((item) => {
      const d = String(item.journalDate || '').slice(0, 10)
      if (historyPeriodRange.startDate && d < historyPeriodRange.startDate) return false
      if (historyPeriodRange.endDate && d > historyPeriodRange.endDate) return false
      if (historyCategory !== 'all' && item.workCategory !== historyCategory) return false
      if (historyStatus !== 'all' && item.workStatus !== historyStatus) return false
      return true
    })
  }, [myEntries, historyPeriodRange, historyCategory, historyStatus])

  const openNewForm = () => {
    setForm(emptyWorkForm(selectedDate, staff))
    setFormOpen(true)
  }

  const openEditForm = (entry) => {
    setForm({
      ...entry,
      photoUrls: Array.isArray(entry.photoUrls) ? entry.photoUrls : [],
    })
    setFormOpen(true)
  }

  const handlePhotoUpload = async (files) => {
    const list = Array.from(files || [])
    if (list.length === 0) return
    const currentPhotos = form.photoUrls || []
    if (currentPhotos.length >= 2) {
      toast.error('Maksimal 2 foto dokumentasi per kegiatan')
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
      setForm((prev) => ({
        ...prev,
        photoUrls: [...(prev.photoUrls || []), ...uploaded].slice(0, 2),
      }))
      toast.success(`${uploaded.length} foto dikompresi (< 300 KB) & dilampirkan`)
    } catch (err) {
      toast.error(err?.message || 'Gagal memproses foto')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const removePhoto = (photoId) => {
    setForm((prev) => ({
      ...prev,
      photoUrls: (prev.photoUrls || []).filter((p) => p.id !== photoId),
    }))
  }

  const handleSave = (e) => {
    e.preventDefault()
    if (!staff) {
      toast.error('Profil pegawai belum terhubung')
      return
    }
    if (!form.journalDate) {
      toast.error('Tanggal wajib diisi')
      return
    }
    if (!String(form.activityTitle || '').trim()) {
      toast.error('Kegiatan / pekerjaan utama wajib diisi')
      return
    }

    const payload = {
      ...form,
      id: form.id || newRecordId('sdj'),
      unitId: staff.unitId || form.unitId || 'sd',
      staffId: staff.id,
      staffNiy: staff.niy || '',
      staffName: staff.name || currentUser?.name || 'Pegawai',
      staffPosition: staff.role || 'Pegawai',
      activityTitle: String(form.activityTitle || '').trim(),
      activityDetails: String(form.activityDetails || '').trim(),
      outputResult: String(form.outputResult || '').trim(),
      notesObstacles: String(form.notesObstacles || '').trim(),
    }

    if (form.id) {
      dispatch({ type: 'UPDATE_STAFF_DAILY_JOURNAL', payload })
      toast.success('Jurnal harian diperbarui')
    } else {
      dispatch({ type: 'ADD_STAFF_DAILY_JOURNAL', payload })
      toast.success('Kegiatan kerja berhasil dicatat')
    }
    setSelectedDate(payload.journalDate)
    setFormOpen(false)
  }

  const handleDelete = (entry) => {
    dispatch({ type: 'DELETE_STAFF_DAILY_JOURNAL', payload: entry.id })
    toast.success('Catatan jurnal harian dihapus')
  }

  const personalExportPayload = useMemo(() => {
    const unitObj = unitMap.get(staff?.unitId || 'sd')
    return {
      staffName: staff?.name || currentUser?.name || 'Pegawai',
      staffNiy: staff?.niy || currentUser?.niy || '-',
      staffPosition: staff?.role || 'Pegawai',
      unitId: staff?.unitId || 'sd',
      unitObj,
      settings: state.settings,
      unitName: unitObj?.nama || unitObj?.name || 'SDIT Attin Sumbar',
      principalName: unitObj?.kepalaSekolah || '',
      yearMonth: historyMonth || currentMonth,
      periodLabel: historyPeriodRange.label,
      staffDailyJournals: filteredHistory,
    }
  }, [filteredHistory, historyPeriodRange, historyMonth, currentMonth, unitMap, staff, currentUser, state.settings])

  const togglePersonalPreview = (fmt) => {
    if (filteredHistory.length === 0) {
      toast.error('Belum ada catatan jurnal pada filter terpilih untuk dipratinjau')
      return
    }
    setPreviewFormat((prev) => (prev === fmt ? null : fmt))
  }

  const personalPreviewHtml = useMemo(() => {
    if (!previewFormat) return ''
    return buildPersonalStaffJournalWordHtml(personalExportPayload)
  }, [previewFormat, personalExportPayload])

  const handleConfirmPersonalDownload = () => {
    if (previewFormat === 'word') {
      exportPersonalStaffJournalWord(personalExportPayload)
      toast.success('Word Jurnal Harian Pegawai berhasil diunduh (Landscape)')
    } else if (previewFormat === 'pdf') {
      exportPersonalStaffJournalPdf(personalExportPayload)
      toast.success('PDF Jurnal Harian Pegawai berhasil diunduh (Landscape)')
    }
  }

  const positionLabel = staff?.role || 'Pegawai'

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
              Jurnal Harian
            </h1>
            <span className="font-label-sm text-[11.5px] text-muted-foreground truncate">
              {staff?.name || currentUser?.name || 'Pegawai'}
            </span>
          </div>
          <Badge variant="default" className="shrink-0">
            {positionLabel}
          </Badge>
        </div>
      </section>

      <div className="px-4 space-y-4">
        {/* Tab Switcher */}
        <TabsList>
          <TabsTrigger active={activeTab === 'daily'} onClick={() => setActiveTab('daily')}>
            Isi Jurnal ({entriesForDate.length})
          </TabsTrigger>
          <TabsTrigger active={activeTab === 'history'} onClick={() => setActiveTab('history')}>
            Riwayat ({myEntries.length})
          </TabsTrigger>
        </TabsList>

        {/* ===== TAB 1: CATATAN KERJA HARIAN ===== */}
        {activeTab === 'daily' && (
          <div className="space-y-3">
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-foreground">Catatan Kerja Harian</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {formatTanggalPendek(selectedDate)}
                  </p>
                </div>
                <Input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Pilih tanggal jurnal harian"
                  className="w-full min-[360px]:w-[152px] shrink-0"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-muted/60 border border-border/60 p-2.5">
                  <p className="text-[10.5px] text-muted-foreground font-medium">Kegiatan</p>
                  <p className="text-lg font-bold text-foreground tabular-nums leading-tight">{dailyStats.total}</p>
                </div>
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-2.5">
                  <p className="text-[10.5px] text-emerald-700 dark:text-emerald-300 font-medium">Selesai</p>
                  <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums leading-tight">{dailyStats.selesai}</p>
                </div>
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-2.5">
                  <p className="text-[10.5px] text-amber-700 dark:text-amber-300 font-medium">Proses/Tunda</p>
                  <p className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums leading-tight">
                    {dailyStats.proses + dailyStats.tertunda}
                  </p>
                </div>
              </div>

              <Button onClick={openNewForm} className="w-full font-bold">
                <Icon name="add_task" className="text-[18px]" />
                Tambah Kegiatan Kerja
              </Button>
            </Card>

            {entriesForDate.length === 0 ? (
              <Card className="p-6 text-center space-y-2">
                <div className="w-11 h-11 rounded-full bg-primary/10 mx-auto flex items-center justify-center text-primary">
                  <Icon name="assignment" className="text-[22px]" />
                </div>
                <p className="text-xs font-bold text-foreground">
                  Belum ada kegiatan tercatat pada tanggal ini
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Catat tugas harian seperti pelayanan administrasi, input data sekolah, pengarsipan, atau koordinasi kerja Anda. Anda dapat menambahkan lebih dari satu kegiatan per hari.
                </p>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {entriesForDate.map((entry) => (
                  <Card key={entry.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary tabular-nums">
                            <Icon name="schedule" className="text-[13px]" />
                            {entry.startTime || '07:10'} - {entry.endTime || '16:00'}
                          </span>
                          <Badge variant={STATUS_BADGE_VARIANT[entry.workStatus] || 'default'}>
                            {entry.workStatus || 'Selesai'}
                          </Badge>
                        </div>
                        <Badge variant="secondary" className="text-[10px]">
                          {entry.workCategory || 'Lainnya'}
                        </Badge>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="text-[13.5px] font-bold text-foreground leading-snug">
                        {entry.activityTitle}
                      </p>
                      {entry.activityDetails && (
                        <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
                          {entry.activityDetails}
                        </p>
                      )}
                    </div>

                    {entry.outputResult && (
                      <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/20 px-3 py-2 text-[11.5px]">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">Hasil / Output: </span>
                        <span className="text-foreground/90">{entry.outputResult}</span>
                      </div>
                    )}

                    {entry.notesObstacles && (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                        <strong>Kendala / Tindak Lanjut:</strong> {entry.notesObstacles}
                      </div>
                    )}

                    {(entry.photoUrls || []).length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        {entry.photoUrls.map((p) => (
                          <img
                            key={p.id}
                            src={p.url}
                            alt={p.name || 'Dokumentasi kegiatan kerja'}
                            className="w-full h-24 object-cover rounded-xl outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                          />
                        ))}
                      </div>
                    )}

                    {entry.supervisionNote && (
                      <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 px-3 py-2 text-[11px] text-blue-800 dark:text-blue-200">
                        <strong>Catatan Kepala Sekolah:</strong> {entry.supervisionNote}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                      <Button variant="outline" size="sm" onClick={() => openEditForm(entry)}>
                        Edit
                      </Button>
                      <Button variant="destructive" size="sm" onClick={() => handleDelete(entry)}>
                        Hapus
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===== TAB 2: RIWAYAT & CETAK JURNAL HARIAN ===== */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            <Card className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-bold text-foreground">Filter &amp; Unduh Jurnal Harian</p>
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
                <Select
                  value={historyCategory}
                  onChange={(e) => setHistoryCategory(e.target.value)}
                  aria-label="Filter kategori pekerjaan"
                >
                  <option value="all">Semua Kategori</option>
                  {STAFF_WORK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </Select>
                <Select
                  value={historyStatus}
                  onChange={(e) => setHistoryStatus(e.target.value)}
                  aria-label="Filter status pekerjaan"
                >
                  <option value="all">Semua Status</option>
                  {STAFF_WORK_STATUSES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </Select>
              </div>
            </Card>

            {previewFormat && (
              <DocumentPreviewPanel
                format={previewFormat}
                orientation="landscape"
                previewHtml={personalPreviewHtml}
                fileNameLabel={`Jurnal Harian • ${historyPeriodRange.label}`}
                onDownload={handleConfirmPersonalDownload}
                onClose={() => setPreviewFormat(null)}
              />
            )}

            {filteredHistory.length === 0 ? (
              <Card className="p-6 text-center text-xs text-muted-foreground">
                Belum ada riwayat jurnal harian pada filter ini.
              </Card>
            ) : (
              <div className="space-y-2.5">
                {filteredHistory.map((item) => (
                  <Card key={item.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold text-primary tabular-nums">{item.journalDate}</span>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            • {item.startTime || '07:10'} - {item.endTime || '16:00'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant="secondary">{item.workCategory}</Badge>
                          <Badge variant={STATUS_BADGE_VARIANT[item.workStatus] || 'default'}>
                            {item.workStatus || 'Selesai'}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs font-bold text-foreground leading-snug">{item.activityTitle}</p>
                    {item.activityDetails && (
                      <p className="text-[11.5px] text-muted-foreground line-clamp-2">{item.activityDetails}</p>
                    )}
                    {item.outputResult && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        <strong>Output:</strong> {item.outputResult}
                      </p>
                    )}
                    {item.supervisionNote && (
                      <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 px-3 py-2 text-[11px] text-blue-800 dark:text-blue-200">
                        <strong>Catatan Pembinaan:</strong> {item.supervisionNote}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                      <Button variant="outline" size="sm" onClick={() => openEditForm(item)}>
                        Edit
                      </Button>
                      <Button variant="destructive" size="sm" onClick={() => handleDelete(item)}>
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

      {/* ===== SHEET FORM KEGIATAN KERJA HARIAN PEGAWAI ===== */}
      {formOpen && (() => {
        const mobileColumn =
          typeof document !== 'undefined' ? document.querySelector('.sp-mobile-column') : null
        const backdropCls = mobileColumn ? 'absolute inset-0 z-[60]' : 'fixed inset-0 z-[60]'
        const sheetNode = (
          <div
            className={`${backdropCls} bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4`}
            onClick={() => setFormOpen(false)}
          >
            <div
              className="w-full max-w-lg max-h-[85dvh] overflow-y-auto overscroll-contain rounded-2xl bg-card border border-border p-4 pb-6 space-y-3 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 sticky top-0 bg-card pb-2.5 border-b border-border z-10">
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    {form.id ? 'Edit Kegiatan Kerja' : 'Tambah Kegiatan Kerja Harian'}
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    {positionLabel} • {form.journalDate}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-foreground"
                  aria-label="Tutup form"
                >
                  <Icon name="close" className="text-[18px]" />
                </button>
              </div>

              {form.supervisionNote && (
                <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 p-3 text-xs text-blue-800 dark:text-blue-200">
                  <p className="font-semibold">Catatan Kepala Sekolah:</p>
                  <p className="mt-0.5">{form.supervisionNote}</p>
                </div>
              )}

              <form onSubmit={handleSave} className="space-y-3">
                <div>
                  <label htmlFor="sdj-date" className="text-[11px] font-semibold text-muted-foreground">
                    Tanggal <span className="text-red-500">*</span>
                  </label>
                  <Input
                    id="sdj-date"
                    type="date"
                    required
                    value={form.journalDate}
                    onChange={(e) => setForm((p) => ({ ...p, journalDate: e.target.value }))}
                    className="mt-1 w-full"
                  />
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-muted-foreground block">
                    Waktu Pelaksanaan
                  </span>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    <div>
                      <label htmlFor="sdj-start" className="text-[10.5px] text-muted-foreground">Mulai</label>
                      <Input
                        id="sdj-start"
                        type="time"
                        value={form.startTime}
                        onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
                        className="mt-0.5"
                      />
                    </div>
                    <div>
                      <label htmlFor="sdj-end" className="text-[10.5px] text-muted-foreground">Selesai</label>
                      <Input
                        id="sdj-end"
                        type="time"
                        value={form.endTime}
                        onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                        className="mt-0.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {STAFF_WORK_TIME_PRESETS.map((preset) => {
                      const active = form.startTime === preset.startTime && form.endTime === preset.endTime
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, startTime: preset.startTime, endTime: preset.endTime }))}
                          className={`min-h-[36px] px-3 rounded-full border text-[11px] font-semibold cursor-pointer active:scale-[0.98] ${
                            active
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background text-muted-foreground border-border'
                          }`}
                        >
                          {preset.label} ({preset.startTime}–{preset.endTime})
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label htmlFor="sdj-category" className="text-[11px] font-semibold text-muted-foreground">
                    Kategori Tugas / Bidang Kerja <span className="text-red-500">*</span>
                  </label>
                  <Select
                    id="sdj-category"
                    value={form.workCategory}
                    onChange={(e) => setForm((p) => ({ ...p, workCategory: e.target.value }))}
                    className="mt-1"
                  >
                    {STAFF_WORK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label htmlFor="sdj-title" className="text-[11px] font-semibold text-foreground">
                    Kegiatan / Pekerjaan Utama <span className="text-red-500">*</span>
                  </label>
                  <Input
                    id="sdj-title"
                    required
                    value={form.activityTitle}
                    onChange={(e) => setForm((p) => ({ ...p, activityTitle: e.target.value }))}
                    placeholder="Contoh: Sinkronisasi data Dapodik & validasi NISN"
                    className="mt-1"
                  />
                </div>

                <div>
                  <label htmlFor="sdj-details" className="text-[11px] font-semibold text-foreground">
                    Rincian Pekerjaan
                  </label>
                  <Textarea
                    id="sdj-details"
                    rows={3}
                    value={form.activityDetails}
                    onChange={(e) => setForm((p) => ({ ...p, activityDetails: e.target.value }))}
                    placeholder="Jelaskan tahapan atau hal yang dikerjakan secara singkat…"
                    className="mt-1"
                  />
                </div>

                <div>
                  <label htmlFor="sdj-output" className="text-[11px] font-semibold text-foreground">
                    Hasil / Output Pekerjaan
                  </label>
                  <Input
                    id="sdj-output"
                    value={form.outputResult}
                    onChange={(e) => setForm((p) => ({ ...p, outputResult: e.target.value }))}
                    placeholder="Contoh: 12 surat selesai dicetak & diarsipkan"
                    className="mt-1"
                  />
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-muted-foreground block">
                    Status Pekerjaan
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 mt-1">
                    {STAFF_WORK_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, workStatus: st }))}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-semibold leading-tight transition-colors active:scale-[0.98] cursor-pointer ${
                          form.workStatus === st
                            ? st === 'Selesai'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : st === 'Dalam Proses'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-rose-600 text-white border-rose-600'
                            : 'bg-background text-muted-foreground border-border'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="sdj-obstacles" className="text-[11px] font-semibold text-muted-foreground">
                    Kendala / Tindak Lanjut (Opsional)
                  </label>
                  <Textarea
                    id="sdj-obstacles"
                    rows={2}
                    value={form.notesObstacles}
                    onChange={(e) => setForm((p) => ({ ...p, notesObstacles: e.target.value }))}
                    placeholder="Misal: Menunggu tanda tangan Kepala Sekolah atau server sempat lambat…"
                    className="mt-1"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Foto Dokumentasi / Bukti Kerja (Maks. 2, &lt; 300 KB)
                    </span>
                    {(form.photoUrls || []).length < 2 && (
                      <label className="px-3 py-1.5 rounded-xl bg-muted text-xs font-semibold text-foreground cursor-pointer inline-flex items-center gap-1.5">
                        <Icon name="add_a_photo" className="text-[14px]" />
                        {uploadingPhoto ? 'Mengompres…' : 'Tambah Foto'}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          disabled={uploadingPhoto}
                          onChange={(e) => handlePhotoUpload(e.target.files)}
                        />
                      </label>
                    )}
                  </div>
                  {(form.photoUrls || []).length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {form.photoUrls.map((p) => (
                        <div
                          key={p.id}
                          className="relative rounded-xl overflow-hidden outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 bg-muted"
                        >
                          <img src={p.url} alt={p.name || 'Bukti kerja'} className="w-full h-24 object-cover" />
                          <div className="px-2 py-1 flex items-center justify-between text-[10px] bg-background/95">
                            <span className="tabular-nums">{Math.round((p.size || 0) / 1024)} KB</span>
                            <button
                              type="button"
                              onClick={() => removePhoto(p.id)}
                              className="px-2 py-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold"
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setFormOpen(false)} className="flex-1">
                    Batal
                  </Button>
                  <Button type="submit" className="flex-[2] font-bold">
                    {form.id ? 'Simpan Perubahan' : 'Simpan Jurnal Harian'}
                  </Button>
                </div>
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

export default MobileJurnalHarianPage
