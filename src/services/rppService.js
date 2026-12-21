import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'
import { downloadBlob } from '../utils/download.js'
import { escapeHtml } from '../utils/escapeHtml.js'
import {
  safeAttachmentUrl,
  createStorageSignedUrl,
  resolveReadableStorageUrl,
} from '../utils/safeUrl.js'
import {
  toStableUuid,
  fromStableUuid,
  enqueueModuleSyncOp,
  clearModuleSyncOp,
} from './schoolModulesService.js'

export const RPP_BUCKET = 'rpp-documents'
export const MAX_RPP_FILE_SIZE = 10 * 1024 * 1024 // 10 MB

export const ALLOWED_RPP_EXTENSIONS = ['pdf', 'docx', 'doc', 'jpg', 'jpeg', 'png', 'webp']
export const ALLOWED_RPP_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
]

/**
 * Validasi berkas RPP/RPM sebelum diunggah.
 * @param {File} file
 * @returns {string|null} Pesan kesalahan, atau null jika valid.
 */
export function validateRppFile(file) {
  if (!file) return 'Pilih file RPP/RPM terlebih dahulu.'
  if (file.size <= 0) return 'File kosong dan tidak dapat diunggah.'
  if (file.size > MAX_RPP_FILE_SIZE) {
    return 'Ukuran file melebihi batas maksimal 10 MB.'
  }
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || ''
  const mimeOk = file.type && ALLOWED_RPP_MIME_TYPES.includes(file.type)
  const extOk = ALLOWED_RPP_EXTENSIONS.includes(ext)
  if (!mimeOk && !extOk) {
    return 'Format file belum didukung. Gunakan PDF (.pdf), Word (.docx / .doc), atau Gambar (.jpg, .png, .webp).'
  }
  return null
}

/** Format ukuran file ke string mudah dibaca. */
export function formatRppFileSize(bytes) {
  const n = Number(bytes)
  if (!Number.isFinite(n) || n <= 0) return '0 KB'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

/** Deteksi jenis berkas RPP/RPM untuk mode pratinjau. */
export function detectRppFileKind({ fileUrl = '', fileName = '', fileMime = '' } = {}) {
  const mime = String(fileMime || '').toLowerCase()
  const name = String(fileName || '').toLowerCase()
  const url = String(fileUrl || '').toLowerCase()

  if (mime.includes('pdf') || name.endsWith('.pdf') || url.startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(url)) {
    return 'pdf'
  }
  if (
    mime.includes('wordprocessingml') ||
    name.endsWith('.docx') ||
    url.startsWith('data:application/vnd.openxmlformats-officedocument.wordprocessingml.document') ||
    /\.docx(\?|$)/i.test(url)
  ) {
    return 'docx'
  }
  if (
    mime === 'application/msword' ||
    name.endsWith('.doc') ||
    url.startsWith('data:application/msword') ||
    /\.doc(\?|$)/i.test(url)
  ) {
    return 'doc'
  }
  if (
    mime.startsWith('image/') ||
    url.startsWith('data:image/') ||
    /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(name) ||
    /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(url)
  ) {
    return 'image'
  }
  return 'other'
}

/** Konversi File menjadi Data URL (fallback offline). */
export function readRppFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'))
    reader.readAsDataURL(file)
  })
}

/** Konversi Data URL ke Uint8Array untuk konversi Blob PDF atau parsing DOCX. */
export function dataUrlToBytes(dataUrl) {
  const parts = String(dataUrl || '').split(',')
  if (parts.length < 2) return null
  const mimeMatch = parts[0].match(/:(.*?);/)
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream'
  const binary = atob(parts[1])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return { bytes, mime }
}

/**
 * Konversi Data URL PDF menjadi Blob Object URL agar iframe merender PDF besar
 * dengan mulus di desktop maupun mobile tanpa terpotong.
 */
