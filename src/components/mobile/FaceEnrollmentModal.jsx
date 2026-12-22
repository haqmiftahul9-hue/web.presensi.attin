import { useEffect, useRef, useState, useCallback } from 'react'
import Icon from '../Icon.jsx'
import {
  loadFaceApiModels,
  isFaceApiLoaded,
  detectSingleFaceWithLandmarks,
  detectSingleFaceWithLandmarksAndExpressions,
  detectSingleFaceAndDescriptor,
  detectFaceRobustly,
  captureVideoFrame,
  saveRegisteredFaceDataToSupabase,
  saveRegisteredFaceData,
  averageFaceDescriptors,
  verifyFaceAgainstRecord,
  normalizeDescriptorList,
} from '../../services/faceRecognitionService.js'
import {
  analyzeFacePose,
  hitungSmileScore,
  createSmileTracker,
} from '../../services/faceLivenessService.js'

/**
 * Berapa frame berturut-turut pose/gerakan tertentu harus bertahan sebelum
 * dianggap sah. Dengan beberapa frame, noise sesaat tidak menggagalkan langkah.
 */
const FRAME_KEBERHASILAN = 4
const FRAME_KEBERHASILAN_SAMPING = 2
const MAKS_DESCRIPTOR = 8

/**
 * Indikator kemiringan kepala (yaw). Jarum bergerak kiri/kanan mengikuti arah
 * menoleh; area hijau di tengah = menghadap depan, area amber di sisi = sudah
 * menoleh ke samping. Visual ini menggantikan instruksi teks agar pengguna
 * tahu seberapa jauh wajah harus dimiringkan.
 */
function PoseGauge({ pose, aktif }) {
  const gauge = Math.max(-1.5, Math.min(1.5, pose?.gauge || 0))
  const posisi = 50 + (gauge / 1.5) * 50
  const diSamping = pose?.side
  const diDepan = pose?.frontal

  return (
    <div className="w-full flex flex-col gap-1.5">
      <div className="relative h-2.5 w-full rounded-full overflow-hidden bg-muted border border-border">
        <div className="absolute inset-y-0 left-0 w-[28%] bg-status-warning/45" />
        <div className="absolute inset-y-0 right-0 w-[28%] bg-status-warning/45" />
        <div className="absolute inset-y-0 left-[28%] right-[28%] bg-status-success/45" />
        <div
          className={`absolute top-0 bottom-0 w-1 rounded-full transition-all duration-150 ${
            diSamping ? 'bg-status-warning' : diDepan ? 'bg-status-success' : 'bg-muted-foreground'
          }`}
          style={{ left: `calc(${posisi}% - 2px)` }}
        />
      </div>
      <div className="flex justify-between font-label-sm text-[10px] text-muted-foreground">
        <span className={aktif && pose?.arah === 'kiri' ? 'text-status-warning-text font-bold' : ''}>Samping kiri</span>
        <span className={aktif && diDepan ? 'text-status-success-text font-bold' : ''}>Depan</span>
        <span className={aktif && pose?.arah === 'kanan' ? 'text-status-warning-text font-bold' : ''}>Samping kanan</span>
      </div>
    </div>
  )
}

/**
 * Indikator ekspresi senyuman untuk langkah 3/3 liveness.
 */
function SmileIndicator({ smile, siap }) {
  const score = Math.round((smile?.score || 0) * 100)
  const isSmiling = smile?.smiling
  const message = smile?.message || 'Silakan tersenyum ke kamera'

  return (
    <div className="w-full flex flex-col items-center gap-1.5 max-w-[320px]">
      <div className="flex items-center justify-center gap-2">
        <span
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 ${
            isSmiling
              ? 'bg-status-success text-white ring-2 ring-status-success/30 scale-110'
              : score >= 40
                ? 'bg-status-warning/20 text-status-warning-text'
                : 'bg-muted text-muted-foreground'
          }`}
        >
          <Icon
            name={isSmiling ? 'mood' : score >= 40 ? 'sentiment_satisfied' : 'sentiment_neutral'}
            className="text-[18px]"
          />
        </span>
        <span className="font-label-sm text-[11px] font-semibold text-foreground">
          {!siap ? 'Menyiapkan deteksi senyuman...' : message}
        </span>
      </div>

      {/* Progress Bar Persentase Senyuman */}
      {siap && (
        <div className="w-full flex items-center gap-2">
          <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden border border-border">
            <div
              className={`h-full transition-all duration-150 rounded-full ${
                isSmiling
                  ? 'bg-status-success'
                  : score >= 50
                    ? 'bg-status-warning'
                    : 'bg-primary'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>
          <span className="font-mono text-[10px] font-bold text-muted-foreground w-8 text-right">
            {score}%
          </span>
        </div>
      )}
    </div>
  )
}

