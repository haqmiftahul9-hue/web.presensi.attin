// Ekspor Kartu ID ke PDF (jsPDF), menggambar ulang wajah kartu yang sama
// dengan yang tampil di layar.
//
// Menggambar vektor (bukan screenshot) disengaja: barcode, QR, teks, dan
// garis tetap tajam pada skala apa pun, ukuran kartu benar-benar 53.98 x
// 85.60 mm, dan printer kartu direct-to-card bisa langsung dicetak tanpa
// penskalaan. Setiap modul QR digambar sebagai persegi panjang tersendiri,
// sehingga "resolusi" QR di PDF tidak terbatas — bukan gambar 72 dpi.
//
// Kartu berdua muka (foto berwarna di tengah + identitas di depan, QR +
// barcode + wave berlapis di belakang), jadi satu baris menghasilkan DUA
// halaman: muka depan lalu muka belakang.

import { jsPDF } from 'jspdf'
import { downloadBlob } from './download.js'
import { encodeQrMatrix, QR_QUIET_ZONE } from './qrcode.js'
import { toBarRuns, BARCODE_QUIET_MODULES } from './barcode.js'
import {
  cardPhotoOf, formatDateID, shortUnitCode, resolveUnitLogo,
  CARD_QR_PREFIX_LABEL, CARD_SIZE_MM, CARD_GEOMETRY, EM_PER_WIDTH,
  printLayoutByValue,
} from '../data/employeeCard.js'
import { cardPalette, hexToRgb } from '../data/cardPalette.js'

// Skala tipografi: kartu CR80 potrait lebarnya EM_PER_WIDTH "em"
// (lihat EmployeeIdCard). 1 em = 53.98 / 24.78 = 2.178 mm.
const toPt = (mm) => mm * 2.834645669

export const DEFAULT_PDF_FILE_NAME = 'Kartu_ID_Pegawai_Attin_Indonesia.pdf'

function initialsOf(name) {
  const parts = String(name || '').split(/[\s,]+/).filter(Boolean)
  return (parts.slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase()
}

function drawText(doc, text, x, y, { size, color, font = 'helvetica', style = 'normal', align = 'left', angle = 0 } = {}) {
  if (text === null || text === undefined || text === '') return
  doc.setFont(font, style)
  doc.setFontSize(toPt(size))
  doc.setTextColor(color[0], color[1], color[2])
  doc.text(String(text), x, y, { align, baseline: 'middle', angle })
}

function truncateToWidth(doc, text, maxWidth, { size, font = 'helvetica', style = 'normal' }) {
  const raw = String(text || '')
  if (!raw) return ''
  doc.setFont(font, style)
  doc.setFontSize(toPt(size))
  if (doc.getTextWidth(raw) <= maxWidth) return raw
  let cut = raw
  while (cut.length > 1 && doc.getTextWidth(`${cut}…`) > maxWidth) {
    cut = cut.slice(0, -1)
  }
  return `${cut.trimEnd()}…`
}

function wrapLines(doc, text, maxWidth, maxLines, { size, font = 'helvetica', style = 'bold' }) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  doc.setFont(font, style)
  doc.setFontSize(toPt(size))
  const lines = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (doc.getTextWidth(candidate) <= maxWidth || !current) {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = truncateToWidth(doc, lines.slice(maxLines - 1).join(' '), maxWidth, { size, font, style })
  return kept
}

/**
 * QR sebagai vektor: satu persegi panjang filled per modul gelap.
 */
function drawQr(doc, value, x, y, size) {
  const matrix = encodeQrMatrix(value)
  if (!matrix) return
  const total = matrix.size + QR_QUIET_ZONE * 2
  const module = size / total
  doc.setFillColor(255, 255, 255)
  doc.rect(x, y, size, size, 'F')
  doc.setFillColor(0, 0, 0)
  const offset = QR_QUIET_ZONE * module
  for (let row = 0; row < matrix.size; row++) {
    let runStart = -1
    for (let col = 0; col <= matrix.size; col++) {
      const dark = col < matrix.size && matrix.modules[row][col] === 1
      if (dark && runStart === -1) runStart = col
      if (!dark && runStart !== -1) {
        doc.rect(x + offset + runStart * module, y + offset + row * module, (col - runStart) * module, module, 'F')
        runStart = -1
      }
    }
  }
}

/**
 * Barcode 1D sebagai vektor. `width` adalah lebar kotak luar termasuk quiet
 * zone 10 modul, sama seperti pada komponen <BarcodeSvg>.
 */
function drawBarcode(doc, value, x, y, width, height) {
  const { runs, totalWidth, ok } = toBarRuns(value)
  if (!ok || totalWidth === 0) return
  const viewWidth = totalWidth + BARCODE_QUIET_MODULES * 2
  const unit = width / viewWidth
  doc.setFillColor(255, 255, 255)
  doc.rect(x, y, width, height, 'F')
  doc.setFillColor(0, 0, 0)
  let offset = BARCODE_QUIET_MODULES
  for (const run of runs) {
    if (run.bar) doc.rect(x + offset * unit, y, run.width * unit, height, 'F')
    offset += run.width
  }
}

/** Pola watermark berulang logo Yayasan beropasitas halus, lurus dan sejajar di muka belakang. */
function drawWatermarkGrid(doc, watermarkDataUrl, x, y, width, height, { opacity = 0.065, em = 2.178 } = {}) {
  if (!watermarkDataUrl) return
  const cols = 4
  const rows = 6
  const pad = em * 0.65
  const cellW = (width - pad * 2) / cols
  const cellH = (height - pad * 2) / rows
  const tileSize = em * 2.8

  doc.setGState(new doc.GState({ opacity }))
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tx = x + pad + c * cellW + (cellW - tileSize) / 2
      const ty = y + pad + r * cellH + (cellH - tileSize) / 2
      try {
        doc.addImage(watermarkDataUrl, 'PNG', tx, ty, tileSize, tileSize, undefined, 'FAST')
      } catch {
        // Lewati jika gambar gagal digambar
      }
    }
  }
  doc.setGState(new doc.GState({ opacity: 1 }))
}

