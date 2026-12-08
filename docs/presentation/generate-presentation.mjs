import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import PptxGenJS from 'pptxgenjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const OUTPUT_PPTX = path.join(__dirname, 'presentasi-sistem-digitalisasi-sekolah.pptx')

const ASSETS = {
  logo: path.join(ROOT, 'public/icons/logo-simpeg.png'),
  guruBeranda: path.join(ROOT, 'docs/user-guide/screenshots/guru-pegawai/02-beranda-atas.png'),
  guruLogin: path.join(ROOT, 'docs/user-guide/screenshots/guru-pegawai/01-login-mobile.png'),
  guruFace: path.join(ROOT, 'docs/user-guide/screenshots/guru-pegawai/05-pendaftaran-wajah.png'),
  guruAbsensiSiswa: path.join(ROOT, 'docs/user-guide/screenshots/guru-pegawai/15-absensi-siswa-input.png'),
  guruKartuId: path.join(ROOT, 'docs/user-guide/screenshots/guru-pegawai/10-kartu-id-pegawai.png'),
  adminDashboard: path.join(ROOT, 'docs/user-guide/screenshots/admin/02-dashboard-pusat.png'),
  kepsekBeranda: path.join(ROOT, 'docs/user-guide/screenshots/kepala-sekolah/03-beranda-menu-manajemen.png'),
  kepsekIzin: path.join(ROOT, 'docs/user-guide/screenshots/kepala-sekolah/04-persetujuan-izin.png'),
  kepsekSekolahAman: path.join(ROOT, 'docs/user-guide/screenshots/kepala-sekolah/06-sekolah-aman-mobile.png'),
}

// Rasio aspek asli screenshot mobile (780 x 1688)
const PHONE_RATIO = 780 / 1688

// Palet Warna Pendidikan Islam Modern (Latar Terang + Navy + Hijau Zamrud)
const C = {
  bg: 'F8FAFC',
  white: 'FFFFFF',
  navy: '1E2A6E',
  navyMid: '323D8F',
  navySoft: 'EEF2FF',
  navyBorder: 'C7D2FE',
  emerald: '059669',
  emeraldDark: '065F46',
  emeraldSoft: 'ECFDF5',
  emeraldBorder: 'A7F3D0',
  gold: 'D97706',
  goldSoft: 'FFFBEB',
  goldBorder: 'FDE68A',
  rose: 'E11D48',
  roseSoft: 'FFF1F2',
  roseBorder: 'FECDD3',
  ink: '0F172A',
  muted: '475569',
  subtle: '64748B',
  line: 'E2E8F0',
  bezel: '0F172A',
}

const FONT = 'Segoe UI'
const TOTAL_SLIDES = 12

function assertAssetsExist() {
  for (const [k, p] of Object.entries(ASSETS)) {
    if (!fs.existsSync(p)) {
      throw new Error(`Aset tidak ditemukan (${k}): ${p}`)
    }
  }
}

function addChrome(slide, { slideNum, badge, title, subtitle }) {
  slide.background = { color: C.bg }

  // Garis aksen atas dua warna (Navy + Emerald)
  slide.addShape('rect', { x: 0, y: 0, w: 8.8, h: 0.08, fill: { color: C.navyMid }, line: { type: 'none' } })
  slide.addShape('rect', { x: 8.8, y: 0, w: 4.533, h: 0.08, fill: { color: C.emerald }, line: { type: 'none' } })

  // Pill kategori di kiri atas
  slide.addShape('roundRect', {
    x: 0.55,
    y: 0.22,
    w: 2.35,
    h: 0.28,
    rectRadius: 0.14,
    fill: { color: C.emeraldSoft },
    line: { color: C.emeraldBorder, width: 0.75 },
  })
  slide.addText(badge.toUpperCase(), {
    x: 0.55,
    y: 0.22,
    w: 2.35,
    h: 0.28,
    fontFace: FONT,
    fontSize: 8.5,
    bold: true,
    color: C.emeraldDark,
    align: 'center',
    valign: 'middle',
    margin: 0,
  })

  // Nomor slide di kanan atas
  slide.addShape('roundRect', {
    x: 11.98,
    y: 0.22,
    w: 0.8,
    h: 0.28,
    rectRadius: 0.14,
    fill: { color: C.navySoft },
    line: { color: C.navyBorder, width: 0.75 },
  })
  slide.addText(`${String(slideNum).padStart(2, '0')} / ${TOTAL_SLIDES}`, {
    x: 11.98,
    y: 0.22,
    w: 0.8,
    h: 0.28,
    fontFace: FONT,
    fontSize: 8.5,
    bold: true,
    color: C.navyMid,
    align: 'center',
    valign: 'middle',
    margin: 0,
  })

  // Judul & Subjudul Slide
  slide.addText(title, {
    x: 0.55,
    y: 0.54,
    w: 11.9,
    h: 0.42,
    fontFace: FONT,
    fontSize: 22,
    bold: true,
    color: C.navy,
    margin: 0,
  })
  slide.addText(subtitle, {
    x: 0.55,
    y: 0.96,
    w: 12.2,
    h: 0.28,
    fontFace: FONT,
    fontSize: 10.5,
    color: C.muted,
    margin: 0,
  })

  // Garis pemisah header tipis
  slide.addShape('line', {
    x: 0.55,
    y: 1.28,
    w: 12.23,
    h: 0,
    line: { color: C.line, width: 1 },
  })

  // Footer
  slide.addShape('line', {
    x: 0.55,
    y: 7.05,
    w: 12.23,
    h: 0,
    line: { color: C.line, width: 0.75 },
  })
  slide.addText('SIMPEG Yayasan Islam Attin Indonesia  •  Ekosistem Digitalisasi Sekolah & Yayasan Islam Modern', {
    x: 0.55,
    y: 7.12,
    w: 10.2,
    h: 0.24,
    fontFace: FONT,
    fontSize: 8.5,
    color: C.subtle,
    margin: 0,
  })
  slide.addText(`Halaman ${slideNum}`, {
    x: 11.2,
    y: 7.12,
    w: 1.58,
    h: 0.24,
    fontFace: FONT,
    fontSize: 8.5,
    bold: true,
    color: C.navyMid,
    align: 'right',
    margin: 0,
  })
}

function addCard(slide, { x, y, w, h, fill = C.white, border = C.line, accentTop = null, accentLeft = null }) {
  slide.addShape('roundRect', {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: fill },
    line: { color: border, width: 1 },
  })
  if (accentTop) {
    slide.addShape('rect', {
      x: x + 0.08,
      y,
      w: w - 0.16,
      h: 0.06,
      fill: { color: accentTop },
      line: { type: 'none' },
    })
  }
  if (accentLeft) {
    slide.addShape('rect', {
      x,
      y: y + 0.12,
      w: 0.07,
      h: h - 0.24,
      fill: { color: accentLeft },
      line: { type: 'none' },
    })
  }
}

function addPhoneMockup(slide, { imgPath, x, y, screenH, caption, tag = null }) {
  const screenW = screenH * PHONE_RATIO
  const pad = 0.08
  const bezelW = screenW + pad * 2
  const bezelH = screenH + pad * 2

  // Bingkai HP gelap modern
  slide.addShape('roundRect', {
    x,
    y,
    w: bezelW,
    h: bezelH,
    rectRadius: 0.16,
    fill: { color: C.bezel },
    line: { color: '334155', width: 1.5 },
  })

  // Gambar screenshot asli dengan aspect ratio presisi
  slide.addImage({
    path: imgPath,
    x: x + pad,
    y: y + pad,
    w: screenW,
    h: screenH,
  })

  if (tag) {
    slide.addShape('roundRect', {
      x: x + 0.12,
      y: y + bezelH + 0.08,
      w: bezelW - 0.24,
      h: 0.24,
      rectRadius: 0.12,
      fill: { color: C.navySoft },
      line: { color: C.navyBorder, width: 0.75 },
    })
    slide.addText(tag, {
      x: x + 0.12,
      y: y + bezelH + 0.08,
      w: bezelW - 0.24,
      h: 0.24,
      fontFace: FONT,
      fontSize: 8.5,
      bold: true,
      color: C.navyMid,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })
  }

  if (caption) {
    slide.addText(caption, {
      x: x - 0.15,
      y: y + bezelH + (tag ? 0.35 : 0.08),
      w: bezelW + 0.3,
      h: 0.38,
      fontFace: FONT,
      fontSize: 8.5,
      color: C.muted,
      align: 'center',
      valign: 'top',
      margin: 0,
    })
  }

  return { bezelW, bezelH }
}

