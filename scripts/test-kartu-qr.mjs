// ============================================================================
// UJI KARTU ID + QR PRESENSI (MOBILE GURU)
//
// Yang dijaga di sini:
//   1. Kartu ID mobile memakai komponen & data yang SAMA dengan Superadmin.
//   2. QR pada kartu dan QR pada halaman "QR Presensi" identik — tidak ada
//      dua kode yang berbeda untuk satu pegawai.
//   3. Kartu memuat seluruh data yang diminta (foto, nama, gelar, jabatan,
//      NIY/NIP, unit, logo yayasan, barcode, QR).
//   4. Tombol Download Kartu ID ada dan memakai utilitas PDF CR80.
//   5. Halaman QR Presensi terpisah, menjelaskan kegunaannya, dan tidak
//      membuat payload-nya sendiri.
//
// Jalankan: node scripts/test-kartu-qr.mjs
// ============================================================================

import { readFileSync } from 'node:fs'
import { createTestServer, loadRender } from './_test-server.mjs'
import {
  employeeQrPayload, employeeQrInfo, cardQrValue, cardBarcodeValue, resolveUnitLogo,
  CARD_QR_PREFIX, CARD_QR_PREFIX_LABEL, CARD_SIZE_MM, CARD_ORIENTATION,
  PRINT_LAYOUTS, printLayoutByValue,
} from '../src/data/employeeCard.js'

let lulus = 0
let gagal = 0
const rincian = []

function uji(nama, aktual, diharapkan) {
  const ok = aktual === diharapkan
  if (ok) lulus += 1
  else gagal += 1
  rincian.push(`${ok ? 'LULUS' : 'GAGAL'}  ${nama.padEnd(58)} ${String(aktual).padEnd(26)} (harapan: ${diharapkan})`)
}

function ujiBenar(nama, kondisi, detail = '') {
  if (kondisi) lulus += 1
  else gagal += 1
  rincian.push(`${kondisi ? 'LULUS' : 'GAGAL'}  ${nama}${detail ? ` — ${detail}` : ''}`)
}

// ============================================================================
// 1. PAYLOAD QR — SATU-SUMBER-KEBENARAN
// ============================================================================
const CONTOH = [
  { id: 1, niy: '049005069', nip: '198501012005011001', nama: 'Erianto, S.Ag, M.Pd.I' },
  { id: 4, niy: '049001054', nip: '198702022006012002', nama: 'Wisna Yunita, S.Pd' },
  { id: 9, niy: '', nip: '198003032001031003', nama: 'Tanpa NIY' },
  { id: 12, niy: '', nip: '', nama: 'Tanpa NIY dan NIP' },
]

uji('Prefix QR', CARD_QR_PREFIX, 'SIMPEG-')
uji('Label prefix QR', CARD_QR_PREFIX_LABEL, 'Attin Smartschool System')
uji('Payload pakai NIY', employeeQrPayload(CONTOH[0]), 'SIMPEG-049005069')
uji('Payload pakai NIY (guru kedua)', employeeQrPayload(CONTOH[1]), 'SIMPEG-049001054')
uji('Cadangan ke NIP saat NIY kosong', employeeQrPayload(CONTOH[2]), 'SIMPEG-198003032001031003')
uji('Cadangan ke id saat NIY & NIP kosong', employeeQrPayload(CONTOH[3]), 'SIMPEG-12')
uji('Pegawai null -> payload kosong', employeeQrPayload(null), '')

// employeeQrInfo memecah payload untuk ditampilkan, tanpa mengubah isinya.
const info = employeeQrInfo(CONTOH[0])
uji('Info: nilai = payload', info.value, employeeQrPayload(CONTOH[0]))
uji('Info: identitas tanpa prefix', info.identitas, '049005069')
uji('Info: sumber NIY', info.sumber, 'NIY')
uji('Info: sumber NIP saat NIY kosong', employeeQrInfo(CONTOH[2]).sumber, 'NIP')
uji('Info: sumber id saat keduanya kosong', employeeQrInfo(CONTOH[3]).sumber, 'ID pegawai')

