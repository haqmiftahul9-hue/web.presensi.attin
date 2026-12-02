// Ekspor Kartu ID ke PDF (jsPDF), menggambar ulang wajah kartu yang sama
// dengan yang tampil di layar.
//
// Menggambar vektor (bukan screenshot) disengaja: barcode, QR, teks, dan
// garis tetap tajam pada skala apa pun, ukuran kartu benar-benar 53.98 x
// 85.60 mm, dan printer kartu direct-to-card bisa langsung dicetak tanpa
// penskalaan. Setiap modul QR digambar sebagai persegi panjang tersendiri,
// sehingga "resolusi" QR di PDF tidak terbatas — bukan gambar 72 dpi.
//
// Kartu berdua muka (foto + identitas di depan, QR + barcode di belakang),
// jadi satu baris menghasilkan DUA halaman: muka depan lalu muka belakang.

import { jsPDF } from 'jspdf'
import { downloadBlob } from './download.js'
import { encodeQrMatrix, QR_QUIET_ZONE } from './qrcode.js'
import { toBarRuns, BARCODE_QUIET_MODULES } from './barcode.js'
import {
  cardPhotoOf, formatDateID, CARD_QR_PREFIX_LABEL, CARD_SIZE_MM, CARD_GEOMETRY,
  EM_PER_WIDTH, printLayoutByValue,
} from '../data/employeeCard.js'
import { cardPalette, hexToRgb } from '../data/cardPalette.js'

// Skala tipografi: kartu CR80 potrait lebarnya EM_PER_WIDTH "em"
// (lihat EmployeeIdCard). 1 em = 53.98 / 24.78 = 2.178 mm.
const toPt = (mm) => mm * 2.834645669

// Nama berkas tetap supaya hasil unduh bisa langsung dipakai untuk arsip/
// nomor poli (Kartu_ID_Pegawai_Attin_Indonesia.pdf).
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

/**
 * QR sebagai vektor: satu persegi panjang filled per modul gelap.
 *
 * `size` adalah sisi LUAR QR (termasuk quiet zone 4 modul), sama persis dengan
 * kotak yang dirender di DOM. Menggambar background putih dulu memastikan
 * zona tenang ikut tercetak — tanpa itu pemindai bisa gagal membaca kartu
 * yang dicetak di atas kertas berwarna.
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
        // Modul darkness digabung per baris supaya jumlah perintah gambar
        // (dan ukuran berkas) tetap ramping.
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

/** Sudut diagonal dekoratif — padanan dari <DiagonalShapes> di DOM. */
function drawDiagonals(doc, x, y, width, height, palette) {
  const white = hexToRgb(palette.light)
  const accent = hexToRgb(palette.accent)
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.setGState(new doc.GState({ opacity: 0.35 }))
  doc.triangle(x + width, y, x + width, y + height * 0.26, x + width * 0.74, y, 'F')
  doc.setGState(new doc.GState({ opacity: 0.1 }))
  doc.setFillColor(white[0], white[1], white[2])
  doc.triangle(x + width, y, x + width, y + height * 0.4, x + width * 0.6, y, 'F')
  doc.triangle(x, y + height, x, y + height * 0.74, x + width * 0.26, y + height, 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))
}

/** Gelombang di kaki muka belakang — padanan dari <BackWave> di DOM. */
function drawWave(doc, x, y, width, height, palette) {
  const wave = hexToRgb(palette.wave)
  const deep = hexToRgb(palette.primaryDeep)
  // Path kurva kubik yang sama dengan path SVG di DOM.
  const cx = (v) => x + width * v
  const cy = (v) => y + height * v
  doc.setFillColor(wave[0], wave[1], wave[2])
  doc.path([
    { op: 'm', c: [cx(0), cy(0.58)] },
    { op: 'c', c: [cx(0.22), cy(0.34), cx(0.44), cy(0.44), cx(0.62), cy(0.3)] },
    { op: 'c', c: [cx(0.78), cy(0.18), cx(0.92), cy(0.26), cx(1), cy(0.2)] },
    { op: 'l', c: [cx(1), cy(1)] },
    { op: 'l', c: [cx(0), cy(1)] },
    { op: 'z', c: [] },
  ], 'F')
  doc.setGState(new doc.GState({ opacity: 0.85 }))
  doc.setFillColor(deep[0], deep[1], deep[2])
  doc.path([
    { op: 'm', c: [cx(0), cy(0.72)] },
    { op: 'c', c: [cx(0.24), cy(0.52), cx(0.46), cy(0.62), cx(0.66), cy(0.48)] },
    { op: 'c', c: [cx(0.82), cy(0.37), cx(0.93), cy(0.44), cx(1), cy(0.39)] },
    { op: 'l', c: [cx(1), cy(1)] },
    { op: 'l', c: [cx(0), cy(1)] },
    { op: 'z', c: [] },
  ], 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))
}

