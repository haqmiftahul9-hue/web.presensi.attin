import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { downloadBlob } from './download.js'
import { escapeHtml } from './escapeHtml.js'
import {
  resolveOfficialKopData,
  drawOfficialKopSuratPdf,
  drawOfficialTitleAndMetaPdf,
  drawPdfPageNumbers,
  OFFICIAL_PDF_TABLE_STYLES,
} from './officialReportLayout.js'
import { GARIS_ISIAN } from './laporanSignature.js'
import {
  namaBulanDariKey,
  tanggalPendekISO,
  hariPendekISO,
  jamPendek,
} from '../data/presensiMobile.js'

const cachedLogoMap = new Map()

/**
 * Memuat gambar logo sebagai Data URL (cached) agar pembuatan PDF dapat
 * berjalan sinkron di dalam gestur klik pengguna tanpa diblokir browser mobile.
 */
export function preloadSlipLogoDataUrl(url = '/icons/logo-simpeg.png') {
  const src = String(url || '').trim()
  if (!src) return Promise.resolve(null)
  if (src.startsWith('data:image/')) {
    cachedLogoMap.set(src, src)
    return Promise.resolve(src)
  }
  if (cachedLogoMap.has(src)) {
    return Promise.resolve(cachedLogoMap.get(src))
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null)
  }

  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth || img.width || 128
        canvas.height = img.naturalHeight || img.height || 128
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        const dataUrl = canvas.toDataURL('image/png')
        cachedLogoMap.set(src, dataUrl)
        resolve(dataUrl)
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function getCachedSlipLogoDataUrl(url = '/icons/logo-simpeg.png') {
  const src = String(url || '').trim()
  if (!src) return null
  if (src.startsWith('data:image/')) return src
  return cachedLogoMap.get(src) || null
}

/**
 * Nama file PDF Slip Kehadiran yang seragam di layar pratinjau maupun unduhan.
 */
export function getSlipKehadiranFileName({ staff = {}, bulan = '' } = {}) {
  const rawName = String(staff?.name || 'Pegawai')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Pegawai'
  const rawBulan = String(bulan || new Date().toISOString().slice(0, 7)).replace(/[^0-9-]/g, '')
  return `Slip_Kehadiran_${rawName}_${rawBulan}.pdf`
}

function statusTeksSlip(baris) {
  if (!baris?.masuk) return { label: 'Alpha', tone: 'danger' }
  if ((baris.lateMinutes || 0) > 0) return { label: `Terlambat ${baris.lateMinutes} mnt`, tone: 'warning' }
  return { label: 'Tepat Waktu', tone: 'success' }
}

function findEntryByUnit(map, unitId) {
  if (!map || typeof map !== 'object' || !unitId) return null
  if (map[unitId] && typeof map[unitId] === 'object') return map[unitId]
  const matchedKey = Object.keys(map).find((k) => k.trim().toLowerCase() === unitId)
  return matchedKey && map[matchedKey] && typeof map[matchedKey] === 'object'
    ? map[matchedKey]
    : null
}

/**
 * Mengambil identitas penandatangan Slip Kehadiran langsung dari
 * Pengaturan Global Superadmin (`settings.penandatangan`), sehingga
 * Kepala Sekolah / Kepala Unit dan Petugas Presensi selalu sinkron.
 */
