import * as React from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { SP_SPRING_TAB } from './motion-primitives.jsx'

const TabsContext = React.createContext(null)

export function TabsList({ className, children, layoutId, ...props }) {
  const autoId = React.useId()
  const indicatorId = layoutId || `tabs-indicator-${autoId}`

  return (
    <TabsContext.Provider value={indicatorId}>
      <div
        role="tablist"
        className={cn(
          'inline-flex w-full items-center gap-1 rounded-2xl border border-border bg-muted/60 p-1 text-muted-foreground',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </TabsContext.Provider>
  )
}

export function TabsTrigger({ active = false, className, children, ...props }) {
  const indicatorId = React.useContext(TabsContext)

  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={cn(
        'relative inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-[color,background-color,transform] duration-150 ease-[var(--sp-ease-out)] select-none enabled:active:scale-[0.96] touch-manipulation cursor-pointer',
        active
          ? 'text-primary-foreground'
          : 'text-muted-foreground hover:text-foreground hover:bg-background/60',
        className,
      )}
      {...props}
    >
      {active && (
        <motion.span
          layoutId={indicatorId || 'tabs-active-pill'}
          transition={SP_SPRING_TAB}
          className="absolute inset-0 rounded-xl bg-primary shadow-xs"
          aria-hidden="true"
        />
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">{children}</span>
    </button>
  )
}
