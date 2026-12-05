/**
 * Analisis liveness wajah untuk pendaftaran biometrik (Face Enrollment).
 * ----------------------------------------------------------------------------
 * Dua kemampuan yang dipakai modal pendaftaran:
 *   1. analyzeFacePose()    -> menentukan apakah wajah sedang menghadap DEPAN
 *                              atau sudah menoleh ke SAMPING (yaw kiri/kanan).
 *   2. createBlinkTracker() -> mendeteksi satu kali kedip mata (liveness).
 *
 * Seluruh metrik dihitung dari landmark 68 titik face-api.js dan DINORMALISASI
 * terhadap ukuran wajah sendiri (jarak antar-mata & lebar rahang). Dengan begitu
 * ambang yang sama berlaku untuk kamera 320px maupun 1080px, dan untuk wajah
 * yang dekat maupun jauh dari kamera.
 *
 * Modul ini murni (tidak menyentuh DOM) sehingga bisa diuji langsung di Node.
 */

// ---------------------------------------------------------------------------
// Indeks landmark 68 face-api.js
// ---------------------------------------------------------------------------
const LM = {
  rahangKiri: 0,         // ujung rahang sisi kiri gambar
  rahangKanan: 16,       // ujung rahang sisi kanan gambar
  ujungHidung: 30,       // ujung hidung (puncak)
  pangkalHidung: 33,     // bawah hidung / septum
  mataKiri: [36, 37, 38, 39, 40, 41],
  mataKanan: [42, 43, 44, 45, 46, 47],
  bibirKiri: 48,         // sudut bibir luar kiri
  bibirKanan: 54,        // sudut bibir luar kanan
  bibirAtasPusat: 51,    // tengah bibir atas luar
  bibirBawahPusat: 57,   // tengah bibir bawah luar
  bibirDalamKiri: 60,    // sudut bibir dalam kiri
  bibirDalamAtas: 62,    // tengah bibir atas dalam
  bibirDalamKanan: 64,   // sudut bibir dalam kanan
  bibirDalamBawah: 66,   // tengah bibir bawah dalam
}

/**
 * Ambang "menghadap depan".
 * - nose : offset ujung hidung terhadap titik tengah kedua mata, dinormalisasi
 *          dengan jarak antar-mata. 0.115 ~ sudut menoleh 19 derajat.
 * - jaw  : offset ujung hidung terhadap titik tengah rahang, dinormalisasi
 *          dengan lebar wajah. 0.050 ~ sudut menoleh 18 derajat.
 */
export const AMBANG_DEPAN = { nose: 0.115, jaw: 0.050 }

/**
 * Ambang "menghadap samping".
 * - nose : 0.145 ~ sudut menoleh 25 derajat
 * - jaw  : 0.065 ~ sudut menoleh 23 derajat
 */
export const AMBANG_SAMPING = { nose: 0.145, jaw: 0.065 }

/**
 * Jarak antar-mata minimal (piksel video) agar landmark dianggap layak.
 * Di bawah ini landmark terlalu kecil dan terlalu rentan noise.
 */
export const UKURAN_WAJAH_MIN = 14

function jarak(p1, p2) {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y)
}

function rataRata(nums) {
  if (!nums.length) return 0
  return nums.reduce((a, b) => a + b, 0) / nums.length
}

function titikTengahMata(landmarks, indeks) {
  const titik = indeks.map((i) => landmarks[i])
  return {
    x: rataRata(titik.map((p) => p.x)),
    y: rataRata(titik.map((p) => p.y)),
  }
}

/**
 * EAR (Eye Aspect Ratio) dari 6 titik kontur mata — formula standar.
 * Nilai tinggi = mata terbuka, nilai mendekati 0 = mata tertutup.
 */
