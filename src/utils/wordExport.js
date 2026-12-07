import { downloadBlob } from './download.js'

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildOfficialKopHtml(kopData = {}) {
  const hasImg =
    typeof kopData.logoUrl === 'string' && kopData.logoUrl.startsWith('data:image/')
  const logoCell = hasImg
    ? `<img src="${kopData.logoUrl}" alt="Logo" style="width:58px;height:58px;object-fit:contain;" />`
    : `<div style="width:56px;height:56px;border:1.5pt solid #1e293b;background:#f8fafc;text-align:center;font-weight:bold;color:#0f172a;padding-top:14px;box-sizing:border-box;">
         <div style="font-size:10pt;line-height:1.1;">${escapeHtml(kopData.acronym || 'ATTIN')}</div>
         <div style="font-size:6.5pt;font-weight:normal;color:#475569;margin-top:2px;">SUMBAR</div>
       </div>`

  return `
    <table style="width:100%;border-collapse:collapse;border:none;margin-bottom:4px;">
      <tr>
        <td style="width:72px;border:none;vertical-align:middle;text-align:center;padding:2px;">
          ${logoCell}
        </td>
        <td style="border:none;vertical-align:middle;text-align:center;padding:2px 6px;">
          <div style="font-size:13pt;font-weight:bold;color:#0f172a;letter-spacing:0.3px;">
            ${escapeHtml(String(kopData.yayasanNama || 'YAYASAN ISLAM ATTIN INDONESIA').toUpperCase())}
          </div>
          <div style="font-size:11pt;font-weight:bold;color:#1e293b;margin-top:2px;">
            ${escapeHtml(String(kopData.unitNama || 'UNIT SEKOLAH').toUpperCase())}
          </div>
          <div style="font-size:8.5pt;color:#475569;margin-top:3px;">
            ${escapeHtml(kopData.alamat || '-')}
          </div>
          <div style="font-size:8.5pt;color:#475569;margin-top:1px;">
            Telp/WA: ${escapeHtml(kopData.kontak || '-')} &bull; Email: ${escapeHtml(kopData.email || '-')}
          </div>
        </td>
        <td style="width:72px;border:none;"></td>
      </tr>
    </table>
    <div style="border-top:2.25pt solid #000000;border-bottom:0.75pt solid #000000;height:2px;margin:4px 0 12px 0;"></div>
  `
}

/**
 * Membangun dokumen HTML-Office resmi yang kompatibel dengan Microsoft Word (.doc),
 * WPS Office, dan LibreOffice Writer dengan Kop Surat resmi, palet netral (bebas blok biru),
 * kolom terkalibrasi, dan orientasi Landscape atau Portrait yang presisi.
 */
