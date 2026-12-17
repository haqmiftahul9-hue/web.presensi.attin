import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  useSimPres, selectCurrentUser, selectCurrentUserRole, hasMenuPermission,
  selectCanSwitchUnit, selectActiveUnitId, selectActiveUnitLabel, selectUnitOptionsById, ALL_UNITS,
  selectCanChangeOwnPassword, performLogout, selectAppHomePath, ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT, ROLE_PETUGAS_PRESENSI, ROLE_KEPALA_SEKOLAH, selectSelfStaff,
  appModeOfRole, MODE_MOBILE,
} from '../store/simPresStore.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { AnimatedPopover, SP_SPRING_TAB } from '../components/ui/motion-primitives.jsx'

/**
 * Sidebar vertikal milik Dashboard Overview.
 *
 * Sengaja berdiri sendiri (bukan memakai Sidebar.jsx milik Layout) supaya
 * halaman ini bisa dirender penuh-viewport tanpa sidebar ganda. Gaya, warna,
 * tipografi, ikon, dan aturan hak akses mengikuti Sidebar.jsx yang ada:
 *  - latar navy primary-container, aksen biru secondary;
 *  - item navigasi disaring lewat hasMenuPermission (satu sumber kebenaran);
 *  - >= 1024px sidebar tetap 260px, < 1024px menjadi drawer.
 */

const navSections = [
  {
    label: 'Utama',
    items: [
      { path: 'BERANDA', label: 'Dashboard', icon: 'dashboard', menuKey: 'dashboard' },
    ],
  },
  {
    label: 'Manajemen Data',
    items: [
      { path: '/unit-sd-islam-rj', label: 'Manajemen Unit', icon: 'apartment', activePath: '/unit-sd-islam-rj', menuKey: 'manajemenUnit' },
      { path: '/manajemen-admin-user', label: 'Manajemen Admin', icon: 'manage_accounts', activePath: '/manajemen-admin-user', menuKey: 'manajemenAdminUser' },
      { path: '/data-guru-dan-pegawai', label: 'Data Guru/Pegawai', icon: 'badge', activePath: '/data-guru-dan-pegawai', menuKey: 'dataGuruPegawai' },
      { path: '/cetak-kartu-id', label: 'Cetak Kartu ID', icon: 'contact_page', activePath: '/cetak-kartu-id', menuKey: 'cetakKartuId' },
    ],
  },
  {
    label: 'Presensi',
    items: [
      { path: '/presensi', label: 'Presensi', icon: 'timer', activePath: '/presensi', menuKey: 'presensi' },
    ],
  },
  {
    label: 'Laporan & Izin',
    items: [
      { path: '/rekap-dan-laporan', label: 'Rekap & Laporan', icon: 'summarize', activePath: '/rekap-dan-laporan', menuKey: 'rekapLaporan', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_PETUGAS_PRESENSI] },
      { path: '/ranking-kehadiran', label: 'Ranking Kehadiran', icon: 'leaderboard', activePath: '/ranking-kehadiran', menuKey: 'rankingKehadiran' },
      { path: '/pengajuan-izin-dan-cuti', label: 'Pengajuan Izin/Cuti', icon: 'event_available', activePath: '/pengajuan-izin-dan-cuti', menuKey: 'pengajuanIzinCuti' },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { path: '/log-aktivitas', label: 'Log Aktivitas', icon: 'history', activePath: '/log-aktivitas', menuKey: 'logAktivitas' },
      { path: '/pengaturan-global', label: 'Pengaturan Global', icon: 'settings', activePath: '/pengaturan-global', menuKey: 'pengaturanGlobal' },
    ],
  },
]

const roleMap = {
  Superadmin: { roleBg: 'bg-purple-50', roleText: 'text-purple-700', roleDot: 'bg-purple-600', unitIcon: 'account_balance' },
  'Admin Unit': { roleBg: 'bg-blue-50', roleText: 'text-secondary', roleDot: 'bg-secondary', unitIcon: 'school' },
  'Kepala Sekolah': { roleBg: 'bg-violet-50', roleText: 'text-violet-700', roleDot: 'bg-violet-600', unitIcon: 'school' },
  Guru: { roleBg: 'bg-slate-100', roleText: 'text-slate-700', roleDot: 'bg-slate-500', unitIcon: 'school' },
  'Petugas Presensi': { roleBg: 'bg-teal-50', roleText: 'text-teal-700', roleDot: 'bg-teal-600', unitIcon: 'school' },
}

