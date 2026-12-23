import { useState, useMemo, useEffect } from 'react'
import { useSimPres } from '../store/simPresStore.jsx'
import { selectRekapTableData, selectRekapSummary, selectRekapChartData, selectRekapKepatuhanChart, selectRekapReportData, selectLeavesEnriched, buildAttendance, initialsOf, selectActiveUnitId, selectCanSwitchUnit, selectUnitOptionsById, ALL_UNITS, selectSearchTerm, selectCurrentUserRole, ROLE_ADMIN_UNIT } from '../store/simPresStore.jsx'
import { calculateAttendanceStatus, jamKerjaRules, daftarJamKerja } from '../data/jamKerja.js'
import { jamPendek } from '../data/presensiMobile.js'
import { warnaJenis, warnaAvatarJenis, kelompokIzinCuti } from '../data/jenisIzinCuti.js'
import LeaveDetailModal from '../components/LeaveDetailModal.jsx'
import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { downloadBlob } from '../utils/download.js'
import { getPeriodeInfo } from '../utils/periodFormatter.js'
import { getBarisTandaTangan } from '../utils/laporanSignature.js'
import { escapeHtml } from '../utils/escapeHtml.js'
import { safeAttachmentUrl } from '../utils/safeUrl.js'

const statusStyles = {
  good: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  late: 'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  early: 'bg-orange-50 text-orange-700 border border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
  alpha: 'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  leave: 'bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  error: 'bg-red-50 text-red-700 border border-red-200/80 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
}

const avatarStyles = [
  'bg-primary/10 text-primary border border-primary/20',
  'bg-muted text-muted-foreground border border-border',
  'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
  'bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20',
]

const periods = ['Harian', 'Mingguan', 'Bulanan', 'Tahunan']
const unitOptions = ['all', 'tk', 'sd', 'smp', 'sma']
const unitLabels = { all: 'Semua Unit', tk: 'TKIT Attin Sumbar', sd: 'SDIT Attin Sumbar', smp: 'SMPIT Attin Sumbar', sma: 'SMAIT Attin Sumbar' }

// Judul laporan resmi. Dipakai identik pada Cetak Langsung, PDF dan Excel
// agar konsisten antar format.
const JUDUL_LAPORAN = {
  presensi: 'REKAP PRESENSI GURU DAN PEGAWAI',
  cuti: 'REKAP IZIN / CUTI GURU DAN PEGAWAI',
}

// Garis pembatas kop surat pada Excel. SheetJS versi komunitas tidak mendukung
// penulisan border sel, jadi garis resmi digambar memakai karakter garis ganda.
const GARIS_GANDA = '═'

function barisGarisGanda(totalWidth) {
  const panjang = Math.max(24, Math.floor((totalWidth || 120) * 0.92))
  return GARIS_GANDA.repeat(panjang)
}

// Ringkasan aturan jam kerja global untuk dicetak pada laporan PDF/Excel.
// Ini menggantikan informasi shift yang pernah muncul di laporan.
const ringkasanJamKerja = daftarJamKerja()
  .map((h) => `${h.hari} ${h.jamKerja}`)
  .join('; ')

function getLogoForUnit(unitKeyOrLabel, yayasanInfo = null) {
  if (!yayasanInfo) return null
  const logoPerUnit = yayasanInfo.logoPerUnit || {}
  const logoYayasan = yayasanInfo.logo || null
  
  const key = String(unitKeyOrLabel || '').toLowerCase().replace(/_/g, ' ')
  if (key === 'tk' || key.includes('tkit') || key.includes('tk')) return logoPerUnit.tk || logoYayasan
  if (key === 'sd' || key.includes('sdit') || key.includes('sd')) return logoPerUnit.sd || logoYayasan
  if (key === 'smp' || key.includes('smpit') || key.includes('smp')) return logoPerUnit.smp || logoYayasan
  if (key === 'sma' || key.includes('smait') || key.includes('sma')) return logoPerUnit.sma || logoYayasan
  return logoYayasan
}

function getUnitInfo(unitLabel, yayasanInfo = null) {
  const defaultYayasan = {
    nama: 'Yayasan Islam Attin Indonesia',
    alamat: 'Jl. Raya Cendekia No. 45, Jakarta Selatan',
    kontak: '+62 811-9876-5432',
    email: 'sekretariat@attinsumbar.sch.id',
    logo: null,
    logoPerUnit: {},
  }
  const y = yayasanInfo || defaultYayasan
  const clean = String(unitLabel || '').replace(/_/g, ' ')
  const keyLower = clean.toLowerCase()
  
  if (keyLower === 'tk' || keyLower.includes('tkit')) {
    return { nama: y.nama, unit: 'TKIT Attin Sumbar', alamat: 'Jl. Cendekia No. 41', kontak: y.kontak, email: 'tkit@attinsumbar.sch.id' }
  }
  if (keyLower === 'sd' || keyLower.includes('sdit')) {
    return { nama: y.nama, unit: 'SDIT Attin Sumbar', alamat: 'Jl. Cendekia No. 43, Cilandak', kontak: y.kontak, email: 'sdit@attinsumbar.sch.id' }
  }
  if (keyLower === 'smp' || keyLower.includes('smpit')) {
    return { nama: y.nama, unit: 'SMPIT Attin Sumbar', alamat: 'Jl. Cendekia No. 45', kontak: y.kontak, email: 'smpit@attinsumbar.sch.id' }
  }
  if (keyLower === 'sma' || keyLower.includes('smait')) {
    return { nama: y.nama, unit: 'SMAIT Attin Sumbar', alamat: 'Jl. Cendekia No. 47', kontak: y.kontak, email: 'smait@attinsumbar.sch.id' }
  }
  return { nama: y.nama, unit: 'Seluruh Unit Sekolah', alamat: y.alamat, kontak: y.kontak, email: y.email }
}

// Indeks baris (0-based) baris garis pembatas kop surat pada sheet Excel.
const BARIS_GARIS_PEMBATAS = 3

/**
 * Kop surat sheet Excel.
 * Baris index ke-3 dikosongkan di sini dan diisi karakter garis ganda sebagai
 * garis pembatas resmi antara kop surat dan judul laporan.
 */
function buildKopExcel({ judul, periodeHeader, yayasanNama, unitTitle, alamat, kontak, email }) {
  return [
    [yayasanNama.toUpperCase()],
    [unitTitle],
    [`Alamat: ${alamat} | Telp/WA: ${kontak} | Email: ${email}`],
    [], // baris garis pembatas (diisi terpisah)
    [judul],
    [periodeHeader],
    [],
  ]
}

/**
 * Baris tanda tangan Excel dalam susunan 2 kolom sejajar (kiri & kanan):
 *   Baris 1 : (kiri kosong)                    | Pariaman, [Tanggal Cetak]
 *   Baris 2 : Mengetahui,                      | Dikerjakan oleh,
 *   Baris 3 : ruang kosong untuk tanda tangan  | ruang kosong
 *   Baris 4 : jabatan kiri                     | jabatan kanan
 *             nama kiri                        | nama kanan
 */
function buildSignRowsExcel({ totalCols, widths, barisTandaTangan, tanggalCetak, startRow }) {
  const empty = () => Array(totalCols).fill('')
  const halfIdx = Math.max(1, Math.ceil(totalCols / 2))
  const lebarBlokKiri = (widths || []).slice(0, halfIdx).reduce((a, b) => a + (b?.wch || 10), 0)
  const lebarBlokKanan = (widths || []).slice(halfIdx).reduce((a, b) => a + (b?.wch || 10), 0)
  const centerKiri = (teks) => ' '.repeat(Math.max(0, Math.floor((lebarBlokKiri - (teks || '').length) / 2))) + (teks || '')
  const centerKanan = (teks) => ' '.repeat(Math.max(0, Math.floor((lebarBlokKanan - (teks || '').length) / 2))) + (teks || '')

  const rows = []
  const merges = []

  const push = (row) => {
    rows.push(row)
    const r = startRow + rows.length - 1
    merges.push({ s: { r, c: 0 }, e: { r, c: halfIdx - 1 } })
    merges.push({ s: { r, c: halfIdx }, e: { r, c: totalCols - 1 } })
  }

  // Jarak lega antara garis bawah tabel dan baris tempat & tanggal rekap.
  push(empty())
  push(empty())
  push(empty())

  // Baris 1 - tempat & tanggal rekap (hanya kolom kanan)
  const barisTempat = empty()
  barisTempat[halfIdx] = centerKanan(`Pariaman, ${tanggalCetak}`)
  push(barisTempat)

  // Baris 2 - keterangan jabatan atas (harus pada baris yang sama)
  const barisJabatanAtas = empty()
  barisJabatanAtas[0] = centerKiri('Mengetahui,')
  barisJabatanAtas[halfIdx] = centerKanan('Dikerjakan oleh,')
  push(barisJabatanAtas)

  // Baris 3 - ruang kosong untuk tanda tangan
  push(empty())
  push(empty())
  push(empty())

  // Baris 4 - identitas penandatangan
  const barisJabatan = empty()
  barisJabatan[0] = centerKiri(barisTandaTangan.jabatan.kiri)
  barisJabatan[halfIdx] = centerKanan(barisTandaTangan.jabatan.kanan)
  push(barisJabatan)

  const barisNama = empty()
  barisNama[0] = centerKiri(barisTandaTangan.nama.kiri)
  barisNama[halfIdx] = centerKanan(barisTandaTangan.nama.kanan)
  push(barisNama)

  return { rows, merges }
}

/**
 * Blok tanda tangan HTML untuk Cetak Langsung (window.print).
 * Susunan 2 kolom sejajar (kiri & kanan) dengan 4 baris:
 *   1. Tempat & tanggal   2. Keterangan jabatan atas
 *   3. Ruang tanda tangan 4. Identitas penandatangan
 */
function buildBlokTandaTanganHtml(baris, tanggalCetak) {
  return `
    <div class="signature-block">
      <div class="signature-row">
        <div class="signature-cell"></div>
        <div class="signature-cell">Pariaman, ${escapeHtml(tanggalCetak)}</div>
      </div>
      <div class="signature-row">
        <div class="signature-cell signature-jabatan">${escapeHtml(baris.baris2.kiri)}</div>
        <div class="signature-cell signature-jabatan">${escapeHtml(baris.baris2.kanan)}</div>
      </div>
      <div class="signature-row">
        <div class="signature-cell signature-space"></div>
        <div class="signature-cell signature-space"></div>
      </div>
      <div class="signature-row">
        <div class="signature-cell">
          <div class="signature-jabatan">${escapeHtml(baris.jabatan.kiri)}</div>
          <div class="signature-nama">${escapeHtml(baris.nama.kiri)}</div>
        </div>
        <div class="signature-cell">
          <div class="signature-jabatan">${escapeHtml(baris.jabatan.kanan)}</div>
          <div class="signature-nama">${escapeHtml(baris.nama.kanan)}</div>
        </div>
      </div>
    </div>
  `
}