/** Faset dekoratif modern pada muka depan — padanan dari <FrontDecor> di DOM. */
function drawFrontDecor(doc, x, y, width, height, palette) {
  const strong = hexToRgb(palette.primaryStrong)
  const accent = hexToRgb(palette.accent)
  const light = hexToRgb(palette.light)

  // Halo aksen lembut di belakang foto tengah
  doc.setGState(new doc.GState({ opacity: 0.24 }))
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.circle(x + width * 0.5, y + height * 0.38, width * 0.48, 'F')

  // Faset geometris kanan-atas
  doc.setGState(new doc.GState({ opacity: 0.42 }))
  doc.setFillColor(strong[0], strong[1], strong[2])
  doc.triangle(x + width * 0.56, y, x + width, y, x + width, y + height * 0.3, 'F')

  doc.setGState(new doc.GState({ opacity: 0.08 }))
  doc.setFillColor(light[0], light[1], light[2])
  doc.triangle(x + width * 0.74, y, x + width, y, x + width, y + height * 0.16, 'F')

  // Faset miring gelap di bawah untuk kontras teks identitas
  doc.setGState(new doc.GState({ opacity: 0.32 }))
  doc.setFillColor(strong[0], strong[1], strong[2])
  doc.path([
    { op: 'm', c: [x, y + height * 0.74] },
    { op: 'l', c: [x + width, y + height * 0.6] },
    { op: 'l', c: [x + width, y + height] },
    { op: 'l', c: [x, y + height] },
    { op: 'z', c: [] },
  ], 'F')

  // Garis aksen diagonal tipis di kanan-atas
  doc.setGState(new doc.GState({ opacity: 0.45 }))
  doc.setDrawColor(accent[0], accent[1], accent[2])
  doc.setLineWidth(0.22)
  doc.line(x + width * 0.56, y, x + width, y + height * 0.3)

  doc.setGState(new doc.GState({ opacity: 1 }))
}

/** Faset dekoratif sudut pada bagian atas muka belakang — padanan dari <BackDecor>. */
function drawBackDecor(doc, x, y, width, height, palette) {
  const primary = hexToRgb(palette.primary)
  const accent = hexToRgb(palette.accent)

  doc.setGState(new doc.GState({ opacity: 0.16 }))
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.triangle(x, y, x + width * 0.28, y, x, y + height * 0.125, 'F')

  doc.setGState(new doc.GState({ opacity: 0.08 }))
  doc.setFillColor(primary[0], primary[1], primary[2])
  doc.triangle(x + width * 0.62, y, x + width, y, x + width, y + height * 0.2, 'F')

  doc.setGState(new doc.GState({ opacity: 0.45 }))
  doc.setDrawColor(accent[0], accent[1], accent[2])
  doc.setLineWidth(0.22)
  doc.line(x + width * 0.62, y, x + width, y + height * 0.2)

  doc.setGState(new doc.GState({ opacity: 1 }))
}