/**
 * Gradien vertikal pada persegi panjang membulat.
 *
 * jsPDF tidak punya gradien vektor, jadi gradien disimulasikan dengan
 * beberapa pita horizontal. Pita hanya digambar pada bagian tengah (di luar
 * radius sudut), sehingga sudut kartu tetap membulat — sama seperti
 * `linear-gradient` di CSS pada komponen DOM.
 */
function fillVerticalGradientRounded(doc, x, y, w, h, r, from, to, steps = 24) {
  const mix = (a, b, t) => [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]

  // Tutup atas & bawah tetap warna ujung, supaya sudut membulat.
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

/**
 * Muka depan: foto, identitas, logo, pita validitas.
 * Tanpa QR dan tanpa barcode.
 */
function drawCardFront(doc, row, settings, unit, { x, y, width, photoDataUrl, logoDataUrl, palette }) {
  const G = CARD_GEOMETRY.front
  const height = width * (CARD_SIZE_MM.height / CARD_SIZE_MM.width)
  const em = width / EM_PER_WIDTH
  const radius = 2.4

  const primary = hexToRgb(palette.primary)
  const primaryDeep = hexToRgb(palette.primaryDeep)
  const accent = hexToRgb(palette.accent)
  const muted = hexToRgb(palette.muted)
  const ink = hexToRgb(palette.ink)
  const white = [255, 255, 255]

  // Bodi kartu: gradien + sudut membulat, sama seperti di DOM.
  fillVerticalGradientRounded(doc, x, y, width, height, radius, primary, primaryDeep)

  // Glow aksen lembut di sudut kanan-atas (padanan radial-gradient di DOM).
  doc.setGState(new doc.GState({ opacity: 0.22 }))
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.circle(x + width * 0.9, y + height * 0.05, width * 0.42, 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))

  drawDiagonals(doc, x, y, width, height, palette)

  const padX = em * G.padX
  const headerH = em * G.header

  // ---- Header: chip logo + wordmark ----
  const logoSize = em * G.logo
  const chipX = x + padX
  const chipY = y + (headerH - logoSize) / 2
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(chipX, chipY, logoSize, logoSize, em * 0.7, em * 0.7, 'F')
  // Logo yayasan digambar seperti di DOM: gambar asli bila tersedia (sudah
  // dimuat sebagai data URL di exportCardsToPdf), jika tidak monogram inisial.
  const logoInset = em * 0.15
  if (logoDataUrl) {
    try {
      doc.addImage(
        logoDataUrl, 'AUTO',
        chipX + logoInset, chipY + logoInset,
        logoSize - logoInset * 2, logoSize - logoInset * 2,
        undefined, 'FAST',
      )
    } catch {
      drawText(doc, initialsOf(settings?.namaYayasan || 'Yayasan').slice(0, 2), chipX + logoSize / 2, chipY + logoSize / 2, {
        size: em * 0.9, color: primary, style: 'bold', align: 'center',
      })
    }
  } else {
    drawText(doc, initialsOf(settings?.namaYayasan || 'Yayasan').slice(0, 2), chipX + logoSize / 2, chipY + logoSize / 2, {
      size: em * 0.9, color: primary, style: 'bold', align: 'center',
    })
  }

  const textX = chipX + logoSize + em * 0.5
  drawText(doc, 'KARTU IDENTITAS', textX, y + headerH * 0.38, {
    size: em * G.headerLabel, color: [214, 219, 236], style: 'bold',
  })
  drawText(doc, settings?.namaAplikasi || 'SIMPEG', textX, y + headerH * 0.72, {
    size: em * G.headerTitle, color: white, style: 'bold',
  })

  // Logo unit (lingkaran berisi kode unit)
  const unitCode = String(unit?.kode || unit?.nama || 'U')
    .split('-')
    .filter((part) => part && !/^UNT$/i.test(part) && !/^\d+$/.test(part))
    .join('')
    .slice(0, 3)
    .toUpperCase() || 'U'
  const unitLogoX = x + width - padX - logoSize
  doc.setFillColor(255, 255, 255)
  doc.circle(unitLogoX + logoSize / 2, y + headerH / 2, logoSize / 2, 'F')
  drawText(doc, unitCode, unitLogoX + logoSize / 2, y + headerH / 2, {
    size: em * G.headerLabel * 1.2, color: primary, style: 'bold', align: 'center',
  })

  // ---- Slot lanyard ----
  const slotW = em * G.slotW
  const slotH = em * G.slotH
  doc.setFillColor(0, 0, 0)
  doc.setGState(new doc.GState({ opacity: 0.25 }))
  doc.roundedRect(x + width / 2 - slotW / 2, y + headerH - em * 0.2, slotW, slotH, slotH / 2, slotH / 2, 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))

  // ---- Foto (kanan-atas) ----
  const photoW = em * G.photoW
  const photoH = em * G.photoH
  const photoX = x + width - padX - photoW
  const photoY = y + headerH + em * 0.6
  if (photoDataUrl) {
    try {
      doc.addImage(photoDataUrl, 'AUTO', photoX, photoY, photoW, photoH, undefined, 'FAST')
    } catch {
      doc.setFillColor(255, 255, 255)
      doc.roundedRect(photoX, photoY, photoW, photoH, em * G.photoRadius, em * G.photoRadius, 'F')
    }
  } else {
    // Monogram inisial + siluet, tata letak sama dengan kartu di DOM.
    doc.setFillColor(255, 255, 255)
    doc.roundedRect(photoX, photoY, photoW, photoH, em * G.photoRadius, em * G.photoRadius, 'F')
    const cx = photoX + photoW / 2
    const unit = em * G.photoH / 21
    doc.setFillColor(primary[0], primary[1], primary[2])
    doc.circle(cx, photoY + unit * 4.0, unit * 1.1, 'F')
    doc.ellipse(cx, photoY + unit * 8.0, unit * 2.4, unit * 1.7, 'F')
    drawText(doc, initialsOf(row.staff.name).slice(0, 2), cx, photoY + unit * 13.4, {
      size: unit * 1.3, color: primary, style: 'bold', align: 'center',
    })
  }
  // Bayangan lembut di belakang foto (padanan box-shadow di DOM).
  doc.setGState(new doc.GState({ opacity: 0.22 }))
  doc.setFillColor(0, 0, 0)
  doc.roundedRect(
    photoX + em * 0.1, photoY + em * 0.18, photoW, photoH,
    em * G.photoRadius, em * G.photoRadius, 'F',
  )
  doc.setGState(new doc.GState({ opacity: 1 }))

  doc.setDrawColor(255, 255, 255)
  doc.setLineWidth(em * G.photoBorder)
  doc.roundedRect(photoX, photoY, photoW, photoH, em * G.photoRadius, em * G.photoRadius, 'S')

  // ---- Teks vertikal jabatan di tepi kiri ----
  const sideText = String(row.staff.role || 'Pegawai').toUpperCase()
  drawText(doc, sideText, x + em * G.sideTextX, photoY + em * 1.2, {
    size: em * G.sideText, color: [214, 219, 236], style: 'bold', angle: 90,
  })
  // ---- Blok identitas (bawah foto) ----
  const identityTop = photoY + photoH + em * G.gap
  const left = x + padX
  let cursor = identityTop

  // Nama — dibungkus maksimal 2 baris agar muat.
  const nameSize = em * G.name
  const maxNameWidth = width - padX * 2
  const words = String(row.staff.name || '').split(' ')
  const lines = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(toPt(nameSize))
    if (doc.getTextWidth(candidate) <= maxNameWidth || !current) {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  const shownLines = lines.slice(0, 2)

  for (const line of shownLines) {
    cursor += nameSize * G.nameLine * 0.5
    drawText(doc, line, left, cursor, { size: nameSize, color: white, style: 'bold' })
    cursor += nameSize * G.nameLine * 0.5
  }

  // Pil aksen di bawah nama — gradien aksen ke putih, seperti DOM.
  cursor += em * G.pillGap
  const pillW = em * G.pillW
  const pillH = em * G.pill
  const pillSteps = 12
  for (let i = 0; i < pillSteps; i++) {
    const t = (i + 0.5) / pillSteps
    const c = [
      Math.round(accent[0] + (255 - accent[0]) * t),
      Math.round(accent[1] + (255 - accent[1]) * t),
      Math.round(accent[2] + (255 - accent[2]) * t),
    ]
    doc.setFillColor(c[0], c[1], c[2])
    doc.rect(left + (pillW * i) / pillSteps, cursor, pillW / pillSteps + 0.03, pillH, 'F')
  }
  cursor += pillH + em * G.pillGap

  // Jabatan
  drawText(doc, String(row.staff.role || '-').toUpperCase(), left, cursor + em * G.role * 0.5, {
    size: em * G.role, color: [236, 239, 250], style: 'bold',
  })
  cursor += em * G.role * 1.25

  // NIY / NIP
  const idRows = [['NIY', row.staff.niy || '-']]
  if (row.staff.nip) idRows.push(['NIP', row.staff.nip])
  for (const [label, value] of idRows) {
    cursor += em * G.meta * 0.35
    drawText(doc, label, left, cursor + em * G.meta * 0.5, {
      size: em * G.meta, color: accent, style: 'bold',
    })
    drawText(doc, value, left + em * 2.7, cursor + em * G.meta * 0.5, {
      size: em * G.meta, color: white, font: 'courier', style: 'bold',
    })
    cursor += em * G.meta * 0.95
  }

  // ---- Pita identitas di kaki kartu ----
  // Kartu tidak memiliki masa berlaku; footer hanya memuat unit.
  // Panel putih lembut dengan garis aksen di atas, sama seperti DOM.
  const barH = em * G.validBar
  const barY = y + height - barH
  doc.setFillColor(255, 255, 255)
  doc.rect(x, barY, width, barH, 'F')
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.rect(x, barY, width, em * 0.18, 'F')
  drawText(doc, 'UNIT', x + padX, barY + barH * 0.55, {
    size: em * G.validLabel, color: muted, style: 'bold',
  })
  drawText(doc, unit?.nama || row.staff.unit || '-', x + width - padX, barY + barH * 0.55, {
    size: em * G.validValue, color: ink, style: 'bold', align: 'right',
  })

  return height
}

