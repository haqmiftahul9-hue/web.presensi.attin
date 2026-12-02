// Palet kartu ID — SATU-SUMBER-KEBENARAN WARNA.
//
// Kartu ID tercetak, jadi warnanya harus bisa mengikuti tema aplikasi yang aktif
// (biru SIMPEG, hijau, ungu, rose, amber, teal) — persis seperti dua gambar
// referensi: contoh "three wise" memakai tema Ungu, contoh "minim care" memakai
// tema Hijau.
//
// Kenapa file ini, bukan class Tailwind di komponen kartu?
//   1. Kartu yang sama digambar DUA kali: di DOM (layar + area cetak) dan di
//      PDF (jsPDF). Kalau DOM memakai `bg-primary` sementara PDF memakai array
//      RGB, keduanya pasti lama-lama berbeda.
//   2. jsPDF tidak bisa membaca CSS custom property. Satu-satunya cara supaya
//      dua hasil render benar-benar sama adalah satu daftar warna yang dibaca
//      kedua renderer.
//
// Semua warna diambil dari blok `:root[data-color-theme='...']` di src/index.css
// (mode terang — yang Relevant untuk dicetak di atas kertas putih).

/**
 * Palet per tema. Field:
 *   primary       warna utama brand (latar muka depan)
 *   primaryDeep   warna lebih pekat untuk gradient/diagonal
 *   primaryStrong warna paling pekat (teks di atas primary)
 *   accent        warna aksen terang (pil, wave, garis QR)
 *   accentSoft    aksen transparan untuk glow/blob dekoratif
 *   soft          tint paling terang (chip putih, panel)
 *   border        garis tipis
 *   muted         teks sekunder
 *   ink           teks utama di atas dasar terang
 *   onPrimary     teks di atas warna primary
 *   wave          warna bentuk gelombang di muka belakang
 *   light         putih / mendekati putih
 */
export const CARD_PALETTES = {
  blue: {
    primary: '#2f3a8c',
    primaryDeep: '#161c4a',
    primaryStrong: '#0e1338',
    accent: '#4f6ef7',
    accentSoft: 'rgba(111, 139, 255, 0.42)',
    soft: '#eef0fc',
    border: '#d2dcfa',
    muted: '#52608a',
    ink: '#20243a',
    onPrimary: '#ffffff',
    wave: '#24307e',
    light: '#ffffff',
  },
  green: {
    primary: '#15803d',
    primaryDeep: '#05392a',
    primaryStrong: '#032a1e',
    accent: '#22c55e',
    accentSoft: 'rgba(74, 222, 128, 0.40)',
    soft: '#edf4ef',
    border: '#cfe0d6',
    muted: '#4a6b56',
    ink: '#1a2b21',
    onPrimary: '#ffffff',
    wave: '#0a4a26',
    light: '#ffffff',
  },
  rose: {
    primary: '#be123c',
    primaryDeep: '#7f1030',
    primaryStrong: '#5c0a24',
    accent: '#fb7185',
    accentSoft: 'rgba(253, 164, 175, 0.42)',
    soft: '#fdf2f4',
    border: '#f0d4da',
    muted: '#8a5560',
    ink: '#2a1119',
    onPrimary: '#ffffff',
    wave: '#8f0f32',
    light: '#ffffff',
  },
  amber: {
    primary: '#b45309',
    primaryDeep: '#6d2f0b',
    primaryStrong: '#4a1e05',
    accent: '#f59e0b',
    accentSoft: 'rgba(252, 211, 77, 0.42)',
    soft: '#fdf6ec',
    border: '#eddcc0',
    muted: '#7f6535',
    ink: '#2a1c0c',
    onPrimary: '#ffffff',
    wave: '#81350b',
    light: '#ffffff',
  },
  purple: {
    primary: '#7c3aed',
    primaryDeep: '#3f1678',
    primaryStrong: '#2c0f57',
    accent: '#c084fc',
    accentSoft: 'rgba(216, 180, 254, 0.44)',
    soft: '#f3f0fc',
    border: '#ddd5f5',
    muted: '#6a5a8f',
    ink: '#241338',
    onPrimary: '#ffffff',
    wave: '#4c1d95',
    light: '#ffffff',
  },
  teal: {
    primary: '#0d9488',
    primaryDeep: '#0b4f4a',
    primaryStrong: '#073b37',
    accent: '#2dd4bf',
    accentSoft: 'rgba(94, 234, 212, 0.40)',
    soft: '#eef6f5',
    border: '#cfe5e2',
    muted: '#4a6f6a',
    ink: '#102a27',
    onPrimary: '#ffffff',
    wave: '#0b5751',
    light: '#ffffff',
  },
}

export const DEFAULT_CARD_THEME = 'blue'

/**
 * Palet untuk sebuah tema. Tema tak dikenal (mis. data lama / SSR tanpa
 * AppearanceProvider) jatuh ke tema biru — kartu tetap tercetak, tidak pernah
 * gagal dirender.
 */
export function cardPalette(themeId) {
  const id = String(themeId || '').trim()
  return CARD_PALETTES[id] || CARD_PALETTES[DEFAULT_CARD_THEME]
}

/** "#323d8f" -> [50, 61, 143]. Dipakai jsPDF (setFillColor/setTextColor). */
export function hexToRgb(hex) {
  const raw = String(hex || '').trim().replace('#', '')
  const value = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  if (!/^[0-9a-f]{6}$/i.test(value)) return [0, 0, 0]
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ]
}

/**
 * Palet -> CSS custom property. Disuntikkan ke elemen kartu sebagai
 * `style={{ ...vars }}` supaya DOM memakai angka yang persis sama dengan PDF.
 *
 * Nama variabel memakai awalan `--card-` agar tidak bentrok dengan token
 * aplikasi (--primary, --sp-*, dst).
 */
export function paletteToCssVars(palette) {
  const p = palette || cardPalette(DEFAULT_CARD_THEME)
  return {
    '--card-primary': p.primary,
    '--card-primary-deep': p.primaryDeep,
    '--card-primary-strong': p.primaryStrong,
    '--card-accent': p.accent,
    '--card-accent-soft': p.accentSoft,
    '--card-soft': p.soft,
    '--card-border': p.border,
    '--card-muted': p.muted,
    '--card-ink': p.ink,
    '--card-on-primary': p.onPrimary,
    '--card-wave': p.wave,
    '--card-light': p.light,
  }
}
