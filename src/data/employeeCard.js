// Model tabel employee_card.
//
// Pemisahan ini disengaja: data pegawai (nama, jabatan, unit, foto, NIY)
// TIDAK pernah disalin ke sini. Kartu hanya menyimpan metadata penerbitan
// yang tidak ada di data pegawai — QR, barcode, masa berlaku, dan riwayat
// cetak. Semua isi kartu lain di-render langsung dari state.staff, sehingga
// begitu ada edit di Data Guru/Pegawai, kartu di halaman Cetak Kartu ID ikut
// berubah tanpa ada langkah sinkronisasi manual.
//
// Bentuk baris (siap dipindah ke backend tanpa perubahan pemanggil):
//   id              kode kartu (CARD-{employee_id})
//   employee_id     relasi ke staff.id
//   qr_code         payload QR, format SIMPRESPEG-{NIY}
//   barcode         payload barcode 1D, format NIY (fallback id)
//   issued_date     tanggal terbit (YYYY-MM-DD)
//   expired_date    masa berlaku (YYYY-MM-DD)
//   printed_count   berapa kali kartu dicetak
//   last_printed_at waktu cetak terakhir (ISO string)

import { getEmployeeGreeting } from './sapaanPegawai.js'

export const CARD_QR_PREFIX = 'SIMPEG-'
export const CARD_QR_PREFIX_LABEL = 'Attin Smartschool System'

// Ukuran kartu PVC CR80 (ID-1) dalam orientasi POTRAIT.
//
// Kartu fisik tidak berubah — CR80 tetap 85.60 x 53.98 mm, hanya dicetak
// tegak (diputar 90°): lebar 53.98 mm, tinggi 85.60 mm. Jadi kartu PVC yang
// sudah dipakai dan printer direct-to-card tetap bisa dipakai tanpa ganti.
// Pola ini juga persis kartu ID pada dua gambar referensi.
export const CARD_SIZE_MM = { width: 53.98, height: 85.6 }
export const CARD_ORIENTATION = 'portrait'

// Geometri kartu dalam satuan "em".
//
// 1 em = lebar kartu / emPerWidth = 53.98 / 24.78 = 2.178 mm — nilai em yang
// SAMA dengan kartu landscape sebelumnya (85.6 / 39.3 = 2.178 mm). Dengan
// begitu ukuran fisik QR (22.2 mm) dan barcode (7.2 mm) tidak berubah
// sama sekali, syarat pemindaian kiosk tetap terpenuhi.
//
// Semua ukuran (font, tinggi barcode, sisi QR) ditulis sebagai kelipatan em
// supaya satu komponen bisa dipakai dua kali tanpa perubahan prop: di layar
// mengikuti lebar kolom grid, di cetak mengikuti ukuran kertas CR80 yang asli.
//
// Angka di sini dipakai bersama oleh kartu di DOM (EmployeeIdCard) dan gambar
// vektor di PDF (utils/cardPrint.js), sehingga hasil "Unduh PDF" dan hasil
// "Cetak Terpilih" tidak mungkin berbeda proporsi.
//
// Syarat dimensi fisik yang dijaga:
//   QR  10.2 em = 22.2 mm  (minimal untuk pemindaian cepat dari kartu saku)
//   Bar  3.3 em  = 7.2 mm  (tinggi minimum Code 128 yang aman dipindai)
export const EM_PER_WIDTH = 24.78
export const MM_PER_EM = CARD_SIZE_MM.width / EM_PER_WIDTH

export function emToMm(em) {
  return em * MM_PER_EM
}

export function mmToEm(mm) {
  return mm / MM_PER_EM
}