// Alias lama harus persis sama, bukan implementasi terpisah.
for (const c of CONTOH) {
  uji(`cardQrValue = employeeQrPayload (${c.nama})`, cardQrValue(c), employeeQrPayload(c))
}

// Barcode 1D memakai identitas yang sama dengan isi QR.
uji('Barcode = NIY', cardBarcodeValue(CONTOH[0]), '049005069')
uji('Barcode = NIP saat NIY kosong', cardBarcodeValue(CONTOH[2]), '198003032001031003')
ujiBenar('Identitas QR sama dengan barcode', employeeQrInfo(CONTOH[0]).identitas === cardBarcodeValue(CONTOH[0]))

// ============================================================================
// 2. UKURAN KARTU CR80 — POTRAIT (kartu PVC yang sama, dicetak tegak)
// ============================================================================
// CR80 tetap 85.60 x 53.98 mm; orientasi potrait membalik lebar/tinggi.
// Kartu fisik dan printer direct-to-card tidak berubah.
uji('Lebar kartu CR80 potrait (mm)', CARD_SIZE_MM.width, 53.98)
uji('Tinggi kartu CR80 potrait (mm)', CARD_SIZE_MM.height, 85.6)
uji('Orientasi kartu', CARD_ORIENTATION, 'portrait')
uji('Layout CR80 tersedia', printLayoutByValue('cr80').pageFormat, 'card')
uji('Layout CR80 satu kartu per halaman', printLayoutByValue('cr80').columns * printLayoutByValue('cr80').rows, 1)
uji('Layout CR80 berlabel potrait', /53\.98 x 85\.60 mm/.test(printLayoutByValue('cr80').label), true)
uji('Jumlah layout cetak', PRINT_LAYOUTS.length, 3)

// ============================================================================
// 3. RENDER HALAMAN MOBILE
// ============================================================================
function pasangSesi(niy) {
  const isi = new Map([['simpres.auth.session', JSON.stringify({ v: 1, user: { username: niy } })]])
  const storage = {
    getItem: (k) => (isi.has(k) ? isi.get(k) : null),
    setItem: (k, v) => isi.set(k, String(v)),
    removeItem: (k) => isi.delete(k),
  }
  // jspdf (dipakai utilitas ekspor PDF) membaca atob/btoa dari `window`.
  // Karena shim ini menggantikan window, kedua fungsi itu ikut dipasang.
  globalThis.window = {
    sessionStorage: storage,
    localStorage: storage,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  }
}
pasangSesi('049005069')

const server = await createTestServer()
const { renderToString, createElement: h, MemoryRouter } = await loadRender(server)
const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const { SimPresProvider, useSimPres, selectSelfStaff, selectCardRows } = store
const KartuId = (await server.ssrLoadModule('/src/pages/mobile/MobileKartuIdPage.jsx')).default
const HalamanQr = (await server.ssrLoadModule('/src/pages/mobile/MobileQrPage.jsx')).default
const { EmployeeIdCard, EmployeeIdCardPrint } = await server.ssrLoadModule('/src/components/cards/EmployeeIdCard.jsx')
const CetakKartuIdPage = (await server.ssrLoadModule('/src/pages/CetakKartuIdPage.jsx')).default
await server.close()

let ctx = null
function Tangkap() {
  ctx = useSimPres()
  return null
}
renderToString(h(MemoryRouter, null, h(SimPresProvider, null, h(Tangkap))))

const state = ctx.state
const staff = selectSelfStaff(state)
uji('Pegawai login terdeteksi', staff.niy, '049005069')

// --- Kartu ID -------------------------------------------------------------
const htmlKartu = renderToString(h(MemoryRouter, { initialEntries: ['/mobile/kartu-id'] }, h(SimPresProvider, null, h(KartuId))))
const htmlQr = renderToString(h(MemoryRouter, { initialEntries: ['/mobile/qr'] }, h(SimPresProvider, null, h(HalamanQr))))