/** Gelombang berlapis 3 tingkat di kaki muka belakang — padanan dari <BackWave> di DOM. */
function drawWave(doc, x, y, width, height, palette) {
  const accent = hexToRgb(palette.accent)
  const wave = hexToRgb(palette.wave)
  const deep = hexToRgb(palette.primaryDeep)
  const cx = (v) => x + width * v
  const cy = (v) => y + height * v

  // Lapisan 1: pita aksen terang
  doc.setGState(new doc.GState({ opacity: 0.88 }))
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.path([
    { op: 'm', c: [cx(0), cy(0.26)] },
    { op: 'c', c: [cx(0.26), cy(0.48), cx(0.56), cy(0.16), cx(1), cy(0.04)] },
    { op: 'l', c: [cx(1), cy(1)] },
    { op: 'l', c: [cx(0), cy(1)] },
    { op: 'z', c: [] },
  ], 'F')

  // Lapisan 2: gelombang tengah
  doc.setGState(new doc.GState({ opacity: 1 }))
  doc.setFillColor(wave[0], wave[1], wave[2])
  doc.path([
    { op: 'm', c: [cx(0), cy(0.36)] },
    { op: 'c', c: [cx(0.28), cy(0.54), cx(0.62), cy(0.28), cx(1), cy(0.14)] },
    { op: 'l', c: [cx(1), cy(1)] },
    { op: 'l', c: [cx(0), cy(1)] },
    { op: 'z', c: [] },
  ], 'F')

  // Lapisan 3: dasar gelombang gelap
  doc.setFillColor(deep[0], deep[1], deep[2])
  doc.path([
    { op: 'm', c: [cx(0), cy(0.48)] },
    { op: 'c', c: [cx(0.3), cy(0.62), cx(0.66), cy(0.38), cx(1), cy(0.26)] },
    { op: 'l', c: [cx(1), cy(1)] },
    { op: 'l', c: [cx(0), cy(1)] },
    { op: 'z', c: [] },
  ], 'F')
}

/**
 * Gradien vertikal pada persegi panjang membulat.
 */
function fillVerticalGradientRounded(doc, x, y, w, h, r, from, to, steps = 24) {
  const mix = (a, b, t) => [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]

  doc.setFillColor(from[0], from[1], from[2])
  doc.roundedRect(x, y, w, h, r, r, 'F')

  const top = y + r
  const bottom = y + h - r
  const bandH = (bottom - top) / steps
  for (let i = 0; i < steps; i++) {
    const c = mix(from, to, (i + 0.5) / steps)
    doc.setFillColor(c[0], c[1], c[2])
    doc.rect(x, top + i * bandH, w, bandH + 0.02, 'F')
  }
  doc.setFillColor(to[0], to[1], to[2])
  doc.rect(x, bottom, w, r, 'F')
}

function drawUnitChip(doc, chipX, chipY, logoSize, radius, { unit, logoDataUrl, primary, borderColor = null }) {
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(chipX, chipY, logoSize, logoSize, radius, radius, 'F')
  if (borderColor) {
    doc.setDrawColor(borderColor[0], borderColor[1], borderColor[2])
    doc.setLineWidth(0.14)
    doc.roundedRect(chipX, chipY, logoSize, logoSize, radius, radius, 'S')
  }
  const inset = logoSize * 0.08
  if (logoDataUrl) {
    try {
      doc.addImage(
        logoDataUrl, 'AUTO',
        chipX + inset, chipY + inset,
        logoSize - inset * 2, logoSize - inset * 2,
        undefined, 'FAST',
      )
      return
    } catch {
      // Fallback ke kode unit
    }
  }
  drawText(doc, shortUnitCode(unit), chipX + logoSize / 2, chipY + logoSize / 2, {
    size: logoSize * 0.36, color: primary, style: 'bold', align: 'center',
  })
}

/**
 * Muka depan: Logo Unit, Foto Full Color di tengah, Nama, Jabatan, NIY/NIP,
 * dan satu Unit di footer. Tanpa watermark, QR, maupun barcode.
 */
