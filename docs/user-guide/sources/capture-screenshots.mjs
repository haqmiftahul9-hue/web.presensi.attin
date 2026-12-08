import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../../..')
const SHOTS_DIR = path.resolve(ROOT, 'docs/user-guide/screenshots')

const BASE_URL = process.env.SIMPEG_URL || 'http://localhost:5173'
const CHROME_PATH = 'C:\\Users\\iif\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe'

const ACCOUNTS = {
  admin: {
    identifier: 'superadmin',
    password: 'superadmin1234!',
    expectedUrlPart: '/superadmin',
    dir: path.join(SHOTS_DIR, 'admin'),
  },
  kepsek: {
    identifier: 'kepalasd',
    password: 'KepalaSekolah@2026',
    expectedUrlPart: '/mobile/home',
    dir: path.join(SHOTS_DIR, 'kepala-sekolah'),
  },
  guru: {
    identifier: '049098034',
    password: '049098034',
    expectedUrlPart: '/mobile/home',
    dir: path.join(SHOTS_DIR, 'guru-pegawai'),
  },
}

async function preparePage(page) {
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(async () => {
    // Pastikan tema terang & matikan boot splash jika masih ada
    try {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('simpres.theme', 'light')
      localStorage.setItem('simpres.colorTheme', 'navy')
      window.__dismissBootSplash?.()
      const splash = document.getElementById('sp-boot-splash')
      if (splash) splash.remove()
    } catch {}
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready
    }
  })
  await page.waitForTimeout(550)

  // Tutup InstallPrompt jika muncul
  const closeInstall = page.locator('button[aria-label="Tutup ajakan pasang aplikasi"]')
  if (await closeInstall.isVisible().catch(() => false)) {
    await closeInstall.click()
    await page.waitForTimeout(250)
  }

  // Sembunyikan toast sementara agar tidak menutupi header/tombol saat screenshot
  await page.evaluate(() => {
    document.querySelectorAll('[data-sonner-toaster], .react-hot-toast, [data-rht-toaster]').forEach((el) => {
      el.style.display = 'none'
    })
    document.querySelectorAll('body > div').forEach((el) => {
      if (el.id !== 'root' && (el.innerText?.includes('Login berhasil') || getComputedStyle(el).zIndex === '9999')) {
        el.style.display = 'none'
      }
    })
  })
}

async function scrollMobile(page, y = 0) {
  await page.evaluate((scrollTop) => {
    const main = document.querySelector('[data-mobile-scroll]')
    if (main) {
      main.scrollTo({ top: scrollTop, behavior: 'instant' })
    } else {
      window.scrollTo({ top: scrollTop, behavior: 'instant' })
    }
  }, y)
  await page.waitForTimeout(350)
}

async function shot(page, dir, filename) {
  await preparePage(page)
  const filePath = path.join(dir, filename)
  await page.screenshot({ path: filePath, fullPage: false })
  const stat = fs.statSync(filePath)
  if (stat.size < 8000) {
    throw new Error(`Screenshot ${filename} terlalu kecil (${stat.size} bytes), kemungkinan blank.`)
  }
  console.log(`  [OK] ${path.relative(ROOT, filePath)} (${Math.round(stat.size / 1024)} KB)`)
}

async function createMobileContext(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    permissions: ['geolocation', 'camera'],
    geolocation: { latitude: -6.28955, longitude: 106.79244, accuracy: 12 },
  })
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })
  return ctx
}

async function login(page, account) {
  await page.goto(`${BASE_URL}/logout`, { waitUntil: 'domcontentloaded' })
  await page.waitForURL('**/login', { timeout: 15000 })
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('simpres.theme', 'light')
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await preparePage(page)

  await page.fill('#mobile-identifier', account.identifier)
  await page.fill('#mobile-password', account.password)
  await page.click('button[type="submit"]')
  await page.waitForURL(`**${account.expectedUrlPart}`, { timeout: 20000 })
  await page.waitForTimeout(800)
}