export function dataUrlToBlobUrl(dataUrl) {
  if (!dataUrl || !String(dataUrl).startsWith('data:')) return null
  try {
    const decoded = dataUrlToBytes(dataUrl)
    if (!decoded) return null
    const blob = new Blob([decoded.bytes], { type: decoded.mime })
    return URL.createObjectURL(blob)
  } catch {
    return null
  }
}

/**
 * Unggah berkas RPP/RPM ke bucket privat `rpp-documents`:
 *   rpp-documents/{unit_id}/{tahun}/{semester}/{niy}_{timestamp}_{filename}
 * Dengan fallback aman ke Data URL lokal saat offline/belum terhubung Supabase Auth.
 */
export async function uploadRppDocument(
  file,
  { unitId = 'sd', academicYear = '2026/2027', semester = 'Ganjil', staffNiy = 'guru' } = {}
) {
  const errMsg = validateRppFile(file)
  if (errMsg) {
    return { success: false, error: errMsg }
  }

  const safeUnit = String(unitId || 'sd').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'sd'
  const safeYear = String(academicYear || '2026-2027').replace(/[^0-9]/g, '-')
  const safeSem = String(semester || 'Ganjil').toLowerCase().replace(/[^a-z0-9_-]/g, '')
  const safeNiy = String(staffNiy || 'guru').replace(/[^a-zA-Z0-9_-]/g, '')
  const cleanName = String(file.name || 'rpp_rpm.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')
  const storagePath = `${safeUnit}/${safeYear}/${safeSem}/${safeNiy}_${Date.now()}_${cleanName}`
  const inferredMime =
    file.type ||
    (cleanName.toLowerCase().endsWith('.pdf')
      ? 'application/pdf'
      : cleanName.toLowerCase().endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : cleanName.toLowerCase().endsWith('.doc')
          ? 'application/msword'
          : 'application/octet-stream')

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.storage
        .from(RPP_BUCKET)
        .upload(storagePath, file, {
          contentType: inferredMime,
          upsert: false,
        })

      if (!error && data?.path) {
        const signedUrl = await createStorageSignedUrl(supabase, RPP_BUCKET, data.path)
        return {
          success: true,
          fileUrl: signedUrl || '',
          filePath: data.path,
          fileName: file.name,
          fileMime: inferredMime,
          fileSize: file.size,
          isRemote: true,
        }
      }
      if (error) {
        console.warn('[RppService] Upload storage gagal, memakai fallback lokal:', error.message)
      }
    } catch (err) {
      console.warn('[RppService] Exception upload storage:', err?.message || err)
    }
  }

  try {
    const dataUrl = await readRppFileAsDataUrl(file)
    return {
      success: true,
      fileUrl: dataUrl,
      filePath: storagePath,
      fileName: file.name,
      fileMime: inferredMime,
      fileSize: file.size,
      isRemote: false,
    }
  } catch (err) {
    return {
      success: false,
      error: err?.message || 'Gagal membaca file lokal.',
    }
  }
}

/**
 * Mengambil URL yang dapat dibaca (menyegarkan signed URL dari bucket privat bila perlu).
 */
export async function resolveRppReadableUrl(submission = {}, expiresInSeconds = 3600) {
  if (submission.filePath && isSupabaseConfigured && supabase) {
    try {
      const signed = await createStorageSignedUrl(supabase, RPP_BUCKET, submission.filePath, expiresInSeconds)
      if (signed) return signed
    } catch {
      /* fallback ke fileUrl */
    }
  }
  const raw = String(submission.fileUrl || '').trim()
  if (!raw) return ''
  return (await resolveReadableStorageUrl(supabase, raw, expiresInSeconds)) || safeAttachmentUrl(raw) || ''
}

// ============================================================================
// PARSER PRATINJAU .DOCX DI BROWSER (TANPA DEPENDENSI EKSTERNAL)
// ============================================================================

async function inflateRawBytes(compressedBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser tidak mendukung DecompressionStream untuk pratinjau DOCX.')
  }
  const ds = new DecompressionStream('deflate-raw')
  const writer = ds.writable.getWriter()
  writer.write(compressedBytes)
  writer.close()
  const buf = await new Response(ds.readable).arrayBuffer()
  return new Uint8Array(buf)
}

