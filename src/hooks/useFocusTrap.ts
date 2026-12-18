import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.hasAttribute('hidden') &&
      element.getClientRects().length > 0,
  )
}

export interface FocusTrapOptions {
  onEscape?: () => void
  /** Return focus to the element that was focused before the trap opened. Defaults to true. */
  restoreFocus?: boolean
}

/**
 * Modal focus management: moves focus inside the container, keeps Tab and
 * Shift+Tab cycling within it, closes on Escape, locks body scroll, and
 * restores focus to the previous element on cleanup.
 */
export function useFocusTrap<T extends HTMLElement>(
  active: boolean,
  options: FocusTrapOptions = {},
): RefObject<T | null> {
  const containerRef = useRef<T>(null)
  const onEscapeRef = useRef(options.onEscape)
  const restoreFocusRef = useRef(options.restoreFocus ?? true)

  useEffect(() => {
    onEscapeRef.current = options.onEscape
  }, [options.onEscape])

  useEffect(() => {
    restoreFocusRef.current = options.restoreFocus ?? true
  }, [options.restoreFocus])

  useEffect(() => {
    if (!active) return
    const container = containerRef.current
    if (!container) return

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const initialTarget =
      container.querySelector<HTMLElement>('[data-autofocus]') ?? getFocusable(container)[0] ?? container
    initialTarget.focus({ preventScroll: true })

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onEscapeRef.current?.()
        return
      }
      if (event.key !== 'Tab') return

      const items = getFocusable(container)
      if (items.length === 0) {
        event.preventDefault()
        container.focus()
        return
      }

      const first = items[0] as HTMLElement
      const last = items[items.length - 1] as HTMLElement
      const activeElement = document.activeElement

      if (event.shiftKey) {
        if (activeElement === first || !container.contains(activeElement)) {
          event.preventDefault()
          last.focus()
        }
      } else if (activeElement === last || !container.contains(activeElement)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.body.style.overflow = previousOverflow
      if (restoreFocusRef.current) {
        previouslyFocused?.focus({ preventScroll: true })
      }
    }
  }, [active])

  return containerRef
}
