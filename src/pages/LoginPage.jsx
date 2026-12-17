import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useAnimation, useReducedMotion } from 'framer-motion'
import toast from 'react-hot-toast'
import { ThemeToggle } from '../components/ui/ThemeToggle.jsx'
import { AppearanceSettings } from '../components/ui/AppearanceSettings.jsx'
import { AnimatedCollapse, SP_EASE_OUT } from '../components/ui/motion-primitives.jsx'
import { startSafeViewTransition } from '../utils/viewTransition.js'
import { checkServerLoginLockout } from '../services/authService.js'
import {
  useSimPres,
  performLogin,
  selectIsAuthenticating,
  selectAuthError,
  selectAuthErrorCode,
  AUTH_ERROR_CODES,
  AUTH_ERRORS,
} from '../store/simPresStore.jsx'

/* ============================================================================
   Attin Smartschool System Login — Desktop 2-Panel & Mobile Reference 2 Architecture
   ============================================================================
   1. Desktop (lg+): Tetap mempertahankan desain dua panel kurva organik,
      showcase terminal biometrik presisi di sisi kiri putih, dan form login
      navy di sisi kanan tanpa ada garis yang bertabrakan.
   2. Mobile (< lg): Mengadaptasi penuh UI/UX kartu "referensi halaman login 2.jpg":
      - Header banner atas dengan lengkungan organik bernuansa warna Attin Smartschool System
        (Royal Navy var(--primary)) memuat logo resmi dan judul.
      - Kartu putih rounded-t-[32px] yang bertumpuk (-mt-4) memuat kolom input
        bergaya soft pill (#F3F5FC), tombol pill rounded-full solid var(--primary),
        serta atribusi developer di bagian bawah.
   3. Bebas AI Slop, tipografi presisi, ramah jempol (min-h 48px, text-base iOS).
   4. Business logic auth, lockout 5 menit, dan session store utuh 100%.
   ============================================================================ */

/* -------------------------------------------------------------------------- */
/*  CONTROLLER — Auth & Lockout Logic (UTUH 100%)                             */
/* -------------------------------------------------------------------------- */
function useLoginController() {
  const { state, dispatch } = useSimPres()
  const navigate = useNavigate()
  const location = useLocation()

  const isAuthenticating = selectIsAuthenticating(state)
  const authError = selectAuthError(state)
  const authErrorCode = selectAuthErrorCode(state)

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginAttempts, setLoginAttempts] = useState(() => {
    try {
      const raw = localStorage.getItem('simpres.loginAttempts')
      return raw ? JSON.parse(raw) : { count: 0, lockedUntil: 0 }
    } catch {
      return { count: 0, lockedUntil: 0 }
    }
  })
  const [lockRemaining, setLockRemaining] = useState(0)

  useEffect(() => {
    const tick = () => {
      const now = Date.now()
      if (loginAttempts.lockedUntil > now) {
        setLockRemaining(Math.ceil((loginAttempts.lockedUntil - now) / 1000))
      } else {
        setLockRemaining(0)
        if (loginAttempts.lockedUntil && loginAttempts.lockedUntil <= now && loginAttempts.count >= 5) {
          const next = { count: 0, lockedUntil: 0 }
          setLoginAttempts(next)
          try { localStorage.setItem('simpres.loginAttempts', JSON.stringify(next)) } catch { /* ignore */ }
        }
      }
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [loginAttempts])

  const [remember, setRemember] = useState(true)
  const [fieldErrors, setFieldErrors] = useState({})
  const [forgotMsg, setForgotMsg] = useState(false)
  const [isNavigating, setIsNavigating] = useState(false)
  const [shakeCount, setShakeCount] = useState(0)

  const triggerShake = () => setShakeCount((c) => c + 1)

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isAuthenticating || isNavigating) return
    if (lockRemaining > 0) {
      triggerShake()
      toast.error(`Akun terkunci. Coba lagi dalam ${lockRemaining} detik.`)
      return
    }

    const errors = {}
    if (!identifier.trim()) errors.identifier = AUTH_ERRORS.EMPTY_IDENTIFIER
    if (!password) errors.password = AUTH_ERRORS.EMPTY_PASSWORD
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      triggerShake()
      return
    }

    const srvLock = await checkServerLoginLockout(identifier)
    if (srvLock.locked) {
      const lockedUntil = Date.now() + Math.max(1, srvLock.remainingSeconds) * 1000
      const next = { count: Math.max(5, srvLock.failedCount || 5), lockedUntil }
      setLoginAttempts(next)
      try { localStorage.setItem('simpres.loginAttempts', JSON.stringify(next)) } catch { /* ignore */ }
      triggerShake()
      toast.error(`Akun terkunci oleh server. Coba lagi dalam ${srvLock.remainingSeconds} detik.`)
      return
    }

    const result = await performLogin({
      state,
      dispatch,
      identifier,
      password,
      remember,
      requestedPath: location.state?.from?.pathname,
    })

    if (result.ok) {
      const next = { count: 0, lockedUntil: 0 }
      setLoginAttempts(next)
      try { localStorage.setItem('simpres.loginAttempts', JSON.stringify(next)) } catch { /* ignore */ }
      setIsNavigating(true)
      toast.success('Login berhasil')
      startSafeViewTransition(() => {
        navigate(result.path, { replace: true })
      }, { types: ['forward'], useFlushSync: false })
    } else if (result.locked) {
      const waitMs = Math.max(60, Number(result.remainingSeconds || 300)) * 1000
      const next = { count: 5, lockedUntil: Date.now() + waitMs }
      setLoginAttempts(next)
      try { localStorage.setItem('simpres.loginAttempts', JSON.stringify(next)) } catch { /* ignore */ }
      triggerShake()
      toast.error(result.error || 'Terlalu banyak percobaan. Akun terkunci 5 menit.')
    } else {
      const count = (loginAttempts.count || 0) + 1
      const lockedUntil = count >= 5 ? Date.now() + 5 * 60 * 1000 : 0
      const next = { count, lockedUntil }
      setLoginAttempts(next)
      try { localStorage.setItem('simpres.loginAttempts', JSON.stringify(next)) } catch { /* ignore */ }
      triggerShake()
      if (lockedUntil) toast.error('Terlalu banyak percobaan. Akun terkunci 5 menit.')
    }
  }

  const clearFieldError = (field) => {
    if (fieldErrors[field]) setFieldErrors((prev) => ({ ...prev, [field]: '' }))
  }

  return {
    isAuthenticating,
    authError,
    authErrorCode,
    identifier,
    setIdentifier,
    password,
    setPassword,
    showPassword,
    toggleShowPassword: () => setShowPassword((prev) => !prev),
    remember,
    setRemember,
    fieldErrors,
    handleSubmit,
    clearFieldError,
    forgotMsg,
    setForgotMsg,
    isNavigating,
    lockRemaining,
    shakeCount,
  }
}

