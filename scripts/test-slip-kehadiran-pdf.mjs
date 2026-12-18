import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildSlipKehadiranDoc,
  buildSlipKehadiranPreviewHtml,
  getSlipKehadiranFileName,
} from '../src/utils/generateSlipKehadiranPDF.js'

console.log('--- TEST 1: Nama file PDF Slip Kehadiran ---')
const namaFile = getSlipKehadiranFileName({
  staff: { name: 'Erianto, S.Ag, M.Pd.I' },
  bulan: '2026-12',
})
assert.equal(namaFile, 'Slip_Kehadiran_Erianto_S_Ag_M_Pd_I_2026-12.pdf')
console.log(`✔ Nama file PDF sesuai: ${namaFile}`)

const dummyStaff = {
  id: 1,
  name: 'Erianto, S.Ag, M.Pd.I',
  niy: '049005069',
  role: 'Kepala Sekolah',
  unitId: 'sd',
}
const dummyUnit = { id: 'sd', nama: 'SDIT Attin Sumbar' }
const dummyBaris = [
  { id: 'a1', date: '2026-12-01', masuk: '07:02:11', pulang: '16:05:00', lateMinutes: 0 },
  { id: 'a2', date: '2026-12-02', masuk: '07:22:00', pulang: '16:10:00', lateMinutes: 12 },
  { id: 'a3', date: '2026-12-03', masuk: null, pulang: null, lateMinutes: 0 },
]
const dummyRekap = { hadir: 2, tepatWaktu: 1, terlambat: 1 }

console.log('--- TEST 2: Generate dokumen jsPDF Slip Kehadiran (dengan data) ---')
const doc = buildSlipKehadiranDoc({
  staff: dummyStaff,
  unit: dummyUnit,
  settings: { namaAplikasi: 'Attin Smartschool System' },
  adminUsers: [{ unitId: 'sd', name: 'Yulmaidar, S.Pd' }],
  bulan: '2026-12',
  namaBulan: 'Desember',
  rekap: dummyRekap,
  rataTelat: 12,
  baris: dummyBaris,
  disetujui: [{ id: 1, status: 'Disetujui' }],
  zonaWaktu: 'WIB',
  ringkasanJamKerja: 'Senin 07:10 - 16:00',
})
assert.ok(doc, 'Doc jsPDF harus berhasil dibuat')
const pdfBuf = Buffer.from(doc.output('arraybuffer'))
assert.ok(pdfBuf.byteLength > 1500, `Ukuran PDF harus valid (>1500 byte), dapat: ${pdfBuf.byteLength}`)
assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-', 'Header file harus %PDF-')
console.log(`✔ PDF Slip Kehadiran terbuat: ${pdfBuf.byteLength} byte`)

console.log('--- TEST 3: Generate dokumen jsPDF Slip Kehadiran (data kosong) ---')
const docKosong = buildSlipKehadiranDoc({
  staff: dummyStaff,
  unit: dummyUnit,
  bulan: '2026-11',
  namaBulan: 'November',
  rekap: { hadir: 0, tepatWaktu: 0, terlambat: 0 },
  rataTelat: null,
  baris: [],
  disetujui: [],
})
const bufKosong = Buffer.from(docKosong.output('arraybuffer'))
assert.ok(bufKosong.byteLength > 1200, 'PDF kosong tetap harus valid')
assert.equal(bufKosong.subarray(0, 5).toString('ascii'), '%PDF-')
console.log(`✔ PDF Slip Kehadiran kosong terbuat: ${bufKosong.byteLength} byte`)

console.log('--- TEST 4: HTML Pratinjau A4 & sanitasi XSS ---')
const previewHtml = buildSlipKehadiranPreviewHtml({
  staff: { ...dummyStaff, name: 'Budi <script>alert(1)</script>' },
  unit: dummyUnit,
  bulan: '2026-12',
  namaBulan: 'Desember',
  rekap: dummyRekap,
  rataTelat: 12,
  baris: dummyBaris,
  disetujui: [],
  zonaWaktu: 'WIB',
  ringkasanJamKerja: 'Senin 07:10 - 16:00',
})
assert.ok(previewHtml.includes('SLIP KEHADIRAN PEGAWAI'), 'Harus memuat judul resmi slip')
assert.ok(previewHtml.includes('Desember 2026'), 'Harus memuat periode')
assert.ok(previewHtml.includes('Terlambat 12 mnt'), 'Harus memuat status keterlambatan')
assert.ok(!previewHtml.includes('<script>alert(1)</script>'), 'Teks dinamis wajib di-escape')
console.log('✔ HTML Pratinjau A4 valid dan ter-escape')

console.log('--- TEST 5: Verifikasi wiring di MobileSlipPage & SlipPdfPreviewDialog ---')
const slipPageSrc = readFileSync('src/pages/mobile/MobileSlipPage.jsx', 'utf8')
const dialogSrc = readFileSync('src/components/mobile/SlipPdfPreviewDialog.jsx', 'utf8')
assert.ok(slipPageSrc.includes('Pratinjau PDF'), 'Tombol Pratinjau PDF harus ada di MobileSlipPage')
assert.ok(slipPageSrc.includes('Unduh PDF'), 'Tombol Unduh PDF harus ada di MobileSlipPage')
assert.ok(slipPageSrc.includes('SlipPdfPreviewDialog'), 'MobileSlipPage harus merender SlipPdfPreviewDialog')
assert.ok(dialogSrc.includes('<dialog'), 'SlipPdfPreviewDialog harus memakai <dialog> native')
assert.ok(dialogSrc.includes('showModal'), 'SlipPdfPreviewDialog harus memakai showModal()')
assert.ok(dialogSrc.includes('Unduh PDF'), 'SlipPdfPreviewDialog harus punya tombol Unduh PDF')
console.log('✔ Wiring komponen MobileSlipPage & SlipPdfPreviewDialog terverifikasi')

console.log('\nSEMUA PENGUJIAN SLIP KEHADIRAN PDF BERHASIL!')
