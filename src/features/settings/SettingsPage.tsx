import { useState, useEffect } from 'react'
import { BadgeCheck, Download, Key, ShieldCheck } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useLanguage } from '@/services/localization'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { isNativeApp } from '@/lib/api'
import { BrandKitCard } from './BrandKitCard'

const WINDOWS_URL = 'https://github.com/momedany504-byte/tactical-genius/releases/latest/download/tactical-genius-windows-setup.exe'
const ANDROID_URL = 'https://github.com/momedany504-byte/tactical-genius/releases/latest/download/tactical-genius-android.apk'

/** User-facing copy for each server error code. Keys never leak internals. */
const REDEEM_ERROR_MESSAGES: Record<string, string> = {
  gift_not_found: 'Gift code not found. Check for look-alike characters — lowercase L (l) vs one (1), and O vs zero (0).',
  gift_used: 'This gift code has already been redeemed. Each code works once only.',
  invalid_code: 'That does not look like a valid gift code. Copy it exactly as issued.',
  invalid_request: 'That does not look like a valid gift code. Copy it exactly as issued.',
  gift_not_configured: 'Gift redemption is not available right now. Please try again later.',
  gift_unavailable: 'Gift redemption is temporarily unavailable. Please try again.',
}

/**
 * Local-first Club Identity + gift-code redemption.
 *
 * Everything here works for guests with no account or email. The Club Brand
 * Kit is the single foundation card; below it a single-use gift code can be
 * redeemed to unlock unlimited AI analysis on this device. Codes are issued
 * separately (PC-only, via scripts/create-gift.mjs) and verified server-side.
 */
export function SettingsPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('Club Identity'))
  const [redeemCode, setRedeemCode] = useState('')
  const [redeemMessage, setRedeemMessage] = useState('')
  const [redeemBusy, setRedeemBusy] = useState(false)
  const [online, setOnline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine)

  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const handleRedeem = async () => {
    const code = redeemCode.trim()
    if (!code) { setRedeemMessage('Enter a gift code first.'); return }
    if (!online) { setRedeemMessage('You are offline. Connect to the internet to redeem a gift code.'); return }
    setRedeemBusy(true)
    setRedeemMessage('')
    try {
      const response = await fetch('/api/redeem-gift', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      })
      const body = await response.json().catch(() => null) as { ok?: boolean; token?: string; error?: string; message?: string } | null
      if (!response.ok || body?.ok !== true) {
        setRedeemMessage(REDEEM_ERROR_MESSAGES[body?.error ?? ''] ?? 'The gift code could not be redeemed.')
        return
      }
      setRedeemCode('')
      setRedeemMessage('Gift code redeemed. Unlimited AI is active on this device.')
      try { window.localStorage.setItem('tg:vip:token', body.token ?? '') } catch { /* best effort */ }
    } catch {
      setRedeemMessage('The gift code could not be redeemed. Please try again.')
    } finally {
      setRedeemBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-[960px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow={t('Workspace')}
          title={t('Club Identity')}
          icon={BadgeCheck}
          description={t('Your club identity and local workspace preferences. No account is needed.')}
        />
        <BrandKitCard />

        <Card className="p-5 sm:p-6" data-gift-redeem="">
          <div className="flex items-center gap-2">
            <Key className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-ink">{t('Gift code — unlimited AI')}</h2>
          </div>
          <p className="mt-1 text-[11px] leading-5 text-ink-muted">
            {t('Redeem a single-use gift code to unlock unlimited AI analysis on this device. Codes are issued separately and have no expiry unless stated.')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              aria-label={t('Gift code')}
              type="text"
              maxLength={128}
              value={redeemCode}
              onChange={(event) => setRedeemCode(event.target.value)}
              placeholder={t('Enter gift code')}
              className="h-10 min-w-0 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink"
            />
            <Button
              disabled={redeemBusy || !redeemCode.trim() || !online}
              onClick={handleRedeem}
              data-redeem-gift=""
            >
              {redeemBusy ? t('Redeeming…') : t('Redeem')}
            </Button>
            {redeemMessage ? (
              <p className={`mt-2 rounded-lg px-3 py-2 text-[11px] leading-5 ${redeemMessage.startsWith('Gift code redeemed') ? 'border-turf-400/25 bg-turf-400/[0.04] text-turf-200' : 'border-gold-300/25 bg-gold-300/[0.04] text-gold-200'}`}>
                {redeemMessage}
              </p>
            ) : null}
          </div>
        </Card>

        {!isNativeApp() ? (
          <Card className="p-5 sm:p-6" data-settings-download="">
            <div className="flex items-center gap-2">
              <Download className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-ink">{t('Download the app')}</h2>
            </div>
            <p className="mt-1 text-[11px] leading-5 text-ink-muted">
              {t('Get the full Tactical Genius experience on your device — smooth, fast, and always ready with automatic local saving.')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={ANDROID_URL} target="_blank" rel="noopener noreferrer" className={getButtonClassName({ variant: 'secondary', size: 'sm' })}>
                {t('Download for Android')}
              </a>
              <a href={WINDOWS_URL} target="_blank" rel="noopener noreferrer" className={getButtonClassName({ variant: 'secondary', size: 'sm' })}>
                {t('Download for Windows')}
              </a>
            </div>
          </Card>
        ) : null}

        <Card className="p-5 sm:p-6" data-account-local-first="">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-ink">{t('Local-first')}</h2>
          </div>
          <p className="mt-1 text-[11px] leading-5 text-ink-muted">
            {t('Your boards, squads and settings save automatically to this device. Nothing is sent to a server unless you choose to export or share.')}
          </p>
        </Card>
      </div>
    </div>
  )
}