async function captureAdmin(browser) {
  console.log('\n=== Mengambil Screenshot: ADMIN (Superadmin Mobile) ===')
  const acc = ACCOUNTS.admin
  const context = await createMobileContext(browser)
  const page = await context.newPage()

  try {
    // 01 Login
    await page.goto(`${BASE_URL}/logout`, { waitUntil: 'domcontentloaded' })
    await page.waitForURL('**/login', { timeout: 15000 })
    await preparePage(page)
    await shot(page, acc.dir, '01-login-mobile.png')

    // Login ke Superadmin
    await page.fill('#mobile-identifier', acc.identifier)
    await page.fill('#mobile-password', acc.password)
    await page.locator('button[type="submit"]:visible').click()
    await page.waitForURL('**/superadmin', { timeout: 20000 })
    await page.waitForTimeout(800)

    // 02 Dashboard Pusat
    await shot(page, acc.dir, '02-dashboard-pusat.png')

    // 03 Buka Drawer Navigasi & Pemilih Unit
    const menuBtn = page.locator('button[aria-label="Buka menu navigasi"]')
    await menuBtn.click()
    await page.waitForTimeout(450)
    await shot(page, acc.dir, '03-navigasi-drawer-unit.png')
    const closeBtn = page.locator('button[aria-label="Tutup menu"]')
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click()
      await page.waitForTimeout(300)
    }

    // Daftar rute portal Superadmin
    const routes = [
      { path: '/unit-sd-islam-rj', file: '04-manajemen-unit.png' },
      { path: '/manajemen-admin-user', file: '05-manajemen-admin-hak-akses.png' },
      { path: '/data-guru-dan-pegawai', file: '06-data-guru-pegawai.png' },
      { path: '/cetak-kartu-id', file: '07-cetak-kartu-id.png' },
      { path: '/akademik/kelas', file: '08-akademik-kelas.png' },
      { path: '/akademik/mata-pelajaran', file: '09-akademik-mapel.png' },
      { path: '/akademik/jadwal-pelajaran', file: '10-akademik-jadwal.png' },
      { path: '/akademik/jurnal-mengajar', file: '11-akademik-jurnal-mengajar.png' },
      { path: '/kesiswaan/data-siswa', file: '12-kesiswaan-data-siswa.png' },
      { path: '/kesiswaan/kehadiran-siswa', file: '13-kesiswaan-kehadiran-siswa.png' },
      { path: '/kesiswaan/sekolah-aman', file: '14-kesiswaan-sekolah-aman.png' },
      { path: '/piket-gerbang', file: '15-piket-gerbang.png' },
      { path: '/presensi', file: '16-monitoring-presensi.png' },
      { path: '/presensi-scan', file: '17-scan-presensi-kios.png' },
      { path: '/presensi-manual', file: '18-presensi-manual.png' },
      { path: '/attendance-approvals', file: '19-persetujuan-presensi.png' },
      { path: '/edit-presensi', file: '20-edit-presensi.png' },
      { path: '/rekap-dan-laporan', file: '21-rekap-dan-laporan.png' },
      { path: '/ranking-kehadiran', file: '22-ranking-kehadiran.png' },
      { path: '/pengajuan-izin-dan-cuti', file: '23-pengajuan-izin-cuti.png' },
      { path: '/log-aktivitas', file: '24-log-aktivitas.png' },
      { path: '/pengaturan-global', file: '25-pengaturan-global.png' },
    ]

    for (const r of routes) {
      await page.goto(`${BASE_URL}${r.path}`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(700)
      await shot(page, acc.dir, r.file)
    }
  } finally {
    await context.close()
  }
}