// Geometri dua muka.
//
// `front` — logo unit, foto tengah berwarna, nama, jabatan, NIY/NIP, unit.
// `back`  — QR 22.2 mm, barcode 39.2 x 7.2 mm, wordmark, wave berlapis.
//
// Tinggi kartu = 85.6 mm = 39.30 em (1 em = 2.1781 mm).
export const CARD_GEOMETRY = {
  front: {
    padX: 1.25,
    header: 3.15,
    headerTop: 1.85,
    gap: 0.95,

    // Logo unit + subjudul yayasan di header
    logo: 2.55,
    headerLabel: 0.56,
    headerTitle: 0.92,

    // Slot lanyard terpusat di tepi atas kartu
    slotTop: 0.85,
    slotW: 3.1,
    slotH: 0.55,

    // Foto berwarna tepat di tengah (rasio potret modern) — 13.6 x 16.8 em = 29.6 x 36.6 mm
    photoTop: 5.5,
    photoW: 13.6,
    photoH: 16.8,
    photoRadius: 1.35,
    photoBorder: 0.18,

    // Teks vertikal tipis di tepi kiri (jabatan)
    sideText: 0.68,
    sideTextX: 1.05,

    // Blok identitas rata tengah di bawah foto
    identityTop: 23.35,
    name: 1.5,
    nameLine: 1.18,
    role: 0.9,
    meta: 0.75,
    badge: 0.68,

    // Pil aksen di bawah nama
    pill: 0.42,
    pillW: 5.0,
    pillGap: 0.36,

    // Pita identitas di kaki kartu
    validBar: 2.95,
    validLabel: 0.62,
    validValue: 0.82,
  },

  back: {
    padX: 1.25,
    gap: 0.55,

    // Slot lanyard + header unit kompak di atas QR
    slotTop: 0.85,
    slotW: 3.1,
    slotH: 0.55,
    headerTop: 1.85,
    logo: 2.15,
    headerTitle: 0.86,

    // QR 22.2 mm dengan quiet zone 4 modul (dibiarkan oleh QRCodeSvg)
    qrTop: 4.55,
    qr: 10.2,
    qrLabel: 0.43,
    qrLabelGap: 0.45,
    qrPanelPad: 0.55,
    pillTop: 15.2,
    pillW: 16.5,
    pillH: 1.28,

    // Barcode 39.2 x 7.2 mm
    barcodeTop: 17.1,
    barcodeW: 18.0,
    barcodeH: 3.3,
    barcodeText: 0.66,

    // Wordmark + wave berlapis di kaki muka belakang
    wordmark: 2.6,
    tagline: 0.58,
    wave: 14.5,
    cardId: 0.62,
  },
}

// Masa berlaku default kartu pegawai.
export const DEFAULT_VALIDITY_YEARS = 2
export const VALIDITY_YEAR_OPTIONS = [1, 2, 3, 5]

// Nilai status kepegawaian yang dikelompokkan menjadi label di kartu.
const TETAP_LABELS = ['PNS', 'GTT', 'Guru Tetap Yayasan', 'Pegawai Tetap Yayasan', 'Tetap', 'PNS/GTT', 'ASN']
const KONTRAK_LABELS = ['Guru Kontrak', 'Pegawai Kontrak', 'Kontrak', 'PKWT', 'PKK', 'Kontrak / PKWT', 'CS']
const MAGANG_LABELS = ['Guru Magang', 'Pegawai Magang', 'Magang']
const HONORER_LABELS = ['Honorer', 'Honorarium', 'Lembaga']

export const CARD_STATUS_LABELS = ['Tetap', 'Kontrak', 'Magang', 'Honorer']

/**
 * Petrolah kepegawaian -> label kelompok yang dipakai di kartu.
 * Nilai di luar daftar baku dikembalikan apa adanya supaya data baru dari
 * form/import tidak pernah hilang informasinya.
 */
export function statusKepegawaianGroup(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return '-'
  const upper = raw.toUpperCase()
  if (MAGANG_LABELS.some((l) => upper.includes(l.toUpperCase()))) return 'Magang'
  if (HONORER_LABELS.some((l) => upper.includes(l.toUpperCase()))) return 'Honorer'
  if (KONTRAK_LABELS.some((l) => upper.includes(l.toUpperCase()))) return 'Kontrak'
  if (TETAP_LABELS.some((l) => upper.includes(l.toUpperCase()))) return 'Tetap'
  return raw
}

// Warna badge sesuai kelompok (mengikuti palet SimPres di tailwind.config.js).
export const CARD_STATUS_STYLES = {
  Tetap: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Kontrak: 'bg-sky-50 text-sky-700 border-sky-200',
  Magang: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Honorer: 'bg-amber-50 text-amber-800 border-amber-200',
  '-': 'bg-surface-container text-on-surface-variant border-outline/30',
}

