import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Pause, Play, RotateCcw, Shield, Target, Users } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import type { SharedBoardPayload } from '@/services/share/sharePayload'
import { useLanguage } from '@/services/localization'
import {
  formationSnapshotMarkers,
  listPlayerRoleCards,
  packCopy,
  roleCardForPlayer,
} from '@/services/matchDayPack'
import type { FormationSnapshotMarker, PlayerRoleCard } from '@/services/matchDayPack'
import { PitchSnapshotSvg } from './PitchSnapshotSvg'

function markerAtFrame(
  markers: readonly FormationSnapshotMarker[],
  payload: SharedBoardPayload,
  frameIndex: number,
  progress: number,
): FormationSnapshotMarker[] {
  const frames = payload.workspace.simulation?.frames ?? []
  if (!frames.length) return [...markers]
  const current = frames[Math.min(frameIndex, frames.length - 1)]!
  const next = frames[Math.min(frameIndex + 1, frames.length - 1)]!
  return markers.map((marker) => {
    const from = current.players[marker.key] ?? [marker.x, marker.y]
    const to = frameIndex + 1 < frames.length ? (next.players[marker.key] ?? from) : from
    return {
      ...marker,
      x: from[0] + (to[0] - from[0]) * progress,
      y: from[1] + (to[1] - from[1]) * progress,
    }
  })
}

function initialPlayerParam(): string | null {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('player')
}

/**
 * No-login mobile Match Day Brief. It is intentionally a single column with a
 * read-only formation, tappable player-focus card, and keyframe preview.
 */