async function captureKepsek(browser) {
  console.log('\n=== Mengambil Screenshot: KEPALA SEKOLAH (Mobile) ===')
  const acc = ACCOUNTS.kepsek
  const context = await createMobileContext(browser)
  const page = await context.newPage()

  try {
    await page.goto(`${BASE_URL}/logout`, { waitUntil: 'domcontentloaded' })
    await page.waitForURL('**/login', { timeout: 15000 })
    await preparePage(page)
    await shot(page, acc.dir, '01-login-mobile.png')

    await page.fill('#mobile-identifier', acc.identifier)
    await page.fill('#mobile-password', acc.password)
    await page.locator('button[type="submit"]:visible').click()
    await page.waitForURL('**/mobile/home', { timeout: 20000 })
    await page.waitForTimeout(800)

    // 02 Beranda Kepsek Atas
    await scrollMobile(page, 0)
    await shot(page, acc.dir, '02-beranda-kepsek-atas.png')

    // 03 Beranda Menu Manajemen
    await scrollMobile(page, 640)
    await shot(page, acc.dir, '03-beranda-menu-manajemen.png')

    // 04 Persetujuan Izin
    await page.goto(`${BASE_URL}/mobile/persetujuan-izin`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '04-persetujuan-izin.png')

    // 05 Monitoring Kehadiran Unit
    await page.goto(`${BASE_URL}/mobile/admin-monitoring`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '05-monitoring-kehadiran-unit.png')

    // 06 Sekolah Aman
    await page.goto(`${BASE_URL}/mobile/sekolah-aman`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '06-sekolah-aman-mobile.png')

    // 07 Supervisi Jurnal Guru
    await page.goto(`${BASE_URL}/mobile/supervisi-jurnal`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '07-supervisi-jurnal-guru.png')

    // 08 Akademik Unit
    await page.goto(`${BASE_URL}/mobile/akademik`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '08-akademik-jadwal-kelas-unit.png')

    // 09 Monitoring Absensi Siswa
    await page.goto(`${BASE_URL}/mobile/kehadiran-siswa`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '09-monitoring-absensi-siswa.png')

    // 10 Piket Gerbang (Tab Atur Jadwal)
    await page.goto(`${BASE_URL}/mobile/piket-gerbang`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(600)
    const tabJadwal = page.locator('button:has-text("Atur Jadwal")')
    if (await tabJadwal.isVisible().catch(() => false)) {
      await tabJadwal.click()
      await page.waitForTimeout(350)
    }
    await shot(page, acc.dir, '10-piket-gerbang-atur-jadwal.png')

    // 11 Presensi Mandiri
    await page.goto(`${BASE_URL}/mobile/presensi`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(900)
    await shot(page, acc.dir, '11-presensi-mandiri.png')

    // 12 Riwayat & Slip
    await page.goto(`${BASE_URL}/mobile/slip`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '12-slip-kehadiran.png')

    // 13 Izin/Cuti Pribadi
    await page.goto(`${BASE_URL}/mobile/izin-cuti`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '13-izin-cuti-pribadi.png')

    // 14 Kartu ID
    await page.goto(`${BASE_URL}/mobile/kartu-id`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '14-kartu-id.png')

    // 15 Profil Kepsek
    await page.goto(`${BASE_URL}/mobile/profil`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(600)
    await scrollMobile(page, 420)
    await shot(page, acc.dir, '15-profil-kepsek.png')

    // 16 Portal Unit Drawer (klik Buka Portal Desktop atau langsung ke /dashboard lalu buka drawer)
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    const menuBtn = page.locator('button[aria-label="Buka menu navigasi"]')
    if (await menuBtn.isVisible().catch(() => false)) {
      await menuBtn.click()
      await page.waitForTimeout(450)
    }
    await shot(page, acc.dir, '16-portal-unit-drawer.png')
  } finally {
    await context.close()
  }
}

async function captureGuru(browser) {
  console.log('\n=== Mengambil Screenshot: GURU / PEGAWAI (Mobile) ===')
  const acc = ACCOUNTS.guru
  const context = await createMobileContext(browser)
  const page = await context.newPage()

  try {
    // 01 Login
    await page.goto(`${BASE_URL}/logout`, { waitUntil: 'domcontentloaded' })
    await page.waitForURL('**/login', { timeout: 15000 })
    await preparePage(page)
    await shot(page, acc.dir, '01-login-mobile.png')

    await page.fill('#mobile-identifier', acc.identifier)
    await page.fill('#mobile-password', acc.password)
    await page.locator('button[type="submit"]:visible').click()
    await page.waitForURL('**/mobile/home', { timeout: 20000 })
    await page.waitForTimeout(800)

    // 02 Beranda Atas
    await scrollMobile(page, 0)
    await shot(page, acc.dir, '02-beranda-atas.png')

    // 03 Beranda Menu Cepat & Akademik
    await scrollMobile(page, 560)
    await shot(page, acc.dir, '03-beranda-menu-cepat.png')

    // 04 Presensi Wajah & Geofence
    await page.goto(`${BASE_URL}/mobile/presensi`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1000)
    await scrollMobile(page, 260)
    await shot(page, acc.dir, '04-presensi-wajah-geofence.png')

    // 05 Modal Pendaftaran Wajah
    await page.goto(`${BASE_URL}/mobile/presensi?enroll=1`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1400)
    await page.evaluate(() => {
      const card = Array.from(document.querySelectorAll('div')).find((d) =>
        d.textContent?.includes('Pendaftaran Scan Wajah') && d.className?.includes('rounded-[28px]')
      )
      if (card) card.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    await page.waitForTimeout(300)
    await shot(page, acc.dir, '05-pendaftaran-wajah.png')

    // 06 Riwayat Presensi
    await page.goto(`${BASE_URL}/mobile/riwayat`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await scrollMobile(page, 0)
    await shot(page, acc.dir, '06-riwayat-presensi.png')

    // 07 Izin/Cuti Daftar
    await page.goto(`${BASE_URL}/mobile/izin-cuti`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await scrollMobile(page, 0)
    await shot(page, acc.dir, '07-izin-cuti-daftar.png')

    // 08 Izin/Cuti Form Terbuka
    const btnBuat = page.locator('button:has-text("Buat Pengajuan")')
    if (await btnBuat.isVisible().catch(() => false)) {
      await btnBuat.click()
      await page.waitForTimeout(450)
    }
    await scrollMobile(page, 180)
    await shot(page, acc.dir, '08-izin-cuti-form.png')

    // 09 Slip Kehadiran
    await page.goto(`${BASE_URL}/mobile/slip`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '09-slip-kehadiran.png')

    // 10 Kartu ID Pegawai (tab 2 Sisi agar terlihat depan & belakang)
    await page.goto(`${BASE_URL}/mobile/kartu-id`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    const tab2Sisi = page.locator('button[role="tab"]:has-text("2 Sisi")')
    if (await tab2Sisi.isVisible().catch(() => false)) {
      await tab2Sisi.click()
      await page.waitForTimeout(350)
    }
    await shot(page, acc.dir, '10-kartu-id-pegawai.png')

    // 11 QR Presensi
    await page.goto(`${BASE_URL}/mobile/qr`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '11-qr-presensi.png')

    // 12 Akademik Jadwal & Siswa
    await page.goto(`${BASE_URL}/mobile/akademik`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '12-akademik-jadwal-siswa.png')

    // 13 Jurnal Mengajar Mapel (hari Selasa agar jadwal Sulasmi muncul!)
    await page.goto(`${BASE_URL}/mobile/jurnal-mengajar?tab=subject`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '13-jurnal-mengajar-mapel.png')

    // 14 Jurnal Wali Kelas
    await page.goto(`${BASE_URL}/mobile/jurnal-mengajar?tab=homeroom`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '14-jurnal-wali-kelas-rekap.png')

    // 15 Absensi Siswa Input
    await page.goto(`${BASE_URL}/mobile/kehadiran-siswa`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await scrollMobile(page, 210)
    await shot(page, acc.dir, '15-absensi-siswa-input.png')

    // 16 Absensi Siswa Rekap & Unduh
    const tabRekap = page.locator('button:has-text("Rekap & Unduh")')
    if (await tabRekap.isVisible().catch(() => false)) {
      await tabRekap.click()
      await page.waitForTimeout(450)
    }
    await scrollMobile(page, 0)
    await shot(page, acc.dir, '16-absensi-siswa-rekap.png')

    // 17 Piket Gerbang (lihat tab Jadwal Saya atau Catat Log)
    await page.goto(`${BASE_URL}/mobile/piket-gerbang`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await shot(page, acc.dir, '17-piket-gerbang.png')

    // 18 Profil & Pengaturan
    await page.goto(`${BASE_URL}/mobile/profil`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(700)
    await scrollMobile(page, 540)
    await shot(page, acc.dir, '18-profil-dan-pengaturan.png')
  } finally {
    await context.close()
  }
}

async function main() {
  for (const acc of Object.values(ACCOUNTS)) {
    fs.mkdirSync(acc.dir, { recursive: true })
  }

  const launchOpts = {
    headless: true,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
    ],
  }
  if (fs.existsSync(CHROME_PATH)) {
    launchOpts.executablePath = CHROME_PATH
  }

  const browser = await chromium.launch(launchOpts)
  try {
    await captureAdmin(browser)
    await captureKepsek(browser)
    await captureGuru(browser)
  } finally {
    await browser.close()
  }

  console.log('\n=== Ringkasan Verifikasi Screenshot ===')
  for (const [key, acc] of Object.entries(ACCOUNTS)) {
    const files = fs.readdirSync(acc.dir).filter((f) => f.endsWith('.png')).sort()
    console.log(`${key}: ${files.length} file PNG di ${path.relative(ROOT, acc.dir)}`)
    if (files.length === 0) throw new Error(`Tidak ada screenshot untuk ${key}`)
  }
}

main().catch((err) => {
  console.error('GAGAL mengambil screenshot:', err)
  process.exit(1)
})
