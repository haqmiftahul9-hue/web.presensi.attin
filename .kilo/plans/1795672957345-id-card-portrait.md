# Rencana: Kartu ID Pegawai Potrait (Muka Depan + Muka Belakang)

## Ringkasan

Halaman **Cetak Kartu ID** (Superadmin) saat ini mencetak kartu **landscape** (CR80 85.60 x 53.98 mm)
dengan foto, QR, dan barcode semuanya muat di **satu** muka. Permintaan: kartu jadi **potrait**,
tampilan meniru dua gambar referensi, **QR + barcode di muka belakang**, **foto + identitas + logo
di muka depan**.

Keputusan yang sudah dikunci (lewat pertanyaan ke pengguna):
1. **Ukuran**: CR80 yang sama persis, dirotasi → **53.98 x 85.60 mm** (PVC & printer direct-to-card
   tidak berubah).
2. **Cetak A4**: 1 lembar muka depan + 1 lembar muka belakang (9 kartu/lembar, grid 3x3).
3. **Warna**: mengikuti **tema aktif aplikasi** (biru SIMPEG default; hijau/ungu/rose/amber/teal sesuai
   Appearance) — persis seperti contoh: contoh 1 = tema Ungu, contoh 2 = tema Hijau.

## Analisis dua gambar referensi

**Referensi 1 — "three wise" (ungu):**
- Muka depan (kartu kiri): latar ungu solid + bentuk diagonal bersudut, logo kiri-atas, teks
  **vertikal** di tepi kiri ("DESIGNER"), foto hitam-putih gaya terpotong (cut-out),
  **nama besar tebal** di bawah-kiri, pil aksen ungu di bawah nama.
- Muka belakang (kartu kanan): area atas putih, logo, **kode QR besar** di panel bingkai ungu,
  tombol pill "CONNECT", **wordmark raksasa** ("MEDIA") di bawah dengan bentuk gelombang ungu.

**Referensi 2 — "minim care" (hijau):**
- Muka depan (kartu kanan): gradient hijau muda→pekat, **foto sudut kanan-atas**, logo vertikal di
  tepi kiri, **nama besar** di bawah-kiri, jabatan di bawahnya, **QR kecil** di kotak putih
  kanan-bawah.
- Muka belakang (kartu kiri): hijau pekat + **pola tekstur** (daun/garis), **logo monogram besar**
  di tengah.

**Elemen yang diadopsi (rumus-common kedua contoh):**

| Elemen | Referensi | Rencana |
|---|---|---|
| Orientasi | potrait | 53.98 x 85.60 mm |
| Muka depan | foto + nama besar + jabatan + logo + bentuk diagonal | Muka depan: foto, nama, jabatan, NIY/NIP, badge status, logo, pita validitas |
| Teks vertikal | "DESIGNER" / "minim care" di tepi kiri | Jabatan dicetak vertikal di tepi kiri muka depan |
| Muka belakang | QR + logo + wordmark/pola | QR 22 mm + barcode + wordmark "SIMPEG" + pola diagonal |
| Aksen | pil di bawah nama, bentuk diagonal, wave | Pil aksen di bawah nama, 2 sudut diagonal, wave di bawah wordmark |
| Sudut | membulat | radius ~3 mm, sama di DOM & PDF |

## Arsitektur keputusan

**Satu sumber kebenaran untuk warna & geometri.** Contoh 1 & 2 memakai warna brand berbeda; kartu di
sini harus bisa mengikuti 6 tema aplikasi, dan hasil PDF **wajib identik** dengan hasil cetak
(kontrak yang sudah ada di `employeeCard.js`).

- `src/data/cardPalette.js` (BARU) — palet per tema sebagai **hex** + RGB, dipakai:
  - DOM → disuntikkan sebagai CSS custom property per kartu (`--card-*`), bukan class Tailwind,
    supaya DOM & PDF tidak pernah berbeda.
  - PDF → array RGB langsung ke jsPDF.
- Geometri tetap di `CARD_GEOMETRY` (`src/data/employeeCard.js`) dalam satuan **em**, sekarang
  untuk orientasi potrait.

