import * as XLSX from 'xlsx'
import { downloadBlob } from '../utils/download.js'
import { EMPLOYEE_COLUMNS, toExcelRow } from './employeeSchema.js'

const PANDUAN = [
  ['Attin Smartschool System — Template Import Data Pegawai'],
  ['Isi baris mulai baris ke-4. Jangan mengubah nama kolom pada baris ke-3.'],
  ['Format NIY (9 digit): [Kode Unit: TK=01, SD=02, SMP=03, SMA=04] + [Tahun Yayasan: 17] + [Tahun Masuk: 2 digit, cth: 22] + [No. Urut: 3 digit, cth: 012]. Contoh: 011722012. Jika kolom NIY dikosongkan, sistem akan otomatis membuatkan NIY resmi.'],
]

// Template dibuat dari EMPLOYEE_COLUMNS, jadi kolomnya selalu sama dengan form.
// Kolom yang bisa kehilangan nol di depan bila Excel mengubahnya jadi angka.
const TEXT_FORMAT_KEYS = new Set([
  'niy', 'pendidikanAsal', 'kontak',
  'tanggalLahir', 'tanggalMasuk',
])

export function buildTemplateSheet(state) {
  const isSuperadmin = String(state?.currentUser?.role || '').trim() === 'Superadmin'
  const scopedUnitId = !isSuperadmin && state?.currentUser?.unitId && state.currentUser.unitId !== 'all'
    ? state.currentUser.unitId
    : null
  const sampleUnit = (scopedUnitId && state.units.find((u) => u.id === scopedUnitId)) || state.units[0]
  const unitCodeMap = { tk: '01', sd: '02', smp: '03', sma: '04' }
  const sampleNiyPrefix = unitCodeMap[sampleUnit?.id] || '01'
  const headers = EMPLOYEE_COLUMNS.map((c) => (c.required ? `${c.label} *` : c.label))
  const sample = toExcelRow(
    {
      niy: `${sampleNiyPrefix}1722012`,
      name: 'Budi Santoso, S.Pd',
      gelar: 'S.Pd',
      pendidikanAsal: 'Universitas Negeri Padang',
      jenisKelamin: 'Laki-laki',
      tempatLahir: 'Jakarta',
      tanggalLahir: '1985-01-01',
      alamat: sampleUnit?.alamat || '',
      unitId: sampleUnit?.id || 'tk',
      role: 'Guru Kelas',
      status: 'Aktif',
      statusPegawai: 'Guru Tetap Yayasan',
      tanggalMasuk: '2022-07-01',
      pendTerakhir: 'S1 Pendidikan Guru Sekolah Dasar',
      jurusan: 'Pendidikan Guru Sekolah Dasar',
      kontak: '081234567890',
      email: 'budi.santoso@simpres.sch.id',
    },
    state.units,
  )
  sample[EMPLOYEE_COLUMNS.findIndex((c) => c.key === 'unitId')] =
    sampleUnit?.nama || 'TKIT Attin Sumbar'

  return [PANDUAN, [], headers, sample]
}

export function buildTemplateWorkbook(state) {
  const sheet = XLSX.utils.aoa_to_sheet(buildTemplateSheet(state))
  // Paksa format teks pada kolom identitas supaya nol di depan tidak hilang.
  const range = XLSX.utils.decode_range(sheet['!ref'])
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })]
      if (!cell) continue
      if (r >= 2 && TEXT_FORMAT_KEYS.has(EMPLOYEE_COLUMNS[c]?.key)) {
        cell.t = 's'
        cell.z = '@'
        cell.w = String(cell.v ?? '')
      }
    }
  }
  sheet['!cols'] = EMPLOYEE_COLUMNS.map((c) => ({ wch: c.width || 16 }))
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'Data Pegawai')
  return book
}

export function downloadTemplate(state) {
  const book = buildTemplateWorkbook(state)
  const out = XLSX.write(book, { bookType: 'xlsx', type: 'array' })
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  downloadBlob(blob, 'template_import_pegawai.xlsx')
}
