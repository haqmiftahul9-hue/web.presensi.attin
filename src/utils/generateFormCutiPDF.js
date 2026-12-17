import { jsPDF } from 'jspdf'
import { downloadBlob } from './download.js'
import {
  formatPeriode, hitungDurasiHari, hitungTanggalMasukKembali,
  JENIS_CUTI_DISPENSASI, isFormCutiEligible, hitungSisaKuota,
} from '../data/jenisIzinCuti.js'

/**
 * Format tanggal Indonesia: "12 Januari 2026".
 */
export function formatTanggalIndo(tglStr) {
  if (!tglStr) return '-'
  const d = new Date(tglStr)
  if (Number.isNaN(d.getTime())) {
    // Coba potong YYYY-MM-DD
    const parts = String(tglStr).slice(0, 10).split('-')
    if (parts.length === 3) {
      const [yyyy, mm, dd] = parts.map(Number)
      const namaBulan = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
      ]
      return `${dd} ${namaBulan[mm - 1] || mm} ${yyyy}`
    }
    return String(tglStr)
  }
  const namaBulan = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ]
  return `${d.getDate()} ${namaBulan[d.getMonth()]} ${d.getFullYear()}`
}

/**
 * Helper memuat gambar as Data URL bila di browser.
 */
function loadImageAsDataUrl(url) {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof Image === 'undefined' || !url) {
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
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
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
 * Menentukan nama penandatangan Kepala Sekolah berdasarkan unit sekolah.
 */
export function getNamaKepalaSekolah(unitId, settings = {}, allStaff = []) {
  const id = String(unitId || '').toLowerCase()
  // 1. Cek dari settings.penandatangan.kepalaSekolah
  const dariSettings = settings?.penandatangan?.kepalaSekolah?.[id]?.nama
  if (dariSettings && dariSettings.trim()) return dariSettings.trim()

  // 2. Cek dari allStaff
  if (Array.isArray(allStaff)) {
    const kepsek = allStaff.find(
      (s) => String(s.unitId || '').toLowerCase() === id && String(s.role || '').toLowerCase().includes('kepala')
    )
    if (kepsek?.name) return kepsek.name
  }

  // 3. Fallback bawaan Attin Sumbar
  if (id === 'sd' || id.includes('sd')) return 'Drs. H. Ahmad Fauzi, M.Pd'
  if (id === 'smp' || id.includes('smp')) return 'Dra. Hj. Nurhasanah, M.Pd'
  if (id === 'sma' || id.includes('sma')) return 'Dr. Hendri Saputra, M.Pd'
  if (id === 'tk' || id.includes('tk')) return 'Hj. Irmawati Rahayu, S.Pd'
  return 'Drs. H. Ahmad Fauzi, M.Pd'
}

/**
 * Menentukan nama Petugas Bagian Presensi.
 */
export function getNamaPetugasPresensi(unitId, settings = {}, allStaff = []) {
  const id = String(unitId || '').toLowerCase()
  const dariSettings = settings?.penandatangan?.petugasPresensi?.[id]?.nama
  if (dariSettings && dariSettings.trim()) return dariSettings.trim()

  if (Array.isArray(allStaff)) {
    const petugas = allStaff.find(
      (s) => String(s.unitId || '').toLowerCase() === id &&
        (String(s.role || '').toLowerCase().includes('presensi') || String(s.role || '').toLowerCase().includes('admin unit'))
    )
    if (petugas?.name) return petugas.name
  }

  return 'Petugas Presensi Unit'
}

/**
 * Gambar kotak checkbox dengan tanda silang [X] bila aktif.
 */
function drawCheckbox(doc, x, y, size, checked = false) {
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.3)
  doc.rect(x, y, size, size)
  if (checked) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(size * 2.3)
    doc.setTextColor(0, 0, 0)
    doc.text('X', x + size / 2, y + size * 0.82, { align: 'center' })
  }
}

/**
 * Generate Dokumen jsPDF untuk Formulir Permohonan Cuti.
 * Tata letak dan konten 100% mengikuti simpres_halaman_login/FORM CUTI.pdf.
 */
