import { useEffect } from 'react'
import { NavLink, Navigate, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import Icon from '../Icon.jsx'
import ChangePasswordGate from '../ChangePasswordGate.jsx'
import {
  useSimPres, selectSelfStaff, selectAppMode, selectAppHomePath, MODE_MOBILE,
  selectCurrentUserRole, selectMustChangePassword, hasPermission,
  normalisasiRole, ROLE_SUPERADMIN,
} from '../../store/simPresStore.jsx'
import MobileErrorBoundary from './MobileErrorBoundary.jsx'
import InstallPrompt from './InstallPrompt.jsx'
import { GlassTopBar, MobileAppShell } from './AppShell.jsx'
import { MobileDirectionalOutlet, SP_SPRING_TAB } from '../ui/motion-primitives.jsx'
import { prewarmGeolocation } from '../../hooks/useGeofence.js'

const MOBILE_NAV_ITEMS = [
  { to: '/mobile/home', label: 'Beranda', icon: 'home', end: true },
  { to: '/mobile/riwayat', label: 'Riwayat', icon: 'calendar_month' },
  { to: '/mobile/presensi', label: 'Presensi', icon: 'face_retouch_natural', isCenter: true },
  { to: '/mobile/izin-cuti', label: 'Izin/Cuti', icon: 'event_available' },
  { to: '/mobile/profil', label: 'Profil', icon: 'person' },
]

function MobileLayout() {
  const { state } = useSimPres()
  const location = useLocation()
  const userRole = selectCurrentUserRole(state)
  const normRole = normalisasiRole(userRole)

  const navItems = MOBILE_NAV_ITEMS

  useEffect(() => {
    document.documentElement.classList.add('sp-mobile-active')
    document.body.classList.add('sp-mobile-active')
    prewarmGeolocation()
    return () => {
      document.documentElement.classList.remove('sp-mobile-active')
      document.body.classList.remove('sp-mobile-active')
    }
  }, [])

  useEffect(() => {
    try {
      const scale = localStorage.getItem('simpres.fontScale')
      if (scale) document.documentElement.style.fontSize = `${Number(scale) * 100}%`
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    const isi = document.querySelector('[data-mobile-scroll]')
    if (isi) isi.scrollTo({ top: 0, behavior: 'instant' })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])

  if (normRole === ROLE_SUPERADMIN || (selectAppMode(state) !== MODE_MOBILE && !hasPermission(state, userRole, 'berandaMobile', 'view'))) {
    return <Navigate to={selectAppHomePath(state)} replace />
  }

  return (
    <MobileAppShell>
      <div className="sp-mobile-column text-body-md text-on-surface">
        <header className="sp-mobile-header sp-hide-print pt-safe">
          <GlassTopBar staff={selectSelfStaff(state)} />
        </header>

        <main data-mobile-scroll className="sp-mobile-main pt-16">
          <MobileErrorBoundary resetKey={location.pathname}>
            <MobileDirectionalOutlet />
          </MobileErrorBoundary>
          {selectMustChangePassword(state) && <ChangePasswordGate />}
          <div className="sp-nav-space" aria-hidden="true" />
        </main>

        <nav className="sp-mobile-nav sp-hide-print sp-nav-float" aria-label="Navigasi utama">
          <div className="sp-nav-row">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-path={item.to}
                data-motion-pill={item.isCenter ? undefined : '1'}
                className={() =>
                  `relative sp-nav-float-item ${item.isCenter ? 'sp-nav-center' : ''}`
                }
              >
                {({ isActive }) =>
                  item.isCenter ? (
                    <>
                      <motion.span
                        whileTap={{ scale: 0.92 }}
                        transition={SP_SPRING_TAB}
                        className={`sp-nav-center-btn ${isActive ? 'sp-nav-center-active' : ''}`}
                      >
                        <Icon
                          name={item.icon}
                          className="text-white text-[24px]"
                        />
                      </motion.span>
                      <span
                        className={`font-label-sm text-[10.5px] sm:text-[11px] leading-[1.25] tracking-tight ${
                          isActive ? 'text-primary font-bold' : 'text-slate-500 dark:text-slate-300 font-medium'
                        }`}
                      >
                        {item.label}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="relative z-10 flex items-center justify-center">
                        <Icon
                          name={item.icon}
                          className={`text-[20px] transition-colors duration-150 ${isActive ? 'text-white' : 'text-slate-500 dark:text-slate-300'}`}
                        />
                        {Boolean(item.badge && item.badge > 0) && (
                          <span className="absolute -top-1.5 -right-2 bg-status-danger text-white text-[9px] font-bold min-w-[15px] h-[15px] px-1 rounded-full flex items-center justify-center">
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        )}
                      </span>
                      <span
                        className={`relative z-10 font-label-sm text-[10.5px] sm:text-[11px] leading-[1.25] tracking-tight truncate max-w-full px-0.5 transition-colors duration-150 ${
                          isActive ? 'text-white font-semibold' : 'text-slate-500 dark:text-slate-300 font-medium'
                        }`}
                      >
                        {item.label}
                      </span>
                      {isActive && (
                        <motion.span
                          layoutId="mobile-bottom-nav-pill"
                          transition={SP_SPRING_TAB}
                          className="absolute inset-0 rounded-[20px] bg-[var(--sp-min-navy,#101f6a)] shadow-[0_6px_14px_-4px_rgba(16,31,106,0.38)]"
                          aria-hidden="true"
                        />
                      )}
                    </>
                  )
                }
              </NavLink>
            ))}
          </div>
        </nav>

        <InstallPrompt />
      </div>
    </MobileAppShell>
  )
}

export default MobileLayout
