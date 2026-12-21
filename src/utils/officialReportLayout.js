/**
 * Helper tata letak resmi Dokumen Attin Smartschool System (PDF & Word):
 * - Kop Surat resmi berlogo/insignia + garis ganda hitam
 * - Kotak metadata informasi netral
 * - Gaya tabel formal (abu-abu lembut & teks hitam tegas, bebas blok biru pekat)
 * - Blok tanda tangan 2 kolom sejajar & penomoran halaman PDF
 */

export const OFFICIAL_PDF_TABLE_STYLES = {
  theme: 'grid',
  styles: {
    font: 'helvetica',
    fontSize: 8,
    cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
    textColor: [15, 23, 42],
    lineColor: [148, 163, 184],
    lineWidth: 0.2,
    overflow: 'linebreak',
    valign: 'middle',
  },
  headStyles: {
    fillColor: [226, 232, 240],
    textColor: [15, 23, 42],
    fontStyle: 'bold',
    halign: 'center',
    valign: 'middle',
    lineColor: [100, 116, 139],
    lineWidth: 0.25,
  },
  footStyles: {
    fillColor: [241, 245, 249],
    textColor: [15, 23, 42],
    fontStyle: 'bold',
    lineColor: [100, 116, 139],
    lineWidth: 0.25,
  },
  alternateRowStyles: {
    fillColor: [248, 250, 252],
  },
}

function getLogoForUnit(unitKeyOrLabel, settings = {}) {
  const logoPerUnit = settings?.logoPerUnit || {}
  const logoYayasan = settings?.logo || null
  const key = String(unitKeyOrLabel || '').toLowerCase().replace(/_/g, ' ')
  if (key === 'tk' || key.includes('tkit') || key.includes('tk')) return logoPerUnit.tk || logoYayasan
  if (key === 'sd' || key.includes('sdit') || key.includes('sd')) return logoPerUnit.sd || logoYayasan
  if (key === 'smp' || key.includes('smpit') || key.includes('smp')) return logoPerUnit.smp || logoYayasan
  if (key === 'sma' || key.includes('smait') || key.includes('sma')) return logoPerUnit.sma || logoYayasan
  return logoYayasan
}

/**
 * Mengambil identitas Kop Surat & Kepala Sekolah dari state.settings + unit aktif,
 * konsisten dengan RekapLaporanPage.jsx.
 */
export function resolveOfficialKopData({
  settings = {},
  unitObj = null,
  unitId = '',
  unitLabel = '',
  principalName = '',
} = {}) {
  const resolvedUnitId = String(unitId || unitObj?.id || '').trim().toLowerCase()
  const labelCandidate = unitObj?.nama || unitObj?.name || unitLabel || resolvedUnitId || 'Semua Unit'
  const cleanLabel = String(labelCandidate).replace(/_/g, ' ')
  const keyLower = cleanLabel.toLowerCase()

  const yayasanNama =
    settings?.namaYayasan ||
    settings?.institusi?.namaYayasan ||
    'Yayasan Islam Attin Indonesia'
  const defaultAlamat =
    settings?.alamatYayasan || 'Jl. Raya Cendekia No. 45, Jakarta Selatan'
  const kontak = settings?.noWhatsapp || '+62 811-9876-5432'
  const defaultEmail = settings?.emailSekretariat || 'sekretariat@attinsumbar.sch.id'

  let unitNama = cleanLabel
  let alamat = defaultAlamat
  let email = defaultEmail
  let acronym = 'ATTIN'

  if (resolvedUnitId === 'tk' || keyLower.includes('tkit')) {
    unitNama = unitObj?.nama || unitObj?.name || 'TKIT Attin Sumbar'
    alamat = unitObj?.alamat || 'Jl. Cendekia No. 41'
    email = 'tkit@attinsumbar.sch.id'
    acronym = 'TKIT'
  } else if (resolvedUnitId === 'sd' || keyLower.includes('sdit') || keyLower.includes('sd islam')) {
    unitNama = unitObj?.nama || unitObj?.name || 'SDIT Attin Sumbar'
    alamat = unitObj?.alamat || 'Jl. Cendekia No. 43, Cilandak'
    email = 'sdit@attinsumbar.sch.id'
    acronym = 'SDIT'
  } else if (resolvedUnitId === 'smp' || keyLower.includes('smpit')) {
    unitNama = unitObj?.nama || unitObj?.name || 'SMPIT Attin Sumbar'
    alamat = unitObj?.alamat || 'Jl. Cendekia No. 45'
    email = 'smpit@attinsumbar.sch.id'
    acronym = 'SMPIT'
  } else if (resolvedUnitId === 'sma' || keyLower.includes('smait')) {
    unitNama = unitObj?.nama || unitObj?.name || 'SMAIT Attin Sumbar'
    alamat = unitObj?.alamat || 'Jl. Cendekia No. 47'
    email = 'smait@attinsumbar.sch.id'
    acronym = 'SMAIT'
  } else if (keyLower === 'all' || keyLower.includes('semua') || keyLower.includes('seluruh')) {
    unitNama = 'Seluruh Unit Sekolah'
  }

  const kepsekMap = settings?.penandatangan?.kepalaSekolah || {}
  const matchedKepsekKey = Object.keys(kepsekMap).find((k) => k.toLowerCase() === resolvedUnitId)
  const unitKepsekNama = matchedKepsekKey ? String(kepsekMap[matchedKepsekKey]?.nama || '').trim() : ''
  const isSdOrAll = !resolvedUnitId || resolvedUnitId === 'all' || resolvedUnitId === 'sd'
  const settingKepsek =
    unitKepsekNama ||
    (isSdOrAll ? String(kepsekMap?.sd?.nama || '').trim() : '')
  const resolvedPrincipal =
    String(principalName || '').trim() ||
    settingKepsek ||
    String(unitObj?.kepalaSekolah || '').trim() ||
    String(settings?.institusi?.kepalaSekolah || '').trim() ||
    (isSdOrAll ? 'Yulmaidar, S.Pd' : 'Kepala Sekolah')

  const city = settings?.kotaCetak || settings?.kota || 'Pariaman'
  const logoUrl = getLogoForUnit(resolvedUnitId || cleanLabel, settings)

  return {
    yayasanNama,
    unitNama,
    alamat,
    kontak,
    email,
    acronym,
    logoUrl,
    principalName: resolvedPrincipal,
    city,
  }
}

