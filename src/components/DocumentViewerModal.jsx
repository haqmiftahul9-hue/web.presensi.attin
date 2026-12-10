import { useState, useEffect, useMemo, useRef } from 'react'
import Icon from './Icon.jsx'
import {
  resolveDocumentUrl,
  getAttachmentName,
  getAttachmentUrl,
  hasAttachment,
  isImageDocument,
  isPdfDocument,
  formatDocumentSize,
  downloadAttachmentFile,
} from '../services/leaveAttachmentService.js'
import { isFormCutiEligible } from '../data/jenisIzinCuti.js'
import {
  buildFormCutiPreviewHtml,
  downloadFormCutiPDF,
  getFormCutiFileName,
} from '../utils/generateFormCutiPDF.js'
import { useSimPresOptional } from '../store/simPresStore.jsx'
import { safeAttachmentUrl, resolveReadableStorageUrl } from '../utils/safeUrl.js'
import { supabase } from '../lib/supabaseClient.js'

const A4_WIDTH = 595
const A4_MIN_HEIGHT = 842

function DocumentViewerModal({ isOpen, onClose, leave, mode = 'auto' }) {
  const ctx = useSimPresOptional()
  const formCutiEligible = isFormCutiEligible(leave?.jenis)
  const punyaLampiran = Boolean(leave && hasAttachment(leave))

  const resolvedDefaultTab = useMemo(() => {
    if (mode === 'form-cuti') return 'form-cuti'
    if (mode === 'lampiran') return 'lampiran'
    if (formCutiEligible && !punyaLampiran) return 'form-cuti'
    if (formCutiEligible && punyaLampiran) return 'form-cuti'
    return 'lampiran'
  }, [mode, formCutiEligible, punyaLampiran])

  const [loading, setLoading] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [gagalMuat, setGagalMuat] = useState(false)
  const [fitToScreen, setFitToScreen] = useState(true)
  const [containerWidth, setContainerWidth] = useState(540)
  const [formHeight, setFormHeight] = useState(A4_MIN_HEIGHT)
  const [downloading, setDownloading] = useState(false)
  const [signedDocUrl, setSignedDocUrl] = useState('')
  const [activeDocType, setActiveDocType] = useState(() => resolvedDefaultTab)

  const containerRef = useRef(null)
  const formIframeRef = useRef(null)

  useEffect(() => {
    if (isOpen) {
      setLoading(true)
      setZoom(1)
      setGagalMuat(false)
      setFitToScreen(true)
      setFormHeight(A4_MIN_HEIGHT)
      setActiveDocType(resolvedDefaultTab)
    }
  }, [isOpen, leave, resolvedDefaultTab])

  // Tutup dengan tombol Escape untuk aksesibilitas keyboard
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return undefined
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  // Pengukuran lebar kontainer agar A4 preview otomatis pas di HP maupun Desktop
  useEffect(() => {
    if (!isOpen || activeDocType !== 'form-cuti') return undefined
    const el = containerRef.current
    if (!el) return undefined
    const updateWidth = () => {
      const inner = Math.max(240, el.clientWidth - 28)
      setContainerWidth(inner)
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(updateWidth)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isOpen, activeDocType])

  // Segarkan signed URL dari bucket privat saat pratinjau lampiran dibuka
  useEffect(() => {
    let active = true
    setSignedDocUrl('')
    if (!isOpen || activeDocType !== 'lampiran' || !leave) return undefined
    const raw = resolveDocumentUrl(leave)
    if (raw && /^https:/i.test(raw)) {
      resolveReadableStorageUrl(supabase, raw).then((resolved) => {
        if (active && resolved) setSignedDocUrl(resolved)
      })
    }
    return () => { active = false }
  }, [isOpen, activeDocType, leave])

  // Pastikan spinner pada iframe PDF eksternal tidak menggantung bila browser mobile tidak memicu onLoad
  useEffect(() => {
    if (!isOpen || activeDocType !== 'lampiran') return undefined
    const timer = setTimeout(() => setLoading(false), 2600)
    return () => clearTimeout(timer)
  }, [isOpen, activeDocType, leave])

  const staff = useMemo(() => {
    if (!leave) return {}
    const fromStore = ctx?.state?.staff?.find((s) =>
      (leave.niy && s.niy === leave.niy) ||
      (leave.staffId != null && String(s.id) === String(leave.staffId)),
    )
    if (fromStore) return fromStore
    return {
      id: leave.staffId,
      niy: leave.niy || '',
      name: leave.name || leave.staffName || 'Pegawai',
      role: leave.role || leave.jabatan || 'Guru',
      unitId: leave.unitId,
      kontak: leave.telpCuti,
      alamat: leave.alamatCuti,
    }
  }, [ctx?.state?.staff, leave])

  const unit = useMemo(() => {
    if (!leave) return null
    const uid = staff?.unitId || leave.unitId
    return ctx?.state?.units?.find((u) => u.id === uid) || (leave.unitName ? { id: uid, nama: leave.unitName } : null)
  }, [ctx?.state?.units, staff?.unitId, leave])

  const formFileName = useMemo(
    () => (leave ? getFormCutiFileName({ leave, staff }) : 'Form_Cuti.pdf'),
    [leave, staff],
  )

  const formPreviewHtml = useMemo(() => {
    if (!leave || activeDocType !== 'form-cuti') return ''
    return buildFormCutiPreviewHtml({
      leave,
      staff,
      unit,
      settings: ctx?.state?.settings || {},
      allStaff: ctx?.state?.staff || [],
      allLeaves: ctx?.state?.leaves || [],
    })
  }, [leave, activeDocType, staff, unit, ctx?.state?.settings, ctx?.state?.staff, ctx?.state?.leaves])

  if (!isOpen || !leave) return null

  const isFormCutiMode = activeDocType === 'form-cuti' && formCutiEligible
  const showDocSwitcher = formCutiEligible && punyaLampiran

  const fileName = getAttachmentName(leave) || 'surat_pengajuan_izin.pdf'
  const fileSize = leave.lampiranUkuran || leave.lampiran_ukuran || null
  const urlAsli = getAttachmentUrl(leave)
  const rawDocumentUrl = resolveDocumentUrl(leave)
  const documentUrl = signedDocUrl || rawDocumentUrl
  const isSvg = documentUrl.startsWith('data:image/svg+xml') || documentUrl.endsWith('.svg')
  const isPdf = !isSvg && (isPdfDocument(documentUrl) || (isPdfDocument(fileName) && !documentUrl.startsWith('data:image/')))
  const isImage = isSvg || isImageDocument(documentUrl) || (isImageDocument(fileName) && !isPdf)
  const adaBerkasAsli = Boolean(urlAsli)
  const bisaPratinjau = isImage || isPdf

  const formScale = fitToScreen ? Math.min(1.15, containerWidth / A4_WIDTH) : 1

  const handleFormIframeLoad = () => {
    setLoading(false)
    try {
      const body = formIframeRef.current?.contentDocument?.body
      if (body && body.scrollHeight > 200) {
        setFormHeight(Math.max(A4_MIN_HEIGHT, body.scrollHeight + 20))
      }
    } catch {
      /* fallback ke tinggi standar A4 */
    }
  }

  const handleDownload = async () => {
    setDownloading(true)
    try {
      if (isFormCutiMode) {
        await downloadFormCutiPDF({
          leave,
          staff,
          unit,
          settings: ctx?.state?.settings || {},
          allStaff: ctx?.state?.staff || [],
        })
      } else {
        await downloadAttachmentFile(documentUrl, fileName)
      }
    } catch (err) {
      console.error('Gagal mengunduh dokumen:', err)
      if (!isFormCutiMode) {
        const safe = safeAttachmentUrl(documentUrl)
        if (safe) window.open(safe, '_blank', 'noopener,noreferrer')
      }
    } finally {
      setDownloading(false)
    }
  }

  const handleOpenExternal = async () => {
    if (isFormCutiMode) {
      const blob = new Blob([formPreviewHtml], { type: 'text/html;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener,noreferrer')
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      return
    }
    const safeDoc = (await resolveReadableStorageUrl(supabase, documentUrl)) || safeAttachmentUrl(documentUrl)
    if (safeDoc) window.open(safeDoc, '_blank', 'noopener,noreferrer')
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-viewer-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-5 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200 overscroll-contain"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl bg-card rounded-2xl shadow-2xl border border-border flex flex-col max-h-[94vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between bg-muted/40 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              isFormCutiMode
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                : 'bg-primary/10 border-primary/20 text-primary'
            }`}>
              <Icon name={isFormCutiMode ? 'picture_as_pdf' : 'description'} className="text-[20px]" />
            </div>
            <div className="min-w-0">
              <h2 id="doc-viewer-title" className="text-sm sm:text-base font-bold text-foreground truncate">
                {isFormCutiMode
                  ? 'Pratinjau Formulir Permohonan Cuti Resmi'
                  : 'Pratinjau Surat Izin &amp; Lampiran'}
              </h2>
              <p className="text-[11px] text-muted-foreground truncate">
                {leave.name ? `${leave.name} • ` : ''}{leave.jenis}{leave.periode ? ` (${leave.periode})` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
            title="Tutup pratinjau"
            aria-label="Tutup pratinjau"
            type="button"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        {/* Switcher bila pengajuan cuti juga memiliki berkas lampiran */}
        {showDocSwitcher && (
          <div className="px-4 sm:px-5 py-2 bg-muted/20 border-b border-border/60 flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setLoading(true); setActiveDocType('form-cuti') }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                isFormCutiMode
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name="picture_as_pdf" className="text-[14px]" />
              <span>Formulir Cuti Resmi</span>
            </button>
            <button
              type="button"
              onClick={() => { setLoading(true); setGagalMuat(false); setActiveDocType('lampiran') }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                !isFormCutiMode
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name="attach_file" className="text-[14px]" />
              <span>Surat Lampiran</span>
            </button>
          </div>
        )}

        {/* Bar Informasi Berkas & Kontrol Zoom */}
        <div className="px-4 sm:px-5 py-2.5 bg-secondary/30 border-b border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[15px] text-primary shrink-0">
              {isFormCutiMode ? 'picture_as_pdf' : 'attach_file'}
            </span>
            <span className="font-semibold text-foreground truncate max-w-[220px] sm:max-w-[380px]">
              {isFormCutiMode ? formFileName : fileName}
            </span>
            {!isFormCutiMode && fileSize ? (
              <span className="text-[11px] text-muted-foreground shrink-0">
                ({formatDocumentSize(fileSize)})
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground shrink-0 hidden sm:inline">
                {isFormCutiMode ? '(A4 Portrait • Siap Unduh PDF)' : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isFormCutiMode && (
              <button
                type="button"
                onClick={() => setFitToScreen((v) => !v)}
                className="h-8 px-2.5 rounded-lg bg-card hover:bg-muted border border-border text-[11px] font-semibold text-foreground flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Icon name={fitToScreen ? 'zoom_in' : 'zoom_out'} className="text-[14px]" />
                <span>{fitToScreen ? 'Perbesar 100%' : 'Pas Layar'}</span>
              </button>
            )}
            {!isFormCutiMode && isImage && (
              <div className="flex items-center gap-1 bg-card border border-border/80 rounded-lg p-0.5 mr-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))}
                  className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground rounded cursor-pointer"
                  title="Perkecil"
                >
                  <Icon name="zoom_out" className="text-[16px]" />
                </button>
                <span className="text-[10px] font-mono px-1 text-muted-foreground">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, z + 0.2))}
                  className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground rounded cursor-pointer"
                  title="Perbesar"
                >
                  <Icon name="zoom_in" className="text-[16px]" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleOpenExternal}
              className="h-8 px-2.5 rounded-lg bg-card hover:bg-muted border border-border text-[11px] font-semibold text-foreground flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Buka di tab baru"
            >
              <Icon name="open_in_new" className="text-[14px]" />
              <span className="hidden sm:inline">Buka Tab Baru</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="h-8 px-3 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
              title={isFormCutiMode ? 'Unduh Formulir Cuti (PDF)' : 'Unduh dokumen'}
            >
              <Icon name="download" className="text-[14px]" />
              <span>{downloading ? 'Mengunduh...' : (isFormCutiMode ? 'Unduh PDF' : 'Unduh')}</span>
            </button>
          </div>
        </div>

        {/* Content Viewer Body */}
        <div
          ref={containerRef}
          className="flex-1 overflow-auto p-3 sm:p-4 flex flex-col items-center justify-start bg-slate-200/80 dark:bg-black/40 min-h-[340px] sm:min-h-[480px] relative overscroll-contain"
        >
          {isFormCutiMode ? (
            <div
              className="mx-auto bg-white shadow-xl border border-slate-300 overflow-hidden shrink-0"
              style={{
                width: `${Math.round(A4_WIDTH * formScale)}px`,
                height: `${Math.round(formHeight * formScale)}px`,
              }}
            >
              <iframe
                ref={formIframeRef}
                title={`Pratinjau ${formFileName}`}
                srcDoc={formPreviewHtml}
                sandbox="allow-same-origin"
                onLoad={handleFormIframeLoad}
                style={{
                  width: `${A4_WIDTH}px`,
                  height: `${formHeight}px`,
                  border: 'none',
                  transform: `scale(${formScale})`,
                  transformOrigin: 'top left',
                  display: 'block',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>
          ) : (
            <div className="w-full flex-1 flex flex-col items-center justify-center relative">
              {loading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/50 backdrop-blur-2xs z-10 rounded-xl">
                  <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin"></div>
                  <span className="text-xs text-muted-foreground font-medium">Memuat pratinjau dokumen…</span>
                </div>
              )}
              {!adaBerkasAsli && (
                <div className="w-full mb-3 z-10">
                  <p className="rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 px-3 py-2 text-[11px] leading-snug">
                    Pengajuan ini tidak menyimpan berkas yang diunggah pengguna, jadi yang tampil adalah pratinjau surat resmi. Lampirkan berkas surat pada pengajuan agar bukti dapat diverifikasi.
                  </p>
                </div>
              )}
              {gagalMuat ? (
                <div className="flex flex-col items-center justify-center gap-2 text-center px-4 py-8">
                  <span className="material-symbols-outlined text-[34px] text-muted-foreground/70">broken_image</span>
                  <p className="text-xs font-semibold text-foreground">Berkas tidak dapat ditampilkan di pratinjau</p>
                  <p className="text-[11px] text-muted-foreground max-w-sm leading-snug">
                    Format berkas mungkin tidak didukung peramban ini. Gunakan tombol &ldquo;Buka Tab Baru&rdquo; atau &ldquo;Unduh&rdquo; untuk melihat berkas asli.
                  </p>
                </div>
              ) : isImage ? (
                <div className="relative max-w-full max-h-full flex items-center justify-center overflow-auto p-2">
                  <img
                    src={documentUrl}
                    alt={`Lampiran ${fileName}`}
                    onLoad={() => setLoading(false)}
                    onError={() => { setLoading(false); setGagalMuat(true) }}
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                    className="max-w-full max-h-[62vh] object-contain rounded-lg shadow-md border border-border/60 transition-transform duration-150 bg-white"
                  />
                </div>
              ) : isPdf ? (
                <div className="w-full flex flex-col gap-2">
                  <div className="w-full h-[60vh] flex flex-col bg-card rounded-xl overflow-hidden border border-border/80">
                    <iframe
                      src={documentUrl}
                      title={`Dokumen PDF ${fileName}`}
                      className="w-full flex-1 border-0 bg-white"
                      onLoad={() => setLoading(false)}
                      onError={() => { setLoading(false); setGagalMuat(true) }}
                    />
                  </div>
                  <p className="text-[10.5px] text-muted-foreground text-center">
                    Jika PDF tidak tampil di layar perangkat mobile Anda, gunakan tombol &ldquo;Unduh&rdquo; atau &ldquo;Buka Tab Baru&rdquo; di bawah.
                  </p>
                </div>
              ) : bisaPratinjau ? (
                <div className="relative max-w-full max-h-full flex items-center justify-center overflow-auto p-2">
                  <img
                    src={documentUrl}
                    alt={`Lampiran ${fileName}`}
                    onLoad={() => setLoading(false)}
                    onError={() => { setLoading(false); setGagalMuat(true) }}
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                    className="max-w-full max-h-[62vh] object-contain rounded-lg shadow-md border border-border/60 transition-transform duration-150 bg-white"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2.5 text-center px-4 py-8">
                  <span className="material-symbols-outlined text-[36px] text-primary">description</span>
                  <p className="text-xs font-semibold text-foreground">{fileName}</p>
                  <p className="text-[11px] text-muted-foreground max-w-sm leading-snug">
                    Format berkas ini tidak bisa ditampilkan langsung. Buka tab baru atau unduh berkasnya untuk melihat isi surat.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-border bg-card flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 min-w-0">
            <Icon name="verified_user" className="text-[15px] text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              {isFormCutiMode
                ? 'Pratinjau formulir cuti resmi Yayasan At-Tin Indonesia siap diunduh.'
                : adaBerkasAsli
                  ? 'Berkas bukti pengajuan tersimpan dan siap diverifikasi.'
                  : 'Pratinjau dokumen pengajuan — belum ada berkas lampiran yang diunggah.'}
            </span>
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border/60 text-xs font-semibold cursor-pointer transition-colors"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors disabled:opacity-60"
            >
              <Icon name="download" className="text-[15px]" />
              <span>
                {downloading
                  ? 'Menyiapkan File...'
                  : isFormCutiMode
                    ? 'Unduh Formulir Cuti (PDF)'
                    : 'Unduh Surat'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default DocumentViewerModal