/**
 * Modal Pendaftaran Wajah (Face Enrollment).
 * Menggunakan alur kamera instan, jeda fokus 1-2 detik, loop requestAnimationFrame,
 * dan verifikasi liveness 3 tahap: Hadap Depan (1/3) -> Hadap Samping (2/3) -> Tersenyum (3/3).
 */
export function FaceEnrollmentModal({
  terbuka,
  isModelLoaded = false,
  onTutup,
  staff,
  videoRef,
  cameraAktif,
  stream,
  onRestartCamera,
  onSukses,
}) {
  const modalVideoRef = useRef(null)
  const [localStream, setLocalStream] = useState(null)
  const [cameraStarting, setCameraStarting] = useState(false)
  const [cameraStage, setCameraStage] = useState('starting') // 'starting' | 'focusing' | 'ready'
  const [modelLoading, setModelLoading] = useState(() => !isFaceApiLoaded() && !isModelLoaded)
  const [modelError, setModelError] = useState(null)
  const [loadingText, setLoadingText] = useState('')
  const [faceDetected, setFaceDetected] = useState(false)
  const [faceScore, setFaceScore] = useState(0)
  const [processing, setProcessing] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [successData, setSuccessData] = useState(null)

  // Tahap Verifikasi 3 Langkah
  const [livenessStep, setLivenessStep] = useState(1) // 1: Depan, 2: Samping, 3: Tersenyum, 4: Selesai
  const [livenessPassed, setLivenessPassed] = useState(false)
  const [livenessInstruction, setLivenessInstruction] = useState('Langkah 1/3: Silakan hadap wajah tegak ke depan.')
  const [poseInfo, setPoseInfo] = useState(null)
  const [smileInfo, setSmileInfo] = useState(null)

  // Refs untuk loop dan timeout
  const rafRef = useRef(null)
  const focusTimeoutRef = useRef(null)
  const frontalCountRef = useRef(0)
  const sideCountRef = useRef(0)
  // Kumpulan descriptor menghadap depan -> dirata-ratakan menjadi vektor acuan
  const frontalDescriptorsRef = useRef([])
  // Sampel descriptor saat tersenyum untuk template pendamping
  const smileDescriptorsRef = useRef([])
  // Baseline ekspresi wajah netral dari Tahap 1 untuk perbandingan senyum personal
  const neutralBaselineRef = useRef(null)
  // Guard agar auto-save tidak terpanggil ganda
  const autoSavedRef = useRef(false)
  // Foto bukti diambil satu kali, saat wajah sedang menghadap depan
  const photoRef = useRef(null)
  // Tracker senyuman dengan verifikasi multi-frame
  const smileTrackerRef = useRef(createSmileTracker())

  // Hubungkan stream kamera ke elemen video
  const attachStreamToVideo = useCallback((videoEl, streamToAttach) => {
    if (!videoEl || !streamToAttach) return
    try {
      if (videoEl.srcObject !== streamToAttach) {
        videoEl.srcObject = streamToAttach
      }
      const playPromise = videoEl.play()
      if (playPromise !== undefined) {
        playPromise.catch(() => {})
      }
    } catch {
      // Abaikan error assignment
    }
  }, [])

  // Callback ref elemen video di DOM
  const setVideoNode = useCallback(
    (node) => {
      modalVideoRef.current = node
      if (node) {
        const activeStream = stream || localStream
        if (activeStream) {
          attachStreamToVideo(node, activeStream)
        }
      }
    },
    [stream, localStream, attachStreamToVideo],
  )

  // 1. Panggil getUserMedia LANGSUNG saat modal dibuka agar kamera terbuka instan
  useEffect(() => {
    if (!terbuka) {
      if (localStream) {
        localStream.getTracks().forEach((track) => track.stop())
        setLocalStream(null)
      }
      setCameraStarting(false)
      setCameraStage('starting')
      if (focusTimeoutRef.current) clearTimeout(focusTimeoutRef.current)
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      return undefined
    }

    let isCancelled = false
    setCameraStarting(true)
    setCameraStage('starting')
    setSuccessData(null)
    setStatusMessage('')
    setFaceDetected(false)
    setLivenessStep(1)
    setLivenessPassed(false)
    setLivenessInstruction('Langkah 1/3: Silakan hadap wajah tegak ke depan.')
    frontalCountRef.current = 0
    sideCountRef.current = 0
    frontalDescriptorsRef.current = []
    smileDescriptorsRef.current = []
    neutralBaselineRef.current = null
    autoSavedRef.current = false
    photoRef.current = null
    smileTrackerRef.current = createSmileTracker()
    setPoseInfo(null)
    setSmileInfo(null)

    // Panggil getUserMedia langsung seketika
    const startCameraImmediately = async () => {
      let activeStream = stream
      if (!activeStream) {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          try {
            activeStream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
              audio: false,
            })
            if (isCancelled) {
              activeStream.getTracks().forEach((t) => t.stop())
              return
            }
            setLocalStream(activeStream)
          } catch (err) {
            if (!isCancelled) {
              setCameraStarting(false)
              setModelError(err?.message || 'Kamera tidak dapat diakses. Mohon berikan izin kamera.')
            }
            return
          }
        }
      }

      if (isCancelled) return
      setCameraStarting(false)

      const video = modalVideoRef.current
      if (video && activeStream) {
        attachStreamToVideo(video, activeStream)
      }
    }

    startCameraImmediately()

    // Siapkan model jika belum dimuat
    if (isFaceApiLoaded() || isModelLoaded) {
      setModelLoading(false)
      setModelError(null)
    } else {
      setModelLoading(true)
      loadFaceApiModels((msg) => {
        if (!isCancelled) setLoadingText(msg)
      })
        .then(() => {
          if (!isCancelled) setModelLoading(false)
        })
        .catch((err) => {
          if (!isCancelled) {
            setModelLoading(false)
            setModelError(err?.message || 'Gagal memuat model deteksi wajah')
          }
        })
    }

    return () => {
      isCancelled = true
      if (focusTimeoutRef.current) clearTimeout(focusTimeoutRef.current)
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [terbuka, stream, isModelLoaded, attachStreamToVideo])

  // 2. Saat video mulai bermain: beri jeda 1.5 detik (efek UI 'Sedang memfokuskan...') sebelum menjalankan face-api
  const handleVideoPlaying = useCallback(() => {
    setCameraStarting(false)
    setCameraStage('focusing')

    if (focusTimeoutRef.current) clearTimeout(focusTimeoutRef.current)

    // Jeda 1.5 detik (rentang 1-2 detik) setelah video bermain
    focusTimeoutRef.current = setTimeout(() => {
      setCameraStage('ready')
    }, 1500)
  }, [])

  // Cadangan: jika video sudah readyState >= 2 tetapi event onPlaying terlewat
  useEffect(() => {
    if (!terbuka || cameraStage !== 'starting') return
    const video = modalVideoRef.current
    if (video && video.readyState >= 2 && !video.paused) {
      handleVideoPlaying()
    }
  }, [terbuka, cameraStage, localStream, stream, handleVideoPlaying])

  // 3. Loop deteksi face-api.js di dalam loop requestAnimationFrame (hanya setelah fase fokus 'ready')
  useEffect(() => {
    const activeStream = stream || localStream
    if (!terbuka || cameraStage !== 'ready' || modelLoading || (!cameraAktif && !activeStream) || successData || livenessPassed) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      return undefined
    }

    let isCancelled = false
    let isDetecting = false

    const detectTick = async () => {
      if (isCancelled) return

      const video = modalVideoRef.current
      if (video && video.readyState >= 2 && !processing && !isDetecting && cameraStage === 'ready') {
        isDetecting = true
        try {
          // Tahap 1 butuh descriptor (data acuan biometrik) sehingga memakai
          // jalur lengkap. Tahap 2 cukup landmark; Tahap 3 memakai landmark +
          // AI ekspresi wajah (faceExpressionNet) agar senyuman tipis maupun
          // lebar terdeteksi secara maksimal tanpa beban descriptor net.
          const result = livenessStep === 1
            ? await detectSingleFaceAndDescriptor(video, { inputSize: 320, scoreThreshold: 0.38 })
            : livenessStep === 3
              ? await detectSingleFaceWithLandmarksAndExpressions(video, { inputSize: 320, scoreThreshold: 0.35 })
              : await detectSingleFaceWithLandmarks(video, { inputSize: 320, scoreThreshold: 0.35 })

          if (!isCancelled) {
            if (result.detected) {
              setFaceDetected(true)
              setFaceScore(Math.round(result.score * 100))

              const landmarks = result.landmarks
              if (landmarks && landmarks.length >= 68) {
                const pose = analyzeFacePose(landmarks)

                if (pose.valid) {
                  setPoseInfo(pose)

                  // ---- TAHAP 1: Wajah Menghadap Depan ----
                  if (livenessStep === 1) {
                    if (pose.frontal) {
                      frontalCountRef.current += 1
                      if (result.descriptor && frontalDescriptorsRef.current.length < MAKS_DESCRIPTOR) {
                        frontalDescriptorsRef.current.push(result.descriptor)
                      }
                      const baseline = smileTrackerRef.current.captureBaseline(landmarks)
                      if (baseline) {
                        neutralBaselineRef.current = baseline
                      }
                      if (frontalCountRef.current >= FRAME_KEBERHASILAN && frontalDescriptorsRef.current.length >= 2) {
                        // Wajah sedang menghadap depan pada frame ini, aman
                        // untuk mengambil foto bukti tanpa perlu me-reset.
                        if (!photoRef.current) {
                          photoRef.current = captureVideoFrame(video, 0.85, { mirror: true, maxDimension: 480 })
                        }
                        frontalCountRef.current = 0
                        sideCountRef.current = 0
                        setLivenessStep(2)
                        setLivenessInstruction('Langkah 2/3: Silakan tolehkan wajah ke samping (kiri atau kanan).')
                      }
                    } else {
                      frontalCountRef.current = 0
                      setLivenessInstruction(
                        pose.side
                          ? 'Langkah 1/3: Wajah terlalu miring. Hadap lurus ke kamera ya.'
                          : 'Langkah 1/3: Silakan hadap wajah tegak ke depan.',
                      )
                    }
                  }

                  // ---- TAHAP 2: Wajah Menghadap Samping ----
                  else if (livenessStep === 2) {
                    if (pose.side) {
                      sideCountRef.current += 1
                      if (sideCountRef.current >= FRAME_KEBERHASILAN_SAMPING) {
                        sideCountRef.current = 0
                        frontalCountRef.current = 0
                        smileTrackerRef.current = createSmileTracker({
                          baseline: neutralBaselineRef.current,
                        })
                        setSmileInfo(null)
                        setLivenessStep(3)
                        setLivenessInstruction('Langkah 3/3: Hadap depan kembali lalu berikan senyuman.')
                      }
                    } else {
                      setLivenessInstruction(
                        pose.frontal
                          ? 'Langkah 2/3: Terlalu lurus. Tolehkan sedikit ke kiri atau kanan.'
                          : 'Langkah 2/3: Silakan tolehkan wajah ke samping (kiri atau kanan).',
                      )
                    }
                  }

                  // ---- TAHAP 3: Tersenyum ----
                  else if (livenessStep === 3) {
                    const happyScore = typeof result.expressions?.happy === 'number'
                      ? result.expressions.happy
                      : null
                    const status = smileTrackerRef.current.update(landmarks, pose, happyScore)
                    setSmileInfo(status)
                    if (status.smiling) {
                      setLivenessPassed(true)
                      setLivenessStep(4)
                      setLivenessInstruction('Verifikasi 3/3 selesai! Merekam data wajah biometrik...')
                    }
                  }
                }
              }
            } else {
              setFaceDetected(false)
              setFaceScore(0)
            }
          }
        } catch {
          // Frame skip jika terjadi beban inferensi sementara
        } finally {
          isDetecting = false
        }
      }

      if (!isCancelled) {
        rafRef.current = requestAnimationFrame(detectTick)
      }
    }

    rafRef.current = requestAnimationFrame(detectTick)

    return () => {
      isCancelled = true
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [terbuka, cameraStage, modelLoading, cameraAktif, stream, localStream, processing, successData, livenessStep, livenessPassed])

  // Mulai ulang seluruh rangkaian verifikasi (mis. pengguna salah posisi)
  const ulangiVerifikasi = useCallback(() => {
    frontalCountRef.current = 0
    sideCountRef.current = 0
    frontalDescriptorsRef.current = []
    smileDescriptorsRef.current = []
    neutralBaselineRef.current = null
    autoSavedRef.current = false
    photoRef.current = null
    smileTrackerRef.current = createSmileTracker()
    setPoseInfo(null)
    setSmileInfo(null)
    setStatusMessage('')
    setLivenessStep(1)
    setLivenessPassed(false)
    setLivenessInstruction('Langkah 1/3: Silakan hadap wajah tegak ke depan.')
  }, [])

  // Proses pendaftaran dari video kamera setelah verifikasi 3 tahap lulus
  const ambilDanDaftarkan = useCallback(async () => {
    const video = modalVideoRef.current
    if (!video || processing || !staff) return

    if (video.readyState < 2) {
      setStatusMessage('Kamera sedang memuat. Mohon tunggu pratinjau video.')
      return
    }

    if (!livenessPassed) {
      setStatusMessage('Selesaikan seluruh 3 tahapan verifikasi terlebih dahulu.')
      return
    }

    setProcessing(true)
    setStatusMessage('Merekam & memvalidasi vektor biometrik wajah...')

    try {
      // Ambil 1 sampel tambahan saat wajah baru selesai verifikasi senyum (untuk multi-template)
      try {
        const smileDet = await detectSingleFaceAndDescriptor(video, { inputSize: 320, scoreThreshold: 0.35 })
        if (smileDet?.detected && smileDet?.descriptor) {
          smileDescriptorsRef.current.push(smileDet.descriptor)
        }
      } catch {
        // Non-fatal jika frame akhir gagal ditangkap
      }

      // Vektor acuan = rata-rata beberapa capture menghadap depan (dengan pemfilteran outlier)
      let descriptor = averageFaceDescriptors(frontalDescriptorsRef.current)
      const photo = photoRef.current || captureVideoFrame(video, 0.85, { mirror: true, maxDimension: 480 })

      // Cadangan tangguh bila belum ada descriptor frontal
      if (!descriptor) {
        const detection = await detectFaceRobustly(video)
        if (detection?.detected && detection?.descriptor) {
          descriptor = Array.from(detection.descriptor)
        }
      }

      if (!descriptor || descriptor.length !== 128) {
        setStatusMessage('Gagal mengekstrak fitur wajah. Posisikan wajah di dalam bingkai dan ulangi.')
        setProcessing(false)
        return
      }

      // Susun daftar multi-template (rata-rata utama + sampel frontal terbaik + sampel senyum)
      const firstFrontal = frontalDescriptorsRef.current[0]
      const lastSmile = smileDescriptorsRef.current[smileDescriptorsRef.current.length - 1]
      const templates = normalizeDescriptorList(
        [descriptor, firstFrontal, lastSmile].filter(Boolean),
        4,
      )

      // Self-verification gate: pastikan data yang akan disimpan valid & cocok dengan sampel
      const sampleToCheck = firstFrontal || lastSmile || descriptor
      const selfCheck = await verifyFaceAgainstRecord(sampleToCheck, { descriptor, descriptors: templates })
      if (!selfCheck?.match) {
        setStatusMessage('Kualitas rekaman wajah kurang konsisten. Mohon ulangi pendaftaran di tempat lebih terang.')
        setProcessing(false)
        return
      }

      // Simpan data pendaftaran ke Supabase DB (utama) dan localStorage (cache)
      let record
      try {
        record = await saveRegisteredFaceDataToSupabase({
          staff,
          descriptor,
          descriptors: templates,
          photo,
        })
      } catch (supabaseErr) {
        console.warn('[FaceEnrollment] Supabase save gagal, fallback ke localStorage:', supabaseErr)
        record = saveRegisteredFaceData({
          staff,
          descriptor,
          descriptors: templates,
          photo,
        })
      }

      setSuccessData(record)
      setStatusMessage('Wajah berhasil didaftarkan!')
      onSukses?.(record)
    } catch (err) {
      setStatusMessage(`Gagal mendaftarkan wajah: ${err.message || 'Terjadi kesalahan sistem'}`)
    } finally {
      setProcessing(false)
    }
  }, [processing, staff, onSukses, livenessPassed])

  // Auto-save langsung setelah Tahap 3 (Senyum) lulus agar data pasti terekam
  useEffect(() => {
    if (!terbuka || !livenessPassed || successData || processing || autoSavedRef.current) return
    autoSavedRef.current = true
    ambilDanDaftarkan()
  }, [terbuka, livenessPassed, successData, processing, ambilDanDaftarkan])

  if (!terbuka) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0f172a]/70 backdrop-blur-sm animate-sp-fade">
      <div className="bg-white dark:bg-card text-foreground rounded-[28px] w-full max-w-[400px] overflow-hidden shadow-[0_20px_50px_rgba(16,31,106,0.28)] flex flex-col max-h-[92dvh] border border-[var(--sp-min-line)]">
        {/* Header Modal Biru (#101f6a) Minimalis */}
        <div className="px-5 py-4 bg-[var(--sp-min-navy)] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <Icon name="scan_face" className="text-white text-[18px]" />
            </span>
            <div className="flex flex-col min-w-0">
              <span className="font-headline-sm text-[15px] font-bold leading-[1.3] truncate">Pendaftaran Scan Wajah</span>
              <span className="font-label-sm text-[11px] text-white/80 leading-[1.3] truncate">{staff?.name} ({staff?.niy})</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onTutup}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 transition-colors cursor-pointer"
            aria-label="Tutup modal"
          >
            <Icon name="close" className="text-[17px]" />
          </button>
        </div>

        {/* Konten Modal */}
        <div className="p-4 flex flex-col items-center gap-3 overflow-y-auto">
          {modelError ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
              <Icon name="error" className="text-[36px] text-status-danger-text" />
              <span className="font-body-md text-status-danger-text font-semibold">{modelError}</span>
              <button
                type="button"
                onClick={() => {
                  setModelError(null)
                  setModelLoading(true)
                  loadFaceApiModels((msg) => setLoadingText(msg))
                    .then(() => setModelLoading(false))
                    .catch((err) => {
                      setModelLoading(false)
                      setModelError(err?.message || 'Gagal memuat model deteksi wajah')
                    })
                }}
                className="sp-btn px-4 py-2 bg-primary text-white font-label-md text-sm rounded-xl mt-2 cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          ) : successData ? (
            <div className="py-6 flex flex-col items-center justify-center gap-3 text-center animate-sp-rise">
              <div className="relative">
                {successData.photo ? (
                  <img
                    src={successData.photo}
                    alt="Wajah Terdaftar"
                    className="w-24 h-24 rounded-full object-cover ring-4 ring-status-success shadow-md"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-status-success-soft text-status-success-text flex items-center justify-center ring-4 ring-status-success">
                    <Icon name="check" className="text-[40px]" />
                  </div>
                )}
                <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-status-success text-white flex items-center justify-center ring-2 ring-card shadow">
                  <Icon name="task_alt" className="text-[16px]" />
                </span>
              </div>
              <span className="font-headline-sm text-lg font-bold text-foreground mt-2">Pendaftaran Berhasil!</span>
              <p className="font-body-sm text-muted-foreground text-xs max-w-xs leading-relaxed">
                Descriptor biometrik wajah 128-dimensi milik <strong className="text-foreground">{staff?.name}</strong> telah tersimpan aman. Kamera presensi akan mencocokkan wajah Anda saat absensi.
              </p>
              <button
                type="button"
                onClick={onTutup}
                className="sp-btn w-full py-3 bg-status-success hover:bg-status-success text-white font-headline-sm text-sm rounded-xl mt-3 shadow-md cursor-pointer"
              >
                Selesai & Siap Presensi
              </button>
            </div>
          ) : (
            <>
              {/* Indikator Langkah 1/3, 2/3, 3/3 */}
              <div className="grid grid-cols-3 gap-1.5 w-full max-w-[320px]">
                <div className={`py-1.5 px-2 rounded-full text-center text-[10px] font-semibold border transition-all ${
                  livenessStep > 1
                    ? 'bg-status-success-soft text-status-success-text border-status-success-border'
                    : livenessStep === 1
                      ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)]'
                      : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border-[var(--sp-min-line)]'
                }`}>
                  1. Depan {livenessStep > 1 && '✓'}
                </div>
                <div className={`py-1.5 px-2 rounded-full text-center text-[10px] font-semibold border transition-all ${
                  livenessStep > 2
                    ? 'bg-status-success-soft text-status-success-text border-status-success-border'
                    : livenessStep === 2
                      ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)]'
                      : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border-[var(--sp-min-line)]'
                }`}>
                  2. Samping {livenessStep > 2 && '✓'}
                </div>
                <div className={`py-1.5 px-2 rounded-full text-center text-[10px] font-semibold border transition-all ${
                  livenessPassed
                    ? 'bg-status-success-soft text-status-success-text border-status-success-border'
                    : livenessStep === 3
                      ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)]'
                      : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border-[var(--sp-min-line)]'
                }`}>
                  3. Senyum {livenessPassed && '✓'}
                </div>
              </div>

              {/* Bingkai Kamera Wajah Instan */}
              <div
                className="relative w-full aspect-[20/21] rounded-[24px] p-1.5 mb-1.5 bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] flex items-center justify-center"
                style={{ maxWidth: 'min(100%, 38dvh, 320px)' }}
              >
                <div className={`relative w-full h-full rounded-[20px] overflow-hidden flex items-center justify-center bg-slate-900 ring-2 transition-all duration-300 ${
                  cameraStage === 'focusing'
                    ? 'ring-status-warning-border shadow-status-warning/40'
                    : livenessPassed
                      ? 'ring-status-success-border shadow-emerald-400/40'
                      : faceDetected
                        ? 'ring-status-success-border'
                        : 'ring-status-warning-border/80'
                }`}>
                  <video
                    ref={setVideoNode}
                    autoPlay
                    playsInline
                    muted
                    onPlaying={handleVideoPlaying}
                    className="absolute inset-0 h-full w-full object-cover -scale-x-100"
                  />

                  {(!stream && !localStream) && (
                    <div className="absolute inset-0 bg-slate-900/90 flex flex-col items-center justify-center text-white/70 gap-1.5 p-4 text-center z-10">
                      <Icon name={cameraStarting ? 'progress_activity' : 'videocam'} className={`text-[28px] ${cameraStarting ? 'animate-spin' : ''}`} />
                      <span className="text-xs font-medium">{cameraStarting ? 'Membuka kamera instan…' : 'Menghubungkan kamera…'}</span>
                      <span className="text-[10px] text-white/50 mt-1">Izinkan akses kamera jika muncul permintaan.</span>
                    </div>
                  )}

                  {/* Efek UI Sedang Memfokuskan Kamera (1-2 detik pertama setelah video jalan) */}
                  {cameraStage === 'focusing' && (
                    <div className="absolute inset-0 bg-black/20 flex flex-col items-center justify-center pointer-events-none z-15 animate-sp-fade">
                      {/* Reticle / Kotak Fokus Kamera */}
                      <div className="relative w-36 h-36 border-2 border-status-warning-border/80 rounded-2xl flex items-center justify-center animate-pulse">
                        <div className="w-3 h-3 border-t-2 border-l-2 border-status-warning-border absolute -top-1 -left-1" />
                        <div className="w-3 h-3 border-t-2 border-r-2 border-status-warning-border absolute -top-1 -right-1" />
                        <div className="w-3 h-3 border-b-2 border-l-2 border-status-warning-border absolute -bottom-1 -left-1" />
                        <div className="w-3 h-3 border-b-2 border-r-2 border-status-warning-border absolute -bottom-1 -right-1" />
                        <span className="w-2 h-2 rounded-full bg-status-warning animate-ping" />
                      </div>
                    </div>
                  )}

                  {/* Overlay Pemuatan Model AI jika ada */}
                  {modelLoading && (
                    <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px] flex flex-col items-center justify-center text-white gap-2 p-4 text-center z-15 animate-sp-fade">
                      <Icon name="progress_activity" className="text-[26px] text-white animate-spin" />
                      <span className="text-xs font-semibold">{loadingText || 'Menyiapkan AI Wajah...'}</span>
                      <span className="text-[10px] text-white/70">Memuat modul deteksi biometrik</span>
                    </div>
                  )}

                  {/* Panduan Oval Wajah */}
                  {cameraStage === 'ready' && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                      <svg
                        className={`w-[58%] h-[72%] max-w-[190px] max-h-[240px] drop-shadow-md transition-colors duration-300 ${
                          livenessPassed ? 'text-status-success-bright' : faceDetected ? 'text-status-success-bright' : 'text-white/60'
                        }`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 100 130"
                      >
                        <ellipse
                          cx="50"
                          cy="54"
                          opacity="0.85"
                          rx="30"
                          ry="38"
                          strokeDasharray={faceDetected ? 'none' : '3 3'}
                          strokeWidth="1.8"
                        />
                        <path d="M14 125 C14 96 32 88 50 88 C68 88 86 96 86 125" opacity="0.6" strokeWidth="1.8" />
                      </svg>
                    </div>
                  )}
                </div>

                {/* Status Pill Live */}
                <span className={`absolute -bottom-3 inset-x-0 mx-auto w-fit px-3 py-1 rounded-full text-white font-label-sm text-[11px] font-bold shadow-md flex items-center gap-1.5 z-20 transition-all ${
                  cameraStage === 'focusing'
                    ? 'bg-status-warning ring-2 ring-status-warning-border/60 animate-pulse'
                    : modelLoading
                      ? 'bg-slate-700/90'
                      : livenessPassed
                        ? 'bg-status-success ring-2 ring-status-success-border/60'
                        : faceDetected
                          ? 'bg-primary ring-2 ring-primary/40'
                          : 'bg-status-warning'
                }`}>
                  <Icon
                    name={
                      cameraStage === 'focusing'
                        ? 'center_focus_strong'
                        : modelLoading
                          ? 'sync'
                          : livenessPassed
                            ? 'verified'
                            : livenessStep === 2
                              ? 'swap_horiz'
                              : livenessStep === 3
                                ? 'mood'
                                : faceDetected
                                  ? 'face'
                                  : 'search'
                    }
                    className={`text-[14px] ${cameraStage === 'focusing' || modelLoading ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {cameraStage === 'focusing'
                      ? 'Sedang memfokuskan...'
                      : modelLoading
                        ? 'Memuat Model AI...'
                        : livenessPassed
                          ? 'Langkah 3/3 Selesai (Terverifikasi)'
                          : livenessStep === 1
                            ? 'Langkah 1/3: Hadap Depan'
                            : livenessStep === 2
                              ? 'Langkah 2/3: Hadap Samping'
                              : 'Langkah 3/3: Silakan Tersenyum'}
                  </span>
                </span>
              </div>

              {/* Status & Petunjuk Interaktif */}
              <div className="mt-2 text-center flex flex-col gap-2 w-full">
                <span className={`font-body-sm-medium text-xs font-semibold leading-snug ${
                  cameraStage === 'focusing'
                    ? 'text-status-warning-text'
                    : livenessPassed
                      ? 'text-status-success-text font-bold'
                      : 'text-foreground'
                }`}>
                  {cameraStage === 'focusing'
                    ? 'Menyesuaikan fokus kamera & pencahayaan...'
                    : modelLoading
                      ? 'Menyiapkan modul AI pengenalan wajah...'
                      : livenessInstruction}
                </span>

                <span className="font-label-sm text-[11px] text-muted-foreground leading-snug">
                  {cameraStage === 'focusing'
                    ? 'Pertahankan posisi ponsel Anda agar kamera fokus.'
                    : livenessPassed
                      ? processing
                        ? 'Menyimpan data biometrik wajah Anda sebagai acuan presensi...'
                        : 'Wajah terverifikasi asli. Tekan tombol di bawah jika perlu menyimpan ulang.'
                      : livenessStep === 1
                        ? 'Posisikan wajah tepat di tengah oval menghadap lurus ke kamera.'
                        : livenessStep === 2
                          ? 'Tolehkan wajah Anda ke samping (kiri atau kanan) sampai jarum di gauge bergerak ke area amber.'
                          : 'Tatap kamera dan berikan senyuman alami Anda.'}
                </span>

                {statusMessage && (
                  <span className={`font-label-sm text-[11px] font-semibold leading-snug ${
                    statusMessage.startsWith('Gagal') || statusMessage.startsWith('Kualitas')
                      ? 'text-status-danger-text'
                      : 'text-primary'
                  }`}>
                    {statusMessage}
                  </span>
                )}

                {/* Indikator kemiringan kepala: bantu pengguna pada langkah "hadap samping". */}
                {cameraStage === 'ready' && !modelLoading && !livenessPassed && livenessStep <= 2 && (
                  <div className="w-full max-w-[320px] mx-auto">
                    <PoseGauge pose={poseInfo} aktif />
                  </div>
                )}

                {/* Indikator ekspresi senyuman: bantu pengguna pada langkah "tersenyum". */}
                {cameraStage === 'ready' && !modelLoading && !livenessPassed && livenessStep === 3 && (
                  <SmileIndicator smile={smileInfo} siap={Boolean(smileInfo?.siap)} />
                )}

                {/* Tombol mulai ulang verification */}
                {cameraStage === 'ready' && !modelLoading && !livenessPassed && livenessStep > 1 && (
                  <button
                    type="button"
                    onClick={ulangiVerifikasi}
                    className="self-center px-3 py-2 rounded-xl border border-border bg-card font-label-sm text-[11px] font-semibold text-foreground hover:text-primary hover:border-primary/40 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    Ulangi dari awal
                  </button>
                )}
              </div>

              {/* Tombol Aksi */}
              <div className="w-full flex flex-col gap-2 mt-2">
                <button
                  type="button"
                  onClick={ambilDanDaftarkan}
                  disabled={
                    processing ||
                    cameraStage !== 'ready' ||
                    modelLoading ||
                    (!stream && !localStream && !cameraAktif) ||
                    !livenessPassed
                  }
                  className={`sp-btn w-full py-3.5 text-white font-headline-sm text-sm rounded-full flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99] transition-all cursor-pointer ${
                    livenessPassed
                      ? 'bg-status-success hover:bg-status-success'
                      : 'bg-[var(--sp-min-navy)] hover:opacity-95'
                  }`}
                >
                  <Icon name={processing ? 'progress_activity' : livenessPassed ? 'task_alt' : 'camera_alt'} className={`text-[18px] ${processing ? 'animate-spin' : ''}`} />
                  <span>
                    {!livenessPassed
                      ? cameraStage === 'focusing'
                        ? 'Sedang Memfokuskan...'
                        : `Selesaikan Langkah ${livenessStep}/3 Terlebih Dahulu`
                      : processing
                        ? 'Mendaftarkan Wajah...'
                        : 'Ambil & Daftarkan Wajah (3/3 Selesai)'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

