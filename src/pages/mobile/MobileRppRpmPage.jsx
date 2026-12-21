import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import Icon from '../../components/Icon.jsx'
import RppPreviewModal from '../../components/RppPreviewModal.jsx'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input, Select, Textarea } from '@/components/ui/input'
import {
  DEFAULT_ACADEMIC_YEAR,
  RPP_SEMESTER_OPTIONS,
  RPP_DOC_TYPES,
  RPP_TEACHER_ROLE_TYPES,
} from '../../data/academicStudentSeed.js'
import {
  useSimPres,
  selectSelfStaff,
  selectUnitById,
  selectTeacherHomeroomClasses,
  selectTeacherSchedules,
  selectSelfRppSubmissions,
  selectSelfRevisionRppCount,
} from '../../store/simPresStore.jsx'
import {
  validateRppFile,
  uploadRppDocument,
  formatRppFileSize,
  downloadRppSubmissionFile,
} from '../../services/rppService.js'
import { newRecordId } from '../../services/schoolModulesService.js'

const STATUS_BADGE = {
  Disetujui: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  'Perlu Perbaikan': 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
  'Menunggu Review': 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
}

function formatDateTime(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function createEmptyForm({ academicYear, semester, roleType, classId, subjectId }) {
  return {
    academicYear: academicYear || DEFAULT_ACADEMIC_YEAR,
    semester: semester || 'Ganjil',
    teacherRoleType: roleType || 'Guru Mapel',
    docType: 'RPM',
    classId: classId || '',
    subjectId: subjectId || '',
    title: '',
    description: '',
    revisionNote: '',
  }
}

/**
 * Halaman Upload & Pemantauan RPP/RPM Per Semester untuk Guru
 * (baik Wali Kelas maupun Guru Mata Pelajaran).
 * Hanya menampilkan file dan catatan perbaikan milik guru itu sendiri.
 */
function MobileRppRpmPage() {
  const { state, dispatch } = useSimPres()
  const staff = selectSelfStaff(state)
  const unit = staff ? selectUnitById(state, staff.unitId) : null

  const homeroomClasses = useMemo(() => selectTeacherHomeroomClasses(state), [state])
  const mySchedules = useMemo(() => selectTeacherSchedules(state), [state])
  const mySubmissions = useMemo(() => selectSelfRppSubmissions(state), [state])
  const revisionCount = useMemo(() => selectSelfRevisionRppCount(state), [state])

  const unitClasses = useMemo(
    () => (state.classes || []).filter((c) => c.isActive !== false && (!staff?.unitId || c.unitId === staff.unitId)),
    [state.classes, staff?.unitId]
  )
  const unitSubjects = useMemo(
    () => (state.subjects || []).filter((s) => s.isActive !== false && (!staff?.unitId || s.unitId === staff.unitId)),
    [state.subjects, staff?.unitId]
  )

  const academicYearOptions = useMemo(() => {
    const set = new Set([DEFAULT_ACADEMIC_YEAR, '2025/2026', '2026/2027', '2027/2028'])
    unitClasses.forEach((c) => { if (c.academicYear) set.add(c.academicYear) })
    mySubmissions.forEach((r) => { if (r.academicYear) set.add(r.academicYear) })
    return Array.from(set).sort()
  }, [unitClasses, mySubmissions])

  const defaultRoleType = homeroomClasses.length > 0 && mySchedules.length === 0 ? 'Wali Kelas' : 'Guru Mapel'
  const defaultClassId = homeroomClasses[0]?.id || mySchedules[0]?.classId || unitClasses[0]?.id || ''
  const defaultSubjectId = mySchedules[0]?.subjectId || unitSubjects[0]?.id || ''

  const [filterYear, setFilterYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [filterSemester, setFilterSemester] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')

  const [showForm, setShowForm] = useState(false)
  const [revisingTarget, setRevisingTarget] = useState(null)
  const [form, setForm] = useState(() =>
    createEmptyForm({
      academicYear: DEFAULT_ACADEMIC_YEAR,
      semester: 'Ganjil',
      roleType: defaultRoleType,
      classId: defaultClassId,
      subjectId: defaultSubjectId,
    })
  )
  const [pickedFile, setPickedFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [previewItem, setPreviewItem] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const fileInputRef = useRef(null)
  const formSectionRef = useRef(null)

  // Sinkronisasi opsi awal saat profil guru selesai dimuat
  useEffect(() => {
    if (!showForm && !revisingTarget) {
      setForm((prev) => ({
        ...prev,
        teacherRoleType: prev.teacherRoleType || defaultRoleType,
        classId: prev.classId || defaultClassId,
        subjectId: prev.subjectId || defaultSubjectId,
      }))
    }
  }, [defaultRoleType, defaultClassId, defaultSubjectId, showForm, revisingTarget])

  const availableClassesForRole = useMemo(() => {
    if (form.teacherRoleType === 'Wali Kelas' && homeroomClasses.length > 0) {
      return homeroomClasses
    }
    if (form.teacherRoleType === 'Guru Mapel' && mySchedules.length > 0) {
      const ids = new Set(mySchedules.map((s) => s.classId))
      const assigned = unitClasses.filter((c) => ids.has(c.id))
      if (assigned.length > 0) return assigned
    }
    return unitClasses
  }, [form.teacherRoleType, homeroomClasses, mySchedules, unitClasses])

  const availableSubjectsForRole = useMemo(() => {
    if (form.teacherRoleType === 'Guru Mapel' && mySchedules.length > 0) {
      const ids = new Set(mySchedules.map((s) => s.subjectId))
      const assigned = unitSubjects.filter((s) => ids.has(s.id))
      if (assigned.length > 0) return assigned
    }
    return unitSubjects
  }, [form.teacherRoleType, mySchedules, unitSubjects])

  const filteredSubmissions = useMemo(() => {
    return mySubmissions.filter((item) => {
      if (filterYear !== 'all' && item.academicYear !== filterYear) return false
      if (filterSemester !== 'all' && item.semester !== filterSemester) return false
      if (filterStatus !== 'all' && item.status !== filterStatus) return false
      return true
    })
  }, [mySubmissions, filterYear, filterSemester, filterStatus])

  const stats = useMemo(() => ({
    total: mySubmissions.length,
    pending: mySubmissions.filter((r) => r.status === 'Menunggu Review').length,
    revision: mySubmissions.filter((r) => r.status === 'Perlu Perbaikan').length,
    approved: mySubmissions.filter((r) => r.status === 'Disetujui').length,
  }), [mySubmissions])

  const openNewUploadForm = () => {
    setRevisingTarget(null)
    setPickedFile(null)
    setFileError('')
    setForm(
      createEmptyForm({
        academicYear: filterYear === 'all' ? DEFAULT_ACADEMIC_YEAR : filterYear,
        semester: filterSemester === 'all' ? 'Ganjil' : filterSemester,
        roleType: defaultRoleType,
        classId: defaultClassId,
        subjectId: defaultRoleType === 'Wali Kelas' ? '' : defaultSubjectId,
      })
    )
    setShowForm(true)
    setTimeout(() => formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  const openRevisionUploadForm = (item) => {
    if (!item || item.status === 'Disetujui') return
    setPreviewItem(null)
    setRevisingTarget(item)
    setPickedFile(null)
    setFileError('')
    setForm({
      academicYear: item.academicYear || DEFAULT_ACADEMIC_YEAR,
      semester: item.semester || 'Ganjil',
      teacherRoleType: item.teacherRoleType || 'Guru Mapel',
      docType: item.docType || 'RPM',
      classId: item.classId || '',
      subjectId: item.subjectId || '',
      title: item.title || '',
      description: item.description || '',
      revisionNote: '',
    })
    setShowForm(true)
    setTimeout(() => formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null
    if (!file) {
      setPickedFile(null)
      setFileError('')
      return
    }
    const err = validateRppFile(file)
    if (err) {
      setFileError(err)
      setPickedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setFileError('')
    setPickedFile(file)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!staff) {
      toast.error('Data pegawai guru belum terhubung.')
      return
    }
    if (!form.title.trim()) {
      toast.error('Judul RPP/RPM wajib diisi.')
      return
    }
    if (!revisingTarget && !pickedFile) {
      setFileError('Pilih file RPP/RPM (.pdf, .docx, .doc, atau gambar) sebelum mengunggah.')
      return
    }
    if (revisingTarget && !pickedFile) {
      setFileError('Pilih file hasil perbaikan terbaru untuk dikirim ulang ke Kepala Sekolah.')
      return
    }

    setSubmitting(true)
    try {
      const uploadRes = await uploadRppDocument(pickedFile, {
        unitId: staff.unitId || 'sd',
        academicYear: form.academicYear,
        semester: form.semester,
        staffNiy: staff.niy || staff.id,
      })
      if (!uploadRes.success) {
        setFileError(uploadRes.error || 'Gagal mengunggah berkas.')
        toast.error(uploadRes.error || 'Gagal mengunggah berkas.')
        return
      }

      const clsObj = unitClasses.find((c) => c.id === form.classId) || null
      const subObj = unitSubjects.find((s) => s.id === form.subjectId) || null
      const subjectLabel =
        form.teacherRoleType === 'Wali Kelas' && !subObj
          ? 'Pembiasaan & Proyek Wali Kelas'
          : (subObj?.name || '')

      if (revisingTarget) {
        dispatch({
          type: 'UPDATE_RPP_SUBMISSION',
          payload: {
            id: revisingTarget.id,
            teacherRoleType: form.teacherRoleType,
            docType: form.docType,
            academicYear: form.academicYear,
            semester: form.semester,
            classId: form.classId || null,
            className: clsObj?.name || revisingTarget.className || '',
            subjectId: form.subjectId || null,
            subjectName: subjectLabel || revisingTarget.subjectName || '',
            title: form.title.trim(),
            description: form.description.trim(),
            fileUrl: uploadRes.fileUrl,
            filePath: uploadRes.filePath,
            fileName: uploadRes.fileName,
            fileMime: uploadRes.fileMime,
            fileSize: uploadRes.fileSize,
            revisionNote: form.revisionNote.trim() || undefined,
          },
        })
        toast.success('File revisi berhasil dikirim ulang ke Kepala Sekolah.')
      } else {
        dispatch({
          type: 'ADD_RPP_SUBMISSION',
          payload: {
            id: newRecordId('rpp'),
            unitId: staff.unitId || 'sd',
            teacherId: staff.id,
            teacherNiy: staff.niy,
            teacherName: staff.name,
            teacherRoleType: form.teacherRoleType,
            docType: form.docType,
            academicYear: form.academicYear,
            semester: form.semester,
            classId: form.classId || null,
            className: clsObj?.name || '',
            subjectId: form.subjectId || null,
            subjectName: subjectLabel,
            title: form.title.trim(),
            description: form.description.trim(),
            fileUrl: uploadRes.fileUrl,
            filePath: uploadRes.filePath,
            fileName: uploadRes.fileName,
            fileMime: uploadRes.fileMime,
            fileSize: uploadRes.fileSize,
          },
        })
        toast.success(
          uploadRes.isRemote
            ? 'RPP/RPM berhasil diunggah & menunggu review Kepala Sekolah.'
            : 'RPP/RPM tersimpan (mode lokal) & menunggu review Kepala Sekolah.'
        )
      }

      setShowForm(false)
      setRevisingTarget(null)
      setPickedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = () => {
    if (!deleteTarget) return
    dispatch({ type: 'DELETE_RPP_SUBMISSION', payload: deleteTarget.id })
    toast.success('Dokumen RPP/RPM berhasil dihapus.')
    setDeleteTarget(null)
  }

  return (
    <div className="sp-page pb-24">
      {/* Header */}
      <section className="sp-hero sp-page-container pt-3 pb-3 space-y-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[18px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Upload RPP / RPM
            </h1>
            <span className="font-label-sm text-[11.5px] text-muted-foreground truncate">
              {unit?.nama || 'Unit Sekolah'} • Per Semester
            </span>
          </div>
          <Button size="sm" onClick={openNewUploadForm} className="shrink-0 rounded-full px-3">
            <Icon name="upload_file" className="text-[15px]" />
            <span>Upload</span>
          </Button>
        </div>

        {/* Statistik Ringkas Pribadi */}
        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-2xl bg-card border border-border px-2.5 py-2 text-center">
            <span className="text-[10px] text-muted-foreground font-medium block">Total</span>
            <span className="text-base font-bold text-foreground tabular-nums">{stats.total}</span>
          </div>
          <div className="rounded-2xl bg-card border border-border px-2.5 py-2 text-center">
            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium block">Review</span>
            <span className="text-base font-bold text-blue-700 dark:text-blue-300 tabular-nums">{stats.pending}</span>
          </div>
          <div className="rounded-2xl bg-card border border-border px-2.5 py-2 text-center">
            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium block">Revisi</span>
            <span className="text-base font-bold text-amber-700 dark:text-amber-300 tabular-nums">{stats.revision}</span>
          </div>
          <div className="rounded-2xl bg-card border border-border px-2.5 py-2 text-center">
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium block">Disetujui</span>
            <span className="text-base font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">{stats.approved}</span>
          </div>
        </div>
      </section>

      <div className="px-4 space-y-4">
        {/* Banner Catatan Perbaikan Aktif */}
        {revisionCount > 0 && !showForm && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-500/35 p-3.5 flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Icon name="rate_review" className="text-[18px]" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                {revisionCount} file RPP/RPM memiliki catatan perbaikan
              </p>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 leading-snug">
                Silakan baca catatan dari Kepala Sekolah pada daftar file Anda di bawah, lalu unggah file hasil perbaikan agar dapat di-approve.
              </p>
              <button
                type="button"
                onClick={() => setFilterStatus('Perlu Perbaikan')}
                className="text-[11px] font-bold text-amber-900 dark:text-amber-200 underline underline-offset-2 cursor-pointer"
              >
                Tampilkan hanya yang perlu perbaikan →
              </button>
            </div>
          </div>
        )}

        {/* Form Upload / Revisi */}
        {showForm && (
          <div ref={formSectionRef}>
            <Card className="p-4 space-y-3.5 border-primary/30 shadow-md">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-border">
                <div>
                  <h2 className="text-sm font-bold text-foreground">
                    {revisingTarget ? 'Unggah Perbaikan RPP/RPM' : 'Upload RPP / RPM Baru'}
                  </h2>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {revisingTarget
                      ? `Perbaiki catatan Kepala Sekolah untuk "${revisingTarget.title}"`
                      : `Dokumen akan dikirim ke Kepala ${unit?.nama || 'Unit'} untuk ditinjau & di-approve`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setShowForm(false); setRevisingTarget(null); setPickedFile(null); setFileError('') }}
                  aria-label="Tutup form"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted cursor-pointer"
                >
                  <Icon name="close" className="text-[18px]" />
                </button>
              </div>

              {revisingTarget?.principalNote && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-[11.5px] space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Icon name="rate_review" className="text-[15px]" />
                    Catatan Kepala Sekolah ({revisingTarget.reviewedByName || 'Kepala Sekolah'}):
                  </p>
                  <p className="leading-relaxed whitespace-pre-wrap">{revisingTarget.principalNote}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">Tahun Ajaran</label>
                    <Select
                      value={form.academicYear}
                      onChange={(e) => setForm((p) => ({ ...p, academicYear: e.target.value }))}
                      disabled={Boolean(revisingTarget)}
                    >
                      {academicYearOptions.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">Semester</label>
                    <Select
                      value={form.semester}
                      onChange={(e) => setForm((p) => ({ ...p, semester: e.target.value }))}
                      disabled={Boolean(revisingTarget)}
                    >
                      {RPP_SEMESTER_OPTIONS.map((sem) => (
                        <option key={sem} value={sem}>Semester {sem}</option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">Peran Pengampu</label>
                    <Select
                      value={form.teacherRoleType}
                      onChange={(e) => {
                        const nextRole = e.target.value
                        setForm((p) => ({
                          ...p,
                          teacherRoleType: nextRole,
                          subjectId: nextRole === 'Wali Kelas' ? '' : (defaultSubjectId || p.subjectId),
                        }))
                      }}
                    >
                      {RPP_TEACHER_ROLE_TYPES.map((rt) => (
                        <option key={rt} value={rt}>{rt}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">Jenis Dokumen</label>
                    <Select
                      value={form.docType}
                      onChange={(e) => setForm((p) => ({ ...p, docType: e.target.value }))}
                    >
                      {RPP_DOC_TYPES.map((dt) => (
                        <option key={dt} value={dt}>{dt}</option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">Kelas / Rombel</label>
                    <Select
                      value={form.classId}
                      onChange={(e) => setForm((p) => ({ ...p, classId: e.target.value }))}
                    >
                      <option value="">— Pilih Kelas —</option>
                      {availableClassesForRole.map((cls) => (
                        <option key={cls.id} value={cls.id}>{cls.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                      {form.teacherRoleType === 'Wali Kelas' ? 'Mata Pelajaran (Opsional)' : 'Mata Pelajaran'}
                    </label>
                    <Select
                      value={form.subjectId}
                      onChange={(e) => setForm((p) => ({ ...p, subjectId: e.target.value }))}
                    >
                      <option value="">
                        {form.teacherRoleType === 'Wali Kelas' ? 'Pembiasaan / Tematik Kelas' : '— Pilih Mata Pelajaran —'}
                      </option>
                      {availableSubjectsForRole.map((sub) => (
                        <option key={sub.id} value={sub.id}>{sub.name}</option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                    Judul RPP / RPM <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Contoh: RPM Matematika Kelas 6A Semester Ganjil"
                    required
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                    Ringkasan / Keterangan
                  </label>
                  <Textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Ringkasan materi pokok atau capaian semester..."
                  />
                </div>

                {revisingTarget && (
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                      Catatan Perbaikan yang Sudah Dilakukan (Opsional)
                    </label>
                    <Input
                      type="text"
                      value={form.revisionNote}
                      onChange={(e) => setForm((p) => ({ ...p, revisionNote: e.target.value }))}
                      placeholder="Contoh: Sudah menambahkan rubrik penilaian sikap dan lampiran evaluasi."
                    />
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                    File RPP / RPM <span className="text-destructive">*</span>
                    <span className="font-normal ml-1">(PDF, DOCX, DOC, JPG, PNG, WebP • Maks. 10 MB)</span>
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.doc,.jpg,.jpeg,.png,.webp"
                    onChange={handleFileChange}
                    className="block w-full text-xs text-muted-foreground file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 cursor-pointer border border-dashed border-border rounded-xl p-2 bg-muted/30"
                  />
                  {pickedFile && (
                    <p className="mt-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <Icon name="check_circle" className="text-[14px]" />
                      <span className="truncate">{pickedFile.name}</span>
                      <span className="shrink-0 font-normal">({formatRppFileSize(pickedFile.size)})</span>
                    </p>
                  )}
                  {fileError && (
                    <p className="mt-1 text-[11px] font-semibold text-destructive">{fileError}</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => { setShowForm(false); setRevisingTarget(null); setPickedFile(null); setFileError('') }}
                  >
                    Batal
                  </Button>
                  <Button type="submit" disabled={submitting} className="bg-[var(--sp-min-navy,#101f6a)] hover:opacity-95 text-white font-bold">
                    <Icon name="upload_file" className="text-[16px]" />
                    <span>
                      {submitting
                        ? 'Mengunggah…'
                        : revisingTarget
                          ? 'Kirim Ulang File Revisi'
                          : 'Kirim ke Kepala Sekolah'}
                    </span>
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {/* Filter Bar */}
        <Card className="p-3 grid grid-cols-3 gap-2">
          <Select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} aria-label="Filter Tahun Ajaran">
            <option value="all">Semua TA</option>
            {academicYearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </Select>
          <Select value={filterSemester} onChange={(e) => setFilterSemester(e.target.value)} aria-label="Filter Semester">
            <option value="all">Semua Sem.</option>
            {RPP_SEMESTER_OPTIONS.map((sem) => (
              <option key={sem} value={sem}>{sem}</option>
            ))}
          </Select>
          <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} aria-label="Filter Status">
            <option value="all">Semua Status</option>
            <option value="Menunggu Review">Menunggu</option>
            <option value="Perlu Perbaikan">Revisi</option>
            <option value="Disetujui">Disetujui</option>
          </Select>
        </Card>

        {/* Daftar Dokumen Pribadi Guru */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-xs font-bold text-foreground">
              Dokumen RPP/RPM Saya ({filteredSubmissions.length})
            </h2>
            <span className="text-[10.5px] text-muted-foreground">Hanya terlihat oleh Anda &amp; Kepala Unit</span>
          </div>

          {filteredSubmissions.length === 0 ? (
            <Card className="p-6 text-center space-y-2.5">
              <Icon name="upload_file" className="text-[36px] text-muted-foreground/60 mx-auto" />
              <p className="text-xs font-semibold text-foreground">Belum ada file RPP/RPM pada filter ini</p>
              <p className="text-[11px] text-muted-foreground">
                Klik tombol <strong>Upload</strong> di kanan atas untuk mengunggah perangkat pembelajaran semester Anda.
              </p>
              <Button size="sm" onClick={openNewUploadForm} className="mt-1">
                <Icon name="add" className="text-[15px]" />
                Upload RPP / RPM Pertama
              </Button>
            </Card>
          ) : (
            filteredSubmissions.map((item) => {
              const badgeCls = STATUS_BADGE[item.status] || STATUS_BADGE['Menunggu Review']
              const isRevision = item.status === 'Perlu Perbaikan'
              const isApproved = item.status === 'Disetujui'

              return (
                <Card
                  key={item.id}
                  className={`p-3.5 space-y-2.5 ${isRevision ? 'border-amber-500/50 bg-amber-500/[0.03]' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px] font-bold">{item.docType}</Badge>
                        <Badge variant="outline" className="text-[10px]">{item.teacherRoleType}</Badge>
                        <Badge variant="outline" className="text-[10px]">Sem. {item.semester} {item.academicYear}</Badge>
                        {Number(item.revisionCount || 0) > 0 && (
                          <Badge variant="outline" className="text-[10px]">Revisi #{item.revisionCount}</Badge>
                        )}
                      </div>
                      <h3 className="text-xs font-bold text-foreground leading-snug">{item.title}</h3>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {item.className || 'Semua Kelas'} • {item.subjectName || '-'}
                      </p>
                    </div>
                    <span className={`shrink-0 px-2.5 py-1 rounded-full border text-[10.5px] font-bold ${badgeCls}`}>
                      {item.status}
                    </span>
                  </div>

                  {/* Metadata File */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-muted/40 border border-border/70 text-[11px]">
                    <span className="flex items-center gap-1.5 min-w-0 text-foreground font-medium">
                      <Icon name="attach_file" className="text-[14px] text-primary shrink-0" />
                      <span className="truncate">{item.fileName}</span>
                    </span>
                    <span className="text-[10.5px] text-muted-foreground shrink-0">{formatRppFileSize(item.fileSize)}</span>
                  </div>

                  {/* Kotak Catatan Kepala Sekolah (tampil menonjol di halaman guru sendiri) */}
                  {item.principalNote && (
                    <div
                      className={`p-3 rounded-xl border text-[11.5px] space-y-1 ${
                        isRevision
                          ? 'bg-amber-500/12 border-amber-500/35 text-amber-900 dark:text-amber-200'
                          : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-900 dark:text-emerald-200'
                      }`}
                    >
                      <p className="font-bold text-[11px] flex items-center gap-1.5">
                        <Icon name={isRevision ? 'rate_review' : 'check_circle'} className="text-[14px]" />
                        {isRevision ? 'Catatan Perbaikan dari Kepala Sekolah' : 'Catatan Persetujuan Kepala Sekolah'}
                      </p>
                      <p className="leading-relaxed whitespace-pre-wrap">{item.principalNote}</p>
                      <p className="text-[10px] opacity-80">
                        {item.reviewedByName || 'Kepala Sekolah'} • {formatDateTime(item.reviewedAt)}
                      </p>
                    </div>
                  )}

                  {/* Aksi */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewItem(item)}
                      className="flex-1 min-w-[110px]"
                    >
                      <Icon name="visibility" className="text-[15px]" />
                      <span>Pratinjau</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => downloadRppSubmissionFile(item, { unit, settings: state.settings })}
                    >
                      <Icon name="download" className="text-[15px]" />
                      <span>Unduh</span>
                    </Button>
                    {isRevision && (
                      <Button
                        size="sm"
                        onClick={() => openRevisionUploadForm(item)}
                        className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white font-bold"
                      >
                        <Icon name="upload_file" className="text-[15px]" />
                        <span>Unggah File Perbaikan</span>
                      </Button>
                    )}
                    {!isApproved && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeleteTarget(item)}
                        aria-label="Hapus dokumen"
                        className="text-destructive hover:bg-destructive/10 px-2"
                      >
                        <Icon name="delete" className="text-[16px]" />
                      </Button>
                    )}
                  </div>
                </Card>
              )
            })
          )}
        </section>
      </div>

      {/* Modal Pratinjau (Guru Read-only + Unduh + Tombol Unggah Perbaikan) */}
      <RppPreviewModal
        isOpen={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        submission={previewItem}
        unit={unit}
        settings={state.settings}
        canReview={false}
        onRequestRevisionUpload={openRevisionUploadForm}
      />

      <ConfirmDialog
        show={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Hapus Dokumen RPP/RPM?"
        message={
          <>
            Dokumen berikut akan dihapus dari daftar unggahan Anda:
            <span className="mt-1 block font-semibold text-foreground">{deleteTarget?.title}</span>
          </>
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        confirmIcon="delete"
        variant="danger"
      />
    </div>
  )
}

export default MobileRppRpmPage