export function buildWordHtmlDocument({
  kopData = null,
  title = 'DOKUMEN',
  subtitle = '',
  metaPairs = [],
  bodyHtml = '',
  orientation = 'portrait',
  signature = null,
}) {
  const isLandscape = orientation === 'landscape'
  const pageSize = isLandscape ? '29.7cm 21.0cm' : '21.0cm 29.7cm'
  const margin = isLandscape ? '1.3cm 1.4cm' : '1.4cm 1.4cm'

  const kopHtml = kopData
    ? buildOfficialKopHtml(kopData)
    : buildOfficialKopHtml({
        yayasanNama: 'Yayasan Islam Attin Indonesia',
        unitNama: 'Unit Sekolah',
        alamat: 'Jl. Raya Cendekia No. 45',
        kontak: '+62 811-9876-5432',
        email: 'sekretariat@attinsumbar.sch.id',
        acronym: 'ATTIN',
      })

  const metaRows = []
  for (let i = 0; i < metaPairs.length; i += 2) {
    const left = metaPairs[i]
    const right = metaPairs[i + 1]
    metaRows.push(`
      <tr>
        <td style="width:16%;font-weight:bold;color:#334155;padding:3px 6px;border:none;">${escapeHtml(left?.label || '')}</td>
        <td style="width:34%;color:#0f172a;padding:3px 6px;border:none;">${left ? `: ${escapeHtml(left.value)}` : ''}</td>
        <td style="width:16%;font-weight:bold;color:#334155;padding:3px 6px;border:none;">${escapeHtml(right?.label || '')}</td>
        <td style="width:34%;color:#0f172a;padding:3px 6px;border:none;">${right ? `: ${escapeHtml(right.value)}` : ''}</td>
      </tr>
    `)
  }

  const signatureHtml = signature
    ? `
      <table style="width:100%;border-collapse:collapse;border:none;margin-top:26px;page-break-inside:avoid;">
        <tr>
          <td style="width:50%;text-align:center;border:none;vertical-align:top;padding:4px 8px;">
            <div>${escapeHtml(signature.leftTop || '')}</div>
            <div style="font-weight:bold;">${escapeHtml(signature.leftRole || '')}</div>
            <div style="height:54px;"></div>
            <div style="font-weight:bold;">${signature.leftName ? `(${escapeHtml(signature.leftName)})` : ''}</div>
          </td>
          <td style="width:50%;text-align:center;border:none;vertical-align:top;padding:4px 8px;">
            <div>${escapeHtml(signature.rightTop || '')}</div>
            <div style="font-weight:bold;">${escapeHtml(signature.rightRole || '')}</div>
            <div style="height:54px;"></div>
            <div style="font-weight:bold;">${signature.rightName ? `(${escapeHtml(signature.rightName)})` : ''}</div>
          </td>
        </tr>
      </table>
    `
    : ''

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page Section1 {
      size: ${pageSize};
      mso-page-orientation: ${isLandscape ? 'landscape' : 'portrait'};
      margin: ${margin};
    }
    div.Section1 {
      page: Section1;
    }
    body {
      font-family: Arial, Calibri, Helvetica, sans-serif;
      font-size: 9.5pt;
      color: #0f172a;
      margin: 0;
      padding: 0;
    }
    .doc-title {
      text-align: center;
      font-size: 12pt;
      font-weight: bold;
      color: #0f172a;
      text-transform: uppercase;
      margin: 0;
    }
    .doc-sub {
      text-align: center;
      font-size: 9.5pt;
      color: #334155;
      margin: 3px 0 8px 0;
    }
    .doc-rule {
      width: 180px;
      margin: 0 auto 10px auto;
      border-top: 1pt solid #334155;
    }
    .meta-box {
      width: 100%;
      border-collapse: collapse;
      background-color: #f8fafc;
      border: 1px solid #cbd5e1;
      font-size: 8.8pt;
      margin-bottom: 12px;
    }
    h2.sec-title {
      font-size: 10pt;
      font-weight: bold;
      color: #0f172a;
      margin: 12px 0 5px 0;
    }
    table.data-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      font-size: 8.5pt;
    }
    table.data-table th {
      background-color: #e2e8f0;
      color: #0f172a;
      font-weight: bold;
      padding: 6px 5px;
      border: 1px solid #64748b;
      text-align: left;
      vertical-align: middle;
    }
    table.data-table td {
      padding: 5px 5px;
      border: 1px solid #94a3b8;
      vertical-align: top;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    table.data-table tr.alt td {
      background-color: #f8fafc;
    }
    table.data-table tfoot td {
      background-color: #f1f5f9;
      color: #0f172a;
      font-weight: bold;
      border: 1px solid #64748b;
    }
  </style>
</head>
<body>
  <div class="Section1">
    ${kopHtml}
    <div class="doc-title">${escapeHtml(title)}</div>
    ${subtitle ? `<div class="doc-sub">${escapeHtml(subtitle)}</div>` : ''}
    <div class="doc-rule"></div>
    ${metaRows.length > 0 ? `<table class="meta-box">${metaRows.join('')}</table>` : ''}
    ${bodyHtml}
    ${signatureHtml}
  </div>
</body>
</html>`
}

/**
 * Mengunduh string HTML-Office sebagai file Microsoft Word (.doc).
 */
export function downloadWordDocument({ html, filename }) {
  const safeName = String(filename || 'dokumen.doc').endsWith('.doc')
    ? filename
    : `${filename}.doc`
  const blob = new Blob(['\ufeff', html], {
    type: 'application/msword;charset=utf-8',
  })
  downloadBlob(blob, safeName)
}
