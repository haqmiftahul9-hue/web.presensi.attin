/**
 * Memastikan mock `window` minimal pada lingkungan pengujian Node/SSR memiliki
 * stub `addEventListener`, `removeEventListener`, dan `matchMedia` agar
 * Framer Motion `ProjectionNode` dan `useReducedMotion` tidak melempar TypeError.
 */
export function ensureWindowMotionCompat() {
  if (typeof window === 'undefined') return
  if (typeof window.addEventListener !== 'function') {
    window.addEventListener = () => {}
  }
  if (typeof window.removeEventListener !== 'function') {
    window.removeEventListener = () => {}
  }
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    })
  }
}

ensureWindowMotionCompat()
