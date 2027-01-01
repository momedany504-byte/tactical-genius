import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'
import { BRAND } from '@/config/brand'
import { useLanguage } from '@/services/localization'

const RELEASES_API = 'https://api.github.com/repos/momedany504-byte/tactical-genius/releases/latest'

interface ReleaseAsset {
  name?: string
  browser_download_url?: string
}

interface LatestRelease {
  tag_name?: string
  html_url?: string
  assets?: ReleaseAsset[]
}

function parseVersion(v: string): number[] {
  return v.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
}

function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) return diff > 0
  }
  return false
}

export function UpdateBanner() {
  const { t, language } = useLanguage()
  const [update, setUpdate] = useState<{ version: string; url: string } | null>(null)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const ua = navigator.userAgent || ''
    const isTauri = '__TAURI_INTERNALS__' in window || '__TAURI__' in window
    const isAndroidApp = /;\s*wv\)/i.test(ua) || 'Capacitor' in window
    if (!isTauri && !isAndroidApp) return

    let active = true
    fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LatestRelease | null) => {
        if (!active || !data?.tag_name) return
        if (!isNewerVersion(data.tag_name, BRAND.version)) return

        const assets = data.assets ?? []
        const isAndroid = /android/i.test(ua)
        const match = isAndroid
          ? assets.find((a) => a.name?.toLowerCase().endsWith('.apk'))
          : assets.find((a) => /\.(exe|msi)$/i.test(a.name ?? ''))

        const url = match?.browser_download_url || data.html_url
        if (url) setUpdate({ version: data.tag_name, url })
      })
      .catch(() => { /* ignore offline errors */ })

    return () => { active = false }
  }, [])

  if (!update || dismissed) return null

  return (
    <div
      role="status"
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="flex items-center justify-between gap-3 border-b border-turf-400/30 bg-turf-400/10 px-4 py-2 text-[12px] text-ink"
    >
      <div className="flex items-center gap-2">
        <Download className="size-4 shrink-0 text-turf-300" aria-hidden="true" />
        <span>
          {language === 'ar'
            ? `في تحديث جديد متاح (${update.version})`
            : `A new update is available (${update.version})`}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <a
          href={update.url}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border border-turf-400/40 bg-turf-400/20 px-3 py-1 font-semibold text-turf-200 transition-colors hover:bg-turf-400/30"
        >
          {language === 'ar' ? 'تحميل التحديث' : t('Download')}
        </a>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t('Dismiss')}
          className="rounded p-1 text-ink-muted hover:text-ink"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}