export function resolveSlipSignatories({
  staff = {},
  unit = null,
  settings = {},
  adminUsers = [],
} = {}) {
  const unitId = String(staff?.unitId || unit?.id || '').trim().toLowerCase()
  const unitNama = String(unit?.nama || unit?.name || '').trim()
  const penandatangan = settings?.penandatangan || {}

  // 1. Kepala Sekolah / Kepala Unit
  const kepsekSetting = findEntryByUnit(penandatangan.kepalaSekolah, unitId)
  const configuredKepsekName = String(kepsekSetting?.nama || '').trim()
  const configuredKepsekRole = String(kepsekSetting?.jabatan || '').trim()

  const fallbackKepsekAdmin = Array.isArray(adminUsers)
    ? adminUsers.find((u) => {
        const uUnit = String(u?.unitId || '').trim().toLowerCase()
        const uRole = String(u?.role || '').toLowerCase()
        return uUnit === unitId && uRole.includes('kepala')
      })?.name
    : ''

  const kepalaNama =
    configuredKepsekName ||
    String(fallbackKepsekAdmin || '').trim() ||
    String(unit?.kepalaSekolah || '').trim() ||
    ''

  const kepalaJabatan =
    configuredKepsekRole ||
    (unitNama ? `Kepala ${unitNama}` : 'Kepala Sekolah')

  // 2. Petugas Presensi (prioritas per unit -> fallback yayasan -> garis isian)
  const petugasUnitSetting = findEntryByUnit(penandatangan.petugasPresensi, unitId)
  const petugasYayasanSetting = findEntryByUnit(penandatangan.petugasPresensi, 'yayasan')
  const unitPetugasName = String(petugasUnitSetting?.nama || '').trim()
  const unitPetugasRole = String(petugasUnitSetting?.jabatan || '').trim()
  const yayasanPetugasName = String(petugasYayasanSetting?.nama || '').trim()
  const yayasanPetugasRole = String(petugasYayasanSetting?.jabatan || '').trim()

  let petugasNama = ''
  let petugasJabatan = unitPetugasRole || (unitNama ? `Petugas Presensi ${unitNama}` : 'Petugas Presensi')

  if (unitPetugasName) {
    petugasNama = unitPetugasName
  } else if (yayasanPetugasName) {
    petugasNama = yayasanPetugasName
    petugasJabatan = yayasanPetugasRole || 'Petugas Presensi Yayasan'
  }

  // 3. Pegawai yang bersangkutan
  const pegawaiNama = String(staff?.name || '-').trim() || '-'

  return {
    kepalaSekolah: {
      nama: kepalaNama,
      jabatan: kepalaJabatan,
      displayNama: kepalaNama || '_______________________',
    },
    petugasPresensi: {
      nama: petugasNama,
      jabatan: petugasJabatan,
      displayNama: petugasNama || '_______________________',
    },
    pegawai: {
      nama: pegawaiNama,
      jabatan: 'Pegawai yang bersangkutan',
      displayNama: pegawaiNama,
    },
  }
}

function formatTtdName(nama) {
  const clean = String(nama || '').trim()
  return clean ? `(${clean})` : GARIS_ISIAN
}

function drawSlipSignaturePdf(doc, {
  startY = null,
  signatories,
  rightCity = 'Pariaman',
  staffName = '-',
} = {}) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginX = 15
  const gap = 8
  const colW = (pageWidth - marginX * 2 - gap * 2) / 3
  const centers = [
    marginX + colW / 2,
    marginX + colW + gap + colW / 2,
    marginX + (colW + gap) * 2 + colW / 2,
  ]

  let y = (startY ?? doc.lastAutoTable?.finalY ?? 60) + 8
  const kepalaRoleLines = doc.splitTextToSize(String(signatories.kepalaSekolah.jabatan || 'Kepala Sekolah'), colW)
  const petugasRoleLines = doc.splitTextToSize(String(signatories.petugasPresensi.jabatan || 'Petugas Presensi'), colW)
  const maxRoleLines = Math.max(kepalaRoleLines.length, petugasRoleLines.length, 1)
  const blockH = 5.5 + maxRoleLines * 4 + 20 + 6

  if (y + blockH > pageHeight - 14) {
    doc.addPage()
    y = 22
  }

  const tglCetak = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  // Baris 1: Kota & Tanggal cetak di atas kolom kanan
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(51, 65, 85)
  doc.text(`${rightCity}, ${tglCetak}`, centers[2], y, { align: 'center' })

  // Baris 2: Label atas
  y += 5.5
  doc.setTextColor(15, 23, 42)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.text('Mengetahui,', centers[0], y, { align: 'center' })
  doc.text('Diverifikasi oleh,', centers[1], y, { align: 'center' })
  doc.text('Pegawai yang bersangkutan,', centers[2], y, { align: 'center' })

  // Baris 3: Jabatan sesuai pengaturan penandatanganan
  y += 4.2
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.2)
  doc.setTextColor(51, 65, 85)
  doc.text(kepalaRoleLines, centers[0], y, { align: 'center' })
  doc.text(petugasRoleLines, centers[1], y, { align: 'center' })

  // Ruang tanda tangan
  y += maxRoleLines * 4 + 17

  // Baris 4: Nama penandatangan
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.3)
  doc.setTextColor(15, 23, 42)
  const drawName = (text, cx) => {
    const lines = doc.splitTextToSize(text, colW)
    doc.text(lines, cx, y, { align: 'center' })
  }
  drawName(formatTtdName(signatories.kepalaSekolah.nama), centers[0])
  drawName(formatTtdName(signatories.petugasPresensi.nama), centers[1])
  drawName(formatTtdName(staffName || signatories.pegawai.nama), centers[2])
}

