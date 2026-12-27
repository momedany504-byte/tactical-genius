import { AlertTriangle, Check, HardDriveDownload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'
import { useProjectStore } from '@/store/projectStore'
import { useProjectFileTransfer } from './useProjectFileTransfer'

/**
 * Calm, compact local-save indicator used in the Dashboard and Studio
 * headers. No storage/database/vendor jargon.
 */
export function LocalSaveBadge({ className }: { className?: string }) {
  const { t } = useLanguage()
  const status = useProjectStore((state) => state.status)
  const saved = status === 'saved'
  const failed = status === 'error' || status === 'memory'
  const label = saved
    ? t('Saved on this device')
    : failed
      ? t('Save needs attention')
      : status === 'saving' || status === 'loading'
        ? t('Saving…')
        : t('Unsaved changes')
  return (
    <span
      data-local-save-badge={status}
      title={failed ? t('Local saving is unavailable. Export your projects as .json to keep a backup.') : label}
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium',
        failed ? 'border-gold-300/35 bg-gold-300/[0.07] text-gold-100' : 'border-line bg-surface/60 text-ink-muted',
        className,
      )}
    >
      {failed
        ? <AlertTriangle className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        : <Check className="size-3.5 shrink-0 text-turf-300" strokeWidth={2} aria-hidden="true" />}
      <span className="truncate">{label}</span>
    </span>
  )
}

/**
 * Non-crashing global warning shown if local saving fails (for example when
 * browser storage is full). Offers an immediate .json export instead of
 * silently dropping edits.
 */
export function LocalSaveWarning() {
  const { t } = useLanguage()
  const status = useProjectStore((state) => state.status)
  const error = useProjectStore((state) => state.error)
  const transfer = useProjectFileTransfer()
  if (status !== 'error' && status !== 'memory') return null
  return (
    <div role="alert" data-local-save-warning="" className="border-b border-gold-300/25 bg-gold-300/[0.07] px-4 py-2.5 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 text-[11.5px] leading-5 text-gold-100">
        <p className="flex min-w-0 items-start gap-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span>
            {t('Local saving is unavailable on this device. Export your projects as .json to keep a backup before leaving this page.')}
            {error && error !== 'Your work could not be saved on this device. Download a backup before leaving this page.' ? <span className="block text-[10.5px] text-gold-200/80"><bdi>{t(error)}</bdi></span> : null}
          </span>
        </p>
        <Button size="sm" variant="secondary" onClick={transfer.exportProject} data-warning-export-json="">
          <HardDriveDownload className="size-3.5" aria-hidden="true" />
          {t('Export projects as .json')}
        </Button>
        {transfer.input}
        {transfer.message ? <span role="status" className="basis-full text-[10.5px] text-gold-100">{transfer.message.text}</span> : null}
      </div>
    </div>
  )
}