**Skala em dipertahankan secara fisik.** Landscape lama: `EM_PER_WIDTH = 39.3` → 1 em = 2.178 mm.
Potrait baru: lebar 53.98 mm, tinggi 85.60 mm. Agar ukuran fisik QR (22.2 mm) dan barcode
(7.2 mm) **tidak berubah** (syarat pemindaian kiosk), 1 em tetap **2.178 mm**:
`EM_PER_WIDTH = 53.98 / 2.178 = 24.78` → tinggi kartu = 85.6 / 2.178 = **39.30 em**.
CSS `--sp-em` berubah dari `2.5445cqw` (=100/39.3) menjadi **`4.0355cqw`** (=100/24.78), dengan
fallback `2.178mm`.

**Dua muka = dua komponen.** `CardFace` dipecah jadi `CardFront` + `CardBack`; keduanya dipakai
oleh preview layar, area cetak, dan PDF exporter.

**Pemisahan isi muka.** QR & barcode HANYA di muka belakang. Foto, nama, jabatan, NIY/NIP, badge
status, logo, masa berlaku di muka depan. Nomor kartu & tanggal terbit ikut ke muka belakang
(area barcode) supaya muka depan bersih seperti contoh.

## Geometri potrait (em, 1 em = 2.178 mm; kartu 24.78 x 39.30 em)

Muka depan:
```
padX            0.9      header (logo + wordmark)   4.2
photoW          12.6     foto (rasio 4:5)  12.6 x 15.8
photoH          15.8     name 1.62 / role 1.00 / meta 0.80
name            1.62     pil aksen  0.55
role            1.00     validUntil bar  3.2
meta            0.80     lanyard slot  2.6 x 0.7
pill            0.55
validBar        3.2
```
Muka belakang:
```
padX            0.9      qr 10.2  (= 22.2 mm)   qrLabel 0.48
qr              10.2     barcode 18.0 x 3.3 (= 39.2 x 7.2 mm)
qrLabel         0.48     barcodeText 0.66
qrLabelGap      0.14     wordmark 2.90 / tagline 0.62
barcodeW        18.0     wave block 8.4
barcodeH         3.3
barcodeText      0.66
wordmark        2.90
tagline          0.62
```

> Angka di atas adalah target awal; penyetelan akhir dilakukan saat implementasi dengan
> mengecek ulang ukuran cetak (mm) — bukan dengan mata.

## Tugas implementasi

### T1 — Sumber kebenaran palet (BARU)
**File:** `src/data/cardPalette.js`
- `CARD_PALETTES = { blue, green, rose, amber, purple, teal }` — tiap entri: `primary`,
  `primaryDeep`, `primaryStrong`, `accent`, `soft`, `border`, `muted`, `ink`, `onPrimary`, plus
  `wave` (warna wave di muka belakang).
