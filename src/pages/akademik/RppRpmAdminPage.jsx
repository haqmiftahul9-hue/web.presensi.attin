import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import Icon from '../../components/Icon.jsx'
import RppPreviewModal from '../../components/RppPreviewModal.jsx'
import UnitFilterBar from '../../components/UnitFilterBar.jsx'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input, Select } from '@/components/ui/input'
import {
  DEFAULT_ACADEMIC_YEAR,
  RPP_SEMESTER_OPTIONS,
  RPP_TEACHER_ROLE_TYPES,
} from '../../data/academicStudentSeed.js'
import {
  useSimPres,
  ROLE_KEPALA_SEKOLAH,
  ROLE_SUPERADMIN,
  selectCurrentUser,
  selectCurrentUserRole,
  selectSelfStaff,
  selectActiveUnitLabel,
  selectScopedRppSubmissions,
  selectScopedClasses,
  selectScopedStaff,
  selectSemesterRppCompliance,
  addActivityLog,
} from '../../store/simPresStore.jsx'
import { formatRppFileSize, downloadRppSubmissionFile } from '../../services/rppService.js'

const STATUS_BADGE = {
  Disetujui: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  'Perlu Perbaikan': 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
  'Menunggu Review': 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  'Belum Upload': 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
}

function formatDateShort(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}

/**
 * Halaman Verifikasi & Monitoring RPP/RPM Per Semester.
 * - Kepala Sekolah: terkunci khusus ke unitnya sendiri, dapat Pratinjau, Setujui (Approve),
 *   dan memberikan Catatan Perbaikan (Perlu Perbaikan).
 * - Admin Unit / Superadmin: akses pantau kepatuhan & pratinjau tanpa meng-approve.
 */
