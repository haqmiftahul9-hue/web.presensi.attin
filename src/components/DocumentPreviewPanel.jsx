import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

function injectScreenA4Styling(rawHtml, paperPxHeight) {
  if (!rawHtml) return ''
  const screenStyle = `
    <style>
      @media screen {
        html, body {
          background-color: #ffffff !important;
          color: #0f172a !important;
          margin: 0 !important;
          padding: 24px 28px !important;
          min-height: ${paperPxHeight}px !important;
          box-sizing: border-box !important;
        }
      }
    </style>
  `
  if (rawHtml.includes('</head>')) {
    return rawHtml.replace('</head>', `${screenStyle}</head>`)
  }
  return `${screenStyle}${rawHtml}`
}

/**
 * Panel Pratinjau Dokumen di Layar (PDF/Word A4 Landscape atau Portrait, serta Excel)
 * lengkap dengan kontrol Pas Layar / Perbesar dan tombol Unduh di bagian bawah.
 */
function DocumentPreviewPanel({
  format = 'pdf', // 'pdf' | 'word' | 'excel'
  orientation = 'portrait', // 'portrait' | 'landscape'
  previewHtml = '',
  excelSheets = [],
  fileNameLabel = '',
  onDownload,
  onClose,
}) {
  const isLandscape = orientation === 'landscape'
  const paperWidth = isLandscape ? 842 : 595
  const minPaperHeight = isLandscape ? 595 : 842

  const containerRef = useRef(null)
  const iframeRef = useRef(null)
  const [fitToScreen, setFitToScreen] = useState(true)
  const [containerWidth, setContainerWidth] = useState(340)
  const [contentHeight, setContentHeight] = useState(minPaperHeight)
  const [activeSheetIdx, setActiveSheetIdx] = useState(0)

  useEffect(() => {
    setActiveSheetIdx(0)
    setContentHeight(minPaperHeight)
  }, [format, orientation, previewHtml, minPaperHeight])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const updateWidth = () => {
      const inner = Math.max(240, el.clientWidth - 24)
      setContainerWidth(inner)
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(updateWidth)
    ro.observe(el)
    return () => ro.disconnect()
  }, [format])

  const scale = useMemo(() => {
    if (!fitToScreen) return 1
    return Math.min(1, containerWidth / paperWidth)
  }, [fitToScreen, containerWidth, paperWidth])

  const styledHtml = useMemo(
    () => injectScreenA4Styling(previewHtml, minPaperHeight),
    [previewHtml, minPaperHeight],
  )

  const handleIframeLoad = () => {
    try {
      const body = iframeRef.current?.contentDocument?.body
      if (body && body.scrollHeight > 120) {
        setContentHeight(Math.max(minPaperHeight, body.scrollHeight + 16))
      }
    } catch {
      // fallback to minPaperHeight
    }
  }

  const formatMeta =
    format === 'excel'
      ? { label: 'Pratinjau Excel (.xlsx)', btnLabel: 'Unduh File Excel (.xlsx)', icon: 'table_rows' }
      : format === 'word'
        ? {
            label: `Pratinjau Word (${isLandscape ? 'A4 Landscape' : 'A4 Portrait'})`,
            btnLabel: 'Unduh File Word (.doc)',
            icon: 'description',
          }
        : {
            label: `Pratinjau PDF (${isLandscape ? 'A4 Landscape' : 'A4 Portrait'})`,
            btnLabel: 'Unduh File PDF (.pdf)',
            icon: 'picture_as_pdf',
          }

  const activeSheet = excelSheets[activeSheetIdx] || excelSheets[0] || { name: 'Data', columns: [], rows: [] }

  return (
    <Card className="overflow-hidden border-primary/25 shadow-md">
      {/* Toolbar Pratinjau */}
      <div className="px-3.5 py-2.5 bg-muted/60 border-b border-border flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Badge variant="default" className="shrink-0">
            <Icon name={formatMeta.icon} className="text-[13px]" />
            <span>{formatMeta.label}</span>
          </Badge>
          {fileNameLabel && (
            <span className="text-[11px] text-muted-foreground truncate">{fileNameLabel}</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {format !== 'excel' && (
            <button
              type="button"
              onClick={() => setFitToScreen((v) => !v)}
              className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-semibold text-foreground inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon name={fitToScreen ? 'zoom_in' : 'zoom_out'} className="text-[14px]" />
              <span>{fitToScreen ? 'Perbesar 100%' : 'Pas Layar'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            className="w-7 h-7 rounded-lg border border-border bg-background hover:bg-muted flex items-center justify-center text-foreground cursor-pointer"
          >
            <Icon name="close" className="text-[15px]" />
          </button>
        </div>
      </div>

      {/* Konten Pratinjau */}
      {format === 'excel' ? (
        <div className="p-3 bg-muted/20 space-y-2.5">
          {excelSheets.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {excelSheets.map((sh, idx) => (
                <button
                  key={sh.name}
                  type="button"
                  onClick={() => setActiveSheetIdx(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    idx === activeSheetIdx
                      ? 'bg-[#323d8f] text-white border-[#323d8f]'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {sh.name} ({sh.rows.length})
                </button>
              ))}
            </div>
          )}

          <div
            role="region"
            aria-label="Pratinjau tabel Excel"
            tabIndex={0}
            className="overflow-auto max-h-[52dvh] rounded-xl border border-border bg-white text-slate-900 overscroll-contain"
          >
            {activeSheet.rows.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tidak ada baris data pada sheet ini.
              </div>
            ) : (
              <table className="w-full border-collapse text-[11px]">
                <thead className="sticky top-0 bg-slate-200 text-slate-900 font-bold">
                  <tr>
                    {activeSheet.columns.map((col) => (
                      <th
                        key={col}
                        className="px-2.5 py-2 text-left border-b border-r border-slate-300 whitespace-nowrap"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeSheet.rows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      {activeSheet.columns.map((col) => (
                        <td
                          key={col}
                          className="px-2.5 py-1.5 border-b border-r border-slate-200 whitespace-nowrap"
                        >
                          {row[col] ?? '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div
          ref={containerRef}
          className="bg-slate-200/85 dark:bg-slate-900/85 p-3 overflow-auto overscroll-contain max-h-[66dvh]"
        >
          <div
            className="mx-auto bg-white shadow-lg border border-slate-300 overflow-hidden"
            style={{
              width: `${Math.round(paperWidth * scale)}px`,
              height: `${Math.round(contentHeight * scale)}px`,
            }}
          >
            <iframe
              ref={iframeRef}
              title={formatMeta.label}
              srcDoc={styledHtml}
              sandbox="allow-same-origin"
              onLoad={handleIframeLoad}
              style={{
                width: `${paperWidth}px`,
                height: `${contentHeight}px`,
                border: 'none',
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                display: 'block',
                backgroundColor: '#ffffff',
              }}
            />
          </div>
        </div>
      )}

      {/* Bar Tombol Unduh di Bawah Pratinjau */}
      <div className="p-3 bg-card border-t border-border flex items-center gap-2">
        <Button variant="outline" onClick={onClose} className="shrink-0">
          Tutup
        </Button>
        <Button
          onClick={onDownload}
          className="flex-1 bg-[#323d8f] hover:bg-[#273075] text-white font-bold shadow-sm"
        >
          <Icon name="download" className="text-[16px]" />
          <span>{formatMeta.btnLabel}</span>
        </Button>
      </div>
    </Card>
  )
}

export default DocumentPreviewPanel