/**
 * Menggambar Kop Surat resmi berlatar putih (logo kiri + identitas + garis ganda hitam)
 * di bagian atas dokumen jsPDF. Mengembalikan posisi Y siap pakai untuk judul laporan.
 */
export function drawOfficialKopSuratPdf(doc, kopData = {}) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const marginX = 15
  let y = 10
  let logoDrawn = false

  if (kopData.logoUrl && typeof kopData.logoUrl === 'string' && kopData.logoUrl.startsWith('data:image/')) {
    try {
      const format = kopData.logoUrl.startsWith('data:image/jpeg') || kopData.logoUrl.startsWith('data:image/jpg')
        ? 'JPEG'
        : 'PNG'
      doc.addImage(kopData.logoUrl, format, marginX, y, 20, 20)
      logoDrawn = true
    } catch {
      logoDrawn = false
    }
  }

  if (!logoDrawn) {
    doc.setFillColor(248, 250, 252)
    doc.roundedRect(marginX, y, 20, 20, 2, 2, 'F')
    doc.setDrawColor(30, 41, 59)
    doc.setLineWidth(0.5)
    doc.roundedRect(marginX, y, 20, 20, 2, 2, 'S')

    doc.setLineWidth(0.25)
    doc.circle(marginX + 10, y + 10, 7.5)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(15, 23, 42)
    doc.text(kopData.acronym || 'ATTIN', marginX + 10, y + 9.5, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(4.8)
    doc.setTextColor(71, 85, 105)
    doc.text('SUMBAR', marginX + 10, y + 13, { align: 'center' })
  }

  const textCenterX = pageWidth / 2 + 6
  doc.setTextColor(15, 23, 42)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12.5)
  doc.text(String(kopData.yayasanNama || 'YAYASAN ISLAM ATTIN INDONESIA').toUpperCase(), textCenterX, y + 5.5, {
    align: 'center',
  })

  doc.setFontSize(10.5)
  doc.setTextColor(30, 41, 59)
  doc.text(String(kopData.unitNama || 'UNIT SEKOLAH').toUpperCase(), textCenterX, y + 11, {
    align: 'center',
  })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(71, 85, 105)
  doc.text(kopData.alamat || '-', textCenterX, y + 15.8, { align: 'center' })
  doc.text(
    `Telp/WA: ${kopData.kontak || '-'} • Email: ${kopData.email || '-'}`,
    textCenterX,
    y + 20,
    { align: 'center' },
  )

  // Garis ganda hitam resmi pembatas kop surat
  y += 24
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.75)
  doc.line(marginX, y, pageWidth - marginX, y)
  y += 1.4
  doc.setLineWidth(0.25)
  doc.line(marginX, y, pageWidth - marginX, y)

  return y + 7
}

