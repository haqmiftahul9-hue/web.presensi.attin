'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

const DEFAULT_DURATION = 4200
const MAX_TOASTS = 4

let counter = 0
let toastsState = []
const listeners = new Set()
const timers = new Map()

function emit() {
  const snapshot = [...toastsState]
  listeners.forEach((listener) => listener(snapshot))
}

function clearTimer(id) {
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
}

function scheduleDismiss(id, duration) {
  clearTimer(id)
  if (duration === Infinity || duration <= 0) return
  const timer = setTimeout(() => {
    toast.close(id)
  }, duration)
  timers.set(id, timer)
}

export const toast = {
  add({ id: customId, title, description, type = 'default', duration = DEFAULT_DURATION, actionProps, cancelProps } = {}) {
    counter += 1
    const id = customId || `toast-${Date.now()}-${counter}`
    const item = {
      id,
      title,
      description,
      type,
      duration,
      actionProps,
      cancelProps,
    }

    toastsState = [item, ...toastsState.filter((existing) => existing.id !== id)].slice(0, MAX_TOASTS)
    emit()
    scheduleDismiss(id, duration)
    return id
  },

  close(id) {
    if (!id) {
      timers.forEach((timer) => clearTimeout(timer))
      timers.clear()
      toastsState = []
      emit()
      return
    }
    clearTimer(id)
    const next = toastsState.filter((item) => item.id !== id)
    if (next.length !== toastsState.length) {
      toastsState = next
      emit()
    }
  },
}

function useToastList() {
  const [items, setItems] = React.useState(() => [...toastsState])

  React.useEffect(() => {
    listeners.add(setItems)
    return () => {
      listeners.delete(setItems)
    }
  }, [])

  return items
}

function ToastIcon({ type }) {
  if (type === 'success') {
    return (
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-success-soft text-status-success-text border border-status-success-border">
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M16.704 5.29a1 1 0 010 1.42l-7.25 7.25a1 1 0 01-1.414 0l-3.25-3.25a1 1 0 111.414-1.42l2.543 2.544 6.543-6.544a1 1 0 011.414 0z"
            clipRule="evenodd"
          />
        </svg>
      </span>
    )
  }

  if (type === 'error' || type === 'destructive') {
    return (
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border">
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M10 18a8 8 0 100-16 8 8 0 000 16zm-.75-11.5a.75.75 0 011.5 0v4.25a.75.75 0 01-1.5 0V6.5zm.75 7.75a1 1 0 100-2 1 1 0 000 2z"
            clipRule="evenodd"
          />
        </svg>
      </span>
    )
  }

  if (type === 'warning') {
    return (
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-warning-soft text-status-warning-text border border-status-warning-border">
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z"
            clipRule="evenodd"
          />
        </svg>
      </span>
    )
  }

  return (
    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary border border-primary-border">
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M18 10A8 8 0 112 10a8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
          clipRule="evenodd"
        />
      </svg>
    </span>
  )
}

export function Toaster({ className }) {
  const items = useToastList()

  if (items.length === 0) return null

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-center gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:items-end sm:px-6',
        className,
      )}
    >
      {items.map((item) => {
        const isError = item.type === 'error' || item.type === 'destructive'
        const isSuccess = item.type === 'success'
        const isWarning = item.type === 'warning'
        const hasTwoActions = Boolean(item.cancelProps && item.actionProps)
        const {
          children: actionChildren,
          className: actionClassName,
          onClick: actionOnClick,
          ...restActionProps
        } = item.actionProps || {}
        const {
          children: cancelChildren,
          className: cancelClassName,
          onClick: cancelOnClick,
          ...restCancelProps
        } = item.cancelProps || {}

        return (
          <div
            key={item.id}
            role={isError || isWarning ? 'alert' : 'status'}
            onMouseEnter={() => clearTimer(item.id)}
            onMouseLeave={() => scheduleDismiss(item.id, item.duration)}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm flex-col gap-3 rounded-2xl border bg-popover/95 p-3.5 text-popover-foreground shadow-lg backdrop-blur-md transition-all animate-sp-rise',
              isSuccess && 'border-status-success-border',
              isError && 'border-status-danger-border',
              isWarning && 'border-status-warning-border',
              !isSuccess && !isError && !isWarning && 'border-border',
            )}
          >
            <div className="flex items-start gap-3">
              <ToastIcon type={item.type} />
              <div className="min-w-0 flex-1">
                {item.title && (
                  <p className="text-[13px] font-semibold leading-snug text-popover-foreground">
                    {item.title}
                  </p>
                )}
                {item.description && (
                  <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                    {item.description}
                  </p>
                )}
              </div>
              {item.actionProps && !hasTwoActions && (
                <button
                  type="button"
                  onClick={(e) => {
                    actionOnClick?.(e)
                  }}
                  className={cn(
                    'shrink-0 self-center rounded-xl border border-border bg-secondary px-2.5 py-1 text-[11.5px] font-semibold text-secondary-foreground transition-colors hover:bg-accent cursor-pointer',
                    actionClassName,
                  )}
                  {...restActionProps}
                >
                  {actionChildren}
                </button>
              )}
              <button
                type="button"
                onClick={() => toast.close(item.id)}
                aria-label="Tutup notifikasi"
                className="shrink-0 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
            </div>
            {hasTwoActions && (
              <div className="flex items-center justify-end gap-2 pl-9">
                <button
                  type="button"
                  onClick={(e) => {
                    cancelOnClick?.(e)
                  }}
                  className={cn(
                    'rounded-xl border border-border bg-secondary px-3 py-1.5 text-[12px] font-semibold text-secondary-foreground transition-colors hover:bg-accent cursor-pointer',
                    cancelClassName,
                  )}
                  {...restCancelProps}
                >
                  {cancelChildren}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    actionOnClick?.(e)
                  }}
                  className={cn(
                    'rounded-xl bg-destructive px-3 py-1.5 text-[12px] font-semibold text-destructive-foreground transition-opacity hover:opacity-90 cursor-pointer',
                    actionClassName,
                  )}
                  {...restActionProps}
                >
                  {actionChildren}
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