function resolveSlipContext({
  staff = {},
  unit = null,
  settings = {},
  adminUsers = [],
  bulan = '',
  namaBulan = '',
  rekap = {},
  rataTelat = null,
  baris = [],
  disetujui = [],
  zonaWaktu = 'WIB',
  ringkasanJamKerja = '',
  logoDataUrl = null,
} = {}) {
  const tahun = String(bulan || '').split('-')[0] || String(new Date().getFullYear())
  const resolvedNamaBulan = namaBulan || namaBulanDariKey(bulan)
  const signatories = resolveSlipSignatories({ staff, unit, settings, adminUsers })
  const kopBase = resolveOfficialKopData({
    settings,
    unitObj: unit,
    unitId: staff?.unitId || unit?.id || '',
    unitLabel: unit?.nama || '',
    principalName: signatories.kepalaSekolah.nama || '',
  })

  const logoSrc = logoDataUrl || getCachedSlipLogoDataUrl(kopBase.logoUrl || '/icons/logo-simpeg.png') || kopBase.logoUrl
  const kop = { ...kopBase, logoUrl: logoSrc }

  const kepalaUnitName = signatories.kepalaSekolah.displayNama

  const appName = settings?.namaAplikasi || 'Attin Smartschool System'
  const safeRekap = {
    hadir: Number(rekap?.hadir ?? 0),
    tepatWaktu: Number(rekap?.tepatWaktu ?? 0),
    terlambat: Number(rekap?.terlambat ?? 0),
    izin: Number(Array.isArray(disetujui) ? disetujui.length : disetujui ?? 0),
  }
  const telatLabel = rataTelat ? `Rata-rata telat ${rataTelat} menit` : 'Tanpa keterlambatan'

  return {
    tahun,
    namaBulan: resolvedNamaBulan,
    periodeLabel: `${resolvedNamaBulan} ${tahun}`,
    kop,
    signatories,
    kepalaUnitName,
    appName,
    safeRekap,
    telatLabel,
    baris: Array.isArray(baris) ? baris : [],
    zonaWaktu: zonaWaktu || 'WIB',
    ringkasanJamKerja: ringkasanJamKerja || '-',
  }
}

/**
 * Menghasilkan objek jsPDF A4 Portrait resmi untuk Slip Kehadiran Pegawai.
 */
