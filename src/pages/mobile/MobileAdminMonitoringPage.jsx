import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional, selectUnitById, selectSelfStaff,
  selectCurrentUserRole, ROLE_SUPERADMIN,
} from '../../store/simPresStore.jsx'
import { tanggalPanjang, jamPendek, rentangPengajuan } from '../../data/presensiMobile.js'
import { todayWibISO } from '../../utils/dateWib.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { EmptyState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { AnimatedNumber, SP_EASE_OUT, SP_SPRING_TAB } from '../../components/ui/motion-primitives.jsx'

export default function MobileAdminMonitoringPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const selfStaff = state ? selectSelfStaff(state) : null
  const currentUserRole = state ? selectCurrentUserRole(state) : ''
  const isSuperadmin = currentUserRole === ROLE_SUPERADMIN

  const [searchTerm, setSearchTerm] = useState('')
  const [activeFilter, setActiveFilter] = useState('all')

  const userUnitId = selfStaff?.unitId || state?.currentUser?.unitId || (state?.units?.[0]?.id ?? 'sd')
  const unit = state ? selectUnitById(state, userUnitId) : null

  const scopedStaff = useMemo(() => {
    if (!state) return []
    if (isSuperadmin) return state.staff || []
    return (state.staff || []).filter((s) => s.unitId === userUnitId && s.status === 'Aktif')
  }, [state, isSuperadmin, userUnitId])

  const enrichedStaff = useMemo(() => {
    return scopedStaff.map((s) => {
      const masuk = s.masuk ? jamPendek(s.masuk) : null
      const pulang = s.pulang ? jamPendek(s.pulang) : null
      const isLate = Number(s.lateMinutes || 0) > 0
      const isAlpha = Boolean(s.alpha)

      const todayIso = todayWibISO(Date.now(), state?.settings?.zonaWaktu || 'WIB')
      const hasApprovedLeave = (state?.leaves || []).some((l) => {
        if (l.staffId !== s.id || l.status !== 'Disetujui') return false
        const range = rentangPengajuan(l)
        if (!range) return false
        return todayIso >= range.mulai && todayIso <= range.selesai
      })

      let statusCategory = 'belum'
      let statusLabel = 'Belum Hadir'
      let statusColor = 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border-[var(--sp-min-line)]'

      if (hasApprovedLeave) {
        statusCategory = 'izin'
        statusLabel = 'Izin / Cuti'
        statusColor = 'bg-[var(--sp-min-ice)] text-primary border-[var(--sp-min-ice-border)]'
      } else if (masuk) {
        if (isLate) {
          statusCategory = 'terlambat'
          statusLabel = `Terlambat ${s.lateMinutes}m`
          statusColor = 'bg-status-warning-soft text-status-warning-bright border-status-warning-border'
        } else {
          statusCategory = 'hadir'
          statusLabel = 'Tepat Waktu'
          statusColor = 'bg-status-success-soft text-status-success-text border-status-success-border'
        }
      } else if (isAlpha) {
        statusCategory = 'belum'
        statusLabel = 'Tanpa Keterangan'
        statusColor = 'bg-status-danger-soft text-status-danger-text border-status-danger-border'
      }

      return {
        ...s,
        masuk,
        pulang,
        isLate,
        statusCategory,
        statusLabel,
        statusColor,
      }
    })
  }, [scopedStaff, state?.leaves])

  const kpi = useMemo(() => {
    const total = enrichedStaff.length
    const hadir = enrichedStaff.filter((s) => s.statusCategory === 'hadir').length
    const terlambat = enrichedStaff.filter((s) => s.statusCategory === 'terlambat').length
    const izin = enrichedStaff.filter((s) => s.statusCategory === 'izin').length
    const belum = enrichedStaff.filter((s) => s.statusCategory === 'belum').length
    return { total, hadir, terlambat, izin, belum }
  }, [enrichedStaff])

  const filteredList = useMemo(() => {
    return enrichedStaff.filter((s) => {
      const matchSearch =
        searchTerm.trim() === '' ||
        s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        String(s.niy || '').toLowerCase().includes(searchTerm.toLowerCase())

      const matchFilter =
        activeFilter === 'all' ||
        (activeFilter === 'hadir' && (s.statusCategory === 'hadir' || s.statusCategory === 'terlambat')) ||
        (activeFilter === 'terlambat' && s.statusCategory === 'terlambat') ||
        (activeFilter === 'izin' && s.statusCategory === 'izin') ||
        (activeFilter === 'belum' && s.statusCategory === 'belum')

      return matchSearch && matchFilter
    })
  }, [enrichedStaff, searchTerm, activeFilter])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Memuat Monitoring" detail="Mengambil data kehadiran unit…" />
      </div>
    )
  }

  const hariIni = new Date()

  return (
    <div className="sp-page pb-8">
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[19px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Monitoring Kehadiran
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              {unit?.nama || 'Unit Sekolah'} • {tanggalPanjang(hariIni)}
            </span>
          </div>
        </div>
      </section>

      <div className="px-4 flex flex-col gap-4">
        {/* KPI Bento Soft Ice-Blue */}
        <section className="sp-card sp-bento-ice p-3.5">
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'Total', nilai: kpi.total, tone: 'text-sp-ink dark:text-white' },
              { label: 'Hadir', nilai: kpi.hadir, tone: 'text-status-success-text' },
              { label: 'Telat', nilai: kpi.terlambat, tone: 'text-status-warning-text' },
              { label: 'Belum', nilai: kpi.belum, tone: 'text-slate-500 dark:text-slate-300' },
            ].map((item) => (
              <div key={item.label} className="sp-bento-tile p-2.5 flex flex-col items-center justify-center">
                <AnimatedNumber
                  value={item.nilai}
                  className={`font-display-lg text-[19px] font-bold leading-tight tabular-nums ${item.tone}`}
                />
                <span className="font-label-sm text-[10.5px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Search Pill & Filter Bar */}
        <div className="flex flex-col gap-2.5">
          <div className="relative">
            <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-[17px]" />
            <input
              type="text"
              placeholder="Cari nama guru / NIY…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-11 pl-11 pr-4 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-primary transition-all"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 sp-x-scroll text-xs">
            {[
              { id: 'all', label: `Semua (${kpi.total})` },
              { id: 'hadir', label: `Hadir (${kpi.hadir + kpi.terlambat})` },
              { id: 'terlambat', label: `Terlambat (${kpi.terlambat})` },
              { id: 'izin', label: `Izin/Cuti (${kpi.izin})` },
              { id: 'belum', label: `Belum (${kpi.belum})` },
            ].map((tab) => {
              const active = activeFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`relative px-3.5 py-2 rounded-full font-label-sm text-[11.5px] font-semibold whitespace-nowrap transition-colors enabled:active:scale-[0.96] cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'bg-white dark:bg-card text-slate-600 dark:text-slate-300 border border-[var(--sp-min-line)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-admin-monitoring-filter-pill"
                      transition={SP_SPRING_TAB}
                      className="absolute inset-0 rounded-full bg-[var(--sp-min-navy)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Daftar Staf */}
        <div className="flex flex-col gap-2.5">
          {filteredList.length === 0 ? (
            <EmptyState
              ikon="person_search"
              judul="Tidak ada data pegawai"
              detail="Tidak ada pegawai yang cocok dengan filter atau kata kunci ini."
            />
          ) : (
            filteredList.map((s) => (
              <motion.div
                key={s.id}
                layout="position"
                transition={{ duration: 0.18, ease: SP_EASE_OUT }}
                className="sp-list-card flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <StaffAvatar
                    staff={s}
                    size="w-10 h-10"
                    textClass="font-label-sm text-xs font-bold"
                    ring="ring-1 ring-[var(--sp-min-line)]"
                  />
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="font-label-md text-[13px] font-bold text-sp-ink dark:text-white truncate">
                      {s.name}
                    </span>
                    <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {s.role || 'Guru/Pegawai'} • NIY {s.niy}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col items-end shrink-0 gap-1">
                  <span className={`px-2.5 py-0.5 rounded-full font-label-sm text-[10.5px] font-semibold border ${s.statusColor}`}>
                    {s.statusLabel}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {s.masuk ? `Masuk: ${s.masuk}` : 'Belum absen'}
                  </span>
                </div>
              </motion.div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