export async function buildFormCutiDoc({
  leave = {},
  staff = {},
  unit = null,
  settings = {},
  allStaff = [],
  logoDataUrl = null,
}) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  })

  const pageWidth = doc.internal.pageSize.getWidth() // 210
  const marginL = 14
  const marginR = 14
  const contentW = pageWidth - marginL - marginR // 182
  const centerX = pageWidth / 2 // 105

  // 1. Kop Surat
  let logoUrl = logoDataUrl
  if (!logoUrl && typeof window !== 'undefined') {
    logoUrl = await loadImageAsDataUrl('/icons/logo-simpeg.png')
  }

  let y = 10
  if (logoUrl) {
    try {
      doc.addImage(logoUrl, 'PNG', marginL + 2, y, 21, 21)
    } catch {
      // noop fallback
    }
  }

  // Teks Header Kop Surat
  doc.setTextColor(0, 0, 0)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('YAYASAN ISLAM AT-TIN INDONESIA', centerX + 6, y + 6, { align: 'center' })

  doc.setFontSize(15)
  doc.text('ATTIN ISLAMIC SCHOOL', centerX + 6, y + 13, { align: 'center' })

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9)
  doc.setTextColor(60, 60, 60)
  doc.text('"Get The Future With Ridho Allah SWT"', centerX + 6, y + 19, { align: 'center' })

  // Garis Ganda Pembatas Kop Surat
  y = 33
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.8)
  doc.line(marginL, y, marginL + contentW, y)
  y += 1.2
  doc.setLineWidth(0.2)
  doc.line(marginL, y, marginL + contentW, y)

  // 2. Kotak Judul "FORMULIR PERMOHONAN CUTI"
  y += 4
  const titleBoxW = 120
  const titleBoxH = 8
  const titleBoxX = centerX - titleBoxW / 2
  doc.setLineWidth(0.4)
  doc.rect(titleBoxX, y, titleBoxW, titleBoxH)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(0, 0, 0)
  doc.text('FORMULIR PERMOHONAN CUTI', centerX, y + 5.5, { align: 'center' })

  // 3. Identitas Karyawan
  y += 11
  const infoBoxH = 22
  doc.setLineWidth(0.3)
  doc.rect(marginL, y, contentW, infoBoxH)
  // Garis pemisah tengah
  const midX = marginL + contentW / 2 + 5
  doc.line(midX, y, midX, y + infoBoxH)

  const staffName = staff.name || leave.staffName || '-'
  const staffBagian = staff.bagian || staff.kurikulum || staff.bidang || 'Tenaga Pendidik / Pegawai'
  const staffJabatan = staff.role || staff.jabatan || 'Guru'
  const staffJoin = staff.tanggalMasuk || staff.joinDate || staff.tglBergabung || '-'
  const staffUnit = unit?.nama || (staff.unitId ? staff.unitId.toUpperCase() : 'SDIT Attin Sumbar')

  doc.setFontSize(8.5)
  // Kolom Kiri
  let rowY = y + 5
  doc.setFont('helvetica', 'bold')
  doc.text('Nama Karyawan', marginL + 3, rowY)
  doc.setFont('helvetica', 'normal')
  doc.text(`:  ${staffName}`, marginL + 32, rowY)

  rowY += 6
  doc.setFont('helvetica', 'bold')
  doc.text('Bagian', marginL + 3, rowY)
  doc.setFont('helvetica', 'normal')
  doc.text(`:  ${staffBagian}`, marginL + 32, rowY)

  rowY += 6
  doc.setFont('helvetica', 'bold')
  doc.text('Jabatan', marginL + 3, rowY)
  doc.setFont('helvetica', 'normal')
  doc.text(`:  ${staffJabatan}`, marginL + 32, rowY)

  // Kolom Kanan
  rowY = y + 5
  doc.setFont('helvetica', 'bold')
  doc.text('Tanggal Bergabung', midX + 3, rowY)
  doc.setFont('helvetica', 'normal')
  doc.text(`:  ${formatTanggalIndo(staffJoin)}`, midX + 38, rowY)

  rowY += 6
  doc.setFont('helvetica', 'bold')
  doc.text('Unit', midX + 3, rowY)
  doc.setFont('helvetica', 'normal')
  doc.text(`:  ${staffUnit}`, midX + 38, rowY)

  // Evaluasi Jenis Cuti
  const jenisNama = String(leave.jenis || '').toLowerCase()
  const isTahunan = jenisNama.includes('tahunan') || leave.kategoriCuti === 'tahunan'
  const isDispensasi = !isTahunan && isFormCutiEligible(leave.jenis)

  const mulaiStr = formatTanggalIndo(leave.mulai || leave.tanggal_mulai)
  const selesaiStr = formatTanggalIndo(leave.selesai || leave.tanggal_selesai || leave.mulai)
  const durasiHari = Number(leave.durasiHari || leave.durasi_hari || hitungDurasiHari(leave.mulai, leave.selesai)) || 1
  const tglMasukKembali = formatTanggalIndo(leave.tanggalMasukKembali || hitungTanggalMasukKembali(leave.selesai || leave.mulai))
  const keperluan = leave.alasan || leave.keterangan || '-'
  const noTelp = leave.telpCuti || staff.kontak || staff.noHp || staff.telepon || '-'
  const alamatCuti = leave.alamatCuti || staff.alamat || '-'

  // 4. Opsi A: PENGAMBILAN CUTI TAHUNAN
  y += infoBoxH + 3
  const boxAH = 47
  doc.rect(marginL, y, contentW, boxAH)

  // Checkbox A
  drawCheckbox(doc, marginL + 3, y + 2.5, 3.8, isTahunan)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text('PENGAMBILAN CUTI TAHUNAN', marginL + 10, y + 5.5)

  // Summary kuota jatah cuti tahunan
  const hakCuti = leave.hakCuti ?? 7
  const diambil = isTahunan ? durasiHari : 0
  const sisaCuti = leave.sisaCuti ?? Math.max(0, hakCuti - diambil)

  const sumBoxY = y + 8
  const sumBoxH = 7
  doc.setFillColor(248, 250, 252)
  doc.rect(marginL + 2, sumBoxY, contentW - 4, sumBoxH, 'FD')
  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'normal')
  doc.text(`Hak Cuti :  ${hakCuti} Hari`, marginL + 6, sumBoxY + 4.8)
  doc.text(`Durasi Cuti Diambil :  ${diambil} Hari`, marginL + 60, sumBoxY + 4.8)
  doc.text(`Sisa Cuti :  ${sisaCuti} Hari`, marginL + 130, sumBoxY + 4.8)

  // Rincian isian cuti tahunan
  rowY = sumBoxY + sumBoxH + 5
  const labelW = 44

  doc.setFont('helvetica', 'normal')
  doc.text('Tanggal Cuti', marginL + 4, rowY)
  doc.text(`:  ${isTahunan ? `${mulaiStr} s.d ${selesaiStr}` : '.................................................................................................'}`, marginL + labelW, rowY)

  rowY += 5.5
  doc.text('Tanggal Masuk Kerja Kembali', marginL + 4, rowY)
  doc.text(`:  ${isTahunan ? tglMasukKembali : '.................................................................................................'}`, marginL + labelW, rowY)

  rowY += 5.5
  doc.text('Keperluan Cuti', marginL + 4, rowY)
  const maxKeperluanW = contentW - labelW - 6
  const potongKeperluan = doc.splitTextToSize(isTahunan ? keperluan : '.................................................................................................', maxKeperluanW)
  doc.text(`:  ${potongKeperluan[0] || '-'}`, marginL + labelW, rowY)

  rowY += 5.5
  doc.text('Telp/HP Selama Cuti', marginL + 4, rowY)
  doc.text(`:  ${isTahunan ? noTelp : '.................................................................................................'}`, marginL + labelW, rowY)

  rowY += 5.5
  doc.text('Alamat Cuti', marginL + 4, rowY)
  const potongAlamat = doc.splitTextToSize(isTahunan ? alamatCuti : '.................................................................................................', maxKeperluanW)
  doc.text(`:  ${potongAlamat[0] || '-'}`, marginL + labelW, rowY)

  // 5. Opsi B: PENGAMBILAN CUTI DISPENSASI
  y += boxAH + 3
  const boxBH = 64
  doc.rect(marginL, y, contentW, boxBH)

  // Checkbox B
  drawCheckbox(doc, marginL + 3, y + 2.5, 3.8, isDispensasi)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text('PENGAMBILAN CUTI DISPENSASI', marginL + 10, y + 5.5)

  // Checklist 7 Dispensasi (2 Kolom)
  const subDispensasi = String(leave.subJenisDispensasi || leave.jenis || '').toLowerCase()
  const anakKe = leave.anakKe || (subDispensasi.includes('anak ke') ? subDispensasi.match(/\d+/)?.[0] : '') || '....'

  const c1X = marginL + 5
  const c2X = midX + 2
  let dispY = y + 10
  const cbSize = 3.2

  // Baris 1
  const isNikahKaryawan = isDispensasi && (
    (subDispensasi.includes('karyawan') && subDispensasi.includes('nikah') && !subDispensasi.includes('anak')) ||
    subDispensasi === 'cuti menikah'
  )
  drawCheckbox(doc, c1X, dispY - 2.5, cbSize, isNikahKaryawan)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.text('Pernikahan Karyawan (3 hari)', c1X + 5.5, dispY)

  const isKematianInti = isDispensasi && (subDispensasi.includes('suami') || subDispensasi.includes('istri') || (subDispensasi.includes('anak') && subDispensasi.includes('mati')))
  drawCheckbox(doc, c2X, dispY - 2.5, cbSize, isKematianInti)
  doc.text('Kematian Suami/Istri/Anak (3 hari)', c2X + 5.5, dispY)

  // Baris 2
  dispY += 4.8
  const isNikahAnak = isDispensasi && subDispensasi.includes('nikah') && subDispensasi.includes('anak')
  drawCheckbox(doc, c1X, dispY - 2.5, cbSize, isNikahAnak)
  doc.text('Pernikahan Anak Karyawan (2 hari)', c1X + 5.5, dispY)

  const isKematianOrtu = isDispensasi && (subDispensasi.includes('orang tua') || subDispensasi.includes('mertua'))
  drawCheckbox(doc, c2X, dispY - 2.5, cbSize, isKematianOrtu)
  doc.text('Kematian Orang Tua/Mertua (3 hari)', c2X + 5.5, dispY)

  // Baris 3
  dispY += 4.8
  const isMelahirkan = isDispensasi && (subDispensasi.includes('melahirkan') || subDispensasi.includes('bersalin')) && !subDispensasi.includes('istri')
  drawCheckbox(doc, c1X, dispY - 2.5, cbSize, isMelahirkan)
  doc.text(`Melahirkan anak ke ${isMelahirkan && anakKe ? anakKe : '.....'} (90 hari)`, c1X + 5.5, dispY)

  const isKhitanan = isDispensasi && subDispensasi.includes('khitan')
  drawCheckbox(doc, c2X, dispY - 2.5, cbSize, isKhitanan)
  doc.text('Khitanan Anak (2 hari)', c2X + 5.5, dispY)

  // Baris 4
  dispY += 4.8
  const isIstriMelahirkan = isDispensasi && subDispensasi.includes('istri') && subDispensasi.includes('melahirkan')
  drawCheckbox(doc, c1X, dispY - 2.5, cbSize, isIstriMelahirkan)
  doc.text('Istri Karyawan Melahirkan (2 hari)', c1X + 5.5, dispY)

  // Rincian Isian Dispensasi
  rowY = dispY + 6.5
  doc.setFontSize(8.5)
  doc.text('Tanggal Pelaksanaan', marginL + 4, rowY)
  doc.text(`:  ${isDispensasi ? `${mulaiStr} s.d ${selesaiStr}` : '.................................................................................................'}`, marginL + labelW, rowY)

  rowY += 5.2
  doc.text('Durasi', marginL + 4, rowY)
  doc.text(`:  ${isDispensasi ? `${durasiHari} Hari` : '.................................................................................................'}`, marginL + labelW, rowY)

  rowY += 5.2
  doc.text('Alamat Cuti', marginL + 4, rowY)
  const potongAlamatDisp = doc.splitTextToSize(isDispensasi ? alamatCuti : '.................................................................................................', maxKeperluanW)
  doc.text(`:  ${potongAlamatDisp[0] || '-'}`, marginL + labelW, rowY)

  rowY += 5.2
  doc.text('Telp/HP Selama Cuti', marginL + 4, rowY)
  doc.text(`:  ${isDispensasi ? noTelp : '.................................................................................................'}`, marginL + labelW, rowY)

  rowY += 5.2
  doc.text('Tanggal Masuk Kerja Kembali', marginL + 4, rowY)
  doc.text(`:  ${isDispensasi ? tglMasukKembali : '.................................................................................................'}`, marginL + labelW, rowY)

  // 6. Catatan (Bagian Presensi)
  y += boxBH + 3
  const catatanBoxH = 13
  doc.rect(marginL, y, contentW, catatanBoxH)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.text('Catatan (Bagian Presensi) :', marginL + 3, y + 4.5)
  const catatanParts = []
  if (leave.approvalKepsek?.catatan) catatanParts.push(`Kepsek: ${leave.approvalKepsek.catatan}`)
  if (leave.approvalSuperadmin?.catatan) catatanParts.push(`Yayasan: ${leave.approvalSuperadmin.catatan}`)
  const catatanGabungan = catatanParts.join(' | ')
  if (catatanGabungan) {
    doc.setFontSize(7.5)
    doc.setTextColor(30, 41, 59)
    const linesCatatan = doc.splitTextToSize(catatanGabungan, contentW - 46)
    doc.text(linesCatatan[0] || '', marginL + 42, y + 4.5)
    if (linesCatatan[1]) doc.text(linesCatatan[1], marginL + 3, y + 9.5)
  } else {
    doc.setTextColor(140, 140, 140)
    doc.text('......................................................................................................................................................................................', marginL + 42, y + 4.5)
    doc.text('.....................................................................................................................................................................................................................................', marginL + 3, y + 9.5)
  }
  doc.setTextColor(0, 0, 0)

  // 7. Titimangsa & 4 Kolom Tanda Tangan
  y += catatanBoxH + 3.5
  const tglPengajuan = formatTanggalIndo(leave.createdAt || new Date())
  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'normal')
  doc.text(`Pariaman, ${tglPengajuan}`, marginL + contentW, y, { align: 'right' })

  y += 2
  const ttdBoxH = 34
  doc.rect(marginL, y, contentW, ttdBoxH)

  const colW = contentW / 4 // 45.5 mm per kolom
  const colCenters = [
    marginL + colW * 0.5,
    marginL + colW * 1.5,
    marginL + colW * 2.5,
    marginL + colW * 3.5,
  ]

  // Garis vertikal pemisah 4 kolom
  doc.line(marginL + colW, y, marginL + colW, y + ttdBoxH)
  doc.line(marginL + colW * 2, y, marginL + colW * 2, y + ttdBoxH)
  doc.line(marginL + colW * 3, y, marginL + colW * 3, y + ttdBoxH)

  // Header 4 Kolom
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.text('Yayasan', colCenters[0], y + 4.5, { align: 'center' })
  doc.text('Bagian Presensi', colCenters[1], y + 4.5, { align: 'center' })
  doc.text('Kepala Sekolah/Unit', colCenters[2], y + 4.5, { align: 'center' })
  doc.text('Karyawan Bersangkutan', colCenters[3], y + 4.5, { align: 'center' })

  // Lencana status verifikasi digital di tengah kolom TTD
  const kepsekVerif = leave.approvalKepsek?.status
  const superadminVerif = leave.approvalSuperadmin?.status
  doc.setFontSize(6.5)
  if (superadminVerif === 'Disetujui' || superadminVerif === 'Ditolak') {
    doc.setTextColor(superadminVerif === 'Disetujui' ? 5 : 185, superadminVerif === 'Disetujui' ? 120 : 28, superadminVerif === 'Disetujui' ? 85 : 28)
    doc.text(`[${superadminVerif.toUpperCase()} DIGITAL]`, colCenters[0], y + 17, { align: 'center' })
  }
  if (kepsekVerif === 'Disetujui' || kepsekVerif === 'Ditolak') {
    doc.setTextColor(kepsekVerif === 'Disetujui' ? 5 : 185, kepsekVerif === 'Disetujui' ? 120 : 28, kepsekVerif === 'Disetujui' ? 85 : 28)
    doc.text(`[${kepsekVerif.toUpperCase()} DIGITAL]`, colCenters[2], y + 17, { align: 'center' })
  }
  doc.setTextColor(37, 99, 235)
  doc.text('[DIAJUKAN DIGITAL]', colCenters[3], y + 17, { align: 'center' })
  doc.setTextColor(0, 0, 0)

  // Tanda Tangan Nama di Bawah
  const namaYayasan = 'Dr. Rian Eka Putra, S. Pd., M.Si.'
  const namaPresensi = getNamaPetugasPresensi(staff.unitId || leave.unitId, settings, allStaff)
  const namaKepsek = leave.approvalKepsek?.approverName || getNamaKepalaSekolah(staff.unitId || leave.unitId, settings, allStaff)
  const namaKaryawan = staffName

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.text(`( ${namaYayasan} )`, colCenters[0], y + ttdBoxH - 3, { align: 'center' })
  doc.text(`( ${namaPresensi} )`, colCenters[1], y + ttdBoxH - 3, { align: 'center' })
  doc.text(`( ${namaKepsek} )`, colCenters[2], y + ttdBoxH - 3, { align: 'center' })
  doc.text(`( ${namaKaryawan} )`, colCenters[3], y + ttdBoxH - 3, { align: 'center' })

  // 8. Catatan Kaki (Footnote)
  y += ttdBoxH + 3
  doc.setLineWidth(0.2)
  doc.setDrawColor(180, 180, 180)
  doc.line(marginL, y, marginL + contentW, y)

  y += 3.5
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7.5)
  doc.setTextColor(80, 80, 80)
  doc.text('* Catatan :', marginL, y)
  y += 3.2
  doc.text('  1. Cuti dispensasi tidak mengurangi hak cuti tahunan.', marginL, y)
  y += 3.2
  doc.text('  2. Formulir permohonan cuti diajukan minimal 1 (satu) minggu sebelum pelaksanaan cuti.', marginL, y)
  y += 3.2
  doc.text('  3. Formulir cuti dibuat 3 (tiga) rangkap (karyawan, arsip unit, arsip kantor yayasan).', marginL, y)

  return doc
}

