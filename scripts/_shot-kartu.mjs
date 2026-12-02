import { chromium } from 'playwright'

// Ukur & potret pratinjau kartu ID (muka depan + muka belakang) pada tema
// warna terpilih.
//
// Skrip ini sekaligus memVERIFIKASI tata letak secara numerik: setiap wajah
// kartu harus 53.98 : 85.6 (potrait) dan tidak ada elemen yang meluber keluar
// kartu (overflow). Pemeriksaan angka ini penting karena hasil desain tidak
// boleh bergantung pada penilaian mata saja.
//
// Pemakaian: node scripts/_shot-kartu.mjs [baseUrl] [tema] [prefixKeluaran]
const URL_BASE = process.argv[2] || 'http://localhost:5199'
const THEME = process.argv[3] || 'purple'
const OUT = process.argv[4] || 'scripts/_shot-kartu.png'

const browser = await chromium.launch({
  executablePath:
    'C:\\Users\\iif\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe',
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 3 })
const page = await ctx.newPage()

await page.goto(`${URL_BASE}/login`, { waitUntil: 'networkidle' })
await page.fill('#desktop-identifier', 'superadmin')
await page.fill('#desktop-password', 'superadmin1234!')
await page.locator('button[type="submit"]:visible').first().click()
await page.waitForTimeout(2500)

await page.evaluate((theme) => {
  localStorage.setItem('simpres.colorTheme.v2', theme)
}, THEME)

await page.goto(`${URL_BASE}/cetak-kartu-id`, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)

const themeNow = await page.evaluate(() => ({
  stored: localStorage.getItem('simpres.colorTheme.v2'),
  attr: document.documentElement.getAttribute('data-color-theme'),
}))
console.log('theme:', JSON.stringify(themeNow))

const frames = page.locator('.sp-card-frame')
const jumlah = await frames.count()
console.log('frames:', jumlah)

// --- Verifikasi geometri setiap wajah kartu -------------------------------
const ukuran = await page.evaluate(() =>
  [...document.querySelectorAll('.sp-card-frame')].map((frame, i) => {
    const card = frame.firstElementChild
    const r = frame.getBoundingClientRect()
    const cs = getComputedStyle(card)
    return {
      i,
      w: +r.width.toFixed(2),
      h: +r.height.toFixed(2),
      rasio: +(r.width / r.height).toFixed(4),
      em: cs.fontSize,
      qr: cs.getPropertyValue('--sp-qr').trim(),
      bar: cs.getPropertyValue('--sp-barcode-h').trim(),
    }
  }),
)
const RASIO_TARGET = +(53.98 / 85.6).toFixed(4)
for (const u of ukuran) {
  const ok = Math.abs(u.rasio - RASIO_TARGET) < 0.005
  console.log(
    `${ok ? 'OK  ' : 'SALAH'} frame#${u.i} ${u.w}x${u.h}px rasio=${u.rasio} (target ${RASIO_TARGET}) em=${u.em} qr=${u.qr} bar=${u.bar}`,
  )
}

// --- Deteksi luberan isi kartu -------------------------------------------
// Setiap anak langsung wajah kartu (header, foto, nama, pita validitas, dsb.)
// harus berada di dalam kotak kartu. Yang sengaja keluar hanya elemen
// dekoratif (SVG diagonal & wave) yang dipotong oleh overflow:hidden.
const luber = await page.evaluate(() =>
  [...document.querySelectorAll('.sp-card-frame')].flatMap((frame, fi) => {
    const card = frame.firstElementChild
    const box = frame.getBoundingClientRect()
    const toleransi = 1.5
    const hasil = []
    for (const el of card.querySelectorAll('*')) {
      if (el.closest('svg') || el.tagName.toLowerCase() === 'svg') continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const keluar =
        r.left < box.left - toleransi ||
        r.right > box.right + toleransi ||
        r.top < box.top - toleransi ||
        r.bottom > box.bottom + toleransi
      if (keluar) {
        hasil.push({
          frame: fi,
          tag: el.tagName.toLowerCase(),
          cls: String(el.className || '').slice(0, 48),
          text: String(el.textContent || '').trim().slice(0, 28),
          dx: +(Math.min(r.left - box.left, box.right - r.right)).toFixed(1),
          dy: +(Math.min(r.top - box.top, box.bottom - r.bottom)).toFixed(1),
        })
      }
    }
    return hasil
  }),
)
if (luber.length === 0) console.log('luberan: TIDAK ADA (isi kartu aman di dalam bingkai)')
else {
  console.log(`luberan: ${luber.length} elemen`)
  for (const l of luber.slice(0, 20)) console.log('  ', JSON.stringify(l))
}

// Potret tiap wajah pada resolusi tinggi (1 kartu = 1 gambar).
const jmlDepan = Math.min(jumlah, 1)
for (let i = 0; i < jmlDepan; i++) {
  await frames.nth(i).screenshot({ path: OUT.replace(/\.png$/, '-depan.png') })
}
if (jumlah > 1) await frames.nth(1).screenshot({ path: OUT.replace(/\.png$/, '-belakang.png') })

// Potret juga pada ukuran cetak 1:1 (53.98 x 85.60 mm = 204 x 324 px @96dpi).
await page.setViewportSize({ width: 900, height: 700 })
await page.waitForTimeout(300)

console.log('saved')
await browser.close()