function exportPresensiToExcel(data, unitLabel, periode, yayasanInfo = null, signatory = null, options = {}) {
  if (!data || !data.length) {
    console.error('[exportPresensiToExcel] No data provided')
    return
  }
  try {
    const wb = XLSX.utils.book_new()
    const y = yayasanInfo || { nama: 'Yayasan Islam Attin Indonesia', alamat: 'Jl. Raya Cendekia No. 45, Jakarta Selatan', kontak: '+62 811-9876-5432', email: 'sekretariat@attinsumbar.sch.id' }
    const s = signatory || {}
    const info = getUnitInfo(unitLabel, y)

    // Formatter periode terpusat: header & kolom tabel selalu spesifik.
    const periodeInfo = periode || getPeriodeInfo({ jenis: options?.period || 'Bulanan' })
    const periodLabel = periodeInfo.slug
    const periodeHeader = periodeInfo.header

    // Deteksi periode: Harian, Mingguan, Bulanan, Tahunan
    const period = options?.period || data[0]?.periodType || (
      periodLabel.toLowerCase().includes('harian') ? 'Harian' :
      periodLabel.toLowerCase().includes('mingguan') ? 'Mingguan' :
      periodLabel.toLowerCase().includes('tahunan') ? 'Tahunan' : 'Bulanan'
    )

    const printDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    const unitTitle = info.unit ? info.unit.toUpperCase() : unitLabel.replace(/_/g, ' ').toUpperCase()

    const barisTandaTangan = getBarisTandaTangan('presensi', s)

    // Baris tanda tangan + merge untuksheet Excel.
    const buildSignRows = (totalCols, widths, startRow) => {
      const { rows, merges } = buildSignRowsExcel({
        totalCols,
        widths,
        barisTandaTangan,
        tanggalCetak: printDate,
        startRow,
      })
      return { rows, merges }
    }

    // Kop surat standar (dengan baris garis pembatas ganda).
    const buildKop = (judul = JUDUL_LAPORAN.presensi) => buildKopExcel({
      judul,
      periodeHeader,
      yayasanNama: y.nama,
      unitTitle,
      alamat: info.alamat,
      kontak: info.kontak,
      email: info.email || 'sekretariat@attinsumbar.sch.id',
    })

    // Pasang garis pembatas ganda pada baris kop surat + merge.
    const terapkanGarisPembatas = (ws, totalCols, widths, merges = []) => {
      const lebar = (widths || []).reduce((a, b) => a + (b?.wch || 10), 0)
      const ref = XLSX.utils.encode_cell({ r: BARIS_GARIS_PEMBATAS, c: 0 })
      if (!ws[ref]) ws[ref] = { t: 's', v: barisGarisGanda(lebar) }
      else ws[ref].v = barisGarisGanda(lebar)
      ws['!merges'] = [
        ...(ws['!merges'] || []),
        { s: { r: BARIS_GARIS_PEMBATAS, c: 0 }, e: { r: BARIS_GARIS_PEMBATAS, c: Math.max(0, totalCols - 1) } },
        ...merges,
      ]
    }

    if (period === 'Harian') {
      const kopRows = buildKop()
      
      const header = [
        'No',
        'Nama Pegawai',
        'NIY',
        'Jabatan / Peran',
        'Unit Sekolah',
        'Tanggal',
        'Hari',
        'Jam Operasional Global',
        'Jam Kedatangan (Masuk)',
        'Jam Kepulangan',
        'Status Presensi',
        'Keterlambatan (menit)',
        'Metode Presensi',
        'Status Lokasi / Geofence',
      ]
      
      let hadirCount = 0
      let tepatCount = 0
      let telatCount = 0
      let totalMenit = 0
      let alphaCount = 0
      
      const rows = data.map((row, i) => {
        const isHadir = (row.jamMasuk && row.jamMasuk !== '-') || row.hadir > 0
        const lateM = row.lateMinutes ?? row.totalLateMinutes ?? 0
        if (isHadir) {
          hadirCount++
          if (lateM > 0) telatCount++
          else tepatCount++
          totalMenit += lateM
        } else {
          alphaCount++
        }
        
        return [
          i + 1,
          row.name,
          row.niy,
          row.role || '-',
          row.unit,
          row.tanggal || printDate,
          row.hari || 'Senin',
          row.jamKerja || '07:10 - 16:00',
          row.jamMasuk || (row.hadir ? '06:50:12 WIB' : '-'),
          row.jamPulang || (row.hadir ? '16:00:00 WIB' : '-'),
          row.statusPresensi || (isHadir ? (lateM > 0 ? `Terlambat ${lateM} menit` : 'Tepat Waktu') : 'Alpha'),
          lateM,
          row.method || (isHadir ? 'Face Recognition' : '-'),
          row.lokasi || 'Dalam Radius Geofence (Kantor)',
        ]
      })
      
      const summaryRow = [
        'TOTAL PEGAWAI:',
        data.length,
        '',
        '',
        '',
        '',
        '',
        `HADIR: ${hadirCount}`,
        `TEPAT: ${tepatCount}`,
        `TERLAMBAT: ${telatCount}`,
        `TOTAL TELAT: ${totalMenit} mnt`,
        `ALPHA: ${alphaCount}`,
        '',
        '',
      ]
      
      const cols = [
        { wch: 5 },   // No
        { wch: 32 },  // Nama
        { wch: 16 },  // NIY
        { wch: 24 },  // Jabatan
        { wch: 20 },  // Unit
        { wch: 18 },  // Tanggal
        { wch: 12 },  // Hari
        { wch: 24 },  // Jam Operasional
        { wch: 22 },  // Jam Masuk
        { wch: 20 },  // Jam Pulang
        { wch: 22 },  // Status Presensi
        { wch: 22 },  // Keterlambatan
        { wch: 18 },  // Metode
        { wch: 28 },  // Lokasi
      ]

      const startRow = kopRows.length + 1 + rows.length + 1
      const { rows: signRows, merges } = buildSignRows(header.length, cols, startRow)
      const wsData = [...kopRows, header, ...rows, summaryRow, ...signRows]
      const ws = XLSX.utils.aoa_to_sheet(wsData)

      ws['!cols'] = cols
      terapkanGarisPembatas(ws, header.length, cols, merges)

      XLSX.utils.book_append_sheet(wb, ws, 'Rekap Presensi Harian')
    } else if (period === 'Bulanan') {
      const daysCount = 30
      const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
      
      // Sheet 1: Matriks Presensi Bulanan (menampilkan seluruh tanggal 1..30 beserta waktu datang dan pulang)
      const kopRowsMatrix = buildKop('MATRIKS PRESENSI BULANAN GURU DAN PEGAWAI (WAKTU DATANG & PULANG)')
      
      const dateHeaders = []
      const daySubHeaders = []
      for (let d = 1; d <= daysCount; d++) {
        dateHeaders.push(`Tgl ${String(d).padStart(2, '0')}`)
        const dayIdx = (d + 1) % 7
        daySubHeaders.push(dayNames[dayIdx])
      }
      
      const headerMatrix1 = [
        'No', 'Nama Pegawai', 'NIY', 'Jabatan / Peran', 'Unit Sekolah',
        ...dateHeaders,
        'Total Hari Kerja', 'Hadir', 'Tepat Waktu', 'Terlambat', 'Total Menit Telat', 'Izin/Sakit', 'Alpha', '% Kehadiran'
      ]
      
      const headerMatrix2 = [
        '', '', '', '', '',
        ...daySubHeaders,
        '', '', '', '', '', '', '', ''
      ]
      
      const matrixRows = data.map((row, i) => {
        const dateCells = []
        for (let d = 1; d <= daysCount; d++) {
          const dayIdx = (d + 1) % 7
          const rec = row.dailyRecords?.[d - 1]
          if (rec) {
            if (rec.status === 'Libur' || dayIdx === 0) {
              dateCells.push('Libur')
            } else if (rec.status === 'Sakit' || rec.status === 'Izin' || rec.status === 'Cuti') {
              dateCells.push(rec.status)
            } else if (rec.masuk && rec.masuk !== '-') {
              const telatText = rec.lateMinutes > 0 ? ` (TL ${rec.lateMinutes}m)` : ''
              dateCells.push(`${rec.masuk} - ${rec.pulang || '16:00'}${telatText}`)
            } else {
              dateCells.push(rec.status || 'Alpha')
            }
          } else {
            if (dayIdx === 0) {
              dateCells.push('Libur')
            } else if (row.hadir > 0) {
              dateCells.push('06:50 - 16:00')
            } else {
              dateCells.push('Alpha')
            }
          }
        }
        
        return [
          i + 1,
          row.name,
          row.niy,
          row.role || '-',
          row.unit,
          ...dateCells,
          row.totalHariKerja || 22,
          row.hadir,
          row.tepatWaktu,
          row.terlambat,
          row.totalLateMinutes ?? 0,
          row.izinSakit || 0,
          row.alpha || 0,
          row.persentaseKehadiran + '%'
        ]
      })
      
      const colsMatrix = [
        { wch: 5 },   // No
        { wch: 32 },  // Nama
        { wch: 15 },  // NIY
        { wch: 22 },  // Jabatan
        { wch: 20 },  // Unit
        ...Array(daysCount).fill({ wch: 19 }), // Dates 1..30 with arrival & departure times
        { wch: 15 },  // Total Hari Kerja
        { wch: 10 },  // Hadir
        { wch: 12 },  // Tepat Waktu
        { wch: 12 },  // Terlambat
        { wch: 16 },  // Total Menit Telat
        { wch: 12 },  // Izin/Sakit
        { wch: 10 },  // Alpha
        { wch: 14 },  // % Kehadiran
      ]

      const startRowMatrix = kopRowsMatrix.length + 2 + matrixRows.length
      const { rows: signRowsMatrix, merges: mergesMatrix } = buildSignRows(headerMatrix1.length, colsMatrix, startRowMatrix)
      const wsMatrix = XLSX.utils.aoa_to_sheet([...kopRowsMatrix, headerMatrix1, headerMatrix2, ...matrixRows, ...signRowsMatrix])

      wsMatrix['!cols'] = colsMatrix
      terapkanGarisPembatas(wsMatrix, headerMatrix1.length, colsMatrix, mergesMatrix)
      XLSX.utils.book_append_sheet(wb, wsMatrix, 'Matriks Presensi Bulanan')

      // Sheet 2: Ringkasan Rekapitulasi Bulanan
      const kopRowsSummary = buildKop()
      
      const summaryHeader = [
        'No', 'Nama Pegawai', 'NIY', 'Jabatan / Peran', 'Unit Sekolah', 'Periode Rekap', 'Total Hari Kerja', 'Hadir', 'Tepat Waktu', 'Terlambat', 'Keterlambatan (menit)', 'Izin/Sakit', 'Alpha', 'Persentase Kehadiran', 'Predikat Disiplin'
      ]
      
      const summaryRows = data.map((row, i) => [
        i + 1,
        row.name,
        row.niy,
        row.role || '-',
        row.unit,
        row.periode,
        row.totalHariKerja,
        row.hadir,
        row.tepatWaktu,
        row.terlambat,
        row.totalLateMinutes ?? 0,
        row.izinSakit,
        row.alpha,
        row.persentaseKehadiran + '%',
        row.kategoriDisiplin || (row.persentaseKehadiran >= 90 ? 'Sangat Baik' : row.persentaseKehadiran >= 80 ? 'Baik' : 'Perlu Pembinaan')
      ])
      
      const colsSummary = [
        { wch: 5 }, { wch: 32 }, { wch: 15 }, { wch: 22 }, { wch: 20 }, { wch: 18 }, { wch: 24 },
        { wch: 15 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 10 }, { wch: 18 }, { wch: 18 }
      ]

      const startRowSummary = kopRowsSummary.length + 1 + summaryRows.length
      const { rows: signRowsSummary, merges: mergesSummary } = buildSignRows(summaryHeader.length, colsSummary, startRowSummary)
      const wsSummary = XLSX.utils.aoa_to_sheet([...kopRowsSummary, summaryHeader, ...summaryRows, ...signRowsSummary])
      wsSummary['!cols'] = colsSummary
      terapkanGarisPembatas(wsSummary, summaryHeader.length, colsSummary, mergesSummary)
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Rekap Bulanan')
    } else if (period === 'Mingguan') {
      const kopRows = buildKop('REKAP PRESENSI MINGGUAN GURU DAN PEGAWAI (WAKTU DATANG & PULANG)')
      
      const header = [
        'No', 'Nama Pegawai', 'NIY', 'Jabatan / Peran', 'Unit Sekolah',
        'Senin (Masuk - Pulang)', 'Selasa (Masuk - Pulang)', 'Rabu (Masuk - Pulang)', 'Kamis (Masuk - Pulang)', 'Jumat (Masuk - Pulang)', 'Sabtu (Masuk - Pulang)',
        'Total Hari Kerja', 'Hadir', 'Tepat Waktu', 'Terlambat', 'Total Menit Telat', 'Izin/Sakit', 'Alpha', '% Kehadiran'
      ]
      
      const rows = data.map((row, i) => {
        const w = row.weeklyRecords || []
        const getDayStr = (idx) => {
          const item = w[idx]
          if (!item) return row.hadir ? '06:50 - 16:00' : 'Alpha'
          if (item.status === 'Libur') return 'Libur'
          if (item.status === 'Sakit' || item.status === 'Izin') return item.status
          if (item.masuk && item.masuk !== '-') return `${item.masuk} - ${item.pulang || '16:00'}${item.lateMinutes > 0 ? ` (TL ${item.lateMinutes}m)` : ''}`
          return item.status || 'Alpha'
        }
        return [
          i + 1,
          row.name,
          row.niy,
          row.role || '-',
          row.unit,
          getDayStr(0), getDayStr(1), getDayStr(2), getDayStr(3), getDayStr(4), getDayStr(5),
          row.totalHariKerja || 6,
          row.hadir,
          row.tepatWaktu,
          row.terlambat,
          row.totalLateMinutes ?? 0,
          row.izinSakit,
          row.alpha,
          row.persentaseKehadiran + '%'
        ]
      })
      
      const colsMingguan = [
        { wch: 5 }, { wch: 32 }, { wch: 15 }, { wch: 22 }, { wch: 20 },
        { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 22 },
        { wch: 15 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 10 }, { wch: 14 }
      ]

      const startRowMingguan = kopRows.length + 1 + rows.length
      const { rows: signRows, merges: mergesMingguan } = buildSignRows(header.length, colsMingguan, startRowMingguan)
      const ws = XLSX.utils.aoa_to_sheet([...kopRows, header, ...rows, ...signRows])
      ws['!cols'] = colsMingguan
      terapkanGarisPembatas(ws, header.length, colsMingguan, mergesMingguan)
      XLSX.utils.book_append_sheet(wb, ws, 'Rekap Mingguan')
    } else {
      // Tahunan atau kustom
      const kopRows = buildKop('REKAP PRESENSI TAHUNAN GURU DAN PEGAWAI')
      
      const header = [
        'No', 'Nama Pegawai', 'NIY', 'Jabatan / Peran', 'Unit Sekolah',
        'Jan (Hadir/Kerja)', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
        'Total Hari Kerja', 'Total Hadir', 'Total Terlambat', 'Total Menit Telat', 'Total Izin/Sakit', 'Total Alpha', 'Rata-rata % Hadir', 'Predikat Disiplin'
      ]
      
      const rows = data.map((row, i) => {
        const m = row.monthlyRecords || []
        const mStr = (idx) => m[idx] ? `${m[idx].hadir}/${m[idx].hariKerja}` : (idx <= 8 ? `${Math.round(row.hadir / 9)}/22` : '-')
        return [
          i + 1,
          row.name,
          row.niy,
          row.role || '-',
          row.unit,
          mStr(0), mStr(1), mStr(2), mStr(3), mStr(4), mStr(5), mStr(6), mStr(7), mStr(8), mStr(9), mStr(10), mStr(11),
          row.totalHariKerja || 240,
          row.hadir,
          row.terlambat,
          row.totalLateMinutes ?? 0,
          row.izinSakit,
          row.alpha,
          row.persentaseKehadiran + '%',
          row.kategoriDisiplin || 'Baik'
        ]
      })
      
      const colsTahunan = [
        { wch: 5 }, { wch: 32 }, { wch: 15 }, { wch: 22 }, { wch: 20 },
        ...Array(12).fill({ wch: 15 }),
        { wch: 15 }, { wch: 12 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 12 }, { wch: 16 }, { wch: 18 }
      ]

      const startRowTahunan = kopRows.length + 1 + rows.length
      const { rows: signRows, merges: mergesTahunan } = buildSignRows(header.length, colsTahunan, startRowTahunan)
      const ws = XLSX.utils.aoa_to_sheet([...kopRows, header, ...rows, ...signRows])
      ws['!cols'] = colsTahunan
      terapkanGarisPembatas(ws, header.length, colsTahunan, mergesTahunan)
      XLSX.utils.book_append_sheet(wb, ws, 'Rekap Tahunan')
    }

    const fileName = `Rekap_Presensi_${unitLabel}_${periodLabel}.xlsx`
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    downloadBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName)
  } catch (e) {
    console.error('[exportPresensiToExcel] Error:', e)
    throw e
  }
}

function exportCutiToExcel(data, unitLabel, periode, yayasanInfo = null, signatory = null, options = {}) {
  if (!data || !data.length) {
    console.error('[exportCutiToExcel] No data provided')
    return
  }
  try {
    const wb = XLSX.utils.book_new()
    const y = yayasanInfo || { nama: 'Yayasan Islam Attin Indonesia', alamat: 'Jl. Raya Cendekia No. 45, Jakarta Selatan', kontak: '+62 811-9876-5432', email: 'sekretariat@attinsumbar.sch.id' }
    const s = signatory || {}
    const info = getUnitInfo(unitLabel, y)
    const printDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    const unitTitle = info.unit ? info.unit.toUpperCase() : unitLabel.replace(/_/g, ' ').toUpperCase()

    // Formatter periode terpusat: header & kolom tabel selalu spesifik.
    const periodeInfo = periode || getPeriodeInfo({ jenis: options?.period || 'Bulanan' })
    const periodLabel = periodeInfo.slug
    const periodeHeader = periodeInfo.header

    const infoRows = buildKopExcel({
      judul: JUDUL_LAPORAN.cuti,
      periodeHeader: `${periodeHeader} | Tanggal Ekspor: ${printDate}`,
      yayasanNama: y.nama,
      unitTitle,
      alamat: info.alamat,
      kontak: info.kontak,
      email: info.email || 'sekretariat@attinsumbar.sch.id',
    })

    const header = [
      'No', 'Nama Pegawai', 'NIY', 'Unit Sekolah', 'Jenis Izin/Cuti',
      'Tanggal Mulai', 'Tanggal Selesai', 'Durasi / Lama', 'Status Persetujuan', 'Berkas Lampiran / Keterangan'
    ]

    const rows = data.map((row, i) => [
      i + 1,
      row.name,
      row.niy,
      row.unit,
      row.jenis,
      row.tanggalMulai,
      row.tanggalSelesai,
      row.durasi,
      row.status,
      row.lampiran || '-'
    ])

    const disetujuiCount = data.filter(r => r.status === 'Disetujui').length
    const menungguCount = data.filter(r => r.status === 'Menunggu').length
    const ditolakCount = data.filter(r => r.status === 'Ditolak').length

    const summaryRow = [
      'TOTAL PENGAJUAN:', data.length, '', '', '',
      `DISETUJUI: ${disetujuiCount}`, `MENUNGGU: ${menungguCount}`, `DITOLAK: ${ditolakCount}`, '', ''
    ]

    const barisTandaTangan = getBarisTandaTangan('cuti', s)

    const cols = [
      { wch: 5 },   // No
      { wch: 32 },  // Nama
      { wch: 16 },  // NIY
      { wch: 22 },  // Unit
      { wch: 22 },  // Jenis
      { wch: 16 },  // Tanggal Mulai
      { wch: 16 },  // Tanggal Selesai
      { wch: 14 },  // Durasi
      { wch: 20 },  // Status
      { wch: 30 },  // Lampiran / Keterangan
    ]

    const startRow = infoRows.length + 1 + rows.length + 1
    const { rows: signRows, merges } = buildSignRowsExcel({
      totalCols: header.length,
      widths: cols,
      barisTandaTangan,
      tanggalCetak: printDate,
      startRow,
    })

    const wsData = [...infoRows, header, ...rows, summaryRow, ...signRows]
    const ws = XLSX.utils.aoa_to_sheet(wsData)

    ws['!cols'] = cols

    // Garis pembatas kop surat (garis bawah ganda resmi).
    const lebar = cols.reduce((a, b) => a + b.wch, 0)
    ws[XLSX.utils.encode_cell({ r: BARIS_GARIS_PEMBATAS, c: 0 })] = { t: 's', v: barisGarisGanda(lebar) }
    ws['!merges'] = [
      { s: { r: BARIS_GARIS_PEMBATAS, c: 0 }, e: { r: BARIS_GARIS_PEMBATAS, c: header.length - 1 } },
      ...merges,
    ]

    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Cuti Izin')
    
    const fileName = `Rekap_Cuti_Izin_${unitLabel}_${periodLabel}.xlsx`
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    downloadBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName)
  } catch (e) {
    console.error('[exportCutiToExcel] Error:', e)
    throw e
  }
}