/* -------------------------------------------------------------------------- */
/*  CSS KEYFRAMES — MOTION SISTEM ELEGAN                                      */
/* -------------------------------------------------------------------------- */
function LoginStyles() {
  return (
    <style>{`
      .sp-login-root {
        background: radial-gradient(ellipse at 50% 35%, var(--primary) 0%, var(--primary-strong) 62%, #050a29 100%);
      }
      .dark .sp-login-root {
        background: radial-gradient(720px 440px at 50% 25%, color-mix(in srgb, var(--primary-solid) 24%, #0b1126) 0%, #070a14 68%, #05070c 100%);
      }
      .sp-login-desktop-card {
        background: linear-gradient(145deg, var(--primary) 0%, var(--primary-strong) 100%);
      }
      .dark .sp-login-desktop-card {
        background: linear-gradient(155deg, #111622 0%, #0b0f18 100%);
      }
      .sp-login-mobile-hero {
        background: linear-gradient(145deg, var(--primary) 0%, var(--primary-strong) 100%);
      }
      .dark .sp-login-mobile-hero {
        background: linear-gradient(155deg, color-mix(in srgb, var(--primary-solid) 28%, #11151f) 0%, #0b0f18 100%);
      }

      @keyframes simpeg-scan-line {
        0%, 100% { transform: translateY(0); opacity: 0.9; }
        50% { transform: translateY(105px); opacity: 0.4; }
      }
      @keyframes simpeg-card-hover {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-7px); }
      }
      @keyframes simpeg-bubble-drift {
        0%, 100% { transform: translate(0, 0); }
        50% { transform: translate(6px, -10px); }
      }
      @keyframes simpeg-fade-up {
        from { opacity: 0; transform: translateY(12px); }
        to { opacity: 1; transform: translateY(0); }
      }

      .anim-simpeg-scan   { animation: simpeg-scan-line 3.2s ease-in-out infinite; }
      .anim-simpeg-float  { animation: simpeg-card-hover 6s ease-in-out infinite; }
      .anim-simpeg-drift  { animation: simpeg-bubble-drift 8s ease-in-out infinite; }
      .anim-simpeg-appear { animation: simpeg-fade-up 0.5s cubic-bezier(0.16, 1, 0.3, 1) both; }

      @media (prefers-reduced-motion: reduce) {
        .anim-simpeg-scan,
        .anim-simpeg-float,
        .anim-simpeg-drift,
        .anim-simpeg-appear {
          animation: none !important;
        }
      }
    `}</style>
  )
}