function UnitScopeSelector() {
  const { state, dispatch } = useSimPres()
  const canSwitch = selectCanSwitchUnit(state)
  const activeUnitId = selectActiveUnitId(state)
  const activeLabel = selectActiveUnitLabel(state)
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  const options = selectUnitOptionsById(state)
  const label = canSwitch ? activeLabel : (activeLabel === 'Semua Unit' ? 'Semua Unit' : activeLabel)

  return (
    <div className="px-3 py-1.5">
      <div className="relative" ref={ref}>
        {canSwitch ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-sidebar-accent/50 hover:bg-sidebar-accent border border-sidebar-border text-left transition-all cursor-pointer shadow-2xs"
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-primary text-[18px]">domain</span>
              <span className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold tracking-wider text-sidebar-foreground/60 uppercase">Unit Terpilih</span>
                <span className="text-xs font-semibold text-sidebar-foreground truncate max-w-[140px]">{label}</span>
              </span>
            </span>
            <span className="material-symbols-outlined text-sidebar-foreground/50 text-[18px]">expand_more</span>
          </button>
        ) : (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-sidebar-accent/30 border border-sidebar-border text-left">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-sidebar-foreground/50 text-[18px]">domain</span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold tracking-wider text-sidebar-foreground/60 uppercase">Unit Terpilih</span>
                <span className="text-xs font-semibold text-sidebar-foreground truncate max-w-[140px]">{label}</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-sidebar-foreground/40 text-[16px]">lock</span>
          </div>
        )}
        <AnimatedPopover
          open={canSwitch && open}
          role="listbox"
          origin="top center"
          offsetY={-4}
          className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-popover text-popover-foreground rounded-xl shadow-xl border border-border p-1 overflow-hidden backdrop-blur-xl"
        >
          <button
            type="button"
            role="option"
            aria-selected={activeUnitId === ALL_UNITS}
            onClick={() => { dispatch({ type: 'SET_SELECTED_UNIT', payload: ALL_UNITS }); setOpen(false) }}
            className={`w-full px-3 py-2 text-left text-xs font-medium rounded-lg transition-colors flex items-center justify-between ${
              activeUnitId === ALL_UNITS ? 'bg-primary text-primary-foreground font-semibold' : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground'
            }`}
          >
            <span>Semua Unit</span>
            {activeUnitId === ALL_UNITS && <span className="material-symbols-outlined text-[16px]">check</span>}
          </button>
          {options.map((u) => (
            <button
              key={u.id}
              type="button"
              role="option"
              aria-selected={activeUnitId === u.id}
              onClick={() => { dispatch({ type: 'SET_SELECTED_UNIT', payload: u.id }); setOpen(false) }}
              className={`w-full px-3 py-2 text-left text-xs font-medium rounded-lg transition-colors flex items-center justify-between ${
                activeUnitId === u.id ? 'bg-primary text-primary-foreground font-semibold' : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground'
              }`}
            >
              <span className="truncate">{u.nama}</span>
              {activeUnitId === u.id && <span className="material-symbols-outlined text-[16px]">check</span>}
            </button>
          ))}
        </AnimatedPopover>
      </div>
    </div>
  )
}