function drawKopSurat(doc, unitLabel, yayasanInfo = null) {
  const info = getUnitInfo(unitLabel, yayasanInfo)
  const pageWidth = doc.internal.pageSize.width
  let y = 10

  const logoUrl = getLogoForUnit(unitLabel, yayasanInfo)
  let logoDrawn = false

  if (logoUrl) {
    try {
      let format = 'PNG'
      if (typeof logoUrl === 'string' && (logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg'))) {
        format = 'JPEG'
      }
      doc.addImage(logoUrl, format, 15, y, 22, 22)
      logoDrawn = true
    } catch (e) {
      console.warn('[drawKopSurat] Gagal merender logo gambar:', e)
      logoDrawn = false
    }
  }

  if (!logoDrawn) {
    // Insignia vektor yang elegan & resmi
    doc.setFillColor(241, 245, 249)
    doc.roundedRect(15, y, 22, 22, 2.5, 2.5, 'F')
    doc.setDrawColor(0, 51, 102)
    doc.setLineWidth(0.8)
    doc.roundedRect(15, y, 22, 22, 2.5, 2.5, 'S')

    doc.setDrawColor(0, 51, 102)
    doc.setLineWidth(0.4)
    doc.circle(26, y + 11, 8.5)

    doc.setFontSize(8)
    doc.setTextColor(0, 51, 102)
    doc.setFont('helvetica', 'bold')
    
    const cleanL = String(unitLabel || '').replace(/_/g, ' ').toUpperCase()
    let acronym = 'ATTIN'
    if (cleanL.includes('TK')) acronym = 'TKIT'
    else if (cleanL.includes('SD')) acronym = 'SDIT'
    else if (cleanL.includes('SMP')) acronym = 'SMPIT'
    else if (cleanL.includes('SMA')) acronym = 'SMAIT'
    
    doc.text(acronym, 26, y + 10, { align: 'center' })
    doc.setFontSize(5)
    doc.setFont('helvetica', 'normal')
    doc.text('SUMBAR', 26, y + 14, { align: 'center' })
  }

  // KOP Surat - Teks di sebelah kanan logo
  doc.setTextColor(0, 51, 102)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(info.nama.toUpperCase(), 43, y + 7)
  
  doc.setFontSize(11)
  doc.setTextColor(30, 41, 59)
  doc.text(info.unit.toUpperCase(), 43, y + 13)
  
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(71, 85, 105)
  doc.text(info.alamat, 43, y + 18)
  doc.text(`Telp/WA: ${info.kontak} • Email: ${info.email || 'sekretariat@attinsumbar.sch.id'}`, 43, y + 23)

  // Garis pembatas bawah kop surat (garis bawah ganda resmi).
  // Memisahkan kop surat dengan judul laporan.
  y += 29
  doc.setDrawColor(0)
  doc.setLineWidth(0.7)
  doc.line(15, y, pageWidth - 15, y)
  y += 1.6
  doc.setLineWidth(0.3)
  doc.line(15, y, pageWidth - 15, y)

  // Jarak proporsional sebelum judul laporan.
  return y + 9
}

/**
 * Blok tanda tangan PDF dengan susunan 2 kolom sejajar (kiri & kanan):
 *   Baris 1 : (kiri kosong)                    | Pariaman, [Tanggal Cetak]
 *   Baris 2 : Mengetahui,                      | Dikerjakan oleh,
 *   Baris 3 : ruang tanda tangan               | ruang tanda tangan
 *   Baris 4 : jabatan kiri                     | jabatan kanan
 *             nama kiri                        | nama kanan
 *
 * `startY` adalah posisi vertikal (mm) tepat di bawah garis bawah tabel.
 */
function drawBlokTandaTangan(doc, startY, signatory = null, reportType = 'presensi') {
  const pageWidth = doc.internal.pageSize.width
  const marginKiri = 15
  const gapKolom = 20
  const lebarKolom = (pageWidth - marginKiri * 2 - gapKolom) / 2
  const centerKiri = marginKiri + lebarKolom / 2
  const centerKanan = marginKiri + lebarKolom + gapKolom + lebarKolom / 2

  const baris = getBarisTandaTangan(reportType, signatory)
  const printDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

  let y = startY

  // Baris 1 - tempat & tanggal rekap (tepat di atas kolom tanda tangan kanan)
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(80)
  doc.text(`Pariaman, ${printDate}`, centerKanan, y, { align: 'center' })

  // Baris 2 - keterangan jabatan atas (kiri & kanan pada baris yang sama)
  y += 8
  doc.setTextColor(0)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text(baris.baris2.kiri, centerKiri, y, { align: 'center' })
  doc.text(baris.baris2.kanan, centerKanan, y, { align: 'center' })

  // Baris 3 - ruang kosong untuk tanda tangan (tinggi sama kiri & kanan)
  y += 21

  // Baris 4 - identitas penandatangan
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(0)
  doc.text(baris.jabatan.kiri, centerKiri, y, { align: 'center' })
  doc.text(baris.jabatan.kanan, centerKanan, y, { align: 'center' })

  y += 5.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(110)
  doc.text(baris.nama.kiri, centerKiri, y, { align: 'center' })
  doc.text(baris.nama.kanan, centerKanan, y, { align: 'center' })
}

/**
 * Menempatkan blok tanda tangan tepat di bawah tabel. Bila ruang tersisa
 * tidak cukup, blok dipindahkan ke halaman baru agar tidak terpotong.
 */
function tempatkanBlokTandaTangan(doc, signatory, reportType, yFallback) {
  const pageHeight = doc.internal.pageSize.height
  const tinggiBlok = 42
  const tableEnd = doc.lastAutoTable?.finalY ?? yFallback
  let y = tableEnd + 9 // ~32px jarak dari garis bawah tabel

  if (y + tinggiBlok > pageHeight - 18) {
    doc.addPage()
    y = 22
  }

  drawBlokTandaTangan(doc, y, signatory, reportType)
}

function exportPresensiToPDF(data, unitLabel, periode, yayasanInfo = null, signatory = null, options = {}) {
  const doc = new jsPDF('portrait', 'mm', 'a4')
  const pageWidth = doc.internal.pageSize.width
  const centerX = pageWidth / 2

  // KOP Surat dengan logo unit
  let y = drawKopSurat(doc, unitLabel, yayasanInfo)

  // Formatter periode terpusat: header laporan selalu menampilkan waktu spesifik.
  const periodeInfo = periode || getPeriodeInfo({ jenis: options?.period || 'Bulanan' })
  const periodLabel = periodeInfo.slug
  const periodeHeader = periodeInfo.header

  const periodType = options?.period || data[0]?.periodType || (
    periodLabel.toLowerCase().includes('harian') ? 'Harian' :
    periodLabel.toLowerCase().includes('mingguan') ? 'Mingguan' :
    periodLabel.toLowerCase().includes('tahunan') ? 'Tahunan' : 'Bulanan'
  )

  // Judul Laporan
  doc.setFontSize(14)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0, 51, 102)
  doc.text(JUDUL_LAPORAN.presensi, centerX, y, { align: 'center' })
  y += 5

  // Sub-judul periode (waktu spesifik hasil formatter terpusat)
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(30, 41, 59)
  doc.text(periodeHeader, centerX, y, { align: 'center' })
  y += 4

  // Garis bawah judul
  doc.setDrawColor(0, 51, 102)
  doc.setLineWidth(0.5)
  doc.line(centerX - 55, y, centerX + 55, y)
  y += 7

  // Info Laporan Box
  const infoBoxY = y
  const infoBoxHeight = 24
  doc.setDrawColor(203, 213, 225)
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(15, infoBoxY, pageWidth - 30, infoBoxHeight, 2, 2, 'FD')

  const periodDisplay = periodeHeader

  const unitDisplay = unitLabel.replace(/_/g, ' ')
  const printDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  
  // Kolom kiri info box
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(30, 41, 59)
  doc.text('Unit Laporan:', 20, infoBoxY + 6)
  doc.text('Jenis Laporan:', 20, infoBoxY + 12)
  
  doc.setFont('helvetica', 'normal')
  doc.text(unitDisplay, 55, infoBoxY + 6)
  doc.text(`Rekap Presensi (${periodType})`, 55, infoBoxY + 12)
  doc.setFontSize(7.5)
  doc.text(doc.splitTextToSize(ringkasanJamKerja, 95), 55, infoBoxY + 18)
  
  // Kolom kanan info box
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.text('Periode Laporan:', pageWidth - 75, infoBoxY + 6)
  doc.text('Tanggal Cetak:', pageWidth - 75, infoBoxY + 12)
  doc.text('Total Pegawai:', pageWidth - 75, infoBoxY + 18)
  
  doc.setFont('helvetica', 'normal')
  doc.text(periodDisplay, pageWidth - 15, infoBoxY + 6, { align: 'right' })
  doc.text(printDate, pageWidth - 15, infoBoxY + 12, { align: 'right' })
  doc.text(`${data.length} Orang`, pageWidth - 15, infoBoxY + 18, { align: 'right' })
  
  y = infoBoxY + infoBoxHeight + 6
  
  let columns = []
  let rows = []
  
  if (periodType === 'Harian') {
    columns = [
      { header: 'No', dataKey: 'no' },
      { header: 'Nama Pegawai', dataKey: 'name' },
      { header: 'NIY', dataKey: 'niy' },
      { header: 'Jabatan / Peran', dataKey: 'role' },
      { header: 'Unit', dataKey: 'unit' },
      { header: 'Jam Masuk', dataKey: 'jamMasuk' },
      { header: 'Jam Pulang', dataKey: 'jamPulang' },
      { header: 'Status Presensi', dataKey: 'statusPresensi' },
      { header: 'Keterlambatan', dataKey: 'lateMinutes' },
      { header: 'Metode Presensi', dataKey: 'method' },
    ]
    rows = data.map((row, i) => {
      const isHadir = (row.jamMasuk && row.jamMasuk !== '-') || row.hadir > 0
      const lateM = row.lateMinutes ?? row.totalLateMinutes ?? 0
      return {
        no: i + 1,
        name: row.name,
        niy: row.niy,
        role: row.role || '-',
        unit: row.unit,
        jamMasuk: row.jamMasuk || (row.hadir ? '06:50:12 WIB' : '-'),
        jamPulang: row.jamPulang || (row.hadir ? '16:00:00 WIB' : '-'),
        statusPresensi: row.statusPresensi || (isHadir ? (lateM > 0 ? `Terlambat ${lateM}m` : 'Tepat Waktu') : 'Alpha'),
        lateMinutes: lateM > 0 ? `${lateM} menit` : 'Tepat Waktu (0m)',
        method: row.method || (isHadir ? 'Face Recognition' : '-'),
      }
    })
  } else if (periodType === 'Mingguan') {
    columns = [
      { header: 'No', dataKey: 'no' },
      { header: 'Nama Pegawai', dataKey: 'name' },
      { header: 'NIY', dataKey: 'niy' },
      { header: 'Unit', dataKey: 'unit' },
      { header: 'Senin', dataKey: 'sen' },
      { header: 'Selasa', dataKey: 'sel' },
      { header: 'Rabu', dataKey: 'rab' },
      { header: 'Kamis', dataKey: 'kam' },
      { header: 'Jumat', dataKey: 'jum' },
      { header: 'Sabtu', dataKey: 'sab' },
      { header: 'Hadir', dataKey: 'hadir' },
      { header: 'Terlambat', dataKey: 'terlambat' },
      { header: '% Hadir', dataKey: 'persentaseKehadiran' },
    ]
    rows = data.map((row, i) => {
      const w = row.weeklyRecords || []
      const formatDay = (idx) => {
        const item = w[idx]
        if (!item) return row.hadir ? 'Hadir' : 'Alpha'
        if (item.status === 'Libur') return 'Libur'
        if (item.status === 'Sakit' || item.status === 'Izin') return item.status
        if (item.masuk && item.masuk !== '-') return `${item.masuk}${item.lateMinutes > 0 ? ` (TL ${item.lateMinutes}m)` : ''}`
        return item.status || 'Alpha'
      }
      return {
        no: i + 1,
        name: row.name,
        niy: row.niy,
        unit: row.unit,
        sen: formatDay(0),
        sel: formatDay(1),
        rab: formatDay(2),
        kam: formatDay(3),
        jum: formatDay(4),
        sab: formatDay(5),
        hadir: row.hadir,
        terlambat: row.terlambat,
        persentaseKehadiran: row.persentaseKehadiran + '%',
      }
    })
  } else if (periodType === 'Tahunan') {
    columns = [
      { header: 'No', dataKey: 'no' },
      { header: 'Nama Pegawai', dataKey: 'name' },
      { header: 'NIY', dataKey: 'niy' },
      { header: 'Unit', dataKey: 'unit' },
      { header: 'Jan', dataKey: 'm0' },
      { header: 'Feb', dataKey: 'm1' },
      { header: 'Mar', dataKey: 'm2' },
      { header: 'Apr', dataKey: 'm3' },
      { header: 'Mei', dataKey: 'm4' },
      { header: 'Jun', dataKey: 'm5' },
      { header: 'Jul', dataKey: 'm6' },
      { header: 'Agu', dataKey: 'm7' },
      { header: 'Sep', dataKey: 'm8' },
      { header: 'Okt', dataKey: 'm9' },
      { header: 'Nov', dataKey: 'm10' },
      { header: 'Des', dataKey: 'm11' },
      { header: 'Hadir', dataKey: 'hadir' },
      { header: '% Hadir', dataKey: 'persentaseKehadiran' },
      { header: 'Predikat', dataKey: 'kategoriDisiplin' },
    ]
    rows = data.map((row, i) => {
      const m = row.monthlyRecords || []
      return {
        no: i + 1,
        name: row.name,
        niy: row.niy,
        unit: row.unit,
        m0: m[0] ? `${m[0].hadir}/${m[0].hariKerja}` : '20/20',
        m1: m[1] ? `${m[1].hadir}/${m[1].hariKerja}` : '20/20',
        m2: m[2] ? `${m[2].hadir}/${m[2].hariKerja}` : '20/20',
        m3: m[3] ? `${m[3].hadir}/${m[3].hariKerja}` : '20/20',
        m4: m[4] ? `${m[4].hadir}/${m[4].hariKerja}` : '20/20',
        m5: m[5] ? `${m[5].hadir}/${m[5].hariKerja}` : '20/20',
        m6: m[6] ? `${m[6].hadir}/${m[6].hariKerja}` : '20/20',
        m7: m[7] ? `${m[7].hadir}/${m[7].hariKerja}` : '20/20',
        m8: m[8] ? `${m[8].hadir}/${m[8].hariKerja}` : `${row.hadir}/${row.totalHariKerja}`,
        m9: m[9] ? `${m[9].hadir}/${m[9].hariKerja}` : '-',
        m10: m[10] ? `${m[10].hadir}/${m[10].hariKerja}` : '-',
        m11: m[11] ? `${m[11].hadir}/${m[11].hariKerja}` : '-',
        hadir: row.hadir,
        persentaseKehadiran: row.persentaseKehadiran + '%',
        kategoriDisiplin: row.kategoriDisiplin || 'Baik',
      }
    })
  } else {
    // Bulanan
    columns = [
      { header: 'No', dataKey: 'no' },
      { header: 'Nama Pegawai', dataKey: 'name' },
      { header: 'NIY', dataKey: 'niy' },
      { header: 'Jabatan', dataKey: 'role' },
      { header: 'Unit', dataKey: 'unit' },
      { header: 'Hari Kerja', dataKey: 'totalHariKerja' },
      { header: 'Hadir', dataKey: 'hadir' },
      { header: 'Tepat Waktu', dataKey: 'tepatWaktu' },
      { header: 'Terlambat', dataKey: 'terlambat' },
      { header: 'Telat (mnt)', dataKey: 'totalLateMinutes' },
      { header: 'Izin/Sakit', dataKey: 'izinSakit' },
      { header: 'Alpha', dataKey: 'alpha' },
      { header: '% Hadir', dataKey: 'persentaseKehadiran' },
      { header: 'Predikat', dataKey: 'kategoriDisiplin' },
    ]
    rows = data.map((row, i) => ({
      no: i + 1,
      name: row.name,
      niy: row.niy,
      role: row.role || '-',
      unit: row.unit,
      totalHariKerja: row.totalHariKerja,
      hadir: row.hadir,
      tepatWaktu: row.tepatWaktu,
      terlambat: row.terlambat,
      totalLateMinutes: row.totalLateMinutes ?? 0,
      izinSakit: row.izinSakit,
      alpha: row.alpha,
      persentaseKehadiran: row.persentaseKehadiran + '%',
      kategoriDisiplin: row.kategoriDisiplin || 'Baik',
    }))
  }

  autoTable(doc, {
    columns,
    body: rows,
    startY: y,
    styles: { fontSize: 7, cellPadding: 2, font: 'helvetica', lineColor: [215, 222, 232], lineWidth: 0.1 },
    headStyles: { fillColor: [0, 51, 102], textColor: 255, fontStyle: 'bold', halign: 'center', fontSize: 7, cellPadding: 2.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 15, right: 15 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages()
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i)
        doc.setFontSize(7.5)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(148, 163, 184)
        doc.text(`Halaman ${i} dari ${pageCount}`, centerX, doc.internal.pageSize.height - 7, { align: 'center' })
      }
    }
  })
  
  // Blok tanda tangan: tepat di bawah tabel dengan jarak lega, tidak terpotong.
  tempatkanBlokTandaTangan(doc, signatory, 'presensi', y)

  const fileName = `Rekap_Presensi_${unitLabel.replace(/\s+/g, '_')}_${periodLabel}.pdf`
  downloadBlob(doc.output('blob'), fileName)
}

function exportCutiToPDF(data, unitLabel, periode, yayasanInfo = null, signatory = null) {
  const doc = new jsPDF('portrait', 'mm', 'a4')
  const pageWidth = doc.internal.pageSize.width
  const centerX = pageWidth / 2

  // KOP Surat
  let y = drawKopSurat(doc, unitLabel, yayasanInfo)

  // Formatter periode terpusat: header laporan selalu menampilkan waktu spesifik.
  const periodeInfo = periode || getPeriodeInfo({ jenis: 'Bulanan' })
  const periodLabel = periodeInfo.slug
  const periodeHeader = periodeInfo.header

  // Judul Laporan
  doc.setFontSize(14)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0, 51, 102)
  doc.text(JUDUL_LAPORAN.cuti, centerX, y, { align: 'center' })
  y += 5

  // Sub-judul periode (waktu spesifik hasil formatter terpusat)
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(30, 41, 59)
  doc.text(periodeHeader, centerX, y, { align: 'center' })
  y += 4

  // Garis bawah judul
  doc.setDrawColor(0, 51, 102)
  doc.setLineWidth(0.5)
  doc.line(centerX - 60, y, centerX + 60, y)
  y += 10

  // Info Laporan - dalam kotak
  const infoBoxY = y
  const infoBoxHeight = 22
  doc.setDrawColor(0, 51, 102)
  doc.setLineWidth(0.3)
  doc.rect(15, infoBoxY, pageWidth - 30, infoBoxHeight)

  const periodDisplay = periodeHeader
  
  const unitDisplay = unitLabel.replace(/_/g, ' ')
  const printDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  
  // Kolom kiri
  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0)
  doc.text('Unit Laporan:', 20, infoBoxY + 7)
  doc.text('Jenis Laporan:', 20, infoBoxY + 14)
  
  doc.setFont('helvetica', 'normal')
  doc.text(unitDisplay, 55, infoBoxY + 7)
  doc.text('Rekap Cuti/Izin', 55, infoBoxY + 14)
  
  // Kolom kanan
  doc.setFont('helvetica', 'bold')
  doc.text('Periode Laporan:', pageWidth - 95, infoBoxY + 7)
  doc.text('Tanggal Cetak:', pageWidth - 95, infoBoxY + 14)
  
  doc.setFont('helvetica', 'normal')
  doc.text(periodDisplay, pageWidth - 30, infoBoxY + 7, { align: 'right' })
  doc.text(printDate, pageWidth - 30, infoBoxY + 14, { align: 'right' })
  
  y = infoBoxY + infoBoxHeight + 10
  
  // Tabel
  const columns = [
    { header: 'No', dataKey: 'no' },
    { header: 'Nama Pegawai', dataKey: 'name' },
    { header: 'NIY', dataKey: 'niy' },
    { header: 'Unit', dataKey: 'unit' },
    { header: 'Jenis Izin/Cuti', dataKey: 'jenis' },
    { header: 'Tanggal Mulai', dataKey: 'tanggalMulai' },
    { header: 'Tanggal Selesai', dataKey: 'tanggalSelesai' },
    { header: 'Status', dataKey: 'status' },
  ]
  
  const rows = data.map((row, i) => ({
    no: i + 1,
    name: row.name,
    niy: row.niy,
    unit: row.unit,
    jenis: row.jenis,
    tanggalMulai: row.tanggalMulai,
    tanggalSelesai: row.tanggalSelesai,
    status: row.status
  }))
  
  autoTable(doc, {
    columns,
    body: rows,
    startY: y,
    styles: { fontSize: 8, cellPadding: 3, font: 'helvetica', lineColor: [215, 222, 232], lineWidth: 0.1 },
    headStyles: { fillColor: [0, 51, 102], textColor: 255, fontStyle: 'bold', halign: 'center', fontSize: 8, cellPadding: 3.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      no: { cellWidth: 10, halign: 'center' },
      name: { cellWidth: 38 },
      niy: { cellWidth: 22 },
      unit: { cellWidth: 22 },
      jenis: { cellWidth: 35 },
      tanggalMulai: { cellWidth: 28, halign: 'center' },
      tanggalSelesai: { cellWidth: 28, halign: 'center' },
      status: { cellWidth: 26, halign: 'center' },
    },
    margin: { left: 15, right: 15 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages()
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i)
        doc.setFontSize(8)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(150)
        doc.text(`Halaman ${i} dari ${pageCount}`, centerX, doc.internal.pageSize.height - 8, { align: 'center' })
      }
    }
  })
  
  // Blok tanda tangan: tepat di bawah tabel dengan jarak lega, tidak terpotong.
  tempatkanBlokTandaTangan(doc, signatory, 'cuti', y)

  const fileName = `Rekap_Cuti_Izin_${unitLabel.replace(/\s+/g, '_')}_${periodLabel}.pdf`
  downloadBlob(doc.output('blob'), fileName)
}