function drawCardFront(doc, row, settings, unit, { x, y, width, photoDataUrl, logoDataUrl, palette }) {
  const G = CARD_GEOMETRY.front
  const height = width * (CARD_SIZE_MM.height / CARD_SIZE_MM.width)
  const em = width / EM_PER_WIDTH
  const radius = 2.4

  const primary = hexToRgb(palette.primary)
  const primaryDeep = hexToRgb(palette.primaryDeep)
  const accent = hexToRgb(palette.accent)
  const ink = hexToRgb(palette.ink)
  const white = [255, 255, 255]

  fillVerticalGradientRounded(doc, x, y, width, height, radius, primary, primaryDeep)
  drawFrontDecor(doc, x, y, width, height, palette)

  const padX = em * G.padX

  // ---- Slot lanyard tengah atas ----
  const slotW = em * G.slotW
  const slotH = em * G.slotH
  doc.setFillColor(10, 12, 24)
  doc.setGState(new doc.GState({ opacity: 0.44 }))
  doc.roundedRect(x + width / 2 - slotW / 2, y + em * G.slotTop, slotW, slotH, slotH / 2, slotH / 2, 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))

  // ---- Header terpusat: Logo Unit + Nama Unit & Yayasan ----
  const headerTop = y + em * G.headerTop
  const headerH = em * G.header
  const logoSize = em * G.logo
  const namaUnit = unit?.nama || row.staff.unit || settings?.namaAplikasi || 'Attin Smartschool System'
  const namaYayasan = settings?.namaYayasan || 'Yayasan Islam Attin Indonesia'
  const maxTextW = width - padX * 2 - logoSize - em * 0.6

  const shownUnit = truncateToWidth(doc, namaUnit, maxTextW, { size: em * G.headerTitle, style: 'bold' })
  const shownYayasan = truncateToWidth(doc, namaYayasan, maxTextW, { size: em * G.headerLabel, style: 'normal' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(toPt(em * G.headerTitle))
  const unitW = doc.getTextWidth(shownUnit)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(toPt(em * G.headerLabel))
  const yayasanW = doc.getTextWidth(shownYayasan)
  const clusterW = logoSize + em * 0.55 + Math.max(unitW, yayasanW)
  const clusterX = x + (width - clusterW) / 2
  const chipY = headerTop + (headerH - logoSize) / 2

  drawUnitChip(doc, clusterX, chipY, logoSize, em * 0.62, { unit, logoDataUrl, primary })

  const textX = clusterX + logoSize + em * 0.55
  drawText(doc, shownUnit, textX, headerTop + headerH * 0.36, {
    size: em * G.headerTitle, color: white, style: 'bold',
  })
  drawText(doc, shownYayasan, textX, headerTop + headerH * 0.72, {
    size: em * G.headerLabel, color: [222, 228, 244], style: 'normal',
  })

  // ---- Foto berwarna tepat di tengah ----
  const photoW = em * G.photoW
  const photoH = em * G.photoH
  const photoX = x + (width - photoW) / 2
  const photoY = y + em * G.photoTop
  const photoR = em * G.photoRadius

  doc.setGState(new doc.GState({ opacity: 0.28 }))
  doc.setFillColor(0, 0, 0)
  doc.roundedRect(photoX + em * 0.12, photoY + em * 0.24, photoW, photoH, photoR, photoR, 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))

  if (photoDataUrl) {
    try {
      if (typeof doc.saveGraphicsState === 'function' && typeof doc.clip === 'function') {
        doc.saveGraphicsState()
        doc.roundedRect(photoX, photoY, photoW, photoH, photoR, photoR, null)
        doc.clip()
        doc.discardPath()
        doc.addImage(photoDataUrl, 'AUTO', photoX, photoY, photoW, photoH, undefined, 'FAST')
        doc.restoreGraphicsState()
      } else {
        doc.addImage(photoDataUrl, 'AUTO', photoX, photoY, photoW, photoH, undefined, 'FAST')
      }
    } catch {
      doc.setFillColor(255, 255, 255)
      doc.roundedRect(photoX, photoY, photoW, photoH, photoR, photoR, 'F')
    }
  } else {
    doc.setFillColor(255, 255, 255)
    doc.roundedRect(photoX, photoY, photoW, photoH, photoR, photoR, 'F')
    const cx = photoX + photoW / 2
    const u = photoH / 21
    doc.setFillColor(primary[0], primary[1], primary[2])
    doc.circle(cx, photoY + u * 6.5, u * 1.4, 'F')
    doc.ellipse(cx, photoY + u * 10.6, u * 3.0, u * 2.0, 'F')
    drawText(doc, initialsOf(row.staff.name).slice(0, 2), cx, photoY + u * 15.6, {
      size: u * 1.65, color: primary, style: 'bold', align: 'center',
    })
  }

  doc.setDrawColor(255, 255, 255)
  doc.setLineWidth(em * G.photoBorder)
  doc.roundedRect(photoX, photoY, photoW, photoH, photoR, photoR, 'S')

  // ---- Teks vertikal tipis di tepi kiri ----
  const sideText = String(row.staff.role || 'PEGAWAI').toUpperCase().slice(0, 20)
  doc.setGState(new doc.GState({ opacity: 0.45 }))
  drawText(doc, sideText, x + em * G.sideTextX, photoY + photoH / 2, {
    size: em * G.sideText, color: white, style: 'bold', align: 'center', angle: 90,
  })
  doc.setGState(new doc.GState({ opacity: 1 }))

  // ---- Blok identitas rata tengah di bawah foto ----
  const centerX = x + width / 2
  const maxContentW = width - padX * 2
  const nameSize = em * G.name
  const nameLines = wrapLines(doc, row.staff.name, maxContentW, 2, { size: nameSize, style: 'bold' })
  const roleSize = em * G.role
  const roleLines = wrapLines(doc, String(row.staff.role || '-').toUpperCase(), maxContentW, 2, {
    size: roleSize,
    style: 'bold',
  })

  const barH = em * G.validBar
  const barY = y + height - barH
  const photoBottom = photoY + photoH
  const pillH = em * G.pill
  const pillGap = em * G.pillGap
  const metaText = row.staff.nip
    ? `NIY ${row.staff.niy || '-'}  ·  NIP ${row.staff.nip}`
    : `NIY ${row.staff.niy || '-'}`
  const metaPillH = em * G.meta * 1.9

  const totalIdentityH =
    nameLines.length * (nameSize * G.nameLine)
    + pillGap + pillH
    + pillGap + roleLines.length * (roleSize * 1.22)
    + em * 0.55 + metaPillH

  let cursor = Math.max(
    photoBottom + em * 0.85,
    photoBottom + (barY - photoBottom - totalIdentityH) / 2,
  )

  for (const line of nameLines) {
    cursor += nameSize * G.nameLine * 0.5
    drawText(doc, line, centerX, cursor, { size: nameSize, color: white, style: 'bold', align: 'center' })
    cursor += nameSize * G.nameLine * 0.5
  }

  cursor += pillGap
  const pillW = em * G.pillW
  const pillX = centerX - pillW / 2
  const pillSteps = 12
  for (let i = 0; i < pillSteps; i++) {
    const t = (i + 0.5) / pillSteps
    const c = [
      Math.round(accent[0] + (255 - accent[0]) * t),
      Math.round(accent[1] + (255 - accent[1]) * t),
      Math.round(accent[2] + (255 - accent[2]) * t),
    ]
    doc.setFillColor(c[0], c[1], c[2])
    doc.rect(pillX + (pillW * i) / pillSteps, cursor, pillW / pillSteps + 0.03, pillH, 'F')
  }
  cursor += pillH + pillGap

  for (const rLine of roleLines) {
    cursor += roleSize * 1.22 * 0.5
    drawText(doc, rLine, centerX, cursor, { size: roleSize, color: [236, 240, 252], style: 'bold', align: 'center' })
    cursor += roleSize * 1.22 * 0.5
  }

  cursor += em * 0.55
  const shownMeta = truncateToWidth(doc, metaText, maxContentW - em * 1.4, {
    size: em * G.meta, font: 'courier', style: 'bold',
  })
  doc.setFont('courier', 'bold')
  doc.setFontSize(toPt(em * G.meta))
  const metaPillW = Math.min(maxContentW, doc.getTextWidth(shownMeta) + em * 1.6)
  doc.setGState(new doc.GState({ opacity: 0.14 }))
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(centerX - metaPillW / 2, cursor, metaPillW, metaPillH, metaPillH / 2, metaPillH / 2, 'F')
  doc.setGState(new doc.GState({ opacity: 0.28 }))
  doc.setDrawColor(255, 255, 255)
  doc.setLineWidth(em * 0.07)
  doc.roundedRect(centerX - metaPillW / 2, cursor, metaPillW, metaPillH, metaPillH / 2, metaPillH / 2, 'S')
  doc.setGState(new doc.GState({ opacity: 1 }))
  drawText(doc, shownMeta, centerX, cursor + metaPillH / 2, {
    size: em * G.meta, color: white, font: 'courier', style: 'bold', align: 'center',
  })

  // ---- Pita unit di kaki kartu — hanya satu identitas sekolah rata tengah ----
  doc.setFillColor(255, 255, 255)
  doc.rect(x, barY, width, barH, 'F')
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.rect(x, barY, width, em * 0.16, 'F')

  const footerUnit = truncateToWidth(doc, unit?.nama || row.staff.unit || '-', width - padX * 2, {
    size: em * G.validValue, style: 'bold',
  })
  drawText(doc, footerUnit, centerX, barY + barH * 0.54, {
    size: em * G.validValue, color: ink, style: 'bold', align: 'center',
  })

  return height
}

