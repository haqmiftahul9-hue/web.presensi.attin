import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { startSafeViewTransition, suppressThemeTransitions } from '../utils/viewTransition.js'

const ThemeContext = createContext({
  theme: 'light',
  isDark: false,
  toggleTheme: () => {},
  setTheme: () => {},
})

const STORAGE_THEME_KEY = 'simpres.theme'
const STORAGE_LEGACY_KEY = 'simpres.darkMode'

function getInitialTheme() {
  if (typeof window === 'undefined') return 'light'
  try {
    const savedTheme = localStorage.getItem(STORAGE_THEME_KEY)
    if (savedTheme === 'dark' || savedTheme === 'light') return savedTheme

    const legacy = localStorage.getItem(STORAGE_LEGACY_KEY)
    if (legacy === '1') return 'dark'
    if (legacy === '0') return 'light'

    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark'
    }
  } catch (err) {
    console.error('Failed to read theme preference:', err)
  }
  return 'light'
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(getInitialTheme)

  const isDark = theme === 'dark'

  const applyThemeToDOM = useCallback((currentTheme) => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    if (currentTheme === 'dark') {
      root.classList.add('dark')
      root.classList.remove('light')
      root.style.colorScheme = 'dark'
    } else {
      root.classList.remove('dark')
      root.classList.add('light')
      root.style.colorScheme = 'light'
    }

    const metaColorScheme = document.querySelector('meta[name="color-scheme"]')
    if (metaColorScheme) {
      let hasManual = false
      try {
        const s = localStorage.getItem(STORAGE_THEME_KEY)
        hasManual = s === 'dark' || s === 'light'
      } catch {
        hasManual = false
      }
      metaColorScheme.setAttribute('content', hasManual ? currentTheme : 'light dark')
    }

    // Perbarui meta theme-color untuk mobile browser
    const metaThemeColor = document.querySelector('meta[name="theme-color"]')
    if (metaThemeColor) {
      const primaryColor = getComputedStyle(root).getPropertyValue('--primary-solid').trim() || '#101f6a'
      metaThemeColor.setAttribute('content', currentTheme === 'dark' ? '#090c12' : primaryColor)
    }
  }, [])

  const setTheme = useCallback((newTheme) => {
    const resolvedTheme = typeof newTheme === 'function' ? newTheme(theme) : newTheme
    const commitTheme = () => {
      setThemeState(resolvedTheme)
      try {
        localStorage.setItem(STORAGE_THEME_KEY, resolvedTheme)
        localStorage.setItem(STORAGE_LEGACY_KEY, resolvedTheme === 'dark' ? '1' : '0')
      } catch (err) {
        console.error('Failed to save theme preference:', err)
      }
      applyThemeToDOM(resolvedTheme)
    }

    const vt = startSafeViewTransition(commitTheme, { types: ['theme-toggle'] })
    if (!vt) {
      suppressThemeTransitions()
      commitTheme()
    }
  }, [theme, applyThemeToDOM])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [setTheme])

  // Terapkan saat inisialisasi
  useEffect(() => {
    applyThemeToDOM(theme)
  }, [theme, applyThemeToDOM])

  // Dengarkan perubahan preferensi OS bila pengguna belum menyimpan pilihan manual
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleOsChange = (e) => {
      try {
        const saved = localStorage.getItem(STORAGE_THEME_KEY)
        const legacy = localStorage.getItem(STORAGE_LEGACY_KEY)
        if (saved === 'dark' || saved === 'light' || legacy === '1' || legacy === '0') return
      } catch {
        // ignore storage error
      }
      const next = e.matches ? 'dark' : 'light'
      suppressThemeTransitions()
      setThemeState(next)
      applyThemeToDOM(next)
    }
    mediaQuery.addEventListener?.('change', handleOsChange)
    return () => mediaQuery.removeEventListener?.('change', handleOsChange)
  }, [applyThemeToDOM])

  // Dengarkan perubahan antartab (storage event)
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === STORAGE_THEME_KEY && e.newValue) {
        setThemeState(e.newValue)
        applyThemeToDOM(e.newValue)
      } else if (e.key === STORAGE_LEGACY_KEY && e.newValue) {
        const next = e.newValue === '1' ? 'dark' : 'light'
        setThemeState(next)
        applyThemeToDOM(next)
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [applyThemeToDOM])

  return (
    <ThemeContext.Provider value={{ theme, isDark, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}

export default ThemeContext
