import Icon from '../Icon.jsx'
import QRCodeSvg from '../cards/QRCodeSvg.jsx'

function CornerBrackets({ tone = 'border-white/75' }) {
  const corner = `w-5 h-5 ${tone}`
  return (
    <div className="absolute inset-4 pointer-events-none flex flex-col justify-between">
      <div className="flex justify-between w-full">
        <div className={`${corner} border-t-2 border-l-2 rounded-tl-md`} />
        <div className={`${corner} border-t-2 border-r-2 rounded-tr-md`} />
      </div>
      <div className="flex justify-between w-full">
        <div className={`${corner} border-b-2 border-l-2 rounded-bl-md`} />
        <div className={`${corner} border-b-2 border-r-2 rounded-br-md`} />
      </div>
    </div>
  )
}

function ScanLine({ vertical = false }) {
  return (
    <div
      className={`absolute bg-gradient-to-r from-transparent via-white/70 to-transparent animate-sp-sweep ${
        vertical ? 'inset-y-0 left-0 w-0.5 h-full' : 'inset-x-0 top-0 h-0.5 w-full'
      }`}
      style={{ animationDuration: '2.8s' }}
    />
  )
}

function CameraLayer({ videoRef, cameraAktif, children, rounded = 'rounded-[20px]', mirrored = false }) {
  return (
    <div className={`relative w-full h-full overflow-hidden bg-[#0f172a] ${rounded} flex items-center justify-center`}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
          mirrored ? '-scale-x-100 ' : ''
        }${cameraAktif ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />
      {children}
    </div>
  )
}