/**
 * Menggambar judul laporan rata tengah + garis tipis + kotak info metadata abu-abu lembut.
 */
export function drawOfficialTitleAndMetaPdf(doc, { title = '', subtitle = '', metaPairs = [], startY = 42 } = {}) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const marginX = 15
  const centerX = pageWidth / 2
  let y = startY

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(15, 23, 42)
  doc.text(String(title || '').toUpperCase(), centerX, y, { align: 'center' })
  y += 5

  if (subtitle) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(51, 65, 85)
    doc.text(String(subtitle), centerX, y, { align: 'center' })
    y += 3.5
  }

  doc.setDrawColor(51, 65, 85)
  doc.setLineWidth(0.4)
  doc.line(centerX - 42, y, centerX + 42, y)
  y += 5

  if (Array.isArray(metaPairs) && metaPairs.length > 0) {
    const numRows = Math.ceil(metaPairs.length / 2)
    const rowH = 5.5
    const boxH = numRows * rowH + 4
    const boxW = pageWidth - marginX * 2

    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.25)
    doc.roundedRect(marginX, y, boxW, boxH, 1.5, 1.5, 'FD')

    const colLeftLabelX = marginX + 4
    const colLeftValX = marginX + 34
    const colRightLabelX = marginX + boxW / 2 + 4
    const colRightValX = marginX + boxW / 2 + 34
    const maxValW = boxW / 2 - 38

    for (let r = 0; r < numRows; r++) {
      const rowY = y + 5 + r * rowH
      const left = metaPairs[r * 2]
      const right = metaPairs[r * 2 + 1]

      if (left) {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.2)
        doc.setTextColor(51, 65, 85)
        doc.text(`${left.label}:`, colLeftLabelX, rowY)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(15, 23, 42)
        const clipped = doc.splitTextToSize(String(left.value || '-'), maxValW)[0] || '-'
        doc.text(clipped, colLeftValX, rowY)
      }

      if (right) {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.2)
        doc.setTextColor(51, 65, 85)
        doc.text(`${right.label}:`, colRightLabelX, rowY)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(15, 23, 42)
        const clipped = doc.splitTextToSize(String(right.value || '-'), maxValW)[0] || '-'
        doc.text(clipped, colRightValX, rowY)
      }
    }

    y += boxH + 5
  }

  return y
}

/**
 * Menggambar blok tanda tangan 2 kolom sejajar, otomatis pindah halaman bila terpotong.
 */
export function drawOfficialSignaturePdf(
  doc,
  {
    startY = null,
    leftTop = 'Mengetahui,',
    leftRole = 'Kepala Sekolah,',
    leftName = '_______________________',
    rightCity = 'Pariaman',
    rightRole = 'Guru / Wali Kelas,',
    rightName = '_______________________',
  } = {},
) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginX = 15
  const gap = 16
  const colW = (pageWidth - marginX * 2 - gap) / 2
  const centerLeft = marginX + colW / 2
  const centerRight = marginX + colW + gap + colW / 2

  let y = (startY ?? doc.lastAutoTable?.finalY ?? 60) + 10
  if (y + 38 > pageHeight - 16) {
    doc.addPage()
    y = 22
  }

  const tglCetak = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(51, 65, 85)
  doc.text(`${rightCity}, ${tglCetak}`, centerRight, y, { align: 'center' })

  y += 5.5
  doc.setTextColor(15, 23, 42)
  doc.setFont('helvetica', 'bold')
  if (leftTop) doc.text(leftTop, centerLeft, y, { align: 'center' })
  if (rightRole) doc.text(rightRole, centerRight, y, { align: 'center' })

  if (leftRole) {
    y += 4.5
    doc.setFont('helvetica', 'normal')
    doc.text(leftRole, centerLeft, y, { align: 'center' })
    y += 18
  } else {
    y += 20
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(15, 23, 42)
  if (leftName) doc.text(`(${leftName})`, centerLeft, y, { align: 'center' })
  if (rightName) doc.text(`(${rightName})`, centerRight, y, { align: 'center' })
}

/**
 * Menuliskan nomor halaman "Halaman X dari Y" di bagian bawah setiap halaman PDF.
 */
export function drawPdfPageNumbers(doc) {
  const pageCount = doc.getNumberOfPages()
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(100, 116, 139)
    doc.text(`Halaman ${i} dari ${pageCount}`, pageWidth / 2, pageHeight - 7, { align: 'center' })
  }
}
