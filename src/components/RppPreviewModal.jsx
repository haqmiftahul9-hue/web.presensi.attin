import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import {
  detectRppFileKind,
  formatRppFileSize,
  resolveRppReadableUrl,
  dataUrlToBlobUrl,
  dataUrlToBytes,
  extractDocxPreviewHtml,
  buildMockRppPreviewHtml,
  downloadRppSubmissionFile,
} from '../services/rppService.js'

const STATUS_STYLE = {
  Disetujui: {
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    box: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200',
    icon: 'check_circle',
  },
  'Perlu Perbaikan': {
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
    box: 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200',
    icon: 'rate_review',
  },
  'Menunggu Review': {
    badge: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    box: 'bg-blue-500/10 border-blue-500/25 text-blue-900 dark:text-blue-200',
    icon: 'hourglass_empty',
  },
}

const A4_WIDTH = 794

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

/**
 * Modal Pratinjau & Review RPP/RPM responsif (Desktop & Mobile).
 * - Menampilkan isi berkas PDF, DOCX (A4 reader di sisi klien), Gambar (dengan zoom),
 *   atau lembar pratinjau resmi untuk data contoh (seed).
 * - Menampilkan riwayat review & catatan perbaikan secara kronologis.
 * - Menampilkan panel keputusan Approve / Minta Perbaikan KHUSUS untuk Kepala Sekolah
 *   pada unit yang sama selama status belum Disetujui.
 */