ujiBenar('Halaman Kartu ID: judul kartu', htmlKartu.includes('Kartu ID Pegawai'))
ujiBenar('Halaman Kartu ID: ada pratinjau', htmlKartu.includes('Pratinjau Kartu'))
ujiBenar('Halaman Kartu ID: rasio CR80 potrait', htmlKartu.includes('53.98 / 85.6'))
ujiBenar('Halaman Kartu ID: ukuran CR80 potrait tertulis', htmlKartu.includes('53.98 × 85.6 mm') || htmlKartu.includes('53.98 &times; 85.6 mm'))
ujiBenar('Halaman Kartu ID: tombol Download', htmlKartu.includes('Download Kartu ID'))
ujiBenar('Halaman Kartu ID: tombol ke QR Presensi', htmlKartu.includes('QR Presensi'))
ujiBenar('Halaman Kartu ID: tab Depan/Belakang/2 Sisi', htmlKartu.includes('Depan') && htmlKartu.includes('Belakang') && htmlKartu.includes('2 Sisi'))

// --- QR Presensi ----------------------------------------------------------
ujiBenar('Halaman QR: judul', htmlQr.includes('QR Presensi'))
ujiBenar('Halaman QR: ada SVG QR', htmlQr.includes('<svg') && htmlQr.includes('role="img"'))
ujiBenar('Halaman QR: kegunaan scan presensi', htmlQr.includes('Scan Presensi'))
ujiBenar('Halaman QR: kegunaan identifikasi', htmlQr.includes('Identifikasi Pegawai'))
ujiBenar('Halaman QR: menunjuk ke Kartu ID', htmlQr.includes('Lihat Kartu ID'))
ujiBenar('Halaman QR: barcode cadangan', htmlQr.includes('Barcode'))

// ============================================================================
// 4. SYARAT UTAMA: QR KARTU == QR PRESENSI
// ============================================================================
// QRCodeSvg menulis <title>{value}</title>, jadi nilai QR bisa dibaca langsung
// dari markup — tanpa perlu menebak dari teks UI.
function nilaiQrDalamMarkup(html) {
  const cocok = html.match(/<title>SIMPEG-([^<]*)<\/title>/)
  return cocok ? `SIMPEG-${cocok[1]}` : null
}

const qrDiKartu = nilaiQrDalamMarkup(htmlKartu)
const qrDiHalamanQr = nilaiQrDalamMarkup(htmlQr)

uji('Nilai QR terbaca dari markup Kartu ID', qrDiKartu, employeeQrPayload(staff))
uji('Nilai QR terbaca dari markup QR Presensi', qrDiHalamanQr, employeeQrPayload(staff))
uji('QR kartu = QR presensi', qrDiKartu, qrDiHalamanQr)
uji('Payload unik pegawai ini', qrDiKartu, 'SIMPEG-049005069')

// Halaman QR menampilkan payload penuh sebagai teks, jadi pengguna bisa
// mencocokkannya dengan kartu.
ujiBenar('Halaman QR: payload tertulis', htmlQr.includes('SIMPEG-049005069'))

// ============================================================================
// 5. KARTU MOBILE = KARTU SUPERADMIN
// ============================================================================
// Baris yang dipakai kartu mobile harus persis sama dengan selectCardRows(),
// yaitu baris yang dipakai halaman Cetak Kartu ID Superadmin.
const baris = selectCardRows(state, [staff])[0]
uji('Baris kartu: QR dari fungsi yang sama', baris.qr, employeeQrPayload(staff))
uji('Baris kartu: barcode dari fungsi yang sama', baris.barcode, cardBarcodeValue(staff))
ujiBenar('Baris kartu punya data terisi', Boolean(baris.card?.id))

// Wajah kartu yang sama dipakai preview, cetak, dan ekspor PDF.
//
// Kartu berdua muka: muka depan (foto + identitas) dan muka belakang
// (QR + barcode). Default EmployeeIdCardPrint adalah muka depan, jadi isi
// kartu yang diperiksa harus diambil dari muka yang tepat.
const htmlDepan = renderToString(
  h(EmployeeIdCardPrint, { row: baris, settings: state.settings, units: state.units, side: 'front' }),
)
const htmlBelakang = renderToString(
  h(EmployeeIdCardPrint, { row: baris, settings: state.settings, units: state.units, side: 'back' }),
)
const htmlWajahLayar = renderToString(
  h(EmployeeIdCard, { row: baris, settings: state.settings, units: state.units, selected: false, onToggle: () => {}, selectable: false }),
)