export function hitungEAR(landmarks) {
  if (!landmarks || landmarks.length < 68) return null
  const kiri = LM.mataKiri.map((i) => landmarks[i])
  const kanan = LM.mataKanan.map((i) => landmarks[i])
  if (kiri.some((p) => !p) || kanan.some((p) => !p)) return null

  const earSatuMata = (mata) => {
    const A = jarak(mata[1], mata[5])
    const B = jarak(mata[2], mata[4])
    const C = jarak(mata[0], mata[3])
    return C > 0 ? (A + B) / (2.0 * C) : null
  }

  const earKiri = earSatuMata(kiri)
  const earKanan = earSatuMata(kanan)
  if (earKiri === null || earKanan === null) return null
  return (earKiri + earKanan) / 2
}

/**
 * Menganalisis orientasi kepala (yaw) dari landmark wajah.
 *
 * Mengembalikan:
 *   {
 *     valid      : landmark cukup & wajah cukup besar untuk dianalisis,
 *     frontal    : wajah sedang menghadap depan,
 *     side       : wajah sedang menoleh ke samping (kiri atau kanan),
 *     netral     : di antara dua ambang (belum frontal maupun samping),
 *     arah       : 'depan' | 'kiri' | 'kanan',
 *     noseOffset : signed, ternormalisasi jarak antar-mata,
 *     jawOffset  : signed, ternormalisasi lebar wajah,
 *     frontalScore: 0..1+ (1 = tepat di batas "depan"),
 *     sideScore  : 0..1+ (1 = tepat di batas "samping"),
 *     gauge      : -1.5..1.5 posisi jarum untuk indikator kemiringan,
 *   }
 */
export function analyzeFacePose(landmarks) {
  const kosong = {
    valid: false,
    frontal: false,
    side: false,
    netral: false,
    arah: 'depan',
    noseOffset: 0,
    jawOffset: 0,
    frontalScore: 0,
    sideScore: 0,
    gauge: 0,
  }
  if (!landmarks || landmarks.length < 68) return kosong

  const mataKiri = titikTengahMata(landmarks, LM.mataKiri)
  const mataKanan = titikTengahMata(landmarks, LM.mataKanan)
  const ujungHidung = landmarks[LM.ujungHidung]
  const rahangKiri = landmarks[LM.rahangKiri]
  const rahangKanan = landmarks[LM.rahangKanan]

  if (!ujungHidung || !rahangKiri || !rahangKanan) return kosong

  const jarakMata = Math.abs(mataKanan.x - mataKiri.x)
  const lebarWajah = Math.abs(rahangKanan.x - rahangKiri.x)

  // Wajah terlalu kecil -> landmark tidak reliabel, abaikan frame ini.
  if (jarakMata < UKURAN_WAJAH_MIN || lebarWajah < UKURAN_WAJAH_MIN) return kosong

  const tengahMata = (mataKiri.x + mataKanan.x) / 2
  const tengahRahang = (rahangKiri.x + rahangKanan.x) / 2

  // Tanda positif = hidung bergeser ke arah kanan gambar.
  const noseOffset = (ujungHidung.x - tengahMata) / jarakMata
  const jawOffset = (ujungHidung.x - tengahRahang) / lebarWajah

  const frontalScore = Math.max(
    Math.abs(noseOffset) / AMBANG_DEPAN.nose,
    Math.abs(jawOffset) / AMBANG_DEPAN.jaw,
  )
  const sideScore = Math.max(
    Math.abs(noseOffset) / AMBANG_SAMPING.nose,
    Math.abs(jawOffset) / AMBANG_SAMPING.jaw,
  )

  const frontal = frontalScore <= 1
  const side = sideScore >= 1
  const netral = !frontal && !side

  const arahTanda = 0.6 * (noseOffset / AMBANG_SAMPING.nose) + 0.4 * (jawOffset / AMBANG_SAMPING.jaw)
  const gauge = Math.max(-1.5, Math.min(1.5, arahTanda))

  let arah = 'depan'
  if (!frontal) {
    if (arahTanda > 0.06) arah = 'kanan'
    else if (arahTanda < -0.06) arah = 'kiri'
  }

  return {
    valid: true,
    frontal,
    side,
    netral,
    arah,
    noseOffset,
    jawOffset,
    frontalScore,
    sideScore,
    gauge,
  }
}