export function buildSlipKehadiranDoc(params = {}) {
  const ctx = resolveSlipContext(params)
  const { staff = {}, unit = null } = params

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const marginX = 15
  const contentW = pageWidth - marginX * 2

  let cursorY = drawOfficialKopSuratPdf(doc, ctx.kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'SLIP KEHADIRAN PEGAWAI',
    subtitle: `Periode: ${ctx.periodeLabel}`,
    startY: cursorY,
    metaPairs: [
      { label: 'Nama Pegawai', value: staff?.name || '-' },
      { label: 'Unit Sekolah', value: unit?.nama || ctx.kop.unitNama },
      { label: 'NIY', value: staff?.niy || '-' },
      { label: 'Jabatan', value: staff?.role || '-' },
      { label: 'Periode', value: ctx.periodeLabel },
      { label: 'Kedisiplinan', value: ctx.telatLabel },
    ],
  })

  // 4 Kartu Ringkasan KPI Kehadiran
  const cards = [
    { label: 'HADIR', value: String(ctx.safeRekap.hadir), rgb: [4, 120, 87], bg: [236, 253, 245], border: [167, 243, 208] },
    { label: 'TEPAT WAKTU', value: String(ctx.safeRekap.tepatWaktu), rgb: [15, 23, 42], bg: [248, 250, 252], border: [203, 213, 225] },
    { label: 'TERLAMBAT', value: String(ctx.safeRekap.terlambat), rgb: [180, 83, 9], bg: [255, 251, 235], border: [253, 230, 138] },
    { label: 'IZIN / CUTI', value: String(ctx.safeRekap.izin), rgb: [29, 78, 216], bg: [239, 246, 255], border: [191, 219, 254] },
  ]
  const cardGap = 3
  const cardW = (contentW - cardGap * 3) / 4
  const cardH = 15

  cards.forEach((c, idx) => {
    const cx = marginX + idx * (cardW + cardGap)
    doc.setFillColor(...c.bg)
    doc.setDrawColor(...c.border)
    doc.setLineWidth(0.3)
    doc.roundedRect(cx, cursorY, cardW, cardH, 1.8, 1.8, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.8)
    doc.setTextColor(71, 85, 105)
    doc.text(c.label, cx + cardW / 2, cursorY + 5, { align: 'center' })

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12.5)
    doc.setTextColor(...c.rgb)
    doc.text(c.value, cx + cardW / 2, cursorY + 12, { align: 'center' })
  })

  cursorY += cardH + 6

  // Judul Bagian Tabel
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(15, 23, 42)
  doc.text('Rincian Kehadiran Harian', marginX, cursorY)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.2)
  doc.setTextColor(71, 85, 105)
  doc.text(ctx.telatLabel, marginX + contentW, cursorY, { align: 'right' })
  cursorY += 3

  const tableBody = ctx.baris.length > 0
    ? ctx.baris.map((h, i) => {
        const st = statusTeksSlip(h)
        return [
          i + 1,
          hariPendekISO(h.date),
          tanggalPendekISO(h.date),
          jamPendek(h.masuk) || '--:--',
          jamPendek(h.pulang) || '--:--',
          st.label,
        ]
      })
    : [[
        {
          content: `Belum ada data kehadiran tercatat pada ${ctx.periodeLabel}.`,
          colSpan: 6,
          styles: { halign: 'center', fontStyle: 'italic', textColor: [100, 116, 139], cellPadding: 5 },
        },
      ]]

  autoTable(doc, {
    ...OFFICIAL_PDF_TABLE_STYLES,
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    tableWidth: contentW,
    head: [['No', 'Hari', 'Tanggal', 'Jam Masuk', 'Jam Pulang', 'Status Kehadiran']],
    body: tableBody,
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 22, halign: 'center' },
      2: { cellWidth: 34, halign: 'center' },
      3: { cellWidth: 28, halign: 'center' },
      4: { cellWidth: 28, halign: 'center' },
      5: { cellWidth: contentW - 124, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 5 && ctx.baris.length > 0) {
        const val = String(data.cell.raw || '')
        if (val.startsWith('Terlambat')) {
          data.cell.styles.textColor = [180, 83, 9]
          data.cell.styles.fontStyle = 'bold'
        } else if (val === 'Alpha') {
          data.cell.styles.textColor = [185, 28, 28]
          data.cell.styles.fontStyle = 'bold'
        } else if (val === 'Tepat Waktu') {
          data.cell.styles.textColor = [4, 120, 87]
          data.cell.styles.fontStyle = 'bold'
        }
      }
    },
  })

  let afterTableY = (doc.lastAutoTable?.finalY || cursorY + 20) + 5
  const pageHeight = doc.internal.pageSize.getHeight()

  const catatanText = `Jam kerja global ${ctx.zonaWaktu}: ${ctx.ringkasanJamKerja}. Slip ini dihasilkan langsung dari data presensi ${ctx.appName}.`
  const noteLines = doc.splitTextToSize(catatanText, contentW)
  if (afterTableY + noteLines.length * 4 + 48 > pageHeight - 14) {
    doc.addPage()
    afterTableY = 20
  }

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8)
  doc.setTextColor(71, 85, 105)
  doc.text(noteLines, marginX, afterTableY)
  afterTableY += noteLines.length * 4 + 2

  drawSlipSignaturePdf(doc, {
    startY: afterTableY,
    signatories: ctx.signatories,
    rightCity: ctx.kop.city,
    staffName: staff?.name || '-',
  })

  drawPdfPageNumbers(doc)
  return doc
}

