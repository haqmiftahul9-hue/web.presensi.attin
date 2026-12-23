import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  useSimPres, selectCurrentUser, selectCurrentUserRole, hasMenuPermission, MENU_OPTIONS,
  selectCanSwitchUnit, selectActiveUnitId, selectActiveUnitLabel, selectUnitOptionsById, ALL_UNITS,
  selectCanChangeOwnPassword, performLogout, selectAppHomePath, ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT, ROLE_PETUGAS_PRESENSI, ROLE_KEPALA_SEKOLAH, selectSelfStaff,
  appModeOfRole, MODE_MOBILE, selectSafeSchoolUrgentCount, selectSafeSchoolOpenCount,
  selectActionablePendingLeavesCount, selectUnitPendingRppCount, selectPendingManualApprovalsCount,
} from '../store/simPresStore.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import { buildUserMenuItems } from './userMenuItems.js'
import { AnimatedPopover, SP_SPRING_TAB } from './ui/motion-primitives.jsx'

// Sidebar hanya milik aplikasi desktop. Role Guru/Pegawai tidak pernah
// merendernya: Layout mengarahkan role mobile ke /mobile/* sebelum sidebar
// tampil, dan tiap item tetap disaring lewat hasMenuPermission.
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
    label: 'Akademik',
    items: [
      { path: '/akademik/kelas', label: 'Kelas', icon: 'meeting_room', activePath: '/akademik/kelas', menuKey: 'akademikKelas', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH] },
      { path: '/akademik/mata-pelajaran', label: 'Mata Pelajaran', icon: 'menu_book', activePath: '/akademik/mata-pelajaran', menuKey: 'akademikMapel', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH] },
      { path: '/akademik/jadwal-pelajaran', label: 'Jadwal Pelajaran', icon: 'calendar_view_week', activePath: '/akademik/jadwal-pelajaran', menuKey: 'akademikJadwal', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH] },
      { path: '/akademik/jurnal-mengajar', label: 'Jurnal Guru & Pegawai', icon: 'edit_note', activePath: '/akademik/jurnal-mengajar', menuKey: 'akademikJurnal', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH] },
      { path: '/akademik/rpp-rpm', label: 'RPP / RPM Semester', icon: 'upload_file', activePath: '/akademik/rpp-rpm', menuKey: 'akademikRpp', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH] },
    ],
  },
  {
    label: 'Kesiswaan',
    items: [
      { path: '/kesiswaan/data-siswa', label: 'Data Siswa', icon: 'school', activePath: '/kesiswaan/data-siswa', menuKey: 'kesiswaanSiswa', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH] },
      { path: '/kesiswaan/kehadiran-siswa', label: 'Kehadiran Siswa', icon: 'fact_check', activePath: '/kesiswaan/kehadiran-siswa', menuKey: 'kesiswaanKehadiran', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH] },
      { path: '/kesiswaan/sekolah-aman', label: 'Sekolah Aman', icon: 'shield_with_heart', activePath: '/kesiswaan/sekolah-aman', menuKey: 'sekolahAman', allowedRoles: [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH] },
    ],
  },
  {
    label: 'Presensi & Operasional',
    items: [
      { path: '/piket-gerbang', label: 'Piket Gerbang', icon: 'door_front', activePath: '/piket-gerbang', menuKey: 'piketGerbang', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI] },
      { path: '/presensi', label: 'Presensi', icon: 'timer', activePath: '/presensi', menuKey: 'presensi' },
      { path: '/presensi-scan', label: 'Scan Presensi (Kios)', icon: 'qr_code_scanner', activePath: '/presensi-scan', menuKey: 'presensi', allowedRoles: [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_PETUGAS_PRESENSI] },
      { path: '/presensi-manual', label: 'Presensi Manual', icon: 'edit_calendar', activePath: '/presensi-manual', menuKey: 'presensiManual' },
      { path: '/attendance-approvals', label: 'Persetujuan Presensi', icon: 'check_circle', activePath: '/attendance-approvals', menuKey: 'attendanceApprovals', allowedRoles: [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH] },
      { path: '/edit-presensi', label: 'Edit Presensi', icon: 'edit', activePath: '/edit-presensi', menuKey: 'editPresensi' },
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
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-sidebar-accent/50 hover:bg-sidebar-accent border border-sidebar-border text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer shadow-2xs"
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
            <motion.span
              animate={{ rotate: open ? 180 : 0 }}
              transition={{ duration: 0.18 }}
              className="material-symbols-outlined text-sidebar-foreground/50 text-[18px]"
            >
              expand_more
            </motion.span>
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

// Menu titik tiga pada kartu pengguna. Isinya ditentukan per role di bawah,
// jadi menambah role cukup menambah aturan filter, bukan mengubah markup.
// - Superadmin   : Aktivitas Saya, Keluar. Tanpa "Profil Saya" maupun ikon
//                  profilnya, dan tanpa "Ganti Password" karena akun pusat
//                  tidak boleh mengganti sandinya dari menu pengguna
//                  (lihat selectCanChangeOwnPassword di auth store).
// - Role lain    : Profil Saya, Ganti Password, Keluar.
function UserMenu() {
  const { state, dispatch } = useSimPres()
  const navigate = useNavigate()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)
  const canSeeSafeSchool = currentRole === ROLE_SUPERADMIN || currentRole === ROLE_KEPALA_SEKOLAH
  const safeSchoolUrgent = canSeeSafeSchool ? selectSafeSchoolUrgentCount(state) : 0
  const safeSchoolOpen = canSeeSafeSchool ? selectSafeSchoolOpenCount(state) : 0
  const pendingLeavesCount = canSeeSafeSchool ? selectActionablePendingLeavesCount(state) : 0
  const pendingRppCount = [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH].includes(currentRole)
    ? selectUnitPendingRppCount(state)
    : 0
  const pendingManualCount = [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH].includes(currentRole)
    ? selectPendingManualApprovalsCount(state)
    : 0
  const canChangePassword = selectCanChangeOwnPassword(state)
  const isSuperadmin = currentRole === ROLE_SUPERADMIN

  const displayName = currentUser?.name || selfStaff?.name || (currentRole === ROLE_SUPERADMIN ? 'Superadmin' : currentRole)
  const displayIdentifier = currentUser?.username || currentUser?.niy || currentUser?.email || selfStaff?.niy || selfStaff?.email || (currentRole === ROLE_SUPERADMIN ? 'superadmin@attinsumbar.sch.id' : '-')

  const [open, setOpen] = useState(false)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onClickOutside)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const closeMenu = () => setOpen(false)

  const goToProfile = () => {
    closeMenu()
    if (appModeOfRole(currentRole) === MODE_MOBILE) {
      navigate('/mobile/profil')
    } else if (hasMenuPermission(state, 'dataGuruPegawai')) {
      navigate('/data-guru-dan-pegawai')
    } else {
      navigate('/dashboard')
    }
  }

  const goToMyActivity = () => {
    closeMenu()
    const name = encodeURIComponent(displayName)
    navigate(`/log-aktivitas?pengguna=${name}`)
  }

  const openChangePassword = () => {
    closeMenu()
    dispatch({ type: 'REQUEST_PASSWORD_CHANGE' })
  }

  const requestLogout = () => {
    closeMenu()
    setShowLogoutConfirm(true)
  }

  const confirmLogout = () => {
    setShowLogoutConfirm(false)
    performLogout(dispatch)
    navigate('/login', { replace: true })
  }

  const itemHandlers = {
    profile: goToProfile,
    activity: goToMyActivity,
    password: openChangePassword,
    logout: requestLogout,
  }
  const menuItems = buildUserMenuItems({ isSuperadmin, canChangePassword }).map((item) => ({
    ...item,
    onSelect: itemHandlers[item.key],
  }))

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Menu pengguna"
        aria-label="Menu pengguna"
        aria-haspopup="menu"
        aria-expanded={open}
        className="p-1 rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-[20px]">more_vert</span>
      </button>

      <AnimatedPopover
        open={open}
        role="menu"
        ariaLabel="Menu pengguna"
        origin="bottom right"
        offsetY={6}
        className="absolute bottom-full right-0 mb-2 z-50 w-[220px] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl backdrop-blur-xl"
      >
        <div className="border-b border-border/80 px-3 py-2.5 bg-muted/20">
          <p className="truncate text-xs font-semibold text-foreground">
            {displayName}
          </p>
          <p className="truncate text-[11px] font-medium text-muted-foreground mt-0.5">
            {displayIdentifier}
          </p>
        </div>

        <div className="p-1">
          {menuItems.map((item, index) => (
            <div key={item.key}>
              {item.destructive && index > 0 ? <div className="my-1 border-t border-border" /> : null}
              <button
                type="button"
                role="menuitem"
                onClick={item.onSelect}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-medium transition-colors cursor-pointer ${
                  item.destructive
                    ? 'text-destructive hover:bg-destructive/10'
                    : 'text-foreground hover:bg-accent hover:text-accent-foreground'
                }`}
              >
                <span className={`material-symbols-outlined text-[17px] ${item.destructive ? 'text-destructive' : 'text-muted-foreground'}`}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            </div>
          ))}
        </div>
      </AnimatedPopover>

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
    </div>
  )
}

function SidebarNav({ open = false, onTutup } = {}) {
  const { state } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)
  const canSeeSafeSchool = currentRole === ROLE_SUPERADMIN || currentRole === ROLE_KEPALA_SEKOLAH
  const safeSchoolUrgent = canSeeSafeSchool ? selectSafeSchoolUrgentCount(state) : 0
  const safeSchoolOpen = canSeeSafeSchool ? selectSafeSchoolOpenCount(state) : 0
  const pendingLeavesCount = canSeeSafeSchool ? selectActionablePendingLeavesCount(state) : 0
  const pendingRppCount = [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH].includes(currentRole)
    ? selectUnitPendingRppCount(state)
    : 0
  const pendingManualCount = [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH].includes(currentRole)
    ? selectPendingManualApprovalsCount(state)
    : 0
  // Item beranda memakai path mode milik role: Superadmin -> /superadmin,
  // Admin Unit & Petugas & Kepala Sekolah -> /dashboard.
  const berandaPath = currentRole === ROLE_SUPERADMIN ? '/superadmin' : '/dashboard'
  const visibleSections = navSections
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => {
          if (!hasMenuPermission(state, item.menuKey)) return false
          if (item.onlyRole && item.onlyRole !== currentRole) return false
          if (item.allowedRoles && !item.allowedRoles.includes(currentRole)) return false
          return true
        })
        .map((item) => {
          const path = item.path === 'BERANDA' ? berandaPath : item.path
          let label = item.label
          if (currentRole === ROLE_KEPALA_SEKOLAH) {
            if (item.path === '/presensi') label = 'Monitoring Presensi'
            if (item.path === '/pengajuan-izin-dan-cuti') label = 'Persetujuan Izin/Cuti'
            if (item.path === '/attendance-approvals') label = 'Persetujuan Presensi'
          }
          if (currentRole === ROLE_ADMIN_UNIT) {
            if (item.path === '/rekap-dan-laporan') label = 'Rekap Presensi'
            if (item.path === '/presensi-manual') label = 'Pengajuan Presensi Manual'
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
    <>
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[272px] max-w-[86vw] flex-col justify-between overflow-y-auto overscroll-contain bg-sidebar text-sidebar-foreground border-r border-sidebar-border pb-safe shadow-xl transition-transform duration-300 ease-out lg:w-[260px] lg:max-w-none lg:translate-x-0 lg:shadow-none ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-hidden={!open ? undefined : undefined}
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
                              layoutId="portal-sidebar-active-pill"
                              transition={SP_SPRING_TAB}
                              className="absolute inset-0 rounded-xl bg-primary shadow-sm ring-1 ring-primary/40"
                              aria-hidden="true"
                            />
                          )}
                          <span className={`relative z-10 material-symbols-outlined text-[19px] shrink-0 transition-opacity ${isActive ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'}`}>{item.icon}</span>
                          <span className="relative z-10 truncate flex-1">{item.label}</span>
                          {item.menuKey === 'akademikRpp' && pendingRppCount > 0 && (
                            <span
                              className={`relative z-10 shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                              }`}
                            >
                              {pendingRppCount}
                            </span>
                          )}
                          {item.menuKey === 'attendanceApprovals' && pendingManualCount > 0 && (
                            <span
                              className={`relative z-10 shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {pendingManualCount}
                            </span>
                          )}
                          {item.menuKey === 'pengajuanIzinCuti' && canSeeSafeSchool && pendingLeavesCount > 0 && (
                            <span
                              className={`relative z-10 shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {pendingLeavesCount}
                            </span>
                          )}
                          {item.menuKey === 'sekolahAman' && canSeeSafeSchool && (safeSchoolUrgent > 0 || safeSchoolOpen > 0) && (
                            <span
                              className={`relative z-10 shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                                safeSchoolUrgent > 0
                                  ? 'bg-red-600 text-white'
                                  : isActive
                                    ? 'bg-white/20 text-white'
                                    : 'bg-primary/15 text-primary'
                              }`}
                            >
                              {safeSchoolUrgent > 0 ? `${safeSchoolUrgent} Mendesak` : safeSchoolOpen}
                            </span>
                          )}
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

        {/* User Card footer */}
        <div className="p-3 border-t border-sidebar-border/80 bg-sidebar">
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-sidebar-accent/50 border border-sidebar-border shadow-2xs">
            <div className={`w-9 h-9 rounded-lg ${r.avatarBg || 'bg-primary text-primary-foreground'} flex items-center justify-center shrink-0 font-bold text-xs shadow-2xs`}>
              <span className="material-symbols-outlined text-[18px]">{r.icon || 'person'}</span>
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span className="text-xs font-semibold text-sidebar-foreground truncate" title={displayName}>
                {displayName}
              </span>
              <span
                className="text-[11px] text-sidebar-foreground/60 truncate"
                title={displayIdentifier}
              >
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
    </>
  )
}

export default SidebarNav