function buildSlide01Cover(pptx) {
  const slide = pptx.addSlide()
  slide.background = { color: C.navy }

  // Lapisan aksen geometris modern di sisi kanan (hijau zamrud & navy terang)
  slide.addShape('rect', { x: 8.55, y: 0, w: 4.783, h: 7.5, fill: { color: '152059' }, line: { type: 'none' } })
  slide.addShape('rect', { x: 8.5, y: 0, w: 0.09, h: 7.5, fill: { color: C.emerald }, line: { type: 'none' } })

  // Kotak logo & identitas lembaga di kiri atas
  slide.addShape('roundRect', {
    x: 0.75,
    y: 0.65,
    w: 0.88,
    h: 0.88,
    rectRadius: 0.16,
    fill: { color: C.white },
    line: { type: 'none' },
  })
  slide.addImage({ path: ASSETS.logo, x: 0.84, y: 0.74, w: 0.7, h: 0.7 })

  slide.addText('YAYASAN ISLAM ATTIN INDONESIA', {
    x: 1.8,
    y: 0.74,
    w: 6.2,
    h: 0.3,
    fontFace: FONT,
    fontSize: 12,
    bold: true,
    color: 'A7F3D0',
    margin: 0,
  })
  slide.addText('Sistem Informasi Manajemen Kepegawaian, Presensi & Operasional Sekolah', {
    x: 1.8,
    y: 1.05,
    w: 6.4,
    h: 0.28,
    fontFace: FONT,
    fontSize: 10,
    color: 'CBD5E1',
    margin: 0,
  })

  // Badge Ekosistem
  slide.addShape('roundRect', {
    x: 0.75,
    y: 1.95,
    w: 3.65,
    h: 0.34,
    rectRadius: 0.17,
    fill: { color: C.emerald },
    line: { type: 'none' },
  })
  slide.addText('TRANSFORMASI DIGITAL SEKOLAH ISLAM', {
    x: 0.75,
    y: 1.95,
    w: 3.65,
    h: 0.34,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: C.white,
    align: 'center',
    valign: 'middle',
    margin: 0,
  })

  // Judul Utama
  slide.addText('SIMPEG ATTIN:\nDigitalisasi Tata Kelola\nSekolah & Yayasan Terpadu', {
    x: 0.75,
    y: 2.48,
    w: 7.4,
    h: 2.05,
    fontFace: FONT,
    fontSize: 33,
    bold: true,
    color: C.white,
    lineSpacingMultiple: 1.15,
    margin: 0,
  })

  // Subjudul
  slide.addText(
    'Platform web & mobile PWA yang menyatukan presensi biometrik anti-kecurangan, administrasi izin/cuti berjenjang, jurnal mengajar, absensi siswa, piket gerbang, serta kanal pengaduan Sekolah Aman lintas unit TKIT, SDIT, SMPIT, dan SMAIT.',
    {
      x: 0.75,
      y: 4.65,
      w: 7.3,
      h: 1.1,
      fontFace: FONT,
      fontSize: 12,
      color: 'E2E8F0',
      lineSpacingMultiple: 1.35,
      margin: 0,
    },
  )

  // 3 Pill highlight di bawah kiri
  const pills = ['4 Unit Sekolah Terintegrasi', 'Biometrik & Anti-Fake GPS', 'Mobile-First PWA']
  pills.forEach((lbl, idx) => {
    const px = 0.75 + idx * 2.48
    slide.addShape('roundRect', {
      x: px,
      y: 6.02,
      w: 2.34,
      h: 0.42,
      rectRadius: 0.08,
      fill: { color: '273582' },
      line: { color: '4F5EC2', width: 1 },
    })
    slide.addText(lbl, {
      x: px,
      y: 6.02,
      w: 2.34,
      h: 0.42,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: C.white,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })
  })

  slide.addText('Disajikan untuk Pimpinan Yayasan, Kepala Sekolah & Pemangku Kepentingan Pendidikan', {
    x: 0.75,
    y: 6.75,
    w: 7.4,
    h: 0.28,
    fontFace: FONT,
    fontSize: 9.5,
    color: '94A3B8',
    margin: 0,
  })

  // Mockup HP asli di sisi kanan
  addPhoneMockup(slide, {
    imgPath: ASSETS.guruBeranda,
    x: 9.6,
    y: 0.68,
    screenH: 5.55,
    tag: 'Tampilan Asli Aplikasi Mobile',
    caption: 'Akses instan dari ponsel guru, kepala sekolah & admin unit',
  })

  slide.addNotes(
    [
      'SLIDE 1 — SAMPUL:',
      'Assalamu’alaikum warahmatullahi wabarakatuh. Bapak/Ibu pimpinan Yayasan Islam Attin, Kepala Sekolah, dan rekan-rekan tim sekolah.',
      'Hari ini kita akan membahas sistem website digitalisasi sekolah dan yayasan terpadu, yaitu SIMPEG Attin — Sistem Informasi Kepegawaian, Presensi, dan Operasional Sekolah.',
      'Sistem ini menghubungkan seluruh unit pendidikan (TKIT, SDIT, SMPIT, dan SMAIT) dalam satu platform berbasis web yang juga dirancang ramah ponsel (Mobile-First PWA).',
    ].join('\n\n'),
  )
}

function buildSlide02Background(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 2,
    badge: 'Latar Belakang',
    title: 'Tantangan Pengelolaan Manual & Alasan Lahirnya Sistem',
    subtitle: 'Masalah operasional nyata yang sering dihadapi sekolah dan yayasan sebelum adanya sistem digital terpadu',
  })

  const problems = [
    {
      num: '01',
      title: 'Presensi Rentan Manipulasi & Rekap Lambat',
      desc: 'Pencatatan kertas atau mesin lokal tanpa verifikasi lokasi/wajah menyulitkan validasi kehadiran. Rekap bulanan dan keterlambatan menyita waktu staf tata usaha.',
      impact: 'Dampak: Ketidakakuratan data disiplin & beban rekap manual tiap akhir bulan.',
      color: C.rose,
      soft: C.roseSoft,
    },
    {
      num: '02',
      title: 'Data Tersebar Antar-Unit Sekolah',
      desc: 'Data pegawai, izin/cuti, jadwal mengajar, dan siswa tersimpan di file Excel terpisah pada masing-masing unit (TK, SD, SMP, SMA).',
      impact: 'Dampak: Pimpinan yayasan kesulitan memantau kondisi riil lintas unit secara cepat.',
      color: C.gold,
      soft: C.goldSoft,
    },
    {
      num: '03',
      title: 'Administrasi Guru & Kelas Masih Kertas',
      desc: 'Jurnal mengajar harian, catatan wali kelas, absensi siswa per mapel, serta log piket gerbang masih dicatat pada buku fisik yang rentan hilang atau rusak.',
      impact: 'Dampak: Supervisi kepala sekolah lambat dan arsip akreditasi sulit dikumpulkan.',
      color: C.navyMid,
      soft: C.navySoft,
    },
    {
      num: '04',
      title: 'Pelaporan & Pengaduan Kurang Terstruktur',
      desc: 'Pengajuan cuti tanpa alur persetujuan berjenjang yang jelas serta ketiadaan kanal pelaporan rahasia bagi siswa/wali murid.',
      impact: 'Dampak: Alur persetujuan lambat dan kurangnya transparansi layanan sekolah.',
      color: C.emerald,
      soft: C.emeraldSoft,
    },
  ]

  problems.forEach((p, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const x = 0.55 + col * 6.22
    const y = 1.48 + row * 2.28
    const w = 6.0
    const h = 2.08

    addCard(slide, { x, y, w, h, accentLeft: p.color })

    slide.addShape('roundRect', {
      x: x + 0.24,
      y: y + 0.2,
      w: 0.44,
      h: 0.44,
      rectRadius: 0.1,
      fill: { color: p.soft },
      line: { type: 'none' },
    })
    slide.addText(p.num, {
      x: x + 0.24,
      y: y + 0.2,
      w: 0.44,
      h: 0.44,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: p.color,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })

    slide.addText(p.title, {
      x: x + 0.8,
      y: y + 0.2,
      w: w - 1.0,
      h: 0.44,
      fontFace: FONT,
      fontSize: 13,
      bold: true,
      color: C.ink,
      valign: 'middle',
      margin: 0,
    })

    slide.addText(p.desc, {
      x: x + 0.24,
      y: y + 0.74,
      w: w - 0.45,
      h: 0.72,
      fontFace: FONT,
      fontSize: 10,
      color: C.muted,
      lineSpacingMultiple: 1.25,
      margin: 0,
    })

    slide.addShape('roundRect', {
      x: x + 0.24,
      y: y + 1.52,
      w: w - 0.48,
      h: 0.38,
      rectRadius: 0.06,
      fill: { color: p.soft },
      line: { type: 'none' },
    })
    slide.addText(p.impact, {
      x: x + 0.34,
      y: y + 1.52,
      w: w - 0.68,
      h: 0.38,
      fontFace: FONT,
      fontSize: 9,
      bold: true,
      color: p.color === C.gold ? '92400E' : p.color,
      valign: 'middle',
      margin: 0,
    })
  })

  // Strip kesimpulan bawah
  addCard(slide, { x: 0.55, y: 6.1, w: 12.23, h: 0.76, fill: C.navySoft, border: C.navyBorder })
  slide.addText(
    'Inti Permasalahan: Ketika jumlah unit, guru, dan siswa terus bertumbuh, pengelolaan manual menjadi penghambat utama kecepatan keputusan yayasan dan kualitas layanan sekolah. Diperlukan satu ekosistem web terpusat yang bekerja real-time.',
    {
      x: 0.8,
      y: 6.15,
      w: 11.75,
      h: 0.66,
      fontFace: FONT,
      fontSize: 10.5,
      bold: true,
      color: C.navy,
      valign: 'middle',
      margin: 0,
    },
  )

  slide.addNotes(
    [
      'SLIDE 2 — LATAR BELAKANG:',
      'Sebelum membangun sistem ini, ada 4 masalah klasik yang hampir selalu muncul dalam pengelolaan yayasan pendidikan dengan banyak unit:',
      '1. Presensi manual atau perangkat lokal rentan titip absen dan membutuhkan berjam-jam untuk direkap di akhir bulan.',
      '2. Data antar unit TK, SD, SMP, SMA terpisah di banyak spreadsheet sehingga yayasan tidak punya pandangan real-time.',
      '3. Administrasi guru (jurnal mengajar, absensi siswa per mapel, catatan wali kelas, dan piket gerbang) masih berbasis buku kertas yang rawan tercecer.',
      '4. Alur pengajuan izin/cuti belum terdokumentasi berjenjang, dan sekolah belum memiliki saluran laporan aman terstandar untuk siswa/orang tua.',
    ].join('\n\n'),
  )
}