/**
 * Ekstrak file tertentu (mis. 'word/document.xml') dari ArrayBuffer ZIP (.docx).
 */
async function extractEntryFromZip(arrayBuffer, entryPath) {
  const bytes = new Uint8Array(arrayBuffer)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  // Cari End of Central Directory (EOCD) signature 0x06054b50 dari belakang
  let eocdOffset = -1
  const minOffset = Math.max(0, bytes.length - 65557)
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) return null

  const cdOffset = view.getUint32(eocdOffset + 16, true)
  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const decoder = new TextDecoder('utf-8')

  let pos = cdOffset
  for (let idx = 0; idx < totalEntries && pos + 46 <= bytes.length; idx += 1) {
    if (view.getUint32(pos, true) !== 0x02014b50) break
    const method = view.getUint16(pos + 10, true)
    const compressedSize = view.getUint32(pos + 20, true)
    const nameLen = view.getUint16(pos + 28, true)
    const extraLen = view.getUint16(pos + 30, true)
    const commentLen = view.getUint16(pos + 32, true)
    const localHeaderOffset = view.getUint32(pos + 42, true)
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen))

    if (name === entryPath) {
      if (localHeaderOffset + 30 > bytes.length) return null
      const lhNameLen = view.getUint16(localHeaderOffset + 26, true)
      const lhExtraLen = view.getUint16(localHeaderOffset + 28, true)
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen
      const slice = bytes.subarray(dataStart, dataStart + compressedSize)
      if (method === 0) return decoder.decode(slice)
      if (method === 8) {
        const inflated = await inflateRawBytes(slice)
        return decoder.decode(inflated)
      }
      return null
    }
    pos += 46 + nameLen + extraLen + commentLen
  }
  return null
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function extractParagraphsHtml(xmlChunk) {
  const blocks = []
  const pMatches = xmlChunk.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || []
  pMatches.forEach((pXml) => {
    const isHeading = /<w:pStyle[^>]*w:val="[^"]*(Heading|Title|Judul)[^"]*"/i.test(pXml)
    const isList = /<w:numPr[\s>]/i.test(pXml)
    const isBold = /<w:b(?:\s+w:val="(?:true|1)")?\s*\/>/i.test(pXml)

    const textParts = []
    const tRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g
    let m
    while ((m = tRegex.exec(pXml)) !== null) {
      if (m[0].startsWith('<w:tab')) textParts.push('    ')
      else if (m[0].startsWith('<w:br')) textParts.push('\n')
      else textParts.push(decodeXmlEntities(m[1]))
    }
    const text = textParts.join('').trim()
    if (!text) return
    const safe = escapeHtml(text).replace(/\n/g, '<br/>')
    if (isHeading) {
      blocks.push(`<h3 style="margin:14px 0 6px;font-size:13px;font-weight:700;color:#101f6a;">${safe}</h3>`)
    } else if (isList) {
      blocks.push(`<p style="margin:3px 0 3px 16px;font-size:11.5px;line-height:1.6;">&bull; ${safe}</p>`)
    } else if (isBold && text.length < 100) {
      blocks.push(`<p style="margin:8px 0 4px;font-size:11.5px;font-weight:700;line-height:1.5;color:#0f172a;">${safe}</p>`)
    } else {
      blocks.push(`<p style="margin:4px 0;font-size:11.5px;line-height:1.6;color:#1e293b;">${safe}</p>`)
    }
  })
  return blocks.join('')
}

/**
 * Mengonversi XML `word/document.xml` menjadi HTML A4 ter-sanitasi untuk pratinjau aman.
 */
