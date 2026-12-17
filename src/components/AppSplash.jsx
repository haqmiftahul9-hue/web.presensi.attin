import { useEffect, useRef, useState } from 'react'

/**
 * Overlay splash screen opsional yang memakai gaya .sp-app-splash* dari index.html.
 * Disediakan agar konsisten dengan pre-React boot splash bila sewaktu-waktu dipanggil.
 */
export default function AppSplash({ show, onDone, duration = 680 }) {
  const [visible, setVisible] = useState(show)
  const [leaving, setLeaving] = useState(false)
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const holdMs = reduced ? 140 : duration
    const leaveMs = reduced ? 160 : 280

    let holdTimer
    let leaveTimer

    if (!show) {
      if (!visibleRef.current) return undefined
      setLeaving(true)
      leaveTimer = setTimeout(() => {
        setVisible(false)
        onDoneRef.current?.()
      }, leaveMs)
      return () => clearTimeout(leaveTimer)
    }

    setVisible(true)
    setLeaving(false)
    holdTimer = setTimeout(() => {
      setLeaving(true)
      leaveTimer = setTimeout(() => {
        setVisible(false)
        onDoneRef.current?.()
      }, leaveMs)
    }, holdMs)

    return () => {
      clearTimeout(holdTimer)
      clearTimeout(leaveTimer)
    }
  }, [show, duration])

  if (!visible) return null

  return (
    <div
      className={`sp-app-splash ${leaving ? 'sp-app-splash-leave' : ''}`}
      role="status"
      aria-label="Memuat Attin Smartschool System"
    >
      <div className="sp-splash-logo-wrap">
        <div className="sp-splash-aura" aria-hidden="true" />
        <div className="sp-splash-ring" aria-hidden="true" />
        <div className="sp-splash-logo-card">
          <img
            src="/icons/icon-192.png"
            alt="Attin Smartschool System"
            width={84}
            height={84}
            decoding="sync"
            className="sp-splash-logo"
          />
          <div className="sp-splash-sheen" aria-hidden="true" />
        </div>
      </div>
      <div className="sp-splash-text">
        <div className="sp-splash-title">Attin Smartschool System</div>
        <div className="sp-splash-sub">Sistem Informasi Kepegawaian &amp; Presensi</div>
      </div>
    </div>
  )
}