function buildSlide03Urgency(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 3,
    badge: 'Urgensi Pendidikan Islam',
    title: 'Mengapa Digitalisasi Sekolah & Yayasan Islam Menjadi Keharusan',
    subtitle: 'Menyelaraskan nilai amanah & profesionalisme (Itqan) dengan tuntutan regulasi pendidikan dan era Society 5.0',
  })

  const pillars = [
    {
      tag: 'AMANAH & AKUNTABILITAS',
      title: 'Tata Kelola Yayasan yang Transparan',
      bullets: [
        'Pengurus yayasan berhak memantau kehadiran, kedisiplinan, dan laporan unit secara objektif & real-time.',
        'Memperkuat kepercayaan (public trust) donatur, masyarakat, dan wali murid terhadap pengelolaan lembaga Islam.',
      ],
      accent: C.emerald,
      soft: C.emeraldSoft,
    },
    {
      tag: 'ITQAN (PROFESIONALISME)',
      title: 'Budaya Disiplin & Kerja Berbasis Data',
      bullets: [
        'Digitalisasi mewujudkan nilai itqan (bekerja rapi, tuntas, dan terukur) dalam pencatatan jam kerja dan KBM.',
        'Keputusan pembinaan SDM serta perencanaan program sekolah didukung data akurat (Data-Driven Decision Making).',
      ],
      accent: C.navyMid,
      soft: C.navySoft,
    },
    {
      tag: 'STANDAR AKREDITASI & REGULASI',
      title: 'Kesiapan BAN-PDM & Ekosistem Kemenag',
      bullets: [
        'Instrumen akreditasi (8 SNP / BAN-PDM) dan ekosistem digital Kemenag–Kemendikdasmen menuntut portofolio elektronik yang valid.',
        'Arsip jurnal mengajar, absensi siswa, dan log aktivitas tersimpan otomatis sehingga siap diaudit kapan saja.',
      ],
      accent: C.gold,
      soft: C.goldSoft,
    },
    {
      tag: 'DAYA SAING LEMBAGA ISLAM',
      title: 'Sekolah Islam Unggul, Modern & Ramah Anak',
      bullets: [
        'Menepis stigma tradisional: lembaga pendidikan Islam tampil adaptif teknologi tanpa meninggalkan karakter akhlak al-karimah.',
        'Layanan responsif dan kanal Sekolah Aman (anti-perundungan) menjadi nilai tambah utama bagi orang tua modern.',
      ],
      accent: C.emeraldDark,
      soft: C.emeraldSoft,
    },
  ]

  pillars.forEach((p, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const x = 0.55 + col * 6.22
    const y = 1.48 + row * 2.26
    const w = 6.0
    const h = 2.08

    addCard(slide, { x, y, w, h, accentTop: p.accent })

    slide.addShape('roundRect', {
      x: x + 0.22,
      y: y + 0.18,
      w: 2.65,
      h: 0.26,
      rectRadius: 0.13,
      fill: { color: p.soft },
      line: { type: 'none' },
    })
    slide.addText(p.tag, {
      x: x + 0.22,
      y: y + 0.18,
      w: 2.65,
      h: 0.26,
      fontFace: FONT,
      fontSize: 8,
      bold: true,
      color: p.accent === C.gold ? '92400E' : p.accent,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })

    slide.addText(p.title, {
      x: x + 0.22,
      y: y + 0.52,
      w: w - 0.44,
      h: 0.34,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: C.navy,
      margin: 0,
    })

    const bulletRuns = p.bullets.map((b) => ({
      text: b,
      options: { bullet: { indent: 12 }, fontSize: 10, color: C.muted, breakLine: true },
    }))
    slide.addText(bulletRuns, {
      x: x + 0.22,
      y: y + 0.92,
      w: w - 0.44,
      h: 1.05,
      fontFace: FONT,
      lineSpacingMultiple: 1.25,
      paraSpaceAfter: 4,
      margin: 0,
    })
  })

  // Kutipan Penguat di Bawah
  addCard(slide, { x: 0.55, y: 6.04, w: 12.23, h: 0.82, fill: C.navy, border: C.navy })
  slide.addText(
    '“Transformasi digital di lembaga pendidikan Islam bukan sekadar mengikuti tren teknologi, melainkan wujud amanah, transparansi, dan ikhtiar menjaga mutu pendidikan di era Society 5.0.”',
    {
      x: 0.8,
      y: 6.08,
      w: 11.7,
      h: 0.44,
      fontFace: FONT,
      fontSize: 10.5,
      italic: true,
      bold: true,
      color: C.white,
      valign: 'middle',
      margin: 0,
    },
  )
  slide.addText('Sumber Referensi: Analisis Kebijakan Transformasi Digital Pendidikan Islam (Kemenag RI, BAN-PDM & Kemdiktisaintek)', {
    x: 0.8,
    y: 6.54,
    w: 11.7,
    h: 0.24,
    fontFace: FONT,
    fontSize: 8.5,
    color: 'A7F3D0',
    margin: 0,
  })

  slide.addNotes(
    [
      'SLIDE 3 — URGENSI DIGITALISASI PENDIDIKAN ISLAM:',
      'Mengapa sekolah Islam dan yayasan Islam tidak boleh menunda digitalisasi?',
      'Pertama, dari sisi nilai Islam sendiri: tata kelola digital memperkuat prinsip Amanah (transparansi ke yayasan dan wali murid) serta Itqan (kerja profesional, rapi, dan terukur).',
      'Kedua, tuntutan regulasi: akreditasi BAN-PDM dan ekosistem pemerintah (Kemenag/Kemendikdasmen) kini mensyaratkan dokumen dan portofolio mutu berbasis elektronik.',
      'Ketiga, daya saing: orang tua muslim masa kini mencari sekolah Islam yang tidak hanya kuat adab dan tahfidz-nya, tetapi juga modern, tertib, responsif, dan menjamin keamanan anak.',
    ].join('\n\n'),
  )
}

