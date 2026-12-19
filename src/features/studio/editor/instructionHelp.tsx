import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CircleHelp, X } from 'lucide-react'
import type { PlayerDuty, PlayerInstructionTag } from '@/domain'
import { useLanguage } from '@/services/localization'
import { PLAYER_INSTRUCTION_HELP } from './instructionHelpData'

interface PopoverPosition {
  top: number
  left: number
  maxHeight: number
}

const VIEWPORT_GUTTER = 12
const POPOVER_GAP = 8
const POPOVER_MAX_HEIGHT_RATIO = 0.72

export function InstructionHelp({ instruction }: { instruction: PlayerDuty | PlayerInstructionTag }) {
  const { language } = useLanguage()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<PopoverPosition | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const id = useId()
  const copy = PLAYER_INSTRUCTION_HELP[instruction]
  const isArabic = language === 'ar'
  const label = isArabic ? `شرح: ${copy.label}` : `Explain: ${copy.label}`

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    setPosition(null)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const popover = popoverRef.current
    if (!trigger || !popover) return

    const updatePosition = () => {
      const triggerRect = trigger.getBoundingClientRect()
      const popoverRect = popover.getBoundingClientRect()
      const viewportWidth = document.documentElement.clientWidth
      const viewportHeight = window.innerHeight
      const width = popoverRect.width
      const availableHeight = Math.min(viewportHeight - VIEWPORT_GUTTER * 2, viewportHeight * POPOVER_MAX_HEIGHT_RATIO)
      const naturalHeight = popover.scrollHeight
      const above = Math.max(0, triggerRect.top - VIEWPORT_GUTTER - POPOVER_GAP)
      const below = Math.max(0, viewportHeight - triggerRect.bottom - VIEWPORT_GUTTER - POPOVER_GAP)
      const fitsAbove = naturalHeight <= Math.min(above, availableHeight)
      const fitsBelow = naturalHeight <= Math.min(below, availableHeight)
      const placeAbove = fitsAbove || (!fitsBelow && above >= below)
      const maxHeight = Math.max(0, Math.min(placeAbove ? above : below, availableHeight))
      const panelHeight = Math.min(naturalHeight, maxHeight)
      const preferredStart = isArabic ? triggerRect.right - width : triggerRect.left
      const preferredEnd = isArabic ? triggerRect.left : triggerRect.right - width
      const minLeft = VIEWPORT_GUTTER
      const maxLeft = Math.max(minLeft, viewportWidth - width - VIEWPORT_GUTTER)
      const fitsHorizontally = (left: number) => left >= minLeft && left <= maxLeft
      const preferredLeft = fitsHorizontally(preferredStart)
        ? preferredStart
        : fitsHorizontally(preferredEnd)
          ? preferredEnd
          : Math.min(maxLeft, Math.max(minLeft, preferredStart))

      setPosition({
        top: placeAbove ? triggerRect.top - POPOVER_GAP - panelHeight : triggerRect.bottom + POPOVER_GAP,
        left: preferredLeft,
        maxHeight,
      })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    window.visualViewport?.addEventListener('resize', updatePosition)
    window.visualViewport?.addEventListener('scroll', updatePosition)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      window.visualViewport?.removeEventListener('resize', updatePosition)
      window.visualViewport?.removeEventListener('scroll', updatePosition)
    }
  }, [isArabic, open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [close, open])

  return <>
    <button
      ref={triggerRef}
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      onClick={() => setOpen((value) => !value)}
      className="inline-grid size-6 shrink-0 place-items-center rounded-full text-ink-subtle hover:bg-white/10 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-turf-300"
      title={isArabic ? 'عرض شرح التعليمات' : 'Show instruction explanation'}
    >
      {open ? <X className="size-3.5" aria-hidden="true" /> : <CircleHelp className="size-3.5" aria-hidden="true" />}
    </button>
    {open && typeof document !== 'undefined' ? createPortal(
      <div
        ref={popoverRef}
        id={id}
        role="dialog"
        aria-label={label}
        dir={isArabic ? 'rtl' : 'ltr'}
        lang={isArabic ? 'ar' : 'en'}
        style={{
          position: 'fixed',
          top: position?.top ?? 0,
          left: position?.left ?? VIEWPORT_GUTTER,
          width: 'min(20rem, calc(100vw - 24px))',
          maxHeight: position ? `${position.maxHeight}px` : '72dvh',
          visibility: position ? 'visible' : 'hidden',
        }}
        className="tg-fade-in z-[100] overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface p-3 text-start text-[12px] font-normal leading-6 text-ink shadow-panel [overflow-wrap:anywhere]"
      >
        <div className="flex items-start justify-end">
          <button
            type="button"
            onClick={() => close(true)}
            aria-label={isArabic ? 'إغلاق الشرح' : 'Close explanation'}
            className="-me-1 -mt-1 inline-grid size-7 shrink-0 place-items-center rounded-full text-ink-subtle hover:bg-white/10 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-turf-300"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <p className="px-1 pb-1">{isArabic ? copy.ar : copy.en}</p>
      </div>,
      document.body,
    ) : null}
  </>
}