/**
 * Muka belakang: latar soft-tinted, watermark logo Yayasan, aksen geometris,
 * Logo Unit, QR 22.2 mm, pil Scan Kios, Barcode 39.2 x 7.2 mm di panel putih,
 * dan wave berlapis dengan wordmark. Tanpa foto.
 */
function drawCardBack(doc, row, settings, { x, y, width, palette, unit = null, logoDataUrl = null, watermarkDataUrl = null } = {}) {
  const G = CARD_GEOMETRY.back
  const height = width * (CARD_SIZE_MM.height / CARD_SIZE_MM.width)
  const em = width / EM_PER_WIDTH
  const radius = 2.4

  const primary = hexToRgb(palette.primary)
  const accent = hexToRgb(palette.accent)
  const soft = hexToRgb(palette.soft)
  const border = hexToRgb(palette.border)
  const ink = hexToRgb(palette.ink)
  const white = [255, 255, 255]

  // Bodi soft-tinted di atas + gradien ke putih + pola watermark + dekorasi sudut + wave
  fillVerticalGradientRounded(doc, x, y, width, height * 0.65, radius, soft, white, 16)
  doc.setFillColor(255, 255, 255)
  doc.rect(x, y + height * 0.5, width, height * 0.5, 'F')

  drawWatermarkGrid(doc, watermarkDataUrl, x, y, width, height, { opacity: 0.065, em })
  drawBackDecor(doc, x, y, width, height, palette)
  drawWave(doc, x, y + height - em * G.wave, width, em * G.wave, palette)

  // Garis tepi halus agar batas kartu terlihat rapi di kertas A4 putih
  doc.setDrawColor(border[0], border[1], border[2])
  doc.setLineWidth(0.18)
  doc.roundedRect(x, y, width, height, radius, radius, 'S')

  const padX = em * G.padX
  const centerX = x + width / 2

  // ---- Slot lanyard tengah atas ----
  const slotW = em * G.slotW
  const slotH = em * G.slotH
  doc.setFillColor(15, 23, 42)
  doc.setGState(new doc.GState({ opacity: 0.14 }))
  doc.roundedRect(centerX - slotW / 2, y + em * G.slotTop, slotW, slotH, slotH / 2, slotH / 2, 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))

  // ---- Header kompak di atas QR ----
  const headerY = y + em * G.headerTop
  const logoSize = em * G.logo
  const namaUnit = unit?.nama || row.staff.unit || settings?.namaAplikasi || 'Attin Smartschool System'
  const shownUnit = truncateToWidth(doc, namaUnit, width - padX * 2 - logoSize - em * 0.5, {
    size: em * G.headerTitle, style: 'bold',
  })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(toPt(em * G.headerTitle))
  const textW = doc.getTextWidth(shownUnit)
  const clusterW = logoSize + em * 0.42 + textW
  const clusterX = x + (width - clusterW) / 2
  drawUnitChip(doc, clusterX, headerY, logoSize, em * 0.48, {
    unit, logoDataUrl, primary, borderColor: border,
  })
  drawText(doc, shownUnit, clusterX + logoSize + em * 0.42, headerY + logoSize / 2, {
    size: em * G.headerTitle, color: ink, style: 'bold',
  })

  // ---- QR Code 22.2 mm dengan panel putih solid ----
  const qrSize = em * G.qr
  const framePad = em * 0.28
  const qrBoxW = qrSize + framePad * 2
  const qrBoxX = centerX - qrBoxW / 2
  const qrBoxY = y + em * G.qrTop
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(border[0], border[1], border[2])
  doc.setLineWidth(em * 0.08)
  doc.roundedRect(qrBoxX, qrBoxY, qrBoxW, qrBoxW, em * 0.85, em * 0.85, 'FD')
  drawQr(doc, row.qr, qrBoxX + framePad, qrBoxY + framePad, qrSize)

  // ---- Pil aksen ala tombol "CONNECT" ----
  const pillW = em * G.pillW
  const pillH = em * G.pillH
  const pillX = centerX - pillW / 2
  const pillY = qrBoxY + qrBoxW + em * G.qrLabelGap
  const pillSteps = 14
  doc.setFillColor(primary[0], primary[1], primary[2])
  doc.roundedRect(pillX, pillY, pillW, pillH, pillH / 2, pillH / 2, 'F')
  for (let i = 0; i < pillSteps; i++) {
    const t = (i + 0.5) / pillSteps
    const c = [
      Math.round(primary[0] + (accent[0] - primary[0]) * t),
      Math.round(primary[1] + (accent[1] - primary[1]) * t),
      Math.round(primary[2] + (accent[2] - primary[2]) * t),
    ]
    doc.setFillColor(c[0], c[1], c[2])
    const segW = (pillW - pillH) / pillSteps
    doc.rect(pillX + pillH / 2 + segW * i, pillY, segW + 0.04, pillH, 'F')
  }
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.circle(pillX + pillW - pillH / 2, pillY + pillH / 2, pillH / 2, 'F')
  doc.setFillColor(primary[0], primary[1], primary[2])
  doc.circle(pillX + pillH / 2, pillY + pillH / 2, pillH / 2, 'F')
  const pillText = truncateToWidth(doc, `${CARD_QR_PREFIX_LABEL} · SCAN KIOS`, pillW - em * 0.8, {
    size: em * G.qrLabel, style: 'bold',
  })
  drawText(doc, pillText, centerX, pillY + pillH / 2, {
    size: em * G.qrLabel, color: white, style: 'bold', align: 'center',
  })

  // ---- Barcode 39.2 x 7.2 mm di dalam panel putih solid ----
  const barcodeW = em * G.barcodeW
  const barcodeH = em * G.barcodeH
  const barPanelW = barcodeW + em * 0.9
  const barPanelH = barcodeH + em * 0.52 + em * G.barcodeText * 1.3
  const barPanelX = centerX - barPanelW / 2
  const barPanelY = pillY + pillH + em * 0.48
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(border[0], border[1], border[2])
  doc.setLineWidth(em * 0.07)
  doc.roundedRect(barPanelX, barPanelY, barPanelW, barPanelH, em * 0.65, em * 0.65, 'FD')

  const barX = centerX - barcodeW / 2
  const barY = barPanelY + em * 0.26
  drawBarcode(doc, row.barcode, barX, barY, barcodeW, barcodeH)
  drawText(doc, row.barcode, centerX, barY + barcodeH + em * 0.12 + em * G.barcodeText * 0.6, {
    size: em * G.barcodeText, color: ink, font: 'courier', style: 'bold', align: 'center',
  })

  // ---- Wordmark + tagline + nomor kartu di dalam wave ----
  const waveTop = y + height - em * G.wave
  const wordmarkText = settings?.namaAplikasi || 'Attin Smartschool System'
  const wordmarkUpper = String(wordmarkText).toUpperCase()
  let wordmarkSize = em * G.wordmark
  if (wordmarkUpper.length > 18) wordmarkSize = em * 1.15
  else if (wordmarkUpper.length > 10) wordmarkSize = em * 1.65
  const shownWordmark = truncateToWidth(doc, wordmarkUpper, width - padX * 2, {
    size: wordmarkSize, style: 'bold',
  })
  drawText(doc, shownWordmark, centerX, waveTop + em * 7.8, {
    size: wordmarkSize, color: white, style: 'bold', align: 'center',
  })
  const shownTagline = truncateToWidth(doc, settings?.tagline || 'Sistem Presensi Kepegawaian Terpadu', width - padX * 2, {
    size: em * G.tagline, style: 'normal',
  })
  drawText(doc, shownTagline, centerX, waveTop + em * 9.9, {
    size: em * G.tagline, color: [224, 229, 246], align: 'center',
  })

  const idY = y + height - em * 1.15
  drawText(doc, row.card.id, x + padX, idY, {
    size: em * G.cardId, color: [224, 229, 246], font: 'courier', style: 'bold',
  })
  drawText(doc, `TERBIT ${formatDateID(row.card.issued_date)}`, x + width - padX, idY, {
    size: em * G.cardId, color: [224, 229, 246], style: 'bold', align: 'right',
  })

  return height
}