function buildSlide04StatsSumbar(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 4,
    badge: 'Data & Fakta Sumbar',
    title: 'Potret & Statistik Digitalisasi Sekolah di Sumatera Barat',
    subtitle: 'Data resmi BPS Sumbar (2023–2024) & BBPMP Kemendikdasmen (Okt 2023): Kesiapan akses tinggi, namun adopsi operasional internal masih perlu dijembatani',
  })

  // KIRI: Grafik 1 (BPS Provinsi Sumatera Barat)
  addCard(slide, { x: 0.55, y: 1.42, w: 5.95, h: 3.72, accentTop: C.navyMid })
  slide.addText('1. Kesiapan Internet & Literasi TIK di Sumatera Barat', {
    x: 0.75,
    y: 1.56,
    w: 5.55,
    h: 0.3,
    fontFace: FONT,
    fontSize: 12,
    bold: true,
    color: C.navy,
    margin: 0,
  })
  slide.addText('Sumber: BPS Provinsi Sumatera Barat (Susenas / Stat. Telekomunikasi 2023–2024)', {
    x: 0.75,
    y: 1.85,
    w: 5.55,
    h: 0.22,
    fontFace: FONT,
    fontSize: 8.5,
    color: C.subtle,
    margin: 0,
  })

  slide.addChart(
    pptx.ChartType.bar,
    [
      {
        name: 'Sudah / Memiliki (%)',
        labels: ['RT Akses Internet\n(Sumbar)', 'RT Perkotaan\n(Sumbar)', 'RT Perdesaan\n(Sumbar)', 'Terampil TIK\n(Usia 15–59)'],
        values: [94.13, 96.68, 91.35, 88.37],
      },
      {
        name: 'Belum / Kesenjangan (%)',
        labels: ['RT Akses Internet\n(Sumbar)', 'RT Perkotaan\n(Sumbar)', 'RT Perdesaan\n(Sumbar)', 'Terampil TIK\n(Usia 15–59)'],
        values: [5.87, 3.32, 8.65, 11.63],
      },
    ],
    {
      x: 0.72,
      y: 2.12,
      w: 5.62,
      h: 2.86,
      barDir: 'bar',
      barGrouping: 'stacked',
      chartColors: [C.emerald, 'CBD5E1'],
      showLegend: true,
      legendPos: 'b',
      legendFontSize: 8.5,
      catAxisLabelFontSize: 8.5,
      catAxisLabelColor: C.ink,
      valAxisMinVal: 0,
      valAxisMaxVal: 100,
      valAxisLabelFontSize: 8,
      showValue: true,
      dataLabelFontSize: 8.5,
      dataLabelColor: C.white,
      dataLabelPosition: 'ctr',
    },
  )

  // KANAN: Grafik 2 (BBPMP Provinsi Sumatera Barat)
  addCard(slide, { x: 6.72, y: 1.42, w: 6.06, h: 3.72, accentTop: C.emerald })
  slide.addText('2. Adopsi Platform Rapor Pendidikan Sekolah di Sumbar', {
    x: 6.92,
    y: 1.56,
    w: 5.66,
    h: 0.3,
    fontFace: FONT,
    fontSize: 12,
    bold: true,
    color: C.navy,
    margin: 0,
  })
  slide.addText('Sumber: BBPMP Prov. Sumbar Kemendikdasmen (Okt 2023, N = 5.576 Satuan Pendidikan)', {
    x: 6.92,
    y: 1.85,
    w: 5.66,
    h: 0.22,
    fontFace: FONT,
    fontSize: 8.5,
    color: C.subtle,
    margin: 0,
  })

  slide.addChart(
    pptx.ChartType.bar,
    [
      {
        name: 'Sudah (%)',
        labels: ['Total Login\n(5.522/5.576)', 'Total Unduh\n(5.471/5.576)', 'Login SMA\n(330/332)', 'Login SMP\n(845/852)', 'Login SD\n(4.157/4.195)', 'Login SMK\n(190/197)'],
        values: [99.09, 98.11, 99.39, 99.17, 99.09, 96.44],
      },
      {
        name: 'Belum (%)',
        labels: ['Total Login\n(5.522/5.576)', 'Total Unduh\n(5.471/5.576)', 'Login SMA\n(330/332)', 'Login SMP\n(845/852)', 'Login SD\n(4.157/4.195)', 'Login SMK\n(190/197)'],
        values: [0.91, 1.89, 0.61, 0.83, 0.91, 3.56],
      },
    ],
    {
      x: 6.88,
      y: 2.12,
      w: 5.75,
      h: 2.86,
      barDir: 'col',
      barGrouping: 'clustered',
      chartColors: [C.navyMid, C.rose],
      showLegend: true,
      legendPos: 'b',
      legendFontSize: 8.5,
      catAxisLabelFontSize: 8,
      catAxisLabelColor: C.ink,
      valAxisMinVal: 0,
      valAxisMaxVal: 105,
      valAxisLabelFontSize: 8,
      showValue: true,
      dataLabelFontSize: 7.5,
      dataLabelColor: C.ink,
      dataLabelPosition: 'outEnd',
    },
  )

  // BAWAH: 3 Kartu Analisis Kesenjangan & Momentum
  const insights = [
    {
      stat: '94,13% & 88,37%',
      label: 'Warga Sumbar Siap Digital (BPS)',
      desc: 'Mayoritas rumah tangga Sumbar berinternet & SDM melek TIK, didominasi ponsel (smartphone).',
      fill: C.emeraldSoft,
      border: C.emeraldBorder,
      tone: C.emeraldDark,
    },
    {
      stat: 'Kesenjangan Nyata',
      label: 'Evaluasi BBPMP & Dapodik (2023–2024)',
      desc: '98–99% sekolah login/unduh Rapor Pendidikan, namun eksplorasi data internal masih rendah; lab komputer SD nasional baru ~12%.',
      fill: C.goldSoft,
      border: C.goldBorder,
      tone: '92400E',
    },
    {
      stat: 'Blank Spot & Manual',
      label: 'Tantangan Disdik Sumbar & Pelosok',
      desc: 'Titik pelosok/kepulauan (Mentawai, sebagian Kab. Agam) masih terkendala sinyal; operasional harian yayasan butuh aplikasi ringan via HP.',
      fill: C.navySoft,
      border: C.navyBorder,
      tone: C.navy,
    },
  ]

  insights.forEach((ins, i) => {
    const x = 0.55 + i * 4.14
    const y = 5.28
    const w = 3.95
    const h = 1.62
    addCard(slide, { x, y, w, h, fill: ins.fill, border: ins.border })
    slide.addText(ins.stat, {
      x: x + 0.16,
      y: y + 0.12,
      w: w - 0.32,
      h: 0.3,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: ins.tone,
      margin: 0,
    })
    slide.addText(ins.label, {
      x: x + 0.16,
      y: y + 0.44,
      w: w - 0.32,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: C.ink,
      margin: 0,
    })
    slide.addText(ins.desc, {
      x: x + 0.16,
      y: y + 0.72,
      w: w - 0.32,
      h: 0.8,
      fontFace: FONT,
      fontSize: 8.8,
      color: C.muted,
      lineSpacingMultiple: 1.2,
      margin: 0,
    })
  })

  slide.addNotes(
    [
      'SLIDE 4 — POTRET & STATISTIK SUMATERA BARAT (DATA TERVERIFIKASI):',
      'Slide ini menyajikan dua data resmi tanpa angka karangan:',
      '1. Data BPS Provinsi Sumatera Barat (Susenas / Statistik Telekomunikasi 2023–2024): 94,13% rumah tangga di Sumbar sudah mengakses internet (96,68% perkotaan, 91,35% perdesaan) dan 88,37% penduduk usia 15–59 tahun memiliki keterampilan TIK. Artinya, guru dan wali murid di Sumbar sudah sangat siap memakai aplikasi berbasis ponsel.',
      '2. Data BBPMP Provinsi Sumatera Barat (Oktober 2023, total 5.576 sekolah Dikdasmen): 99,09% (5.522 sekolah) sudah login Rapor Pendidikan dan 98,11% (5.471 sekolah) sudah mengunduh data rapor (SMA 99,39%, SMP 99,17%, SD 99,09%, SMK 96,44%).',
      'Namun catatan kritis dari BBPMP, Dinas Pendidikan Sumbar, dan Dapodik Kemendikdasmen menunjukkan kesenjangan penting: banyak sekolah baru berhenti pada tahap login/unduh untuk pelaporan pusat, belum memiliki sistem manajemen operasional harian terpadu sendiri, fasilitas komputer mandiri di SD secara nasional baru sekitar 12%, dan wilayah pelosok (seperti Kepulauan Mentawai serta titik tertentu di Kab. Agam) menghadapi kendala jaringan.',
      'Inilah alasan kuat mengapa SIMPEG Attin dibangun ringan dan Mobile-First agar bisa dijalankan langsung dari smartphone guru dan pimpinan unit.',
    ].join('\n\n'),
  )
}

function buildSlide05Goals(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 5,
    badge: 'Tujuan Pengembangan',
    title: 'Tujuan Strategis & Operasional Pengembangan SIMPEG',
    subtitle: 'Sasaran terukur yang ingin dicapai yayasan dan setiap unit sekolah melalui implementasi website terintegrasi',
  })

  // Kolom Kiri: Tujuan Strategis
  addCard(slide, { x: 0.55, y: 1.46, w: 5.95, h: 5.38, accentTop: C.navyMid })
  slide.addShape('roundRect', {
    x: 0.8,
    y: 1.7,
    w: 2.25,
    h: 0.34,
    rectRadius: 0.17,
    fill: { color: C.navyMid },
    line: { type: 'none' },
  })
  slide.addText('TUJUAN STRATEGIS', {
    x: 0.8,
    y: 1.7,
    w: 2.25,
    h: 0.34,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: C.white,
    align: 'center',
    valign: 'middle',
    margin: 0,
  })
  slide.addText('Tata Kelola Yayasan Jangka Panjang', {
    x: 0.8,
    y: 2.12,
    w: 5.45,
    h: 0.32,
    fontFace: FONT,
    fontSize: 14,
    bold: true,
    color: C.navy,
    margin: 0,
  })

  const strategic = [
    ['1. Satu Sumber Data Terpadu (Single Source of Truth)', 'Menyatukan data 4 unit sekolah (TKIT, SDIT, SMPIT, SMAIT) dengan isolasi hak akses yang rapi.'],
    ['2. Budaya Disiplin & Integritas Objektif', 'Menjamin presensi guru/pegawai bebas manipulasi melalui verifikasi wajah, geofence, dan waktu server.'],
    ['3. Transparansi & Akuntabilitas Real-Time', 'Menyajikan metrik kehadiran, jurnal KBM, dan persetujuan cuti secara langsung kepada pimpinan yayasan.'],
    ['4. Kesiapan Audit & Akreditasi Sekolah', 'Membangun arsip digital terstruktur (laporan berkop, rekap semester, log aktivitas) yang siap dicetak kapan pun.'],
  ]

  strategic.forEach(([hd, bd], i) => {
    const sy = 2.6 + i * 1.02
    addCard(slide, { x: 0.8, y: sy, w: 5.45, h: 0.88, fill: C.bg, border: C.line })
    slide.addText(hd, { x: 0.98, y: sy + 0.08, w: 5.1, h: 0.26, fontFace: FONT, fontSize: 10.5, bold: true, color: C.navy, margin: 0 })
    slide.addText(bd, { x: 0.98, y: sy + 0.36, w: 5.1, h: 0.44, fontFace: FONT, fontSize: 9.5, color: C.muted, margin: 0 })
  })

  // Kolom Kanan: Tujuan Operasional
  addCard(slide, { x: 6.83, y: 1.46, w: 5.95, h: 5.38, accentTop: C.emerald })
  slide.addShape('roundRect', {
    x: 7.08,
    y: 1.7,
    w: 2.45,
    h: 0.34,
    rectRadius: 0.17,
    fill: { color: C.emerald },
    line: { type: 'none' },
  })
  slide.addText('TUJUAN OPERASIONAL', {
    x: 7.08,
    y: 1.7,
    w: 2.45,
    h: 0.34,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: C.white,
    align: 'center',
    valign: 'middle',
    margin: 0,
  })
  slide.addText('Efisiensi Kerja Harian di Sekolah', {
    x: 7.08,
    y: 2.12,
    w: 5.45,
    h: 0.32,
    fontFace: FONT,
    fontSize: 14,
    bold: true,
    color: C.emeraldDark,
    margin: 0,
  })

  const operational = [
    ['1. Otomatisasi Presensi, Kartu ID & Slip Bulanan', 'Guru absen via HP dalam hitungan detik; kartu CR80, kode QR, dan slip kehadiran terbuat otomatis.'],
    ['2. Digitalisasi Alur Izin & Cuti 2 Tahap', 'Permohonan dari HP diproses Kepala Sekolah (Tahap 1) hingga Superadmin (Tahap 2) plus PDF cuti otomatis.'],
    ['3. Sinkronisasi Akademik, Jurnal & Absensi Siswa', 'Absensi siswa oleh Wali Kelas/Guru Mapel otomatis mengisi rekap kehadiran pada Jurnal Mengajar.'],
    ['4. Digitalisasi Piket Gerbang & Sekolah Aman', 'Pencatatan keterlambatan siswa di gerbang serta kanal pengaduan aman & anonim berbasis QR untuk warga sekolah.'],
  ]

  operational.forEach(([hd, bd], i) => {
    const sy = 2.6 + i * 1.02
    addCard(slide, { x: 7.08, y: sy, w: 5.45, h: 0.88, fill: C.bg, border: C.line })
    slide.addText(hd, { x: 7.26, y: sy + 0.08, w: 5.1, h: 0.26, fontFace: FONT, fontSize: 10.5, bold: true, color: C.emeraldDark, margin: 0 })
    slide.addText(bd, { x: 7.26, y: sy + 0.36, w: 5.1, h: 0.44, fontFace: FONT, fontSize: 9.5, color: C.muted, margin: 0 })
  })

  slide.addNotes(
    [
      'SLIDE 5 — TUJUAN PENGEMBANGAN:',
      'Tujuan sistem ini terbagi dua agar berdampak baik bagi pimpinan maupun pelaksana lapangan:',
      'Secara strategis, yayasan mendapatkan satu sumber data tunggal lintas 4 unit, pengawasan real-time, budaya disiplin yang adil, serta kesiapan akreditasi.',
      'Secara operasional, pekerjaan harian yang dulunya memakan kertas dan waktu — mulai dari rekap absen, pembuatan kartu ID PVC, form cuti, jurnal mengajar, absensi siswa, hingga piket gerbang — semuanya diotomatisasi dan disinkronkan.',
    ].join('\n\n'),
  )
}