uji('QR pada muka belakang = payload yang sama', nilaiQrDalamMarkup(htmlBelakang), employeeQrPayload(staff))
uji('QR pada pratinjau layar sama', nilaiQrDalamMarkup(htmlWajahLayar), employeeQrPayload(staff))

// Pemisahan isi muka adalah syarat desain: QR + barcode hanya di belakang,
// foto + nama + jabatan hanya di depan (seperti dua gambar referensi).
ujiBenar('Muka depan TIDAK memuat QR', nilaiQrDalamMarkup(htmlDepan) === null)
// BarcodeSvg merender SVG ber-class sp-barcode, sedangkan teks NIY di muka
// depan adalah <dd>. Jadi yang diperiksa adalah komponen barcode-nya.
ujiBenar('Muka depan TIDAK memuat elemen barcode', !/sp-barcode|BarcodeSvg/.test(htmlDepan))
ujiBenar('Muka belakang memuat barcode', htmlBelakang.includes(baris.barcode), baris.barcode)
ujiBenar('Muka belakang memuat nomor kartu', htmlBelakang.includes(baris.card.id), baris.card.id)
ujiBenar('Muka belakang TIDAK memuat foto', !/alt="Foto /.test(htmlBelakang))

// Data yang harus muncul di muka depan.
for (const [label, needle] of [
  ['nama resmi', staff.name],
  ['NIY', staff.niy],
  ['nama yayasan', state.settings?.namaYayasan || 'Yayasan Pendidikan'],
]) {
  ujiBenar(`Muka depan memuat ${label}`, htmlDepan.includes(needle), needle)
}
// NIP hanya tampil bila ada; untuk pegawai ini NIP terisi.
if (staff.nip) ujiBenar('Muka depan memuat NIP', htmlDepan.includes(staff.nip), staff.nip)
// Sapaan tidak lagi tampil di kartu ID; hanya nama resmi.
ujiBenar('Muka depan tidak memakai sapaan', !htmlDepan.includes('Ustadz Erianto'))
// Jabatan tampil terpisah (dan juga sebagai teks vertikal di tepi kiri).
ujiBenar('Muka depan memuat jabatan', htmlDepan.includes(staff.role), staff.role)
// Nomor kartu tampil di muka belakang (area barcode); footer muka depan tidak
// lagi memuat "Nomor Kartu/CARD-x" dan tidak menampilkan masa berlaku/status.
ujiBenar('Muka depan TIDAK memuat nomor kartu', !htmlDepan.includes(baris.card.id))
ujiBenar('Muka depan TIDAK memuat label Nomor Kartu', !htmlDepan.includes('Nomor Kartu'))
ujiBenar('Muka depan TIDAK memuat status kepegawaian', !htmlDepan.includes('>Tetap<') && !htmlDepan.includes('>Kontrak<') && !htmlDepan.includes('>Magang<') && !htmlDepan.includes('>Honorer<'))
ujiBenar('Muka depan TIDAK memuat masa berlaku', !htmlDepan.includes('Berlaku s/d') && !htmlDepan.includes('BERLAKU S/D'))
// Unit tetap tampil (logo unit di header); nama unit panjang dipersingkat di kartu.
ujiBenar('Kartu memuat kode unit atau nama unit', htmlDepan.includes(baris.unit) || htmlDepan.includes(String(state.units?.[0]?.kode || '')), baris.unit)
// Desain baru: foto berwarna (tanpa grayscale), posisi terpusat, satu nama unit di footer, serta watermark logo yayasan lurus & sejajar hanya di muka belakang.
const fotoImgTag = htmlDepan.match(/<img[^>]*alt="Foto [^"]*"[^>]*>/)?.[0] || ''
ujiBenar('Muka depan: foto berwarna (tanpa filter grayscale)', Boolean(fotoImgTag) && !/grayscale/.test(fotoImgTag))
ujiBenar('Muka depan: foto diposisikan di tengah', htmlDepan.includes('mx-auto'))
ujiBenar('Muka depan footer: tidak menggandakan kode singkat unit di sebelah nama unit', !/>SMP<\/span>/.test(htmlDepan))
ujiBenar('Muka depan TIDAK memuat pola watermark', !htmlDepan.includes('sp-card-watermark'))
ujiBenar('Muka belakang memuat pola watermark logo yayasan', htmlBelakang.includes('sp-card-watermark'))
ujiBenar('Muka belakang watermark lurus dan sejajar (tanpa rotasi miring)', !/rotate\(-16deg\)/.test(htmlBelakang))
// Resolusi logo unit: logoPerUnit -> unit.logo -> settings.logo
uji('resolveUnitLogo prioritas logoPerUnit', resolveUnitLogo({ id: 'sd', logo: '/u.png' }, { logo: '/app.png', logoPerUnit: { sd: '/sd.png' } }), '/sd.png')
uji('resolveUnitLogo prioritas unit.logo jika logoPerUnit kosong', resolveUnitLogo({ id: 'sd', logo: '/u.png' }, { logo: '/app.png', logoPerUnit: {} }), '/u.png')
uji('resolveUnitLogo fallback settings.logo', resolveUnitLogo({ id: 'sd' }, { logo: '/app.png', logoPerUnit: {} }), '/app.png')

// ============================================================================
// 6. TIDAK ADA PAYLOAD QR YANG DIBUAT ULANG DI HALAMAN
// ============================================================================
// Kalau salah satu halaman merangkai prefix sendiri, kode bisa menyimpang
// dari kartu. Semua harus lewat employeeQrPayload().
const halamanQrSrc = readFileSync('src/pages/mobile/MobileQrPage.jsx', 'utf8')
const kartuSrc = readFileSync('src/pages/mobile/MobileKartuIdPage.jsx', 'utf8')
const employeeCardSrc = readFileSync('src/data/employeeCard.js', 'utf8')
const cetakSrc = readFileSync('src/pages/CetakKartuIdPage.jsx', 'utf8')

for (const [nama, src] of [['Halaman QR', halamanQrSrc], ['Halaman Kartu', kartuSrc], ['Halaman Cetak Superadmin', cetakSrc]]) {
  ujiBenar(`${nama} tidak merangkai prefix QR sendiri`, !/SIMPEG-/.test(src))
  ujiBenar(`${nama} tidak menggabungkan prefix dengan sendirinya`, !/\$\{CARD_QR_PREFIX\}/.test(src))
}
// employeeCard.js punya satu-satunya perangkai; halaman Cetak Superadmin
// memakai selectCardRows(), yang memanggil fungsi itu di dalamnya. Inilah titik
// integrasi yang membuat kode di kartu cetak dan di mobile tidak mungkin beda.
ujiBenar('Halaman Cetak Superadmin memakai selectCardRows', /selectCardRows\(state,/.test(cetakSrc))
ujiBenar('selectCardRows menghasilkan QR dari fungsi terpusat', baris.qr === employeeQrPayload(staff))
ujiBenar('employeeCard.js punya satu-satunya perangkai', (employeeCardSrc.match(/\$\{CARD_QR_PREFIX\}\$\{/g) || []).length === 2)

// ============================================================================
// 7. DUA HALAMAN TERPISAH + AKSES GURU
// ============================================================================
const appSrc = readFileSync('src/App.jsx', 'utf8')
ujiBenar('Rute /mobile/kartu-id terdaftar', appSrc.includes('path="/mobile/kartu-id"'))
ujiBenar('Rute /mobile/qr terdaftar', appSrc.includes('path="/mobile/qr"'))
ujiBenar('Kartu ID dan QR adalah dua route berbeda', appSrc.includes('/mobile/kartu-id') && appSrc.includes('/mobile/qr'))

const storeSrc = readFileSync('src/store/simPresStore.jsx', 'utf8')
ujiBenar('Izin akses kartuIdMobile ada', storeSrc.includes("kartuIdMobile: ['view', 'add']"))
ujiBenar('Izin akses qrPresensiMobile ada', storeSrc.includes("qrPresensiMobile: ['view']"))
ujiBenar('Rute kartu & QR di daftar homes Guru', /'\/mobile\/kartu-id', '\/mobile\/qr'\]/.test(storeSrc))

// Menu cepat di Beranda memuat keduanya.
const berandaSrc = readFileSync('src/pages/mobile/MobileBerandaPage.jsx', 'utf8')
ujiBenar('Beranda punya menu Kartu ID', berandaSrc.includes("to: '/mobile/kartu-id'"))
ujiBenar('Beranda punya menu QR Presensi', berandaSrc.includes("to: '/mobile/qr'"))

// Profil sudah tidak lagi menampilkan QR seadanya.
const profilSrc = readFileSync('src/pages/mobile/MobileProfilPage.jsx', 'utf8')
ujiBenar('Profil tidak lagi merender QR langsung', !/QRCodeSvg/.test(profilSrc))
ujiBenar('Profil mengarahkan ke Kartu ID', profilSrc.includes("navigate('/mobile/kartu-id')"))
ujiBenar('Profil mengarahkan ke QR Presensi', profilSrc.includes("navigate('/mobile/qr')"))

// Ekspor PDF: halaman Kartu ID memakai utilitas CR80 yang sama dengan Superadmin.
const cardPrintSrc = readFileSync('src/utils/cardPrint.js', 'utf8')
ujiBenar('cardPrint mengekspor CardsToPdf', cardPrintSrc.includes('export async function exportCardsToPdf'))
ujiBenar('Halaman Kartu ID memakai exportCardsToPdf', kartuSrc.includes('exportCardsToPdf'))
ujiBenar('Halaman Kartu ID memakai layout cr80', kartuSrc.includes("layout: 'cr80'"))

// ============================================================================
// 8. PDF VEKTOR: DUA MUKA TIDAK MELEMPAR ERROR
// ============================================================================
// Regresi bug lama: drawCard memakai `logo`/`logoY` yang tidak dideklarasikan,
// sehingga ekspor PDF gagal (ReferenceError) padahal layar baik-baik saja.
// Sekarang drawCardFront & drawCardBack diuji langsung: keduanya harus
// menghasilkan tinggi muka = tinggi kartu CR80 potrait.
const { drawCardFront, drawCardBack } = await serverImportCardPrint()
const { jsPDF } = await import('jspdf')

function serverImportCardPrint() {
  // cardPrint.js mengimpor './download.js' yang menyentuh DOM saat dipanggil;
  // pengujian hanya memanggil dua fungsi gambar, jadi modul dimuat apa adanya.
  return import('../src/utils/cardPrint.js')
}

const docUji = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [CARD_SIZE_MM.width, CARD_SIZE_MM.height] })
const { cardPalette } = await import('../src/data/cardPalette.js')
const paletUji = cardPalette('blue')
const unitUji = state.units.find((u) => u.id === staff.unitId)

