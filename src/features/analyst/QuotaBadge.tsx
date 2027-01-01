import { useEffect, useState } from 'react'
import { Sparkles, Infinity as InfinityIcon } from 'lucide-react'
import { guestQuotaUsed, readGuestQuotaMirror, syncGuestQuotaFromServer, type GuestQuotaMirror } from '@/services/analysis/quota'
import { useLanguage } from '@/services/localization'

export function QuotaBadge({ isAdmin, isPro }: { isAdmin: boolean; isPro: boolean }) {
  const { t } = useLanguage()
  const [hasVip, setHasVip] = useState(false)
  const [mirror, setMirror] = useState<GuestQuotaMirror>(() => readGuestQuotaMirror())

  useEffect(() => {
    try {
      setHasVip(Boolean(window.localStorage.getItem('tg:vip:token')))
    } catch {
      setHasVip(false)
    }

    if (isAdmin || isPro) return

    let active = true
    void syncGuestQuotaFromServer({ isAdmin }).then((next) => {
      if (active) setMirror(next)
    })

    const onUpdate = () => {
      if (active) setMirror(readGuestQuotaMirror())
      try { setHasVip(Boolean(window.localStorage.getItem('tg:vip:token'))) } catch { /* ignore */ }
    }
    window.addEventListener('storage', onUpdate)
    window.addEventListener('tg:quota-updated', onUpdate)
    return () => {
      active = false
      window.removeEventListener('storage', onUpdate)
      window.removeEventListener('tg:quota-updated', onUpdate)
    }
  }, [isAdmin, isPro])

  const unlimited = isAdmin || isPro || hasVip
  const used = guestQuotaUsed(mirror) ?? 0

  return (
    <div
      data-ai-quota-badge=""
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-medium ${
        unlimited
          ? 'border-turf-400/40 bg-turf-400/10 text-turf-200'
          : 'border-line bg-surface/60 text-ink-muted'
      }`}
    >
      {unlimited ? (
        <>
          <InfinityIcon className="size-3.5 text-turf-300" aria-hidden="true" />
          <span>{t('AI Analyses')}: {t('Unlimited')}</span>
        </>
      ) : (
        <>
          <Sparkles className="size-3.5 text-turf-300" aria-hidden="true" />
          <span>{t('AI Analyses')}: <strong className="text-ink">{used} / {mirror.limit}</strong></span>
        </>
      )}
    </div>
  )
}