function buildSlide06Benefits(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 6,
    badge: 'Manfaat Ekosistem',
    title: 'Manfaat Komprehensif bagi Seluruh Pemangku Kepentingan',
    subtitle: 'Satu platform terpadu yang menghadirkan nilai tambah nyata bagi Yayasan, Sekolah, Guru/Pegawai, hingga Murid & Wali Murid',
  })

  const stakeholders = [
    {
      role: '1. BAGI YAYASAN (SUPERADMIN PUSAT)',
      color: C.navy,
      soft: C.navySoft,
      items: [
        'Pengawasan terpusat seluruh unit (TKIT, SDIT, SMPIT, SMAIT) dari satu dasbor.',
        'Transparansi laporan kehadiran, ranking disiplin, & kepatuhan jurnal secara real-time.',
        'Kendali persetujuan cuti Tahap 2, kebijakan keamanan, & pengumuman terpadu.',
        'Dasar pengambilan keputusan strategis berbasis data historis yang valid.',
      ],
    },
    {
      role: '2. BAGI SEKOLAH & KEPALA SEKOLAH',
      color: C.emeraldDark,
      soft: C.emeraldSoft,
      items: [
        'Monitoring langsung kehadiran guru & siswa seluruh kelas tanpa menunggu laporan kertas.',
        'Supervisi & pemberian catatan pembinaan pada jurnal mengajar guru lebih cepat.',
        'Verifikasi izin/cuti staf Tahap 1 serta pengaturan jadwal piket gerbang langsung dari HP.',
        'Tata kelola administrasi modern siap akreditasi + panel rahasia Sekolah Aman.',
      ],
    },
    {
      role: '3. BAGI GURU & PEGAWAI',
      color: C.navyMid,
      soft: C.navySoft,
      items: [
        'Presensi harian praktis dari smartphone (wajah/QR) tanpa antre mesin fisik.',
        'Absensi siswa cepat (otomatis hadir, cukup centang yang tidak hadir) & sinkron ke jurnal.',
        'Pengajuan izin/cuti online dengan Formulir Cuti PDF otomatis & pantauan kuota.',
        'Akses instan riwayat kehadiran, slip bulanan, dan Kartu ID digital kapan saja.',
      ],
    },
    {
      role: '4. BAGI MURID & WALI MURID',
      color: C.emerald,
      soft: C.emeraldSoft,
      items: [
        'Catatan kehadiran siswa, keterlambatan gerbang, dan pembiasaan kelas tercatat rapi & akurat.',
        'Wali kelas mudah menindaklanjuti perkembangan serta komunikasi kepada orang tua.',
        'Akses Portal Sekolah Aman (/lapor-sekolah-aman) via tautan/QR tanpa login untuk melapor perundungan atau insiden secara aman & anonim.',
        'Membangun rasa aman dan kepercayaan penuh orang tua terhadap profesionalisme sekolah.',
      ],
    },
  ]

  stakeholders.forEach((s, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const x = 0.55 + col * 6.22
    const y = 1.44 + row * 2.75
    const w = 6.0
    const h = 2.58

    addCard(slide, { x, y, w, h, accentTop: s.color })

    slide.addShape('roundRect', {
      x: x + 0.2,
      y: y + 0.16,
      w: w - 0.4,
      h: 0.34,
      rectRadius: 0.08,
      fill: { color: s.soft },
      line: { type: 'none' },
    })
    slide.addText(s.role, {
      x: x + 0.32,
      y: y + 0.16,
      w: w - 0.64,
      h: 0.34,
      fontFace: FONT,
      fontSize: 10.5,
      bold: true,
      color: s.color,
      valign: 'middle',
      margin: 0,
    })

    const runs = s.items.map((it) => ({
      text: it,
      options: { bullet: { indent: 12 }, fontSize: 9.8, color: C.ink, breakLine: true },
    }))
    slide.addText(runs, {
      x: x + 0.22,
      y: y + 0.6,
      w: w - 0.44,
      h: 1.88,
      fontFace: FONT,
      lineSpacingMultiple: 1.22,
      paraSpaceAfter: 4,
      margin: 0,
    })
  })

  slide.addNotes(
    [
      'SLIDE 6 — MANFAAT MULTI-PIHAK:',
      'Sistem ini dirancang agar tidak hanya menguntungkan manajemen atas, melainkan dirasakan langsung manfaatnya oleh seluruh ekosistem sekolah:',
      '1. Yayasan mendapat kendali terpusat, transparansi real-time lintas 4 unit, dan laporan siap keputusan.',
      '2. Kepala Sekolah bisa melakukan supervisi jurnal, monitoring siswa, persetujuan izin, dan penanganan Sekolah Aman dalam genggaman.',
      '3. Guru & Pegawai merasakan pengurangan beban administratif: absensi siswa cepat, jurnal otomatis menarik angka kehadiran, dan slip/form cuti PDF tidak perlu diketik ulang.',
      '4. Murid & Wali Murid mendapat transparansi pencatatan serta perlindungan melalui kanal publik Sekolah Aman berbasis kode tiket dan anonimitas.',
    ].join('\n\n'),
  )
}

function buildSlide07Architecture(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 7,
    badge: 'Arsitektur & Teknologi',
    title: 'Fondasi Teknologi Modern, Aman & Siap Berkembang',
    subtitle: 'Dibangun menggunakan standar industri web modern yang ringan diakses dari ponsel dan terjamin integritas datanya',
  })

  const layers = [
    {
      num: 'LAPIS 1',
      title: 'Antarmuka Web & PWA Mobile-First',
      color: C.navyMid,
      soft: C.navySoft,
      tech: 'React 19  •  Vite 8  •  Tailwind CSS  •  Service Worker PWA',
      points: [
        'Satu kode sumber otomatis menyesuaikan layar HP (Bottom Navigation) maupun Desktop/Tablet.',
        'Dapat dipasang di layar utama HP (Add to Home Screen) dengan pembaruan versi otomatis.',
        'Mendukung mode Terang/Gelap dan penyesuaian ukuran huruf untuk pengguna non-teknis.',
      ],
    },
    {
      num: 'LAPIS 2',
      title: 'Basis Data Cloud & Sinkronisasi Real-Time',
      color: C.emerald,
      soft: C.emeraldSoft,
      tech: 'Supabase PostgreSQL  •  Realtime Subscriptions  •  Cloud Storage',
      points: [
        'Data unit, pegawai, presensi, jurnal, siswa, dan izin tersimpan terpusat di PostgreSQL.',
        'Pembaruan presensi tampil seketika (live) di dasbor Kepala Sekolah dan Superadmin.',
        'Penyimpanan cloud aman per unit untuk foto profil, bukti presensi, foto KBM, & lampiran cuti.',
      ],
    },
    {
      num: 'LAPIS 3',
      title: 'Keamanan Berlapis & Validasi Anti-Kecurangan',
      color: C.rose,
      soft: C.roseSoft,
      tech: 'Face-API 128-d Liveness  •  Anti-Fake GPS  •  Server Time  •  RBAC',
      points: [
        'Pengenalan wajah 128-dimensi dengan Liveness 3 Tahap (Hadap Depan → Samping → Senyum).',
        'Anti-Fake GPS (geofence radius unit & deteksi mock/zero-jitter) + Anti-Manipulasi Jam (/api/server-time).',
        'Role-Based Access Control (5 Role + isolasi unit), proteksi salah sandi 5x, 2FA, & Log Audit.',
      ],
    },
    {
      num: 'LAPIS 4',
      title: 'Otomasi Dokumen Resmi & Skalabilitas',
      color: C.gold,
      soft: C.goldSoft,
      tech: 'jsPDF + AutoTable  •  SheetJS (XLSX)  •  Export Word  •  QR/Barcode SVG',
      points: [
        'Ekspor instan laporan berkop Yayasan/Unit ke PDF, Excel, Word, dan Cetak Kartu PVC CR80.',
        'Formulir Permohonan Cuti PDF dan Slip Kehadiran terisi otomatis tanpa mengetik ulang.',
        'Arsitektur modular siap dikembangkan untuk modul keuangan, rapor, maupun penambahan unit baru.',
      ],
    },
  ]

  layers.forEach((l, i) => {
    const col = i % 2
    const row = Math.floor(i / 2)
    const x = 0.55 + col * 6.22
    const y = 1.44 + row * 2.75
    const w = 6.0
    const h = 2.58

    addCard(slide, { x, y, w, h, accentLeft: l.color })

    slide.addShape('roundRect', {
      x: x + 0.22,
      y: y + 0.16,
      w: 0.95,
      h: 0.26,
      rectRadius: 0.06,
      fill: { color: l.soft },
      line: { type: 'none' },
    })
    slide.addText(l.num, {
      x: x + 0.22,
      y: y + 0.16,
      w: 0.95,
      h: 0.26,
      fontFace: FONT,
      fontSize: 8.5,
      bold: true,
      color: l.color === C.gold ? '92400E' : l.color,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })

    slide.addText(l.title, {
      x: x + 1.25,
      y: y + 0.13,
      w: w - 1.45,
      h: 0.32,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: C.ink,
      valign: 'middle',
      margin: 0,
    })

    slide.addShape('roundRect', {
      x: x + 0.22,
      y: y + 0.52,
      w: w - 0.44,
      h: 0.3,
      rectRadius: 0.06,
      fill: { color: C.bg },
      line: { color: C.line, width: 0.75 },
    })
    slide.addText(l.tech, {
      x: x + 0.32,
      y: y + 0.52,
      w: w - 0.64,
      h: 0.3,
      fontFace: FONT,
      fontSize: 8.8,
      bold: true,
      color: C.navyMid,
      valign: 'middle',
      margin: 0,
    })

    const runs = l.points.map((pt) => ({
      text: pt,
      options: { bullet: { indent: 12 }, fontSize: 9.5, color: C.muted, breakLine: true },
    }))
    slide.addText(runs, {
      x: x + 0.22,
      y: y + 0.9,
      w: w - 0.44,
      h: 1.56,
      fontFace: FONT,
      lineSpacingMultiple: 1.22,
      paraSpaceAfter: 4,
      margin: 0,
    })
  })

  slide.addNotes(
    [
      'SLIDE 7 — ARSITEKTUR & TEKNOLOGI:',
      'Dari sisi teknis, sistem ini dibangun dengan 4 pilar teknologi modern agar aman, cepat, dan mudah dipelihara jangka panjang:',
      'Lapis 1 (Frontend & PWA): React 19, Vite 8, dan Tailwind CSS yang mendukung PWA sehingga aplikasi ringan dibuka di smartphone dan otomatis memperbarui cache saat ada pembaruan.',
      'Lapis 2 (Cloud & Database): Supabase PostgreSQL dengan sinkronisasi real-time serta penyimpanan cloud untuk foto presensi, bukti KBM, dan lampiran surat izin.',
      'Lapis 3 (Keamanan Berlapis): Tidak sekadar login biasa — presensi menggunakan Face Recognition 128-dimensi dengan Liveness 3 Tahap (hadap depan, samping, senyum) untuk mencegah foto/video palsu, Anti-Fake GPS berbasis radius geofence unit, serta verifikasi waktu server (/api/server-time) sehingga mengubah jam HP tidak dapat memanipulasi keterlambatan.',
      'Lapis 4 (Otomasi Dokumen): Semua laporan PDF, Excel, Word, hingga Kartu ID CR80 PVC dicetak langsung dari satu sumber data tanpa olah ulang manual.',
    ].join('\n\n'),
  )
}

