import { useContext } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import Icon from '../Icon.jsx'
import { NavLink } from 'react-router-dom'
import StaffAvatar from './StaffAvatar.jsx'
import { ThemeToggle } from '../ui/ThemeToggle.jsx'
import { AppearanceSettings } from '../ui/AppearanceSettings.jsx'
import { useSimPres } from '../../store/simPresStore.jsx'
import ThemeContext from '../../context/ThemeContext.jsx'
import { SP_EASE_OUT } from '../ui/motion-primitives.jsx'

/**
 * Elemen visual bersama untuk aplikasi mobile Guru/Pegawai — Swiss Bento & Clean Minimalism.
 *
 * File ini hanya berisi tampilan — tidak ada fetch, dispatch, atau aturan
 * bisnis. Semua data masuk lewat props, sehingga halaman tetap bebas mengatur
 * datanya sendiri dan komponen ini bisa dipakai ulang tanpa efek samping.
 */

export function MobileAppShell({ children }) {
  const themeCtx = useContext(ThemeContext)
  const isDark = Boolean(themeCtx?.isDark)
  const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)

  return (
    <div
      className={`sp-mobile-root safe-areas${isDark ? ' dark' : ''}`}
      data-f7-touch={isTouch ? '1' : '0'}
    >
      <div className="sp-mobile-app-shell">
        <div className="sp-mobile-device-frame">
          <AppBackground>{children}</AppBackground>
        </div>
      </div>
    </div>
  )
}

/** Latar modul bersih tanpa blob buram atau pola ramai. */
export function AppBackground({ children }) {
  return (
    <div className="sp-app-bg">
      <div className="relative z-[1] flex flex-col flex-1 min-h-0">{children}</div>
    </div>
  )
}

/**
 * Bar atas minimalis: identitas ringkas di kiri, kontrol bulat putih bersih
 * (tema, tampilan, notifikasi, profil) di kanan — mengacu Layar 1 referensi.
 */
export function GlassTopBar({ staff }) {
  const { state } = useSimPres()
  const logo = state?.settings?.logo || '/icons/logo-simpeg.png'
  const appName = state?.settings?.namaAplikasi || 'Attin Smartschool System'
  return (
    <div className="min-h-14 py-1.5 px-3 sm:px-4 flex items-center justify-between gap-2 sp-glass-bar">
      <NavLink
        to="/mobile/home"
        className="sp-press flex items-center gap-2 min-w-0 min-h-11 pr-1 rounded-full"
        aria-label={appName}
      >
        <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white dark:bg-slate-200/95 p-1.5 border border-[var(--sp-min-line)] flex items-center justify-center shrink-0 shadow-[0_2px_8px_-2px_rgba(16,31,106,0.08)]">
          <img src={logo} alt={appName} className="w-full h-full object-contain" />
        </span>
        <span className="flex flex-col justify-center min-w-0">
          <span className="font-headline-sm text-[11px] sm:text-[12px] text-sp-ink dark:text-white font-bold tracking-tight leading-[1.12] [text-wrap:balance] line-clamp-2">
            {appName}
          </span>
          <span className="font-label-sm text-[9.5px] sm:text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-[1.15] mt-0.5 truncate">
            Kepegawaian
          </span>
        </span>
      </NavLink>

      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <ThemeToggle size="sm" />
        <AppearanceSettings size="sm" />
        <button
          type="button"
          aria-label="Notifikasi"
          className="sp-press w-9 h-9 rounded-full flex items-center justify-center bg-[var(--sp-surface)] dark:bg-card border border-[var(--sp-min-line)] text-sp-ink dark:text-slate-100 relative transition-colors"
        >
          <Icon name="notifications" className="text-[18px]" />
          <span className="absolute top-2 right-2.5 w-1.5 h-1.5 rounded-full bg-[var(--sp-min-navy)] dark:bg-primary ring-2 ring-[var(--sp-surface)] dark:ring-card" />
        </button>
        <NavLink
          to="/mobile/profil"
          aria-label="Profil saya"
          className="sp-press w-9 h-9 rounded-full flex items-center justify-center"
        >
          <StaffAvatar
            staff={staff}
            size="w-9 h-9"
            textClass="font-label-sm text-label-sm font-semibold"
            ring="ring-1 ring-[var(--sp-min-line)]"
          />
        </NavLink>
      </div>
    </div>
  )
}

/**
 * Grid shortcut minimalis bergaya Quick Access (ikon lingkaran bersih + tipografi tajam).
 */
