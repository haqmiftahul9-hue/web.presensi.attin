import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../../..')
const SOURCES_DIR = path.resolve(ROOT, 'docs/user-guide/sources')
const OUTPUT_DIR = path.resolve(ROOT, 'docs/user-guide/output')
const CHROME_PATH = 'C:\\Users\\iif\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe'

const GUIDES = [
  {
    name: 'Admin (Superadmin)',
    html: path.join(SOURCES_DIR, 'panduan-mobile-admin.html'),
    pdf: path.join(OUTPUT_DIR, 'panduan-mobile-admin.pdf'),
  },
  {
    name: 'Kepala Sekolah',
    html: path.join(SOURCES_DIR, 'panduan-mobile-kepala-sekolah.html'),
    pdf: path.join(OUTPUT_DIR, 'panduan-mobile-kepala-sekolah.pdf'),
  },
  {
    name: 'Guru/Pegawai',
    html: path.join(SOURCES_DIR, 'panduan-mobile-guru-pegawai.html'),
    pdf: path.join(OUTPUT_DIR, 'panduan-mobile-guru-pegawai.pdf'),
  },
]

async function renderPdf(browser, guide) {
  if (!fs.existsSync(guide.html)) {
    throw new Error(`File HTML sumber tidak ditemukan: ${guide.html}`)
  }

  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
  try {
    const fileUrl = pathToFileURL(guide.html).href
    await page.goto(fileUrl, { waitUntil: 'load' })
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready
      }
      const imgs = Array.from(document.querySelectorAll('img'))
      await Promise.all(
        imgs.map((img) => {
          if (img.complete) return Promise.resolve()
          return new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true })
            img.addEventListener('error', resolve, { once: true })
          })
        }),
      )
    })

    const brokenImgs = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('img'))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute('src'))
    })

    if (brokenImgs.length > 0) {
      throw new Error(`Gambar gagal dimuat pada ${guide.name}: ${brokenImgs.join(', ')}`)
    }

    await page.emulateMedia({ media: 'print' })
    await page.pdf({
      path: guide.pdf,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    })

    const stat = fs.statSync(guide.pdf)
    const fd = fs.openSync(guide.pdf, 'r')
    const headerBuf = Buffer.alloc(8)
    fs.readSync(fd, headerBuf, 0, 8, 0)
    fs.closeSync(fd)
    const headerStr = headerBuf.toString('ascii')
    if (!headerStr.startsWith('%PDF-')) {
      throw new Error(`File PDF tidak valid (${headerStr}): ${guide.pdf}`)
    }
    if (stat.size < 50000) {
      throw new Error(`File PDF terlalu kecil (${stat.size} bytes): ${guide.pdf}`)
    }

    console.log(`[PDF OK] ${guide.name} -> ${path.relative(ROOT, guide.pdf)} (${Math.round(stat.size / 1024)} KB)`)
  } finally {
    await page.close()
  }
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true })
  const launchOpts = { headless: true, args: ['--no-sandbox', '--allow-file-access-from-files'] }
  if (fs.existsSync(CHROME_PATH)) {
    launchOpts.executablePath = CHROME_PATH
  }

  const browser = await chromium.launch(launchOpts)
  try {
    for (const guide of GUIDES) {
      await renderPdf(browser, guide)
    }
  } finally {
    await browser.close()
  }
  console.log('\nSeluruh 3 file PDF berhasil dibuat dan terverifikasi.')
}

main().catch((err) => {
  console.error('GAGAL membuat PDF:', err)
  process.exit(1)
})