function buildSlide08Workflow(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 8,
    badge: 'Cara Kerja Sistem',
    title: 'Alur Kerja End-to-End Ekosistem Sekolah Digital',
    subtitle: 'Bagaimana data mengalir mulus dari pengaturan pusat hingga aktivitas harian guru, pengawasan pimpinan, dan layanan wali murid',
  })

  const steps = [
    {
      step: 'TAHAP 1',
      actor: 'Superadmin & Admin Unit',
      title: 'Setup Master & Aturan Unit',
      color: C.navy,
      soft: C.navySoft,
      items: [
        'Mengatur titik koordinat GPS & radius geofence tiap unit sekolah.',
        'Mengimpor data Guru/Pegawai, Siswa, Kelas, Mapel & Jadwal.',
        'Menerbitkan Kartu ID CR80 & mengatur hak akses role.',
      ],
    },
    {
      step: 'TAHAP 2',
      actor: 'Guru, Pegawai & Petugas',
      title: 'Operasional Harian via HP',
      color: C.emerald,
      soft: C.emeraldSoft,
      items: [
        'Presensi masuk/pulang (Wajah Liveness / QR Kios) dalam radius.',
        'Mengisi absensi siswa per kelas/mapel & jurnal mengajar KBM.',
        'Mencatat log piket gerbang & mengajukan izin/cuti online.',
      ],
    },
    {
      step: 'TAHAP 3',
      actor: 'Kepala Sekolah Unit',
      title: 'Verifikasi & Supervisi Unit',
      color: C.navyMid,
      soft: C.navySoft,
      items: [
        'Memantau kehadiran real-time guru & siswa seluruh kelas.',
        'Menyetujui/menolak pengajuan izin & cuti Tahap 1.',
        'Memberi catatan pembinaan jurnal & menangani Sekolah Aman.',
      ],
    },
    {
      step: 'TAHAP 4',
      actor: 'Yayasan & Siswa/Wali Murid',
      title: 'Konsolidasi, Laporan & Layanan',
      color: C.gold,
      soft: C.goldSoft,
      items: [
        'Superadmin memberi persetujuan final izin/cuti (Tahap 2).',
        'Rekap resmi berkop yayasan (PDF/Excel/Word) & ranking siap cetak.',
        'Siswa & Wali Murid terhubung lewat kanal publik Sekolah Aman.',
      ],
    },
  ]

  steps.forEach((st, i) => {
    const x = 0.55 + i * 3.12
    const y = 1.48
    const w = 2.88
    const h = 3.85

    addCard(slide, { x, y, w, h, accentTop: st.color })

    slide.addShape('roundRect', {
      x: x + 0.18,
      y: y + 0.18,
      w: 0.9,
      h: 0.26,
      rectRadius: 0.13,
      fill: { color: st.color },
      line: { type: 'none' },
    })
    slide.addText(st.step, {
      x: x + 0.18,
      y: y + 0.18,
      w: 0.9,
      h: 0.26,
      fontFace: FONT,
      fontSize: 8.5,
      bold: true,
      color: C.white,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })

    slide.addText(st.actor, {
      x: x + 0.18,
      y: y + 0.52,
      w: w - 0.36,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9,
      bold: true,
      color: st.color === C.gold ? '92400E' : st.color,
      margin: 0,
    })

    slide.addText(st.title, {
      x: x + 0.18,
      y: y + 0.78,
      w: w - 0.36,
      h: 0.48,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: C.ink,
      margin: 0,
    })

    const runs = st.items.map((it) => ({
      text: it,
      options: { bullet: { indent: 11 }, fontSize: 9.5, color: C.muted, breakLine: true },
    }))
    slide.addText(runs, {
      x: x + 0.18,
      y: y + 1.34,
      w: w - 0.36,
      h: 2.35,
      fontFace: FONT,
      lineSpacingMultiple: 1.25,
      paraSpaceAfter: 6,
      margin: 0,
    })

    // Panah penghubung antar-tahap
    if (i < steps.length - 1) {
      slide.addText('▶', {
        x: x + w + 0.01,
        y: y + 1.7,
        w: 0.22,
        h: 0.35,
        fontFace: FONT,
        fontSize: 13,
        bold: true,
        color: C.emerald,
        align: 'center',
        valign: 'middle',
        margin: 0,
      })
    }
  })

  // Bar Bawah: Siklus Umpan Balik & Integrasi Data
  addCard(slide, { x: 0.55, y: 5.52, w: 12.23, h: 1.32, fill: C.emeraldSoft, border: C.emeraldBorder })
  slide.addText('Integrasi Otomatis Antar-Modul (Zero Double-Input)', {
    x: 0.8,
    y: 5.64,
    w: 11.7,
    h: 0.28,
    fontFace: FONT,
    fontSize: 11.5,
    bold: true,
    color: C.emeraldDark,
    margin: 0,
  })
  slide.addText(
    '• Presensi Pegawai → langsung memperbarui KPI Dashboard, Slip Kehadiran, & Ranking Disiplin.\n• Absensi Siswa → otomatis mengisi angka Hadir/Sakit/Izin/Alpa pada Jurnal Mengajar Guru.\n• Pengajuan Cuti → otomatis menghasilkan PDF Form Cuti & memotong sisa kuota hanya setelah disetujui penuh.',
    {
      x: 0.8,
      y: 5.95,
      w: 11.7,
      h: 0.82,
      fontFace: FONT,
      fontSize: 9.5,
      color: C.ink,
      lineSpacingMultiple: 1.28,
      margin: 0,
    },
  )

  slide.addNotes(
    [
      'SLIDE 8 — CARA KERJA END-TO-END:',
      'Alur kerja SIMPEG dirancang mengalir tanpa input ganda:',
      '1. Admin menyiapkan master unit, radius lokasi, jadwal pelajaran, dan akun guru.',
      '2. Setiap pagi, guru melakukan presensi di HP, mencatat absensi siswa di kelas, mengisi jurnal mengajar, atau mencatat piket gerbang.',
      '3. Kepala Sekolah langsung melihat kondisi unit secara live, memverifikasi cuti tahap pertama, memberi catatan pembinaan jurnal, dan memantau laporan Sekolah Aman.',
      '4. Superadmin yayasan melakukan persetujuan akhir dan kapan saja dapat mengekspor rekap resmi berkop yayasan dalam format PDF, Excel, atau Word.',
    ].join('\n\n'),
  )
}