/**
 * Nama file PDF Formulir Permohonan Cuti yang seragam di layar preview maupun unduhan.
 */
export function getFormCutiFileName({ leave = {}, staff = {} } = {}) {
  const rawName = (staff.name || leave.name || leave.staffName || 'Pegawai').replace(/[^a-zA-Z0-9]/g, '_')
  const dateStr = (leave.mulai || leave.tanggal_mulai || new Date().toISOString().slice(0, 10)).replace(/-/g, '')
  return `Form_Cuti_${rawName}_${dateStr}.pdf`
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Membangun HTML Pratinjau A4 Portrait untuk Formulir Permohonan Cuti Resmi.
 * Tata letak identik 1:1 dengan PDF keluaran buildFormCutiDoc, sehingga bisa
 * langsung ditampilkan tajam di layar desktop maupun mobile sebelum diunduh.
 */
export function buildFormCutiPreviewHtml({
  leave = {},
  staff = {},
  unit = null,
  settings = {},
  allStaff = [],
  allLeaves = [],
  logoUrl = '/icons/logo-simpeg.png',
} = {}) {
  const unitId = staff.unitId || leave.unitId || unit?.id || ''
  const staffName = staff.name || leave.name || leave.staffName || '-'
  const staffBagian = staff.bagian || staff.kurikulum || staff.bidang || 'Tenaga Pendidik / Pegawai'
  const staffJabatan = staff.role || leave.role || staff.jabatan || 'Guru'
  const staffJoin = staff.tanggalMasuk || staff.joinDate || staff.tglBergabung || '-'
  const staffUnit = unit?.nama || leave.unitName || (unitId ? unitId.toUpperCase() : 'SDIT Attin Sumbar')

  const jenisNama = String(leave.jenis || '').toLowerCase()
  const isTahunan = jenisNama.includes('tahunan') || leave.kategoriCuti === 'tahunan'
  const isDispensasi = !isTahunan && isFormCutiEligible(leave.jenis)

  const mulaiStr = formatTanggalIndo(leave.mulai || leave.tanggal_mulai)
  const selesaiStr = formatTanggalIndo(leave.selesai || leave.tanggal_selesai || leave.mulai)
  const durasiHari = Number(leave.durasiHari || leave.durasi_hari || hitungDurasiHari(leave.mulai, leave.selesai)) || 1
  const tglMasukKembali = formatTanggalIndo(leave.tanggalMasukKembali || hitungTanggalMasukKembali(leave.selesai || leave.mulai))
  const keperluan = leave.alasan || leave.keterangan || '-'
  const noTelp = leave.telpCuti || staff.kontak || staff.noHp || staff.telepon || '-'
  const alamatCuti = leave.alamatCuti || staff.alamat || '-'

  const hakCuti = leave.hakCuti ?? 7
  const diambil = isTahunan ? durasiHari : 0
  const sisaTerhitung = Array.isArray(allLeaves) && allLeaves.length > 0 && (staff.id ?? leave.staffId) != null
    ? hitungSisaKuota(staff.id ?? leave.staffId, 'Cuti Tahunan', allLeaves)
    : null
  const sisaCuti = leave.sisaCuti ?? sisaTerhitung ?? Math.max(0, hakCuti - diambil)

  const subDispensasi = String(leave.subJenisDispensasi || leave.jenis || '').toLowerCase()
  const anakKe = leave.anakKe || (subDispensasi.includes('anak ke') ? subDispensasi.match(/\d+/)?.[0] : '') || '....'

  const isNikahKaryawan = isDispensasi && (
    (subDispensasi.includes('karyawan') && subDispensasi.includes('nikah') && !subDispensasi.includes('anak')) ||
    subDispensasi === 'cuti menikah'
  )
  const isKematianInti = isDispensasi && (subDispensasi.includes('suami') || subDispensasi.includes('istri') || (subDispensasi.includes('anak') && subDispensasi.includes('mati')))
  const isNikahAnak = isDispensasi && subDispensasi.includes('nikah') && subDispensasi.includes('anak')
  const isKematianOrtu = isDispensasi && (subDispensasi.includes('orang tua') || subDispensasi.includes('mertua'))
  const isMelahirkan = isDispensasi && (subDispensasi.includes('melahirkan') || subDispensasi.includes('bersalin')) && !subDispensasi.includes('istri')
  const isKhitanan = isDispensasi && subDispensasi.includes('khitan')
  const isIstriMelahirkan = isDispensasi && subDispensasi.includes('istri') && subDispensasi.includes('melahirkan')

  const namaYayasan = 'Dr. Rian Eka Putra, S. Pd., M.Si.'
  const namaPresensi = getNamaPetugasPresensi(unitId, settings, allStaff)
  const namaKepsek = leave.approvalKepsek?.approverName || getNamaKepalaSekolah(unitId, settings, allStaff)
  const tglPengajuan = formatTanggalIndo(leave.createdAt || new Date())

  const kepsekStatus = leave.approvalKepsek?.status || 'Menunggu'
  const superadminStatus = leave.approvalSuperadmin?.status || 'Menunggu'

  const renderBadgeStatus = (status, roleText) => {
    if (status === 'Disetujui') {
      return `<div class="stamp stamp-ok">DISETUJUI DIGITAL<br/><span>${escapeHtml(roleText)}</span></div>`
    }
    if (status === 'Ditolak') {
      return `<div class="stamp stamp-no">DITOLAK<br/><span>${escapeHtml(roleText)}</span></div>`
    }
    return `<div class="stamp stamp-wait">MENUNGGU<br/><span>${escapeHtml(roleText)}</span></div>`
  }

  const catatanList = []
  if (leave.approvalKepsek?.catatan) catatanList.push(`<strong>Kepala Sekolah:</strong> ${escapeHtml(leave.approvalKepsek.catatan)}`)
  if (leave.approvalSuperadmin?.catatan) catatanList.push(`<strong>Superadmin:</strong> ${escapeHtml(leave.approvalSuperadmin.catatan)}`)

  const cb = (checked) => `<span class="cb">${checked ? 'X' : ''}</span>`
  const dots = '<span class="dots">.................................................................................</span>'

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 18px 22px;
    font-family: Arial, Helvetica, sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 10.5px;
    line-height: 1.35;
  }
  .kop {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-bottom: 8px;
    border-bottom: 3px solid #000;
    position: relative;
  }
  .kop::after {
    content: "";
    position: absolute;
    left: 0; right: 0; bottom: -5px;
    border-bottom: 1px solid #000;
  }
  .kop-logo { width: 52px; height: 52px; object-fit: contain; flex-shrink: 0; }
  .kop-text { flex: 1; text-align: center; padding-right: 26px; }
  .kop-org { font-size: 14px; font-weight: 800; letter-spacing: 0.3px; }
  .kop-school { font-size: 16.5px; font-weight: 800; margin-top: 1px; }
  .kop-motto { font-size: 9.5px; font-style: italic; color: #475569; margin-top: 2px; }
  .title-wrap { margin: 14px auto 10px; text-align: center; }
  .title-box {
    display: inline-block;
    border: 1.5px solid #000;
    padding: 5px 46px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.4px;
  }
  .box { border: 1px solid #1e293b; margin-bottom: 8px; }
  .grid-2 { display: grid; grid-template-columns: 1.05fr 0.95fr; }
  .col-left { padding: 7px 10px; border-right: 1px solid #1e293b; }
  .col-right { padding: 7px 10px; }
  .kv-table { width: 100%; border-collapse: collapse; }
  .kv-table td { padding: 2px 0; vertical-align: top; font-size: 10px; }
  .kv-label { width: 112px; font-weight: 700; }
  .kv-label-sm { width: 105px; font-weight: 700; }
  .section-head {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 9px 4px;
    font-size: 10.5px;
    font-weight: 800;
  }
  .cb {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    border: 1.2px solid #000;
    font-size: 9.5px;
    font-weight: 800;
    line-height: 1;
    flex-shrink: 0;
    background: #fff;
  }
  .quota-bar {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    background: #f8fafc;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
    margin: 2px 6px 6px;
    padding: 5px 8px;
    font-size: 10px;
  }
  .form-rows { padding: 0 10px 8px; }
  .form-table { width: 100%; border-collapse: collapse; }
  .form-table td { padding: 2.5px 0; font-size: 10px; vertical-align: top; }
  .form-lbl { width: 158px; color: #1e293b; }
  .disp-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 10px;
    padding: 2px 10px 7px;
    font-size: 9.5px;
  }
  .disp-item { display: flex; align-items: center; gap: 6px; }
  .dots { color: #94a3b8; letter-spacing: 0.6px; }
  .note-box { padding: 7px 10px; min-height: 44px; font-size: 10px; }
  .titimangsa { text-align: right; font-size: 10px; margin: 8px 0 4px; }
  .ttd-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    border: 1px solid #1e293b;
  }
  .ttd-cell {
    border-right: 1px solid #1e293b;
    padding: 6px 5px;
    min-height: 98px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: center;
  }
  .ttd-cell:last-child { border-right: none; }
  .ttd-title { font-weight: 700; font-size: 9.5px; }
  .ttd-name { font-size: 9px; margin-top: 4px; }
  .stamp {
    display: inline-block;
    margin: 6px auto;
    padding: 3px 6px;
    border-radius: 4px;
    font-size: 7.5px;
    font-weight: 800;
    line-height: 1.2;
    border: 1px dashed;
  }
  .stamp span { font-weight: 600; font-size: 7px; }
  .stamp-ok { color: #047857; border-color: #10b981; background: #ecfdf5; }
  .stamp-no { color: #b91c1c; border-color: #ef4444; background: #fef2f2; }
  .stamp-wait { color: #b45309; border-color: #f59e0b; background: #fffbeb; }
  .stamp-req { color: #1d4ed8; border-color: #3b82f6; background: #eff6ff; }
  .footnote {
    margin-top: 10px;
    padding-top: 6px;
    border-top: 1px solid #cbd5e1;
    font-size: 8.5px;
    font-style: italic;
    color: #475569;
    line-height: 1.45;
  }
</style>
</head>
<body>
  <div class="kop">
    ${logoUrl ? `<img class="kop-logo" src="${escapeHtml(logoUrl)}" alt="Logo Yayasan" />` : ''}
    <div class="kop-text">
      <div class="kop-org">YAYASAN ISLAM AT-TIN INDONESIA</div>
      <div class="kop-school">ATTIN ISLAMIC SCHOOL</div>
      <div class="kop-motto">&ldquo;Get The Future With Ridho Allah SWT&rdquo;</div>
    </div>
  </div>

  <div class="title-wrap">
    <div class="title-box">FORMULIR PERMOHONAN CUTI</div>
  </div>

  <div class="box grid-2">
    <div class="col-left">
      <table class="kv-table">
        <tr><td class="kv-label">Nama Karyawan</td><td>: ${escapeHtml(staffName)}</td></tr>
        <tr><td class="kv-label">Bagian</td><td>: ${escapeHtml(staffBagian)}</td></tr>
        <tr><td class="kv-label">Jabatan</td><td>: ${escapeHtml(staffJabatan)}</td></tr>
      </table>
    </div>
    <div class="col-right">
      <table class="kv-table">
        <tr><td class="kv-label-sm">Tanggal Bergabung</td><td>: ${escapeHtml(formatTanggalIndo(staffJoin))}</td></tr>
        <tr><td class="kv-label-sm">Unit</td><td>: ${escapeHtml(staffUnit)}</td></tr>
      </table>
    </div>
  </div>

  <div class="box">
    <div class="section-head">${cb(isTahunan)} <span>PENGAMBILAN CUTI TAHUNAN</span></div>
    <div class="quota-bar">
      <div>Hak Cuti : <strong>${hakCuti} Hari</strong></div>
      <div>Durasi Cuti Diambil : <strong>${diambil} Hari</strong></div>
      <div>Sisa Cuti : <strong>${sisaCuti} Hari</strong></div>
    </div>
    <div class="form-rows">
      <table class="form-table">
        <tr><td class="form-lbl">Tanggal Cuti</td><td>: ${isTahunan ? `${escapeHtml(mulaiStr)} s.d ${escapeHtml(selesaiStr)}` : dots}</td></tr>
        <tr><td class="form-lbl">Tanggal Masuk Kerja Kembali</td><td>: ${isTahunan ? escapeHtml(tglMasukKembali) : dots}</td></tr>
        <tr><td class="form-lbl">Keperluan Cuti</td><td>: ${isTahunan ? escapeHtml(keperluan) : dots}</td></tr>
        <tr><td class="form-lbl">Telp/HP Selama Cuti</td><td>: ${isTahunan ? escapeHtml(noTelp) : dots}</td></tr>
        <tr><td class="form-lbl">Alamat Cuti</td><td>: ${isTahunan ? escapeHtml(alamatCuti) : dots}</td></tr>
      </table>
    </div>
  </div>

  <div class="box">
    <div class="section-head">${cb(isDispensasi)} <span>PENGAMBILAN CUTI DISPENSASI</span></div>
    <div class="disp-grid">
      <div class="disp-item">${cb(isNikahKaryawan)} <span>Pernikahan Karyawan (3 hari)</span></div>
      <div class="disp-item">${cb(isKematianInti)} <span>Kematian Suami/Istri/Anak (3 hari)</span></div>
      <div class="disp-item">${cb(isNikahAnak)} <span>Pernikahan Anak Karyawan (2 hari)</span></div>
      <div class="disp-item">${cb(isKematianOrtu)} <span>Kematian Orang Tua/Mertua (3 hari)</span></div>
      <div class="disp-item">${cb(isMelahirkan)} <span>Melahirkan anak ke ${isMelahirkan && anakKe ? escapeHtml(anakKe) : '.....'} (90 hari)</span></div>
      <div class="disp-item">${cb(isKhitanan)} <span>Khitanan Anak (2 hari)</span></div>
      <div class="disp-item">${cb(isIstriMelahirkan)} <span>Istri Karyawan Melahirkan (2 hari)</span></div>
    </div>
    <div class="form-rows">
      <table class="form-table">
        <tr><td class="form-lbl">Tanggal Pelaksanaan</td><td>: ${isDispensasi ? `${escapeHtml(mulaiStr)} s.d ${escapeHtml(selesaiStr)}` : dots}</td></tr>
        <tr><td class="form-lbl">Durasi</td><td>: ${isDispensasi ? `${durasiHari} Hari` : dots}</td></tr>
        <tr><td class="form-lbl">Alamat Cuti</td><td>: ${isDispensasi ? escapeHtml(alamatCuti) : dots}</td></tr>
        <tr><td class="form-lbl">Telp/HP Selama Cuti</td><td>: ${isDispensasi ? escapeHtml(noTelp) : dots}</td></tr>
        <tr><td class="form-lbl">Tanggal Masuk Kerja Kembali</td><td>: ${isDispensasi ? escapeHtml(tglMasukKembali) : dots}</td></tr>
      </table>
    </div>
  </div>

  <div class="box note-box">
    <div><strong>Catatan (Bagian Presensi) :</strong></div>
    <div style="margin-top:4px;">
      ${catatanList.length > 0 ? catatanList.join(' &nbsp;&bull;&nbsp; ') : `${dots}<br/>${dots}`}
    </div>
  </div>

  <div class="titimangsa">Pariaman, ${escapeHtml(tglPengajuan)}</div>

  <div class="ttd-grid">
    <div class="ttd-cell">
      <div class="ttd-title">Yayasan</div>
      ${renderBadgeStatus(superadminStatus, 'Superadmin')}
      <div class="ttd-name">( ${escapeHtml(namaYayasan)} )</div>
    </div>
    <div class="ttd-cell">
      <div class="ttd-title">Bagian Presensi</div>
      <div class="stamp stamp-wait">ARSIP UNIT<br/><span>Terintegrasi Attin Smartschool System</span></div>
      <div class="ttd-name">( ${escapeHtml(namaPresensi)} )</div>
    </div>
    <div class="ttd-cell">
      <div class="ttd-title">Kepala Sekolah/Unit</div>
      ${renderBadgeStatus(kepsekStatus, 'Tahap 1')}
      <div class="ttd-name">( ${escapeHtml(namaKepsek)} )</div>
    </div>
    <div class="ttd-cell">
      <div class="ttd-title">Karyawan Bersangkutan</div>
      <div class="stamp stamp-req">DIAJUKAN DIGITAL<br/><span>Pemohon</span></div>
      <div class="ttd-name">( ${escapeHtml(staffName)} )</div>
    </div>
  </div>

  <div class="footnote">
    <div>* Catatan :</div>
    <div>1. Cuti dispensasi tidak mengurangi hak cuti tahunan.</div>
    <div>2. Formulir permohonan cuti diajukan minimal 1 (satu) minggu sebelum pelaksanaan cuti.</div>
    <div>3. Formulir cuti dibuat 3 (tiga) rangkap (karyawan, arsip unit, arsip kantor yayasan).</div>
  </div>
</body>
</html>`
}

/**
 * Download file PDF Formulir Permohonan Cuti langsung ke browser pengguna.
 */
export async function downloadFormCutiPDF({
  leave = {},
  staff = {},
  unit = null,
  settings = {},
  allStaff = [],
  logoDataUrl = null,
}) {
  const doc = await buildFormCutiDoc({
    leave,
    staff,
    unit,
    settings,
    allStaff,
    logoDataUrl,
  })

  const fileName = getFormCutiFileName({ leave, staff })

  const blob = doc.output('blob')
  downloadBlob(blob, fileName)
  return fileName
}