/**
 * Tracker kedip mata.
 *
 * Berbeda dari ambang EAR absolut, tracker ini memakai baseline dinamis:
 * nilai EAR tertinggi yang pernah terlihat menjadi "acu mata terbuka", sehingga
 * ambang menyesuaikan ukuran mata & pencahayaan tiap pengguna. Satu kedip
 * terdeteksi saat EAR turun ke <= 78% baseline lalu kembali naik ke >= 88%.
 */
export function createBlinkTracker({
  windowSize = 24,
  minSamples = 8,
  closedRatio = 0.78,
  openRatio = 0.88,
  earMax = 0.6,
} = {}) {
  const samples = []
  let baseline = null
  let phase = 'menunggu' // 'menunggu' | 'terkedip'
  let blinked = false

  function hitungBaseline() {
    if (samples.length < minSamples) return null
    const urut = [...samples].sort((a, b) => a - b)
    // Persentil ke-80: tahan terhadap frame mata tertutup sesaat.
    const idx = Math.floor(0.8 * (urut.length - 1))
    return urut[idx]
  }

  return {
    reset() {
      samples.length = 0
      baseline = null
      phase = 'menunggu'
      blinked = false
    },
    get phase() {
      return phase
    },
    get blinked() {
      return blinked
    },
    get baseline() {
      return baseline
    },
    /**
     * Masukkan satu nilai EAR. Mengembalikan status kedip terbaru.
     * @param {number} ear
     */
    update(ear) {
      if (typeof ear !== 'number' || !Number.isFinite(ear) || ear <= 0) {
        return { phase, blinked, baseline, ratio: null, siap: false }
      }

      // Nilai EAR di luar rentang fisiologis menandakan landmark terganggu
      // (mis. wajah miring atau terlalu kecil). Nilainya dijepit agar tidak
      // merusak baseline — bukan dibuang, karena tracker tetap harus dapat
      // berfungsi pada kondisi pencahayaan yang buruk.
      const nilai = Math.min(ear, earMax)

      samples.push(nilai)
      if (samples.length > windowSize) samples.splice(0, 1)
      baseline = hitungBaseline()

      if (!baseline) {
        return { phase, blinked, baseline, ratio: null, siap: false }
      }

      const ratio = nilai / baseline

      if (phase === 'menunggu') {
        if (ratio <= closedRatio) {
          phase = 'terkedip'
        }
      } else if (ratio >= openRatio) {
        // Mata kembali terbuka setelah sempat tertutup -> satu kedip lengkap.
        phase = 'menunggu'
        blinked = true
      }

      return { phase, blinked, baseline, ratio, siap: true }
    },
  }
}

function clamp01(val) {
  return Math.max(0, Math.min(1, val))
}

/**
 * Mengekstrak metrik geometris mulut yang invarian terhadap rotasi & skala wajah.
 * Menghitung rasio lebar mulut, pengangkatan sudut bibir luar (48, 54 vs 51, 57),
 * pengangkatan komisura bibir dalam (60, 64 vs 62, 66) jika valid, dan MAR.
 */
