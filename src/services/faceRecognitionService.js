/**
 * Layanan Face Recognition Client-Side menggunakan Face-api.js (@vladmandic/face-api).
 *
 * Fitur:
 * 1. Pemuatan model offline dari /models/face-api (TinyFaceDetector, Landmark68, FaceRecognition).
 * 2. Deteksi wajah real-time pada video kamera atau elemen gambar.
 * 3. Ekstraksi vektor deskriptor biometrik 128 dimensi.
 * 4. Pendaftaran wajah: simpan ke Supabase Database (public.staff_faces), fallback localStorage.
 * 5. Pencocokan wajah (Verification) dengan perbandingan jarak Euclidean via faceapi.euclideanDistance.
 * 6. Bukti foto presensi: crop area wajah → WebP 0.5 → upload ke Supabase Storage bucket face-snapshots.
 * 7. Validasi ketat: jika wajah tidak cocok, tolak dengan pesan "Akses Ditolak/Wajah Tidak Cocok".
 */

import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'

let faceapiPromise = null
let modelsLoaded = false
let expressionModelLoaded = false
let ssdModelLoaded = false
let loadingModelsPromise = null
let loadingSsdPromise = null

const MODEL_BASE_PATH = '/models/face-api'
const CDN_FALLBACK_PATH = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model'

// Threshold Euclidean distance default untuk face-api.
// Jarak <= 0.55 dianggap wajah yang sama (match). Jarak > 0.55 dianggap wajah berbeda (mismatch).
export const FACE_MATCH_THRESHOLD = 0.55

/**
 * Mengambil instance faceapi secara dinamis agar aman di lingkungan SSR / Node test runner.
 */
export async function getFaceApi() {
  if (typeof window === 'undefined') return null
  if (!faceapiPromise) {
    faceapiPromise = import('@vladmandic/face-api').then((mod) => mod.default || mod)
  }
  return faceapiPromise
}

/**
 * Memuat bobot model neural network TinyFaceDetector, Landmark68, FaceRecognition,
 * serta FaceExpressionNet (opsional non-blocking untuk deteksi senyuman liveness).
 */
export async function loadFaceApiModels(onProgress) {
  if (modelsLoaded) return true
  if (loadingModelsPromise) return loadingModelsPromise

  loadingModelsPromise = (async () => {
    const faceapi = await getFaceApi()
    if (!faceapi) return false

    onProgress?.('Memuat model deteksi wajah...')

    const loadCoreAndExpression = async (basePath) => {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(basePath),
        faceapi.nets.faceLandmark68Net.loadFromUri(basePath),
        faceapi.nets.faceRecognitionNet.loadFromUri(basePath),
      ])
      if (faceapi.nets.faceExpressionNet && !expressionModelLoaded) {
        try {
          await faceapi.nets.faceExpressionNet.loadFromUri(basePath)
          expressionModelLoaded = true
        } catch (exprErr) {
          console.warn('[FaceRec] faceExpressionNet gagal dimuat (fallback geometri aktif):', exprErr)
        }
      }
    }

    try {
      await loadCoreAndExpression(MODEL_BASE_PATH)
      modelsLoaded = true
      return true
    } catch (errLocal) {
      console.warn('Gagal memuat model lokal, mencoba CDN fallback...', errLocal)
      try {
        await loadCoreAndExpression(CDN_FALLBACK_PATH)
        modelsLoaded = true
        return true
      } catch (errCdn) {
        console.error('Gagal memuat model face-api dari lokal maupun CDN:', errCdn)
        loadingModelsPromise = null
        throw new Error('Gagal memuat model Face Recognition. Periksa koneksi atau berkas model.')
      }
    }
  })()

  return loadingModelsPromise
}

/**
 * Muat model SSD MobileNet v1 secara lazy sebagai detektor cadangan saat
 * TinyFaceDetector gagal membaca wajah di kondisi pencahayaan sulit.
 */
export async function ensureSsdMobilenetLoaded() {
  if (ssdModelLoaded) return true
  if (loadingSsdPromise) return loadingSsdPromise

  loadingSsdPromise = (async () => {
    const faceapi = await getFaceApi()
    if (!faceapi?.nets?.ssdMobilenetv1) return false
    try {
      await faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_BASE_PATH)
      ssdModelLoaded = true
      return true
    } catch {
      try {
        await faceapi.nets.ssdMobilenetv1.loadFromUri(CDN_FALLBACK_PATH)
        ssdModelLoaded = true
        return true
      } catch (err) {
        loadingSsdPromise = null
        console.warn('[FaceRec] SSD MobileNet fallback gagal dimuat:', err)
        return false
      }
    }
  })()

  return loadingSsdPromise
}

