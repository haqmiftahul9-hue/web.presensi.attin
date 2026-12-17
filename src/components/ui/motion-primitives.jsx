import { ensureWindowMotionCompat } from '../../utils/motionCompat.js'
import React, { useEffect, useRef, useState } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion'

ensureWindowMotionCompat()

export const SP_EASE_OUT = [0.23, 1, 0.32, 1]
export const SP_EASE_IN_OUT = [0.77, 0, 0.175, 1]
export const SP_EASE_DRAWER = [0.32, 0.72, 0, 1]
export const SP_SPRING_SNAPPY = { type: 'spring', duration: 0.32, bounce: 0 }
export const SP_SPRING_TAB = { type: 'spring', duration: 0.38, bounce: 0 }
export const SP_SPRING_SHEET = { type: 'spring', duration: 0.42, bounce: 0 }

/**
 * Mengukur ukuran konten dalam menggunakan ResizeObserver secara aman terhadap SSR.
 */
export function useMeasureHeight() {
  const [node, setNode] = useState(null)
  const [height, setHeight] = useState(0)

  useEffect(() => {
    if (!node) return undefined
    const update = () => {
      setHeight(node.offsetHeight || 0)
    }
    update()

    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])

  return [setNode, height]
}

/**
 * Outlet halaman Portal Desktop (Superadmin / Admin / Kepsek / Petugas)
 * dengan AnimatePresence mode="popLayout" yang cepat, interruptible,
 * dan menghormati prefers-reduced-motion.
 */
