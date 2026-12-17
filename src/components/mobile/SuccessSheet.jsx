import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Icon from '../Icon.jsx'
import { SP_EASE_OUT, SP_SPRING_SHEET, SP_SPRING_SNAPPY } from '../ui/motion-primitives.jsx'

function SuccessSheet({ terbuka, judul, detail, baris = [], onTutup, onRiwayat }) {
  const reduce = useReducedMotion()

  return (
    <AnimatePresence>
      {terbuka && (
        <div className="absolute inset-0 z-[60] flex items-end justify-center overflow-hidden">
          <motion.button
            type="button"
            onClick={onTutup}
            aria-label="Tutup konfirmasi"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: SP_EASE_OUT }}
            className="absolute inset-0 bg-[#0f172a]/55 backdrop-blur-[3px]"
          />

          <motion.div
            initial={reduce ? { opacity: 0 } : { y: '100%' }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { y: '100%' }}
            transition={reduce ? { duration: 0.15 } : SP_SPRING_SHEET}
            drag={reduce ? false : 'y'}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.5 }}
            dragMomentum={false}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 400) {
                onTutup?.()
              }
            }}
            style={{ touchAction: 'pan-x' }}
            className="relative w-full bg-white dark:bg-card rounded-t-[28px] px-5 pt-6 pb-7 shadow-[0_-12px_40px_rgba(16,31,106,0.14)] border-t border-[var(--sp-min-line)]"
          >
            <span
              className="absolute left-1/2 -translate-x-1/2 top-2.5 w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700 cursor-grab active:cursor-grabbing"
              aria-hidden="true"
            />

            <div className="flex flex-col items-center text-center gap-2">
              <motion.span
                initial={reduce ? false : { scale: 0.75, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ ...SP_SPRING_SNAPPY, delay: reduce ? 0 : 0.08 }}
                className="w-14 h-14 rounded-full bg-status-success-soft border border-status-success-border flex items-center justify-center"
              >
                <Icon name="task_alt" className="text-status-success-text text-[28px]" />
              </motion.span>
              <span className="font-headline-sm text-[17px] text-sp-ink dark:text-white font-bold">{judul}</span>
              {detail && <span className="font-body-sm text-[12.5px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">{detail}</span>}
            </div>

            {baris.length > 0 && (
              <div className="mt-4 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] py-1 divide-y divide-[var(--sp-min-line)]">
                {baris.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className="font-body-sm text-[12.5px] text-slate-500 dark:text-slate-400 shrink-0">{item.label}</span>
                    <span className="font-body-md-medium text-[13px] text-sp-ink dark:text-white font-semibold text-right min-w-0 tabular-nums">{item.nilai}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={onRiwayat}
                className="sp-btn flex-1 px-4 py-3 bg-[var(--sp-min-muted)] text-sp-ink dark:text-white font-label-md text-[13px] font-semibold rounded-full border border-[var(--sp-min-line)] enabled:active:scale-[0.96] transition-transform duration-150 cursor-pointer"
              >
                Lihat Riwayat
              </button>
              <button
                type="button"
                onClick={onTutup}
                className="sp-btn flex-1 px-4 py-3 bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold rounded-full enabled:active:scale-[0.96] transition-transform duration-150 cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export default SuccessSheet