/**
 * Membangun HTML Pratinjau A4 Portrait untuk Slip Kehadiran Pegawai
 * agar tampil tajam dan presisi 1:1 di layar mobile maupun desktop.
 */
export function buildSlipKehadiranPreviewHtml(params = {}) {
  const ctx = resolveSlipContext(params)
  const { staff = {}, unit = null } = params
  const logoImg =
    ctx.kop.logoUrl && (ctx.kop.logoUrl.startsWith('data:image/') || ctx.kop.logoUrl.startsWith('/'))
      ? `<img class="kop-logo" src="${escapeHtml(ctx.kop.logoUrl)}" alt="Logo Yayasan" />`
      : `<div class="kop-badge">${escapeHtml(ctx.kop.acronym || 'ATTIN')}</div>`

  const tglCetak = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const rowsHtml = ctx.baris.length > 0
    ? ctx.baris
        .map((h, i) => {
          const st = statusTeksSlip(h)
          const badgeClass =
            st.tone === 'warning'
              ? 'st-warn'
              : st.tone === 'danger'
                ? 'st-danger'
                : 'st-ok'
          return `
            <tr class="${i % 2 === 1 ? 'alt' : ''}">
              <td class="tc">${i + 1}</td>
              <td class="tc">${escapeHtml(hariPendekISO(h.date))}</td>
              <td class="tc">${escapeHtml(tanggalPendekISO(h.date))}</td>
              <td class="tc mono">${escapeHtml(jamPendek(h.masuk) || '--:--')}</td>
              <td class="tc mono">${escapeHtml(jamPendek(h.pulang) || '--:--')}</td>
              <td class="tc"><span class="st ${badgeClass}">${escapeHtml(st.label)}</span></td>
            </tr>
          `
        })
        .join('')
    : `<tr><td colspan="6" class="empty-row">Belum ada data kehadiran tercatat pada ${escapeHtml(ctx.periodeLabel)}.</td></tr>`

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 20px 24px;
    font-family: Arial, Helvetica, sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 10.5px;
    line-height: 1.4;
  }
  .kop {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-bottom: 8px;
    border-bottom: 3px solid #000000;
    position: relative;
  }
  .kop::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    bottom: -5px;
    border-bottom: 1px solid #000000;
  }
  .kop-logo { width: 52px; height: 52px; object-fit: contain; flex-shrink: 0; }
  .kop-badge {
    width: 52px; height: 52px;
    border: 1.5px solid #1e293b;
    border-radius: 6px;
    background: #f8fafc;
    display: flex; align-items: center; justify-content: center;
    font-weight: 800; font-size: 10px; flex-shrink: 0;
  }
  .kop-text { flex: 1; text-align: center; padding-right: 18px; }
  .kop-org { font-size: 13.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; }
  .kop-unit { font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: #1e293b; margin-top: 1px; }
  .kop-sub { font-size: 9px; color: #475569; margin-top: 2px; }
  .title-block { text-align: center; margin: 14px 0 10px; }
  .title-main { font-size: 13.5px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; }
  .title-sub { font-size: 10.5px; color: #334155; margin-top: 2px; }
  .title-line { width: 170px; height: 1.5px; background: #334155; margin: 5px auto 0; }
  .meta-box {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    padding: 8px 12px;
    margin-bottom: 10px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 16px;
  }
  .meta-row { display: flex; gap: 6px; font-size: 9.8px; }
  .meta-lbl { width: 82px; font-weight: 700; color: #334155; flex-shrink: 0; }
  .meta-val { color: #0f172a; word-break: break-word; }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-bottom: 12px;
  }
  .kpi-card {
    border-radius: 5px;
    padding: 7px 6px;
    text-align: center;
    border: 1px solid;
  }
  .kpi-lbl { font-size: 8px; font-weight: 800; letter-spacing: 0.4px; color: #475569; }
  .kpi-val { font-size: 16px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .kpi-green { background: #ecfdf5; border-color: #a7f3d0; }
  .kpi-green .kpi-val { color: #047857; }
  .kpi-slate { background: #f8fafc; border-color: #cbd5e1; }
  .kpi-slate .kpi-val { color: #0f172a; }
  .kpi-amber { background: #fffbeb; border-color: #fde68a; }
  .kpi-amber .kpi-val { color: #b45309; }
  .kpi-blue { background: #eff6ff; border-color: #bfdbfe; }
  .kpi-blue .kpi-val { color: #1d4ed8; }
  .sec-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 5px;
  }
  .sec-title { font-size: 10.5px; font-weight: 800; color: #0f172a; }
  .sec-note { font-size: 9.5px; color: #475569; }
  table.data-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 9.5px;
  }
  table.data-table th {
    background: #e2e8f0;
    color: #0f172a;
    font-weight: 800;
    padding: 6px 5px;
    border: 1px solid #64748b;
    text-align: center;
  }
  table.data-table td {
    padding: 5px 6px;
    border: 1px solid #94a3b8;
    vertical-align: middle;
  }
  table.data-table tr.alt td { background: #f8fafc; }
  .tc { text-align: center; }
  .mono { font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .st { font-weight: 700; font-size: 9px; }
  .st-ok { color: #047857; }
  .st-warn { color: #b45309; }
  .st-danger { color: #b91c1c; }
  .empty-row { text-align: center; font-style: italic; color: #64748b; padding: 14px 8px !important; }
  .footnote {
    margin-top: 10px;
    font-size: 9px;
    font-style: italic;
    color: #475569;
    line-height: 1.45;
  }
  .ttd-wrap {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
    margin-top: 18px;
    text-align: center;
    font-size: 9.2px;
  }
  .ttd-col { display: flex; flex-direction: column; align-items: center; }
  .ttd-role { color: #334155; font-size: 8.8px; line-height: 1.3; min-height: 22px; }
  .ttd-space { height: 42px; }
  .ttd-name { font-weight: 700; text-decoration: underline; overflow-wrap: anywhere; }
</style>
</head>
<body>
  <div class="kop">
    ${logoImg}
    <div class="kop-text">
      <div class="kop-org">${escapeHtml(ctx.kop.yayasanNama)}</div>
      <div class="kop-unit">${escapeHtml(ctx.kop.unitNama)}</div>
      <div class="kop-sub">${escapeHtml(ctx.kop.alamat || '-')} &bull; Telp/WA: ${escapeHtml(ctx.kop.kontak || '-')} &bull; Email: ${escapeHtml(ctx.kop.email || '-')}</div>
    </div>
  </div>

  <div class="title-block">
    <div class="title-main">SLIP KEHADIRAN PEGAWAI</div>
    <div class="title-sub">Periode: ${escapeHtml(ctx.periodeLabel)}</div>
    <div class="title-line"></div>
  </div>

  <div class="meta-box">
    <div class="meta-row"><span class="meta-lbl">Nama Pegawai:</span><span class="meta-val">${escapeHtml(staff?.name || '-')}</span></div>
    <div class="meta-row"><span class="meta-lbl">Unit Sekolah:</span><span class="meta-val">${escapeHtml(unit?.nama || ctx.kop.unitNama)}</span></div>
    <div class="meta-row"><span class="meta-lbl">NIY:</span><span class="meta-val">${escapeHtml(staff?.niy || '-')}</span></div>
    <div class="meta-row"><span class="meta-lbl">Jabatan:</span><span class="meta-val">${escapeHtml(staff?.role || '-')}</span></div>
    <div class="meta-row"><span class="meta-lbl">Periode:</span><span class="meta-val">${escapeHtml(ctx.periodeLabel)}</span></div>
    <div class="meta-row"><span class="meta-lbl">Kedisiplinan:</span><span class="meta-val">${escapeHtml(ctx.telatLabel)}</span></div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card kpi-green"><div class="kpi-lbl">HADIR</div><div class="kpi-val">${ctx.safeRekap.hadir}</div></div>
    <div class="kpi-card kpi-slate"><div class="kpi-lbl">TEPAT WAKTU</div><div class="kpi-val">${ctx.safeRekap.tepatWaktu}</div></div>
    <div class="kpi-card kpi-amber"><div class="kpi-lbl">TERLAMBAT</div><div class="kpi-val">${ctx.safeRekap.terlambat}</div></div>
    <div class="kpi-card kpi-blue"><div class="kpi-lbl">IZIN / CUTI</div><div class="kpi-val">${ctx.safeRekap.izin}</div></div>
  </div>

  <div class="sec-head">
    <span class="sec-title">Rincian Kehadiran Harian</span>
    <span class="sec-note">${escapeHtml(ctx.telatLabel)}</span>
  </div>

  <table class="data-table">
    <thead>
      <tr>
        <th style="width:32px;">No</th>
        <th style="width:52px;">Hari</th>
        <th style="width:82px;">Tanggal</th>
        <th style="width:72px;">Jam Masuk</th>
        <th style="width:72px;">Jam Pulang</th>
        <th>Status Kehadiran</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footnote">
    Jam kerja global ${escapeHtml(ctx.zonaWaktu)}: ${escapeHtml(ctx.ringkasanJamKerja)}. Slip ini dihasilkan langsung dari data presensi ${escapeHtml(ctx.appName)}.
  </div>

  <div class="ttd-wrap">
    <div class="ttd-col">
      <div>&nbsp;</div>
      <div><strong>Mengetahui,</strong></div>
      <div class="ttd-role">${escapeHtml(ctx.signatories.kepalaSekolah.jabatan)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(formatTtdName(ctx.signatories.kepalaSekolah.nama))}</div>
    </div>
    <div class="ttd-col">
      <div>&nbsp;</div>
      <div><strong>Diverifikasi oleh,</strong></div>
      <div class="ttd-role">${escapeHtml(ctx.signatories.petugasPresensi.jabatan)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(formatTtdName(ctx.signatories.petugasPresensi.nama))}</div>
    </div>
    <div class="ttd-col">
      <div>${escapeHtml(ctx.kop.city)}, ${escapeHtml(tglCetak)}</div>
      <div><strong>Pegawai yang bersangkutan,</strong></div>
      <div class="ttd-role">&nbsp;</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(formatTtdName(staff?.name || '-'))}</div>
    </div>
  </div>
</body>
</html>`
}

/**
 * Mengunduh file PDF Slip Kehadiran Pegawai langsung ke perangkat pengguna.
 * Jika logo sudah dipreload (via preloadSlipLogoDataUrl), proses berjalan sinkron
 * di dalam gestur klik sehingga tidak pernah diblokir browser mobile.
 */
export function downloadSlipKehadiranPDF(params = {}) {
  const doc = buildSlipKehadiranDoc(params)
  const fileName = getSlipKehadiranFileName({
    staff: params.staff,
    bulan: params.bulan,
  })
  const blob = doc.output('blob')
  downloadBlob(blob, fileName)
  return { fileName, size: blob.size }
}