export function cardStatusStyle(value) {
  return CARD_STATUS_STYLES[statusKepegawaianGroup(value)] || CARD_STATUS_STYLES['-']
}

// Kode singkat unit untuk badge logo pada kartu: "UNT-SD-02" -> "SD".
// Bagian angka-only dibuang supaya badge tidak pernah jadi "SD0".
export function shortUnitCode(unit) {
  const source = String(unit?.kode || unit?.nama || 'U')
  const parts = source
    .split('-')
    .filter((part) => part && !/^UNT$/i.test(part) && !/^\d+$/.test(part))
  return parts.join('').slice(0, 3).toUpperCase() || 'U'
}

/**
 * Resolusi URL logo unit pada kartu ID (satu sumber kebenaran DOM & PDF).
 * Urutan prioritas:
 *   1. settings.logoPerUnit[unit.id] (logo unit kustom di Pengaturan Global)
 *   2. unit.logo
 *   3. settings.logo (logo resmi institusi/aplikasi sebagai cadangan)
 */
export function resolveUnitLogo(unit, settings) {
  const unitId = String(unit?.id || '').trim().toLowerCase()
  const perUnit = unitId ? String(settings?.logoPerUnit?.[unitId] || '').trim() : ''
  if (perUnit) return perUnit
  const own = String(unit?.logo || '').trim()
  if (own) return own
  return String(settings?.logo || '').trim()
}

/**
 * PAYLOAD QR PEGAWAI — SATU-SUMBER-KEBENARAN
 *
 * Ada dua fitur yang memakai QR pegawai:
 *   1. Kartu ID PVC (yang dicetak Superadmin dan diunduh dari mobile)
 *   2. Halaman "QR Presensi" di mobile
 *
 * Keduanya WAJIB menampilkan kode yang sama persis, karena satu kode dipakai
 * untuk dua hal sekaligus: memindai di kios presensi dan mengidentifikasi
 * pegawai. Kalau kedua halaman menghitung payload-nya sendiri, kode bisa
 * berbeda dan hasil pindai tidak akan cocok dengan kartu yangPegawai pegang.
 *
 * Karena itu tidak ada lagi QR kedua. Semua tempat memanggil
 * `employeeQrPayload()`; `cardQrValue()` hanyalah nama lama yang dipertahankan
 * supaya pemanggil lama tidak rusak.
 *
 * Format: SIMPRESPEG-{NIY}, dengan id sebagai cadangan untuk pegawai yang
 * datanya belum lengkap.
 */
export function employeeQrPayload(staff) {
  if (!staff) return ''
  const niy = String(staff.niy ?? '').trim()
  const nip = String(staff.nip ?? '').trim()
  if (niy || nip) return `${CARD_QR_PREFIX}${niy || nip}`
  return `${CARD_QR_PREFIX}${staff.id}`
}

/** Alias lama (dipakai CetakKartuIdPage, kartu, dan toolbar). */
export function cardQrValue(staff) {
  return employeeQrPayload(staff)
}

/**
 * Identitas yang dikodekan di QR, dipecah untuk ditampilkan di layar.
 * `qrValue()` harus sama persis dengan yang digambar QRCodeSvg.
 */
export function employeeQrInfo(staff) {
  const value = employeeQrPayload(staff)
  const identitas = value.startsWith(CARD_QR_PREFIX) ? value.slice(CARD_QR_PREFIX.length) : value
  const niy = String(staff?.niy ?? '').trim()
  const nip = String(staff?.nip ?? '').trim()
  return {
    value,
    prefix: CARD_QR_PREFIX,
    identitas,
    // Field mana yang dipakai sebagai identitas, untuk ditampilkan ke pengguna.
    sumber: niy ? 'NIY' : (nip ? 'NIP' : 'ID pegawai'),
  }
}

/** Payload barcode 1D: NIY, NIP, atau id sebagai cadangan. */
export function cardBarcodeValue(staff) {
  if (!staff) return ''
  const niy = String(staff.niy ?? '').trim()
  if (niy) return niy
  const nip = String(staff.nip ?? '').trim()
  if (nip) return nip
  return String(staff.id)
}