function RppRpmAdminPage({ compactMobile = false }) {
  const { state, dispatch } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)
  const unitLabel = selectActiveUnitLabel(state)

  const isPrincipal = currentRole === ROLE_KEPALA_SEKOLAH
  const myUnitId = currentUser?.unitId || selfStaff?.unitId || null

  const scopedSubmissions = selectScopedRppSubmissions(state)
  const scopedClasses = selectScopedClasses(state)
  const scopedStaff = selectScopedStaff(state).filter((s) => s.status === 'Aktif')
  const unitMap = useMemo(() => new Map((state.units || []).map((u) => [u.id, u])), [state.units])

  const [activeTab, setActiveTab] = useState('submissions') // 'submissions' | 'compliance'
  const [filterYear, setFilterYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [filterSemester, setFilterSemester] = useState('all')
  const [filterRoleType, setFilterRoleType] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterClassId, setFilterClassId] = useState('all')
  const [filterTeacherId, setFilterTeacherId] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [previewState, setPreviewState] = useState({ item: null, focus: null })

  const academicYearOptions = useMemo(() => {
    const set = new Set([DEFAULT_ACADEMIC_YEAR, '2025/2026', '2026/2027', '2027/2028'])
    scopedClasses.forEach((c) => { if (c.academicYear) set.add(c.academicYear) })
    scopedSubmissions.forEach((r) => { if (r.academicYear) set.add(r.academicYear) })
    return Array.from(set).sort()
  }, [scopedClasses, scopedSubmissions])

  const periodSubmissions = useMemo(() => {
    return scopedSubmissions.filter((item) => {
      if (filterYear !== 'all' && item.academicYear !== filterYear) return false
      if (filterSemester !== 'all' && item.semester !== filterSemester) return false
      return true
    })
  }, [scopedSubmissions, filterYear, filterSemester])

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return periodSubmissions.filter((item) => {
      if (filterRoleType !== 'all' && item.teacherRoleType !== filterRoleType) return false
      if (filterStatus !== 'all' && item.status !== filterStatus) return false
      if (filterClassId !== 'all' && item.classId !== filterClassId) return false
      if (filterTeacherId !== 'all' && String(item.teacherId) !== String(filterTeacherId)) return false
      if (q) {
        const hay = [
          item.title,
          item.teacherName,
          item.teacherNiy,
          item.className,
          item.subjectName,
          item.fileName,
          item.docType,
          item.principalNote,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [periodSubmissions, filterRoleType, filterStatus, filterClassId, filterTeacherId, searchQuery])

  const complianceRows = useMemo(
    () =>
      selectSemesterRppCompliance(state, {
        academicYear: filterYear === 'all' ? '' : filterYear,
        semester: filterSemester === 'all' ? '' : filterSemester,
      }),
    [state, filterYear, filterSemester]
  )

  const kpi = useMemo(() => {
    const total = periodSubmissions.length
    const pending = periodSubmissions.filter((r) => r.status === 'Menunggu Review').length
    const revision = periodSubmissions.filter((r) => r.status === 'Perlu Perbaikan').length
    const approved = periodSubmissions.filter((r) => r.status === 'Disetujui').length
    const teachersUploaded = complianceRows.filter((c) => c.totalSubmitted > 0).length
    const compliancePct = complianceRows.length > 0 ? Math.round((teachersUploaded / complianceRows.length) * 100) : 0
    return { total, pending, revision, approved, teachersUploaded, totalTeachers: complianceRows.length, compliancePct }
  }, [periodSubmissions, complianceRows])

  const canReviewSubmission = (item) => {
    if (!item || item.status === 'Disetujui') return false
    return isPrincipal && Boolean(myUnitId) && item.unitId === myUnitId
  }

  const handleReviewDecision = ({ id, decision, note }) => {
    const target = (state.rppSubmissions || []).find((r) => r.id === id)
    if (!target || !canReviewSubmission(target)) {
      toast.error('Anda hanya dapat mereview dokumen RPP/RPM di unit Anda sendiri.')
      return
    }
    const reviewerName = currentUser?.name || selfStaff?.name || 'Kepala Sekolah'
    dispatch({
      type: 'REVIEW_RPP_SUBMISSION',
      payload: { id, decision, note, actorName: reviewerName },
    })

    const actionLabel = decision === 'approve' ? 'Setujui RPP/RPM' : 'Catatan Perbaikan RPP/RPM'
    const desc = decision === 'approve'
      ? `Menyetujui ${target.docType} Semester ${target.semester} ${target.academicYear} milik ${target.teacherName}`
      : `Meminta perbaikan ${target.docType} "${target.title}": ${note}`

    addActivityLog(dispatch, state, actionLabel, `${target.docType} • ${target.teacherName}`, desc, reviewerName, currentRole, target.unitId)

    setPreviewState((prev) => {
      if (!prev.item || prev.item.id !== id) return prev
      const nowIso = new Date().toISOString()
      return {
        ...prev,
        item: {
          ...prev.item,
          status: decision === 'approve' ? 'Disetujui' : 'Perlu Perbaikan',
          principalNote: note || prev.item.principalNote || '',
          reviewedByName: reviewerName,
          reviewedAt: nowIso,
          reviewHistory: [
            ...(Array.isArray(prev.item.reviewHistory) ? prev.item.reviewHistory : []),
            {
              id: `rh-ui-${Date.now()}`,
              action: decision,
              status: decision === 'approve' ? 'Disetujui' : 'Perlu Perbaikan',
              note: note || (decision === 'approve' ? 'Dokumen RPP/RPM dinyatakan layak dan disetujui Kepala Sekolah.' : ''),
              actorName: reviewerName,
              actorRole: ROLE_KEPALA_SEKOLAH,
              fileName: prev.item.fileName,
              at: nowIso,
            },
          ],
        },
      }
    })

    toast.success(
      decision === 'approve'
        ? `RPP/RPM "${target.title}" berhasil disetujui.`
        : `Catatan perbaikan dikirim ke akun ${target.teacherName}.`
    )
  }

  const resetFilters = () => {
    setFilterRoleType('all')
    setFilterStatus('all')
    setFilterClassId('all')
    setFilterTeacherId('all')
    setSearchQuery('')
  }

  const activePreviewUnit = previewState.item ? unitMap.get(previewState.item.unitId) || null : null

  return (
    <div
      className={
        compactMobile
          ? 'sp-page pb-24'
          : 'px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-5 w-full min-w-0 max-w-[1600px] mx-auto'
      }
    >
      {/* Header */}
      {compactMobile ? (
        <section className="sp-hero sp-page-container pt-3 pb-3 space-y-2.5">
          <div className="flex items-center gap-3">
            <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
              <Icon name="arrow_back" className="text-[18px]" />
            </Link>
            <div className="flex flex-col min-w-0 flex-1">
              <h1 className="font-headline-md text-[18px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
                Verifikasi RPP / RPM
              </h1>
              <span className="font-label-sm text-[11.5px] text-muted-foreground truncate">
                {unitLabel} • {isPrincipal ? 'Otoritas Kepala Sekolah Unit' : 'Mode Pemantauan'}
              </span>
            </div>
            {isPrincipal && (
              <Link
                to="/mobile/rpp-rpm"
                className="px-3 py-1.5 rounded-full bg-[var(--sp-min-navy)] text-white text-[11px] font-bold shrink-0"
              >
                RPP Saya
              </Link>
            )}
          </div>
        </section>
      ) : (
        <div className="rounded-2xl bg-[#323d8f] text-white p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-white/80 font-medium flex-wrap">
              <span>Akademik</span>
              <span>/</span>
              <span>RPP &amp; RPM Per Semester</span>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-white font-semibold">{unitLabel}</span>
            </div>
            <h1 className="text-xl font-bold mt-1 tracking-tight">
              {isPrincipal ? 'Verifikasi & Persetujuan RPP/RPM Unit' : 'Monitoring Kepatuhan RPP/RPM Guru'}
            </h1>
            <p className="text-xs text-white/85 mt-1 max-w-2xl">
              {isPrincipal
                ? `Pratinjau dokumen RPP/RPM guru Wali Kelas & Mata Pelajaran di ${unitLabel}, berikan catatan perbaikan bila diperlukan, atau setujui untuk melanjutkan pembelajaran.`
                : 'Pemantauan status unggah dan persetujuan RPP/RPM per semester. Wewenang persetujuan dan catatan revisi hanya berada pada Kepala Sekolah masing-masing unit.'}
            </p>
          </div>
          {!isPrincipal && (
            <Badge className="bg-white/15 text-white border-white/25 self-start md:self-auto px-3 py-1.5">
              <Icon name="visibility" className="text-[14px]" />
              <span>Mode Pantau ({currentRole})</span>
            </Badge>
          )}
        </div>
      )}

      <div className={compactMobile ? 'px-4 space-y-4' : 'space-y-4'}>
        <UnitFilterBar
          items={state.rppSubmissions || []}
          countLabel="dokumen"
          compact={compactMobile}
          onUnitChange={() => {
            setFilterClassId('all')
            setFilterTeacherId('all')
          }}
        />

        {/* KPI Grid */}
        <div className={compactMobile ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-2 lg:grid-cols-4 gap-3'}>
          <Card className="p-3.5 flex flex-col justify-between gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">Total Dokumen</span>
            <span className="text-2xl font-bold text-foreground tabular-nums">{kpi.total}</span>
            <span className="text-[11px] text-muted-foreground">
              {kpi.teachersUploaded}/{kpi.totalTeachers} guru mengunggah ({kpi.compliancePct}%)
            </span>
          </Card>

          <Card
            role="button"
            tabIndex={0}
            onClick={() => { setActiveTab('submissions'); setFilterStatus('Menunggu Review') }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setActiveTab('submissions'); setFilterStatus('Menunggu Review') } }}
            className="p-3.5 flex flex-col justify-between gap-1 cursor-pointer hover:border-blue-500/40 transition-colors"
          >
            <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">Menunggu Review</span>
            <span className="text-2xl font-bold text-blue-700 dark:text-blue-300 tabular-nums">{kpi.pending}</span>
            <span className="text-[11px] text-muted-foreground">Siap diperiksa →</span>
          </Card>

          <Card
            role="button"
            tabIndex={0}
            onClick={() => { setActiveTab('submissions'); setFilterStatus('Perlu Perbaikan') }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setActiveTab('submissions'); setFilterStatus('Perlu Perbaikan') } }}
            className="p-3.5 flex flex-col justify-between gap-1 cursor-pointer hover:border-amber-500/40 transition-colors"
          >
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">Perlu Perbaikan</span>
            <span className="text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">{kpi.revision}</span>
            <span className="text-[11px] text-muted-foreground">Ada catatan revisi →</span>
          </Card>

          <Card
            role="button"
            tabIndex={0}
            onClick={() => { setActiveTab('submissions'); setFilterStatus('Disetujui') }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setActiveTab('submissions'); setFilterStatus('Disetujui') } }}
            className="p-3.5 flex flex-col justify-between gap-1 cursor-pointer hover:border-emerald-500/40 transition-colors"
          >
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Disetujui</span>
            <span className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">{kpi.approved}</span>
            <span className="text-[11px] text-muted-foreground">Layak &amp; terkunci →</span>
          </Card>
        </div>

        {/* Info isolasi unit */}
        {isPrincipal && (
          <div className="px-3.5 py-2.5 rounded-xl bg-primary/5 border border-primary/20 text-[11.5px] text-foreground flex items-center gap-2">
            <Icon name="verified_user" className="text-[16px] text-primary shrink-0" />
            <span>
              Isolasi unit aktif: Anda hanya melihat &amp; berwenang menyetujui dokumen RPP/RPM milik guru di <strong>{unitLabel}</strong>.
            </span>
          </div>
        )}

        {/* Tab Switcher */}
        <TabsList>
          <TabsTrigger active={activeTab === 'submissions'} onClick={() => setActiveTab('submissions')}>
            Verifikasi Dokumen ({filteredSubmissions.length})
          </TabsTrigger>
          <TabsTrigger active={activeTab === 'compliance'} onClick={() => setActiveTab('compliance')}>
            Kepatuhan Guru ({complianceRows.length})
          </TabsTrigger>
        </TabsList>

        {/* Filter Bar */}
        <Card className="p-3.5 space-y-2.5">
          <div className={compactMobile ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2.5'}>
            <Select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} aria-label="Tahun Ajaran">
              <option value="all">Semua TA</option>
              {academicYearOptions.map((y) => (
                <option key={y} value={y}>TA {y}</option>
              ))}
            </Select>
            <Select value={filterSemester} onChange={(e) => setFilterSemester(e.target.value)} aria-label="Semester">
              <option value="all">Semua Semester</option>
              {RPP_SEMESTER_OPTIONS.map((sem) => (
                <option key={sem} value={sem}>Semester {sem}</option>
              ))}
            </Select>
            {activeTab === 'submissions' && (
              <>
                <Select value={filterRoleType} onChange={(e) => setFilterRoleType(e.target.value)} aria-label="Peran Guru">
                  <option value="all">Semua Peran</option>
                  {RPP_TEACHER_ROLE_TYPES.map((rt) => (
                    <option key={rt} value={rt}>{rt}</option>
                  ))}
                </Select>
                <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} aria-label="Status Review">
                  <option value="all">Semua Status</option>
                  <option value="Menunggu Review">Menunggu Review</option>
                  <option value="Perlu Perbaikan">Perlu Perbaikan</option>
                  <option value="Disetujui">Disetujui</option>
                </Select>
                <Select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)} aria-label="Kelas">
                  <option value="all">Semua Kelas</option>
                  {scopedClasses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
                <Select value={filterTeacherId} onChange={(e) => setFilterTeacherId(e.target.value)} aria-label="Guru">
                  <option value="all">Semua Guru</option>
                  {scopedStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </>
            )}
          </div>

          {activeTab === 'submissions' && (
            <div className="flex items-center gap-2">
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul RPP/RPM, nama guru, kelas, mapel, atau nama file..."
                className="flex-1"
              />
              {(filterRoleType !== 'all' || filterStatus !== 'all' || filterClassId !== 'all' || filterTeacherId !== 'all' || searchQuery) && (
                <Button variant="outline" size="sm" onClick={resetFilters}>Reset</Button>
              )}
            </div>
          )}
        </Card>

        {/* Tab 1: Daftar Dokumen RPP/RPM */}
        {activeTab === 'submissions' && (
          <div className="space-y-3">
            {filteredSubmissions.length === 0 ? (
              <Card className="p-8 text-center space-y-2">
                <Icon name="description" className="text-[36px] text-muted-foreground/60 mx-auto" />
                <p className="text-sm font-semibold text-foreground">Tidak ada dokumen RPP/RPM ditemukan</p>
                <p className="text-xs text-muted-foreground">Ubah filter semester/status atau tunggu guru mengunggah file baru.</p>
              </Card>
            ) : compactMobile ? (
              filteredSubmissions.map((item) => {
                const badgeCls = STATUS_BADGE[item.status] || STATUS_BADGE['Menunggu Review']
                const canAct = canReviewSubmission(item)
                return (
                  <Card key={item.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <Badge variant="outline" className="text-[10px] font-bold">{item.docType}</Badge>
                          <Badge variant="outline" className="text-[10px]">{item.teacherRoleType}</Badge>
                          <Badge variant="outline" className="text-[10px]">Sem. {item.semester}</Badge>
                        </div>
                        <p className="text-xs font-bold text-foreground leading-snug">{item.title}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {item.teacherName} • {item.className || '-'}
                        </p>
                      </div>
                      <span className={`shrink-0 px-2.5 py-1 rounded-full border text-[10px] font-bold ${badgeCls}`}>
                        {item.status}
                      </span>
                    </div>

                    {item.principalNote && (
                      <div className="p-2.5 rounded-xl bg-muted/40 border border-border text-[11px] text-foreground">
                        <strong className="block text-[10.5px] text-muted-foreground mb-0.5">Catatan:</strong>
                        {item.principalNote}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => setPreviewState({ item, focus: null })}
                        className="flex-1 bg-[var(--sp-min-navy,#101f6a)] text-white"
                      >
                        <Icon name="visibility" className="text-[15px]" />
                        <span>{canAct ? 'Pratinjau & Review' : 'Pratinjau'}</span>
                      </Button>
                      {canAct && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPreviewState({ item, focus: 'revision' })}
                          className="border-amber-500/40 text-amber-700 dark:text-amber-300"
                        >
                          <Icon name="rate_review" className="text-[15px]" />
                          <span>Catatan</span>
                        </Button>
                      )}
                    </div>
                  </Card>
                )
              })
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/60 border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                        <th className="py-3 px-4 font-bold">Guru / Pengampu</th>
                        <th className="py-3 px-3 font-bold">Dokumen RPP/RPM</th>
                        <th className="py-3 px-3 font-bold">Kelas &amp; Mapel</th>
                        <th className="py-3 px-3 font-bold text-center">Semester</th>
                        <th className="py-3 px-3 font-bold text-center">Status</th>
                        <th className="py-3 px-3 font-bold">Catatan Kepala Sekolah</th>
                        <th className="py-3 px-4 font-bold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredSubmissions.map((item) => {
                        const badgeCls = STATUS_BADGE[item.status] || STATUS_BADGE['Menunggu Review']
                        const canAct = canReviewSubmission(item)
                        return (
                          <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                            <td className="py-3 px-4 align-top">
                              <p className="font-bold text-foreground">{item.teacherName}</p>
                              <p className="text-[11px] text-muted-foreground font-mono">NIY {item.teacherNiy || '-'}</p>
                              <Badge variant="outline" className="mt-1 text-[10px]">{item.teacherRoleType}</Badge>
                              {currentRole === ROLE_SUPERADMIN && (
                                <span className="ml-1 inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                  {item.unitId}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 align-top max-w-[260px]">
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <Badge variant="default" className="text-[10px] px-1.5 py-0">{item.docType}</Badge>
                                {Number(item.revisionCount || 0) > 0 && (
                                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                    Revisi #{item.revisionCount}
                                  </span>
                                )}
                              </div>
                              <p className="font-semibold text-foreground leading-snug">{item.title}</p>
                              <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">
                                {item.fileName} • {formatRppFileSize(item.fileSize)}
                              </p>
                              <p className="text-[10px] text-muted-foreground">Diperbarui {formatDateShort(item.updatedAt || item.createdAt)}</p>
                            </td>
                            <td className="py-3 px-3 align-top">
                              <p className="font-semibold text-foreground">{item.className || '-'}</p>
                              <p className="text-[11px] text-muted-foreground">{item.subjectName || '-'}</p>
                            </td>
                            <td className="py-3 px-3 align-top text-center whitespace-nowrap">
                              <p className="font-semibold text-foreground">{item.semester}</p>
                              <p className="text-[10.5px] text-muted-foreground">{item.academicYear}</p>
                            </td>
                            <td className="py-3 px-3 align-top text-center whitespace-nowrap">
                              <span className={`inline-flex px-2.5 py-1 rounded-full border text-[10.5px] font-bold ${badgeCls}`}>
                                {item.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 align-top max-w-[240px]">
                              {item.principalNote ? (
                                <p className="text-[11px] text-foreground line-clamp-2 leading-snug" title={item.principalNote}>
                                  {item.principalNote}
                                </p>
                              ) : (
                                <span className="text-[11px] text-muted-foreground italic">Belum ada catatan</span>
                              )}
                            </td>
                            <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setPreviewState({ item, focus: null })}
                                >
                                  <Icon name="visibility" className="text-[14px]" />
                                  <span>{canAct ? 'Review' : 'Pratinjau'}</span>
                                </Button>
                                {canAct && (
                                  <>
                                    <Button
                                      size="sm"
                                      onClick={() => handleReviewDecision({ id: item.id, decision: 'approve', note: item.principalNote || '' })}
                                      title="Approve / Setujui RPP/RPM"
                                      className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                    >
                                      <Icon name="check_circle" className="text-[14px]" />
                                      <span>Approve</span>
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setPreviewState({ item, focus: 'revision' })}
                                      title="Beri catatan perbaikan"
                                      className="border-amber-500/40 text-amber-700 dark:text-amber-300"
                                    >
                                      <Icon name="rate_review" className="text-[14px]" />
                                    </Button>
                                  </>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => downloadRppSubmissionFile(item, { unit: unitMap.get(item.unitId), settings: state.settings })}
                                  aria-label="Unduh file"
                                >
                                  <Icon name="download" className="text-[15px]" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* Tab 2: Kepatuhan Guru Unit per Semester */}
        {activeTab === 'compliance' && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-muted/60 border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-4 font-bold">Nama Guru</th>
                    <th className="py-3 px-3 font-bold">Peran Tugas</th>
                    <th className="py-3 px-3 font-bold text-center">Total Upload</th>
                    <th className="py-3 px-3 font-bold text-center">Disetujui</th>
                    <th className="py-3 px-3 font-bold text-center">Perlu Revisi</th>
                    <th className="py-3 px-4 font-bold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {complianceRows.map((row) => {
                    const badgeCls = STATUS_BADGE[row.overallStatus] || STATUS_BADGE['Belum Upload']
                    return (
                      <tr key={row.staffId} className="hover:bg-muted/30">
                        <td className="py-3 px-4">
                          <p className="font-bold text-foreground">{row.name}</p>
                          <p className="text-[10.5px] font-mono text-muted-foreground">NIY {row.niy || '-'}</p>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1">
                            {row.roleTypes.map((rt) => (
                              <Badge key={rt} variant="outline" className="text-[10px]">{rt}</Badge>
                            ))}
                          </div>
                          {row.homeroomNames.length > 0 && (
                            <p className="text-[10.5px] text-muted-foreground mt-0.5">
                              Wali: {row.homeroomNames.join(', ')}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-bold tabular-nums">{row.totalSubmitted}</td>
                        <td className="py-3 px-3 text-center font-bold text-emerald-600 tabular-nums">{row.approvedCount}</td>
                        <td className="py-3 px-3 text-center font-bold text-amber-600 tabular-nums">{row.revisionCount}</td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span className={`inline-flex px-2.5 py-1 rounded-full border text-[10.5px] font-bold ${badgeCls}`}>
                            {row.overallStatus}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                  {complianceRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-muted-foreground">
                        Tidak ada data guru aktif pada unit ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      {/* Modal Pratinjau & Review */}
      <RppPreviewModal
        isOpen={Boolean(previewState.item)}
        onClose={() => setPreviewState({ item: null, focus: null })}
        submission={previewState.item}
        unit={activePreviewUnit}
        settings={state.settings}
        canReview={Boolean(previewState.item && canReviewSubmission(previewState.item))}
        onReview={handleReviewDecision}
        initialFocusReview={previewState.focus}
      />
    </div>
  )
}

export default RppRpmAdminPage