export function convertDocxXmlToSafeHtml(xmlString, title = 'Pratinjau Dokumen Word') {
  if (!xmlString) return ''
  const bodyMatch = xmlString.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/)
  const bodyXml = bodyMatch ? bodyMatch[1] : xmlString

  // Pisahkan tabel dan paragraf secara berurutan
  const parts = []
  const tokenRegex = /<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g
  let m
  while ((m = tokenRegex.exec(bodyXml)) !== null) {
    const token = m[0]
    if (token.startsWith('<w:tbl')) {
      const rows = token.match(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g) || []
      const rowsHtml = rows
        .map((trXml, rIdx) => {
          const cells = trXml.match(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g) || []
          const cellsHtml = cells
            .map((tcXml) => {
              const inner = extractParagraphsHtml(tcXml) || '&nbsp;'
              const tag = rIdx === 0 ? 'th' : 'td'
              const bg = rIdx === 0 ? 'background:#eef2ff;font-weight:700;color:#101f6a;' : ''
              return `<${tag} style="border:1px solid #cbd5e1;padding:6px 8px;vertical-align:top;text-align:left;${bg}">${inner}</${tag}>`
            })
            .join('')
          return `<tr>${cellsHtml}</tr>`
        })
        .join('')
      if (rowsHtml) {
        parts.push(`<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:11px;">${rowsHtml}</table>`)
      }
    } else {
      parts.push(extractParagraphsHtml(token))
    }
  }

  const content = parts.join('\n') || '<p style="color:#64748b;font-style:italic;">Tidak ada teks yang dapat diekstrak dari dokumen Word ini.</p>'
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title>
  <style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#fff;color:#0f172a;margin:0;padding:28px 34px;box-sizing:border-box;}
    .doc-note{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;margin-bottom:16px;font-size:10.5px;color:#475569;}
    table p{margin:2px 0 !important;font-size:10.5px !important;}
  </style></head><body>
    <div class="doc-note"><strong>Pratinjau Dokumen Word (.docx)</strong> — ${escapeHtml(title)}. Tata letak asli dapat sedikit berbeda saat dibuka di Microsoft Word.</div>
    ${content}
  </body></html>`
}

/**
 * Muat ArrayBuffer file `.docx` dan konversi menjadi HTML pratinjau A4 aman.
 */
export async function extractDocxPreviewHtml(arrayBuffer, title = 'Dokumen RPP/RPM') {
  const xml = await extractEntryFromZip(arrayBuffer, 'word/document.xml')
  if (!xml) return null
  return convertDocxXmlToSafeHtml(xml, title)
}

/**
 * Generator HTML pratinjau lembar RPP/RPM resmi A4 untuk data contoh (seed) yang
 * tidak membawa file biner di server, agar pratinjau selalu informatif & rapi.
 */
export function buildMockRppPreviewHtml(submission = {}, { unit = null, settings = {} } = {}) {
  const yayasan = settings?.namaYayasan || 'Yayasan Islam Attin Indonesia'
  const unitNama = unit?.nama || (submission.unitId ? `Unit ${String(submission.unitId).toUpperCase()}IT Attin Sumbar` : 'Sekolah IT Attin Sumbar')
  const unitAlamat = unit?.alamat || settings?.alamatYayasan || 'Padang, Sumatera Barat'
  const statusColor =
    submission.status === 'Disetujui'
      ? { bg: '#dcfce7', text: '#166534', border: '#86efac' }
      : submission.status === 'Perlu Perbaikan'
        ? { bg: '#fef3c7', text: '#92400e', border: '#fcd34d' }
        : { bg: '#e0e7ff', text: '#1e3a8a', border: '#a5b4fc' }

  const noteBox = submission.principalNote
    ? `<div style="margin-top:16px;padding:12px 14px;border-radius:8px;background:${statusColor.bg};border:1px solid ${statusColor.border};color:${statusColor.text};">
        <div style="font-size:11px;font-weight:700;margin-bottom:4px;">Catatan Kepala Sekolah (${escapeHtml(submission.reviewedByName || 'Kepala Sekolah')})</div>
        <div style="font-size:11.5px;line-height:1.5;">${escapeHtml(submission.principalNote)}</div>
      </div>`
    : ''

  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" /><title>${escapeHtml(submission.title || 'RPP/RPM')}</title>
  <style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#fff;color:#0f172a;margin:0;padding:30px 36px;box-sizing:border-box;font-size:11.5px;line-height:1.55;}
    .kop{border-bottom:3px solid #101f6a;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;}
    .kop h1{margin:0;font-size:15px;color:#101f6a;letter-spacing:.03em;text-transform:uppercase;}
    .kop .sub{font-size:12px;font-weight:700;color:#1e293b;margin-top:2px;}
    .kop .addr{font-size:10px;color:#64748b;margin-top:2px;}
    .badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:10px;font-weight:700;background:${statusColor.bg};color:${statusColor.text};border:1px solid ${statusColor.border};}
    .doc-title{text-align:center;margin:14px 0 18px;}
    .doc-title h2{margin:0;font-size:14px;text-transform:uppercase;letter-spacing:.02em;text-decoration:underline;}
    .doc-title p{margin:4px 0 0;font-size:11px;color:#475569;}
    table.meta{width:100%;border-collapse:collapse;margin-bottom:14px;font-size:11px;}
    table.meta td{border:1px solid #cbd5e1;padding:6px 9px;}
    table.meta td.lbl{width:28%;background:#f8fafc;font-weight:700;color:#334155;}
    h3{font-size:12px;color:#101f6a;border-left:3px solid #101f6a;padding-left:8px;margin:14px 0 6px;}
    .demo-banner{margin-bottom:12px;padding:7px 10px;border-radius:6px;background:#f1f5f9;border:1px dashed #94a3b8;font-size:10px;color:#475569;}
    .ttd{display:flex;justify-content:space-between;margin-top:28px;font-size:11px;}
    .ttd div{width:44%;text-align:center;}
    .ttd .space{height:48px;}
  </style></head><body>
    <div class="demo-banner">Pratinjau Dokumen Contoh (Seed) — Untuk berkas nyata yang diunggah guru (PDF / DOCX / Gambar), isi asli file ditampilkan langsung di jendela ini.</div>
    <div class="kop">
      <div>
        <h1>${escapeHtml(yayasan)}</h1>
        <div class="sub">${escapeHtml(unitNama)}</div>
        <div class="addr">${escapeHtml(unitAlamat)}</div>
      </div>
      <span class="badge">${escapeHtml(submission.status || 'Menunggu Review')}</span>
    </div>
    <div class="doc-title">
      <h2>${escapeHtml(submission.docType || 'RPM')} — ${escapeHtml(submission.semester || 'Ganjil').toUpperCase()} ${escapeHtml(submission.academicYear || '2026/2027')}</h2>
      <p>${escapeHtml(submission.title || '-')}</p>
    </div>
    <table class="meta">
      <tr><td class="lbl">Nama Penyusun</td><td>${escapeHtml(submission.teacherName || '-')} (NIY. ${escapeHtml(submission.teacherNiy || '-')})</td></tr>
      <tr><td class="lbl">Peran Pengampu</td><td>${escapeHtml(submission.teacherRoleType || 'Guru Mapel')}</td></tr>
      <tr><td class="lbl">Kelas / Rombel</td><td>${escapeHtml(submission.className || '-')}</td></tr>
      <tr><td class="lbl">Mata Pelajaran / Bidang</td><td>${escapeHtml(submission.subjectName || '-')}</td></tr>
      <tr><td class="lbl">Semester / Tahun Ajaran</td><td>Semester ${escapeHtml(submission.semester || 'Ganjil')} &bull; TA ${escapeHtml(submission.academicYear || '2026/2027')}</td></tr>
      <tr><td class="lbl">Nama Berkas</td><td>${escapeHtml(submission.fileName || '-')} (${escapeHtml(formatRppFileSize(submission.fileSize))})</td></tr>
      <tr><td class="lbl">Versi / Revisi</td><td>${Number(submission.revisionCount || 0) > 0 ? `Revisi ke-${Number(submission.revisionCount)}` : 'Unggahan Perdana'}</td></tr>
    </table>
    <h3>A. Ringkasan Perangkat Pembelajaran</h3>
    <p>${escapeHtml(submission.description || 'Dokumen perangkat pembelajaran satu semester yang mencakup tujuan pembelajaran, alur aktivitas, diferensiasi peserta didik, serta asesmen formatif dan sumatif.')}</p>
    <h3>B. Komponen Utama ${escapeHtml(submission.docType || 'RPM')}</h3>
    <table class="meta">
      <tr><td class="lbl">1. Identitas &amp; Tujuan</td><td>Merujuk Capaian Pembelajaran (CP) nasional dan nilai karakter Islami ${escapeHtml(unitNama)}.</td></tr>
      <tr><td class="lbl">2. Kegiatan Inti</td><td>Pembelajaran mendalam berbasis pengalaman nyata, kolaborasi kelompok, dan refleksi terbimbing.</td></tr>
      <tr><td class="lbl">3. Asesmen Pembelajaran</td><td>Diagnostik awal, observasi sikap harian, penugasan terstruktur, serta evaluasi akhir semester.</td></tr>
    </table>
    ${noteBox}
    <div class="ttd">
      <div>
        <div>Mengetahui,<br/>Kepala ${escapeHtml(unitNama)}</div>
        <div class="space"></div>
        <div style="font-weight:700;text-decoration:underline;">${escapeHtml(submission.reviewedByName || unit?.kepalaSekolah || 'Kepala Sekolah')}</div>
      </div>
      <div>
        <div>Guru Penyusun,</div>
        <div class="space"></div>
        <div style="font-weight:700;text-decoration:underline;">${escapeHtml(submission.teacherName || '-')}</div>
        <div style="font-size:10px;color:#475569;">NIY. ${escapeHtml(submission.teacherNiy || '-')}</div>
      </div>
    </div>
  </body></html>`
}

