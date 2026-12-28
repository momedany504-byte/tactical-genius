import { useId } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { cn } from '@/lib/cn'
import { IconButton } from './IconButton'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}

const SIZE_CLASSES: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
}

export function Dialog({ open, onClose, title, description, children, footer, size = 'md' }: DialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const panelRef = useFocusTrap<HTMLDivElement>(open, { onEscape: onClose })

  if (!open) return null

  return createPortal(
    <div data-dialog-root="" className="fixed inset-0 z-[70] flex items-end justify-center p-3 sm:items-center sm:p-6">
      <div
        data-dialog-overlay=""
        className="tg-fade-in absolute inset-0 bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        data-dialog-panel=""
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'tg-dialog-panel relative flex max-h-[min(88dvh,760px)] w-full flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-panel outline-none',
          SIZE_CLASSES[size],
        )}
      >
        <div data-dialog-header="" className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold tracking-[-0.02em] text-ink sm:text-lg">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-[12.5px] leading-5 text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton
            label="Close dialog"
            icon={X}
            size="sm"
            onClick={onClose}
            className="-mr-1 shrink-0"
            data-autofocus
          />
        </div>

        <div data-dialog-body="" className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">{children}</div>

        {footer ? (
          <div data-dialog-footer="" className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}