/**
 * Muka belakang: QR 22 mm, barcode, wordmark + wave. Tanpa foto.
 */
function drawCardBack(doc, row, settings, { x, y, width, palette }) {
  const G = CARD_GEOMETRY.back
  const height = width * (CARD_SIZE_MM.height / CARD_SIZE_MM.width)
  const em = width / EM_PER_WIDTH
  const radius = 2.4

  const primary = hexToRgb(palette.primary)
  const primaryDeep = hexToRgb(palette.primaryDeep)
  const muted = hexToRgb(palette.muted)
  const white = [255, 255, 255]

  // Bodi muka belakang: gradien diagonal + glow, sama seperti DOM.
  fillVerticalGradientRounded(doc, x, y, width, height, radius, primaryDeep, primary)
  const accent = hexToRgb(palette.accent)
  doc.setGState(new doc.GState({ opacity: 0.16 }))
  doc.setFillColor(accent[0], accent[1], accent[2])
  doc.circle(x + width * 0.5, y - height * 0.02, width * 0.6, 'F')
  doc.setGState(new doc.GState({ opacity: 1 }))
  drawWave(doc, x, y + height - em * G.wave, width, em * G.wave, palette)

  const padX = em * G.padX

  // ---- Panel QR ----
  const qrSize = em * G.qr
  const qrLabelH = em * G.qrLabel * 1.4
  const panelPad = em * G.qrPanelPad
  const panelW = width - padX * 2
  const panelH = qrSize + em * G.qrLabelGap + qrLabelH + panelPad * 2
  const panelX = x + padX
  const panelY = y + padX + em * 0.4
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(panelX, panelY, panelW, panelH, em * 0.8, em * 0.8, 'F')

  const qrX = panelX + (panelW - qrSize) / 2
  const qrY = panelY + panelPad
  drawQr(doc, row.qr, qrX, qrY, qrSize)
  drawText(doc, `${CARD_QR_PREFIX_LABEL} · SCAN KIOS`, panelX + panelW / 2, qrY + qrSize + em * G.qrLabelGap + qrLabelH / 2, {
    size: em * G.qrLabel, color: muted, style: 'bold', align: 'center',
  })

  // ---- Panel barcode ----
  const barcodeW = em * G.barcodeW
  const barcodeH = em * G.barcodeH
  const barcodeTextH = em * G.barcodeText * 1.35
  const barPanelH = barcodeH + em * 0.12 + barcodeTextH + em * 0.8
  const barPanelY = panelY + panelH + em * G.gap
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(panelX, barPanelY, panelW, barPanelH, em * 0.6, em * 0.6, 'F')

  const barX = panelX + (panelW - barcodeW) / 2
  const barY = barPanelY + em * 0.4
  drawBarcode(doc, row.barcode, barX, barY, barcodeW, barcodeH)
  drawText(doc, row.barcode, panelX + panelW / 2, barY + barcodeH + em * 0.12 + barcodeTextH / 2, {
    size: em * G.barcodeText, color: [32, 36, 58], font: 'courier', style: 'bold', align: 'center',
  })

  // ---- Wordmark di atas wave ----
  // Posisi diselaraskan dengan blok DOM: wordmark & tagline berada di dalam
  // area wave (tinggi 8.4 em) yang sama.
  const waveTop = y + height - em * G.wave
  drawText(doc, settings?.namaAplikasi || 'SIMPEG', x + width / 2, waveTop + em * 2.7, {
    size: em * G.wordmark, color: white, style: 'bold', align: 'center',
  })
  drawText(doc, settings?.tagline || 'Sistem Presensi Kepegawaian Terpadu', x + width / 2, waveTop + em * 5.2, {
    size: em * G.tagline, color: [214, 219, 236], align: 'center',
  })

  // Nomor kartu & tanggal terbit
  const idY = waveTop + em * 6.95
  drawText(doc, row.card.id, x + padX, idY, {
    size: em * G.cardId, color: [198, 205, 226], font: 'courier',
  })
  drawText(doc, `TERBIT ${formatDateID(row.card.issued_date)}`, x + width - padX, idY, {
    size: em * G.cardId, color: [198, 205, 226], style: 'bold', align: 'right',
  })

  return height
}