export function AnimatedPageOutlet({ className = '' }) {
  const location = useLocation()
  const outlet = useOutlet()
  const reduce = useReducedMotion()

  return (
    <div className={`relative w-full ${className}`}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={location.pathname}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
          transition={{
            duration: reduce ? 0.14 : 0.2,
            ease: SP_EASE_OUT,
          }}
          className="w-full"
        >
          {outlet}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

const MOBILE_TAB_ORDER = [
  '/mobile/home',
  '/mobile/riwayat',
  '/mobile/presensi',
  '/mobile/izin-cuti',
  '/mobile/profil',
]

function resolveMobileDirection(prevPath, nextPath) {
  if (!prevPath || prevPath === nextPath) return 0
  const prevIdx = MOBILE_TAB_ORDER.indexOf(prevPath)
  const nextIdx = MOBILE_TAB_ORDER.indexOf(nextPath)

  // Kedua rute merupakan tab utama Bottom Nav -> geser kiri/kanan sesuai indeks
  if (prevIdx !== -1 && nextIdx !== -1) {
    return nextIdx > prevIdx ? 1 : -1
  }
  // Masuk ke sub-halaman dari tab utama -> push dari kanan
  if (prevIdx !== -1 && nextIdx === -1) return 1
  // Kembali ke tab utama dari sub-halaman -> pop dari kiri
  if (prevIdx === -1 && nextIdx !== -1) return -1

  // Antar sub-halaman -> cek kedalaman path
  const prevDepth = prevPath.split('/').filter(Boolean).length
  const nextDepth = nextPath.split('/').filter(Boolean).length
  if (nextDepth !== prevDepth) return nextDepth > prevDepth ? 1 : -1
  return 1
}

const mobilePageVariants = {
  enter: ({ dir, reduce }) => {
    if (reduce || dir === 0) return { opacity: 0 }
    return { opacity: 0, x: dir > 0 ? 18 : -18 }
  },
  center: {
    opacity: 1,
    x: 0,
  },
  exit: ({ dir, reduce }) => {
    if (reduce || dir === 0) return { opacity: 0 }
    return { opacity: 0, x: dir > 0 ? -14 : 14 }
  },
}

/**
 * Outlet halaman Mobile dengan Directional Navigation Transition dan
 * reset `transform: none` setelah selesai agar containing block `.sp-mobile-column`
 * tetap utuh untuk bottom sheet absolut.
 */
export function MobileDirectionalOutlet({ className = '' }) {
  const location = useLocation()
  const outlet = useOutlet()
  const reduce = useReducedMotion()
  const prevPathRef = useRef(location.pathname)
  const [direction, setDirection] = useState(0)
  const activeContainerRef = useRef(null)

  useEffect(() => {
    const prev = prevPathRef.current
    if (prev !== location.pathname) {
      setDirection(resolveMobileDirection(prev, location.pathname))
      prevPathRef.current = location.pathname
    }
  }, [location.pathname])

  const dir = resolveMobileDirection(prevPathRef.current, location.pathname) || direction

  return (
    <div className={`relative w-full ${className}`}>
      <AnimatePresence initial={false} mode="popLayout" custom={{ dir, reduce }}>
        <motion.div
          key={location.pathname}
          ref={activeContainerRef}
          custom={{ dir, reduce }}
          variants={mobilePageVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{
            duration: reduce ? 0.14 : 0.22,
            ease: SP_EASE_OUT,
          }}
          onAnimationComplete={(definition) => {
            if (definition === 'center' && activeContainerRef.current) {
              activeContainerRef.current.style.transform = 'none'
            }
          }}
          className="w-full"
        >
          {outlet}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

/**
 * Akordion / kontainer konten dinamis dengan tinggi terukur ResizeObserver.
 */
export function AnimatedCollapse({ open, children, className = '' }) {
  const [measureRef, height] = useMeasureHeight()
  const reduce = useReducedMotion()

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={{ height: height || 'auto', opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={{
            duration: reduce ? 0.12 : 0.24,
            ease: SP_EASE_OUT,
          }}
          style={{ overflow: 'hidden' }}
          className={className}
        >
          <div ref={measureRef}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Angka KPI dengan transisi cross-fade vertikal halus (4px) saat nilai berubah.
 */
export function AnimatedNumber({ value, className = '' }) {
  const reduce = useReducedMotion()
  const displayValue = value ?? '-'

  return (
    <span className={`inline-flex overflow-hidden align-baseline tabular-nums ${className}`}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={String(displayValue)}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: SP_EASE_OUT }}
          className="inline-block"
        >
          {displayValue}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

/**
 * Pembungkus Modal / Dialog terpusat (scale 0.98 -> 1 masuk, 1 -> 0.99 keluar).
 */
export function AnimatedModalShell({
  open,
  onClose,
  children,
  backdropClassName = 'bg-black/60 backdrop-blur-xs',
  containerClassName = 'fixed inset-0 z-[100] flex items-center justify-center p-4',
  panelClassName = '',
  ariaLabelledBy,
}) {
  const reduce = useReducedMotion()

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: SP_EASE_OUT }}
          className={`${containerClassName} ${backdropClassName}`}
          onClick={onClose}
          role="presentation"
        >
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.99, y: 4 }}
            transition={{ duration: reduce ? 0.12 : 0.22, ease: SP_EASE_OUT }}
            className={panelClassName}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby={ariaLabelledBy}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Popover origin-aware (scale dari 0.96 -> 1) dengan AnimatePresence.
 */
export function AnimatedPopover({
  open,
  children,
  origin = 'top center',
  offsetY = 6,
  className = '',
  role = 'menu',
  ariaLabel,
}) {
  const reduce = useReducedMotion()

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role={role}
          aria-label={ariaLabel}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: offsetY }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: offsetY * 0.5 }}
          transition={{ duration: reduce ? 0.1 : 0.18, ease: SP_EASE_OUT }}
          style={{ transformOrigin: origin }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Kartu interaktif dengan tilt 3D berbasis spring hanya untuk pointer presisi (mouse).
 */
export function Interactive3DCard({ children, className = '', maxTilt = 6 }) {
  const reduce = useReducedMotion()
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)

  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [maxTilt, -maxTilt]), {
    stiffness: 220,
    damping: 22,
  })
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-maxTilt, maxTilt]), {
    stiffness: 220,
    damping: 22,
  })

  const canHover =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches

  const handlePointerMove = (e) => {
    if (reduce || !canHover || e.pointerType === 'touch') return
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    mouseX.set((e.clientX - rect.left) / rect.width - 0.5)
    mouseY.set((e.clientY - rect.top) / rect.height - 0.5)
  }

  const handlePointerLeave = () => {
    mouseX.set(0)
    mouseY.set(0)
  }

  return (
    <motion.div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={
        reduce || !canHover
          ? undefined
          : {
              rotateX,
              rotateY,
              transformPerspective: 900,
              transformStyle: 'preserve-3d',
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  )
}