export function extractMouthMetrics(landmarks) {
  if (!landmarks || landmarks.length < 68) return null

  const mataKiri = titikTengahMata(landmarks, LM.mataKiri)
  const mataKanan = titikTengahMata(landmarks, LM.mataKanan)
  const cL = landmarks[LM.bibirKiri]
  const cR = landmarks[LM.bibirKanan]
  const topLip = landmarks[LM.bibirAtasPusat]
  const botLip = landmarks[LM.bibirBawahPusat]

  if (!mataKiri || !mataKanan || !cL || !cR || !topLip || !botLip) return null

  const eyeVec = { x: mataKanan.x - mataKiri.x, y: mataKanan.y - mataKiri.y }
  const eyeDist = Math.hypot(eyeVec.x, eyeVec.y)
  if (eyeDist < UKURAN_WAJAH_MIN) return null

  // Vektor satuan koordinat wajah: u = kiri->kanan mata, v = atas->bawah dagu
  const u = { x: eyeVec.x / eyeDist, y: eyeVec.y / eyeDist }
  const v = { x: -u.y, y: u.x }

  const mouthWidth = Math.hypot(cR.x - cL.x, cR.y - cL.y)
  const widthRatio = mouthWidth / eyeDist

  const mouthCenter = { x: (topLip.x + botLip.x) / 2, y: (topLip.y + botLip.y) / 2 }
  const cornersMid = { x: (cL.x + cR.x) / 2, y: (cL.y + cR.y) / 2 }
  const mouthCenterV = mouthCenter.x * v.x + mouthCenter.y * v.y
  const cornersV = cornersMid.x * v.x + cornersMid.y * v.y
  const cornerLift = (mouthCenterV - cornersV) / eyeDist

  const mouthHeight = Math.abs((botLip.x - topLip.x) * v.x + (botLip.y - topLip.y) * v.y)
  const mar = mouthWidth > 0 ? mouthHeight / mouthWidth : 0

  // Cek titik bibir dalam (60, 62, 64, 66) — hanya dipakai jika posisinya valid di area mulut
  let innerLift = null
  const cLI = landmarks[LM.bibirDalamKiri]
  const cRI = landmarks[LM.bibirDalamKanan]
  const topI = landmarks[LM.bibirDalamAtas]
  const botI = landmarks[LM.bibirDalamBawah]
  if (cLI && cRI && topI && botI) {
    const innerCenter = { x: (topI.x + botI.x) / 2, y: (topI.y + botI.y) / 2 }
    const innerDistToCenter = jarak(innerCenter, mouthCenter)
    const innerWidth = jarak(cLI, cRI)
    if (innerWidth > 2 && innerDistToCenter < Math.max(mouthWidth * 0.45, 12)) {
      const innerCornersMid = { x: (cLI.x + cRI.x) / 2, y: (cLI.y + cRI.y) / 2 }
      const innerCenterV = innerCenter.x * v.x + innerCenter.y * v.y
      const innerCornersV = innerCornersMid.x * v.x + innerCornersMid.y * v.y
      innerLift = (innerCenterV - innerCornersV) / eyeDist
    }
  }

  const effectiveLift = innerLift !== null
    ? Math.max(cornerLift, innerLift * 1.1)
    : cornerLift

  return {
    eyeDist,
    widthRatio,
    cornerLift,
    innerLift,
    effectiveLift,
    mar,
  }
}

/**
 * Menganalisis ekspresi senyuman dari 68 landmark wajah secara hybrid:
 *   1. Geometri terkalibrasi (lebar bibir + pengangkatan sudut bibir luar & dalam).
 *   2. Perubahan relatif terhadap baseline wajah netral pengguna (jika tersedia dari Tahap 1).
 *   3. Probabilitas ekspresi "happy" dari model AI faceExpressionNet (jika tersedia).
 *   4. Penjaga anti-menguap / buka mulut vertikal tanpa senyuman.
 *
 * @param {Array} landmarks - 68 titik landmark wajah
 * @param {object} [options]
 * @param {object|null} [options.baseline] - baseline netral dari extractMouthMetrics()
 * @param {number|null} [options.expressionHappy] - skor 0..1 dari faceExpressionNet
 * @param {number} [options.threshold=0.52] - ambang kelulusan isSmiling
 */
