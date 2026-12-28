import { useEffect, useState } from 'react'
import { ExternalLink, Link2, LoaderCircle, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ProBadge } from '@/components/ui/ProBadge'
import { useCapabilities, checkCapabilities, getCapabilitiesSnapshot } from '@/services/auth/capabilities'
import { canUseProFeature } from '@/config/entitlements'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'
import { copyText } from '@/lib/clipboard'
import { useLanguage } from '@/services/localization'
import { createShareLink, ShareLinkError } from '@/services/share/shareLinks'
import { buildPlayerBriefSharePayload } from '@/services/share/playerBriefShare'
import { resolvePackBranding } from '@/services/matchDayPack/branding'
import { createEmptyWorkspace } from '@/store/studioTeamSetup'
import type { Matchweek } from '@/domain'
import { useProjectStore } from '@/store/projectStore'
import { useStudioStore } from '@/store'
import { resolveMatchweekWorkspace } from '@/services/matchweek/references'
import { PlayerBriefView } from './PlayerBriefView'
import { matchweekToPlayerBrief } from '@/domain'

/**
 * Local-first Player Brief preview. Sharing is optional and reuses the existing
 * server-verified read-only share-link infrastructure; offline preview needs
 * no account, network or cloud access.
 */
export function PlayerBriefDialog({ matchweek, onClose }: { matchweek: Matchweek | null; onClose: () => void }) {
  const { t, language } = useLanguage()
  const brandKit = useProjectStore((state) => state.brandKit)
  const sessions = useProjectStore((state) => state.sessions)
  const squads = useStudioStore((state) => state.squads)
  const entitlement = useCapabilities()
  const allowed = canUseProFeature('share_link', entitlement)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    setLink('')
    setError('')
    setCopied(false)
    setOffline(typeof navigator !== 'undefined' && navigator.onLine === false)
  }, [matchweek?.id])

  if (!matchweek) return null
  const brief = matchweekToPlayerBrief(matchweek)
  const branding = resolvePackBranding(brandKit, { pro: allowed })

  const shareBrief = async () => {
    if (busy) return
    setOffline(typeof navigator !== 'undefined' && navigator.onLine === false)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError(t('You are offline. The Player Brief preview stays available on this device.'))
      return
    }
    let current = getCapabilitiesSnapshot()
    if (!canUseProFeature('share_link', current)) {
      await checkCapabilities({ force: true }).catch(() => false)
      current = getCapabilitiesSnapshot()
    }
    if (!canUseProFeature('share_link', current)) {
      openEarlyAccess('pro_feature')
      return
    }
    setBusy(true)
    setError('')
    try {
      const workspace = resolveMatchweekWorkspace(matchweek, sessions) ?? createEmptyWorkspace(matchweek.format)
      const payload = buildPlayerBriefSharePayload({ matchweek, workspace, squads, brandKit, language, isPro: allowed })
      const result = await createShareLink(payload)
      setLink(result.url)
    } catch (caught) {
      if (caught instanceof ShareLinkError && caught.code === 'pro_required') {
        void checkCapabilities({ force: true })
        setError(t('An active Pro subscription is required for Share Links.'))
      } else {
        setError(t('The Player Brief link could not be created. Your local preview is unchanged.'))
      }
    } finally {
      setBusy(false)
    }
  }

  const copyLink = async () => {
    if (link) setCopied(await copyText(link))
  }

  return <Dialog
    open
    onClose={onClose}
    size="lg"
    title={t('Interactive Match Day Brief')}
    description={t('Tabs, focus toggles, role search and printable role cards. The preview always works locally; sharing needs an active connection.')}
    footer={<>
      <Button variant="secondary" onClick={onClose} disabled={busy}>{t('Close')}</Button>
      {!link ? <Button onClick={() => { void shareBrief() }} disabled={busy || offline} data-player-brief-share="">
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Share2 className="size-4" aria-hidden="true" />}
        {busy ? t('Creating share link…') : t('Share read-only link')}
        {!allowed ? <ProBadge className="ms-0.5" /> : null}
      </Button> : null}
    </>}
  >
    <div className="grid gap-3" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <span data-player-brief-dialog-marker="" aria-hidden="true" className="hidden" />
      <div className="print:hidden" data-brief-share-tools="">
      {link ? <div className="rounded-xl border border-turf-400/30 bg-turf-400/[0.06] p-3">
        <p className="text-[11.5px] leading-5 text-ink-muted">{t('Your read-only Player Brief link is ready. Anyone with it can view this brief until the link expires.')}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input readOnly value={link} data-player-brief-share-url="" aria-label={t('Read-only Player Brief link')}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas/70 px-2.5 font-mono text-[10.5px] text-ink outline-none"
            onFocus={(event) => event.currentTarget.select()} />
          <Button size="sm" onClick={() => { void copyLink() }}>{copied ? t('Link copied') : t('Copy link')}</Button>
          <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-turf-200 hover:text-turf-100">
            <ExternalLink className="size-3.5" aria-hidden="true" />{t('Open brief')}
          </a>
        </div>
      </div> : null}
      {error ? <p role="alert" className="rounded-lg border border-gold-300/30 bg-gold-300/[0.05] px-3 py-2 text-[11.5px] leading-5 text-gold-100">{error}</p> : null}
      {offline ? <p role="status" className="flex items-center gap-2 rounded-lg border border-line bg-canvas/35 px-3 py-2 text-[11px] text-ink-muted">
        <Link2 className="size-3.5" aria-hidden="true" />{t('Local preview only — you are offline.')}
      </p> : null}
      </div>
      <PlayerBriefView brief={brief} branding={branding} shareUrl={link || null} />
    </div>
  </Dialog>
}
