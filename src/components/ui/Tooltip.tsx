import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/cn'

type TooltipSide = 'top' | 'right' | 'bottom' | 'left'

export interface TooltipProps {
  /** Short visual hint. The trigger itself must still carry an accessible name. */
  content: ReactNode
  side?: TooltipSide
  children: ReactNode
  className?: string
}

interface TooltipPosition {
  top: number
  left: number
}

const GAP = 8
/** Minimum padding kept between a clamped tooltip and any viewport edge. */
const PAD = 8

/**
 * Lightweight visual tooltip rendered in a portal with fixed positioning so it
 * is never clipped by scrollable sidebars or dialogs. Tooltips are decorative
 * supplements; every trigger is required to expose its own accessible label.
 */
export function Tooltip({ content, side = 'top', children, className }: TooltipProps) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const tooltipRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<TooltipPosition | null>(null)

  const clampPlacement = useCallback(
    (current: TooltipPosition): TooltipPosition => {
      const element = tooltipRef.current
      const trigger = triggerRef.current
      if (!element || !trigger) return current
      const rect = element.getBoundingClientRect()
      const width = rect.width
      const height = rect.height
      if (width <= 0 || height <= 0) return current
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      const triggerRect = trigger.getBoundingClientRect()
      let { top, left } = current

      if (side === 'top' || side === 'bottom') {
        // Horizontally centered on the trigger: clamp the centre point.
        left = Math.min(Math.max(left, PAD + width / 2), viewportWidth - PAD - width / 2)
        if (side === 'top') {
          // style.top is the box's bottom edge.
          let topY = triggerRect.top - height - GAP
          if (topY < PAD) topY = triggerRect.bottom + GAP
          topY = Math.min(Math.max(topY, PAD), viewportHeight - PAD)
          top = topY + height
        } else {
          // style.top is the box's top edge.
          let topY = triggerRect.bottom + GAP
          if (topY + height > viewportHeight - PAD) topY = triggerRect.top - height - GAP
          topY = Math.min(Math.max(topY, PAD), viewportHeight - PAD - height)
          top = topY
        }
      } else if (side === 'left') {
        // style.left is the box's right edge.
        let x = triggerRect.left - width - GAP
        if (x < PAD) x = triggerRect.right + GAP
        x = Math.min(Math.max(x, PAD), viewportWidth - PAD - width)
        left = x + width
        top = Math.min(Math.max(top, PAD + height / 2), viewportHeight - PAD - height / 2)
      } else {
        // style.left is the box's left edge.
        let x = triggerRect.right + GAP
        if (x + width > viewportWidth - PAD) x = triggerRect.left - width - GAP
        x = Math.min(Math.max(x, PAD), viewportWidth - PAD - width)
        left = x
        top = Math.min(Math.max(top, PAD + height / 2), viewportHeight - PAD - height / 2)
      }
      return { top, left }
    },
    [side],
  )

  const show = useCallback(() => {
    const element = triggerRef.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    let top = rect.top + rect.height / 2
    let left = rect.left + rect.width / 2
    if (side === 'top') top = rect.top - GAP
    if (side === 'bottom') top = rect.bottom + GAP
    if (side === 'left') left = rect.left - GAP
    if (side === 'right') left = rect.right + GAP
    setPosition({ top, left })
    setOpen(true)
  }, [side])

  const hide = useCallback(() => setOpen(false), [])

  useLayoutEffect(() => {
    if (!open || !position) return
    const clamped = clampPlacement(position)
    setPosition((current) =>
      current && (current.top !== clamped.top || current.left !== clamped.left) ? clamped : current,
    )
  }, [open, position, clampPlacement])

  useEffect(() => {
    if (!open) return
    const handleViewportChange = () => setOpen(false)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('scroll', handleViewportChange, true)
    window.addEventListener('resize', handleViewportChange)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('scroll', handleViewportChange, true)
      window.removeEventListener('resize', handleViewportChange)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const translate =
    side === 'top'
      ? '-50%, -100%'
      : side === 'bottom'
        ? '-50%, 0'
        : side === 'left'
          ? '-100%, -50%'
          : '0, -50%'

  return (
    <span
      ref={triggerRef}
      className={cn('inline-flex', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {open && position
        ? createPortal(
            <span
              ref={tooltipRef}
              role="tooltip"
              aria-hidden="true"
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                transform: `translate(${translate})`,
              }}
              className="tg-fade-in pointer-events-none z-[90] max-w-60 whitespace-nowrap rounded-lg border border-line-strong bg-[#101a16] px-2.5 py-1.5 text-[11px] font-medium leading-4 text-ink shadow-panel"
            >
              {content}
            </span>,
            document.body,
          )
        : null}
    </span>
  )
}