- `cardPalette(themeId)` → entri; fallback `blue`.
- `paletteToCssVars(palette)` → objek `{ '--card-primary': ... }` untuk disuntik ke DOM.
- `hexToRgb(hex)` untuk sisi PDF.
- Nilai diambil dari `src/index.css` blok `:root[data-color-theme='...']` (terverifikasi:
  blue #323d8f, green #15803d, rose #be123c, amber #b45309, purple #7c3aed, teal #0d9488).

### T2 — Tema aktif tanpa provider
**File:** `src/context/AppearanceContext.jsx`
- Tambah `useAppearanceOptional()` → mengembalikan `{ colorTheme: 'blue', ... }` bila
  `AppearanceProvider` tidak ada (dipakai SSR test), tidak melempar error.
- Kartu memanggil hook ini → `colorTheme` menentukan palet.

### T3 — Geometri & ukuran potrait
**File:** `src/data/employeeCard.js`
- `CARD_SIZE_MM = { width: 53.98, height: 85.6 }` + `CARD_ORIENTATION = 'portrait'`.
- `EM_PER_WIDTH = 24.78`; `MM_PER_EM` turun otomatis jadi 2.178 mm.
- `CARD_GEOMETRY` → dipecah `CARD_GEOMETRY.front` / `CARD_GEOMETRY.back` (angka di atas).
- `PRINT_LAYOUTS` → 3 layout:
  - `cr80` — "CR80 Potrait (53.98 x 85.60 mm) · 1 kartu/halaman, 2 halaman per kartu",
    `pageFormat: 'card'`.
  - `a4-9` — "A4 — 9 kartu per lembar (3 x 3)", `pageFormat: 'a4'`.
  - `a4-6` — "A4 — 6 kartu per lembar (2 x 3)", `pageFormat: 'a4'`.
  (Jumlah tetap 3 → assertion `PRINT_LAYOUTS.length === 3` di test tetap sah.)
- `cardBarcodeValue` & `employeeQrPayload` **tidak berubah** (payload QR wajib identik dengan
  halaman QR Presensi).

### T4 — Komponen muka depan & belakang
**File:** `src/components/cards/EmployeeIdCard.jsx`
- `CardFront({ row, settings, unit, palette })`:
  - Latar: gradient `primaryDeep → primary` + 2 sudut diagonal (SVG `polygon`) warna `primary` &
    `accent` opasitas rendah — meng.adopsi bentuk diagonal contoh 1.
  - Header: chip putih membulat berisi `YayasanLogo` (logo `settings.logo`) + wordmark
    `settings.namaAplikasi` ("SIMPEG").
  - Slot lanyard kecil di tengah atas (seperti klip pada kedua contoh).
  - Foto: `12.6 x 15.8 em`, `border-radius 0.8em`, border putih 0.15em; fallback monogram inisial
    (pola yang sudah ada, dipertahankan).
  - Teks vertikal di tepi kiri: jabatan (`staff.role`), `writing-mode: vertical-rl`, tracking lebar.
  - Nama: `1.62em` bold, wrap 2 baris.
  - Jabatan: `1.00em` semibold, warna aksen.
  - Baris meta: NIY + NIP (mono, `0.80em`) dan badge status kepegawaian (pil kecil).
  - Pil aksen di bawah nama (pill ungu/hiyau seperti contoh).
  - Pita validitas: "Berlaku s/d …" + nomor kartu, bar tinggi `3.2 em` di kaki kartu.
- `CardBack({ row, settings, unit, palette })`:
  - Latar: `primary` solid + pola diagonal halus (garis-garis tipis, `wave` accent) + shape wave
    besar di bawah (seperti "MEDIA" pada contoh 1).
  - Panel QR: kotak putih membulat berisi `QRCodeSvg` 10.2 em (22.2 mm) + label "SIMPEG".
  - Barcode: `18.0 x 3.3 em` + teks nilai NIY mono (latar putih, quiet zone aman).
  - Wordmark "SIMPEG" besar + tagline "Sistem Presensi Kepegawaian Terpadu" di atas wave.
  - Nomor kartu & "Terbit …" kecil.
- `EmployeeIdCard` (layar): preview **berpasangan** — muka depan + muka belakang berdampingan
  seperti dua gambar referensi, proporsi potrait `aspect-[53.98/85.6]`.
- `EmployeeIdCardPrint` (cetak): dua varian `EmployeeIdCardPrint` untuk muka depan & belakang,
  dikunci `53.98mm x 85.6mm`.

### T5 — CSS skala & warna
**File:** `src/index.css`
- `--sp-em: 4.0355cqw` (dari 2.5445cqw) + fallback `@supports` → `2.178mm`.
- Semua `--sp-*` tetap mengikuti `CARD_GEOMETRY` (nilai em sama, hanya satuan em yang berubah).
- Blok baru `.sp-card-face` / `.sp-card-back` untuk gradient, sudut diagonal, wave, pill aksen,
  dan vars `--card-*` yang disuntikkan per palet.
- `@media print`: allowance untuk 2 halaman per kartu pada layout `cr80`
  (`page-break-after` per muka).

### T6 — Area cetak: depan + belakang
**File:** `src/components/cards/CardPrintSheet.jsx`
- `cr80`: untuk tiap kartu → 1 halaman muka depan, lalu 1 halaman muka belakang (2 halaman/kartu).
- `a4-9` / `a4-6`: 1 lembar berisi semua muka depan, 1 lembar berikutnya berisi semua muka
  belakang dengan **urutan kolom dibalik dan tiap kartu diputar 180°**, sehingga saat kertas
  dibalik sisi panjang, backs pas dengan fronts.
- `@page` di `CetakKartuIdPage.jsx` ikut ukuran potrait (`53.98mm 85.6mm` untuk cr80).

### T7 — PDF exporter (vektor, sama dengan cetak)
**File:** `src/utils/cardPrint.js`
- `drawCard` dipecah jadi `drawCardFront` + `drawCardBack` memakai `CARD_GEOMETRY.front/back`
  dan palet RGB (pakai `cardPalette(themeId)`; `exportCardsToPdf` menerima opsi `themeId`).
- QR & barcode tetap vektor (`drawQr`/`drawBarcode` tak berubah) → tetap tajam & bisa dipindai.
- Ekspor menghasilkan 2 halaman per kartu (cr80) atau 2×N halaman A4 (depan lalu belakang).
- **Bug existing yang ikut diperbaiki**: `drawCard` memakai `logo` & `logoY` yang **tidak pernah
  dideklarasikan** → `ReferenceError: logo is not defined` saat ekspor PDF (terverifikasi lewat
  reproduce). Struktur baru eliminating bug ini.

### T8 — Halaman & mobile
**File:** `src/pages/CetakKartuIdPage.jsx`
- `pageStyleFor()` memakai ukuran potrait; teks pedoman cetak diperbarui (orientasi potrait,
  aturan duplex sisi panjang, urutan muka depan/belakang).
**File:** `src/pages/mobile/MobileKartuIdPage.jsx`
- Preview pasangan depan/belakang, rasio potrait, label ukuran "CR80 53.98 × 85.6 mm".
- Ekspor PDF memakai `layout: 'cr80'` (tetap) → kini 2 halaman.

### T9 — Test
**File:** `scripts/test-kartu-qr.mjs` (diperbarui, bukan dihapus)
- Assertion ukuran: `CARD_SIZE_MM.width === 53.98`, `height === 85.6`.
- `PRINT_LAYOUTS.length === 3` tetap.
- Label layout memuat "53.98 x 85.60 mm".
- Tambah assertion baru:
  - Muka depan memuat foto + nama + jabatan + NIY, **tidak** memuat QR maupun barcode.
  - Muka belakang memuat QR + barcode + nomor kartu, **tidak** memuat foto.
  - QR pada muka belakang = payload yang sama dengan halaman QR Presensi (nilai tak berubah).
  - `drawCard` PDF tidak melempar error (regresi bug `logo`).
- Jalankan `npm run test:kartu-qr` + `npm test` penuh.

## Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| QR/barcode jadi tidak bisa dipindai (ukuran/focus berubah) | Ukuran fisiki dipertahankan: QR 22.2 mm, barcode 7.2 mm; quiet zone 4 modul & 10 modul tidak disentuh; dicek ulang ukuran mm saat implementasi |
| DOM & PDF meleset (tampilan beda) | Satu sumber angka (`CARD_GEOMETRY`) & satu sumber warna (`cardPalette.js`); kedua renderer memakai angka yang sama |
| Orange "Muka depan" jadi 2 halaman pada printer yang hanya 1 sisi | Panduan cetak eksplisit di halaman: cetak muka depan dulu, balik kertas, cetak muka belakang |
| Kartu jadi terlalu sempit untuk nama panjang | Nama wrap 2 baris + `text-overflow` aman; uji nama terpanjang dari data seed ("Erianto, S.Ag, M.Pd.I", "Wisna Yunita, S.Pd") |
| Grid A4 3x3 tidak pas | 53.98 x 85.6 mm → 3 kolom = 161.9 mm (dari 210), 3 baris = 256.8 mm (dari 297); muat dengan margin |

## Di luar cakupan

- Kartu elektronik/NFC, enkripsi, atau tanda tangan digital.
- Ganti kartu PVC/fisik (ukuran CR80 tetap sama, hanya orientasi cetak).
- Data pegawai, alur approval, dan hak akses **tidak** berubah — hanya rendering & pencetakan.
