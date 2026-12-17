import { flushSync } from 'react-dom'

/**
 * Periksa apakah pengguna memilih mengurangi animasi.
 */
export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Nonaktifkan sementara seluruh transisi CSS saat pergantian tema tanpa View Transition
 * agar warna latar/teks tidak "luntur" (color smearing).
 */
export function suppressThemeTransitions() {
  if (typeof document === 'undefined' || !document.head || !document.body) return
  const style = document.createElement('style')
  style.setAttribute('data-sp-theme-suppress', '1')
  style.appendChild(
    document.createTextNode('*,*::before,*::after{transition:none !important}'),
  )
  document.head.appendChild(style)
  // Force synchronous style flush agar tema baru langsung commit tanpa transisi warna
  void document.body.offsetHeight
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => style.remove())
    })
  } else {
    style.remove()
  }
}

/**
 * Jalankan pembaruan DOM di dalam Same-Document View Transition API secara aman,
 * lengkap dengan fallback ke pembaruan langsung untuk browser lama/SSR,
 * serta programmatic focus routing bila focusTargetSelector diberikan.
 *
 * @param {Function} updateCallback
 * @param {Object} [options]
 * @param {string[]} [options.types] - Mis. ['forward'], ['backward'], ['theme-toggle']
 * @param {string|null} [options.focusTargetSelector] - Selector elemen fokus setelah transisi selesai
 * @param {boolean} [options.useFlushSync=true]
 */
export function startSafeViewTransition(
  updateCallback,
  { types = [], focusTargetSelector = null, useFlushSync = true } = {},
) {
  const runUpdate = () => {
    if (useFlushSync) {
      flushSync(() => {
        updateCallback?.()
      })
    } else {
      updateCallback?.()
    }
  }

  const routeFocus = () => {
    if (!focusTargetSelector || typeof document === 'undefined') return
    const target = document.querySelector(focusTargetSelector)
    if (target && typeof target.focus === 'function') {
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1')
      }
      target.focus({ preventScroll: true })
    }
  }

  if (
    typeof document === 'undefined' ||
    typeof document.startViewTransition !== 'function' ||
    prefersReducedMotion()
  ) {
    runUpdate()
    routeFocus()
    return null
  }

  try {
    const hasTypes = Array.isArray(types) && types.length > 0
    const transition = hasTypes
      ? document.startViewTransition({
          update: runUpdate,
          types,
        })
      : document.startViewTransition(runUpdate)

    if (transition?.finished && typeof transition.finished.finally === 'function') {
      transition.finished.finally(() => {
        routeFocus()
      })
    }
    return transition
  } catch {
    // Fallback untuk browser dengan startViewTransition versi awal yang belum mendukung object { update, types }
    try {
      const transition = document.startViewTransition(runUpdate)
      if (transition?.finished && typeof transition.finished.finally === 'function') {
        transition.finished.finally(() => {
          routeFocus()
        })
      }
      return transition
    } catch {
      runUpdate()
      routeFocus()
      return null
    }
  }
}
