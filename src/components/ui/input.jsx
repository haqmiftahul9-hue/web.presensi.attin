import * as React from 'react'
import { cn } from '@/lib/utils'

const BASE_CONTROL_CLS =
  'min-w-0 max-w-full box-border rounded-xl border border-input bg-background px-3 py-2 text-base sm:text-xs text-foreground placeholder:text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60'

function withDefaultWidth(className) {
  const hasWidth = typeof className === 'string' && /(?:^|\s)w-\S+/.test(className)
  return hasWidth ? className : cn('w-full', className)
}

export const Input = React.forwardRef(function Input({ className, type = 'text', ...props }, ref) {
  const isTemporal = type === 'date' || type === 'time' || type === 'month'
  return (
    <input
      ref={ref}
      type={type}
      className={cn(
        'min-h-[44px] h-11 sm:min-h-[36px] sm:h-9',
        isTemporal && 'appearance-none [&::-webkit-date-and-time-value]:text-left',
        BASE_CONTROL_CLS,
        withDefaultWidth(className),
      )}
      {...props}
    />
  )
})

export const Textarea = React.forwardRef(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn('min-h-[76px] resize-y', BASE_CONTROL_CLS, withDefaultWidth(className))} {...props} />
})

export const Select = React.forwardRef(function Select({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={cn('min-h-[44px] h-11 sm:min-h-[36px] sm:h-9', BASE_CONTROL_CLS, withDefaultWidth(className))} {...props}>
      {children}
    </select>
  )
})
