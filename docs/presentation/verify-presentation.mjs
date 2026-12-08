import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'
import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PPTX_PATH = path.join(__dirname, 'presentasi-sistem-digitalisasi-sekolah.pptx')
const SCRATCH_DIR = 'C:/Users/iif/.gemini/antigravity/brain/51ecb274-5183-468a-940f-7d9b97aa2592/scratch'
const CHROME_PATH = 'C:\\Users\\iif\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe'

const EMU_PER_INCH = 914400
const SLIDE_W_IN = 13.3333
const SLIDE_H_IN = 7.5

async function verifyOpenXml() {
  if (!fs.existsSync(PPTX_PATH)) {
    throw new Error(`File PPTX tidak ditemukan: ${PPTX_PATH}`)
  }
  const buf = fs.readFileSync(PPTX_PATH)
  if (buf.slice(0, 2).toString('ascii') !== 'PK') {
    throw new Error('File PPTX bukan arsip ZIP/OpenXML yang valid.')
  }

  const zip = await JSZip.loadAsync(buf)
  const files = Object.keys(zip.files)

  const slides = files.filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
  const notes = files.filter((f) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(f))
  const charts = files.filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))
  const media = files.filter((f) => /^ppt\/media\//.test(f))

  console.log(`Ukuran PPTX : ${Math.round(buf.length / 1024)} KB`)
  console.log(`Jumlah Slide: ${slides.length}`)
  console.log(`Speaker Note: ${notes.length}`)
  console.log(`Grafik Native: ${charts.length}`)
  console.log(`Media Gambar: ${media.length}`)

  if (slides.length !== 12) throw new Error(`Harus ada 12 slide, ditemukan ${slides.length}`)
  if (notes.length !== 12) throw new Error(`Harus ada 12 speaker notes, ditemukan ${notes.length}`)
  if (charts.length < 2) throw new Error(`Harus ada minimal 2 chart native, ditemukan ${charts.length}`)
  if (media.length < 8) throw new Error(`Harus ada minimal 8 media tersemat, ditemukan ${media.length}`)

  // Cek isi setiap note slide tidak kosong
  for (let i = 1; i <= 12; i++) {
    const nXml = await zip.file(`ppt/notesSlides/notesSlide${i}.xml`).async('string')
    const texts = [...nXml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) => m[1]).join(' ').trim()
    if (texts.length < 40) {
      throw new Error(`Speaker notes pada Slide ${i} terlalu pendek atau kosong.`)
    }
  }

  // Cek batas koordinat elemen di seluruh slide (anti-keluar-canvas, termasuk <a:xfrm> dan <p:xfrm> pada chart)
  const outOfBounds = []
  const slideBoxes = {}
  for (let i = 1; i <= 12; i++) {
    const sXml = await zip.file(`ppt/slides/slide${i}.xml`).async('string')
    const boxes = []
    const xfrmRegex = /<(?:a|p):xfrm[^>]*>\s*<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/g
    let m
    while ((m = xfrmRegex.exec(sXml)) !== null) {
      const x = Number(m[1]) / EMU_PER_INCH
      const y = Number(m[2]) / EMU_PER_INCH
      const w = Number(m[3]) / EMU_PER_INCH
      const h = Number(m[4]) / EMU_PER_INCH
      boxes.push({ x, y, w, h })
      if (x < -0.05 || y < -0.05 || x + w > SLIDE_W_IN + 0.08 || y + h > SLIDE_H_IN + 0.08) {
        outOfBounds.push({ slide: i, x: x.toFixed(2), y: y.toFixed(2), right: (x + w).toFixed(2), bottom: (y + h).toFixed(2) })
      }
    }
    slideBoxes[i] = boxes
  }

  // Verifikasi nilai grafik pada chart1.xml dan chart2.xml
  for (const ch of charts) {
    const cXml = await zip.file(ch).async('string')
    const vals = [...cXml.matchAll(/<c:v>([\d.]+)<\/c:v>/g)].map((v) => v[1])
    console.log(`Nilai ${ch}: [${vals.join(', ')}]`)
    if (vals.length === 0) throw new Error(`Grafik ${ch} tidak memiliki nilai data.`)
  }

  if (outOfBounds.length > 0) {
    throw new Error(`Ditemukan elemen keluar batas slide: ${JSON.stringify(outOfBounds)}`)
  }
  console.log('Validasi batas kanvas 13.333" x 7.5" pada seluruh 12 slide: LOLOS (0 overflow).')
  return { zip, slideBoxes }
}

