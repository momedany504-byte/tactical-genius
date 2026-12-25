import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { ToastContext } from './toastContext'
import type { ToastContextValue, ToastOptions, ToastTone } from './toastContext'

interface ToastRecord {
  id: number
  message: string
  tone: ToastTone
}

const DEFAULT_DURATION_MS = 3600

const TONE_STYLES: Record<ToastTone, string> = {
  success: 'border-turf-400/35',
  info: 'border-sky-400/30',
  error: 'border-red-400/40',
}

const TONE_ICONS = {
  success: CircleCheck,
  info: Info,
  error: CircleAlert,
} as const

const TONE_ICON_STYLES: Record<ToastTone, string> = {
  success: 'text-turf-300',
  info: 'text-sky-300',
  error: 'text-red-300',
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([])
  const toastsRef = useRef<ToastRecord[]>([])
  const nextIdRef = useRef(0)
  const timersRef = useRef(new Map<number, number>())

  const clearToastTimer = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const dismiss = useCallback((id: number) => {
    const current = toastsRef.current
    const next = current.filter((toast) => toast.id !== id)
    if (next.length !== current.length) {
      toastsRef.current = next
      setToasts(next)
    }
    clearToastTimer(id)
  }, [clearToastTimer])

  const notify = useCallback(
    (input: ToastOptions | string) => {
      const options: ToastOptions = typeof input === 'string' ? { message: input } : input
      const tone = options.tone ?? 'success'
      const durationMs = options.durationMs ?? DEFAULT_DURATION_MS
      const current = toastsRef.current
      const duplicate = current.find((toast) => toast.message === options.message && toast.tone === tone)
      if (duplicate) {
        // Refresh the active notification instead of stacking an identical one.
        clearToastTimer(duplicate.id)
        timersRef.current.set(duplicate.id, window.setTimeout(() => dismiss(duplicate.id), durationMs))
        return
      }

      nextIdRef.current += 1
      const id = nextIdRef.current
      const record: ToastRecord = {
        id,
        message: options.message,
        tone,
      }
      for (const dropped of current.slice(0, -1)) clearToastTimer(dropped.id)
      const next = [...current.slice(-1), record]
      toastsRef.current = next
      setToasts(next)
      timersRef.current.set(id, window.setTimeout(() => dismiss(id), durationMs))
    },
    [clearToastTimer, dismiss],
  )

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      timers.clear()
      toastsRef.current = []
    }
  }, [])

  const value = useMemo<ToastContextValue>(() => ({ notify }), [notify])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:left-auto sm:right-6 sm:items-end sm:px-0"
      >
        {toasts.map((toast) => {
          const ToneIcon = TONE_ICONS[toast.tone]
          return (
            <div
              key={toast.id}
              data-toast=""
              className={cn(
                'tg-toast-in pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-xl border bg-[#101a16] px-3.5 py-3 text-[12.5px] font-medium text-ink shadow-panel',
                TONE_STYLES[toast.tone],
              )}
            >
              <ToneIcon
                className={cn('mt-0.5 size-4 shrink-0', TONE_ICON_STYLES[toast.tone])}
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 leading-5">{toast.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                className="-mr-1 -mt-0.5 rounded-md p-1 text-ink-subtle transition-colors duration-150 hover:bg-white/[0.05] hover:text-ink"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