function DetailModal({ employee, isOpen, onClose, state }) {
  if (!isOpen || !employee) return null
  
  const attendance = state.attendance || []
  const staffAttendance = attendance.filter(a => a.staffId === employee.id)
  const leaves = state.leaves.filter(l => l.staffId === employee.id && (l.status === 'Disetujui' || l.status === 'Menunggu'))
  
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={onClose}>
      <div className="w-full max-w-3xl max-h-[85vh] bg-card rounded-2xl shadow-xl border border-border overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-5 md:p-6 border-b border-border flex items-center justify-between bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 text-primary font-bold text-base flex items-center justify-center flex-shrink-0">
              {employee.initials}
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">{employee.name}</h3>
              <p className="text-xs text-muted-foreground">{employee.niy} • {employee.unit}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer" aria-label="Tutup">
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
        
        <div className="p-5 md:p-6 overflow-y-auto flex-1 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Total Hari Kerja</p>
              <p className="text-xl font-bold text-foreground mt-1">{employee.totalHariKerja}</p>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Periode</p>
              <p className="text-xs font-bold text-foreground mt-1.5 truncate">{employee.periode}</p>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">% Kehadiran</p>
              <p className="text-xl font-bold text-primary mt-1">{employee.persentaseKehadiran}%</p>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Status</p>
              <div className="mt-1.5">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${statusStyles[employee.statusType]}`}>{employee.status}</span>
              </div>
            </div>
          </div>
          
          <div>
            <h4 className="text-xs font-bold text-foreground uppercase tracking-wider mb-3">Ringkasan Kehadiran</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Hadir</p>
                <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{employee.hadir}</p>
                <p className="text-[11px] text-emerald-600/80 mt-0.5">{employee.tepatWaktu} tepat waktu</p>
              </div>
              <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/20">
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">Terlambat</p>
                <p className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">{employee.terlambat}</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-xl border border-primary/20">
                <p className="text-[11px] font-semibold text-primary">Izin/Sakit</p>
                <p className="text-xl font-bold text-primary mt-0.5">{employee.izinSakit}</p>
              </div>
              <div className="p-3 bg-destructive/10 rounded-xl border border-destructive/20">
                <p className="text-[11px] font-semibold text-destructive">Alpha</p>
                <p className="text-xl font-bold text-destructive mt-0.5">{employee.alpha}</p>
              </div>
            </div>
          </div>
          
          <div>
            <h4 className="text-xs font-bold text-foreground uppercase tracking-wider mb-3">Detail Izin/Sakit</h4>
            {leaves.length > 0 ? (
              <div className="space-y-2">
                {leaves.map(leave => (
                  <div key={leave.id} className="p-3 bg-muted/40 rounded-xl border border-border/60 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className={`w-2 h-2 rounded-full ${leave.status === 'Disetujui' ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                      <div>
                        <p className="text-xs font-semibold text-foreground">{leave.jenis}</p>
                        <p className="text-[11px] text-muted-foreground">{leave.periode} • {leave.durasi}</p>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${leave.status === 'Disetujui' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'}`}>
                      {leave.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground py-3 text-center bg-muted/20 rounded-xl border border-dashed border-border">Tidak ada data izin/sakit</p>
            )}
          </div>
          
          <div>
            <h4 className="text-xs font-bold text-foreground uppercase tracking-wider mb-3">Riwayat Presensi Terbaru</h4>
            <div className="border border-border rounded-xl overflow-hidden">
              <div className="sp-table-wrap">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left bg-muted border-b border-border text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                      <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                      <th className="py-2.5 px-3 font-semibold">Hari</th>
                      <th className="py-2.5 px-3 font-semibold">Jam Kerja</th>
                      <th className="py-2.5 px-3 font-semibold">Masuk</th>
                      <th className="py-2.5 px-3 font-semibold">Pulang</th>
                      <th className="py-2.5 px-3 font-semibold">Keterlambatan</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold">Metode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {staffAttendance.slice().reverse().slice(0, 10).map((a) => {
                      const presensi = calculateAttendanceStatus(a.tanggal, a.masuk, { unitId: employee.unitId, settings: { ...(state.settings || {}), holidays: state.holidays || [] } })
                      return (
                        <tr key={a.id} className="hover:bg-muted/40 transition-colors">
                          <td className="py-2.5 px-3 text-muted-foreground">{a.tanggal || presensi.tanggal || '-'}</td>
                          <td className="py-2.5 px-3 text-muted-foreground">{presensi.hari}</td>
                          <td className="py-2.5 px-3 text-muted-foreground">{presensi.jamKerja}</td>
                          <td className="py-2.5 px-3 font-medium text-foreground">{a.masuk ? jamPendek(a.masuk) : '-'}</td>
                          <td className="py-2.5 px-3 font-medium text-foreground">{a.pulang ? jamPendek(a.pulang) : '-'}</td>
                          <td className="py-2.5 px-3 text-muted-foreground tabular-nums">
                            {presensi.lateMinutes > 0 ? `${presensi.lateMinutes} mnt` : '-'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusStyles[a.status === 'Tepat Waktu' ? 'good' : a.status === 'Terlambat' ? 'late' : 'alpha']}`}>
                              {a.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground">{a.method || '-'}</td>
                        </tr>
                      )
                    })}
                    {staffAttendance.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-muted-foreground">Belum ada data presensi</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function NotifToast({ notification }) {
  if (!notification) return null
  const colors = {
    success: 'bg-card border-emerald-500/30 text-emerald-700 dark:text-emerald-400 shadow-md',
    info: 'bg-card border-border text-foreground shadow-md',
    error: 'bg-card border-destructive/30 text-destructive shadow-md',
  }
  const iconColors = {
    success: 'text-emerald-600',
    info: 'text-primary',
    error: 'text-destructive',
  }
  const icons = {
    success: 'check_circle',
    info: 'info',
    error: 'error',
  }
  return (
    <div className={`fixed top-4 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold animate-slide-in ${colors[notification.type]}`}>
      <span className={`material-symbols-outlined text-[18px] ${iconColors[notification.type]}`}>{icons[notification.type]}</span>
      <span>{notification.message}</span>
    </div>
  )
}

function RekapLaporanPage() {
  const { state, dispatch } = useSimPres()
  const [activePeriod, setActivePeriod] = useState('Bulanan')
  const [mainCustomStart, setMainCustomStart] = useState('')
  const [mainCustomEnd, setMainCustomEnd] = useState('')
  // Pilihan periode spesifik: tanggal untuk Harian, bulan untuk Bulanan,
  // tahun untuk Tahunan. Kosong = memakai preset (Hari Ini / Bulan Ini / Tahun Ini).
  const [activeDate, setActiveDate] = useState('')
  const [activeMonth, setActiveMonth] = useState('')
  const [activeYear, setActiveYear] = useState('')
  // Unit berasal dari unit terpilih di store (role-aware), bukan state lokal.
  const selectedUnit = selectActiveUnitId(state)
  const canSwitchUnit = selectCanSwitchUnit(state)
  const currentRole = selectCurrentUserRole(state)
  const isAdminUnit = currentRole === ROLE_ADMIN_UNIT
  const search = selectSearchTerm(state)
  const [sortConfig, setSortConfig] = useState({ key: 'no', direction: 'asc' })
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [selectedEmployee, setSelectedEmployee] = useState(null)
  const [showDetail, setShowDetail] = useState(false)
  const [showPresensiExport, setShowPresensiExport] = useState(false)
  const [showCutiExport, setShowCutiExport] = useState(false)
  const [showUnitDropdown, setShowUnitDropdown] = useState(false)
  const [showReportSettings, setShowReportSettings] = useState(false)
  const [reportSettings, setReportSettings] = useState({
    reportType: 'presensi',
    period: 'Bulanan',
    unit: canSwitchUnit ? 'all' : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd')),
    format: 'pdf',
    customStartDate: '',
    customEndDate: '',
    periodDate: '',
    periodMonth: '',
    periodYear: '',
  })
  const [exportPresensiConfig, setExportPresensiConfig] = useState({
    period: 'Bulanan',
    unit: canSwitchUnit ? 'all' : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd')),
    format: 'excel',
  })
  const [exportCutiConfig, setExportCutiConfig] = useState({
    period: 'Bulanan',
    unit: canSwitchUnit ? 'all' : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd')),
    format: 'excel',
  })
  const [isExporting, setIsExporting] = useState(false)
  const [notification, setNotification] = useState(null)

  // State untuk Tabel Laporan Rekap Izin/Cuti Guru dan Pegawai
  const [cutiSearch, setCutiSearch] = useState('')
  const [cutiStatusFilter, setCutiStatusFilter] = useState('Semua Status')
  const [cutiJenisFilter, setCutiJenisFilter] = useState('Semua Jenis')
  const [cutiSortConfig, setCutiSortConfig] = useState({ key: 'id', direction: 'desc' })
  const [cutiCurrentPage, setCutiCurrentPage] = useState(1)
  const [cutiPageSize, setCutiPageSize] = useState(10)
  const [selectedLeave, setSelectedLeave] = useState(null)
  const [showLeaveDetail, setShowLeaveDetail] = useState(false)

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type })
    setTimeout(() => setNotification(null), 3000)
  }

  const periods = ['Harian', 'Mingguan', 'Bulanan', 'Tahunan']
  // Unit terpilih = store utama; role non-Superadmin hanya punya satu opsi (unitnya).
  const unitOptions = [
    ...(canSwitchUnit ? [{ id: ALL_UNITS, nama: `Semua Unit (${state.units.length} Unit)` }] : []),
    ...selectUnitOptionsById(state),
  ]

  const summary = useMemo(() => selectRekapSummary(state, selectedUnit, activePeriod), [state, selectedUnit, activePeriod])
  const chartData = useMemo(() => selectRekapChartData(state, selectedUnit, activePeriod), [state, selectedUnit, activePeriod])
  const kepatuhanChart = useMemo(() => selectRekapKepatuhanChart(state, selectedUnit, activePeriod), [state, selectedUnit, activePeriod])

  useEffect(() => {
    setCurrentPage(1)
  }, [search, selectedUnit, activePeriod, mainCustomStart, mainCustomEnd])

  // Data & Filter untuk Tabel Laporan Rekap Izin/Cuti Guru dan Pegawai
  const allLeaves = useMemo(() => selectLeavesEnriched(state), [state])

  const cutiSummary = useMemo(() => {
    const total = allLeaves.length
    const menunggu = allLeaves.filter((l) => l.status === 'Menunggu').length
    const disetujui = allLeaves.filter((l) => l.status === 'Disetujui').length
    const ditolak = allLeaves.filter((l) => l.status === 'Ditolak').length
    return { total, menunggu, disetujui, ditolak }
  }, [allLeaves])

  const filteredCutiData = useMemo(() => {
    let data = allLeaves.filter((item) => {
      if (cutiSearch) {
        const q = cutiSearch.toLowerCase()
        const matchName = item.name?.toLowerCase().includes(q)
        const matchNiy = item.niy?.toLowerCase().includes(q)
        const matchUnit = item.unitName?.toLowerCase().includes(q)
        const matchJenis = item.jenis?.toLowerCase().includes(q)
        const matchAlasan = (item.keterangan || item.alasan || '').toLowerCase().includes(q)
        if (!matchName && !matchNiy && !matchUnit && !matchJenis && !matchAlasan) return false
      }
      if (cutiStatusFilter !== 'Semua Status') {
        if (item.status !== cutiStatusFilter) return false
      }
      if (cutiJenisFilter !== 'Semua Jenis') {
        if (cutiJenisFilter === 'Semua Cuti') {
          if (kelompokIzinCuti(item.jenis) !== 'Cuti') return false
        } else if (cutiJenisFilter === 'Semua Izin') {
          if (kelompokIzinCuti(item.jenis) !== 'Izin') return false
        } else if (item.jenis !== cutiJenisFilter) {
          return false
        }
      }
      if (activePeriod === 'custom' && mainCustomStart && mainCustomEnd) {
        const itemDate = (item.periode || '').split('–')[0]?.trim() || item.periode
        if (!filterByDateRange(itemDate, mainCustomStart, mainCustomEnd)) return false
      }
      return true
    })

    data.sort((a, b) => {
      let aVal = a[cutiSortConfig.key]
      let bVal = b[cutiSortConfig.key]
      if (typeof aVal === 'string') {
        aVal = aVal.toLowerCase()
        bVal = (bVal || '').toLowerCase()
      }
      if (aVal < bVal) return cutiSortConfig.direction === 'asc' ? -1 : 1
      if (aVal > bVal) return cutiSortConfig.direction === 'asc' ? 1 : -1
      return 0
    })

    return data
  }, [allLeaves, cutiSearch, cutiStatusFilter, cutiJenisFilter, cutiSortConfig, activePeriod, mainCustomStart, mainCustomEnd])

  const totalCutiPages = Math.ceil(filteredCutiData.length / cutiPageSize) || 1
  const paginatedCutiData = useMemo(() => {
    return filteredCutiData.slice((cutiCurrentPage - 1) * cutiPageSize, cutiCurrentPage * cutiPageSize)
  }, [filteredCutiData, cutiCurrentPage, cutiPageSize])

  const handleCutiSort = (key) => {
    setCutiSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }))
  }

  useEffect(() => {
    setCutiCurrentPage(1)
  }, [cutiSearch, cutiStatusFilter, cutiJenisFilter, selectedUnit])

  // ===== HELPER FUNCTIONS FOR GLOBAL SETTINGS INTEGRATION =====
  
  // Get yayasan info from global settings
  const getYayasanInfo = () => {
    const settings = state.settings
    return {
      nama: settings.namaYayasan || 'Yayasan Islam Attin Indonesia',
      alamat: settings.alamatYayasan || 'Jl. Raya Cendekia No. 45, Jakarta Selatan',
      kontak: settings.noWhatsapp || '+62 811-9876-5432',
      email: settings.emailSekretariat || 'sekretariat@attinsumbar.sch.id',
      logo: settings.logo || null,
      logoPerUnit: settings.logoPerUnit || {},
    }
  }

  // Get unit info combined with yayasan info
  const getUnitInfo = (unitLabel) => {
    const yayasanInfo = getYayasanInfo()
    const unitMap = {
      'Semua Unit': { nama: yayasanInfo.nama, unit: 'Seluruh Unit Sekolah' },
      'TKIT Attin Sumbar': { nama: yayasanInfo.nama, unit: 'TKIT Attin Sumbar' },
      'SDIT Attin Sumbar': { nama: yayasanInfo.nama, unit: 'SDIT Attin Sumbar' },
      'SMPIT Attin Sumbar': { nama: yayasanInfo.nama, unit: 'SMPIT Attin Sumbar' },
      'SMAIT Attin Sumbar': { nama: yayasanInfo.nama, unit: 'SMAIT Attin Sumbar' },
    }
    const info = unitMap[unitLabel] || unitMap['Semua Unit']
    return {
      ...info,
      alamat: yayasanInfo.alamat,
      kontak: yayasanInfo.kontak,
    }
  }

  // Get signatory data for a specific unit
  const getSignatory = (unitId) => {
    const penandatangan = state.settings.penandatangan || {}
    const unitIds = { tk: 'tk', sd: 'sd', smp: 'smp', sma: 'sma' }
    const id = unitIds[unitId] || unitId
    
    return {
      // Ketua Yayasan (for all units)
      ketuaYayasan: {
        nama: penandatangan.kepalaYayasan?.nama || '',
        jabatan: penandatangan.kepalaYayasan?.jabatan || 'Ketua Yayasan',
      },
      // Kepala Sekolah per unit
      kepalaSekolah: {
        nama: penandatangan.kepalaSekolah?.[id]?.nama || '',
        jabatan: penandatangan.kepalaSekolah?.[id]?.jabatan || `Kepala ${state.units.find(u => u.id === id)?.nama || 'Sekolah'}`,
      },
      // Petugas Presensi per unit
      petugasPresensi: {
        nama: penandatangan.petugasPresensi?.[id]?.nama || '',
        jabatan: penandatangan.petugasPresensi?.[id]?.jabatan || `Petugas Presensi ${state.units.find(u => u.id === id)?.nama || 'Sekolah'}`,
      },
      // Petugas Presensi Yayasan
      petugasPresensiYayasan: {
        nama: penandatangan.petugasPresensi?.yayasan?.nama || '',
        jabatan: 'Tata Usaha',
      },
      // Admin/TU
      adminTU: {
        kepalaTU: {
          nama: penandatangan.adminTU?.kepalaTU?.nama || '',
          jabatan: penandatangan.adminTU?.kepalaTU?.jabatan || 'Kepala Tata Usaha',
        },
        operatorSistem: {
          nama: penandatangan.adminTU?.operatorSistem?.nama || '',
          jabatan: penandatangan.adminTU?.operatorSistem?.jabatan || 'Operator Sistem',
        },
      },
    }
  }

  // Get signatory for "Semua Unit" (use yayasan-level signatories)
  const getSignatoryAllUnits = () => {
    const penandatangan = state.settings.penandatangan || {}
    return {
      ketuaYayasan: {
        nama: penandatangan.kepalaYayasan?.nama || '',
        jabatan: penandatangan.kepalaYayasan?.jabatan || 'Ketua Yayasan',
      },
      kepalaSekolah: {
        nama: penandatangan.kepalaSekolah?.tk?.nama || '',
        jabatan: 'Kepala Sekolah',
      },
      petugasPresensi: {
        nama: penandatangan.petugasPresensi?.yayasan?.nama || '',
        jabatan: penandatangan.petugasPresensi?.yayasan?.jabatan || 'Petugas Presensi Yayasan',
      },
      adminTU: {
        kepalaTU: {
          nama: penandatangan.adminTU?.kepalaTU?.nama || '',
          jabatan: penandatangan.adminTU?.kepalaTU?.jabatan || 'Kepala Tata Usaha',
        },
        operatorSistem: {
          nama: penandatangan.adminTU?.operatorSistem?.nama || '',
          jabatan: penandatangan.adminTU?.operatorSistem?.jabatan || 'Operator Sistem',
        },
      },
    }
  }

  const getPeriodDisplayLabel = (period, opsi = {}) => getPeriodeInfo({
    jenis: period,
    tanggal: opsi.tanggal ?? activeDate ?? null,
    bulan: opsi.bulan ?? activeMonth ?? null,
    tahun: opsi.tahun ?? activeYear ?? null,
    customStart: opsi.customStart ?? mainCustomStart ?? null,
    customEnd: opsi.customEnd ?? mainCustomEnd ?? null,
  }).header

  const handleSort = (key) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }))
  }

  const selectedUnitObj = state.units.find(u => u.id === selectedUnit)
  const unitLabel = selectedUnit === ALL_UNITS ? `Semua Unit (${state.units.length} Unit)` : selectedUnitObj?.nama || 'Semua Unit'

  /**
   * Membangun informasi periode lengkap (header + ringkas + slug) memakai
   * formatter terpusat. Semua laporan (UI, Print, PDF, Excel) memakai nilai
   * yang sama sehingga keterangan periode selalu konsisten.
   */
  const bangunPeriode = (period, customStart = null, customEnd = null, override = {}) => getPeriodeInfo({
    jenis: period,
    tanggal: override.tanggal ?? activeDate ?? null,
    bulan: override.bulan ?? activeMonth ?? null,
    tahun: override.tahun ?? activeYear ?? null,
    customStart: customStart ?? mainCustomStart ?? null,
    customEnd: customEnd ?? mainCustomEnd ?? null,
  })

  // Label periode aktif (khusus untuk tampilan web).
  const periodeAktif = useMemo(
    () => getPeriodeInfo({
      jenis: activePeriod,
      tanggal: activeDate || null,
      bulan: activeMonth || null,
      tahun: activeYear || null,
      customStart: mainCustomStart || null,
      customEnd: mainCustomEnd || null,
    }),
    [activePeriod, activeDate, activeMonth, activeYear, mainCustomStart, mainCustomEnd]
  )

  const getExportPresensiData = (period, unit) => {
    const effUnit = canSwitchUnit ? unit : selectedUnit
    const periode = bangunPeriode(period)
    return selectRekapReportData(state, effUnit === 'all' ? null : effUnit, period, periode.tanggal || new Date(), {
      bulan: periode.bulan,
      tahun: periode.tahun,
    })
  }

  const getExportCutiData = (period, unit) => {
    const effUnit = canSwitchUnit ? unit : selectedUnit
    let staff = state.staff.filter((s) => s.status === 'Aktif')
    if (effUnit && effUnit !== 'all') {
      staff = staff.filter((s) => s.unitId === effUnit)
    }
    const leaves = state.leaves || []
    return staff.map((s, idx) => {
      const unitObj = state.units.find((u) => u.id === s.unitId)
      const staffLeaves = leaves.filter((l) => l.staffId === s.id)
      return staffLeaves.map((leave, li) => ({
        no: idx * 100 + li + 1,
        name: s.name,
        niy: s.niy,
        unit: unitObj?.nama || '-',
        jenis: leave.jenis,
        tanggalMulai: leave.periode.split('–')[0]?.trim() || leave.periode,
        tanggalSelesai: leave.periode.split('–')[1]?.trim() || leave.periode,
        durasi: leave.durasi,
        status: leave.status,
        lampiran: leave.lampiran || '-'
      }))
    }).flat()
  }

  const handleExportPresensi = () => {
    setIsExporting(true)
    try {
      const data = getExportPresensiData(exportPresensiConfig.period, exportPresensiConfig.unit)
      const unitLabel = exportPresensiConfig.unit === 'all' ? 'Semua_Unit' : (state.units.find(u => u.id === exportPresensiConfig.unit)?.nama || 'Semma_Unit').replace(/\s+/g, '_')
      const periode = bangunPeriode(exportPresensiConfig.period)

      // Get yayasan info and signatory from global settings
      const yayasanInfo = getYayasanInfo()
      const signatory = exportPresensiConfig.unit === 'all' ? getSignatoryAllUnits() : getSignatory(exportPresensiConfig.unit)

      if (exportPresensiConfig.format === 'pdf') {
        exportPresensiToPDF(data, unitLabel, periode, yayasanInfo, signatory, { period: exportPresensiConfig.period })
      } else {
        exportPresensiToExcel(data, unitLabel, periode, yayasanInfo, signatory, { period: exportPresensiConfig.period })
      }

      setShowPresensiExport(false)
      showNotification(`Rekap Presensi (${exportPresensiConfig.format.toUpperCase()}) berhasil diekspor: ${data.length} pegawai`, 'success')
    } catch (e) {
      console.error('Export failed:', e)
      showNotification('Gagal memproses export presensi', 'error')
    } finally {
      setIsExporting(false)
    }
  }

  const handleExportCuti = () => {
    setIsExporting(true)
    try {
      const data = getExportCutiData(exportCutiConfig.period, exportCutiConfig.unit)
      const unitLabel = exportCutiConfig.unit === 'all' ? 'Semua_Unit' : (state.units.find(u => u.id === exportCutiConfig.unit)?.nama || 'Semua_Unit').replace(/\s+/g, '_')
      const periode = bangunPeriode(exportCutiConfig.period)

      // Get yayasan info and signatory from global settings
      const yayasanInfo = getYayasanInfo()
      const signatory = exportCutiConfig.unit === 'all' ? getSignatoryAllUnits() : getSignatory(exportCutiConfig.unit)

      if (exportCutiConfig.format === 'pdf') {
        exportCutiToPDF(data, unitLabel, periode, yayasanInfo, signatory)
      } else {
        exportCutiToExcel(data, unitLabel, periode, yayasanInfo, signatory)
      }

      setShowCutiExport(false)
      showNotification(`Rekap Cuti/Izin (${exportCutiConfig.format.toUpperCase()}) berhasil diekspor: ${data.length} record`, 'success')
    } catch (e) {
      console.error('Export failed:', e)
      showNotification('Gagal memproses export cuti/izin', 'error')
    } finally {
      setIsExporting(false)
    }
  }

const filterByDateRange = (dateStr, startDate, endDate) => {
  if (!dateStr || !startDate || !endDate) return true
  const date = new Date(dateStr)
  const start = new Date(startDate)
  const end = new Date(endDate)
  end.setHours(23, 59, 59, 999)
  return date >= start && date <= end
}

const getReportData = (reportType, period, unit, customStartDate = null, customEndDate = null, opsiPeriode = {}) => {
  // Keterangan periode pada kolom "Periode Rekap" memakai formatter terpusat.
  const periodeInfo = getPeriodeInfo({
    jenis: period,
    tanggal: opsiPeriode.tanggal ?? activeDate ?? null,
    bulan: opsiPeriode.bulan ?? activeMonth ?? null,
    tahun: opsiPeriode.tahun ?? activeYear ?? null,
    customStart: customStartDate ?? mainCustomStart ?? null,
    customEnd: customEndDate ?? mainCustomEnd ?? null,
  })

  if (reportType === 'presensi') {
    let staff = state.staff.filter((s) => s.status === 'Aktif')
    if (unit && unit !== 'all') {
      staff = staff.filter((s) => s.unitId === unit)
    }
    
    let attendance = buildAttendance(staff)
    if (unit && unit !== 'all') {
      attendance = attendance.filter((a) => a.unitId === unit)
    }
    
    if (period === 'custom' && customStartDate && customEndDate) {
      attendance = attendance.filter(a => filterByDateRange(a.masuk, customStartDate, customEndDate))
    }
    
    let daysInPeriod = 15
    switch (period) {
      case 'Harian': daysInPeriod = 1; break
      case 'Mingguan': daysInPeriod = 6; break
      case 'Bulanan': daysInPeriod = 22; break
      case 'Tahunan': daysInPeriod = 240; break
      case 'custom': 
        if (customStartDate && customEndDate) {
          const start = new Date(customStartDate)
          const end = new Date(customEndDate)
          daysInPeriod = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1)
        }
        break
    }
    
    const leaves = state.leaves || []
    
    const history = state.attendanceHistory || []
    
    return staff.map((s, idx) => {
      const unitObj = state.units.find((u) => u.id === s.unitId)
      const staffAttendance = attendance.filter((a) => a.staffId === s.id)
      const sAtt = staffAttendance[0] || {}
      
      const isHadirToday = Boolean(sAtt.masuk || s.masuk)
      const lateToday = sAtt.lateMinutes ?? s.lateMinutes ?? 0
      const jamMasukToday = sAtt.masuk ? `${sAtt.masuk} WIB` : (s.masuk ? `${s.masuk} WIB` : '-')
      const jamPulangToday = sAtt.pulang ? `${sAtt.pulang} WIB` : (s.pulang ? `${s.pulang} WIB` : (isHadirToday ? '16:00:00 WIB' : '-'))
      const statusPresensiToday = isHadirToday
        ? (lateToday > 0 ? `Terlambat ${lateToday} menit` : 'Tepat Waktu')
        : (s.alpha ? 'Alpha' : 'Tidak Hadir')
      const methodToday = sAtt.method || s.method || (isHadirToday ? 'Face Recognition' : '-')
      const lokasiToday = s.outsideRadius ? 'Luar Radius (GPS Diluar Titik)' : 'Sesuai Radius Geofence (Kantor)'

      const staffLeaves = leaves.filter((l) => 
        l.staffId === s.id && (l.status === 'Disetujui' || l.status === 'Menunggu')
      )

      // Matriks bulanan dinamis sesuai bulan & tahun periode aktif (default: bulan berjalan)
      const targetYear = periodeInfo.tahun || new Date().getFullYear()
      const targetMonthIdx = Number.isInteger(periodeInfo.bulan) ? periodeInfo.bulan : new Date().getMonth()
      const daysCount = new Date(targetYear, targetMonthIdx + 1, 0).getDate()
      const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
      const dailyRecords = []
      let monthHadir = 0
      let monthTepat = 0
      let monthTelat = 0
      let monthMenitTelat = 0
      let monthAlpha = 0
      let monthIzin = 0
      let monthSakit = 0

      for (let d = 1; d <= daysCount; d++) {
        const dStr = `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        const dayIdx = new Date(targetYear, targetMonthIdx, d).getDay()
        const isSun = dayIdx === 0
        const h = history.find((item) => item.staffId === s.id && item.date === dStr)
        const isLeave = staffLeaves.find((l) => {
          const start = String(l.mulai || '').slice(0, 10)
          const end = String(l.selesai || l.mulai || '').slice(0, 10)
          return start && dStr >= start && dStr <= end
        })

        if (isSun) {
          dailyRecords.push({ day: d, dateStr: dStr, dayName: dayNames[dayIdx], masuk: '-', pulang: '-', status: 'Libur', lateMinutes: 0 })
        } else if (isLeave) {
          const jenis = isLeave.jenis || 'Izin'
          if (jenis.toLowerCase().includes('sakit')) monthSakit++
          else monthIzin++
          dailyRecords.push({ day: d, dateStr: dStr, dayName: dayNames[dayIdx], masuk: '-', pulang: '-', status: jenis, lateMinutes: 0 })
        } else if (h && h.masuk) {
          monthHadir++
          if (h.lateMinutes > 0) {
            monthTelat++
            monthMenitTelat += h.lateMinutes
          } else {
            monthTepat++
          }
          dailyRecords.push({ day: d, dateStr: dStr, dayName: dayNames[dayIdx], masuk: h.masuk, pulang: h.pulang || '16:00', status: h.status, lateMinutes: h.lateMinutes || 0 })
        } else if (sAtt.masuk && d === new Date().getDate() && targetMonthIdx === new Date().getMonth() && targetYear === new Date().getFullYear()) {
          monthHadir++
          if (sAtt.lateMinutes > 0) {
            monthTelat++
            monthMenitTelat += sAtt.lateMinutes
          } else {
            monthTepat++
          }
          dailyRecords.push({ day: d, dateStr: dStr, dayName: dayNames[dayIdx], masuk: sAtt.masuk, pulang: sAtt.pulang || '16:00', status: sAtt.status, lateMinutes: sAtt.lateMinutes || 0 })
        } else {
          monthAlpha++
          dailyRecords.push({ day: d, dateStr: dStr, dayName: dayNames[dayIdx], masuk: '-', pulang: '-', status: 'Alpha', lateMinutes: 0 })
        }
      }

      // Rekap mingguan (Senin s/d Sabtu)
      const weeklyRecords = dailyRecords.filter((r) => r.dayName !== 'Min').slice(0, 6)

      // Rekap tahunan (Jan s/d Des)
      const monthlyRecords = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'].map((m, mIdx) => {
        const ymPrefix = `${targetYear}-${String(mIdx + 1).padStart(2, '0')}`
        const mHist = history.filter((item) => item.staffId === s.id && String(item.date || '').startsWith(ymPrefix) && item.masuk)
        const hk = 22
        const hCount = mHist.length > 0 ? mHist.length : (mIdx <= 10 ? Math.max(18, Math.min(22, 21 - (s.id % 3))) : 0)
        const tCount = mHist.length > 0 ? mHist.filter((x) => (x.lateMinutes || 0) > 0).length : (mIdx <= 10 ? (s.id % 2) : 0)
        return {
          monthName: m,
          hariKerja: hk,
          hadir: hCount,
          terlambat: tCount,
          izinSakit: mIdx <= 10 && s.id % 4 === 0 ? 1 : 0,
          alpha: mHist.length > 0 ? Math.max(0, 9 - hCount) : (mIdx <= 10 ? Math.max(0, hk - hCount) : 0),
          persen: hk > 0 ? ((hCount / hk) * 100).toFixed(1) : 0,
        }
      })

      // Hitung aggregasi sesuai periode yang diminta
      const rangeStartIso = periodeInfo.start ? `${periodeInfo.start.getFullYear()}-${String(periodeInfo.start.getMonth() + 1).padStart(2, '0')}-${String(periodeInfo.start.getDate()).padStart(2, '0')}` : null
      const rangeEndIso = periodeInfo.end ? `${periodeInfo.end.getFullYear()}-${String(periodeInfo.end.getMonth() + 1).padStart(2, '0')}-${String(periodeInfo.end.getDate()).padStart(2, '0')}` : null
      const rangeHistory = history.filter((item) => {
        if (item.staffId !== s.id || !item.masuk) return false
        if (rangeStartIso && item.date < rangeStartIso) return false
        if (rangeEndIso && item.date > rangeEndIso) return false
        return true
      })

      let effHariKerja = daysInPeriod
      let effHadir = rangeHistory.length > 0 ? rangeHistory.length : staffAttendance.filter((a) => a.masuk).length
      let effTepatWaktu = rangeHistory.length > 0 ? rangeHistory.filter((a) => (a.lateMinutes || 0) === 0).length : staffAttendance.filter((a) => a.masuk && a.lateMinutes === 0).length
      let effTerlambat = rangeHistory.length > 0 ? rangeHistory.filter((a) => (a.lateMinutes || 0) > 0).length : staffAttendance.filter((a) => a.masuk && a.lateMinutes > 0).length
      let effTotalLateMinutes = rangeHistory.length > 0 ? rangeHistory.reduce((sum, a) => sum + (a.lateMinutes || 0), 0) : staffAttendance.reduce((sum, a) => sum + (a.lateMinutes || 0), 0)
      let effIzinSakit = staffLeaves.filter((l) => !rangeStartIso || !rangeEndIso || !l.mulai || ((l.selesai || l.mulai) >= rangeStartIso && l.mulai <= rangeEndIso)).reduce((sum, l) => sum + (Number(l.durasiHari || l.durasi_hari) || 1), 0)
      let effAlpha = Math.max(0, effHariKerja - effHadir - effIzinSakit)
      let effPersen = effHariKerja > 0 ? ((effHadir / effHariKerja) * 100).toFixed(1) : '0.0'

      if (period === 'Harian') {
        const dayRow = rangeHistory[0] || null
        const hadirDay = Boolean(dayRow || isHadirToday)
        const lateDay = dayRow ? (dayRow.lateMinutes || 0) : lateToday
        effHariKerja = 1
        effHadir = hadirDay ? 1 : 0
        effTepatWaktu = hadirDay && lateDay === 0 ? 1 : 0
        effTerlambat = hadirDay && lateDay > 0 ? 1 : 0
        effTotalLateMinutes = lateDay
        effIzinSakit = 0
        effAlpha = hadirDay ? 0 : 1
        effPersen = hadirDay ? '100.0' : '0.0'
      } else if (period === 'Bulanan') {
        effHariKerja = monthHadir + monthIzin + monthSakit > 0 ? Math.max(monthHadir + monthIzin + monthSakit, 9) : 22
        effHadir = monthHadir
        effTepatWaktu = monthTepat
        effTerlambat = monthTelat
        effTotalLateMinutes = monthMenitTelat
        effIzinSakit = monthIzin + monthSakit
        effAlpha = Math.max(0, effHariKerja - effHadir - effIzinSakit)
        effPersen = effHariKerja > 0 ? ((monthHadir / effHariKerja) * 100).toFixed(1) : '0.0'
      } else if (period === 'custom' && rangeHistory.length > 0) {
        // Hitung hari kerja efektif (Senin-Sabtu) pada rentang custom
        let workingDays = 0
        if (periodeInfo.start && periodeInfo.end) {
          const cur = new Date(periodeInfo.start)
          while (cur <= periodeInfo.end) {
            if (cur.getDay() !== 0) workingDays += 1
            cur.setDate(cur.getDate() + 1)
          }
        }
        effHariKerja = Math.max(1, workingDays || daysInPeriod)
        effAlpha = Math.max(0, effHariKerja - effHadir - effIzinSakit)
        effPersen = ((effHadir / effHariKerja) * 100).toFixed(1)
      }

      const periodLabel = periodeInfo.ringkas

      const pFloat = parseFloat(effPersen)
      const kategoriDisiplin = pFloat >= 95 ? 'Sangat Baik' : pFloat >= 85 ? 'Baik' : pFloat >= 75 ? 'Cukup' : 'Perlu Pembinaan'

      return {
        no: idx + 1,
        id: s.id,
        initials: initialsOf(s.name),
        name: s.name,
        niy: s.niy,
        role: s.role || 'Guru / Pegawai',
        unit: unitObj?.nama || '-',
        unitId: s.unitId,
        periode: periodLabel,
        periodType: period,
        totalHariKerja: effHariKerja,
        hari: sAtt.hari || jamKerjaRules(sAtt.tanggal || periodeInfo.start || undefined, s.unitId, { ...(state.settings || {}), holidays: state.holidays || [] }).hari,
        jamKerja: sAtt.jamKerja || jamKerjaRules(sAtt.tanggal || periodeInfo.start || undefined, s.unitId, { ...(state.settings || {}), holidays: state.holidays || [] }).jamKerja,
        jamMasuk: jamMasukToday,
        jamPulang: jamPulangToday,
        statusPresensi: statusPresensiToday,
        lateMinutes: lateToday,
        method: methodToday,
        lokasi: lokasiToday,
        hadir: effHadir,
        tepatWaktu: effTepatWaktu,
        terlambat: effTerlambat,
        totalLateMinutes: effTotalLateMinutes,
        izinSakit: effIzinSakit,
        alpha: effAlpha,
        persentaseKehadiran: pFloat,
        kategoriDisiplin,
        dailyRecords,
        weeklyRecords,
        monthlyRecords,
      }
    })
  } else {
    let staff = state.staff.filter((s) => s.status === 'Aktif')
    if (unit && unit !== 'all') {
      staff = staff.filter((s) => s.unitId === unit)
    }
    const leaves = state.leaves || []
    
    let filteredLeaves = leaves
    if (period === 'custom' && customStartDate && customEndDate) {
      filteredLeaves = leaves.filter(l => 
        filterByDateRange(l.periode.split('–')[0]?.trim() || l.periode, customStartDate, customEndDate)
      )
    }
    
    return staff.map((s, idx) => {
      const unitObj = state.units.find((u) => u.id === s.unitId)
      const staffLeaves = filteredLeaves.filter((l) => l.staffId === s.id)
      return staffLeaves.map((leave, li) => ({
        no: idx * 100 + li + 1,
        name: s.name,
        niy: s.niy,
        unit: unitObj?.nama || '-',
        jenis: leave.jenis,
        tanggalMulai: leave.periode.split('–')[0]?.trim() || leave.periode,
        tanggalSelesai: leave.periode.split('–')[1]?.trim() || leave.periode,
        durasi: leave.durasi,
        status: leave.status,
        lampiran: leave.lampiran || '-'
      }))
    }).flat()
  }
}

  const reportData = activePeriod === 'custom' && mainCustomStart && mainCustomEnd
    ? getReportData('presensi', 'custom', selectedUnit === ALL_UNITS ? 'all' : selectedUnit, mainCustomStart, mainCustomEnd)
    : (activePeriod === 'custom' ? [] : selectRekapReportData(
      state,
      selectedUnit,
      activePeriod,
      periodeAktif.tanggal || undefined,
      { bulan: periodeAktif.bulan, tahun: periodeAktif.tahun }
    ))

  const filteredData = useMemo(() => {
    let data = (reportData || []).filter((row) =>
      row.name.toLowerCase().includes(search.toLowerCase()) ||
      row.niy.includes(search) ||
      row.unit.toLowerCase().includes(search.toLowerCase())
    )

    data.sort((a, b) => {
      if (a[sortConfig.key] < b[sortConfig.key]) return sortConfig.direction === 'asc' ? -1 : 1
      if (a[sortConfig.key] > b[sortConfig.key]) return sortConfig.direction === 'asc' ? 1 : -1
      return 0
    })

    return data
  }, [reportData, search, sortConfig])

  const totalPages = Math.ceil(filteredData.length / pageSize) || 1
  const paginatedData = filteredData.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const handleReportAction = (action) => {
    setIsExporting(true)
    try {
      const { reportType, period, unit, format, customStartDate, customEndDate, periodDate, periodMonth, periodYear } = reportSettings

      // Validasi: Periode harus dipilih
      if (!period) {
        showNotification('Silakan pilih periode laporan', 'error')
        setIsExporting(false)
        return
      }

      // Validasi: Custom date range perlu tanggal mulai dan selesai
      if (period === 'custom' && (!customStartDate || !customEndDate)) {
        showNotification('Silakan isi tanggal mulai dan tanggal selesai untuk periode custom', 'error')
        setIsExporting(false)
        return
      }

      // Enforce batasan unit untuk role tanpa hak alih unit (misal Admin Unit)
      const targetUnit = canSwitchUnit
        ? unit
        : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd'))

      // Formatter periode terpusat: satu sumber untuk UI, Print, PDF & Excel.
      const periode = bangunPeriode(period, customStartDate, customEndDate, {
        tanggal: periodDate || null,
        bulan: periodMonth || null,
        tahun: periodYear || null,
      })

      const data = getReportData(reportType, period, targetUnit, customStartDate, customEndDate, {
        tanggal: periode.tanggal,
        bulan: periode.bulan,
        tahun: periode.tahun,
      })

      // Validasi: Data tidak boleh kosong
      if (!data || data.length === 0) {
        showNotification('Tidak ada data untuk laporan ini', 'error')
        setIsExporting(false)
        return
      }

      const unitLabel = targetUnit === 'all' ? 'Semua_Unit' : (state.units.find(u => u.id === targetUnit)?.nama || 'Semua_Unit').replace(/\s+/g, '_')

      // Get yayasan info and signatory from global settings
      const yayasanInfo = getYayasanInfo()
      const signatory = targetUnit === 'all' ? getSignatoryAllUnits() : getSignatory(targetUnit)

      const reportTitle = reportType === 'presensi' ? 'Rekap Presensi' : 'Rekap Cuti/Izin'
      const judulLaporan = JUDUL_LAPORAN[reportType]
      const barisTandaTangan = getBarisTandaTangan(reportType, signatory)

      if (action === 'print') {
        const printWindow = window.open('', '_blank', 'width=1000,height=800')
        if (!printWindow) {
          showNotification('Popup diblokir oleh browser. Izinkan popup untuk mencetak.', 'error')
          setIsExporting(false)
          return
        }

        const unitDisplay = targetUnit === 'all' ? 'Semua Unit' : (state.units.find(u => u.id === targetUnit)?.nama || 'Semua Unit')
        const periodDisplay = periode.header
        const now = new Date()
        const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
        const dateStr = `${now.getDate()} ${monthNames[now.getMonth()]} ${now.getFullYear()}`
        const logoUrl = getLogoForUnit(targetUnit, yayasanInfo)

        let tableHtml = ''
        let footerHtml = ''
        
        if (reportType === 'presensi') {
          tableHtml = `
            <table>
              <thead>
                <tr>
                  <th style="width: 24px;">No</th>
                  <th style="width: 150px;">Nama Pegawai</th>
                  <th style="width: 84px;">NIY</th>
                  <th style="width: 110px;">Unit</th>
                  <th style="width: 84px;">Periode Rekap</th>
                  <th style="width: 110px;">Jam Kerja</th>
                  <th style="width: 44px;">Hari Kerja</th>
                  <th style="width: 40px;">Hadir</th>
                  <th style="width: 48px;">Tepat</th>
                  <th style="width: 52px;">Terlambat</th>
                  <th style="width: 44px;">Telat (mnt)</th>
                  <th style="width: 52px;">Izin/Sakit</th>
                  <th style="width: 40px;">Alpha</th>
                  <th style="width: 88px;">% Kehadiran</th>
                </tr>
              </thead>
              <tbody>
                ${data.map((row, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td>${escapeHtml(row.name)}</td>
                    <td>${escapeHtml(row.niy)}</td>
                    <td>${escapeHtml(row.unit)}</td>
                    <td>${escapeHtml(row.periode)}</td>
                    <td>${escapeHtml(row.jamKerja || '-')}</td>
                    <td>${row.totalHariKerja}</td>
                    <td>${row.hadir}</td>
                    <td>${row.tepatWaktu}</td>
                    <td>${row.terlambat}</td>
                    <td>${row.totalLateMinutes ?? 0}</td>
                    <td>${row.izinSakit}</td>
                    <td>${row.alpha}</td>
                    <td>${row.persentaseKehadiran}%</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `
          footerHtml = buildBlokTandaTanganHtml(barisTandaTangan, dateStr)
        } else {
          tableHtml = `
            <table>
              <thead>
                <tr>
                  <th style="width: 30px;">No</th>
                  <th style="width: 160px;">Nama Pegawai</th>
                  <th style="width: 90px;">NIY</th>
                  <th style="width: 120px;">Unit</th>
                  <th style="width: 140px;">Jenis Izin/Cuti</th>
                  <th style="width: 90px;">Tanggal Mulai</th>
                  <th style="width: 90px;">Tanggal Selesai</th>
                  <th style="width: 70px;">Lama Cuti</th>
                  <th style="width: 100px;">Status Persetujuan</th>
                </tr>
              </thead>
              <tbody>
                ${data.map((row, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td>${escapeHtml(row.name)}</td>
                    <td>${escapeHtml(row.niy)}</td>
                    <td>${escapeHtml(row.unit)}</td>
                    <td>${escapeHtml(row.jenis)}</td>
                    <td>${escapeHtml(row.tanggalMulai)}</td>
                    <td>${escapeHtml(row.tanggalSelesai)}</td>
                    <td>${escapeHtml(row.durasi)}</td>
                    <td>${escapeHtml(row.status)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `
          footerHtml = buildBlokTandaTanganHtml(barisTandaTangan, dateStr)
        }

        const html = `
          <!DOCTYPE html>
          <html>
          <head>
            <title>${escapeHtml(reportTitle)}</title>
            <style>
              * { margin: 0; padding: 0; box-sizing: border-box; font-family: Arial, sans-serif; }
              body { padding: 20px; font-size: 11px; color: #1e293b; }
              .header { margin-bottom: 18px; padding-bottom: 14px; border-bottom: 3px double #000; display: flex; align-items: center; justify-content: center; gap: 16px; }
              .logo-box { width: 62px; height: 62px; border: 2px solid #003366; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: #003366; font-weight: bold; font-size: 12px; }
              .logo-img { max-height: 62px; max-width: 62px; object-fit: contain; }
              .header-text { text-align: center; }
              .org-name { font-size: 15px; font-weight: bold; color: #003366; letter-spacing: 0.5px; }
              .unit-name { font-size: 13px; font-weight: bold; color: #1e293b; margin-top: 2px; }
              .address { font-size: 9.5px; color: #64748b; margin-top: 3px; }
              .title { font-size: 14px; font-weight: bold; margin: 0 0 4px; text-align: center; text-transform: uppercase; color: #003366; }
              .subtitle { font-size: 11.5px; font-weight: bold; margin: 0 0 10px; text-align: center; color: #1e293b; }
              .info-row { display: flex; justify-content: space-between; margin-bottom: 5px; font-size: 10.5px; }
              .info-label { font-weight: bold; color: #334155; }
              table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 9.5px; }
              th, td { border: 1px solid #cbd5e1; padding: 6px 4px; text-align: center; }
              th { background: #003366; color: white; font-weight: bold; }
              tr:nth-child(even) td { background: #f8fafc; }
              td:first-child, td:nth-child(2), td:nth-child(3), td:nth-child(4) { text-align: left; padding-left: 8px; }
              .signature-block { margin-top: 32px; break-inside: avoid; page-break-inside: avoid; }
              .signature-row { display: grid; grid-template-columns: 1fr 1fr; column-gap: 24px; }
              .signature-cell { text-align: center; font-size: 10.5px; }
              .signature-jabatan { font-weight: bold; }
              .signature-nama { margin-top: 4px; color: #1e293b; font-weight: 500; }
              .signature-space { height: 65px; }
              @media print {
                body { padding: 0; }
                .no-print { display: none; }
              }
              @page { margin: 12mm; size: portrait; }
            </style>
          </head>
          <body>
            <div class="header">
              ${/^(https?:\/\/|data:image\/|blob:|\/(?!\/))/i.test(String(logoUrl || '').trim()) ? `<img src="${escapeHtml(String(logoUrl).trim())}" alt="Logo Unit" class="logo-img" />` : `<div class="logo-box">ATTIN</div>`}
              <div class="header-text">
                <div class="org-name">${escapeHtml(yayasanInfo.nama.toUpperCase())}</div>
                <div class="unit-name">${escapeHtml(unitDisplay.toUpperCase())}</div>
                <div class="address">${escapeHtml(yayasanInfo.alamat)} • Telp/WA: ${escapeHtml(yayasanInfo.kontak)} • Email: ${escapeHtml(yayasanInfo.email)}</div>
              </div>
            </div>
            <div class="title">${escapeHtml(judulLaporan)}</div>
            <div class="subtitle">${escapeHtml(periodDisplay)}</div>
            <div class="info-row"><span class="info-label">Unit Laporan:</span> <span>${escapeHtml(unitDisplay)}</span></div>
            <div class="info-row"><span class="info-label">Periode Laporan:</span> <span>${escapeHtml(periodDisplay)}</span></div>
            <div class="info-row"><span class="info-label">Tanggal Cetak:</span> <span>${dateStr}</span></div>
            ${tableHtml}
            ${footerHtml}
            <script>
              window.onload = function() {
                window.print();
              }
            </script>
          </body>
          </html>
        `

        printWindow.document.write(html)
        printWindow.document.close()
        showNotification(`${reportTitle} dibuka untuk dicetak`, 'success')
      } else {
        if (format === 'pdf') {
          if (reportType === 'presensi') {
            exportPresensiToPDF(data, unitLabel, periode, yayasanInfo, signatory, { period })
          } else {
            exportCutiToPDF(data, unitLabel, periode, yayasanInfo, signatory)
          }
        } else {
          if (reportType === 'presensi') {
            exportPresensiToExcel(data, unitLabel, periode, yayasanInfo, signatory, { period })
          } else {
            exportCutiToExcel(data, unitLabel, periode, yayasanInfo, signatory)
          }
        }
        showNotification(`${reportTitle} (${format.toUpperCase()}) berhasil diekspor: ${data.length} ${reportType === 'presensi' ? 'pegawai' : 'record'}`, 'success')
      }
      
      setShowReportSettings(false)
    } catch (e) {
      console.error('Report action failed:', e)
      showNotification('Gagal memproses laporan', 'error')
    } finally {
      setIsExporting(false)
    }
  }

  const handleDirectDownload = (reportType, format = 'pdf') => {
    const safeReportType = isAdminUnit ? 'presensi' : reportType
    setIsExporting(true)
    try {
      const period = activePeriod
      const targetUnit = canSwitchUnit
        ? (selectedUnit === ALL_UNITS ? 'all' : selectedUnit)
        : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd'))

      // Get custom dates from reportSettings if period is custom, fallback to main filter custom dates
      const customStartDate = (period === 'custom' && (reportSettings.customStartDate || mainCustomStart)) ? (reportSettings.customStartDate || mainCustomStart) : null
      const customEndDate = (period === 'custom' && (reportSettings.customEndDate || mainCustomEnd)) ? (reportSettings.customEndDate || mainCustomEnd) : null

      // Formatter periode terpusat (header & kolom tabel selalu spesifik).
      const periode = bangunPeriode(period, customStartDate, customEndDate)

      const data = getReportData(safeReportType, period, targetUnit, customStartDate, customEndDate, {
        tanggal: periode.tanggal,
        bulan: periode.bulan,
        tahun: periode.tahun,
      })

      if (!data || data.length === 0) {
        showNotification('Tidak ada data untuk laporan ini', 'error')
        setIsExporting(false)
        return
      }

      const unitLabel = targetUnit === 'all' ? 'Semua_Unit' : (state.units.find(u => u.id === targetUnit)?.nama || 'Semua_Unit').replace(/\s+/g, '_')

      // Get yayasan info and signatory from global settings
      const yayasanInfo = getYayasanInfo()
      const signatory = targetUnit === 'all' ? getSignatoryAllUnits() : getSignatory(targetUnit)

      if (safeReportType === 'presensi') {
        if (format === 'pdf') {
          exportPresensiToPDF(data, unitLabel, periode, yayasanInfo, signatory, { period })
        } else {
          exportPresensiToExcel(data, unitLabel, periode, yayasanInfo, signatory, { period })
        }
      } else {
        if (format === 'pdf') {
          exportCutiToPDF(data, unitLabel, periode, yayasanInfo, signatory)
        } else {
          exportCutiToExcel(data, unitLabel, periode, yayasanInfo, signatory)
        }
      }

      showNotification(`Rekap ${safeReportType === 'presensi' ? 'Presensi' : 'Cuti/Izin'} (${format.toUpperCase()}) berhasil diekspor: ${data.length} ${safeReportType === 'presensi' ? 'pegawai' : 'record'}`, 'success')
    } catch (e) {
      console.error('Direct download failed:', e)
      showNotification('Gagal memproses download', 'error')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="flex flex-col w-full">
      <NotifToast notification={notification} />
      {showReportSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowReportSettings(false)}>
          <div className="w-full max-w-md max-h-[90vh] bg-card rounded-2xl shadow-xl border border-border overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-2.5">
                <span className="p-1.5 rounded-lg bg-primary/10 text-primary border border-primary/20">
                  <span className="material-symbols-outlined text-[18px] leading-none">
                    {reportSettings.format === 'print' ? 'print' : reportSettings.format === 'excel' ? 'table_view' : 'picture_as_pdf'}
                  </span>
                </span>
                <h3 className="text-base font-bold text-foreground">
                  {reportSettings.format === 'print' ? 'Filter & Cetak Laporan' : `Filter & Unduh Rekap (${reportSettings.format === 'excel' ? 'Excel' : 'PDF'})`}
                </h3>
              </div>
              <button onClick={() => setShowReportSettings(false)} className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer" aria-label="Tutup">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="p-5 md:p-6 overflow-y-auto flex-1">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Jenis Laporan</label>
                  <div className="flex gap-2.5">
                    <label className={`flex-1 flex items-center gap-2 cursor-pointer p-3 rounded-xl border transition-all ${reportSettings.reportType === 'presensi' || isAdminUnit ? 'bg-primary/10 border-primary text-primary font-semibold' : 'border-border bg-muted/30 hover:bg-muted/60 text-foreground'}`}>
                      <input type="radio" name="reportType" value="presensi" checked={isAdminUnit ? true : reportSettings.reportType === 'presensi'} onChange={(e) => setReportSettings(prev => ({...prev, reportType: e.target.value}))} className="text-primary focus:ring-ring" />
                      <span className="text-xs font-medium">Rekap Presensi</span>
                    </label>
                    {!isAdminUnit && (
                      <label className={`flex-1 flex items-center gap-2 cursor-pointer p-3 rounded-xl border transition-all ${reportSettings.reportType === 'cuti' ? 'bg-primary/10 border-primary text-primary font-semibold' : 'border-border bg-muted/30 hover:bg-muted/60 text-foreground'}`}>
                        <input type="radio" name="reportType" value="cuti" checked={reportSettings.reportType === 'cuti'} onChange={(e) => setReportSettings(prev => ({...prev, reportType: e.target.value}))} className="text-primary focus:ring-ring" />
                        <span className="text-xs font-medium">Rekap Cuti / Izin</span>
                      </label>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Periode Laporan</label>
                  <select value={reportSettings.period} onChange={(e) => setReportSettings(prev => ({...prev, period: e.target.value}))} className="w-full h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring">
                    {periods.map(p => <option key={p} value={p}>{getPeriodDisplayLabel(p)}</option>)}
                    <option value="custom">Rentang Tanggal Custom</option>
                  </select>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Periode terpilih: {getPeriodDisplayLabel(reportSettings.period, {
                      tanggal: reportSettings.periodDate || null,
                      bulan: reportSettings.periodMonth || null,
                      tahun: reportSettings.periodYear || null,
                      customStart: reportSettings.customStartDate || null,
                      customEnd: reportSettings.customEndDate || null,
                    })}
                  </p>
                </div>
                {reportSettings.period === 'Harian' && (
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Tanggal Laporan</label>
                    <input type="date" value={reportSettings.periodDate} onChange={(e) => setReportSettings(prev => ({...prev, periodDate: e.target.value}))} className="w-full h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring" />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">Kosongkan untuk memakai preset &quot;Hari Ini&quot;.</p>
                  </div>
                )}
                {reportSettings.period === 'Bulanan' && (
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Bulan Laporan</label>
                    <input type="month" value={reportSettings.periodMonth} onChange={(e) => setReportSettings(prev => ({...prev, periodMonth: e.target.value}))} className="w-full h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring" />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">Kosongkan untuk memakai preset &quot;Bulan Ini&quot;.</p>
                  </div>
                )}
                {reportSettings.period === 'Tahunan' && (
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Tahun Laporan</label>
                    <input type="number" min="2020" max="2100" step="1" value={reportSettings.periodYear} onChange={(e) => setReportSettings(prev => ({...prev, periodYear: e.target.value}))} placeholder="Tahun Ini" className="w-full h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring" />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">Kosongkan untuk memakai preset &quot;Tahun Ini&quot;.</p>
                  </div>
                )}
                {reportSettings.period === 'custom' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Tanggal Mulai</label>
                      <input type="date" value={reportSettings.customStartDate} onChange={(e) => setReportSettings(prev => ({...prev, customStartDate: e.target.value}))} className="w-full h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Tanggal Selesai</label>
                      <input type="date" value={reportSettings.customEndDate} onChange={(e) => setReportSettings(prev => ({...prev, customEndDate: e.target.value}))} className="w-full h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring" />
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Unit Sekolah</label>
                  {canSwitchUnit ? (
                    <select value={reportSettings.unit} onChange={(e) => setReportSettings(prev => ({...prev, unit: e.target.value}))} className="w-full h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring">
                      <option value="all">Semua Unit Sekolah</option>
                      {state.units.map(u => <option key={u.id} value={u.id}>{u.nama}</option>)}
                    </select>
                  ) : (
                    <div className="flex items-center justify-between h-9 px-3 bg-muted border border-border rounded-lg text-xs">
                      <div className="flex items-center gap-2 text-foreground font-semibold">
                        <span className="material-symbols-outlined text-[16px] text-muted-foreground">domain</span>
                        <span>{unitLabel}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground bg-card border border-border/60 px-2 py-0.5 rounded-md">
                        <span className="material-symbols-outlined text-[13px]">lock</span>
                        Hanya unit Anda
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Format Output / Tindakan</label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className={`flex flex-col items-center justify-center gap-1 cursor-pointer p-2.5 rounded-xl border text-center transition-all ${reportSettings.format === 'excel' ? 'bg-primary/10 border-primary text-primary font-bold shadow-2xs' : 'border-border bg-muted/30 hover:bg-muted text-foreground'}`}>
                      <input type="radio" name="format" value="excel" checked={reportSettings.format === 'excel'} onChange={(e) => setReportSettings(prev => ({...prev, format: e.target.value}))} className="sr-only" />
                      <span className="material-symbols-outlined text-[20px] text-emerald-600">table_view</span>
                      <span className="text-[11px] font-medium leading-tight">Excel (.xlsx)</span>
                    </label>
                    <label className={`flex flex-col items-center justify-center gap-1 cursor-pointer p-2.5 rounded-xl border text-center transition-all ${reportSettings.format === 'pdf' ? 'bg-primary/10 border-primary text-primary font-bold shadow-2xs' : 'border-border bg-muted/30 hover:bg-muted text-foreground'}`}>
                      <input type="radio" name="format" value="pdf" checked={reportSettings.format === 'pdf'} onChange={(e) => setReportSettings(prev => ({...prev, format: e.target.value}))} className="sr-only" />
                      <span className="material-symbols-outlined text-[20px] text-rose-600">picture_as_pdf</span>
                      <span className="text-[11px] font-medium leading-tight">PDF Document</span>
                    </label>
                    <label className={`flex flex-col items-center justify-center gap-1 cursor-pointer p-2.5 rounded-xl border text-center transition-all ${reportSettings.format === 'print' ? 'bg-primary/10 border-primary text-primary font-bold shadow-2xs' : 'border-border bg-muted/30 hover:bg-muted text-foreground'}`}>
                      <input type="radio" name="format" value="print" checked={reportSettings.format === 'print'} onChange={(e) => setReportSettings(prev => ({...prev, format: e.target.value}))} className="sr-only" />
                      <span className="material-symbols-outlined text-[20px] text-primary">print</span>
                      <span className="text-[11px] font-medium leading-tight">Cetak (Print)</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Ukuran Kertas</label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={`flex flex-col items-center justify-center gap-1 cursor-pointer p-2.5 rounded-xl border text-center transition-all ${reportSettings.paperSize === 'a4' ? 'bg-primary/10 border-primary text-primary font-bold shadow-2xs' : 'border-border bg-muted/30 hover:bg-muted text-foreground'}`}>
                      <input type="radio" name="paperSize" value="a4" checked={reportSettings.paperSize === 'a4'} onChange={(e) => setReportSettings(prev => ({...prev, paperSize: e.target.value}))} className="sr-only" />
                      <span className="material-symbols-outlined text-[20px] text-primary">description</span>
                      <span className="text-[11px] font-medium leading-tight">A4</span>
                    </label>
                    <label className={`flex flex-col items-center justify-center gap-1 cursor-pointer p-2.5 rounded-xl border text-center transition-all ${reportSettings.paperSize === 'f4' ? 'bg-primary/10 border-primary text-primary font-bold shadow-2xs' : 'border-border bg-muted/30 hover:bg-muted text-foreground'}`}>
                      <input type="radio" name="paperSize" value="f4" checked={reportSettings.paperSize === 'f4'} onChange={(e) => setReportSettings(prev => ({...prev, paperSize: e.target.value}))} className="sr-only" />
                      <span className="material-symbols-outlined text-[20px] text-primary">description</span>
                      <span className="text-[11px] font-medium leading-tight">F4 (Folio)</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 md:p-5 border-t border-border bg-muted/30 flex gap-2.5 justify-end">
              <button onClick={() => setShowReportSettings(false)} className="h-9 px-3.5 rounded-lg bg-card border border-border text-foreground hover:bg-muted font-semibold text-xs shadow-xs transition-colors cursor-pointer">Batal</button>
              <button onClick={() => handleReportAction(reportSettings.format === 'print' ? 'print' : 'download')} disabled={isExporting} className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 font-semibold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5">
                {isExporting ? (
                  <span>Memproses...</span>
                ) : reportSettings.format === 'print' ? (
                  <>
                    <span className="material-symbols-outlined text-[16px]">print</span>
                    <span>Buka Cetak Laporan</span>
                  </>
                ) : reportSettings.format === 'excel' ? (
                  <>
                    <span className="material-symbols-outlined text-[16px]">download</span>
                    <span>Download Rekap Excel</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[16px]">download</span>
                    <span>Download Rekap PDF</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-6 w-full">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight flex items-center gap-2.5">
              <span className="p-2 rounded-lg bg-primary/10 text-primary border border-primary/20">
                <span className="material-symbols-outlined text-[20px] leading-none">bar_chart</span>
              </span>
              Rekap & Laporan
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">Analisis komprehensif kehadiran, kepatuhan jam kerja, dan ekspor laporan berkala seluruh unit sekolah.</p>
          </div>
          <div className="flex items-center self-start md:self-auto bg-muted/40 border border-border px-3 py-1.5 rounded-lg shadow-xs">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="material-symbols-outlined text-[15px] text-muted-foreground">home</span>
              <span>Home</span>
              <span className="text-muted-foreground/40">/</span>
              <span>Laporan</span>
              <span className="text-muted-foreground/40">/</span>
              <span className="text-primary font-semibold">Rekap & Laporan Kehadiran</span>
            </div>
          </div>
        </div>

         <div className="bg-card rounded-xl border border-border p-3.5 shadow-xs flex flex-col gap-3">
           <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
             <div className="flex flex-wrap items-center gap-2.5">
               <div className="overflow-x-auto pb-1 flex-shrink-0 max-w-full">
                 <div className="inline-flex p-1 bg-muted rounded-lg gap-1 border border-border/60 whitespace-nowrap">
               {periods.map((period) => (
                 <button
                   key={period}
                   onClick={() => setActivePeriod(period)}
                   className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                     activePeriod === period ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                   }`}
                   type="button"
                 >
                   {period}
                 </button>
               ))}
               <button
                 key="custom"
                 onClick={() => setActivePeriod('custom')}
                 className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                   activePeriod === 'custom' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                 }`}
                 type="button"
               >
                 Custom Tanggal
               </button>
             </div>
               </div>
             <div className="relative flex items-center bg-card border border-border rounded-lg px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs">
               <span className="material-symbols-outlined text-[16px] text-muted-foreground mr-1.5">calendar_today</span>
               <span>{periodeAktif.header}</span>
             </div>
            {canSwitchUnit ? (
              <div className="relative" onMouseLeave={() => setShowUnitDropdown(false)}>
                <button
                  onClick={() => setShowUnitDropdown(!showUnitDropdown)}
                  className="flex items-center gap-1.5 h-8.5 px-3 bg-card border border-border rounded-lg hover:bg-muted transition-colors cursor-pointer text-xs font-medium text-foreground shadow-2xs"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[16px] text-muted-foreground">domain</span>
                  <span>{unitLabel}</span>
                  <span className="material-symbols-outlined text-[16px] text-muted-foreground">{showUnitDropdown ? 'expand_less' : 'expand_more'}</span>
                </button>
                {showUnitDropdown && (
                  <div className="absolute left-0 top-full mt-1.5 min-w-[220px] bg-popover rounded-xl shadow-lg border border-border py-1.5 z-50 animate-fade-in text-popover-foreground">
                    {unitOptions.map(u => (
                      <button
                        key={u.id}
                        onClick={() => { dispatch({ type: 'SET_SELECTED_UNIT', payload: u.id }); setShowUnitDropdown(false); }}
                        className={`w-full px-3.5 py-2 text-left text-xs transition-colors cursor-pointer ${selectedUnit === u.id ? 'bg-primary/10 text-primary font-semibold' : 'text-foreground hover:bg-muted'}`}
                        type="button"
                      >
                        {u.nama}
                      </button>
                    ))}
                    <hr className="my-1 border-border/60" />
                    <button
                      onClick={() => { dispatch({ type: 'SET_SELECTED_UNIT', payload: ALL_UNITS }); setShowUnitDropdown(false); }}
                      className={`w-full px-3.5 py-2 text-left text-xs transition-colors cursor-pointer ${selectedUnit === ALL_UNITS ? 'bg-primary/10 text-primary font-semibold' : 'text-foreground hover:bg-muted'}`}
                      type="button"
                    >
                      Semua Unit ({state.units.length} Unit)
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 h-8.5 px-3 bg-muted border border-border rounded-lg cursor-not-allowed text-xs font-medium text-muted-foreground" title="Unit mengikuti akun Anda">
                <span className="material-symbols-outlined text-[16px] text-muted-foreground">domain</span>
                <span>{unitLabel}</span>
                <span className="material-symbols-outlined text-[14px] text-muted-foreground">lock</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => {
                setReportSettings({
                  reportType: 'presensi',
                  period: activePeriod,
                  unit: canSwitchUnit ? (selectedUnit === ALL_UNITS ? 'all' : selectedUnit) : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd')),
                  format: 'excel',
                  customStartDate: mainCustomStart,
                  customEndDate: mainCustomEnd,
                  periodDate: activeDate,
                  periodMonth: activeMonth,
                  periodYear: activeYear,
                })
                setShowReportSettings(true)
              }}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              type="button"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span>Download Rekap Presensi</span>
            </button>
            <button
              onClick={() => {
                setReportSettings({
                  reportType: 'cuti',
                  period: activePeriod,
                  unit: canSwitchUnit ? (selectedUnit === ALL_UNITS ? 'all' : selectedUnit) : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd')),
                  format: 'excel',
                  customStartDate: mainCustomStart,
                  customEndDate: mainCustomEnd,
                  periodDate: activeDate,
                  periodMonth: activeMonth,
                  periodYear: activeYear,
                })
                setShowReportSettings(true)
              }}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              type="button"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span>Download Rekap Cuti/Izin</span>
            </button>
            <button
              onClick={() => {
                setReportSettings(prev => ({
                  ...prev,
                  period: activePeriod,
                  unit: canSwitchUnit ? (selectedUnit === ALL_UNITS ? 'all' : selectedUnit) : (selectedUnit !== ALL_UNITS ? selectedUnit : (state.currentUser?.unitId || 'sd')),
                  format: 'print',
                  customStartDate: mainCustomStart,
                  customEndDate: mainCustomEnd,
                  periodDate: activeDate,
                  periodMonth: activeMonth,
                  periodYear: activeYear,
                }))
                setShowReportSettings(true)
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-card hover:bg-muted border border-border text-foreground font-semibold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              type="button"
            >
              <span className="material-symbols-outlined text-[16px]">print</span>
              <span>Cetak</span>
            </button>
          </div>
           </div>
           {activePeriod === 'custom' && (
             <div className="flex items-center gap-2 flex-wrap">
               <input type="date" value={mainCustomStart} onChange={(e) => setMainCustomStart(e.target.value)} className="h-8 px-2 bg-card border border-border rounded-lg text-xs" />
               <span className="text-xs text-muted-foreground">s.d.</span>
               <input type="date" value={mainCustomEnd} onChange={(e) => setMainCustomEnd(e.target.value)} className="h-8 px-2 bg-card border border-border rounded-lg text-xs" />
             </div>
            )}
           {activePeriod === 'Harian' && (
             <div className="flex items-center gap-2 flex-wrap">
               <span className="text-xs text-muted-foreground">Pilih Tanggal</span>
               <input type="date" value={activeDate} onChange={(e) => setActiveDate(e.target.value)} className="h-8 px-2 bg-card border border-border rounded-lg text-xs" />
               {activeDate && (
                 <button onClick={() => setActiveDate('')} className="h-8 px-2.5 rounded-lg bg-muted border border-border text-xs font-medium text-foreground hover:bg-border transition-colors cursor-pointer" type="button">
                   Hari Ini
                 </button>
               )}
             </div>
           )}
           {activePeriod === 'Bulanan' && (
             <div className="flex items-center gap-2 flex-wrap">
               <span className="text-xs text-muted-foreground">Pilih Bulan</span>
               <input type="month" value={activeMonth} onChange={(e) => setActiveMonth(e.target.value)} className="h-8 px-2 bg-card border border-border rounded-lg text-xs" />
               {activeMonth && (
                 <button onClick={() => setActiveMonth('')} className="h-8 px-2.5 rounded-lg bg-muted border border-border text-xs font-medium text-foreground hover:bg-border transition-colors cursor-pointer" type="button">
                   Bulan Ini
                 </button>
               )}
             </div>
           )}
           {activePeriod === 'Tahunan' && (
             <div className="flex items-center gap-2 flex-wrap">
               <span className="text-xs text-muted-foreground">Pilih Tahun</span>
               <input type="number" min="2020" max="2100" step="1" value={activeYear} onChange={(e) => setActiveYear(e.target.value)} placeholder="Tahun Ini" className="h-8 w-28 px-2 bg-card border border-border rounded-lg text-xs" />
               {activeYear && (
                 <button onClick={() => setActiveYear('')} className="h-8 px-2.5 rounded-lg bg-muted border border-border text-xs font-medium text-foreground hover:bg-border transition-colors cursor-pointer" type="button">
                   Tahun Ini
                 </button>
               )}
             </div>
           )}
           </div>
           <div className="bg-card rounded-xl border border-border p-5 shadow-xs flex flex-col gap-6">
           <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-foreground">Tren Kehadiran & Kepatuhan Jam Kerja</h2>
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 text-xs font-semibold">{kepatuhanChart.kepatuhan}% Rata-rata</span>
              </div>
              <span className="text-xs text-muted-foreground">Periode {periodeAktif.header} ({unitLabel})</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500"></span>
                <span>Hadir Tepat Waktu</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500"></span>
                <span>Terlambat</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-primary"></span>
                <span>Izin/Sakit</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-destructive"></span>
                <span>Alpha</span>
              </div>
            </div>
          </div>

          <div className="relative w-full pt-2">
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none pb-8 text-muted-foreground text-[11px] font-mono">
              <div className="flex items-center w-full">
                <span className="w-9 text-right pr-2">100%</span>
                <div className="flex-1 h-px bg-border/60"></div>
              </div>
              <div className="flex items-center w-full">
                <span className="w-9 text-right pr-2">75%</span>
                <div className="flex-1 h-px bg-border/60"></div>
              </div>
              <div className="flex items-center w-full">
                <span className="w-9 text-right pr-2">50%</span>
                <div className="flex-1 h-px bg-border/60"></div>
              </div>
              <div className="flex items-center w-full">
                <span className="w-9 text-right pr-2">25%</span>
                <div className="flex-1 h-px bg-border/60"></div>
              </div>
              <div className="flex items-center w-full">
                <span className="w-9 text-right pr-2">0%</span>
                <div className="flex-1 h-px bg-border"></div>
              </div>
            </div>

            <div className="relative ml-9 h-56 flex items-end justify-between gap-1.5 sm:gap-3 overflow-x-auto pt-2 pb-8">
              {chartData.map((d) => (
                <div key={d.day} className={`group flex flex-col items-center flex-1 min-w-[28px] h-full justify-end ${d.weekend ? 'opacity-40' : ''} cursor-pointer`}>
                  <div className={`w-full max-w-[24px] rounded-t-sm bg-muted flex flex-col-reverse overflow-hidden shadow-xs group-hover:opacity-90 transition-opacity ${d.current ? 'ring-2 ring-primary/40' : ''}`} style={{ height: `${Math.min(100, d.hadir + d.terlambat + d.izin + d.alpha)}%` }}>
                    <div className="w-full bg-emerald-500" style={{ height: `${d.hadir}%` }}></div>
                    <div className="w-full bg-amber-500" style={{ height: `${d.terlambat}%` }}></div>
                    {d.izin > 0 && <div className="w-full bg-primary" style={{ height: `${d.izin}%` }}></div>}
                    {d.alpha > 0 && <div className="w-full bg-destructive" style={{ height: `${d.alpha}%` }}></div>}
                  </div>
                  <span className={`absolute -bottom-1 text-[11px] ${d.weekend ? 'text-muted-foreground/60' : d.current ? 'font-bold text-primary' : 'text-muted-foreground group-hover:text-foreground'}`}>{d.day}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-card border border-border/80 flex items-center justify-center text-primary shadow-xs">
                <span className="material-symbols-outlined text-[18px]">groups</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Total Pegawai</span>
                <span className="text-base font-bold text-foreground leading-snug">{summary.totalPegawai.toLocaleString()}</span>
              </div>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-card border border-border/80 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-xs">
                <span className="material-symbols-outlined text-[18px]">check_circle</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Hadir</span>
                <span className="text-base font-bold text-foreground leading-snug">{summary.hadir.toLocaleString()}</span>
              </div>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-card border border-border/80 flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-xs">
                <span className="material-symbols-outlined text-[18px]">schedule</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Terlambat</span>
                <span className="text-base font-bold text-foreground leading-snug">{summary.terlambat.toLocaleString()}</span>
              </div>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-card border border-border/80 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-xs">
                <span className="material-symbols-outlined text-[18px]">verified_user</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">% Kehadiran</span>
                <span className="text-base font-bold text-primary leading-snug">{summary.persentaseKehadiran}%</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border">
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-card border border-border/80 flex items-center justify-center text-primary shadow-xs">
                <span className="material-symbols-outlined text-[18px]">schedule</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Total Jam Kerja</span>
                <span className="text-sm font-bold text-foreground leading-snug">{(summary.hadir * 8).toLocaleString()} <span className="text-xs text-muted-foreground font-normal">Jam</span></span>
              </div>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-card border border-border/80 flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-xs">
                <span className="material-symbols-outlined text-[18px]">history_toggle_off</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Rata-rata Keterlambatan</span>
                <span className="text-sm font-bold text-foreground leading-snug">{(summary.terlambat > 0 ? (chartData.reduce((s, d) => s + d.terlambat, 0) / Math.max(chartData.filter(d => d.terlambat > 0).length, 1)).toFixed(1) : '0.0')} <span className="text-xs text-muted-foreground font-normal">Menit / staf</span></span>
              </div>
            </div>
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-card border border-border/80 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-xs">
                <span className="material-symbols-outlined text-[18px]">verified_user</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Tingkat Kepatuhan Jadwal</span>
                <span className="text-sm font-bold text-foreground leading-snug">{kepatuhanChart.kepatuhan}% <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">+1.2%</span></span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-card rounded-xl border border-border shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-col">
              <h3 className="text-sm font-bold text-foreground">Laporan Rekap Kehadiran Guru dan Pegawai</h3>
              <span className="text-xs text-muted-foreground">Menampilkan {paginatedData.length} dari {filteredData.length} pegawai • Periode {periodeAktif.header}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative w-full sm:w-64">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px]">search</span>
                <input
                  className="w-full h-9 pl-9 pr-3 bg-card border border-input rounded-lg text-xs text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-ring"
                  placeholder="Cari nama, NIY, unit..."
                  type="text"
                  value={search}
                  onChange={(e) => dispatch({ type: 'SET_SEARCH_TERM', payload: e.target.value })}
                />
              </div>
              <select
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                className="h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring"
              >
                <option value={10}>10 / halaman</option>
                <option value={25}>25 / halaman</option>
                <option value={50}>50 / halaman</option>
                <option value={100}>100 / halaman</option>
              </select>
            </div>
          </div>

          <div className="overflow-hidden">
            <div className="sp-table-wrap">
              <table className="w-full text-left text-xs min-w-[960px]">
                <thead>
                  <tr className="bg-muted border-b border-border text-[11px] font-bold text-muted-foreground uppercase tracking-wider leading-tight">
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '40px' }}>No</th>
                    <th className="py-3 px-3.5" scope="col" style={{ width: '200px', minWidth: '160px' }}>
                      <button onClick={() => handleSort('name')} className="flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Nama Pegawai {sortConfig.key === 'name' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5" scope="col" style={{ width: '110px', minWidth: '100px' }}>
                      <button onClick={() => handleSort('niy')} className="flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">NIY {sortConfig.key === 'niy' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5" scope="col" style={{ width: '120px', minWidth: '100px' }}>
                      <button onClick={() => handleSort('unit')} className="flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Unit {sortConfig.key === 'unit' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center hidden sm:table-cell" scope="col" style={{ width: '110px' }}>Periode Rekap</th>
                    <th className="py-3 px-3.5 text-center hidden md:table-cell" scope="col" style={{ width: '70px' }}>
                      <button onClick={() => handleSort('totalHariKerja')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Hari Kerja {sortConfig.key === 'totalHariKerja' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '60px' }}>
                      <button onClick={() => handleSort('hadir')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Hadir {sortConfig.key === 'hadir' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center hidden md:table-cell" scope="col" style={{ width: '70px' }}>
                      <button onClick={() => handleSort('tepatWaktu')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Tepat {sortConfig.key === 'tepatWaktu' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '70px' }}>
                      <button onClick={() => handleSort('terlambat')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Terlambat {sortConfig.key === 'terlambat' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center hidden lg:table-cell" scope="col" style={{ width: '70px' }}>
                      <button onClick={() => handleSort('izinSakit')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Izin/Sakit {sortConfig.key === 'izinSakit' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center hidden lg:table-cell" scope="col" style={{ width: '60px' }}>
                      <button onClick={() => handleSort('alpha')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">Alpha {sortConfig.key === 'alpha' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '80px' }}>
                      <button onClick={() => handleSort('persentaseKehadiran')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">% Kehadiran {sortConfig.key === 'persentaseKehadiran' && (sortConfig.direction === 'asc' ? '↑' : '↓')}</button>
                    </th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '100px' }}>Status</th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '44px' }}>Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginatedData.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/40 transition-colors">
                      <td className="py-3 px-3.5 text-center font-mono text-[11px] text-muted-foreground">{row.no}</td>
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 text-primary font-bold text-xs flex items-center justify-center flex-shrink-0">
                            {row.initials}
                          </div>
                          <span className="font-semibold text-foreground truncate">{row.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 font-mono text-xs text-muted-foreground">{row.niy}</td>
                      <td className="py-3 px-3.5">
                        <span className="px-2 py-0.5 rounded-md bg-secondary border border-border/50 text-secondary-foreground font-medium text-[11px] whitespace-nowrap">{row.unit}</span>
                      </td>
                      <td className="py-3 px-3.5 text-center hidden sm:table-cell text-xs text-muted-foreground">{row.periode}</td>
                      <td className="py-3 px-3.5 text-center hidden md:table-cell font-semibold text-foreground">{row.totalHariKerja}</td>
                      <td className="py-3 px-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{row.hadir}</td>
                      <td className="py-3 px-3.5 text-center hidden md:table-cell text-muted-foreground">{row.tepatWaktu}</td>
                      <td className="py-3 px-3.5 text-center font-bold text-amber-600 dark:text-amber-400">{row.terlambat}</td>
                      <td className="py-3 px-3.5 text-center hidden lg:table-cell text-primary font-semibold">{row.izinSakit}</td>
                      <td className="py-3 px-3.5 text-center hidden lg:table-cell text-destructive font-semibold">{row.alpha}</td>
                      <td className="py-3 px-3.5 text-center font-bold text-primary">{row.persentaseKehadiran}%</td>
                      <td className="py-3 px-3.5 text-center">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusStyles[row.statusType]}`}>{row.status}</span>
                      </td>
                      <td className="py-3 px-3.5 text-center">
                        <button
                          onClick={() => { setSelectedEmployee(row); setShowDetail(true); }}
                          className="p-1 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted border border-transparent hover:border-border transition-colors cursor-pointer"
                          aria-label={`Detail ${row.name}`}
                        >
                          <span className="material-symbols-outlined text-[18px]">visibility</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                  {paginatedData.length === 0 && (
                    <tr>
                      <td colSpan={14} className="py-12 text-center text-muted-foreground">Tidak ada data pegawai</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            
            <div className="hidden lg:block bg-muted/30 px-4 py-2 text-right border-t border-border">
              <span className="text-[11px] text-muted-foreground">
                Kolom tersembunyi di mobile: Periode Rekap, Hari Kerja, Tepat Waktu, Izin/Sakit, Alpha
              </span>
            </div>
          </div>

          <div className="p-4 bg-card border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 flex-wrap">
              <span>
                Menampilkan <span className="font-semibold text-foreground">{(currentPage - 1) * pageSize + 1}</span>–<span className="font-semibold text-foreground">{Math.min(currentPage * pageSize, filteredData.length)}</span> dari <span className="font-semibold text-primary">{filteredData.length}</span> pegawai
              </span>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-secondary border border-border/50 text-secondary-foreground text-[11px] font-medium">
                {totalPages} halaman
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="w-8 h-8 rounded-lg bg-card hover:bg-muted border border-border text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                type="button"
                aria-label="Halaman sebelumnya"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_left</span>
              </button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum
                if (totalPages <= 5) pageNum = i + 1
                else if (currentPage <= 3) pageNum = i + 1
                else if (currentPage >= totalPages - 2) pageNum = totalPages - 4 + i
                else pageNum = currentPage - 2 + i
                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-8 h-8 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                      currentPage === pageNum
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'bg-card border border-border text-foreground hover:bg-muted'
                    }`}
                    type="button"
                  >
                    {pageNum}
                  </button>
                )
              })}
              {totalPages > 5 && currentPage > 3 && (
                <span className="w-8 h-8 flex items-center justify-center text-muted-foreground">...</span>
              )}
              {totalPages > 5 && currentPage < totalPages - 2 && (
                <span className="w-8 h-8 flex items-center justify-center text-muted-foreground">...</span>
              )}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="w-8 h-8 rounded-lg bg-card hover:bg-muted border border-border text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                type="button"
                aria-label="Halaman berikutnya"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_right</span>
              </button>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* TABEL LAPORAN REKAP IZIN/CUTI GURU DAN PEGAWAI (bukan Admin Unit) */}
        {/* ================================================================= */}
        {!isAdminUnit && (
        <div className="bg-card rounded-xl border border-border shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground">Laporan Rekap Izin/Cuti Guru dan Pegawai</h3>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary border border-primary/20">
                  {cutiSummary.total} Total
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                  {cutiSummary.menunggu} Menunggu
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                  {cutiSummary.disetujui} Disetujui
                </span>
                {cutiSummary.ditolak > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                    {cutiSummary.ditolak} Ditolak
                  </span>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                Menampilkan {paginatedCutiData.length} dari {filteredCutiData.length} data pengajuan izin &amp; cuti • {selectedUnit === ALL_UNITS ? 'Semua Unit Sekolah' : unitLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Search Cuti */}
              <div className="relative w-full sm:w-56">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px]">search</span>
                <input
                  className="w-full h-9 pl-9 pr-3 bg-card border border-input rounded-lg text-xs text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-ring"
                  placeholder="Cari guru, NIY, izin/cuti..."
                  type="text"
                  value={cutiSearch}
                  onChange={(e) => setCutiSearch(e.target.value)}
                />
              </div>

              {/* Status Filter */}
              <select
                value={cutiStatusFilter}
                onChange={(e) => setCutiStatusFilter(e.target.value)}
                className="h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring"
              >
                <option value="Semua Status">Semua Status</option>
                <option value="Menunggu">Menunggu</option>
                <option value="Disetujui">Disetujui</option>
                <option value="Ditolak">Ditolak</option>
              </select>

              {/* Jenis Filter */}
              <select
                value={cutiJenisFilter}
                onChange={(e) => setCutiJenisFilter(e.target.value)}
                className="h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring"
              >
                <option value="Semua Jenis">Semua Jenis</option>
                <option value="Semua Cuti">Kelompok Cuti</option>
                <option value="Semua Izin">Kelompok Izin</option>
                <option value="Cuti Tahunan">Cuti Tahunan</option>
                <option value="Cuti Sakit">Cuti Sakit</option>
                <option value="Cuti Melahirkan">Cuti Melahirkan</option>
                <option value="Izin Pribadi">Izin Pribadi</option>
                <option value="Izin Dinas">Izin Dinas</option>
              </select>

              {/* Page Size */}
              <select
                value={cutiPageSize}
                onChange={(e) => { setCutiPageSize(Number(e.target.value)); setCutiCurrentPage(1); }}
                className="h-9 px-3 bg-card border border-input rounded-lg text-xs text-foreground focus:ring-1 focus:ring-ring"
              >
                <option value={10}>10 / hal</option>
                <option value={25}>25 / hal</option>
                <option value={50}>50 / hal</option>
              </select>

              {/* Tombol Export Rekap Cuti */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleDirectDownload('cuti', 'excel')}
                  disabled={isExporting}
                  className="h-9 px-2.5 rounded-lg bg-card border border-input hover:bg-muted text-foreground font-semibold text-xs inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                  title="Unduh Rekap Cuti Excel (.xlsx)"
                >
                  <span className="material-symbols-outlined text-[16px] text-emerald-600">table_view</span>
                  <span className="hidden md:inline">Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectDownload('cuti', 'pdf')}
                  disabled={isExporting}
                  className="h-9 px-2.5 rounded-lg bg-card border border-input hover:bg-muted text-foreground font-semibold text-xs inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                  title="Unduh Rekap Cuti PDF"
                >
                  <span className="material-symbols-outlined text-[16px] text-rose-600">picture_as_pdf</span>
                  <span className="hidden md:inline">PDF</span>
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-hidden">
            <div className="sp-table-wrap">
              <table className="w-full text-left text-xs min-w-[960px]">
                <thead>
                  <tr className="bg-muted border-b border-border text-[11px] font-bold text-muted-foreground uppercase tracking-wider leading-tight">
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '40px' }}>No</th>
                    <th className="py-3 px-3.5" scope="col" style={{ width: '220px', minWidth: '180px' }}>
                      <button onClick={() => handleCutiSort('name')} className="flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">
                        Nama Guru / Pegawai {cutiSortConfig.key === 'name' && (cutiSortConfig.direction === 'asc' ? '↑' : '↓')}
                      </button>
                    </th>
                    <th className="py-3 px-3.5" scope="col" style={{ width: '130px', minWidth: '110px' }}>
                      <button onClick={() => handleCutiSort('unitName')} className="flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">
                        Unit {cutiSortConfig.key === 'unitName' && (cutiSortConfig.direction === 'asc' ? '↑' : '↓')}
                      </button>
                    </th>
                    <th className="py-3 px-3.5" scope="col" style={{ width: '140px', minWidth: '120px' }}>
                      <button onClick={() => handleCutiSort('jenis')} className="flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">
                        Jenis Izin/Cuti {cutiSortConfig.key === 'jenis' && (cutiSortConfig.direction === 'asc' ? '↑' : '↓')}
                      </button>
                    </th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '130px', minWidth: '110px' }}>
                      <button onClick={() => handleCutiSort('periode')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">
                        Periode / Tanggal {cutiSortConfig.key === 'periode' && (cutiSortConfig.direction === 'asc' ? '↑' : '↓')}
                      </button>
                    </th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '80px' }}>
                      <button onClick={() => handleCutiSort('durasi')} className="flex items-center justify-center gap-1 hover:text-foreground transition-colors whitespace-nowrap cursor-pointer">
                        Durasi {cutiSortConfig.key === 'durasi' && (cutiSortConfig.direction === 'asc' ? '↑' : '↓')}
                      </button>
                    </th>
                    <th className="py-3 px-3.5" scope="col" style={{ minWidth: '160px' }}>
                      Keterangan / Alasan
                    </th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '120px' }}>Lampiran</th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '110px' }}>Status</th>
                    <th className="py-3 px-3.5 text-center" scope="col" style={{ width: '50px' }}>Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginatedCutiData.map((row, idx) => {
                    const initials = initialsOf(row.name)
                    const statusClass = row.status === 'Disetujui'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                      : row.status === 'Ditolak'
                        ? 'bg-rose-50 text-rose-800 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                        : 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                    const statusDot = row.status === 'Disetujui'
                      ? 'bg-emerald-500'
                      : row.status === 'Ditolak'
                        ? 'bg-rose-500'
                        : 'bg-amber-500 animate-pulse'
                    const alasanTeks = row.keterangan || row.alasan || '-'

                    return (
                      <tr key={row.id || idx} className="hover:bg-muted/40 transition-colors">
                        <td className="py-3 px-3.5 text-center font-mono text-[11px] text-muted-foreground">
                          {(cutiCurrentPage - 1) * cutiPageSize + idx + 1}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs flex-shrink-0 ${warnaAvatarJenis(row.jenis)} border border-border/60`}>
                              {initials}
                            </div>
                            <div className="flex flex-col min-w-0 overflow-hidden leading-tight">
                              <span className="font-semibold text-foreground truncate block">{row.name}</span>
                              <span className="text-[10.5px] text-muted-foreground font-mono truncate block mt-0.5">
                                {row.niy} {row.role ? `• ${row.role}` : ''}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3.5">
                          <span className="px-2 py-0.5 rounded-md bg-secondary border border-border/50 text-secondary-foreground font-medium text-[11px] whitespace-nowrap">
                            {row.unitName || '-'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${warnaJenis(row.jenis)} border border-border/50 whitespace-nowrap`}>
                            {row.jenis}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-center font-mono text-xs text-foreground/90 whitespace-nowrap">
                          {row.periode || '-'}
                        </td>
                        <td className="py-3 px-3.5 text-center font-semibold text-primary whitespace-nowrap">
                          {row.durasi || '-'}
                        </td>
                        <td className="py-3 px-3.5">
                          <span className="text-muted-foreground line-clamp-1 max-w-[240px] block" title={alasanTeks}>
                            {alasanTeks}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          {row.lampiran && row.lampiran !== '-' ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (safeAttachmentUrl(String(row.lampiran))) {
                                  window.open(safeAttachmentUrl(String(row.lampiran)), '_blank', 'noopener,noreferrer')
                                } else {
                                  setSelectedLeave(row); setShowLeaveDetail(true)
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border/50 transition-colors text-[11px] font-medium cursor-pointer max-w-[110px] mx-auto"
                              title={row.lampiran}
                            >
                              <span className="material-symbols-outlined text-[13px] flex-shrink-0">attach_file</span>
                              <span className="truncate block">{row.lampiran}</span>
                            </button>
                          ) : (
                            <span className="text-muted-foreground text-xs">-</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${statusClass} whitespace-nowrap`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusDot} flex-shrink-0`} />
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => { setSelectedLeave(row); setShowLeaveDetail(true); }}
                            className="p-1 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted border border-transparent hover:border-border transition-colors cursor-pointer"
                            aria-label={`Detail ${row.name}`}
                            title="Lihat Detail Izin/Cuti"
                          >
                            <span className="material-symbols-outlined text-[18px]">visibility</span>
                          </button>
                        </td>
                      </tr>
                    )
                  })}

                  {paginatedCutiData.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-muted-foreground">
                        Tidak ada data pengajuan izin/cuti yang sesuai dengan filter
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination Footer */}
          <div className="p-4 bg-card border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 flex-wrap">
              <span>
                Menampilkan <span className="font-semibold text-foreground">{filteredCutiData.length === 0 ? 0 : (cutiCurrentPage - 1) * cutiPageSize + 1}</span>–<span className="font-semibold text-foreground">{Math.min(cutiCurrentPage * cutiPageSize, filteredCutiData.length)}</span> dari <span className="font-semibold text-primary">{filteredCutiData.length}</span> pengajuan
              </span>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-secondary border border-border/50 text-secondary-foreground text-[11px] font-medium">
                {totalCutiPages} halaman
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCutiCurrentPage(p => Math.max(1, p - 1))}
                disabled={cutiCurrentPage === 1}
                className="w-8 h-8 rounded-lg bg-card hover:bg-muted border border-border text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                type="button"
                aria-label="Halaman sebelumnya"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_left</span>
              </button>
              {Array.from({ length: Math.min(5, totalCutiPages) }, (_, i) => {
                let pageNum
                if (totalCutiPages <= 5) pageNum = i + 1
                else if (cutiCurrentPage <= 3) pageNum = i + 1
                else if (cutiCurrentPage >= totalCutiPages - 2) pageNum = totalCutiPages - 4 + i
                else pageNum = cutiCurrentPage - 2 + i
                return (
                  <button
                    key={pageNum}
                    onClick={() => setCutiCurrentPage(pageNum)}
                    className={`w-8 h-8 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                      cutiCurrentPage === pageNum
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'bg-card border border-border text-foreground hover:bg-muted'
                    }`}
                    type="button"
                  >
                    {pageNum}
                  </button>
                )
              })}
              {totalCutiPages > 5 && cutiCurrentPage > 3 && (
                <span className="w-8 h-8 flex items-center justify-center text-muted-foreground">...</span>
              )}
              {totalCutiPages > 5 && cutiCurrentPage < totalCutiPages - 2 && (
                <span className="w-8 h-8 flex items-center justify-center text-muted-foreground">...</span>
              )}
              <button
                onClick={() => setCutiCurrentPage(p => Math.min(totalCutiPages, p + 1))}
                disabled={cutiCurrentPage === totalCutiPages}
                className="w-8 h-8 rounded-lg bg-card hover:bg-muted border border-border text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                type="button"
                aria-label="Halaman berikutnya"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_right</span>
              </button>
            </div>
          </div>
        </div>
        )}
      </div>

      <DetailModal
        employee={selectedEmployee}
        isOpen={showDetail}
        onClose={() => { setShowDetail(false); setSelectedEmployee(null); }}
        state={state}
      />

      {!isAdminUnit && (
        <LeaveDetailModal
          isOpen={showLeaveDetail}
          onClose={() => { setShowLeaveDetail(false); setSelectedLeave(null); }}
          leave={selectedLeave}
        />
      )}
    </div>
  )
}

export default RekapLaporanPage