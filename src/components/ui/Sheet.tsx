import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { cn } from '@/lib/cn'

export interface SheetProps {
  open: boolean
  onClose: () => void
  /** id of the heading or label element that names this dialog. */
  labelledBy: string
  children: ReactNode
  id?: string
  className?: string
}

/**
 * Left-side modal drawer for compact viewports. Focus trapping, Escape,
 * scroll locking and focus restoration are handled by useFocusTrap; the
 * content is responsible for rendering a close button marked `data-autofocus`.
 */
export function Sheet({ open, onClose, labelledBy, children, id, className }: SheetProps) {
  const panelRef = useFocusTrap<HTMLDivElement>(open, { onEscape: onClose })

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-[65] lg:hidden">
      <div
        className="tg-fade-in absolute inset-0 bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={cn(
          'tg-sheet-panel absolute inset-y-0 left-0 flex w-[302px] max-w-[86vw] flex-col border-r border-line-strong bg-surface shadow-panel outline-none',
          className,
        )}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
