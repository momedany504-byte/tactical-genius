import { useState, useSyncExternalStore } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { applyAppUpdate, getAppUpdateSnapshot, subscribeAppUpdate } from '@/lib/pwa'
import { useLanguage } from '@/services/localization'

/**
 * Subtle, non-blocking "Update Available" banner. The service worker waits
 * until the visitor chooses to refresh, so an update never interrupts a live
 * lecture or discards in-progress coaching work on its own.
 */
export function PwaUpdatePrompt() {
  const { t } = useLanguage()
  const available = useSyncExternalStore(subscribeAppUpdate, getAppUpdateSnapshot, () => false)
  const [dismissed, setDismissed] = useState(false)

  if (!available || dismissed) return null

  return (
    <div
      role="status"
      aria-live="polite"
      data-pwa-update=""
      className="tg-toast-in fixed bottom-4 left-1/2 z-[170] w-[min(26rem,calc(100vw-1.25rem))] -translate-x-1/2 rounded-2xl border border-turf-400/30 bg-[#0c1612]/95 p-3 shadow-panel backdrop-blur-xl sm:bottom-6"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          aria-hidden="true"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-turf-400/25 bg-turf-400/10 text-turf-300"
        >
          <RefreshCw className="size-4" strokeWidth={1.9} />
        </span>
        <div className="min-w-[9rem] flex-1">
          <p className="text-[12.5px] font-semibold leading-4 text-ink">{t('Update Available')}</p>
          <p className="mt-0.5 text-[11px] leading-4 text-ink-muted">
            {t('A new version is ready to load.')}
          </p>
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyAppUpdate()}
            className="inline-flex h-8 items-center rounded-lg bg-turf-400 px-3 text-[11.5px] font-bold text-canvas transition-colors hover:bg-turf-300"
          >
            {t('Refresh')}
          </button>
          <button
            type="button"
            aria-label={t('Dismiss')}
            title={t('Dismiss')}
            onClick={() => setDismissed(true)}
            className="inline-flex size-8 items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-white/[0.05] hover:text-ink"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