/* -------------------------------------------------------------------------- */
/*  SPINNER                                                                   */
/* -------------------------------------------------------------------------- */
function Spinner({ className = 'h-4 w-4' }) {
  return (
    <span className={`inline-block ${className}`} aria-hidden="true">
      <svg viewBox="0 0 16 16" fill="none" className="h-full w-full animate-spin">
        <circle cx="8" cy="8" r="6.4" stroke="currentColor" strokeWidth="2.4" opacity="0.25" />
        <path d="M14.4 8A6.4 6.4 0 0 0 8 1.6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/*  PANEL KIRI DESKTOP — SMART PRESENCE TERMINAL SHOWCASE                     */
/* -------------------------------------------------------------------------- */
function DesktopVisualShowcase() {
  return (
    <div className="relative w-full h-full flex flex-col justify-between p-8 xl:p-9 select-none">
      {/* 1. Header Identitas: Logo & Teks Attin Smartschool System (aman di dalam bidang putih) */}
      <div className="relative z-20 flex items-center gap-3 max-w-[270px] xl:max-w-[285px]">
        <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-200/95 border border-primary-border dark:border-white/15 p-2 shadow-md flex items-center justify-center shrink-0">
          <img
            src="/icons/logo-simpeg.png"
            alt="Logo Attin Smartschool System"
            className="w-full h-full object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] xl:text-[16px] font-black tracking-tight text-primary dark:text-white leading-[1.2] [text-wrap:balance]">
            Attin Smartschool System
          </h2>
          <p className="text-[10.5px] font-medium text-primary-muted dark:text-slate-400 leading-snug mt-1 [text-wrap:balance]">
            Selamat datang di portal Sistem Manajemen Sekolah Terintegrasi
          </p>
        </div>
      </div>

      {/* 2. Visual Inti: Terminal Biometrik Modern yang Presisi */}
      <div className="relative z-10 flex items-center justify-center my-auto py-5">
        {/* Soft Organic Background Blob */}
        <div
          className="absolute w-[290px] h-[250px] rounded-[44px] -rotate-2 pointer-events-none bg-gradient-to-br from-primary-soft via-primary-soft to-primary-soft dark:from-primary/15 dark:via-slate-800/40 dark:to-transparent"
        />

        {/* Ambient Floating Particle */}
        <div
          className="absolute -top-2 left-6 w-9 h-9 rounded-full anim-simpeg-drift bg-white/85 dark:bg-[#1e2638] border border-primary-border/90 dark:border-slate-700/80 shadow-md"
        />

        {/* Central Terminal Card */}
        <div className="relative z-10 w-[235px] rounded-2xl bg-white dark:bg-[#1b2232] border border-primary-border dark:border-slate-700/80 shadow-xl p-3.5 anim-simpeg-float">
          {/* Top Status Bar */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-700/70">
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="text-[10px] font-bold text-primary dark:text-slate-100">Terminal Presensi</span>
            </div>
            <span className="text-[9px] font-semibold text-primary-muted dark:text-emerald-400">Aktif</span>
          </div>

          {/* Biometric Viewfinder Area */}
          <div className="relative w-full h-[120px] rounded-xl bg-[#081038] dark:bg-[#0b101b] overflow-hidden flex items-center justify-center border border-[#1a2c85]/60 dark:border-slate-700/70">
            {/* Viewfinder Target Frame */}
            <div className="absolute inset-2.5 border border-white/20 rounded-lg pointer-events-none">
              <div className="absolute -top-0.5 -left-0.5 w-2.5 h-2.5 border-t-2 border-l-2 border-[#7e92f2]" />
              <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 border-t-2 border-r-2 border-[#7e92f2]" />
              <div className="absolute -bottom-0.5 -left-0.5 w-2.5 h-2.5 border-b-2 border-l-2 border-[#7e92f2]" />
              <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 border-b-2 border-r-2 border-[#7e92f2]" />
            </div>

            {/* Scanning Beam */}
            <div
              className="absolute left-2.5 right-2.5 top-2.5 h-[2px] anim-simpeg-scan"
              style={{
                background: 'linear-gradient(90deg, transparent, color-mix(in oklab, var(--primary) 42%, #ffffff), transparent)',
                boxShadow: '0 0 10px color-mix(in oklab, var(--primary) 50%, #ffffff)',
              }}
            />

            {/* Silhouette & Biometric Face Landmarks */}
            <div className="relative flex flex-col items-center">
              <div className="w-12 h-12 rounded-full border border-[#7e92f2]/50 bg-[#101f6a]/85 flex items-center justify-center">
                <span className="material-symbols-outlined text-white text-[24px]">
                  face
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[8.5px] font-medium">
                <span className="w-1 h-1 rounded-full bg-emerald-400" />
                <span>Wajah Terverifikasi</span>
              </div>
            </div>
          </div>

          {/* Bottom Card Summary */}
          <div className="mt-2.5 pt-2 flex items-center justify-between">
            <div>
              <p className="text-[8.5px] font-medium text-primary-muted dark:text-slate-400">Jam Masuk Kerja</p>
              <p className="text-xs font-bold text-primary dark:text-white">07:10 WIB</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold border border-emerald-200 dark:border-emerald-500/30">
              Tepat Waktu
            </span>
          </div>
        </div>

        {/* Floating Unit Integration Badge */}
        <div className="absolute -bottom-2 left-6 z-20 bg-white dark:bg-[#1b2232] border border-primary-border dark:border-slate-700/80 shadow-md rounded-xl px-3 py-1.5 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-primary" />
          <span className="text-[10px] font-bold text-primary dark:text-slate-200">
            Portal Cerdas Terintegrasi
          </span>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  FORM LOGIN DESKTOP (SISI KANAN — SOLID BLUE var(--primary))                      */
/* -------------------------------------------------------------------------- */
function DesktopLoginForm({
  isAuthenticating,
  authError,
  authErrorCode,
  identifier,
  setIdentifier,
  password,
  setPassword,
  showPassword,
  toggleShowPassword,
  remember,
  setRemember,
  fieldErrors,
  handleSubmit,
  clearFieldError,
  forgotMsg,
  setForgotMsg,
  isNavigating,
  lockRemaining,
  shakeCount,
}) {
  const controls = useAnimation()
  const reduce = useReducedMotion()

  useEffect(() => {
    if (shakeCount > 0 && !reduce) {
      controls.start({
        x: [0, -6, 6, -4, 3, 0],
        transition: { duration: 0.28, ease: SP_EASE_OUT },
      })
    }
  }, [shakeCount, controls, reduce])

  return (
    <motion.div animate={controls} className="w-full max-w-[340px] sm:max-w-[360px] mx-auto py-2">
      {/* Header Form */}
      <div className="mb-5 sm:mb-6">
        <h1 className="text-2xl sm:text-[28px] font-black text-white dark:text-slate-50 tracking-tight leading-tight">
          Masuk ke Akun
        </h1>
        <p className="mt-1 text-xs text-white/80 dark:text-slate-400 leading-normal">
          Gunakan username atau NIY dan kata sandi Anda.
        </p>
      </div>

      {/* Form Fields */}
      <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
        {/* Kolom Username / NIY */}
        <div>
          <label
            htmlFor="desktop-identifier"
            className="block text-xs font-semibold text-white/95 dark:text-slate-200 mb-1.5"
          >
            Username atau NIY
          </label>
          <div className="relative">
            <input
              autoComplete="username"
              id="desktop-identifier"
              name="identifier"
              type="text"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value)
                clearFieldError('identifier')
              }}
              placeholder="Contoh: 029011052"
              disabled={isAuthenticating}
              aria-invalid={Boolean(fieldErrors.identifier)}
              className={[
                'w-full h-11 px-3.5 rounded-xl text-sm text-white dark:text-slate-100 placeholder-white/45 dark:placeholder-slate-500',
                'bg-primary-strong dark:bg-[#0b0f18] border transition-all duration-200 outline-none',
                fieldErrors.identifier
                  ? 'border-red-400 focus:border-red-400 focus:ring-1 focus:ring-red-400'
                  : 'border-white/20 dark:border-slate-700/80 focus:border-white dark:focus:border-primary focus:ring-2 focus:ring-white/25 dark:focus:ring-primary/25 focus:bg-primary-strong dark:focus:bg-[#111724]',
              ].join(' ')}
            />
          </div>
          {fieldErrors.identifier && (
            <span className="text-[11px] font-medium text-red-300 mt-1 block">
              {fieldErrors.identifier}
            </span>
          )}
        </div>

        {/* Kolom Password */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="desktop-password"
              className="block text-xs font-semibold text-white/95 dark:text-slate-200"
            >
              Kata Sandi
            </label>
          </div>
          <div className="relative">
            <input
              autoComplete="current-password"
              id="desktop-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                clearFieldError('password')
              }}
              placeholder="Masukkan kata sandi Anda"
              disabled={isAuthenticating}
              aria-invalid={Boolean(fieldErrors.password)}
              className={[
                'w-full h-11 pl-3.5 pr-10 rounded-xl text-sm text-white dark:text-slate-100 placeholder-white/45 dark:placeholder-slate-500',
                'bg-primary-strong dark:bg-[#0b0f18] border transition-all duration-200 outline-none',
                fieldErrors.password
                  ? 'border-red-400 focus:border-red-400 focus:ring-1 focus:ring-red-400'
                  : 'border-white/20 dark:border-slate-700/80 focus:border-white dark:focus:border-primary focus:ring-2 focus:ring-white/25 dark:focus:ring-primary/25 focus:bg-primary-strong dark:focus:bg-[#111724]',
              ].join(' ')}
            />
            <button
              type="button"
              onClick={toggleShowPassword}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/70 hover:text-white dark:text-slate-400 dark:hover:text-slate-200 transition-colors p-1 cursor-pointer"
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              disabled={isAuthenticating}
            >
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={showPassword ? 'off' : 'on'}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.14 }}
                  className="material-symbols-outlined text-[19px] block"
                >
                  {showPassword ? 'visibility_off' : 'visibility'}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
          {fieldErrors.password && (
            <span className="text-[11px] font-medium text-red-300 mt-1 block">
              {fieldErrors.password}
            </span>
          )}
        </div>

        {/* Baris Ingat Saya & Lupa Password */}
        <div className="flex items-center justify-between pt-0.5">
          <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-white/90 dark:text-slate-300">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              disabled={isAuthenticating}
              className="w-3.5 h-3.5 rounded border-white/30 dark:border-slate-600 bg-primary-strong dark:bg-[#0b0f18] text-primary accent-white dark:accent-[var(--primary)] cursor-pointer"
            />
            <span>Ingat saya</span>
          </label>

          <button
            type="button"
            onClick={() => setForgotMsg((v) => !v)}
            className="text-xs font-semibold text-white/85 hover:text-white dark:text-primary dark:hover:text-primary-muted underline underline-offset-2 transition-colors cursor-pointer"
          >
            Lupa kata sandi?
          </button>
        </div>

        {/* Banner Info Lupa Password */}
        <AnimatedCollapse open={forgotMsg}>
          <div className="p-2.5 rounded-xl bg-white/10 dark:bg-primary/10 border border-white/20 dark:border-primary/25 text-white/95 dark:text-slate-200 text-xs leading-relaxed flex items-start gap-2">
            <span className="material-symbols-outlined text-[15px] text-white/80 dark:text-primary shrink-0 mt-0.5">info</span>
            <p className="text-[11px]">
              Silakan hubungi Superadmin untuk melakukan reset kata sandi akun Anda.
            </p>
          </div>
        </AnimatedCollapse>

        {/* Banner Kesalahan Autentikasi */}
        <AnimatedCollapse open={Boolean(authError)}>
          {authError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl border border-red-400/40 bg-red-950/60 text-red-200 text-xs flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[16px] text-red-400 shrink-0 mt-0.5">error</span>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="font-semibold text-xs">{authError}</span>
                {authErrorCode && AUTH_ERROR_CODES[authErrorCode] && (
                  <span className="text-[10px] opacity-80">
                    Penyebab: {AUTH_ERROR_CODES[authErrorCode]}
                  </span>
                )}
              </div>
            </div>
          )}
        </AnimatedCollapse>

        {/* Tombol Aksi Masuk Utama */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isAuthenticating || isNavigating || lockRemaining > 0}
            className={[
              'w-full h-11 sm:h-12 rounded-xl font-bold text-xs sm:text-sm',
              'bg-white text-primary hover:bg-primary-soft dark:bg-[var(--primary-solid)] dark:text-white dark:hover:brightness-110 active:scale-[0.98]',
              'shadow-md shadow-black/20 dark:shadow-lg dark:shadow-black/40 transition-all duration-200',
              'flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
            ].join(' ')}
          >
            {isAuthenticating || isNavigating ? (
              <>
                <Spinner className="h-4 w-4" />
                <span>{isNavigating ? 'Login berhasil, mengalihkan...' : 'Memverifikasi akun...'}</span>
              </>
            ) : lockRemaining > 0 ? (
              <>
                <span>Terkunci {lockRemaining}s</span>
                <span className="material-symbols-outlined text-[16px]">lock</span>
              </>
            ) : (
              <>
                <span className="text-[12.5px] sm:text-[13px] leading-tight">Masuk</span>
                <span className="material-symbols-outlined text-[17px] shrink-0">arrow_forward</span>
              </>
            )}
          </button>
        </div>
      </form>
    </motion.div>
  )
}