/**
 * Muat gambar menjadi data URL.
 * - `aspectRatio`: crop center-top (`object-cover object-top`).
 * - `watermarkRgb`: konversi ke aset watermark miring -16deg berlatar transparan.
 */
function loadImageAsDataUrl(url, { aspectRatio = null, watermarkRgb = null } = {}) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null)
      return
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width
        const srcH = img.naturalHeight || img.height
        if (!srcW || !srcH) {
          resolve(null)
          return
        }
        const canvas = document.createElement('canvas')
        if (watermarkRgb) {
          const size = 144
          canvas.width = size
          canvas.height = size
          const ctx = canvas.getContext('2d')
          const pad = size * 0.06
          ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2)
          const imgData = ctx.getImageData(0, 0, size, size)
          const d = imgData.data
          const [tr, tg, tb] = watermarkRgb
          for (let i = 0; i < d.length; i += 4) {
            const a = d[i + 3]
            if (a === 0) continue
            const lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114)
            if (lum > 235) {
              d[i + 3] = 0
            } else {
              d[i] = tr
              d[i + 1] = tg
              d[i + 2] = tb
              d[i + 3] = Math.round(a * (1 - lum / 255) * 1.15)
            }
          }
          ctx.putImageData(imgData, 0, 0)
        } else if (aspectRatio && aspectRatio > 0) {
          const srcRatio = srcW / srcH
          let sx = 0
          let sy = 0
          let sw = srcW
          let sh = srcH
          if (srcRatio > aspectRatio) {
            sw = Math.round(srcH * aspectRatio)
            sx = Math.round((srcW - sw) / 2)
          } else if (srcRatio < aspectRatio) {
            sh = Math.round(srcW / aspectRatio)
            sy = Math.min(Math.round((srcH - sh) * 0.12), srcH - sh)
          }
          canvas.width = Math.min(sw, 800)
          canvas.height = Math.round(canvas.width / aspectRatio)
          canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
        } else {
          canvas.width = srcW
          canvas.height = srcH
          canvas.getContext('2d').drawImage(img, 0, 0)
        }
        resolve(canvas.toDataURL('image/png'))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  })
}