function RppPreviewModal({
  isOpen,
  onClose,
  submission,
  unit = null,
  settings = {},
  canReview = false,
  onReview,
  onRequestRevisionUpload,
  initialFocusReview = null, // null | 'approve' | 'revision'
}) {
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [resolvedUrl, setResolvedUrl] = useState('')
  const [pdfBlobUrl, setPdfBlobUrl] = useState('')
  const [htmlPreview, setHtmlPreview] = useState('')
  const [zoom, setZoom] = useState(1)
  const [fitToScreen, setFitToScreen] = useState(true)
  const [containerWidth, setContainerWidth] = useState(560)
  const [downloading, setDownloading] = useState(false)
  const [reviewNote, setReviewNote] = useState('')
  const [noteError, setNoteError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [activeSideTab, setActiveSideTab] = useState('info') // 'info' | 'history'

  const containerRef = useRef(null)
  const noteInputRef = useRef(null)

  const fileKind = useMemo(() => {
    if (!submission) return 'other'
    return detectRppFileKind(submission)
  }, [submission])

  const hasRealFile = Boolean(submission?.fileUrl || submission?.filePath)

  useEffect(() => {
    if (!isOpen) return undefined
    setZoom(1)
    setFitToScreen(true)
    setNoteError('')
    setReviewNote(submission?.status === 'Perlu Perbaikan' ? (submission?.principalNote || '') : '')
    setActiveSideTab('info')
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [isOpen, submission?.id, onClose])

  useEffect(() => {
    if (isOpen && initialFocusReview === 'revision' && canReview && noteInputRef.current) {
      const t = setTimeout(() => noteInputRef.current?.focus(), 120)
      return () => clearTimeout(t)
    }
    return undefined
  }, [isOpen, initialFocusReview, canReview])

  useEffect(() => {
    if (!isOpen) return undefined
    const el = containerRef.current
    if (!el) return undefined
    const updateWidth = () => setContainerWidth(Math.max(240, el.clientWidth - 28))
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(updateWidth)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isOpen, htmlPreview])

  // Muat pratinjau dokumen secara aman (signed URL / Blob PDF / ekstraksi DOCX / HTML seed)
  useEffect(() => {
    if (!isOpen || !submission) return undefined
    let active = true
    let createdBlobUrl = ''

    const loadPreview = async () => {
      setLoadingPreview(true)
      setPreviewError('')
      setResolvedUrl('')
      setPdfBlobUrl('')
      setHtmlPreview('')

      try {
        if (!hasRealFile) {
          if (active) setHtmlPreview(buildMockRppPreviewHtml(submission, { unit, settings }))
          return
        }

        const url = await resolveRppReadableUrl(submission, 3600)
        if (!active) return
        if (!url) {
          setHtmlPreview(buildMockRppPreviewHtml(submission, { unit, settings }))
          return
        }
        setResolvedUrl(url)

        if (fileKind === 'pdf') {
          if (url.startsWith('data:')) {
            createdBlobUrl = dataUrlToBlobUrl(url) || ''
            if (active) setPdfBlobUrl(createdBlobUrl || url)
          } else {
            if (active) setPdfBlobUrl(url)
          }
        } else if (fileKind === 'docx') {
          let buf = null
          if (url.startsWith('data:')) {
            const decoded = dataUrlToBytes(url)
            buf = decoded ? decoded.bytes.buffer : null
          } else {
            const res = await fetch(url)
            if (res.ok) buf = await res.arrayBuffer()
          }
          if (!buf) {
            if (active) setPreviewError('Tidak dapat membaca isi dokumen Word (.docx). Silakan unduh file untuk melihat isinya.')
            return
          }
          const extracted = await extractDocxPreviewHtml(buf, submission.title || submission.fileName)
          if (active) {
            if (extracted) setHtmlPreview(extracted)
            else setPreviewError('Struktur dokumen Word tidak dapat dipratinjau otomatis. Gunakan tombol Unduh untuk membuka di Microsoft Word.')
          }
        } else if (fileKind === 'doc') {
          if (active) setPreviewError('Format Word lama (.doc) tidak mendukung pratinjau langsung di browser. Gunakan tombol Unduh untuk membuka dokumen.')
        }
      } catch (err) {
        if (active) {
          setPreviewError(err?.message || 'Gagal memuat pratinjau dokumen. Silakan unduh file untuk membukanya.')
        }
      } finally {
        if (active) setLoadingPreview(false)
      }
    }

    loadPreview()
    return () => {
      active = false
      if (createdBlobUrl) {
        try { URL.revokeObjectURL(createdBlobUrl) } catch { /* ignore */ }
      }
    }
  }, [isOpen, submission?.id, submission?.fileUrl, submission?.filePath, submission?.updatedAt, hasRealFile, fileKind, unit, settings])

  if (!isOpen || !submission) return null

  const statusMeta = STATUS_STYLE[submission.status] || STATUS_STYLE['Menunggu Review']
  const htmlScale = fitToScreen ? Math.min(1, containerWidth / A4_WIDTH) : 1
  const historyList = Array.isArray(submission.reviewHistory) ? [...submission.reviewHistory].reverse() : []

  const handleDownload = async () => {
    setDownloading(true)
    try {
      await downloadRppSubmissionFile(submission, { unit, settings })
    } finally {
      setDownloading(false)
    }
  }

  const handleOpenExternal = async () => {
    if (pdfBlobUrl && !pdfBlobUrl.startsWith('data:')) {
      window.open(pdfBlobUrl, '_blank', 'noopener,noreferrer')
      return
    }
    if (resolvedUrl && !resolvedUrl.startsWith('data:')) {
      window.open(resolvedUrl, '_blank', 'noopener,noreferrer')
      return
    }
    if (htmlPreview) {
      const blob = new Blob([htmlPreview], { type: 'text/html;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener,noreferrer')
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      return
    }
    await handleDownload()
  }

  const submitDecision = async (decision) => {
    if (!canReview || !onReview) return
    const cleanNote = reviewNote.trim()
    if (decision === 'revision' && !cleanNote) {
      setNoteError('Catatan perbaikan wajib diisi agar guru mengetahui bagian yang harus diperbaiki.')
      noteInputRef.current?.focus()
      return
    }
    setNoteError('')
    setSubmitting(true)
    try {
      await onReview({ id: submission.id, decision, note: cleanNote })
    } finally {
      setSubmitting(false)
    }
  }

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rpp-preview-title"
      className="fixed inset-0 z-[110] flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs overscroll-contain"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-6xl bg-card rounded-2xl shadow-2xl border border-border flex flex-col max-h-[95dvh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-border flex items-start sm:items-center justify-between gap-3 bg-muted/40">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <Icon name={fileKind === 'pdf' ? 'picture_as_pdf' : 'description'} className="text-[20px]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 id="rpp-preview-title" className="text-sm sm:text-base font-bold text-foreground truncate max-w-[65vw] sm:max-w-[460px]">
                  {submission.title}
                </h2>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold shrink-0 ${statusMeta.badge}`}>
                  <Icon name={statusMeta.icon} className="text-[12px]" />
                  {submission.status}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                {submission.teacherName} • {submission.teacherRoleType} • {submission.docType} Semester {submission.semester} {submission.academicYear}
                {Number(submission.revisionCount || 0) > 0 ? ` • Revisi ke-${submission.revisionCount}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau RPP/RPM"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        {/* Body Split: Dokumen (kiri/atas) + Info & Review Panel (kanan/bawah) */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
          {/* Area Pratinjau Dokumen */}
          <div className="flex-1 min-w-0 flex flex-col border-b lg:border-b-0 lg:border-r border-border bg-slate-200/80 dark:bg-black/40">
            {/* Toolbar File */}
            <div className="px-3.5 py-2 bg-card/95 border-b border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Icon name="attach_file" className="text-[15px] text-primary shrink-0" />
                <span className="font-semibold text-foreground truncate max-w-[180px] sm:max-w-[300px]">
                  {submission.fileName}
                </span>
                <span className="text-[10.5px] text-muted-foreground shrink-0">
                  ({formatRppFileSize(submission.fileSize)})
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {Boolean(htmlPreview) && (
                  <button
                    type="button"
                    onClick={() => setFitToScreen((v) => !v)}
                    className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-semibold text-foreground inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Icon name={fitToScreen ? 'zoom_in' : 'zoom_out'} className="text-[14px]" />
                    <span className="hidden sm:inline">{fitToScreen ? '100%' : 'Pas Layar'}</span>
                  </button>
                )}
                {fileKind === 'image' && hasRealFile && (
                  <div className="flex items-center gap-1 bg-background border border-border rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.2))}
                      className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label="Perkecil gambar"
                    >
                      <Icon name="zoom_out" className="text-[14px]" />
                    </button>
                    <span className="text-[10px] font-mono px-1 text-muted-foreground">{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.5, z + 0.2))}
                      className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label="Perbesar gambar"
                    >
                      <Icon name="zoom_in" className="text-[14px]" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleOpenExternal}
                  className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-semibold text-foreground inline-flex items-center gap-1 cursor-pointer"
                  title="Buka di tab baru"
                >
                  <Icon name="open_in_new" className="text-[14px]" />
                  <span className="hidden sm:inline">Tab Baru</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={downloading}
                  className="h-8 px-3 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Icon name="download" className="text-[14px]" />
                  <span>{downloading ? 'Memuat…' : 'Unduh'}</span>
                </button>
              </div>
            </div>

            {/* Viewer Viewport */}
            <div
              ref={containerRef}
              className="flex-1 overflow-auto p-3 flex flex-col items-center justify-start min-h-[300px] sm:min-h-[420px] lg:min-h-0 max-h-[55dvh] lg:max-h-none overscroll-contain relative"
            >
              {loadingPreview && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/60 backdrop-blur-2xs">
                  <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                  <span className="text-xs font-medium text-muted-foreground">Memuat pratinjau dokumen…</span>
                </div>
              )}

              {previewError ? (
                <div className="my-auto max-w-md text-center p-6 rounded-2xl bg-card border border-border shadow-xs space-y-3">
                  <Icon name="description" className="text-[38px] text-primary mx-auto" />
                  <p className="text-xs font-bold text-foreground">{submission.fileName}</p>
                  <p className="text-[11.5px] text-muted-foreground leading-relaxed">{previewError}</p>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Icon name="download" className="text-[15px]" />
                    Unduh File Asli
                  </button>
                </div>
              ) : pdfBlobUrl && fileKind === 'pdf' && hasRealFile ? (
                <div className="w-full h-[50dvh] lg:h-full min-h-[360px] bg-white rounded-xl overflow-hidden border border-border shadow-md">
                  <iframe
                    src={pdfBlobUrl}
                    title={`Pratinjau PDF ${submission.fileName}`}
                    className="w-full h-full border-0 bg-white"
                  />
                </div>
              ) : fileKind === 'image' && resolvedUrl && hasRealFile ? (
                <div className="p-2 flex items-center justify-center my-auto">
                  <img
                    src={resolvedUrl}
                    alt={submission.fileName}
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                    className="max-w-full max-h-[60dvh] object-contain rounded-xl shadow-md border border-border bg-white transition-transform duration-150"
                  />
                </div>
              ) : htmlPreview ? (
                <div
                  className="bg-white shadow-lg border border-slate-300 overflow-hidden shrink-0 rounded-sm"
                  style={{
                    width: `${Math.round(A4_WIDTH * htmlScale)}px`,
                    height: `${Math.round(980 * htmlScale)}px`,
                  }}
                >
                  <iframe
                    title={`Pratinjau ${submission.title}`}
                    srcDoc={htmlPreview}
                    sandbox=""
                    style={{
                      width: `${A4_WIDTH}px`,
                      height: '980px',
                      border: 'none',
                      transform: `scale(${htmlScale})`,
                      transformOrigin: 'top left',
                      display: 'block',
                      backgroundColor: '#fff',
                    }}
                  />
                </div>
              ) : null}
            </div>
          </div>

          {/* Panel Kanan: Metadata, Catatan & Keputusan Kepala Sekolah */}
          <aside className="w-full lg:w-[360px] shrink-0 bg-card flex flex-col lg:overflow-y-auto overscroll-contain">
            <div className="px-4 pt-3 pb-2 border-b border-border flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveSideTab('info')}
                className={`flex-1 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  activeSideTab === 'info'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                }`}
              >
                Detail &amp; Review
              </button>
              <button
                type="button"
                onClick={() => setActiveSideTab('history')}
                className={`flex-1 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  activeSideTab === 'history'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                }`}
              >
                Riwayat ({historyList.length})
              </button>
            </div>

            {activeSideTab === 'info' ? (
              <div className="p-4 flex flex-col gap-3.5 text-xs">
                {/* Metadata Ringkas */}
                <dl className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-muted/40 border border-border">
                  <div>
                    <dt className="text-[10.5px] text-muted-foreground font-medium">Guru Penyusun</dt>
                    <dd className="font-bold text-foreground mt-0.5 leading-snug">{submission.teacherName}</dd>
                    {submission.teacherNiy && (
                      <dd className="text-[10.5px] font-mono text-muted-foreground">NIY {submission.teacherNiy}</dd>
                    )}
                  </div>
                  <div>
                    <dt className="text-[10.5px] text-muted-foreground font-medium">Peran</dt>
                    <dd className="font-semibold text-foreground mt-0.5">{submission.teacherRoleType}</dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] text-muted-foreground font-medium">Kelas</dt>
                    <dd className="font-semibold text-foreground mt-0.5">{submission.className || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] text-muted-foreground font-medium">Mapel / Bidang</dt>
                    <dd className="font-semibold text-foreground mt-0.5">{submission.subjectName || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] text-muted-foreground font-medium">Semester</dt>
                    <dd className="font-semibold text-foreground mt-0.5">{submission.semester} • {submission.academicYear}</dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] text-muted-foreground font-medium">Diunggah / Revisi</dt>
                    <dd className="font-semibold text-foreground mt-0.5">
                      {Number(submission.revisionCount || 0) > 0 ? `Revisi ke-${submission.revisionCount}` : 'Unggahan ke-1'}
                    </dd>
                  </div>
                </dl>

                {submission.description && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">Deskripsi Singkat</p>
                    <p className="text-[11.5px] text-foreground leading-relaxed bg-muted/30 p-2.5 rounded-xl border border-border/70">
                      {submission.description}
                    </p>
                  </div>
                )}

                {/* Catatan Kepala Sekolah Saat Ini (Tampak di Guru & Kepala Sekolah) */}
                {submission.principalNote && (
                  <div className={`p-3 rounded-xl border space-y-1.5 ${statusMeta.box}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                        <Icon name={statusMeta.icon} className="text-[15px]" />
                        {submission.status === 'Perlu Perbaikan'
                          ? 'Catatan Perbaikan Kepala Sekolah'
                          : 'Catatan Persetujuan'}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed whitespace-pre-wrap">{submission.principalNote}</p>
                    <p className="text-[10px] opacity-80">
                      {submission.reviewedByName || 'Kepala Sekolah'} • {formatDateTime(submission.reviewedAt)}
                    </p>
                  </div>
                )}

                {/* Tombol Perbaikan untuk Guru jika status Perlu Perbaikan */}
                {!canReview && submission.status === 'Perlu Perbaikan' && onRequestRevisionUpload && (
                  <button
                    type="button"
                    onClick={() => onRequestRevisionUpload(submission)}
                    className="w-full h-10 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                  >
                    <Icon name="upload_file" className="text-[17px]" />
                    Unggah File Perbaikan Sekarang
                  </button>
                )}

                {/* Badge Terkunci bila sudah Disetujui */}
                {submission.status === 'Disetujui' && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-800 dark:text-emerald-200 flex items-start gap-2 text-[11.5px]">
                    <Icon name="lock" className="text-[16px] shrink-0 mt-0.5" />
                    <span className="leading-snug">
                      Dokumen telah <strong>disetujui Kepala Sekolah</strong> dan terkunci sebagai arsip resmi semester.
                    </span>
                  </div>
                )}

                {/* Panel Keputusan KHUSUS Kepala Sekolah Unit yang Sama */}
                {canReview && submission.status !== 'Disetujui' && (
                  <div className="pt-3 border-t border-border space-y-3">
                    <div className="flex items-center gap-1.5">
                      <Icon name="verified_user" className="text-[16px] text-primary" />
                      <h3 className="text-xs font-bold text-foreground">Keputusan Kepala Sekolah Unit</h3>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="rpp-review-note" className="text-[11px] font-semibold text-muted-foreground block">
                        Catatan Pemeriksaan <span className="text-amber-600">(Wajib jika Minta Perbaikan)</span>
                      </label>
                      <textarea
                        ref={noteInputRef}
                        id="rpp-review-note"
                        rows={3}
                        value={reviewNote}
                        onChange={(e) => {
                          setReviewNote(e.target.value)
                          if (noteError) setNoteError('')
                        }}
                        placeholder="Contoh: Mohon lengkapi rubrik asesmen sumatif dan alokasi waktu pada pertemuan ke-3..."
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
                      />
                      {noteError && (
                        <p className="text-[11px] font-semibold text-destructive">{noteError}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitDecision('approve')}
                        className="w-full h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-colors disabled:opacity-60"
                      >
                        <Icon name="check_circle" className="text-[17px]" />
                        {submitting ? 'Memproses…' : 'Setujui RPP/RPM (Approve)'}
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitDecision('revision')}
                        className="w-full h-10 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-colors disabled:opacity-60"
                      >
                        <Icon name="rate_review" className="text-[17px]" />
                        {submitting ? 'Memproses…' : 'Minta Perbaikan (Beri Catatan)'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 space-y-2.5 text-xs">
                {historyList.length === 0 ? (
                  <p className="text-muted-foreground text-center py-6">Belum ada riwayat review.</p>
                ) : (
                  historyList.map((entry) => {
                    const meta = STATUS_STYLE[entry.status] || STATUS_STYLE['Menunggu Review']
                    return (
                      <div key={entry.id} className="p-3 rounded-xl bg-muted/35 border border-border space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badge}`}>
                            {entry.status}
                          </span>
                          <span className="text-[10px] text-muted-foreground">{formatDateTime(entry.at)}</span>
                        </div>
                        <p className="text-[11px] font-bold text-foreground">
                          {entry.actorName || '-'} <span className="font-normal text-muted-foreground">({entry.actorRole || '-'})</span>
                        </p>
                        {entry.note && (
                          <p className="text-[11.5px] text-foreground/90 leading-snug whitespace-pre-wrap">{entry.note}</p>
                        )}
                        {entry.fileName && (
                          <p className="text-[10px] font-mono text-muted-foreground truncate">File: {entry.fileName}</p>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode
}

export default RppPreviewModal
