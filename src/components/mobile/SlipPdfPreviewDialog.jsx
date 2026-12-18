import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../Icon.jsx'

const A4_WIDTH = 595
const A4_MIN_HEIGHT = 842

function injectA4ScreenStyle(rawHtml) {
  if (!rawHtml) return ''
  const styleBlock = `
    <style>
      @media screen {
        html, body {
          background-color: #ffffff !important;
          color: #0f172a !important;
          margin: 0 !important;
          padding: 20px 24px !important;
          min-height: ${A4_MIN_HEIGHT}px !important;
          box-sizing: border-box !important;
        }
      }
      @media print {
        @page { size: A4 portrait; margin: 12mm; }
        html, body {
          background-color: #ffffff !important;
          color: #0f172a !important;
          margin: 0 !important;
          padding: 0 !important;
        }
      }
    </style>
  `
  if (rawHtml.includes('</head>')) {
    return rawHtml.replace('</head>', `${styleBlock}</head>`)
  }
  return `${styleBlock}${rawHtml}`
}

/**
 * Dialog pratinjau PDF Slip Kehadiran berbasis elemen <dialog> native.
 * Menampilkan dokumen A4 Portrait yang pas di layar ponsel maupun desktop,
 * lengkap dengan kontrol zoom, cetak, dan tombol Unduh PDF.
 */
