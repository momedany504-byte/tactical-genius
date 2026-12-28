import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface PopoverMenuProps {
  /** Accessible name and tooltip for the menu trigger. */
  label: string
  trigger: ReactNode
  children: ReactNode | ((close: () => void) => ReactNode)
  align?: 'start' | 'end'
  triggerClassName?: string
  menuClassName?: string
  'data-testid'?: string
}

/**
 * Compact, dismissible toolbar menu. It closes on outside pointer input and
 * Escape, restores trigger focus, and renders above the pitch without clipping.
 */
export function PopoverMenu({
  label,
  trigger,
  children,
  align = 'start',
  triggerClassName,
  menuClassName,
  'data-testid': dataTestId,
}: PopoverMenuProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div ref={rootRef} className="relative" data-testid={dataTestId}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={label}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-canvas/40 px-2.5 text-[10.5px] font-semibold text-ink-muted transition-colors hover:border-line-strong hover:text-ink',
          open && 'border-turf-400/40 bg-turf-400/10 text-turf-100',
          triggerClassName,
        )}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={cn(
            'tg-dropdown-in absolute top-[calc(100%+0.4rem)] z-50 grid min-w-[220px] gap-0.5 rounded-xl border border-line-strong bg-[#0f1814] p-1.5 shadow-panel',
            align === 'end' ? 'end-0' : 'start-0',
            menuClassName,
          )}
        >
          {typeof children === 'function' ? children(close) : children}
        </div>
      ) : null}
    </div>
  )
}

/** Shared menu row styling for compact toolbar dropdown actions. */
export const toolbarMenuItemClassName =
  'flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11.5px] font-medium text-ink-muted outline-none transition-colors hover:bg-white/[0.05] hover:text-ink focus-visible:bg-white/[0.06] focus-visible:text-ink disabled:pointer-events-none disabled:opacity-45'