function buildSlide09LeadershipUI(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 9,
    badge: 'Tampilan Pimpinan & Admin',
    title: 'Kendali Yayasan & Kepala Sekolah dalam Genggaman',
    subtitle: 'Tangkapan layar asli antarmuka mobile untuk Superadmin Pusat & Kepala Sekolah Unit',
  })

  // Kiri: 3 Kartu Penjelasan Peran Pimpinan
  const points = [
    {
      title: 'Dashboard Yayasan Lintas Unit (Superadmin)',
      desc: 'Memantau total pegawai, persentase hadir tepat waktu, terlambat, serta beralih cakupan Semua Unit atau per unit lewat Menu Drawer.',
      accent: C.navyMid,
    },
    {
      title: 'Pusat Kendali Kepala Sekolah Unit',
      desc: 'Pengingat otomatis permohonan cuti menunggu, Monitoring Presensi live, Supervisi Jurnal Guru, serta panel rahasia Sekolah Aman.',
      accent: C.emerald,
    },
    {
      title: 'Verifikasi Izin & Cuti Berjenjang 2 Tahap',
      desc: 'Kepala Sekolah meninjau lampiran surat dokter / Form Cuti PDF dan memberi persetujuan Tahap 1 sebelum diteruskan ke Superadmin (Tahap 2).',
      accent: C.gold,
    },
  ]

  points.forEach((pt, i) => {
    const py = 1.48 + i * 1.78
    addCard(slide, { x: 0.55, y: py, w: 4.75, h: 1.6, accentLeft: pt.accent })
    slide.addText(pt.title, {
      x: 0.78,
      y: py + 0.16,
      w: 4.35,
      h: 0.36,
      fontFace: FONT,
      fontSize: 11.5,
      bold: true,
      color: C.navy,
      margin: 0,
    })
    slide.addText(pt.desc, {
      x: 0.78,
      y: py + 0.56,
      w: 4.35,
      h: 0.92,
      fontFace: FONT,
      fontSize: 9.8,
      color: C.muted,
      lineSpacingMultiple: 1.25,
      margin: 0,
    })
  })

  // Kanan: 3 Phone Mockups Asli
  addPhoneMockup(slide, {
    imgPath: ASSETS.adminDashboard,
    x: 5.55,
    y: 1.48,
    screenH: 4.55,
    tag: 'Superadmin Mobile',
    caption: 'Dashboard pusat & KPI lintas unit',
  })
  addPhoneMockup(slide, {
    imgPath: ASSETS.kepsekBeranda,
    x: 8.0,
    y: 1.48,
    screenH: 4.55,
    tag: 'Beranda Kepsek',
    caption: 'Menu manajemen & alert izin pending',
  })
  addPhoneMockup(slide, {
    imgPath: ASSETS.kepsekIzin,
    x: 10.45,
    y: 1.48,
    screenH: 4.55,
    tag: 'Approval Izin',
    caption: 'Tinjau lampiran & setujui Tahap 1',
  })

  slide.addNotes(
    [
      'SLIDE 9 — TAMPILAN ASLI KENDALI YAYASAN & KEPALA SEKOLAH:',
      'Berikut adalah tangkapan layar asli aplikasi saat dibuka di ponsel:',
      '1. Di sisi kiri gambar: Superadmin dapat membuka Dashboard Pusat melalui browser HP dengan navigasi drawer untuk memantau semua unit sekaligus.',
      '2. Di tengah: Kepala Sekolah memiliki kartu khusus "Menu Manajemen Kepala Sekolah" lengkap dengan pengingat jumlah pengajuan cuti yang menunggu tinjauan serta badge laporan mendesak Sekolah Aman.',
      '3. Di kanan: Halaman Persetujuan Izin memudahkan pimpinan memeriksa surat dokter atau PDF form cuti dan langsung menyetujui/menolak dari HP.',
    ].join('\n\n'),
  )
}

function buildSlide10MobileUX(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 10,
    badge: 'Kemudahan Akses Mobile',
    title: 'Dirancang Mobile-Friendly & Ramah Pengguna Non-Teknis',
    subtitle: 'Akses mudah kapan saja lewat browser HP (Chrome/Safari) atau ikon PWA dengan tombol besar & alur langkah yang jelas',
  })

  // Strip 4 Keunggulan UX Mobile di atas
  const ux = [
    ['Tanpa Instalasi Rumit', 'Cukup buka tautan web atau pasang sebagai PWA ringan langsung di layar HP.'],
    ['Navigasi Jempol 5 Tombol', 'Beranda, Riwayat, Presensi (tengah), Izin/Cuti, dan Profil selalu mudah dijangkau.'],
    ['Ramah Pengguna Senior', 'Teks kontras tinggi, tombol bulat besar, pilihan ukuran huruf & mode Terang/Gelap.'],
    ['Satu Sumber Identitas', 'Kartu ID digital CR80, Barcode 1D, dan QR Presensi langsung siap di HP pegawai.'],
  ]
  ux.forEach(([hd, bd], i) => {
    const uxX = 0.55 + i * 3.1
    addCard(slide, { x: uxX, y: 1.42, w: 2.95, h: 1.15, fill: C.white, border: C.line, accentTop: i % 2 === 0 ? C.navyMid : C.emerald })
    slide.addText(hd, { x: uxX + 0.14, y: 1.54, w: 2.67, h: 0.26, fontFace: FONT, fontSize: 10, bold: true, color: C.navy, margin: 0 })
    slide.addText(bd, { x: uxX + 0.14, y: 1.82, w: 2.67, h: 0.66, fontFace: FONT, fontSize: 8.8, color: C.muted, lineSpacingMultiple: 1.2, margin: 0 })
  })

  // 4 Phone Mockups Asli untuk Guru/Pegawai
  const phones = [
    { img: ASSETS.guruLogin, tag: '1. Login Simpel', cap: 'Cukup NIY / Email & sandi; sesi tersimpan otomatis' },
    { img: ASSETS.guruFace, tag: '2. Daftar Wajah', cap: 'Panduan visual 3 tahap (Depan, Samping, Senyum)' },
    { img: ASSETS.guruAbsensiSiswa, tag: '3. Absensi Siswa', cap: 'Otomatis Hadir; ketuk H/S/I/A dalam hitungan detik' },
    { img: ASSETS.guruKartuId, tag: '4. Kartu ID PVC', cap: 'Pratinjau 2 sisi & unduh PDF standar CR80' },
  ]
  phones.forEach((ph, i) => {
    const px = 0.92 + i * 3.08
    addPhoneMockup(slide, {
      imgPath: ph.img,
      x: px,
      y: 2.74,
      screenH: 3.45,
      tag: ph.tag,
      caption: ph.cap,
    })
  })

  slide.addNotes(
    [
      'SLIDE 10 — KEMUDAHAN AKSES & PENGALAMAN PENGGUNA (MOBILE-FRIENDLY):',
      'Mengingat mayoritas guru dan staf mengakses sistem melalui smartphone, antarmuka dibuat sederhana agar pengguna yang kurang terbiasa dengan teknologi tetap nyaman:',
      '1. Login cukup menggunakan NIY, dengan fitur "Ingat saya" agar guru tidak perlu login ulang tiap hari.',
      '2. Pendaftaran scan wajah dilengkapi panduan lingkaran oval dan indikator 1. Depan, 2. Samping, 3. Senyum yang mudah diikuti.',
      '3. Absensi siswa didesain cerdas: seluruh siswa otomatis tercentang Hadir, sehingga guru cukup mengetuk siswa yang Sakit/Izin/Alpa saja.',
      '4. Kartu ID pegawai 2 sisi sudah tersedia di HP dan dapat diunduh sebagai PDF ukuran CR80 siap cetak.',
    ].join('\n\n'),
  )
}