/* -------------------------------------------------------------------------- */
/*  FORM LOGIN MOBILE — MENGADAPTASI UI/UX REFERENSI HALAMAN LOGIN 2          */
/* -------------------------------------------------------------------------- */
function MobileLoginForm({
  isAuthenticating,
  authError,
  authErrorCode,
  identifier,
  setIdentifier,
  password,
  setPassword,
  showPassword,
  toggleShowPassword,
  remember,
  setRemember,
  fieldErrors,
  handleSubmit,
  clearFieldError,
  forgotMsg,
  setForgotMsg,
  isNavigating,
  lockRemaining,
  shakeCount,
}) {
  const controls = useAnimation()
  const reduce = useReducedMotion()

  useEffect(() => {
    if (shakeCount > 0 && !reduce) {
      controls.start({
        x: [0, -6, 6, -4, 3, 0],
        transition: { duration: 0.28, ease: SP_EASE_OUT },
      })
    }
  }, [shakeCount, controls, reduce])

  return (
    <motion.div animate={controls} className="w-full">
      {/* Form Title Sesuai Referensi 2 */}
      <div className="mb-5 text-left">
        <h2 className="text-xl sm:text-2xl font-black text-[#20243A] dark:text-white tracking-tight">
          Masuk ke Akun
        </h2>
        <p className="text-xs text-primary-muted dark:text-slate-400 mt-1 leading-normal">
          Gunakan username atau NIY dan kata sandi Anda.
        </p>
      </div>

      {/* Form Fields — Gaya Soft Input Pill Sesuai Referensi 2 */}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Kolom Username / NIY */}
        <div>
          <label
            htmlFor="mobile-identifier"
            className="block text-xs font-bold text-[#20243A] dark:text-slate-200 mb-1.5"
          >
            Username atau NIY
          </label>
          <div className="relative">
            <input
              autoComplete="username"
              id="mobile-identifier"
              name="identifier"
              type="text"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value)
                clearFieldError('identifier')
              }}
              placeholder="Contoh: 029011052"
              disabled={isAuthenticating}
              aria-invalid={Boolean(fieldErrors.identifier)}
              className={[
                'w-full h-12 px-4 rounded-xl text-base text-[#20243A] dark:text-slate-100 placeholder-[var(--primary-muted)] dark:placeholder-slate-500',
                'bg-[#F3F5FC] dark:bg-[#0b0f18] border transition-all duration-200 outline-none',
                fieldErrors.identifier
                  ? 'border-red-400 focus:border-red-400 focus:ring-2 focus:ring-red-100 dark:focus:ring-red-950'
                  : 'border-primary-border dark:border-slate-700/80 focus:border-primary dark:focus:border-primary focus:bg-white dark:focus:bg-[#141a28] focus:ring-2 focus:ring-primary/15',
              ].join(' ')}
            />
          </div>
          {fieldErrors.identifier && (
            <span className="text-[11px] font-semibold text-red-500 mt-1 block">
              {fieldErrors.identifier}
            </span>
          )}
        </div>

        {/* Kolom Kata Sandi */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="mobile-password"
              className="block text-xs font-bold text-[#20243A] dark:text-slate-200"
            >
              Kata Sandi
            </label>
          </div>
          <div className="relative">
            <input
              autoComplete="current-password"
              id="mobile-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                clearFieldError('password')
              }}
              placeholder="Masukkan kata sandi"
              disabled={isAuthenticating}
              aria-invalid={Boolean(fieldErrors.password)}
              className={[
                'w-full h-12 pl-4 pr-11 rounded-xl text-base text-[#20243A] dark:text-slate-100 placeholder-[var(--primary-muted)] dark:placeholder-slate-500',
                'bg-[#F3F5FC] dark:bg-[#0b0f18] border transition-all duration-200 outline-none',
                fieldErrors.password
                  ? 'border-red-400 focus:border-red-400 focus:ring-2 focus:ring-red-100 dark:focus:ring-red-950'
                  : 'border-primary-border dark:border-slate-700/80 focus:border-primary dark:focus:border-primary focus:bg-white dark:focus:bg-[#141a28] focus:ring-2 focus:ring-primary/15',
              ].join(' ')}
            />
            <button
              type="button"
              onClick={toggleShowPassword}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-primary transition-colors p-1 cursor-pointer"
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              disabled={isAuthenticating}
            >
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={showPassword ? 'off' : 'on'}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.14 }}
                  className="material-symbols-outlined text-[20px] block"
                >
                  {showPassword ? 'visibility_off' : 'visibility'}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
          {fieldErrors.password && (
            <span className="text-[11px] font-semibold text-red-500 mt-1 block">
              {fieldErrors.password}
            </span>
          )}
        </div>

        {/* Baris Ingat Saya & Lupa Password */}
        <div className="flex items-center justify-between pt-0.5">
          <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-primary-muted dark:text-slate-400">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              disabled={isAuthenticating}
              className="w-4 h-4 rounded border-primary-border dark:border-slate-600 text-primary accent-[var(--primary)] cursor-pointer"
            />
            <span className="font-medium">Ingat saya</span>
          </label>

          <button
            type="button"
            onClick={() => setForgotMsg((v) => !v)}
            className="text-xs font-semibold text-primary hover:text-primary-strong dark:hover:text-primary-muted underline-offset-2 hover:underline transition-colors cursor-pointer"
          >
            Lupa kata sandi?
          </button>
        </div>

        {/* Banner Info Lupa Password */}
        <AnimatedCollapse open={forgotMsg}>
          <div className="p-3 rounded-xl bg-primary-soft border border-primary-border text-primary text-xs leading-relaxed flex items-start gap-2">
            <span className="material-symbols-outlined text-[16px] text-primary shrink-0 mt-0.5">info</span>
            <p className="text-[11px] dark:text-slate-200">
              Silakan hubungi Superadmin untuk melakukan reset kata sandi akun Anda.
            </p>
          </div>
        </AnimatedCollapse>

        {/* Banner Kesalahan Autentikasi */}
        <AnimatedCollapse open={Boolean(authError)}>
          {authError && (
            <div
              role="alert"
              className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[17px] text-red-500 shrink-0 mt-0.5">error</span>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="font-bold text-xs">{authError}</span>
                {authErrorCode && AUTH_ERROR_CODES[authErrorCode] && (
                  <span className="text-[10.5px] opacity-90">
                    Penyebab: {AUTH_ERROR_CODES[authErrorCode]}
                  </span>
                )}
              </div>
            </div>
          )}
        </AnimatedCollapse>

        {/* Tombol Aksi Masuk Sesuai Referensi 2: Rounded Pill Button Solid */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isAuthenticating || isNavigating || lockRemaining > 0}
            className={[
              'w-full min-h-12 py-2.5 px-4 rounded-full font-bold text-[12.5px] sm:text-[13.5px] leading-tight text-center text-white',
              'bg-primary dark:bg-[var(--primary-solid)] hover:bg-primary-strong dark:hover:brightness-110 active:scale-[0.98]',
              'shadow-lg shadow-black/15 dark:shadow-black/45 transition-all duration-200',
              'flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
            ].join(' ')}
          >
            {isAuthenticating || isNavigating ? (
              <>
                <Spinner className="h-4 w-4" />
                <span>{isNavigating ? 'Login berhasil, mengalihkan...' : 'Memverifikasi akun...'}</span>
              </>
            ) : lockRemaining > 0 ? (
              <>
                <span>Terkunci {lockRemaining}s</span>
                <span className="material-symbols-outlined text-[16px]">lock</span>
              </>
            ) : (
              <>
                <span>Masuk</span>
                <span className="material-symbols-outlined text-[17px] shrink-0">arrow_forward</span>
              </>
            )}
          </button>
        </div>
      </form>
    </motion.div>
  )
}