export function isFaceExpressionLoaded() {
  return expressionModelLoaded
}

/**
 * Konfigurasi opsi detektor wajah TinyFaceDetectorOptions.
 * Jauh lebih ringan dan cepat di mobile web dibandingkan SSD MobileNet.
 */
export function createTinyFaceDetectorOptions(faceapi, { inputSize = 224, scoreThreshold = 0.5 } = {}) {
  if (faceapi?.TinyFaceDetectorOptions) {
    return new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold })
  }
  return { inputSize, scoreThreshold }
}

/**
 * Cek apakah model neural network face-api sudah selesai dimuat.
 */
export function isFaceApiLoaded() {
  return modelsLoaded
}

/**
 * Deteksi wajah tunggal dan ekstrak descriptor 128-d menggunakan TinyFaceDetector.
 * @param {HTMLVideoElement|HTMLImageElement|HTMLCanvasElement} inputElement
 * @param {object} options
 */
export async function detectSingleFaceAndDescriptor(inputElement, options = {}) {
  const faceapi = await getFaceApi()
  if (!faceapi) throw new Error('Face-api tidak tersedia pada lingkungan ini')

  if (!modelsLoaded) {
    await loadFaceApiModels()
  }

  const {
    inputSize = 224,
    scoreThreshold = 0.5,
  } = options

  // Selalu gunakan new faceapi.TinyFaceDetectorOptions() sesuai permintaan refactor
  const detectorOptions = new faceapi.TinyFaceDetectorOptions({
    inputSize,
    scoreThreshold,
  })

  // Deteksi wajah tunggal menggunakan TinyFaceDetector + landmark 68 + descriptor
  const detection = await faceapi
    .detectSingleFace(inputElement, detectorOptions)
    .withFaceLandmarks()
    .withFaceDescriptor()

  if (!detection) {
    return {
      detected: false,
      descriptor: null,
      box: null,
      landmarks: null,
      score: 0,
    }
  }

  const box = detection.detection.box
  return {
    detected: true,
    score: detection.detection.score,
    box: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    },
    landmarks: detection.landmarks?.positions || detection.landmarks,
    // Konversi Float32Array ke standard Array agar bisa diserialisasi ke JSON/LocalStorage
    descriptor: Array.from(detection.descriptor),
    rawDescriptor: detection.descriptor,
  }
}

/**
 * Jarak Euclidean dua vektor descriptor (L2).
 * Dihitung langsung agar perbandingan tetap bisa dipakai walau modul
 * face-api belum/sudah gagal dimuat, dan agar bisa diuji di Node.
 *
 * @param {Array<number>|Float32Array} a
 * @param {Array<number>|Float32Array} b
 */
export function faceEuclideanDistance(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i += 1) {
    const diff = a[i] - b[i]
    sum += diff * diff
  }
  return Math.sqrt(sum)
}

/**
 * Memvalidasi dan menormalkan satu vektor descriptor 128 dimensi.
 */
export function normalizeDescriptor(vec) {
  if (!vec || (!Array.isArray(vec) && !ArrayBuffer.isView(vec))) return null
  if (vec.length !== 128) return null
  const out = new Array(128)
  for (let i = 0; i < 128; i += 1) {
    const val = Number(vec[i])
    if (!Number.isFinite(val)) return null
    out[i] = val
  }
  return out
}

/**
 * Menormalkan kumpulan vektor descriptor 128 dimensi.
 */
export function normalizeDescriptorList(list, maxItems = 6) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const item of list) {
    const norm = normalizeDescriptor(item)
    if (norm) out.push(norm)
    if (out.length >= maxItems) break
  }
  return out
}

/**
 * Membandingkan descriptor wajah yang terdeteksi dengan descriptor yang sudah terdaftar.
 * @param {Array<number>|Float32Array} currentDescriptor
 * @param {Array<number>|Float32Array} registeredDescriptor
 * @param {number} threshold - default 0.55
 */