function SlipPdfPreviewDialog({
  isOpen,
  onClose,
  onDownload,
  onPrintFallback,
  previewHtml = '',
  fileName = 'Slip_Kehadiran.pdf',
  periodeLabel = '',
  downloading = false,
}) {
  const dialogRef = useRef(null)
  const containerRef = useRef(null)
  const iframeRef = useRef(null)

  const [fitToScreen, setFitToScreen] = useState(true)
  const [containerWidth, setContainerWidth] = useState(340)
  const [contentHeight, setContentHeight] = useState(A4_MIN_HEIGHT)

  // Sinkronkan status terbuka/tutup dengan <dialog>.showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined
    if (isOpen) {
      setFitToScreen(true)
      setContentHeight(A4_MIN_HEIGHT)
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
    return undefined
  }, [isOpen])

  // Fallback light-dismiss di luar kotak dialog untuk browser yang belum mendukung closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || typeof window === 'undefined') return undefined
    if ('closedBy' in HTMLDialogElement.prototype) return undefined

    let pressedOutside = false
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const handlePointerDown = (e) => {
      pressedOutside = isOutside(e)
    }
    const handlePointerUp = (e) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close()
      }
      pressedOutside = false
    }

    dialog.addEventListener('pointerdown', handlePointerDown)
    dialog.addEventListener('pointerup', handlePointerUp)
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown)
      dialog.removeEventListener('pointerup', handlePointerUp)
    }
  }, [])

  // Ukur lebar kontainer agar dokumen A4 otomatis terskala di berbagai lebar ponsel
  useEffect(() => {
    if (!isOpen) return undefined
    const el = containerRef.current
    if (!el) return undefined
    const updateWidth = () => {
      const inner = Math.max(240, el.clientWidth - 24)
      setContainerWidth(inner)
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(updateWidth)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isOpen])

  const scale = useMemo(() => {
    if (!fitToScreen) return 1
    return Math.min(1, containerWidth / A4_WIDTH)
  }, [fitToScreen, containerWidth])

  const styledHtml = useMemo(
    () => (isOpen ? injectA4ScreenStyle(previewHtml) : ''),
    [isOpen, previewHtml],
  )

  const handleIframeLoad = () => {
    try {
      const body = iframeRef.current?.contentDocument?.body
      if (body && body.scrollHeight > 160) {
        setContentHeight(Math.max(A4_MIN_HEIGHT, body.scrollHeight + 16))
      }
    } catch {
      // Gunakan tinggi minimal A4 bila akses body dibatasi
    }
  }

  const handlePrintFromPreview = () => {
    try {
      const frameWin = iframeRef.current?.contentWindow
      if (frameWin && typeof frameWin.print === 'function') {
        frameWin.focus()
        frameWin.print()
        return
      }
    } catch {
      // Lanjutkan ke fallback print halaman
    }
    onPrintFallback?.()
  }

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="slip-pdf-preview-title"
      onClose={() => onClose?.()}
      className="sp-pdf-dialog sp-hide-print m-auto w-[calc(100%-20px)] max-w-2xl max-h-[92dvh] rounded-[22px] border border-[var(--sp-min-line)] bg-[var(--sp-surface,#ffffff)] dark:bg-card text-sp-ink dark:text-white p-0 shadow-2xl overflow-hidden"
    >
      <div className="flex flex-col max-h-[92dvh]">
        {/* Header Dialog */}
        <div className="px-4 py-3 border-b border-[var(--sp-min-line)] bg-slate-50/90 dark:bg-slate-900/60 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[11px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
              <Icon name="picture_as_pdf" className="text-[19px]" />
            </span>
            <div className="min-w-0">
              <h1
                id="slip-pdf-preview-title"
                className="font-headline-sm text-[14px] font-extrabold text-sp-ink dark:text-white leading-tight truncate"
              >
                Pratinjau Slip Kehadiran PDF
              </h1>
              <p className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {periodeLabel ? `${periodeLabel} • ` : ''}{fileName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Tutup pratinjau"
            className="w-9 h-9 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        {/* Toolbar Kontrol Zoom & Cetak */}
        <div className="px-4 py-2 border-b border-[var(--sp-min-line)] bg-white/80 dark:bg-card flex items-center justify-between gap-2 flex-wrap shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <Icon name="description" className="text-[14px] text-primary" />
            <span>A4 Portrait • Siap Unduh</span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setFitToScreen((v) => !v)}
              className="px-3 py-1.5 rounded-full border border-[var(--sp-min-line)] bg-[var(--sp-surface,#ffffff)] dark:bg-slate-800 text-[11px] font-semibold text-sp-ink dark:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon name={fitToScreen ? 'zoom_in' : 'zoom_out'} className="text-[14px]" />
              <span>{fitToScreen ? 'Perbesar 100%' : 'Pas Layar'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrintFromPreview}
              className="px-3 py-1.5 rounded-full border border-[var(--sp-min-line)] bg-[var(--sp-surface,#ffffff)] dark:bg-slate-800 text-[11px] font-semibold text-sp-ink dark:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon name="print" className="text-[14px]" />
              <span>Cetak</span>
            </button>
          </div>
        </div>

        {/* Kanvas Pratinjau Dokumen A4 */}
        <div
          ref={containerRef}
          className="flex-1 min-h-[280px] overflow-auto overscroll-contain bg-slate-200/85 dark:bg-slate-950/70 p-3"
        >
          {isOpen && (
            <div
              className="mx-auto bg-white shadow-lg border border-slate-300 overflow-hidden"
              style={{
                width: `${Math.round(A4_WIDTH * scale)}px`,
                height: `${Math.round(contentHeight * scale)}px`,
              }}
            >
              <iframe
                ref={iframeRef}
                title={`Pratinjau ${fileName}`}
                srcDoc={styledHtml}
                sandbox="allow-same-origin allow-modals"
                onLoad={handleIframeLoad}
                style={{
                  width: `${A4_WIDTH}px`,
                  height: `${contentHeight}px`,
                  border: 'none',
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                  display: 'block',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>
          )}
        </div>

        {/* Footer Aksi */}
        <div className="px-4 py-3 border-t border-[var(--sp-min-line)] bg-[var(--sp-surface,#ffffff)] dark:bg-card flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="sp-btn px-4 py-3 rounded-full border border-[var(--sp-min-line)] bg-[var(--sp-surface,#ffffff)] dark:bg-slate-800 text-sp-ink dark:text-white font-label-md text-[13px] font-semibold cursor-pointer shrink-0"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading}
            className="sp-btn flex-1 py-3 rounded-full bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
          >
            <Icon name="download" className="text-[17px] shrink-0" />
            <span>{downloading ? 'Menyiapkan PDF...' : 'Unduh PDF'}</span>
          </button>
        </div>
      </div>
    </dialog>
  )
}

export default SlipPdfPreviewDialog