/* -------------------------------------------------------------------------- */
/*  ENTRY POINT HALAMAN LOGIN                                                 */
/* -------------------------------------------------------------------------- */
function LoginPage() {
  const controller = useLoginController()

  return (
    <div
      className="relative min-h-screen h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 sm:p-6 lg:p-8 selection:bg-primary selection:text-white sp-login-root transition-colors duration-300"
    >
      <LoginStyles />

       {/* Floating Theme Toggle (Pojok kanan atas: elegan, proporsional, ramah jempol & kursor) */}
       <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-50 flex items-center gap-2">
         <AppearanceSettings size="sm" className="sm:hidden" />
         <AppearanceSettings size="md" className="hidden sm:inline-flex" />
         <ThemeToggle size="sm" className="sm:hidden" />
         <ThemeToggle size="md" className="hidden sm:inline-flex" />
       </div>

      {/* ==================================================================== */}
      {/* 1. TAMPILAN DESKTOP (lg:flex): KARTU DUA PANEL (ANTI-TABRAKAN)        */}
      {/* ==================================================================== */}
      <div
        className={[
          'hidden lg:flex relative w-full max-w-[860px] min-h-[490px] rounded-[28px]',
          'sp-login-desktop-card shadow-2xl shadow-[#060c2e]/70 dark:shadow-[0_28px_80px_-20px_rgba(0,0,0,0.85)] overflow-hidden',
          'border border-white/15 dark:border-slate-800/90 anim-simpeg-appear',
        ].join(' ')}
      >
        {/* SVG Lengkungan Kurva Organik Putih/Gelap di Panel Kiri */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg
            className="w-full h-full"
            viewBox="0 0 1000 600"
            preserveAspectRatio="none"
          >
            <path
              d="M 0,0
                 L 395,0
                 C 395,0 415,60 432,120
                 C 448,180 462,230 465,300
                 C 470,370 440,430 415,490
                 C 390,550 365,600 365,600
                 L 0,600 Z"
              fill="currentColor"
              className="text-white dark:text-[#161c2a] transition-colors"
            />
          </svg>
        </div>

        {/* Sisi Kiri: Showcase Kepegawaian & Presensi (Bidang Putih/Slate 46%) */}
        <div className="w-[46%] bg-transparent relative z-10 flex flex-col justify-center">
          <DesktopVisualShowcase />
        </div>

        {/* Sisi Kanan: Form Login Desktop (Bidang Gelap/Navy 54%, Padding Aman Anti-Tabrakan) */}
        <div className="w-[54%] flex items-center justify-center p-8 lg:p-10 pl-6 lg:pl-10 relative z-10">
          <DesktopLoginForm {...controller} />
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 2. TAMPILAN MOBILE (< lg): ADAPTASI CARD UI/UX REFERENSI 2           */}
      {/* ==================================================================== */}
      <div className="flex lg:hidden flex-col items-center justify-center w-full max-w-[380px] sm:max-w-[400px] mx-auto anim-simpeg-appear my-auto">
        {/* Card Container Sesuai Referensi 2 */}
        <div className="w-full rounded-[36px] overflow-hidden shadow-2xl dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.8)] bg-white dark:bg-[#11151f] border border-slate-100 dark:border-slate-800 flex flex-col transition-colors">
          {/* Header Banner Atas dengan Lengkungan Organik & Warna Utama */}
          <div className="relative sp-login-mobile-hero pt-7 pb-9 px-6 text-center overflow-hidden transition-colors">
            {/* Latar Belakang Lengkungan Organik Abstrak Sesuai Referensi 2 */}
            <div className="absolute -top-10 -left-10 w-36 h-36 rounded-full bg-white/10 dark:bg-primary/10 blur-xl pointer-events-none" />
            <div className="absolute -bottom-8 -right-8 w-32 h-32 rounded-full bg-[#1e349e]/45 dark:bg-primary/10 blur-lg pointer-events-none" />
            <div className="absolute top-2 right-4 w-20 h-20 rounded-full bg-white/5 pointer-events-none" />
            <div className="absolute -bottom-6 left-1/4 w-24 h-24 rounded-full bg-primary-soft/10 pointer-events-none" />

            {/* Logo Resmi & Judul Utama */}
            <div className="relative z-10 flex flex-col items-center">
              <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-200/95 p-2 shadow-lg mb-2.5 flex items-center justify-center transition-colors">
                <img
                  src="/icons/logo-simpeg.png"
                  alt="Logo Attin Smartschool System"
                  className="w-full h-full object-contain"
                />
              </div>
              <h1 className="text-[18px] sm:text-[20px] font-black text-white tracking-tight leading-[1.2] [text-wrap:balance] max-w-[260px]">
                Attin Smartschool System
              </h1>
              <p className="text-[11px] font-medium text-white/85 dark:text-slate-400 mt-1.5 max-w-[260px] leading-snug [text-wrap:balance]">
                Selamat datang di Sistem Manajemen Sekolah Terintegrasi
              </p>
            </div>
          </div>

          {/* Lembar Kartu Putih/Gelap yang Bertumpuk Sesuai Referensi 2 (-mt-4) */}
          <div className="relative z-20 bg-white dark:bg-[#11151f] rounded-t-[32px] -mt-4 px-6 pt-6 pb-6 shadow-[0_-8px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.45)] border-t border-transparent dark:border-slate-800/80 transition-colors">
            <MobileLoginForm {...controller} />
          </div>
        </div>
      </div>
    </div>
  )
}

export default LoginPage