function buildSlide11ImpactRoadmap(pptx) {
  const slide = pptx.addSlide()
  addChrome(slide, {
    slideNum: 11,
    badge: 'Dampak & Peta Jalan',
    title: 'Dampak Strategis & Peta Jalan Implementasi Bertahap',
    subtitle: 'Nilai tambah jangka panjang bagi lembaga serta langkah adopsi sistematis tanpa mengganggu proses belajar-mengajar',
  })

  // Bagian Atas: 3 Kartu Dampak Jangka Panjang
  const impacts = [
    {
      metric: 'Real-Time & Akuntabel',
      title: 'Efisiensi Administrasi Berkelanjutan',
      desc: 'Menghilangkan pekerjaan rekap manual bulanan di tata usaha dan mempercepat pelaporan ke pengurus yayasan.',
      color: C.navyMid,
      soft: C.navySoft,
    },
    {
      metric: 'Anti-Manipulasi Data',
      title: 'Integritas Disiplin & Audit Mutu',
      desc: 'Kombinasi biometrik liveness, geofence, dan server time menghasilkan data SDM yang valid untuk evaluasi & akreditasi.',
      color: C.emerald,
      soft: C.emeraldSoft,
    },
    {
      metric: 'Budaya Sekolah Aman',
      title: 'Kepercayaan Orang Tua Meningkat',
      desc: 'Pelayanan cepat, transparansi kehadiran siswa, dan kanal pelaporan Sekolah Aman menjaga reputasi lembaga Islam modern.',
      color: C.gold,
      soft: C.goldSoft,
    },
  ]

  impacts.forEach((imp, i) => {
    const ix = 0.55 + i * 4.14
    addCard(slide, { x: ix, y: 1.46, w: 3.95, h: 1.98, accentTop: imp.color })
    slide.addShape('roundRect', {
      x: ix + 0.18,
      y: 1.66,
      w: 2.15,
      h: 0.28,
      rectRadius: 0.14,
      fill: { color: imp.soft },
      line: { type: 'none' },
    })
    slide.addText(imp.metric, {
      x: ix + 0.18,
      y: 1.66,
      w: 2.15,
      h: 0.28,
      fontFace: FONT,
      fontSize: 8.8,
      bold: true,
      color: imp.color === C.gold ? '92400E' : imp.color,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })
    slide.addText(imp.title, { x: ix + 0.18, y: 2.02, w: 3.58, h: 0.34, fontFace: FONT, fontSize: 12, bold: true, color: C.ink, margin: 0 })
    slide.addText(imp.desc, {
      x: ix + 0.18,
      y: 2.4,
      w: 3.58,
      h: 0.9,
      fontFace: FONT,
      fontSize: 9.5,
      color: C.muted,
      lineSpacingMultiple: 1.25,
      margin: 0,
    })
  })

  // Bagian Bawah: Peta Jalan Implementasi 4 Fase
  slide.addText('Peta Jalan Implementasi di Sekolah & Yayasan', {
    x: 0.55,
    y: 3.66,
    w: 12.2,
    h: 0.32,
    fontFace: FONT,
    fontSize: 13.5,
    bold: true,
    color: C.navy,
    margin: 0,
  })

  const phases = [
    {
      phase: 'FASE 1 · MINGGU 1',
      title: 'Setup Master & Geofence',
      desc: 'Penetapan titik GPS & radius tiap unit (TK–SMA), impor data guru & siswa, serta pengaturan penandatangan dokumen.',
      color: C.navy,
    },
    {
      phase: 'FASE 2 · MINGGU 2',
      title: 'Sosialisasi & Enroll Wajah',
      desc: 'Pendampingan login mobile guru/kepala sekolah menggunakan panduan PDF per role & pendaftaran biometrik wajah 3 tahap.',
      color: C.navyMid,
    },
    {
      phase: 'FASE 3 · MINGGU 3–4',
      title: 'Uji Coba & Go-Live Harian',
      desc: 'Penerapan penuh presensi mobile, alur cuti 2 tahap, absensi siswa, jurnal KBM, piket gerbang, & publikasi QR Sekolah Aman.',
      color: C.emerald,
    },
    {
      phase: 'FASE 4 · BERKELANJUTAN',
      title: 'Evaluasi & Pengayaan Fitur',
      desc: 'Review kepatuhan bulanan yayasan, ekspor laporan akreditasi, dan integrasi lanjutan sesuai kebutuhan sekolah.',
      color: C.emeraldDark,
    },
  ]

  phases.forEach((ph, i) => {
    const px = 0.55 + i * 3.12
    const py = 4.08
    const pw = 2.88
    const phH = 2.7
    addCard(slide, { x: px, y: py, w: pw, h: phH, accentLeft: ph.color })

    slide.addShape('roundRect', {
      x: px + 0.2,
      y: py + 0.2,
      w: 1.95,
      h: 0.28,
      rectRadius: 0.14,
      fill: { color: ph.color },
      line: { type: 'none' },
    })
    slide.addText(ph.phase, {
      x: px + 0.2,
      y: py + 0.2,
      w: 1.95,
      h: 0.28,
      fontFace: FONT,
      fontSize: 8.2,
      bold: true,
      color: C.white,
      align: 'center',
      valign: 'middle',
      margin: 0,
    })

    slide.addText(ph.title, {
      x: px + 0.2,
      y: py + 0.6,
      w: pw - 0.36,
      h: 0.44,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: C.ink,
      margin: 0,
    })

    slide.addText(ph.desc, {
      x: px + 0.2,
      y: py + 1.12,
      w: pw - 0.36,
      h: 1.4,
      fontFace: FONT,
      fontSize: 9.5,
      color: C.muted,
      lineSpacingMultiple: 1.28,
      margin: 0,
    })
  })

  slide.addNotes(
    [
      'SLIDE 11 — DAMPAK STRATEGIS & PETA JALAN IMPLEMENTASI:',
      'Penerapan sistem baru harus dilakukan bertahap agar guru dan staf tidak merasa terbebani:',
      'Minggu 1: Admin pusat & unit menyiapkan data master, titik koordinat sekolah, dan format penandatangan resmi.',
      'Minggu 2: Sosialisasi singkat menggunakan 3 buku panduan mobile PDF yang sudah disiapkan khusus per role (Admin, Kepala Sekolah, Guru), dilanjutkan pendaftaran wajah.',
      'Minggu 3–4: Go-live operasional harian secara menyeluruh termasuk jurnal mengajar, absensi siswa, piket gerbang, dan pemasangan QR Sekolah Aman.',
      'Fase Berkelanjutan: Evaluasi bulanan bersama pengurus yayasan berdasarkan data nyata dari sistem.',
    ].join('\n\n'),
  )
}

function buildSlide12Closing(pptx) {
  const slide = pptx.addSlide()
  slide.background = { color: C.navy }

  slide.addShape('rect', { x: 0, y: 0, w: 13.333, h: 0.1, fill: { color: C.emerald }, line: { type: 'none' } })
  slide.addShape('rect', { x: 0, y: 7.4, w: 13.333, h: 0.1, fill: { color: C.emerald }, line: { type: 'none' } })

  // Kartu logo tengah atas
  slide.addShape('roundRect', {
    x: 6.16,
    y: 0.72,
    w: 1.0,
    h: 1.0,
    rectRadius: 0.18,
    fill: { color: C.white },
    line: { type: 'none' },
  })
  slide.addImage({ path: ASSETS.logo, x: 6.26, y: 0.82, w: 0.8, h: 0.8 })

  slide.addText('KESIMPULAN & KOMITMEN TRANSFORMASI DIGITAL', {
    x: 1.5,
    y: 1.92,
    w: 10.33,
    h: 0.34,
    fontFace: FONT,
    fontSize: 10.5,
    bold: true,
    color: 'A7F3D0',
    align: 'center',
    margin: 0,
  })

  slide.addText('Menuju Sekolah & Yayasan Islam yang\nAmanah, Modern, dan Unggul Berbasis Data', {
    x: 1.1,
    y: 2.34,
    w: 11.13,
    h: 1.2,
    fontFace: FONT,
    fontSize: 28,
    bold: true,
    color: C.white,
    align: 'center',
    lineSpacingMultiple: 1.18,
    margin: 0,
  })

  // 3 Kotak Ringkasan Penutup
  const takeaways = [
    ['Terintegrasi Lintas Unit', 'Menyatukan TKIT, SDIT, SMPIT, dan SMAIT dalam satu sistem aman dengan hak akses terpisah.'],
    ['Mudah di Ponsel (PWA)', 'Siap dipakai langsung dari HP oleh guru dan pimpinan dengan dukungan panduan PDF per role.'],
    ['Siap Implementasi Penuh', 'Fitur kepegawaian, akademik, kesiswaan, & Sekolah Aman telah terbangun dan siap dioperasikan.'],
  ]
  takeaways.forEach(([hd, bd], i) => {
    const tx = 0.95 + i * 3.92
    slide.addShape('roundRect', {
      x: tx,
      y: 3.85,
      w: 3.62,
      h: 1.65,
      rectRadius: 0.12,
      fill: { color: '263480' },
      line: { color: '4F5EC2', width: 1 },
    })
    slide.addText(hd, {
      x: tx + 0.2,
      y: 4.02,
      w: 3.22,
      h: 0.34,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: 'A7F3D0',
      align: 'center',
      margin: 0,
    })
    slide.addText(bd, {
      x: tx + 0.2,
      y: 4.44,
      w: 3.22,
      h: 0.9,
      fontFace: FONT,
      fontSize: 9.8,
      color: 'E2E8F0',
      align: 'center',
      lineSpacingMultiple: 1.25,
      margin: 0,
    })
  })

  // Call to Action Penutup
  slide.addShape('roundRect', {
    x: 2.85,
    y: 5.85,
    w: 7.63,
    h: 0.64,
    rectRadius: 0.32,
    fill: { color: C.emerald },
    line: { type: 'none' },
  })
  slide.addText('Mari Wujudkan Tata Kelola Pendidikan Islam yang Modern & Transparan — Mulai Hari Ini', {
    x: 2.85,
    y: 5.85,
    w: 7.63,
    h: 0.64,
    fontFace: FONT,
    fontSize: 11.5,
    bold: true,
    color: C.white,
    align: 'center',
    valign: 'middle',
    margin: 0,
  })

  slide.addText('Terima Kasih  •  Diskusi & Tanya Jawab  •  SIMPEG Yayasan Islam Attin Indonesia', {
    x: 1.0,
    y: 6.76,
    w: 11.33,
    h: 0.3,
    fontFace: FONT,
    fontSize: 10,
    color: 'CBD5E1',
    align: 'center',
    margin: 0,
  })

  slide.addNotes(
    [
      'SLIDE 12 — PENUTUP & KESIMPULAN:',
      'Sebagai penutup, digitalisasi melalui SIMPEG Attin bukan sekadar menghadirkan aplikasi baru, tetapi membangun budaya kerja yang lebih amanah, transparan, efisien, dan siap menghadapi standar mutu pendidikan modern.',
      'Seluruh modul inti beserta 3 buku panduan mobile untuk Admin, Kepala Sekolah, dan Guru/Pegawai sudah siap digunakan.',
      'Kami mengundang Bapak/Ibu pimpinan yayasan dan kepala sekolah untuk berdiskusi, menentukan jadwal uji coba unit, dan memulai langkah transformasi digital bersama.',
      'Terima kasih. Wassalamu’alaikum warahmatullahi wabarakatuh.',
    ].join('\n\n'),
  )
}

async function main() {
  assertAssetsExist()

  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = 'Tim Pengembang SIMPEG Attin'
  pptx.company = 'Yayasan Islam Attin Indonesia'
  pptx.subject = 'Presentasi Sistem Digitalisasi Sekolah & Yayasan Islam Terpadu'
  pptx.title = 'SIMPEG Attin — Digitalisasi Sekolah & Yayasan Islam Modern'

  buildSlide01Cover(pptx)
  buildSlide02Background(pptx)
  buildSlide03Urgency(pptx)
  buildSlide04StatsSumbar(pptx)
  buildSlide05Goals(pptx)
  buildSlide06Benefits(pptx)
  buildSlide07Architecture(pptx)
  buildSlide08Workflow(pptx)
  buildSlide09LeadershipUI(pptx)
  buildSlide10MobileUX(pptx)
  buildSlide11ImpactRoadmap(pptx)
  buildSlide12Closing(pptx)

  await pptx.writeFile({ fileName: OUTPUT_PPTX })
  const stat = fs.statSync(OUTPUT_PPTX)
  console.log(`[PPTX OK] ${path.relative(ROOT, OUTPUT_PPTX)} (${Math.round(stat.size / 1024)} KB)`)
}

main().catch((err) => {
  console.error('GAGAL membuat presentasi:', err)
  process.exit(1)
})