export async function compareFaceDescriptors(currentDescriptor, registeredDescriptor, threshold = FACE_MATCH_THRESHOLD) {
  if (!currentDescriptor || !registeredDescriptor) {
    return {
      match: false,
      distance: 1.0,
      confidence: 0,
      reason: 'Deskriptor wajah tidak lengkap',
    }
  }

  const d1 = currentDescriptor instanceof Float32Array ? currentDescriptor : new Float32Array(currentDescriptor)
  const d2 = registeredDescriptor instanceof Float32Array ? registeredDescriptor : new Float32Array(registeredDescriptor)

  if (d1.length !== 128 || d2.length !== 128) {
    return {
      match: false,
      distance: 1.0,
      confidence: 0,
      reason: 'Ukuran vektor deskriptor tidak valid (harus 128 dimensi)',
    }
  }

  const distance = faceEuclideanDistance(d1, d2)
  if (!Number.isFinite(distance)) {
    return {
      match: false,
      distance: 1.0,
      confidence: 0,
      reason: 'Nilai vektor deskriptor tidak valid',
    }
  }

  const match = distance <= threshold

  // Hitung persentase kecocokan (0 - 100%)
  let confidence = Math.round(Math.max(0, Math.min(100, (1 - (distance / 0.85)) * 100)))
  if (match && confidence < 70) confidence = 70

  return {
    match,
    distance: Number(distance.toFixed(4)),
    confidence,
    threshold,
  }
}

/**
 * Membandingkan satu atau lebih descriptor wajah live terhadap rekaman wajah terdaftar
 * (descriptor utama + daftar template pendukung seperti wajah netral & tersenyum).
 * Mengambil kecocokan terbaik (jarak Euclidean terkecil).
 */
export async function verifyFaceAgainstRecord(
  liveDescriptors,
  registeredRecordOrDescriptor,
  threshold = FACE_MATCH_THRESHOLD,
) {
  const liveList = Array.isArray(liveDescriptors) && Array.isArray(liveDescriptors[0])
    ? normalizeDescriptorList(liveDescriptors, 4)
    : (() => {
        const single = normalizeDescriptor(liveDescriptors)
        return single ? [single] : []
      })()

  if (!liveList.length) {
    return {
      match: false,
      distance: 1.0,
      confidence: 0,
      threshold,
      reason: 'Deskriptor wajah live tidak tersedia',
    }
  }

  const templates = []
  if (Array.isArray(registeredRecordOrDescriptor) || ArrayBuffer.isView(registeredRecordOrDescriptor)) {
    const norm = normalizeDescriptor(registeredRecordOrDescriptor)
    if (norm) templates.push(norm)
  } else if (registeredRecordOrDescriptor && typeof registeredRecordOrDescriptor === 'object') {
    const primary = normalizeDescriptor(registeredRecordOrDescriptor.descriptor)
    if (primary) templates.push(primary)
    const extras = normalizeDescriptorList(registeredRecordOrDescriptor.descriptors, 6)
    for (const extra of extras) templates.push(extra)
  }

  if (!templates.length) {
    return {
      match: false,
      distance: 1.0,
      confidence: 0,
      threshold,
      reason: 'Deskriptor wajah terdaftar tidak lengkap',
    }
  }

  let bestResult = null
  for (const liveVec of liveList) {
    for (const refVec of templates) {
      const comp = await compareFaceDescriptors(liveVec, refVec, threshold)
      if (!bestResult || comp.distance < bestResult.distance) {
        bestResult = comp
      }
    }
  }

  return bestResult
}

/**
 * Deteksi wajah + landmark TANPA menjalankan face recognition net.
 *
 * @param {HTMLVideoElement|HTMLImageElement|HTMLCanvasElement} inputElement
 * @param {object} options
 */
export async function detectSingleFaceWithLandmarks(inputElement, options = {}) {
  const faceapi = await getFaceApi()
  if (!faceapi) throw new Error('Face-api tidak tersedia pada lingkungan ini')

  if (!modelsLoaded) {
    await loadFaceApiModels()
  }

  const {
    inputSize = 320,
    scoreThreshold = 0.5,
  } = options

  const detectorOptions = new faceapi.TinyFaceDetectorOptions({
    inputSize,
    scoreThreshold,
  })

  const detection = await faceapi
    .detectSingleFace(inputElement, detectorOptions)
    .withFaceLandmarks()

  if (!detection) {
    return {
      detected: false,
      descriptor: null,
      box: null,
      landmarks: null,
      score: 0,
    }
  }

  const box = detection.detection.box
  return {
    detected: true,
    score: detection.detection.score,
    box: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    },
    landmarks: detection.landmarks?.positions || detection.landmarks,
  }
}