export function ShortcutGrid({ items, columns = 2, compact = false }) {
  const isCompact = compact || columns >= 3
  const reduce = useReducedMotion()
  const delays = [0, 0.035, 0.065, 0.09, 0.11, 0.125]

  return (
    <div
      className={`grid ${isCompact ? 'gap-2' : 'gap-2.5'}`}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {items.map((item, i) => {
        const defaultTone =
          i === 0 && !isCompact
            ? 'bg-[var(--sp-min-navy)] text-white shadow-[0_6px_14px_-4px_rgba(16,31,106,0.38)]'
            : 'bg-[var(--sp-min-ice)] text-primary'

        const motionProps = {
          initial: reduce ? false : { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: reduce ? 0.12 : 0.2,
            delay: reduce ? 0 : delays[Math.min(i, delays.length - 1)],
            ease: SP_EASE_OUT,
          },
        }

        if (item.fullWidth) {
          return (
            <motion.div key={item.to + i} style={{ gridColumn: '1 / -1' }} {...motionProps}>
              <NavLink
                to={item.to}
                className="sp-shortcut-compact !flex-row !justify-between !items-center !px-3.5 !py-2.5 !min-h-[54px] !gap-3 w-full"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="relative shrink-0">
                    <span className={`sp-shortcut-compact-icon ${item.warna || defaultTone}`}>
                      <Icon name={item.ikon} className="text-[18px]" />
                    </span>
                    {Boolean(item.badge && item.badge > 0) && (
                      <span className="absolute -top-1 -right-1 bg-status-danger text-white text-[9px] font-bold min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center ring-2 ring-white dark:ring-card tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-left min-w-0 flex-1">
                    <span className="block font-semibold text-sp-ink dark:text-slate-100 leading-[1.3] text-[12px] truncate">
                      {item.judul}
                    </span>
                    {item.sub && (
                      <span className="block text-slate-600 dark:text-slate-300 leading-[1.3] text-[10.5px] mt-0.5 truncate">
                        {item.sub}
                      </span>
                    )}
                  </span>
                </div>
                <Icon name="chevron_right" className="text-[18px] text-slate-400 dark:text-slate-500 shrink-0" />
              </NavLink>
            </motion.div>
          )
        }

        return (
          <motion.div key={item.to + i} {...motionProps} className="min-w-0">
            <NavLink
              to={item.to}
              className={isCompact ? 'sp-shortcut-compact' : 'sp-shortcut'}
            >
              {isCompact ? (
                <>
                  <div className="relative">
                    <span className={`sp-shortcut-compact-icon ${item.warna || defaultTone}`}>
                      <Icon name={item.ikon} className="text-[18px]" />
                    </span>
                    {Boolean(item.badge && item.badge > 0) && (
                      <span className="absolute -top-1 -right-1 bg-status-danger text-white text-[9px] font-bold min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center ring-2 ring-[var(--sp-surface)] dark:ring-card tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-center min-w-0 w-full">
                    <span className="block font-semibold text-sp-ink dark:text-slate-100 leading-[1.25] [text-wrap:balance] text-[11px] line-clamp-2">
                      {item.judul}
                    </span>
                    {item.sub && (
                      <span className="block text-slate-600 dark:text-slate-300 leading-[1.25] text-[9.5px] mt-0.5 line-clamp-1">
                        {item.sub}
                      </span>
                    )}
                  </span>
                </>
              ) : (
                <>
                  <div className="w-full flex items-start justify-between gap-2">
                    <span className={`sp-shortcut-icon ${item.warna || defaultTone}`}>
                      <Icon name={item.ikon} className="text-[19px]" />
                    </span>
                    {Boolean(item.badge && item.badge > 0) ? (
                      <span className="bg-status-danger text-white text-[10px] font-bold min-w-[20px] h-[20px] px-1.5 rounded-full flex items-center justify-center tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-[var(--sp-min-muted)] dark:bg-slate-800/90 text-slate-400 dark:text-slate-300 border border-transparent dark:border-[var(--sp-min-line)] flex items-center justify-center shrink-0">
                        <Icon name="chevron_right" className="text-[14px]" />
                      </span>
                    )}
                  </div>
                  <span className="text-left min-w-0 w-full mt-auto">
                    <span className="block font-bold text-sp-ink dark:text-slate-100 leading-[1.25] tracking-[-0.01em] text-[13px] truncate">
                      {item.judul}
                    </span>
                    {item.sub && (
                      <span className="block text-slate-600 dark:text-slate-300 leading-[1.3] text-[11px] mt-0.5 line-clamp-1">
                        {item.sub}
                      </span>
                    )}
                  </span>
                </>
              )}
            </NavLink>
          </motion.div>
        )
      })}
    </div>
  )
}

/** Judul seksi editorial Swiss: rapi, uppercase sub-label atau ikon squircle. */
export function SectionTitle({ ikon, judul, aksi }) {
  return (
    <div className="flex items-center justify-between gap-2 px-0.5">
      <span className="flex items-center gap-2 min-w-0">
        {ikon && (
          <span className="w-6 h-6 rounded-[8px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
            <Icon name={ikon} className="text-[14px]" />
          </span>
        )}
        <span className="font-headline-sm text-[14px] text-sp-ink dark:text-white font-extrabold tracking-[-0.015em] leading-[1.25] truncate">
          {judul}
        </span>
      </span>
      {aksi}
    </div>
  )
}

/** Satu sensor pada baris "Status Sensor" (lokasi / waktu / kamera) — gaya Swiss Bento. */
export function Sensor({ ikon, label, nilai, tone = 'netral' }) {
  const nilaiWarna = {
    baik: 'text-status-success-text',
    lambat: 'text-status-warning-text',
    netral: 'text-sp-ink dark:text-slate-100',
  }[tone] || 'text-sp-ink'
  return (
    <div className="sp-bento-tile p-3 flex flex-col justify-between gap-2 min-w-0">
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 leading-none truncate">
          {label}
        </span>
        <span className="w-6 h-6 rounded-[8px] bg-[var(--sp-min-ice)] flex items-center justify-center shrink-0">
          <Icon name={ikon} className="text-[13px] text-primary" />
        </span>
      </div>
      <span className={`font-label-md text-[12px] font-bold leading-[1.25] break-words tabular-nums ${nilaiWarna}`}>
        {nilai}
      </span>
    </div>
  )
}