/**
 * Mengunduh berkas RPP/RPM secara andal (atau menghasilkan ringkasan HTML untuk seed).
 */
export async function downloadRppSubmissionFile(submission = {}, { unit = null, settings = {} } = {}) {
  if (!submission) return false
  const readableUrl = await resolveRppReadableUrl(submission)
  if (readableUrl) {
    try {
      const response = await fetch(readableUrl)
      if (response.ok) {
        const blob = await response.blob()
        downloadBlob(blob, submission.fileName || 'dokumen_rpp_rpm')
        return true
      }
    } catch {
      /* fallback ke anchor */
    }
    try {
      const a = document.createElement('a')
      a.href = readableUrl
      a.download = submission.fileName || 'dokumen_rpp_rpm'
      a.rel = 'noopener'
      document.body.appendChild(a)
      a.click()
      a.remove()
      return true
    } catch {
      window.open(readableUrl, '_blank', 'noopener,noreferrer')
      return true
    }
  }

  // Fallback untuk item seed tanpa file biner
  const html = buildMockRppPreviewHtml(submission, { unit, settings })
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const base = String(submission.fileName || 'RPP_RPM').replace(/\.[^.]+$/, '')
  downloadBlob(blob, `${base}_pratinjau.html`)
  return true
}

// ============================================================================
// SINKRONISASI SUPABASE & REALTIME
// ============================================================================