/**
 * Deteksi wajah + landmark 68 + probabilitas ekspresi (happy/neutral/dll).
 * Digunakan pada Tahap 3 (Senyum) pendaftaran wajah agar deteksi senyuman
 * menggabungkan sinyal AI neural network dengan analisis geometri bibir.
 */
export async function detectSingleFaceWithLandmarksAndExpressions(inputElement, options = {}) {
  const faceapi = await getFaceApi()
  if (!faceapi) throw new Error('Face-api tidak tersedia pada lingkungan ini')

  if (!modelsLoaded) {
    await loadFaceApiModels()
  }

  const {
    inputSize = 320,
    scoreThreshold = 0.38,
  } = options

  const detectorOptions = new faceapi.TinyFaceDetectorOptions({
    inputSize,
    scoreThreshold,
  })

  let detection = null
  if (expressionModelLoaded) {
    detection = await faceapi
      .detectSingleFace(inputElement, detectorOptions)
      .withFaceLandmarks()
      .withFaceExpressions()
  } else {
    detection = await faceapi
      .detectSingleFace(inputElement, detectorOptions)
      .withFaceLandmarks()
  }

  if (!detection) {
    return {
      detected: false,
      box: null,
      landmarks: null,
      expressions: null,
      score: 0,
    }
  }

  const box = detection.detection.box
  return {
    detected: true,
    score: detection.detection.score,
    box: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    },
    landmarks: detection.landmarks?.positions || detection.landmarks,
    expressions: detection.expressions || null,
  }
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Buat kanvas sementara dari video/image dengan peningkatan kontras & kecerahan
 * ringan untuk membantu deteksi saat cahaya redup atau backlight.
 */
function buildEnhancedCanvas(inputElement) {
  if (typeof document === 'undefined' || !inputElement) return null
  const width = inputElement.videoWidth || inputElement.naturalWidth || inputElement.width || 0
  const height = inputElement.videoHeight || inputElement.naturalHeight || inputElement.height || 0
  if (!width || !height) return null

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  try {
    ctx.filter = 'contrast(1.16) brightness(1.14)'
  } catch {
    // Abaikan jika browser tidak mendukung ctx.filter
  }
  ctx.drawImage(inputElement, 0, 0, width, height)
  return canvas
}

/**
 * Deteksi wajah tangguh untuk proses presensi (masuk/pulang/kios):
 *   1. TinyFaceDetector inputSize 416 (scoreThreshold 0.35)
 *   2. Retry singkat multi-frame pada inputSize 320 (scoreThreshold 0.28)
 *   3. Fallback kanvas kontras ditingkatkan + SSD MobileNet v1 jika TinyFaceDetector gagal
 */
export async function detectFaceRobustly(inputElement, options = {}) {
  const faceapi = await getFaceApi()
  if (!faceapi) throw new Error('Face-api tidak tersedia pada lingkungan ini')

  if (!modelsLoaded) {
    await loadFaceApiModels()
  }

  const { maxRetries = 2, retryDelayMs = 110 } = options

  const formatResult = (det, source = 'tiny') => {
    const box = det.detection.box
    return {
      detected: true,
      score: det.detection.score,
      source,
      box: {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
      },
      landmarks: det.landmarks?.positions || det.landmarks,
      descriptor: Array.from(det.descriptor),
      rawDescriptor: det.descriptor,
    }
  }

  // Tahap 1: TinyFaceDetector resolusi tinggi (416)
  const primaryDet = await faceapi
    .detectSingleFace(inputElement, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 }))
    .withFaceLandmarks()
    .withFaceDescriptor()
  if (primaryDet?.descriptor) return formatResult(primaryDet, 'tiny-416')

  // Tahap 2: Retry singkat antar-frame untuk mengantisipasi kedipan/motion blur
  for (let i = 0; i < maxRetries; i += 1) {
    await waitMs(retryDelayMs)
    const retryDet = await faceapi
      .detectSingleFace(inputElement, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.28 }))
      .withFaceLandmarks()
      .withFaceDescriptor()
    if (retryDet?.descriptor) return formatResult(retryDet, `tiny-retry-${i + 1}`)
  }

  // Tahap 3: Kanvas peningkatan kontras/kecerahan + fallback SSD MobileNet v1
  const enhancedCanvas = buildEnhancedCanvas(inputElement)
  const targetInput = enhancedCanvas || inputElement

  const enhancedTiny = await faceapi
    .detectSingleFace(targetInput, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.24 }))
    .withFaceLandmarks()
    .withFaceDescriptor()
  if (enhancedTiny?.descriptor) return formatResult(enhancedTiny, 'tiny-enhanced')

  const ssdReady = await ensureSsdMobilenetLoaded()
  if (ssdReady && faceapi.SsdMobilenetv1Options) {
    const ssdDet = await faceapi
      .detectSingleFace(targetInput, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.35 }))
      .withFaceLandmarks()
      .withFaceDescriptor()
    if (ssdDet?.descriptor) return formatResult(ssdDet, 'ssd-mobilenet')
  }

  return {
    detected: false,
    descriptor: null,
    box: null,
    landmarks: null,
    score: 0,
  }
}

