import { Download, Monitor, Smartphone } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { isNativeApp } from '@/lib/api'
import { useLanguage } from '@/services/localization'

export const RELEASES_URL = 'https://github.com/momedany504-byte/tactical-genius/releases/latest'

/**
 * Prominent "Download App" card for web visitors.
 *
 * Hidden when running inside the native Capacitor (Android) or Tauri
 * (Windows) shells — `isNativeApp()` only detects those wrappers, so regular
 * desktop/mobile browsers and installed PWAs still see the card. Both
 * download buttons point at the latest GitHub release. Layout is flex/grid
 * based so it wraps cleanly in LTR and RTL and on narrow screens.
 */
export function DownloadAppCard() {
  const { t } = useLanguage()
  if (isNativeApp()) return null

  return (
    <Card className="tg-rise relative overflow-hidden p-5 sm:p-6" data-download-app="">
      <div className="tg-grid-overlay pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative">
        <div className="flex items-center gap-2">
          <Download className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-ink">{t('Download the app')}</h2>
        </div>
        {/* Bilingual by design: both languages always shown, each in its own direction. */}
        <p className="mt-1.5 max-w-2xl text-[12px] leading-6 text-ink-muted">
          <span data-user-content="">Runs 100% offline with automatic local saving once installed.</span>{' '}
          <span className="text-ink-subtle" dir="rtl" lang="ar" data-user-content="">
            يعمل 100% دون اتصال مع حفظ تلقائي محلي بعد التثبيت.
          </span>
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={getButtonClassName({ variant: 'primary', size: 'md' })}
          >
            <Smartphone className="size-4" strokeWidth={2} aria-hidden="true" />
            {t('Android (.apk)')}
          </a>
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={getButtonClassName({ variant: 'secondary', size: 'md' })}
          >
            <Monitor className="size-4" strokeWidth={2} aria-hidden="true" />
            {t('Windows (.exe)')}
          </a>
        </div>
      </div>
    </Card>
  )
}