export function rppSubmissionToRow(item = {}) {
  return {
    id: toStableUuid(item.id),
    unit_id: item.unitId || 'sd',
    teacher_id: Number(item.teacherId),
    teacher_niy: item.teacherNiy || null,
    teacher_name: item.teacherName || 'Guru',
    teacher_role_type: item.teacherRoleType || 'Guru Mapel',
    doc_type: item.docType || 'RPM',
    academic_year: item.academicYear || '2026/2027',
    semester: item.semester || 'Ganjil',
    class_id: item.classId ? toStableUuid(item.classId) : null,
    class_name: item.className || null,
    subject_id: item.subjectId ? toStableUuid(item.subjectId) : null,
    subject_name: item.subjectName || null,
    title: item.title || '',
    description: item.description || null,
    file_url: item.fileUrl && !String(item.fileUrl).startsWith('data:') ? item.fileUrl : null,
    file_path: item.filePath || null,
    file_name: item.fileName || 'dokumen.pdf',
    file_mime: item.fileMime || null,
    file_size: Number(item.fileSize) || 0,
    status: item.status || 'Menunggu Review',
    revision_count: Number(item.revisionCount) || 0,
    principal_note: item.principalNote || null,
    reviewed_by_user_id: item.reviewedByUserId || null,
    reviewed_by_name: item.reviewedByName || null,
    reviewed_at: item.reviewedAt || null,
    review_history: Array.isArray(item.reviewHistory) ? item.reviewHistory : [],
  }
}