/**
 * Gabungkan beberapa descriptor wajah menjadi satu vektor acuan yang lebih
 * stabil. Bila tersedia >= 4 sampel, outlier terjauh dari centroid awal dibuang
 * sebelum perataan akhir agar vektor acuan tetap bersih.
 *
 * @param {Array<Array<number>|Float32Array>} descriptors
 * @returns {number[]|null}
 */
export function averageFaceDescriptors(descriptors) {
  const valid = normalizeDescriptorList(descriptors, 32)
  if (!valid.length) return null
  if (valid.length === 1) return [...valid[0]]

  const calcMean = (list) => {
    const sum = new Array(128).fill(0)
    for (const d of list) {
      for (let i = 0; i < 128; i += 1) sum[i] += d[i]
    }
    return sum.map((v) => v / list.length)
  }

  let filtered = valid
  if (valid.length >= 4) {
    const centroid = calcMean(valid)
    const withDist = valid
      .map((d) => ({ d, dist: faceEuclideanDistance(d, centroid) }))
      .sort((a, b) => a.dist - b.dist)
    // Buang 1 outlier paling jauh jika jaraknya jauh melampaui median
    const medianDist = withDist[Math.floor(withDist.length / 2)].dist
    const furthest = withDist[withDist.length - 1]
    if (furthest.dist > Math.max(0.28, medianDist * 1.65)) {
      filtered = withDist.slice(0, withDist.length - 1).map((item) => item.d)
    }
  }

  return calcMean(filtered)
}

/**
 * Mengambil tangkapan snapshot foto dari elemen video kamera sebagai Data URL (JPEG).
 *
 * @param {HTMLVideoElement} videoElement
 * @param {number} quality - kualitas JPEG (0..1)
 * @param {object} [options]
 * @param {boolean} [options.mirror=false] - balik gambar secara horizontal agar
 *        sama dengan tampilan cermin pada viewfinder kamera depan.
 * @param {number} [options.maxDimension] - sisi terpanjang hasil (piksel).
 *       null/0 berarti tanpa resize.
 */