function loadImageAsDataUrl(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null)
      return
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth || img.width
        canvas.height = img.naturalHeight || img.height
        canvas.getContext('2d').drawImage(img, 0, 0)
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

  // Foto (jika ada) dimuat lebih dulu supaya gambar tidak menggambar async.
  const photoUrls = await Promise.all(rows.map((row) => loadImageAsDataUrl(cardPhotoOf(row.staff))))
  // Logo yayasan dimuat sekali (sama untuk semua kartu) supaya muka depan PDF
  // memakai logo yang sama dengan header kartu di layar.
  const logoDataUrl = await loadImageAsDataUrl(settings?.logo)
  if (onProgress) onProgress({ stage: 'photo', done: rows.length, total: rows.length })

  // Satu "unit cetak" = satu halaman muka depan + satu halaman muka belakang.
  // CR80: satu kartu per halaman. A4: satu lembar berisi semua kartu.
  const groups = []
  for (let i = 0; i < rows.length; i += perPage) groups.push(rows.slice(i, i + perPage))

  let pageIndex = 0
  groups.forEach((group, groupIndex) => {
    const drawFace = (side) => {
      // Halaman baru untuk SETIAP muka kecuali muka pertama: jsPDF dibuat
      // dengan satu halaman kosong, dan halaman itu dipakai oleh muka depan
      // kartu pertama. Tanpa aturan ini PDF berakhir dengan halaman kosong
      // (mis. 1 kartu menghasilkan 3 halaman, bukan 2).
      if (pageIndex > 0) doc.addPage()
      pageIndex += 1

      // Muka belakang pada A4: urutan kolom dibalik (bukan diputar 180°)
      // supaya pas setelah kertas dibalik sisi panjang.
      const ordered = isCard
        ? group.map((row, i) => ({ row, index: group.indexOf(row) }))
        : (() => {
          const gridRows = []
          for (let i = 0; i < group.length; i += cols) gridRows.push(group.slice(i, i + cols))
          return gridRows
            .flatMap((gridRow) => (side === 'back' ? [...gridRow].reverse() : gridRow))
            .map((row) => ({ row, index: group.indexOf(row) }))
        })()

      ordered.forEach(({ row, index }, slot) => {
        const col = slot % cols
        const line = Math.floor(slot / cols)
        const unit = units.find((u) => u.id === row.staff.unitId)
        const pos = { x: originX + col * cardW, y: originY + line * cardH, width: cardW }
        if (side === 'back') {
          drawCardBack(doc, row, settings, { ...pos, palette })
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

    // Muka depan lalu muka belakang, berurutan tanpa halaman kosong.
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
