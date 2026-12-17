import { motion, useReducedMotion } from 'framer-motion'
import { useSimPres, selectTotalPegawai, selectJumlahHadir, selectJumlahTerlambat, selectJumlahAlpha, selectRataRataTerlambat } from '../store/simPresStore.jsx'
import { AnimatedNumber, SP_EASE_OUT } from '../components/ui/motion-primitives.jsx'

const STAGGER_DELAYS = [0, 0.045, 0.085, 0.115]

function StatCards() {
  const { state } = useSimPres()
  const reduce = useReducedMotion()
  // Semua angka dari selector store (satu sumber data).
  const total = selectTotalPegawai(state)
  const hadir = selectJumlahHadir(state)
  const terlambat = selectJumlahTerlambat(state)
  const alpha = selectJumlahAlpha(state)
  const rataRataTerlambat = selectRataRataTerlambat(state)

  const rate = total > 0 ? ((hadir / total) * 100).toFixed(1) : '0.0'

  const cardMotion = (index) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: {
      duration: reduce ? 0.14 : 0.24,
      delay: reduce ? 0 : STAGGER_DELAYS[index] ?? 0,
      ease: SP_EASE_OUT,
    },
  })

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
      {/* 1. Total Pegawai */}
      <motion.div
        {...cardMotion(0)}
        className="sp-card-hover bg-card rounded-xl border border-border p-5 shadow-xs hover:shadow-sm flex flex-col justify-between"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Pegawai</span>
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-2xs">
            <span className="material-symbols-outlined text-[20px]">groups</span>
          </div>
        </div>
        <div className="mt-3">
          <AnimatedNumber value={total} className="text-3xl font-bold tracking-tight text-foreground font-headline-lg" />
          <div className="mt-2.5 flex items-center">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-primary/10 text-primary border border-primary/20">
              <span className="material-symbols-outlined text-[13px]">arrow_upward</span>
              +4 staf baru bulan ini
            </span>
          </div>
        </div>
      </motion.div>

      {/* 2. Hadir Hari Ini */}
      <motion.div
        {...cardMotion(1)}
        className="sp-card-hover bg-card rounded-xl border border-border p-5 shadow-xs hover:shadow-sm flex flex-col justify-between"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Hadir Hari Ini</span>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-2xs">
            <span className="material-symbols-outlined text-[20px]">check_circle</span>
          </div>
        </div>
        <div className="mt-3">
          <AnimatedNumber value={hadir} className="text-3xl font-bold tracking-tight text-foreground font-headline-lg" />
          <div className="mt-2.5 flex items-center">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              {rate}% tingkat kehadiran
            </span>
          </div>
        </div>
      </motion.div>

      {/* 3. Terlambat Hari Ini */}
      <motion.div
        {...cardMotion(2)}
        className="sp-card-hover bg-card rounded-xl border border-border p-5 shadow-xs hover:shadow-sm flex flex-col justify-between"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Terlambat</span>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-2xs">
            <span className="material-symbols-outlined text-[20px]">schedule</span>
          </div>
        </div>
        <div className="mt-3">
          <AnimatedNumber value={terlambat} className="text-3xl font-bold tracking-tight text-foreground font-headline-lg" />
          <div className="mt-2.5 flex items-center">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 tabular-nums">
              <span className="material-symbols-outlined text-[13px]">timer</span>
              Rata-rata {rataRataTerlambat} menit
            </span>
          </div>
        </div>
      </motion.div>

      {/* 4. Alpha Hari Ini */}
      <motion.div
        {...cardMotion(3)}
        className="sp-card-hover bg-card rounded-xl border border-border p-5 shadow-xs hover:shadow-sm flex flex-col justify-between"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Alpha / Belum</span>
          <div className="w-10 h-10 rounded-xl bg-destructive/10 border border-destructive/20 flex items-center justify-center text-destructive shadow-2xs">
            <span className="material-symbols-outlined text-[20px]">person_off</span>
          </div>
        </div>
        <div className="mt-3">
          <AnimatedNumber
            value={alpha}
            className={`text-3xl font-bold tracking-tight font-headline-lg ${alpha > 0 ? 'text-destructive' : 'text-foreground'}`}
          />
          <div className="mt-2.5 flex items-center">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-destructive/10 text-destructive border border-destructive/20">
              <span className="material-symbols-outlined text-[13px]">info</span>
              Menunggu konfirmasi
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

export default StatCards
