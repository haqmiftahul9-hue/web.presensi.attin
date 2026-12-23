import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  useSimPres, selectAppMode, selectAppHomePath, selectCurrentUserRole, selectActiveUnitId,
  hasPermission, MODE_MOBILE, ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ALL_UNITS,
} from './store/simPresStore.jsx'
import SidebarNav from './components/Sidebar.jsx'
import Header from './components/Header.jsx'
import { AnimatedPageOutlet, SP_EASE_OUT } from './components/ui/motion-primitives.jsx'
import { fetchAttendanceFromSupabase, subscribeAttendance } from './services/attendanceRealtimeService.js'
import { attendanceApprovalService } from './services/attendanceApprovalService.js'

/**
 * Kerangka aplikasi desktop (Superadmin/Admin Unit/Petugas).
 *
 * Responsive, bukan "diperkecil":
 *  - >= 1024px (lg): sidebar tetap 260px seperti biasa, konten digeser 260px.
 *  - < 1024px      : sidebar menjadi drawer (buka/tutup lewat tombol hamburger),
 *                    konten memakai 100% lebar layar dan mengalir normal.
 *
 * Tidak ada transform scale, zoom, atau max-width tetap yang mengecilkan
 * halaman: halaman panjang tetap di-scroll seperti aplikasi mobile biasa.
 * Role mobile (Guru/Pegawai) dialihkan ke modul mobile-nya.
 */
function Layout() {
  const { state, dispatch } = useSimPres()
  const location = useLocation()
  const [drawerOpen, setDrawerOpen] = useState(false)

  // Sinkronisasi presensi real-time dari Supabase (untuk admin/superadmin).
  useEffect(() => {
    if (!state?.currentUser || state.currentUser.role === 'Guru' || state.currentUser.role === 'Pegawai') return
    let mounted = true
    const sync = async () => {
      const rows = await fetchAttendanceFromSupabase()
      if (mounted && rows.length) dispatch({ type: 'SYNC_ATTENDANCE', payload: rows })
    }
    sync()
    const unsub = subscribeAttendance(sync)
    const id = setInterval(sync, 30000)
    return () => { mounted = false; unsub(); clearInterval(id) }
  }, [state?.currentUser?.id])

  // Sinkronisasi antrean persetujuan presensi manual agar badge & halaman selalu segar.
  useEffect(() => {
    const role = selectCurrentUserRole(state)
    if (!state?.currentUser || ![ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH, ROLE_ADMIN_UNIT].includes(role)) return
    let mounted = true
    const activeUnitId = selectActiveUnitId(state)
    const syncApprovals = async () => {
      try {
        const params = { order: 'created_at.desc' }
        if (role !== ROLE_SUPERADMIN && activeUnitId && activeUnitId !== ALL_UNITS) {
          params.unit_id = activeUnitId
        }
        const rows = await attendanceApprovalService.listApprovals(params)
        if (mounted && Array.isArray(rows)) {
          dispatch({ type: 'SYNC_ATTENDANCE_APPROVALS', payload: rows })
        }
      } catch {
        /* ignore offline fallback */
      }
    }
    syncApprovals()
    const timer = setInterval(syncApprovals, 30000)
    return () => { mounted = false; clearInterval(timer) }
  }, [state?.currentUser?.id, state?.currentUser?.role, state?.currentUser?.unitId])

  // Tutup drawer setiap pindah halaman, seperti aplikasi native.
  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  // Kunci scroll body saat drawer terbuka agar halaman di belakang tidak
  // ikut bergeser mengikuti jari.
  useEffect(() => {
    if (!drawerOpen) return undefined
    const sebelumnya = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = sebelumnya
    }
  }, [drawerOpen])

  if (selectAppMode(state) === MODE_MOBILE && !hasPermission(state, selectCurrentUserRole(state), 'dashboard', 'view')) {
    return <Navigate to={selectAppHomePath(state)} replace />
  }

  return (
    <div className="min-h-[100dvh] bg-background overflow-x-clip">
      <SidebarNav open={drawerOpen} onTutup={() => setDrawerOpen(false)} />

      {/* Lapisan gelap saat drawer terbuka (hanya layar kecil). */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.button
            type="button"
            aria-label="Tutup menu navigasi"
            onClick={() => setDrawerOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: SP_EASE_OUT }}
            className="fixed inset-0 z-40 bg-primary/50 backdrop-blur-[1px] lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Hanya di layar kecil: sidebar tidak lagi menggeser konten. */}
      <div className="lg:pl-[260px] min-h-[100dvh] flex flex-col">
        <Header onBukaMenu={() => setDrawerOpen(true)} />
        <main className="sp-portal-main w-full flex-1 bg-background min-h-[100dvh]">
          <AnimatedPageOutlet />
        </main>
      </div>
    </div>
  )
}

export default Layout