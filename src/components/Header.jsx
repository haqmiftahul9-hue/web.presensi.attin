import { useNavigate } from 'react-router-dom'
import {
  useSimPres, selectCurrentUser, selectActiveUnitLabel, selectIsAllUnits,
  selectSearchTerm, hasMenuPermission, selectPendingManualApprovalsCount,
} from '../store/simPresStore.jsx'
import { ThemeToggle } from './ui/ThemeToggle.jsx'
import { AppearanceSettings } from './ui/AppearanceSettings.jsx'

/**
 * Header portal.
 *
 * - >= 1024px (lg): tinggi tetap 64px, pencarian penuh, konten mulai setelah
 *   sidebar.
 * - < 1024px      : tombol hamburger membuka drawer navigasi, pencarian menyempit,
 *   blok nama aplikasi disembunyikan agar baris tidak berdesakan.
 *
 * Tidak ada fixed width: headernya selalu mengikuti lebar viewport.
 */
function Header({ onBukaMenu } = {}) {
  const navigate = useNavigate()
  const { state, dispatch } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const settings = state.settings
  const searchTerm = selectSearchTerm(state)
  const canOpenSettings = hasMenuPermission(state, 'pengaturanGlobal')
  const canOpenLeaves = hasMenuPermission(state, 'pengajuanIzinCuti')
  const canOpenApprovals = hasMenuPermission(state, 'attendanceApprovals')
  const canOpenManual = hasMenuPermission(state, 'presensiManual')
  const pendingManualCount = canOpenApprovals ? selectPendingManualApprovalsCount(state) : 0
  const notifTarget = canOpenLeaves
    ? '/pengajuan-izin-dan-cuti'
    : canOpenApprovals
      ? '/attendance-approvals'
      : canOpenManual
        ? '/presensi-manual'
        : null

  return (
    <header className="sp-portal-header fixed top-0 left-0 right-0 lg:left-[260px] z-40 flex items-center justify-between gap-3 bg-card/95 backdrop-blur-md border-b border-border px-4 md:px-6 pt-safe shadow-xs">
      <div className="flex items-center gap-2.5 flex-1 max-w-xl">
        <button
          type="button"
          onClick={onBukaMenu}
          aria-label="Buka menu navigasi"
          className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
        >
          <span className="material-symbols-outlined text-[20px]">menu</span>
        </button>

        <div className="relative w-full">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px] pointer-events-none">search</span>
          <input
            aria-label="Cari pegawai, NIY, atau data presensi"
            className="w-full h-9 pl-9 pr-12 bg-card border border-input hover:border-primary/60 focus:border-ring focus:ring-1 focus:ring-ring rounded-lg text-xs md:text-sm text-foreground placeholder:text-muted-foreground outline-none transition-all shadow-2xs"
            placeholder="Cari pegawai, NIY, atau data presensi..."
            type="search"
            value={searchTerm}
            onChange={(e) => dispatch({ type: 'SET_SEARCH_TERM', payload: e.target.value })}
          />
          <kbd className="hidden sm:inline-flex absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground bg-muted border border-border rounded shadow-2xs pointer-events-none">
            /
          </kbd>
        </div>
      </div>

       <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <ThemeToggle size="sm" />
        <AppearanceSettings size="sm" />

        {canOpenSettings && (
          <button
            type="button"
            onClick={() => navigate('/pengaturan-global')}
            aria-label="Pengumuman dan Pengaturan"
            className="relative hidden sm:flex w-9 h-9 rounded-lg border border-border bg-card items-center justify-center text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-all shadow-2xs cursor-pointer"
            title="Pengumuman & Pesan Internal"
          >
            <span className="material-symbols-outlined text-[19px]">chat</span>
          </button>
        )}

        {notifTarget && (
          <button
            type="button"
            onClick={() => navigate(notifTarget)}
            aria-label="Notifikasi pengajuan"
            className="relative w-9 h-9 rounded-lg border border-border bg-card flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-all shadow-2xs cursor-pointer"
            title={notifTarget === '/presensi-manual' ? 'Status Pengajuan Presensi Manual' : 'Notifikasi & Pengajuan Menunggu'}
          >
            <span className="material-symbols-outlined text-[19px]">notifications</span>
            {pendingManualCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center leading-none">
                {pendingManualCount > 99 ? '99+' : pendingManualCount}
              </span>
            )}
          </button>
        )}

        <div className="h-5 w-px bg-border mx-1 hidden sm:block" />

        <div className="flex items-center gap-2.5 px-2.5 py-1 rounded-lg border border-border bg-card/80 hover:bg-card transition-colors">
          <div className="w-7 h-7 rounded-lg bg-white p-1 shadow-2xs flex items-center justify-center border border-border/40 shrink-0">
            <img
              src={settings?.logo || '/icons/logo-simpeg.png'}
              alt={settings?.namaAplikasi || 'Attin Smartschool System'}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="hidden lg:flex flex-col text-left max-w-[180px]">
            <span className="text-[11.5px] font-semibold text-foreground leading-tight truncate">
              {settings?.namaAplikasi || 'Attin Smartschool System'}
            </span>
            <span className="text-[11px] font-medium text-muted-foreground leading-tight truncate">
              {selectIsAllUnits(state) ? (settings?.namaYayasan || 'Yayasan Pendidikan') : selectActiveUnitLabel(state)}
            </span>
          </div>
        </div>
      </div>

      <span className="sr-only">{currentUser?.name || ''}</span>
    </header>
  )
}

export default Header