function FaceFrame({ videoRef, cameraAktif, facing = 'user', initials, captured, faceStatus = 'idle', faceDetected = false, faceConfidence, focusing = false }) {
  const isMismatch = faceStatus === 'mismatched'
  const isMatch = faceStatus === 'matched' || captured

  return (
    <div
      className={`relative w-full max-w-[340px] aspect-[20/21] rounded-[24px] p-1.5 mb-2 bg-[var(--sp-min-muted)] dark:bg-slate-800 border transition-all duration-300 flex items-center justify-center ${
        focusing
          ? 'border-status-warning-border ring-2 ring-status-warning/25'
          : isMismatch
            ? 'border-status-danger ring-2 ring-status-danger/30'
            : isMatch
              ? 'border-status-success ring-2 ring-status-success/30'
              : faceDetected
                ? 'border-status-success-border ring-2 ring-status-success/20'
                : 'border-[var(--sp-min-line)]'
      }`}
    >
      <CameraLayer videoRef={videoRef} cameraAktif={cameraAktif} rounded="rounded-[20px]" mirrored={facing === 'user'}>
        <span className="relative font-display-lg text-display-lg text-white/20 tracking-widest">{initials}</span>

        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <svg
            className={`w-[58%] h-[72%] max-w-[200px] max-h-[250px] transition-colors duration-300 ${
              isMismatch
                ? 'text-status-danger-bright'
                : isMatch
                  ? 'text-emerald-300'
                  : faceDetected
                    ? 'text-emerald-300'
                    : 'text-white/65'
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
              strokeWidth="1.6"
            />
            <path d="M14 125 C14 96 32 88 50 88 C68 88 86 96 86 125" opacity="0.55" strokeWidth="1.6" />
          </svg>
        </div>

        <CornerBrackets tone={focusing ? 'border-amber-300/80' : isMismatch ? 'border-rose-300/80' : isMatch ? 'border-emerald-300/80' : 'border-white/60'} />
        <ScanLine />
        {isMatch && <div className="absolute inset-0 bg-status-success/20 animate-sp-fade" />}
        {isMismatch && <div className="absolute inset-0 bg-status-danger/25 animate-pulse" />}
      </CameraLayer>

      {focusing && !isMatch && !isMismatch && (
        <span className="absolute -bottom-3 inset-x-0 mx-auto w-fit px-3 py-1 rounded-full bg-status-warning text-white font-label-sm text-[11px] font-semibold shadow-sm flex items-center gap-1.5 z-10">
          <Icon name="center_focus_strong" className="text-[13px] animate-spin" />
          Memfokuskan…
        </span>
      )}
      {!focusing && isMismatch && (
        <span className="absolute -bottom-3 inset-x-0 mx-auto w-fit px-3 py-1 rounded-full bg-status-danger text-white font-label-sm text-[11px] font-semibold shadow-sm flex items-center gap-1 z-10">
          <Icon name="block" className="text-[13px]" />
          Akses Ditolak
        </span>
      )}
      {!focusing && isMatch && !isMismatch && (
        <span className="absolute -bottom-3 inset-x-0 mx-auto w-fit px-3 py-1 rounded-full bg-status-success text-white font-label-sm text-[11px] font-semibold shadow-sm flex items-center gap-1 z-10">
          <Icon name="verified" className="text-[13px]" />
          Wajah Cocok {faceConfidence ? `(${faceConfidence}%)` : ''}
        </span>
      )}
      {!focusing && !isMatch && !isMismatch && faceDetected && (
        <span className="absolute -bottom-3 inset-x-0 mx-auto w-fit px-3 py-1 rounded-full bg-[var(--sp-min-navy)] text-white font-label-sm text-[11px] font-semibold shadow-sm flex items-center gap-1 z-10 border border-white/20">
          <Icon name="face" className="text-[13px]" />
          Wajah Terdeteksi
        </span>
      )}
    </div>
  )
}

function BarcodeFrame({ videoRef, cameraAktif, qrValue, qrTerbaca, captured }) {
  return (
    <div className="relative w-full max-w-[340px] aspect-square rounded-[24px] p-1.5 bg-[var(--sp-min-muted)] dark:bg-slate-800 border border-[var(--sp-min-line)] flex items-center justify-center overflow-hidden">
      <CameraLayer videoRef={videoRef} cameraAktif={cameraAktif} rounded="rounded-[20px]">
        {!cameraAktif && (
          <div className="relative w-36 h-36 rounded-2xl bg-white sp-preserve-white p-3 flex items-center justify-center">
            <QRCodeSvg value={qrValue} className="h-full w-full text-[#0f172a]" title="QR Code kartu ID" />
          </div>
        )}
        <CornerBrackets />
        <ScanLine vertical />
        {captured && <div className="absolute inset-0 bg-status-success/20 animate-sp-fade" />}
      </CameraLayer>
      {qrTerbaca && (
        <span className="absolute bottom-3 inset-x-0 mx-auto w-fit px-3 py-1 rounded-full bg-status-success text-white font-label-sm text-[11px] font-semibold">
          QR terbaca
        </span>
      )}
    </div>
  )
}

function ScanFrame({
  mode,
  facing,
  onGantiKamera,
  videoRef,
  cameraAktif,
  cameraStatus,
  cameraError,
  supportsDetector,
  initials,
  qrValue,
  qrTerbaca,
  captured,
  verifying = false,
  faceStatus = 'idle',
  faceDetected = false,
  faceConfidence,
  focusing = false,
}) {
  const labelKamera = facing === 'user' ? 'Kamera depan' : 'Kamera belakang'
  const hint =
    mode === 'barcode'
      ? `Arahkan QR Code kartu ID ke bingkai (${labelKamera.toLowerCase()})`
      : `Posisikan wajah di tengah bingkai (${labelKamera.toLowerCase()})`

  return (
    <section className="sp-card p-4 flex flex-col items-center text-center gap-3.5 relative overflow-hidden">
      <div className="w-full flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-sp-ink dark:text-slate-200 font-label-sm text-[11px] font-semibold">
          <span className={`w-1.5 h-1.5 rounded-full ${cameraAktif ? 'bg-status-success' : 'bg-status-warning'}`} />
          <span>{cameraAktif ? (focusing ? 'Memfokuskan Kamera' : 'Sensor Siap') : cameraStatus === 'meminta' ? 'Menyiapkan Kamera' : 'Mode Tampilan'}</span>
        </div>
        <button
          type="button"
          onClick={onGantiKamera}
          aria-label="Ganti kamera"
          aria-pressed={facing !== 'user'}
          className="sp-press w-10 h-10 rounded-[12px] bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] flex items-center justify-center text-sp-ink dark:text-slate-200 transition-colors"
        >
          <Icon name="cameraswitch" className="text-[18px]" />
        </button>
      </div>

      {mode === 'barcode' ? (
        <BarcodeFrame
          videoRef={videoRef}
          cameraAktif={cameraAktif}
          qrValue={qrValue}
          qrTerbaca={qrTerbaca}
          captured={captured}
        />
      ) : (
        <FaceFrame
          videoRef={videoRef}
          cameraAktif={cameraAktif}
          facing={facing}
          initials={initials}
          captured={captured}
          faceStatus={faceStatus}
          faceDetected={faceDetected}
          faceConfidence={faceConfidence}
          focusing={focusing}
        />
      )}

      {verifying && (
        <div className="w-full flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-[11px] text-sp-ink dark:text-slate-200 font-semibold flex items-center gap-1.5">
              <Icon name="progress_activity" className="text-[14px] animate-spin" />
              {mode === 'barcode' ? 'Membaca QR kartu ID' : 'Mencocokkan biometrik'}
            </span>
            <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">jangan geser halaman</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--sp-min-muted)] overflow-hidden">
            <div className="h-full w-0 rounded-full bg-[var(--sp-min-navy)] dark:bg-primary animate-sp-fill" />
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-body-sm text-[12px] leading-snug">
        <Icon name={mode === 'barcode' ? 'qr_code_scanner' : 'visibility'} className="text-[15px] text-sp-ink dark:text-slate-300 shrink-0" />
        <span>{hint}</span>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <span className="px-2.5 py-1 rounded-full bg-[var(--sp-min-muted)] text-slate-600 dark:text-slate-300 font-label-sm text-[11px] flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full ${cameraAktif ? 'bg-status-success' : 'bg-status-warning'}`} />
          {labelKamera}
        </span>
        {mode === 'barcode' && (
          <span className="px-2.5 py-1 rounded-full bg-[var(--sp-min-muted)] text-slate-600 dark:text-slate-300 font-label-sm text-[11px] flex items-center gap-1">
            <Icon name="qr_code_scanner" className="text-[13px]" />
            {supportsDetector ? 'Pembaca QR aktif' : 'Pembaca QR simulasi'}
          </span>
        )}
        {mode === 'face' && (
          <span className="px-2.5 py-1 rounded-full bg-[var(--sp-min-muted)] text-slate-600 dark:text-slate-300 font-label-sm text-[11px] flex items-center gap-1">
            <Icon name="face" className="text-[13px]" />
            Face Recognition
          </span>
        )}
      </div>

      {mode === 'barcode' && (
        <p className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
          {supportsDetector
            ? 'Pembacaan QR otomatis dari kamera perangkat.'
            : 'Peramban ini belum mendukung pembacaan QR otomatis — pindai dilakukan lewat simulator kartu.'}
        </p>
      )}

      {!cameraAktif && cameraError && (
        <p className="font-label-sm text-[11px] text-status-warning-text leading-snug">Kamera: {cameraError}</p>
      )}
    </section>
  )
}

export default ScanFrame