let tinggiDepan = null
let tinggiBelakang = null
let galatPdf = null
try {
  tinggiDepan = drawCardFront(docUji, baris, state.settings, unitUji, {
    x: 0, y: 0, width: CARD_SIZE_MM.width, photoDataUrl: null, palette: paletUji,
  })
  tinggiBelakang = drawCardBack(docUji, baris, state.settings, {
    x: 0, y: 0, width: CARD_SIZE_MM.width, palette: paletUji, unit: unitUji,
  })
} catch (error) {
  galatPdf = error?.message || String(error)
}

ujiBenar('PDF muka depan tidak melempar error', galatPdf === null, galatPdf || '')
ujiBenar('PDF muka belakang tidak melempar error', galatPdf === null, galatPdf || '')
uji('Tinggi muka depan PDF = tinggi kartu', tinggiDepan, CARD_SIZE_MM.height)
uji('Tinggi muka belakang PDF = tinggi kartu', tinggiBelakang, CARD_SIZE_MM.height)

console.log('UJI KARTU ID + QR PRESENSI (MOBILE)')
console.log('='.repeat(116))
for (const baris of rincian) console.log(baris)
console.log('='.repeat(116))
console.log(`Total: ${lulus + gagal}  |  Lulus: ${lulus}  |  Gagal: ${gagal}`)

if (gagal > 0) {
  console.error('\nPENGUJIAN GAGAL')
  process.exit(1)
}
console.log('\nSELURUH SKENARIO LULUS')