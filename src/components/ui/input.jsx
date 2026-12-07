import * as React from 'react'
import { cn } from '@/lib/utils'

const BASE_CONTROL_CLS =
  'rounded-xl border border-input bg-background px-3 py-2 text-base sm:text-xs text-foreground placeholder:text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60'

function withDefaultWidth(className) {
  const hasWidth = typeof className === 'string' && /(?:^|\s)w-\S+/.test(className)
  return hasWidth ? className : cn('w-full', className)
}

export const Input = React.forwardRef(function Input({ className, type = 'text', ...props }, ref) {
  return <input ref={ref} type={type} className={cn('h-10 sm:h-9', BASE_CONTROL_CLS, withDefaultWidth(className))} {...props} />
})

export const Textarea = React.forwardRef(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn('min-h-[76px] resize-y', BASE_CONTROL_CLS, withDefaultWidth(className))} {...props} />
})

export const Select = React.forwardRef(function Select({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={cn('h-10 sm:h-9', BASE_CONTROL_CLS, withDefaultWidth(className))} {...props}>
      {children}
    </select>
  )
})