/** Foto pegawai dibaca dari field yang benar-benar ada di store. */
export function cardPhotoOf(staff) {
  if (!staff) return ''
  return String(staff.foto || staff.photo || staff.fotoUrl || staff.avatar || '').trim()
}

export function toDateInputValue(date) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayISO() {
  return toDateInputValue(new Date())
}

export function addYears(isoDate, years) {
  const [y, m, d] = String(isoDate || todayISO()).split('-').map(Number)
  const date = new Date(y || 1970, (m || 1) - 1, d || 1)
  date.setFullYear(date.getFullYear() + (Number(years) || DEFAULT_VALIDITY_YEARS))
  return toDateInputValue(date)
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

export function formatDateID(isoDate) {
  const value = String(isoDate || '').trim()
  if (!value) return '-'
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return value
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`
}

export function formatDateTimeID(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${formatDateID(toDateInputValue(date))}, ${hours}:${minutes}`
}

/**
 * Baris employee_card untuk satu pegawai. Dipakai saat store diinisialisasi
 * dan setiap kali ada pegawai baru masuk, sehingga tabel kartu tidak pernah
 * kosong untuk pegawai yang datanya sudah lengkap.
 */
export function buildEmployeeCard(staff, { issuedDate = todayISO(), validityYears = DEFAULT_VALIDITY_YEARS } = {}) {
  return {
    id: `CARD-${staff.id}`,
    employee_id: staff.id,
    qr_code: cardQrValue(staff),
    barcode: cardBarcodeValue(staff),
    issued_date: issuedDate,
    expired_date: addYears(issuedDate, validityYears),
    printed_count: 0,
    last_printed_at: null,
  }
}

export function buildEmployeeCards(staffList, options) {
  return (staffList || []).map((staff) => buildEmployeeCard(staff, options))
}

/**
 * Gabungkan baris employee_card dengan data pegawai terkini.
 * Kartu selalu membaca nama/jabatan/unit/foto dari store, sehingga perubahan
 * data pegawai langsung tercermin tanpa menyentuh tabel kartu.
 */
export function mergeCardWithStaff(card, staff) {
  return {
    card: card || buildEmployeeCard(staff),
    staff,
    qr: cardQrValue(staff),
    barcode: cardBarcodeValue(staff),
    photo: cardPhotoOf(staff),
    initials: initialsForCard(staff.name),
    statusGroup: statusKepegawaianGroup(staff.statusPegawai),
    // Sapaan dihitung sekali di sini (gender + unit), lalu dipakai kartu ID
    // maupun area cetak supaya keduanya tidak pernah berbeda.
    greeting: getEmployeeGreeting(staff),
  }
}

export function initialsForCard(name) {
  const parts = String(name || '').split(/[\s,]+/).filter(Boolean)
  return (parts.slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase()
}

// Layout cetak yang tersedia. Kolom x baris menentukan isi satu lembar A4.
//
// Kartunya berdua muka (depan + belakang), jadi:
//   - cr80 : satu kartu per halaman, 2 halaman per kartu (halaman 1 muka depan,
//            halaman 2 muka belakang) — untuk printer kartu direct-to-card.
//   - a4-* : satu lembar berisi muka depan semua kartu, lembar berikutnya
//            berisi muka belakang dengan urutan kolom dibalik dan tiap kartu
//            diputar 180°, sehingga saat kertas dibalik sisi panjang, backs
//            pas dengan fronts.
export const PRINT_LAYOUTS = [
  { value: 'cr80', label: 'CR80 Potrait (53.98 x 85.60 mm) · 1 kartu/halaman', columns: 1, rows: 1, pageFormat: 'card' },
  { value: 'a4-9', label: 'A4 — 9 kartu per lembar (3 x 3)', columns: 3, rows: 3, pageFormat: 'a4' },
  { value: 'a4-6', label: 'A4 — 6 kartu per lembar (2 x 3)', columns: 2, rows: 3, pageFormat: 'a4' },
]

export function printLayoutByValue(value) {
  return PRINT_LAYOUTS.find((l) => l.value === value) || PRINT_LAYOUTS[0]
}
