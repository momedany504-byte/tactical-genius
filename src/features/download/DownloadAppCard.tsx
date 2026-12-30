import { Download, Monitor, Smartphone } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { isNativeApp } from '@/lib/api'
import { useLanguage } from '@/services/localization'

const WINDOWS_URL = 'https://github.com/momedany504-byte/tactical-genius/releases/latest/download/tactical-genius-windows-setup.exe'
const ANDROID_URL = 'https://github.com/momedany504-byte/tactical-genius/releases/latest/download/tactical-genius-android.apk'

/**
 * Prominent "Download App" card for web visitors.
 *
 * Hidden when running inside the native Capacitor (Android) or Tauri
 * (Windows) shells — `isNativeApp()` only detects those wrappers, so regular
 * desktop/mobile browsers and installed PWAs still see the card.
 *
 * When the user's OS is detected as Windows or Android, a single direct
 * download button is shown for that platform. On all other platforms both
 * direct Windows and Android options are shown.
 *
 * Both download buttons point directly at GitHub Releases
 * `latest/download/<asset>` so users never have to visit the GitHub web page.
 */
export function DownloadAppCard() {
  const { t } = useLanguage()
  if (isNativeApp()) return null

  const detected = detectPlatform()

  return (
    <Card className="tg-rise relative overflow-hidden p-5 sm:p-6" data-download-app="">
      <div className="tg-grid-overlay pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative">
        <div className="flex items-center gap-2">
          <Download className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-ink">{t('Download the app')}</h2>
        </div>
        <p className="mt-1.5 max-w-2xl text-[12px] leading-6 text-ink-muted">
          {t('Get the full Tactical Genius experience on your device — smooth, fast, and always ready with automatic local saving.')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {detected === 'windows' ? (
            <a
              href={WINDOWS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={getButtonClassName({ variant: 'primary', size: 'md' })}
            >
              <Monitor className="size-4" strokeWidth={2} aria-hidden="true" />
              {t('Download for Windows')}
            </a>
          ) : null}
          {detected === 'android' ? (
            <a
              href={ANDROID_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={getButtonClassName({ variant: 'primary', size: 'md' })}
            >
              <Smartphone className="size-4" strokeWidth={2} aria-hidden="true" />
              {t('Download for Android')}
            </a>
          ) : null}
          {detected === null ? (
            <>
              <a
                href={ANDROID_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={getButtonClassName({ variant: 'primary', size: 'md' })}
              >
                <Smartphone className="size-4" strokeWidth={2} aria-hidden="true" />
                {t('Download for Android')}
              </a>
              <a
                href={WINDOWS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={getButtonClassName({ variant: 'secondary', size: 'md' })}
              >
                <Monitor className="size-4" strokeWidth={2} aria-hidden="true" />
                {t('Download for Windows')}
              </a>
            </>
          ) : null}
        </div>
      </div>
    </Card>
  )
}

function detectPlatform(): 'windows' | 'android' | null {
  if (typeof navigator === 'undefined') return null
  const ua = navigator.userAgent
  if (/windows/i.test(ua)) return 'windows'
  if (/android/i.test(ua)) return 'android'
  return null
}
