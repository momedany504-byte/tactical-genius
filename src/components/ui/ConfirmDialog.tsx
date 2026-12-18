import type { ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from './Button'
import { Dialog } from './Dialog'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  description?: string
  children?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  tone?: 'danger' | 'primary'
  confirmDataAttr?: string
  onConfirm: () => void
  onClose: () => void
}

/**
 * Accessible confirmation dialog for destructive or irreversible actions.
 * Explains consequences in the body and focuses the safe close control first.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'danger',
  confirmDataAttr = 'confirm-action',
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} data-cancel-confirm="">
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            {...{ [`data-${confirmDataAttr}`]: '' }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {tone === 'danger' ? (
        <div className="flex items-start gap-3 rounded-xl border border-red-400/20 bg-red-500/[0.06] px-3.5 py-3">
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-red-300"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-2 text-[12.5px] leading-5 text-ink-muted">{children}</div>
        </div>
      ) : (
        <div className="space-y-2 text-[12.5px] leading-5 text-ink-muted">{children}</div>
      )}
    </Dialog>
  )
}
