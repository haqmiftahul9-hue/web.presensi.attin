import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Icon from '../Icon.jsx'
import { AnimatedCollapse, SP_EASE_OUT, SP_SPRING_SNAPPY } from '../ui/motion-primitives.jsx'

const STATUS_STYLE = {
  menunggu: {
    icon: 'radio_button_unchecked',
    badge: 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border border-[var(--sp-min-line)]',
    label: 'Menunggu',
  },
  berjalan: {
    icon: 'progress_activity',
    badge: 'bg-[var(--sp-min-ice)] text-primary border border-[var(--sp-min-ice-border)]',
    label: 'Memeriksa',
  },
  berhasil: {
    icon: 'check_circle',
    badge: 'bg-status-success-soft text-status-success-text border border-status-success-border',
    label: 'Lolos',
  },
  gagal: {
    icon: 'cancel',
    badge: 'bg-status-danger-soft text-status-danger-text border border-status-danger-border',
    label: 'Gagal',
  },
}

function ValidationSteps({ langkah, statusPenutup, pesanPenutup }) {
  const reduce = useReducedMotion()

  return (
    <section className="sp-card p-4 flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--sp-min-line)]">
        <div className="flex flex-col gap-0.5">
          <span className="sp-swiss-overline text-slate-400 dark:text-slate-500">Protokol Verifikasi</span>
          <span className="font-headline-sm text-[15px] font-extrabold tracking-[-0.015em] text-sp-ink dark:text-white">Validasi Presensi</span>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full font-label-sm text-[11px] font-semibold shrink-0 transition-colors duration-200 ${
            statusPenutup === 'berhasil'
              ? 'bg-status-success-soft text-status-success-text'
              : statusPenutup === 'gagal'
                ? 'bg-status-danger-soft text-status-danger-text'
                : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400'
          }`}
        >
          {statusPenutup === 'berhasil' ? 'Tersimpan' : statusPenutup === 'gagal' ? 'Ditolak' : 'Belum Jalan'}
        </span>
      </div>

      <ol className="flex flex-col gap-3">
        {langkah.map((item, index) => {
          const gaya = STATUS_STYLE[item.status] || STATUS_STYLE.menunggu
          const isRunning = item.status === 'berjalan'
          return (
            <motion.li
              key={item.key}
              layout="position"
              className={`flex items-start gap-3 rounded-xl transition-colors duration-200 ${
                isRunning ? 'bg-[var(--sp-min-ice)]/45 p-2 -mx-2' : ''
              }`}
            >
              <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors duration-200 ${gaya.badge}`}>
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={item.status}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
                    transition={SP_SPRING_SNAPPY}
                    className="flex items-center justify-center"
                  >
                    <Icon name={gaya.icon} className={`text-[15px] ${isRunning ? 'animate-spin' : ''}`} />
                  </motion.span>
                </AnimatePresence>
              </span>
              <div className="flex flex-col min-w-0 flex-1 gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-body-md-medium text-[13px] font-bold tracking-[-0.01em] text-sp-ink dark:text-white">
                    <span className="font-mono text-[11px] text-slate-400 mr-1.5">0{index + 1}</span>
                    {item.judul}
                  </span>
                  <span className={`font-label-sm text-[10.5px] font-medium px-2.5 py-0.5 rounded-full shrink-0 transition-colors duration-200 ${gaya.badge}`}>
                    {gaya.label}
                  </span>
                </div>
                <span className="font-body-sm text-[12px] text-slate-500 dark:text-slate-400 leading-snug">{item.detail}</span>
              </div>
            </motion.li>
          )
        })}
      </ol>

      <AnimatedCollapse open={Boolean(pesanPenutup)}>
        {pesanPenutup && (
          <motion.p
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: SP_EASE_OUT }}
            className={`p-3 rounded-2xl font-body-sm text-[12px] flex items-start gap-2 leading-snug border ${
              statusPenutup === 'gagal'
                ? 'bg-status-danger-soft text-status-danger-bright border-status-danger-border'
                : statusPenutup === 'berhasil'
                  ? 'bg-status-success-soft text-status-success-bright border-status-success-border'
                  : 'bg-[var(--sp-min-muted)] text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)]'
            }`}
          >
            <Icon name={statusPenutup === 'gagal' ? 'error' : statusPenutup === 'berhasil' ? 'task_alt' : 'info'} className="text-[15px] shrink-0 mt-0.5" />
            <span>{pesanPenutup}</span>
          </motion.p>
        )}
      </AnimatedCollapse>
    </section>
  )
}

export default ValidationSteps