export function hitungSmileScore(landmarks, options = {}) {
  const {
    baseline = null,
    expressionHappy = null,
    threshold = 0.52,
  } = options || {}

  const metrics = extractMouthMetrics(landmarks)
  if (!metrics) {
    return {
      valid: false,
      score: 0,
      widthRatio: 0,
      cornerLift: 0,
      effectiveLift: 0,
      isSmiling: false,
    }
  }

  const { widthRatio, cornerLift, effectiveLift, mar } = metrics

  // 1. Skor geometri absolut (terkalibrasi untuk proporsi wajah nyata)
  // Netral alami: widthRatio ~0.68-0.82, senyum alami: ~0.83-1.05+
  const scoreWidthAbs = clamp01((widthRatio - 0.78) / 0.18)
  // Netral alami: effectiveLift <= 0.015, senyum: ~0.025-0.08+
  const scoreLiftAbs = clamp01((effectiveLift - 0.015) / 0.055)
  let absScore = 0.45 * scoreWidthAbs + 0.55 * scoreLiftAbs

  if (scoreWidthAbs > 0.35 && scoreLiftAbs > 0.35) {
    absScore = Math.min(1, absScore + 0.15)
  }

  // 2. Skor perubahan relatif terhadap baseline wajah netral Tahap 1
  let deltaScore = 0
  let deltaWidth = 0
  let deltaLift = 0
  const hasBaseline = baseline
    && typeof baseline.widthRatio === 'number'
    && typeof baseline.effectiveLift === 'number'

  if (hasBaseline) {
    deltaWidth = widthRatio - baseline.widthRatio
    deltaLift = effectiveLift - baseline.effectiveLift
    const scoreDeltaWidth = clamp01((deltaWidth - 0.025) / 0.085)
    const scoreDeltaLift = clamp01((deltaLift - 0.012) / 0.038)
    deltaScore = 0.5 * scoreDeltaWidth + 0.5 * scoreDeltaLift
    if (scoreDeltaWidth > 0.3 && scoreDeltaLift > 0.3) {
      deltaScore = Math.min(1, deltaScore + 0.15)
    }
  }

  let geomScore = hasBaseline ? Math.max(absScore, deltaScore) : absScore

  // Penjaga cemberut / bibir lebar datar tanpa senyum
  if (effectiveLift <= 0.008 && (!hasBaseline || deltaLift <= 0.008)) {
    geomScore = Math.min(geomScore, 0.22)
  }

  // Penjaga menguap / buka mulut vertikal (MAR tinggi tapi mulut menyempit dan tidak terangkat)
  const isGeometricYawn = mar > 0.50 && widthRatio < 0.80 && effectiveLift < 0.03
  if (isGeometricYawn) {
    geomScore = Math.min(geomScore, 0.20)
  }

  // 3. Fusi dengan sinyal AI faceExpressionNet ("happy") jika tersedia
  let rawScore = geomScore
  const hasAI = typeof expressionHappy === 'number' && Number.isFinite(expressionHappy)
  if (hasAI) {
    const aiScore = clamp01(expressionHappy)
    const isLikelyYawn = mar > 0.52 && widthRatio < 0.78 && effectiveLift < 0.025 && aiScore < 0.75
    if (isLikelyYawn) {
      rawScore = Math.min(geomScore, 0.20)
    } else {
      const weighted = 0.62 * aiScore + 0.38 * geomScore
      const aiBoost = aiScore >= 0.50 ? 0.46 + (aiScore - 0.50) * 1.08 : 0
      const geomBoost = geomScore >= 0.60 ? geomScore : 0
      rawScore = Math.max(weighted, aiBoost, geomBoost)
    }
  }

  const score = clamp01(Number(rawScore.toFixed(3)))
  const isSmiling = score >= threshold

  return {
    valid: true,
    score,
    widthRatio: Number(widthRatio.toFixed(3)),
    cornerLift: Number(cornerLift.toFixed(3)),
    effectiveLift: Number(effectiveLift.toFixed(3)),
    geomScore: Number(geomScore.toFixed(3)),
    expressionHappy: hasAI ? Number(clamp01(expressionHappy).toFixed(3)) : null,
    isSmiling,
  }
}