/**
 * Unduh PDF berisi kartu-kartu terpilih (muka depan + muka belakang).
 * @param {object[]} rows hasil selectCardRows(state, staffList)
 * @param {object}   options { settings, units, layout, fileName, themeId, onProgress }
 */
export async function exportCardsToPdf(rows, { settings, units, layout = 'cr80', fileName, themeId, onProgress } = {}) {
  if (!rows || rows.length === 0) return { ok: false, reason: 'empty' }
  const config = printLayoutByValue(layout)
  const isCard = config.pageFormat === 'card'
  const palette = cardPalette(themeId)

  const doc = isCard
    ? new jsPDF({ orientation: 'portrait', unit: 'mm', format: [CARD_SIZE_MM.width, CARD_SIZE_MM.height] })
    : new jsPDF('portrait', 'mm', 'a4')

  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const cardW = CARD_SIZE_MM.width
  const cardH = CARD_SIZE_MM.height
  const cols = isCard ? 1 : config.columns
  const rowsPerPage = isCard ? 1 : config.rows
  const perPage = cols * rowsPerPage
  const originX = (pageW - cols * cardW) / 2
  const originY = (pageH - rowsPerPage * cardH) / 2

  const photoAspect = CARD_GEOMETRY.front.photoW / CARD_GEOMETRY.front.photoH
  const photoUrls = await Promise.all(
    rows.map((row) => loadImageAsDataUrl(cardPhotoOf(row.staff), { aspectRatio: photoAspect })),
  )

  const uniqueLogoUrls = [...new Set(
    rows.map((row) => {
      const unit = (units || []).find((u) => u.id === row.staff.unitId)
      return resolveUnitLogo(unit, settings)
    }).filter(Boolean),
  )]
  const logoEntries = await Promise.all(
    uniqueLogoUrls.map(async (url) => [url, await loadImageAsDataUrl(url)]),
  )
  const logoCache = new Map(logoEntries)

  // Muat watermark logo Yayasan lurus & sejajar hanya untuk muka belakang
  const yayasanLogoUrl = String(settings?.logo || '/icons/logo-simpeg.png').trim()
  const backWatermarkDataUrl = await loadImageAsDataUrl(yayasanLogoUrl, {
    watermarkRgb: hexToRgb(palette.primary),
  })

  if (onProgress) onProgress({ stage: 'photo', done: rows.length, total: rows.length })

  const groups = []
  for (let i = 0; i < rows.length; i += perPage) groups.push(rows.slice(i, i + perPage))

  let pageIndex = 0
  groups.forEach((group, groupIndex) => {
    const drawFace = (side) => {
      if (pageIndex > 0) doc.addPage()
      pageIndex += 1

      const ordered = isCard
        ? group.map((row) => ({ row, index: rows.indexOf(row) }))
        : (() => {
          const gridRows = []
          for (let i = 0; i < group.length; i += cols) gridRows.push(group.slice(i, i + cols))
          return gridRows
            .flatMap((gridRow) => (side === 'back' ? [...gridRow].reverse() : gridRow))
            .map((row) => ({ row, index: rows.indexOf(row) }))
        })()

      ordered.forEach(({ row, index }, slot) => {
        const col = slot % cols
        const line = Math.floor(slot / cols)
        const unit = (units || []).find((u) => u.id === row.staff.unitId)
        const logoUrl = resolveUnitLogo(unit, settings)
        const logoDataUrl = logoUrl ? (logoCache.get(logoUrl) || null) : null
        const pos = { x: originX + col * cardW, y: originY + line * cardH, width: cardW }
        if (side === 'back') {
          drawCardBack(doc, row, settings, {
            ...pos,
            palette,
            unit,
            logoDataUrl,
            watermarkDataUrl: backWatermarkDataUrl,
          })
        } else {
          drawCardFront(doc, row, settings, unit, {
            ...pos,
            photoDataUrl: photoUrls[index],
            logoDataUrl,
            palette,
          })
        }
      })
    }

    drawFace('front')
    drawFace('back')

    if (onProgress) onProgress({ stage: 'draw', done: groupIndex + 1, total: groups.length })
  })

  if (onProgress) onProgress({ stage: 'draw', done: rows.length, total: rows.length })

  const name = fileName || DEFAULT_PDF_FILE_NAME
  downloadBlob(doc.output('blob'), name)
  return { ok: true, fileName: name, pages: pageIndex }
}

export { drawCardFront, drawCardBack }