export function captureVideoFrame(videoElement, quality = 0.88, options = {}) {
  if (!videoElement) return null
  const { mirror = false, maxDimension = 0 } = options

  const sourceWidth = videoElement.videoWidth || 640
  const sourceHeight = videoElement.videoHeight || 480

  let scale = 1
  if (maxDimension > 0) {
    scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight))
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sourceWidth * scale))
  canvas.height = Math.max(1, Math.round(sourceHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  if (mirror) {
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality)
}

// Key format untuk penyimpanan pendaftaran wajah di localStorage (fallback)
const STORAGE_PREFIX = 'attin_face_reg_'

function parseTimestampMs(isoOrDate) {
  if (!isoOrDate) return 0
  const ms = new Date(isoOrDate).getTime()
  return Number.isFinite(ms) ? ms : 0
}

function readLocalStorageFaceRecord(staff) {
  if (typeof window === 'undefined' || !staff) return null
  try {
    const keys = [
      staff.niy ? `${STORAGE_PREFIX}${staff.niy}` : null,
      staff.id != null ? `${STORAGE_PREFIX}${staff.id}` : null,
    ].filter(Boolean)

    for (const key of keys) {
      const raw = window.localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const descriptor = normalizeDescriptor(parsed?.descriptor)
      if (descriptor) {
        return {
          ...parsed,
          descriptor,
          descriptors: normalizeDescriptorList(parsed?.descriptors, 6),
        }
      }
    }
  } catch (err) {
    console.warn('Gagal membaca data pendaftaran wajah dari localStorage:', err)
  }
  return null
}

function writeLocalStorageFaceRecord(staff, record) {
  if (typeof window === 'undefined' || !staff || !record) return
  try {
    const key = `${STORAGE_PREFIX}${staff.niy || staff.id}`
    window.localStorage.setItem(key, JSON.stringify(record))
  } catch (err) {
    console.warn('[FaceRec] Gagal menyimpan cache wajah ke localStorage:', err)
  }
}

// ============================================================================
// SUPABASE DB: Baca & Tulis Face Descriptor ke tabel public.staff_faces
// ============================================================================

/**
 * Mengambil data descriptor wajah dari Supabase Database (tabel staff_faces).
 *
 * @param {object} staff - objek staff dengan .id dan .niy
 * @returns {Promise<object|null>}
 */
export async function getRegisteredFaceDataFromSupabase(staff) {
  if (!staff || !isSupabaseConfigured || !supabase) return null

  const kolom = 'staff_id, niy, name, descriptor, photo_url, registered_at, updated_at'

  const bentukkan = (data) => {
    if (!data) return null
    const rawDesc = Array.isArray(data.descriptor)
      ? data.descriptor
      : Object.values(data.descriptor || {})
    const descriptor = normalizeDescriptor(rawDesc)
    if (!descriptor) return null
    return {
      niy: data.niy,
      staffId: data.staff_id,
      name: data.name,
      descriptor,
      photo: data.photo_url || null,
      registeredAt: data.updated_at || data.registered_at || null,
    }
  }

  try {
    // Utamakan pencarian berdasarkan NIY (kunci bisnis unik & stabil) lalu staff_id
    if (staff.niy) {
      const { data: byNiy, error: errNiy } = await supabase
        .from('staff_faces')
        .select(kolom)
        .eq('niy', staff.niy)
        .maybeSingle()

      if (!errNiy && byNiy) {
        const hasil = bentukkan(byNiy)
        if (hasil) return hasil
      }
    }

    if (staff.id != null) {
      const { data, error } = await supabase
        .from('staff_faces')
        .select(kolom)
        .eq('staff_id', staff.id)
        .maybeSingle()

      if (!error && data) {
        const hasil = bentukkan(data)
        if (hasil) return hasil
      }
    }

    return null
  } catch (err) {
    console.warn('[FaceRec] Gagal membaca face descriptor dari Supabase:', err)
    return null
  }
}

/**
 * Pemuat unified untuk data biometrik wajah yang dipakai saat scan presensi.
 * Membandingkan timestamp registeredAt antara Supabase, simPresStore, dan localStorage
 * sehingga pendaftaran terbaru selalu menjadi acuan utama, sekaligus mempertahankan
 * daftar multi-template (descriptors) bila berasal dari pendaftaran yang sama.
 *
 * @param {object} staff
 * @returns {Promise<object|null>} record { descriptor, descriptors, photo, ... } atau null
 */
export async function getRegisteredFaceForVerification(staff) {
  if (!staff) return null

  const lokal = getRegisteredFaceData(staff)
  const dariSupabase = await getRegisteredFaceDataFromSupabase(staff)

  if (!dariSupabase?.descriptor && !lokal?.descriptor) return null
  if (!dariSupabase?.descriptor) return lokal
  if (!lokal?.descriptor) {
    writeLocalStorageFaceRecord(staff, dariSupabase)
    return dariSupabase
  }

  const supaMs = parseTimestampMs(dariSupabase.registeredAt)
  const lokalMs = parseTimestampMs(lokal.registeredAt)

  // Jika data lokal lebih baru daripada Supabase (mis. baru daftar saat sinkron tertunda), gunakan lokal
  if (lokalMs > supaMs + 2000) {
    return lokal
  }

  // Supabase otoritatif / lebih baru: gabungkan multi-template lokal jika descriptor utamanya sepadan
  const extraTemplates = normalizeDescriptorList(lokal.descriptors, 6)
  const combined = {
    ...dariSupabase,
    ...(extraTemplates.length ? { descriptors: extraTemplates } : {}),
  }
  writeLocalStorageFaceRecord(staff, combined)
  return combined
}

/**
 * Menyimpan / memperbarui descriptor wajah ke Supabase Database (upsert)
 * dan selalu menyimpan cache lokal + multi-template agar siap dipakai presensi.
 *
 * @param {{ staff: object, descriptor: number[]|Float32Array, descriptors?: Array, photo?: string|null }} param
 * @returns {Promise<object>} record yang tersimpan
 */
export async function saveRegisteredFaceDataToSupabase({ staff, descriptor, descriptors = [], photo }) {
  if (!staff) throw new Error('Data staff diperlukan untuk menyimpan face descriptor')

  const descriptorArr = normalizeDescriptor(descriptor)
  if (!descriptorArr) {
    throw new Error('Descriptor wajah harus 128 dimensi valid (Float32Array dari face-api.js)')
  }

  const normalizedTemplates = normalizeDescriptorList(descriptors, 6)
  const nowIso = new Date().toISOString()

  const record = {
    niy: staff.niy,
    staffId: staff.id,
    name: staff.name,
    descriptor: descriptorArr,
    descriptors: normalizedTemplates.length ? normalizedTemplates : [descriptorArr],
    photo: photo || null,
    registeredAt: nowIso,
  }

  // 1. Selalu simpan ke localStorage terlebih dahulu agar pendaftaran langsung siap dipakai
  writeLocalStorageFaceRecord(staff, record)

  // 2. Simpan ke Supabase DB (tabel public.staff_faces)
  if (isSupabaseConfigured && supabase) {
    try {
      // Resolusi staff_id di Supabase via NIY agar aman jika ID lokal dan ID DB berbeda
      let resolvedStaffId = staff.id
      if (staff.niy) {
        const { data: staffRow } = await supabase
          .from('staff')
          .select('id')
          .eq('niy', staff.niy)
          .maybeSingle()
        if (staffRow?.id != null) {
          resolvedStaffId = staffRow.id
        }
      }

      const payload = {
        staff_id: resolvedStaffId,
        niy: staff.niy,
        name: staff.name,
        descriptor: descriptorArr,
        photo_url: photo || null,
        registered_at: nowIso,
      }

      const { error } = await supabase.from('staff_faces').upsert(payload, {
        onConflict: 'staff_id',
      })

      if (error) {
        console.warn('[FaceRec] Upsert via staff_id gagal, mencoba via NIY:', error.message)
        const { error: errNiy } = await supabase.from('staff_faces').upsert(payload, {
          onConflict: 'niy',
        })

        if (errNiy) {
          const { error: errUpdate } = await supabase
            .from('staff_faces')
            .update(payload)
            .eq('niy', staff.niy)

          if (errUpdate) {
            console.warn('[FaceRec] Simpan ke Supabase gagal:', errUpdate.message)
            throw new Error(errUpdate.message || error.message || 'Gagal menyimpan wajah ke Supabase')
          }
        }
      }
    } catch (err) {
      console.warn('[FaceRec] Error upsert Supabase:', err)
      throw err instanceof Error ? err : new Error(String(err))
    }
  }

  return record
}

// ============================================================================
// LEGACY API: Tetap dipertahankan agar backward-compatible dengan tests & store
// ============================================================================

/**
 * Mengambil data pendaftaran wajah tersimpan (sinkron dari store/localStorage)
 * dengan memilih yang paling baru berdasarkan registeredAt.
 */
export function getRegisteredFaceData(staff) {
  if (typeof window === 'undefined' || !staff) return null

  const fromStore = (() => {
    const desc = normalizeDescriptor(staff.faceDescriptor)
    if (!desc) return null
    return {
      niy: staff.niy,
      staffId: staff.id,
      name: staff.name,
      descriptor: desc,
      descriptors: normalizeDescriptorList(staff.faceDescriptors, 6),
      photo: staff.facePhoto || staff.foto || null,
      registeredAt: staff.faceRegisteredAt || null,
    }
  })()

  const fromLocal = readLocalStorageFaceRecord(staff)

  if (fromStore && fromLocal) {
    return parseTimestampMs(fromLocal.registeredAt) >= parseTimestampMs(fromStore.registeredAt)
      ? fromLocal
      : fromStore
  }
  return fromLocal || fromStore || null
}

/**
 * Menyimpan data pendaftaran wajah ke LocalStorage (sinkron, untuk legacy/test).
 */
export function saveRegisteredFaceData({ staff, descriptor, descriptors = [], photo }) {
  if (typeof window === 'undefined' || !staff) return null

  const descriptorArr = normalizeDescriptor(descriptor) || (Array.isArray(descriptor) ? descriptor : Array.from(descriptor))
  const normalizedTemplates = normalizeDescriptorList(descriptors, 6)

  const record = {
    niy: staff.niy,
    staffId: staff.id,
    name: staff.name,
    descriptor: descriptorArr,
    descriptors: normalizedTemplates.length ? normalizedTemplates : [descriptorArr],
    photo: photo || null,
    registeredAt: new Date().toISOString(),
  }

  writeLocalStorageFaceRecord(staff, record)
  return record
}

/**
 * Menghapus pendaftaran wajah untuk testing atau pendaftaran ulang.
 */
export function deleteRegisteredFaceData(staff) {
  if (typeof window === 'undefined' || !staff) return false
  try {
    if (staff.niy) window.localStorage.removeItem(`${STORAGE_PREFIX}${staff.niy}`)
    if (staff.id != null) window.localStorage.removeItem(`${STORAGE_PREFIX}${staff.id}`)
    return true
  } catch {
    return false
  }
}

// ============================================================================
// FACE PROOF PHOTO: Crop wajah dari video → WebP → Upload ke Supabase Storage
// ============================================================================

/**
 * Crop area wajah dari elemen video berdasarkan bounding box face-api.
 * Mengembalikan elemen HTMLCanvasElement yang berisi potongan wajah.
 *
 * @param {HTMLVideoElement} videoElement
 * @param {{ x: number, y: number, width: number, height: number }} box - bounding box dari detection
 * @param {number} padding - padding piksel di sekitar wajah (default 20)
 * @returns {HTMLCanvasElement|null}
 */
export function cropFaceFromVideo(videoElement, box, padding = 20) {
  if (!videoElement || !box) return null
  const vw = videoElement.videoWidth || 640
  const vh = videoElement.videoHeight || 480

  // Terapkan padding, clamp ke batas video
  const x = Math.max(0, Math.floor(box.x - padding))
  const y = Math.max(0, Math.floor(box.y - padding))
  const w = Math.min(vw - x, Math.ceil(box.width + padding * 2))
  const h = Math.min(vh - y, Math.ceil(box.height + padding * 2))

  if (w <= 0 || h <= 0) return null

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.drawImage(videoElement, x, y, w, h, 0, 0, w, h)
  return canvas
}

import {
  uploadAttendanceFacePhoto,
  compressFaceSnapshot,
  getUnitAttendanceBucket,
  syncAttendanceToSupabase,
  UNIT_ATTENDANCE_BUCKETS,
} from './attendancePhotoService.js'

export {
  uploadAttendanceFacePhoto,
  compressFaceSnapshot,
  getUnitAttendanceBucket,
  syncAttendanceToSupabase,
  UNIT_ATTENDANCE_BUCKETS,
}

/**
 * Crop area wajah, kompres ke WebP 0.55 (< 30KB), upload ke Supabase Storage
 * bucket per unit (presensi-tk, presensi-sd, presensi-smp, presensi-sma).
 *
 * @param {{ id: number|string, niy: string, name: string, unitId?: string }} staff
 * @param {HTMLVideoElement|HTMLCanvasElement} videoElement
 * @param {{ x: number, y: number, width: number, height: number }|null} [detectionBox]
 * @param {object} [options]
 * @param {'masuk'|'pulang'} [options.type='masuk']
 * @param {string} [options.unitId]
 * @returns {Promise<string|null>} URL publik file yang di-upload, atau null jika gagal
 */
export async function uploadFaceProofPhoto(staff, videoElement, detectionBox, options = {}) {
  if (!videoElement) return null

  try {
    const result = await uploadAttendanceFacePhoto({
      staff,
      unitId: options.unitId || staff?.unitId,
      type: options.type || 'masuk',
      imageSource: videoElement,
      detectionBox,
    })

    return result?.url || null
  } catch (err) {
    console.warn('[FaceRec] Error upload foto bukti presensi:', err)
    return null
  }
}