export function rowToRppSubmission(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    teacherId: row.teacher_id != null ? Number(row.teacher_id) : null,
    teacherNiy: row.teacher_niy || '',
    teacherName: row.teacher_name || '',
    teacherRoleType: row.teacher_role_type || 'Guru Mapel',
    docType: row.doc_type || 'RPM',
    academicYear: row.academic_year || '2026/2027',
    semester: row.semester || 'Ganjil',
    classId: row.class_id ? fromStableUuid(row.class_id) : null,
    className: row.class_name || '',
    subjectId: row.subject_id ? fromStableUuid(row.subject_id) : null,
    subjectName: row.subject_name || '',
    title: row.title || '',
    description: row.description || '',
    fileUrl: row.file_url || '',
    filePath: row.file_path || '',
    fileName: row.file_name || '',
    fileMime: row.file_mime || '',
    fileSize: Number(row.file_size) || 0,
    status: row.status || 'Menunggu Review',
    revisionCount: Number(row.revision_count) || 0,
    principalNote: row.principal_note || '',
    reviewedByUserId: row.reviewed_by_user_id || null,
    reviewedByName: row.reviewed_by_name || '',
    reviewedAt: row.reviewed_at || null,
    reviewHistory: Array.isArray(row.review_history) ? row.review_history : [],
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  }
}

export async function syncRppSubmissionToSupabase(item, { queueOnError = true } = {}) {
  const row = item ? rppSubmissionToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('rpp_submissions').upsert(row)
    if (error) {
      console.warn('[syncRppSubmissionToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('rppSubmissions', 'upsert', item.id, item)
      return false
    }
    clearModuleSyncOp('rppSubmissions', item.id)
    return true
  } catch (err) {
    console.warn('[syncRppSubmissionToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('rppSubmissions', 'upsert', item.id, item)
    return false
  }
}

export async function deleteRppSubmissionFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('rpp_submissions').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteRppSubmissionFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('rppSubmissions', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('rppSubmissions', id)
    return true
  } catch (err) {
    console.warn('[deleteRppSubmissionFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('rppSubmissions', 'delete', id, null)
    return false
  }
}

export async function fetchRppSubmissionsFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const { data, error } = await supabase
      .from('rpp_submissions')
      .select('*')
      .order('updated_at', { ascending: false })
    if (error || !Array.isArray(data)) {
      return { rppSubmissions: { ok: false, rows: [] } }
    }
    return {
      rppSubmissions: { ok: true, rows: data.map(rowToRppSubmission) },
    }
  } catch {
    return null
  }
}

export function subscribeRppSubmissionsRealtime(onEvent) {
  if (!isSupabaseConfigured || !supabase || typeof supabase.channel !== 'function') {
    return () => {}
  }
  const channel = supabase
    .channel('rpp-submissions-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'rpp_submissions' },
      (payload) => {
        if (typeof onEvent === 'function') onEvent(payload)
      }
    )
    .subscribe()
  return () => {
    try { supabase.removeChannel(channel) } catch { /* ignore */ }
  }
}
