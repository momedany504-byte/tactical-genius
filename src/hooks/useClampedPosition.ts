import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, RefObject } from 'react'

/** Minimum padding kept between a clamped popup and any viewport edge. */
const VIEWPORT_PAD = 8

export interface UseClampedPositionOptions {
  /** Whether the popup is currently open; placement only runs while open. */
  open: boolean
  /** Trigger element the popup is anchored to. */
  anchorRef: RefObject<HTMLElement | null>
  /** 'start' anchors the popup's start edge to the trigger's start edge; 'end' anchors end edges. */
  align?: 'start' | 'end'
  /** Distance between trigger and popup. */
  gap?: number
  /** Preferred side (below/above); flips when the preferred side would clip. */
  vertical?: 'below' | 'above'
  /** Positioned ancestor the returned offsets are relative to. Omit for fixed/portalled popups. */
  ownerRef?: RefObject<HTMLElement | null>
}

export interface UseClampedPositionResult<T extends HTMLElement> {
  /** Attach to the popup element; its ref is read to measure the rendered popup. */
  contentRef: RefObject<T | null>
  /** Inline `left`/`top` offsets keeping the popup inside the viewport bounds. */
  style: CSSProperties
}

function clamp(value: number, min: number, max: number): number {
  if (max <= min) return min
  return Math.min(Math.max(value, min), max)
}

/**
 * Keeps an absolutely positioned popup inside the viewport. Computes
 * left/right collision against the viewport edges with padding, respects the
 * document direction by anchoring to the start/end edge of the trigger, flips
 * below/above when the preferred side would clip, and re-places on scroll and
 * resize while the popup is open.
 */
export function useClampedPosition<T extends HTMLElement>({
  open,
  anchorRef,
  align = 'start',
  gap = 8,
  vertical = 'below',
  ownerRef,
}: UseClampedPositionOptions): UseClampedPositionResult<T> {
  const contentRef = useRef<T | null>(null)
  const [style, setStyle] = useState<CSSProperties>({})

  const place = useCallback(() => {
    if (!open) {
      setStyle({})
      return
    }
    const anchor = anchorRef.current
    const content = contentRef.current
    if (!anchor || !content) return
    const anchorRect = anchor.getBoundingClientRect()
    const contentRect = content.getBoundingClientRect()
    const width = contentRect.width
    const height = contentRect.height
    if (width <= 0 || height <= 0) return
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const rtl = document.documentElement.dir === 'rtl'

    const startEdge = rtl ? anchorRect.right : anchorRect.left
    const endEdge = rtl ? anchorRect.left : anchorRect.right
    let viewportLeft = align === 'end' ? endEdge - width : startEdge
    viewportLeft = clamp(viewportLeft, VIEWPORT_PAD, viewportWidth - width - VIEWPORT_PAD)

    let top: number
    if (vertical === 'above') {
      top = anchorRect.top - height - gap
      if (top < VIEWPORT_PAD) top = anchorRect.bottom + gap
    } else {
      top = anchorRect.bottom + gap
      if (top + height > viewportHeight - VIEWPORT_PAD) top = anchorRect.top - height - gap
    }
    top = clamp(top, VIEWPORT_PAD, Math.max(VIEWPORT_PAD, viewportHeight - height - VIEWPORT_PAD))

    const owner = ownerRef?.current
    const ownerRect = owner ? owner.getBoundingClientRect() : { left: 0, top: 0 }
    setStyle({ left: viewportLeft - ownerRect.left, top: top - ownerRect.top })
  }, [open, anchorRef, align, gap, vertical, ownerRef])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  return { contentRef, style }
}
