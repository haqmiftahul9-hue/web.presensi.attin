import { useId } from 'react'
import { motion } from 'framer-motion'
import Icon from '../Icon.jsx'
import { SP_SPRING_TAB } from '../ui/motion-primitives.jsx'

/**
 * Komponen kontrol ringan untuk tampilan mobile Swiss Bento.
 */
export function SwissSegmented({ value, onChange, options = [], className = '', layoutId }) {
  const autoId = useId()
  const pillId = layoutId || `swiss-segmented-${autoId}`

  return (
    <div
      role="tablist"
      className={`sp-swiss-segmented flex gap-1 p-1 rounded-[14px] bg-[var(--sp-min-ice)] dark:bg-slate-900/90 border border-[var(--sp-min-ice-border)] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(opt.value)}
            className={`relative flex-1 min-h-[38px] py-2 px-3 rounded-[10px] text-[12.5px] leading-[17px] flex items-center justify-center gap-1.5 transition-[color,transform] duration-150 ease-[var(--sp-ease-out)] enabled:active:scale-[0.96] cursor-pointer touch-manipulation select-none ${
              active
                ? 'text-[var(--sp-min-navy)] dark:text-white font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-sp-ink dark:hover:text-white font-medium'
            }`}
          >
            {active && (
              <motion.span
                layoutId={pillId}
                transition={SP_SPRING_TAB}
                className="absolute inset-0 rounded-[10px] bg-[var(--sp-surface,#ffffff)] dark:bg-card dark:border dark:border-[var(--sp-min-line)] shadow-xs"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1.5 min-w-0">
              {opt.icon && <Icon name={opt.icon} className="text-[16px] shrink-0" />}
              <span className="truncate">{opt.label}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function SwissFilterChip({ active = false, onClick, children, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 px-3.5 py-2 rounded-[11px] text-[12px] leading-[16px] font-medium transition-[background-color,color,border-color,transform,box-shadow] duration-150 ease-[var(--sp-ease-out)] enabled:active:scale-[0.96] cursor-pointer border touch-manipulation select-none ${
        active
          ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)] dark:border-primary/60 shadow-xs'
          : 'bg-[var(--sp-surface,#ffffff)] dark:bg-card text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)] hover:border-primary/50 dark:hover:border-primary/60'
      } ${className}`}
    >
      {children}
    </button>
  )
}