/**
 * Tracker senyuman untuk alur pendaftaran liveness.
 *
 * Menjamin senyuman terdeteksi secara stabil selama beberapa frame beruntun
 * (default: 2 frame stabil) serta memanfaatkan baseline wajah netral dari Tahap 1
 * dan skor ekspresi AI agar senyuman tipis maupun lebar terdeteksi mulus.
 */
export function createSmileTracker({
  consecutiveThreshold = 2,
  scoreThreshold = 0.52,
  baseline = null,
} = {}) {
  let consecutiveFrames = 0
  let smiled = false
  let highestScore = 0
  let currentBaseline = baseline || null
  const baselineSamples = []

  return {
    reset() {
      consecutiveFrames = 0
      smiled = false
      highestScore = 0
    },
    captureBaseline(landmarks) {
      const metrics = extractMouthMetrics(landmarks)
      if (!metrics) return null
      baselineSamples.push(metrics)
      if (baselineSamples.length > 8) baselineSamples.shift()
      const widths = baselineSamples.map((m) => m.widthRatio).sort((a, b) => a - b)
      const lifts = baselineSamples.map((m) => m.effectiveLift).sort((a, b) => a - b)
      const mid = Math.floor(widths.length / 2)
      currentBaseline = {
        widthRatio: widths[mid],
        effectiveLift: lifts[mid],
      }
      return currentBaseline
    },
    setBaseline(nextBaseline) {
      currentBaseline = nextBaseline || null
    },
    get baseline() {
      return currentBaseline
    },
    get smiled() {
      return smiled
    },
    get consecutiveFrames() {
      return consecutiveFrames
    },
    get highestScore() {
      return highestScore
    },
    /**
     * Masukkan landmarks frame saat ini (plus opsional pose & skor happy AI).
     * @param {Array} landmarks
     * @param {object} [pose] - informasi orientasi kepala dari analyzeFacePose
     * @param {number|null} [expressionHappy] - probabilitas ekspresi happy 0..1
     */
    update(landmarks, pose = null, expressionHappy = null) {
      const res = hitungSmileScore(landmarks, {
        baseline: currentBaseline,
        expressionHappy,
        threshold: scoreThreshold,
      })

      if (!res.valid) {
        return {
          valid: false,
          score: 0,
          smiling: false,
          consecutive: 0,
          highestScore,
          message: 'Wajah tidak terdeteksi jelas',
          siap: false,
        }
      }

      // Pastikan wajah tidak menoleh ekstrem ke samping saat tersenyum
      const ekstremSamping = pose && pose.valid && (
        typeof pose.gauge === 'number' ? Math.abs(pose.gauge) >= 1.15 : Boolean(pose.side)
      )
      if (ekstremSamping) {
        consecutiveFrames = 0
        return {
          valid: true,
          score: res.score,
          smiling: false,
          consecutive: 0,
          highestScore,
          message: 'Hadapkan wajah ke depan kamera',
          siap: true,
        }
      }

      highestScore = Math.max(highestScore, res.score)

      if (res.score >= scoreThreshold) {
        consecutiveFrames += 1
      } else if (res.score >= scoreThreshold * 0.72) {
        // Dekat ambang batas: pertahankan progres perlahan agar tidak sensitif terhadap noise 1 frame
        consecutiveFrames = Math.max(0, consecutiveFrames - 0.5)
      } else {
        consecutiveFrames = 0
      }

      if (consecutiveFrames >= consecutiveThreshold) {
        smiled = true
      }

      let message = 'Silakan tersenyum ke kamera 😊'
      if (smiled) {
        message = 'Senyuman terverifikasi! ✓'
      } else if (consecutiveFrames >= 1) {
        message = 'Senyuman terdeteksi! Tahan sebentar... 😊'
      } else if (res.score >= 0.35) {
        message = 'Sedikit lagi, berikan senyuman Anda... 😊'
      }

      return {
        valid: true,
        score: res.score,
        smiling: smiled,
        consecutive: Math.floor(consecutiveFrames),
        highestScore,
        message,
        siap: true,
        details: res,
      }
    },
  }
}

