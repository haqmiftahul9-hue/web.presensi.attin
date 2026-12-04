import { useEffect, useRef, useState } from 'react'

/**
 * Overlay splash screen untuk transisi masuk (mis. setelah login berhasil).
 * Memakai gaya .sp-app-splash* dari index.html agar identik dengan pre-React
 * boot splash: animasi singkat (~1,1 detik total), compositor-only, dan
 * menghormati prefers-reduced-motion.
 */
export default function AppSplash({ show, onDone, duration = 820 }) {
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
    const holdMs = reduced ? 160 : duration
    const leaveMs = reduced ? 160 : 290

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
      aria-label="Memuat SIMPEG"
    >
      <div className="sp-splash-logo-wrap">
        <div className="sp-splash-ring" aria-hidden="true" />
        <div className="sp-splash-logo-card">
          <img
            src="/icons/icon-192.png"
            alt="SIMPEG"
            width={84}
            height={84}
            decoding="sync"
            className="sp-splash-logo"
          />
          <div className="sp-splash-sheen" aria-hidden="true" />
        </div>
      </div>
      <div className="sp-splash-text">
        <div className="sp-splash-title">SIMPEG</div>
        <div className="sp-splash-sub">Sistem Informasi Kepegawaian &amp; Presensi</div>
      </div>
      <div className="sp-splash-bar" aria-hidden="true">
        <div className="sp-splash-bar-fill" />
      </div>
    </div>
  )
}