export function MobileMatchDayBrief({ payload }: { payload: SharedBoardPayload }) {
  const { t, language } = useLanguage()
  const copy = packCopy(language)
  const workspace = payload.workspace
  const [selectedKey, setSelectedKey] = useState<string | null>(initialPlayerParam)
  const selectedCard = useMemo(
    () => roleCardForPlayer(listPlayerRoleCards(workspace, payload.squads, language), selectedKey),
    [workspace, payload.squads, language, selectedKey],
  )
  const cards = useMemo(() => listPlayerRoleCards(workspace, payload.squads, language), [workspace, payload.squads, language])
  const baseMarkers = useMemo(() => formationSnapshotMarkers(workspace, payload.squads, language), [workspace, payload.squads, language])
  const frames = workspace.simulation?.frames ?? []
  const [frameIndex, setFrameIndex] = useState(0)
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const frameIndexRef = useRef(0)
  frameIndexRef.current = frameIndex

  useEffect(() => {
    if (!playing || frames.length < 2) return
    let raf = 0
    let started = performance.now()
    let fromIndex = frameIndexRef.current
    if (fromIndex >= frames.length - 1) { fromIndex = 0; setFrameIndex(0) }
    const duration = Math.max(0.3, frames[fromIndex]?.duration ?? 1) * 1000
    const tick = (now: number) => {
      const elapsed = now - started
      if (elapsed >= duration) {
        const next = fromIndex + 1
        if (next >= frames.length - 1) {
          setFrameIndex(frames.length - 1)
          setProgress(0)
          setPlaying(false)
          return
        }
        fromIndex = next
        setFrameIndex(next)
        started = now
        setProgress(0)
        raf = requestAnimationFrame(tick)
        return
      }
      setProgress(elapsed / duration)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, frames])

  const markers = useMemo(
    () => frames.length ? markerAtFrame(baseMarkers, payload, frameIndex, progress) : baseMarkers,
    [baseMarkers, frameIndex, frames, payload, progress],
  )
  const ball = frames[frameIndex]?.ball
  const selectPlayer = (card: PlayerRoleCard) => {
    setSelectedKey(card.slotId)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('player', card.slotId)
      window.history.replaceState({}, '', url.toString())
    }
  }
  const togglePlayback = () => {
    if (playing) { setPlaying(false); return }
    if (frameIndex >= frames.length - 1) { setFrameIndex(0); setProgress(0) }
    setPlaying(true)
  }
  const replay = () => {
    setFrameIndex(0)
    setProgress(0)
    setPlaying(frames.length > 1)
  }

  const branding = payload.branding ?? (payload.playerBrief ? {
    ...payload.playerBrief.branding,
    watermark: payload.playerBrief.branding.source !== 'club',
  } : null)
  const showClub = Boolean(branding && branding.source === 'club' && !branding.watermark)
  const selectedTeam = selectedCard?.side
  // Export card template chosen in Club Identity styles the brief header.
  const template = branding?.cardTemplate ?? 'classic'
  const headerBackground = showClub && branding
    ? template === 'dark-minimal'
      ? `linear-gradient(135deg, ${branding.primaryColor} 0%, #0b1710 100%)`
      : template === 'matchday'
        ? `linear-gradient(120deg, ${branding.primaryColor} 0%, ${branding.secondaryColor} 55%, ${branding.primaryColor} 100%)`
        : `linear-gradient(120deg, ${branding.primaryColor}, ${branding.secondaryColor})`
    : 'linear-gradient(120deg, #0b2419, #123828)'
  return <article data-mobile-match-day-brief="" data-brief-template={template} className="mx-auto w-full max-w-xl space-y-4 pb-2 print:hidden">
    <header
      className="rounded-2xl border border-line-strong/80 px-4 py-4 text-white shadow-panel"
      style={{ background: headerBackground }}
    >
      <div className="flex items-center gap-3">
        {showClub && branding?.logoDataUrl
          ? <img src={branding.logoDataUrl} alt={t('Club logo')} className="size-11 rounded-xl border border-white/25 bg-white/95 object-cover p-1" />
          : null}
        <div className="min-w-0 flex-1">
          {showClub && branding
            ? <p className="break-words text-[15px] font-bold leading-tight">{branding.teamName}</p>
            : <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/65">{t('Interactive Match Day Brief')}</p>}
          <h1 className="mt-1 break-words text-[22px] font-extrabold leading-tight tracking-[-0.035em]"><bdi>{payload.title}</bdi></h1>
          {showClub && branding?.coachName ? <p className="mt-1 text-[10.5px] text-white/75">{t('Coach')}: <bdi>{branding.coachName}</bdi></p> : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Badge size="sm" tone="turf">{copy.tabPlayerRoles}</Badge>
        <span className="text-[10px] text-white/65">{workspace.pitch.dimensions.length} × {workspace.pitch.dimensions.width} m</span>
      </div>
    </header>

    <section className="rounded-2xl border border-line bg-surface/55 p-3.5" data-mobile-brief-formation="">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold text-ink"><Users className="size-4 text-turf-300" aria-hidden="true" />{t('Formation snapshot')}</h2>
        <span className="font-mono text-[9px] text-ink-subtle">{payload.format === '5-a-side' ? '5v5' : payload.format === '7-a-side' ? '7v7' : '11v11'}</span>
      </div>
      <PitchSnapshotSvg markers={markers} selectedKey={selectedCard?.slotId ?? null} label={t('Formation snapshot')} className="mt-3" ball={ball} />
      <div className="mt-3 flex flex-wrap gap-1.5" data-mobile-lineup-picker="">
        {cards.map((card) => {
          const selected = selectedCard?.key === card.key
          return <button
            key={card.key}
            type="button"
            onClick={() => selectPlayer(card)}
            aria-pressed={selected}
            data-mobile-player={card.slotId}
            className={`inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${selected ? 'border-white/60 bg-white/15 text-white' : card.side === selectedTeam ? 'border-turf-400/25 bg-turf-400/[0.07] text-ink' : 'border-line bg-canvas/40 text-ink-muted'}`}
          >
            <span className="font-mono text-[9px] opacity-65">#{card.shirtNumber}</span>
            <bdi className="truncate">{card.playerName}</bdi>
          </button>
        })}
      </div>
    </section>

    <section className="rounded-2xl border border-line bg-surface/55 p-3.5" data-mobile-brief-player-focus="">
      {selectedCard ? <>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-turf-300">{copy.tabPlayerRoles}</p>
            <h2 className="mt-1 break-words text-[18px] font-bold text-ink"><span className="font-mono text-[14px] text-turf-300">#{selectedCard.shirtNumber}</span> <bdi>{selectedCard.playerName}</bdi></h2>
            <p className="mt-1 text-[11px] text-ink-muted"><bdi>{selectedCard.positionLabel} · {selectedCard.role} · {selectedCard.teamName}</bdi></p>
          </div>
        </div>
        <div className="mt-3 grid gap-2">
          <RoleTask icon={<Target className="size-3.5" />} label={copy.roleAttackLabel} value={selectedCard.attack} />
          <RoleTask icon={<Shield className="size-3.5" />} label={copy.roleDefenseLabel} value={selectedCard.defense} />
          <RoleTask icon={<Shield className="size-3.5" />} label={copy.roleSetPiecesLabel} value={selectedCard.setPieces} />
        </div>
      </> : <p className="text-[12px] leading-5 text-ink-muted">{t('Tap a player name in the lineup to see their role card.')}</p>}
    </section>

    {frames.length > 0 ? <section className="overflow-hidden rounded-2xl border border-line bg-surface/55" data-mobile-brief-keyframes="">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 pt-3.5">
        <div>
          <h2 className="text-[13px] font-semibold text-ink">{t('Keyframe preview')}</h2>
          <p className="mt-0.5 text-[10px] text-ink-subtle">{frameIndex + 1} / {frames.length} {t('keyframes')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" type="button" onClick={togglePlayback} data-mobile-brief-play="" aria-pressed={playing}>
            {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
            {playing ? t('Pause') : t('Play')}
          </Button>
          <Button size="sm" variant="secondary" type="button" onClick={replay} data-mobile-brief-replay="">
            <RotateCcw className="size-3.5" aria-hidden="true" />{t('Replay')}
          </Button>
        </div>
      </div>
      <div className="px-3 pb-3 pt-2">
        <PitchSnapshotSvg markers={markers} selectedKey={selectedCard?.slotId ?? null} label={t('Keyframe preview')} ball={ball} />
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas/80">
          <div className="h-full rounded-full bg-turf-400 transition-[width] duration-100" style={{ width: `${Math.min(100, ((frameIndex + progress) / Math.max(1, frames.length - 1)) * 100)}%` }} />
        </div>
      </div>
    </section> : null}

    {showClub && branding ? (
      <footer className="space-y-2 rounded-2xl border border-line bg-canvas/35 px-3.5 py-3" data-mobile-brief-club="">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="size-7 overflow-hidden rounded-lg" style={{ backgroundColor: branding.primaryColor }}>
              {branding.logoDataUrl ? <img src={branding.logoDataUrl} alt="" className="size-full object-cover" /> : null}
            </span>
            <span className="text-[11px] font-semibold text-ink">{branding.teamName}</span>
          </div>
          <span className="h-1.5 w-10 rounded-full" style={{ backgroundColor: branding.secondaryColor }} />
        </div>
        {branding.contactInstagram?.trim() || branding.contactWhatsapp?.trim() ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line/70 pt-2 text-[10px] text-ink-muted" data-mobile-brief-contact="">
            {branding.contactInstagram?.trim() ? (
              <span className="inline-flex items-center gap-1"><bdi>@{branding.contactInstagram.trim()}</bdi><span className="text-ink-subtle">{t('Instagram')}</span></span>
            ) : null}
            {branding.contactWhatsapp?.trim() ? (
              <span className="inline-flex items-center gap-1"><bdi>{branding.contactWhatsapp.trim()}</bdi><span className="text-ink-subtle">{t('WhatsApp')}</span></span>
            ) : null}
          </div>
        ) : null}
      </footer>
    ) : (
      <footer className="rounded-2xl border border-line bg-canvas/35 px-3.5 py-3 text-center text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-subtle" data-mobile-brief-free-badge="">
        {t('Powered by Tactical Genius')}
      </footer>
    )}
  </article>
}

function RoleTask({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <div className="rounded-xl border border-line/80 bg-canvas/35 px-3 py-2.5">
    <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-turf-200">{icon}{label}</p>
    <p className="mt-1 text-[11.5px] leading-5 text-ink-muted"><bdi>{value}</bdi></p>
  </div>
}