async function renderLayoutWireframes(zip) {
  fs.mkdirSync(SCRATCH_DIR, { recursive: true })
  const launchOpts = { headless: true, args: ['--no-sandbox'] }
  if (fs.existsSync(CHROME_PATH)) launchOpts.executablePath = CHROME_PATH
  const browser = await chromium.launch(launchOpts)

  try {
    // Render wireframe + teks + gambar aktual dari slide XML untuk inspeksi visual cepat (Slide 1, 4, 9, 10)
    const targetSlides = [1, 4, 9, 10]
    for (const num of targetSlides) {
      const sXml = await zip.file(`ppt/slides/slide${num}.xml`).async('string')
      const relsXml = await zip.file(`ppt/slides/_rels/slide${num}.xml.rels`).async('string')
      const relMap = {}
      for (const rm of relsXml.matchAll(/Id="(rId\d+)"[^>]*Target="\.\.\/([^"]+)"/g)) {
        relMap[rm[1]] = `ppt/${rm[2]}`
      }

      const nodes = []
      // Parse shapes (<p:sp>) and pics (<p:pic>) and charts (<p:graphicFrame>)
      const spBlocks = [
        ...sXml.matchAll(/<p:(sp|pic|graphicFrame)>([\s\S]*?)<\/p:\1>/g),
      ]
      for (const blk of spBlocks) {
        const tag = blk[1]
        const inner = blk[2]
        const xm = /<(?:a|p):xfrm[^>]*>\s*<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(inner)
        if (!xm) continue
        const x = (Number(xm[1]) / EMU_PER_INCH) * 96
        const y = (Number(xm[2]) / EMU_PER_INCH) * 96
        const w = (Number(xm[3]) / EMU_PER_INCH) * 96
        const h = (Number(xm[4]) / EMU_PER_INCH) * 96

        let fill = 'transparent'
        const sf = /<a:solidFill><a:srgbClr val="([0-9A-Fa-f]{6})"/i.exec(inner)
        if (tag === 'sp' && sf && !inner.includes('<a:noFill/>')) {
          fill = `#${sf[1]}`
        }
        let imgData = null
        if (tag === 'pic') {
          const rId = /r:embed="(rId\d+)"/.exec(inner)?.[1]
          if (rId && relMap[rId]) {
            const imgFile = zip.file(relMap[rId])
            if (imgFile) {
              const b64 = await imgFile.async('base64')
              imgData = `data:image/png;base64,${b64}`
            }
          }
        }
        const texts = [...inner.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((t) => t[1]).join(' ')
        nodes.push({ tag, x, y, w, h, fill, imgData, texts })
      }

      const bgClr = /<p:bg>[\s\S]*?<a:srgbClr val="([0-9A-Fa-f]{6})"/i.exec(sXml)?.[1] || 'F8FAFC'
      const html = `<!DOCTYPE html><html><body style="margin:0;position:relative;width:1280px;height:720px;background:#${bgClr};font-family:'Segoe UI',sans-serif;overflow:hidden;">
        ${nodes
          .map((n) => {
            if (n.imgData) {
              return `<img src="${n.imgData}" style="position:absolute;left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;object-fit:fill;" />`
            }
            if (n.tag === 'graphicFrame') {
              return `<div style="position:absolute;left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;border:2px dashed #059669;background:rgba(5,150,105,0.08);display:flex;align-items:center;justify-content:center;font-weight:700;color:#065F46;font-size:14px;">[Native PowerPoint Chart]</div>`
            }
            const escaped = n.texts.replace(/&/g, '&amp;').replace(/</g, '&lt;')
            const border = n.fill === 'transparent' ? '1px dotted rgba(100,116,139,0.25)' : '1px solid rgba(148,163,184,0.35)'
            const txtColor = bgClr === '1E2A6E' && n.fill === 'transparent' ? '#FFFFFF' : '#0F172A'
            return `<div style="position:absolute;left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;background:${n.fill};border:${border};box-sizing:border-box;padding:2px 4px;font-size:10.5px;color:${txtColor};overflow:hidden;line-height:1.25;">${escaped}</div>`
          })
          .join('\n')}
      </body></html>`

      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      await page.setContent(html, { waitUntil: 'load' })
      await page.screenshot({ path: path.join(SCRATCH_DIR, `pptx-check-slide-${num}.png`) })
      await page.close()
    }
    console.log('Preview layout XML (Slide 1, 4, 9, 10) berhasil dirender untuk inspeksi visual.')
  } finally {
    await browser.close()
  }
}

async function main() {
  const { zip } = await verifyOpenXml()
  await renderLayoutWireframes(zip)
}

main().catch((err) => {
  console.error('VERIFIKASI GAGAL:', err)
  process.exit(1)
})