function UserMenu() {
  const { state, dispatch } = useSimPres()
  const navigate = useNavigate()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)
  const canChangePassword = selectCanChangeOwnPassword(state)
  const isSuperadmin = currentRole === ROLE_SUPERADMIN
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)

  const displayName = currentUser?.name || selfStaff?.name || (currentRole === ROLE_SUPERADMIN ? 'Superadmin' : currentRole)
  const displayIdentifier = currentUser?.username || currentUser?.niy || currentUser?.email || selfStaff?.niy || selfStaff?.email || (currentRole === ROLE_SUPERADMIN ? 'superadmin@attinsumbar.sch.id' : '-')

  const confirmLogout = () => {
    setShowLogoutConfirm(false)
    performLogout(dispatch)
    navigate('/login', { replace: true })
  }

  const goToProfile = () => {
    if (appModeOfRole(currentRole) === MODE_MOBILE) {
      navigate('/mobile/profil')
    } else {
      navigate('/data-guru-dan-pegawai')
    }
  }

  const menuItems = []
  if (!isSuperadmin) {
    menuItems.push({ key: 'profil', label: 'Profil Saya', icon: 'account_circle', onSelect: goToProfile })
    if (canChangePassword) {
      menuItems.push({ key: 'ganti-sandi', label: 'Ganti Password', icon: 'lock_reset', onSelect: () => dispatch({ type: 'REQUEST_PASSWORD_CHANGE' }) })
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Keluar"
        onClick={() => setShowLogoutConfirm(true)}
        className="text-on-primary-container hover:text-on-primary transition-colors p-1"
      >
        <span className="material-symbols-outlined text-[18px]">logout</span>
      </button>
      <ConfirmDialog
        show={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={confirmLogout}
        title="Konfirmasi Keluar"
        message={
          <>
            Apakah Anda yakin ingin keluar dari akun ini?
            <span className="mt-1.5 block font-semibold text-foreground">
              {displayName}
              <span className="text-muted-foreground font-normal">
                {' '}
                &middot; {displayIdentifier}
              </span>
            </span>
          </>
        }
        confirmLabel="Keluar"
        cancelLabel="Batal"
        confirmIcon="logout"
        variant="danger"
      />
      {/* Item menu tambahan (Profil/Ganti Password) dirender sebagai tombol
          tersembunyi agar tetap bisa dijangkau lewat keyboard tanpa mengubah
          komposisi kartu pengguna di sidebar. */}
      <span className="sr-only">
        {menuItems.map((item) => (
          <button key={item.key} type="button" onClick={item.onSelect}>{item.label}</button>
        ))}
      </span>
    </div>
  )
}


function DashboardNav({ open = false, onTutup } = {}) {
  const { state } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)
  const berandaPath = currentRole === ROLE_SUPERADMIN ? '/superadmin' : '/dashboard'
  const visibleSections = navSections
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => {
          if (!hasMenuPermission(state, item.menuKey)) return false
          if (item.allowedRoles && !item.allowedRoles.includes(currentRole)) return false
          return true
        })
        .map((item) => {
          const path = item.path === 'BERANDA' ? berandaPath : item.path
          let label = item.label
          if (currentRole === ROLE_KEPALA_SEKOLAH) {
            if (item.path === '/presensi') label = 'Monitoring Presensi'
            if (item.path === '/pengajuan-izin-dan-cuti') label = 'Persetujuan Izin/Cuti'
          }
          return {
            ...item,
            path,
            activePath: path,
            label,
          }
        }),
    }))
    .filter((section) => section.items.length > 0)

  const roleMap = {
    Superadmin: { roleBg: 'bg-purple-500/15 border border-purple-500/25', roleText: 'text-purple-700 dark:text-purple-300', roleDot: 'bg-purple-500 dark:bg-purple-400', icon: 'shield_person', avatarBg: 'bg-purple-700 text-white' },
    'Admin Unit': { roleBg: 'bg-blue-500/15 border border-blue-500/25', roleText: 'text-blue-700 dark:text-blue-300', roleDot: 'bg-blue-500 dark:bg-blue-400', icon: 'admin_panel_settings', avatarBg: 'bg-blue-700 text-white' },
    'Kepala Sekolah': { roleBg: 'bg-violet-500/15 border border-violet-500/25', roleText: 'text-violet-700 dark:text-violet-300', roleDot: 'bg-violet-500 dark:bg-violet-400', icon: 'school', avatarBg: 'bg-violet-700 text-white' },
    Guru: { roleBg: 'bg-sidebar-accent border border-sidebar-border', roleText: 'text-sidebar-accent-foreground', roleDot: 'bg-sidebar-ring', icon: 'person', avatarBg: 'bg-primary text-primary-foreground' },
    'Petugas Presensi': { roleBg: 'bg-teal-500/15 border border-teal-500/25', roleText: 'text-teal-700 dark:text-teal-300', roleDot: 'bg-teal-500 dark:bg-teal-400', icon: 'qr_code_scanner', avatarBg: 'bg-teal-700 text-white' },
  }
  const r = roleMap[currentRole] || roleMap['Kepala Sekolah'] || roleMap.Guru
  const displayName = currentUser?.name || selfStaff?.name || (currentRole === ROLE_SUPERADMIN ? 'Superadmin' : currentRole)
  const displayIdentifier = currentUser?.username || currentUser?.niy || currentUser?.email || selfStaff?.niy || selfStaff?.email || (currentRole === ROLE_SUPERADMIN ? 'superadmin@attinsumbar.sch.id' : '-')

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 flex w-[272px] max-w-[86vw] flex-col justify-between overflow-y-auto overscroll-contain bg-sidebar text-sidebar-foreground border-r border-sidebar-border pb-safe shadow-xl transition-transform duration-300 ease-out lg:w-[260px] lg:max-w-none lg:translate-x-0 lg:shadow-none ${
        open ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      <div className="flex flex-col">
        {/* Brand header */}
        <div className="min-h-16 py-2 px-4 flex items-center justify-between gap-2 border-b border-sidebar-border/80 sticky top-0 z-10 bg-sidebar">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-200/95 p-1.5 shadow-2xs border border-sidebar-border/40 flex items-center justify-center shrink-0">
              <img src={state?.settings?.logo || '/icons/logo-simpeg.png'} alt={state?.settings?.namaAplikasi || 'Attin Smartschool System'} className="w-full h-full object-contain" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-headline-sm text-[12.5px] font-bold text-sidebar-foreground tracking-tight leading-[1.15] [text-wrap:balance]">
                {state?.settings?.namaAplikasi || 'Attin Smartschool System'}
              </span>
              <span className="text-[10px] font-medium text-sidebar-foreground/60 leading-tight mt-0.5">Multi-Unit System</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onTutup}
            aria-label="Tutup menu"
            className="lg:hidden w-8 h-8 flex items-center justify-center rounded-lg text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <UnitScopeSelector />

        <nav className="flex flex-col gap-4 px-2.5 py-2">
          {visibleSections.map((section) => (
            <div key={section.label}>
              <div className="px-3 pb-1.5">
                <span className="text-[10px] font-bold text-sidebar-foreground/55 uppercase tracking-[0.14em]">
                  {section.label}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {section.items.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === berandaPath}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-[color,background-color,transform] duration-150 active:scale-[0.98] ${
                        isActive
                          ? 'text-primary-foreground font-semibold'
                          : 'text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent/70 font-medium'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="overview-sidebar-active-pill"
                            transition={SP_SPRING_TAB}
                            className="absolute inset-0 rounded-xl bg-primary shadow-sm ring-1 ring-primary/40"
                            aria-hidden="true"
                          />
                        )}
                        <span className={`relative z-10 material-symbols-outlined text-[19px] shrink-0 transition-opacity ${isActive ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'}`}>{item.icon}</span>
                        <span className="relative z-10 truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {appModeOfRole(currentRole) === MODE_MOBILE && (
          <div className="px-2.5 pt-3 pb-1 border-t border-sidebar-border/60 mt-2">
            <NavLink
              to="/mobile/home"
              onClick={onTutup}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 transition-all shadow-2xs"
            >
              <span className="material-symbols-outlined text-[19px] shrink-0">smartphone</span>
              <span className="truncate">Kembali ke Tampilan Mobile</span>
            </NavLink>
          </div>
        )}
      </div>

      <div className="p-3 border-t border-sidebar-border/80 bg-sidebar">
        <div className="flex items-center gap-2.5 p-2 rounded-xl bg-sidebar-accent/50 border border-sidebar-border shadow-2xs">
          <div className={`w-9 h-9 rounded-lg ${r.avatarBg || 'bg-primary text-primary-foreground'} flex items-center justify-center shrink-0 font-bold text-xs shadow-2xs`}>
            <span className="material-symbols-outlined text-[18px]">{r.icon || 'person'}</span>
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-xs font-semibold text-sidebar-foreground truncate" title={displayName}>
              {displayName}
            </span>
            <span className="text-[11px] text-sidebar-foreground/60 truncate" title={displayIdentifier}>
              {displayIdentifier}
            </span>
            <span className={`mt-1 self-start inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none ${r.roleBg} ${r.roleText}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${r.roleDot}`} />
              {currentRole}
            </span>
          </div>
          <UserMenu />
        </div>
      </div>
    </aside>
  )
}

export default DashboardNav

