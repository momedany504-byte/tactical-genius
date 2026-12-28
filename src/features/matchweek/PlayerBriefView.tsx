import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ListFilter,
  Printer,
  Search,
  Shield,
  Target,
  Users,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { MATCH_FORMATS } from '@/domain'
import type { MatchweekPlayerBrief } from '@/domain'
import { useLanguage } from '@/services/localization'
import { QrCode } from './QrCode'

export interface PlayerBriefBranding {
  source: 'club' | 'default'
  teamName: string
  coachName: string | null
  primaryColor: string
  secondaryColor: string
  logoDataUrl: string | null
}

interface PlayerBriefSectionProps {
  title: string
  lines: string[]
  empty: string
  icon: ReactNode
}

function PlayerBriefSection({ title, lines, empty, icon }: PlayerBriefSectionProps) {
  return <details open data-brief-focus-section="" className="group rounded-2xl border border-line/80 bg-canvas/30 p-3.5 sm:p-4">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
      <span className="flex items-center gap-2 text-[12px] font-semibold text-ink">
        <span className="text-turf-300">{icon}</span>{title}
      </span>
      <ChevronDown className="size-3.5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" aria-hidden="true" />
    </summary>
    {lines.length ? <ul className="mt-2 space-y-1.5 ps-4 text-[12px] leading-5 text-ink-muted">
      {lines.map((line, index) => <li key={`${index}-${line}`} className="list-disc marker:text-turf-400/70">{line}</li>)}
    </ul> : <p className="mt-1.5 text-[11.5px] leading-5 text-ink-subtle">{empty}</p>}
  </details>
}

function brandInitials(value: string): string {
  const words = value.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return 'TG'
  if (words.length === 1) return Array.from(words[0]!).slice(0, 2).join('').toUpperCase()
  return `${Array.from(words[0]!)[0] ?? ''}${Array.from(words[1]!)[0] ?? ''}`.toUpperCase()
}

type BriefTab = 'overview' | 'roles'
type RoleScope = 'all' | 'starters' | 'bench'

/**
 * Shared read-only Player Brief renderer used by the local preview and the
 * public share route. Tabs, filtering, collapsible focus points and printing
 * are client-side interactions only; no brief data is ever mutated.
 */
export function PlayerBriefView({
  brief,
  branding,
  shareUrl,
}: {
  brief: MatchweekPlayerBrief
  branding: PlayerBriefBranding
  /** When present (preview after link creation), role cards include their QR. */
  shareUrl?: string | null
}) {
  const { t, language } = useLanguage()
  const [tab, setTab] = useState<BriefTab>(() =>
    typeof window !== 'undefined' && window.location.hash.startsWith('#player-') ? 'roles' : 'overview')
  const [roleQuery, setRoleQuery] = useState('')
  const [roleScope, setRoleScope] = useState<RoleScope>('all')
  const starters = brief.players.filter((player) => player.starter)
  const roleCards = brief.players.filter((player) => player.playerName.trim() || player.position.trim() || player.task.trim())
  const roleSearch = roleQuery.trim().toLowerCase()
  const visibleRoleCards = roleCards.filter((player) => {
    if (roleScope === 'starters' && !player.starter) return false
    if (roleScope === 'bench' && player.starter) return false
    return !roleSearch
      || `${player.playerName} ${player.position} ${player.task}`.toLowerCase().includes(roleSearch)
  })
  const dateLabel = brief.matchDate
    ? new Date(`${brief.matchDate}T00:00:00`).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : t('Date to be confirmed')
  const clubMode = branding.source === 'club'

  useEffect(() => {
    const openHashedPlayer = () => {
      if (!window.location.hash.startsWith('#player-')) return
      setTab('roles')
      window.requestAnimationFrame(() => {
        const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)))
        target?.scrollIntoView({ block: 'center' })
      })
    }
    openHashedPlayer()
    window.addEventListener('hashchange', openHashedPlayer)
    return () => window.removeEventListener('hashchange', openHashedPlayer)
  }, [])

  const printBrief = () => {
    if (typeof window !== 'undefined') window.print()
  }

  return <article
    data-player-brief=""
    dir={language === 'ar' ? 'rtl' : 'ltr'}
    lang={language}
    className="overflow-hidden rounded-3xl border border-line bg-surface/75 text-ink [print-color-adjust:exact] [-webkit-print-color-adjust:exact] print:overflow-visible print:rounded-none print:border-0 print:bg-white print:shadow-none"
  >
    <header
      data-brief-print-header=""
      className="relative overflow-hidden px-4 py-5 sm:px-6 sm:py-6 print:break-inside-avoid print:px-0 print:py-4"
      style={{
        background: clubMode
          ? `linear-gradient(120deg, ${branding.primaryColor} 0%, ${branding.secondaryColor} 100%)`
          : 'linear-gradient(120deg, #0b2419 0%, #122c20 100%)',
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {branding.logoDataUrl
            ? <img src={branding.logoDataUrl} alt={t('Club logo')} className="size-12 rounded-xl border border-white/20 bg-black/15 object-contain p-1" />
            : <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-white/20 bg-black/15 text-[14px] font-extrabold text-white">{brandInitials(branding.teamName)}</span>}
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/65">{t('Player Brief')}</p>
            <p className="mt-0.5 break-words text-[16px] font-bold leading-tight text-white sm:text-[18px]"><bdi>{branding.teamName}</bdi></p>
            {branding.coachName ? <p className="mt-0.5 text-[11px] text-white/65">{t('Coach')}: <bdi>{branding.coachName}</bdi></p> : null}
          </div>
        </div>
        <Badge tone="neutral" size="sm" className="print:hidden">{t(MATCH_FORMATS[brief.format].name)}</Badge>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <h2 className="min-w-0 break-words text-[24px] font-extrabold tracking-[-0.035em] text-white sm:text-[30px]"><bdi>{brief.title}</bdi></h2>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/70">
          <CalendarDays className="size-3.5" aria-hidden="true" />{dateLabel}
        </span>
      </div>
    </header>

    <div className="space-y-4 p-4 sm:p-6 print:space-y-3 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden" data-brief-tabs="">
        <div role="tablist" aria-label={t('Match day brief sections')} className="inline-flex items-center rounded-lg border border-line bg-canvas/35 p-0.5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            data-brief-tab="overview"
            onClick={() => setTab('overview')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-semibold transition-colors ${tab === 'overview' ? 'bg-turf-400/15 text-turf-100' : 'text-ink-muted hover:text-ink'}`}
          >
            <Users className="size-3.5" aria-hidden="true" />{t('Overview')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'roles'}
            data-brief-tab="roles"
            onClick={() => setTab('roles')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-semibold transition-colors ${tab === 'roles' ? 'bg-turf-400/15 text-turf-100' : 'text-ink-muted hover:text-ink'}`}
          >
            <ListFilter className="size-3.5" aria-hidden="true" />{t('Player Role Cards')}
            {roleCards.length ? <span className="font-mono text-[9px] opacity-65">{roleCards.length}</span> : null}
          </button>
        </div>
        <button
          type="button"
          data-brief-print=""
          onClick={printBrief}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface/55 px-2.5 text-[10.5px] font-semibold text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          <Printer className="size-3.5" aria-hidden="true" />{t('Print brief')}
        </button>
      </div>

      <div className="print:hidden">
      {tab === 'overview' ? (
        <div role="tabpanel" aria-label={t('Overview')} className="space-y-4" data-brief-panel="overview">
          <section className="rounded-2xl border border-line/80 bg-canvas/30 p-3.5 sm:p-4" data-brief-lineup-summary="">
            <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <Users className="size-4 text-turf-300" aria-hidden="true" />{t('Starting lineup summary')}
            </h3>
            {starters.length ? <div className="mt-2.5 flex flex-wrap gap-1.5">
              {starters.map((player, index) => <span key={player.id} className="inline-flex items-baseline gap-1.5 rounded-lg border border-line bg-surface/55 px-2 py-1 text-[11px] text-ink-muted">
                <span className="font-mono text-[9px] text-turf-300">{index + 1}</span>
                <bdi className="font-semibold text-ink">{player.playerName || t('Unnamed player')}</bdi>
                {player.position ? <span className="text-[10px] text-ink-subtle">{player.position}</span> : null}
              </span>)}
            </div> : <p className="mt-1.5 text-[11.5px] leading-5 text-ink-subtle">{t('Add starters in the Matchweek role notes to build this lineup.')}</p>}
          </section>

          <div className="grid gap-3 md:grid-cols-3">
            <PlayerBriefSection title={t('Attack')} lines={brief.focus.attack} empty={t('No attacking focus added yet.')}
              icon={<Target className="size-4" aria-hidden="true" />} />
            <PlayerBriefSection title={t('Defense')} lines={brief.focus.defense} empty={t('No defensive focus added yet.')}
              icon={<Shield className="size-4" aria-hidden="true" />} />
            <PlayerBriefSection title={t('Set Pieces')} lines={brief.focus.setPieces} empty={t('No set-piece focus added yet.')}
              icon={<ChevronRight className="size-4" aria-hidden="true" />} />
          </div>

          {roleCards.length ? <button
            type="button"
            onClick={() => setTab('roles')}
            data-brief-open-roles=""
            className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/80 bg-canvas/30 px-3.5 py-3 text-start text-[11px] font-semibold text-ink-muted transition-colors hover:border-turf-400/35 hover:text-turf-100 sm:px-4"
          >
            <span className="inline-flex items-center gap-2"><Users className="size-3.5 text-turf-300" aria-hidden="true" />{t('View individual player role cards')}</span>
            <span className="font-mono text-[9.5px] text-ink-subtle">{roleCards.length} {t('players')} →</span>
          </button> : null}
        </div>
      ) : (
        <section role="tabpanel" aria-label={t('Player roles')} className="space-y-3" data-brief-panel="roles" data-brief-role-cards="">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <label className="relative min-w-[160px] flex-1">
              <span className="sr-only">{t('Search players')}</span>
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
              <input
                value={roleQuery}
                onChange={(event) => setRoleQuery(event.target.value)}
                placeholder={t('Search players')}
                data-brief-role-search=""
                className="h-9 w-full rounded-lg border border-line bg-canvas/55 ps-8 pe-3 text-[11.5px] text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/45"
              />
            </label>
            <div role="group" aria-label={t('Player group')} className="inline-flex items-center rounded-lg border border-line bg-canvas/35 p-0.5">
              {([
                ['all', 'All players', roleCards.length],
                ['starters', 'Starters', starters.length],
                ['bench', 'Bench', roleCards.length - starters.length],
              ] as const).map(([value, label, count]) => <button
                key={value}
                type="button"
                aria-pressed={roleScope === value}
                data-brief-role-scope={value}
                onClick={() => setRoleScope(value)}
                className={`inline-flex h-8 items-center gap-1 rounded-md px-2 text-[10px] font-semibold transition-colors ${roleScope === value ? 'bg-turf-400/15 text-turf-100' : 'text-ink-subtle hover:text-ink'}`}
              >
                {t(label)}<span className="font-mono text-[9px] opacity-60">{count}</span>
              </button>)}
            </div>
          </div>
          {shareUrl ? <p className="flex items-center gap-1.5 text-[10px] leading-4 text-ink-subtle print:hidden">
            <span className="inline-block size-1.5 rounded-full bg-turf-400" aria-hidden="true" />
            {t('Scan a role-card QR code to open that player’s section.')}
          </p> : null}
          {visibleRoleCards.length ? <div className="grid gap-2 sm:grid-cols-2">
            {visibleRoleCards.map((player) => <article
              key={player.id}
              id={`player-${encodeURIComponent(player.id)}`}
              data-brief-role-card={player.id}
              className="scroll-mt-20 rounded-xl border border-line bg-canvas/35 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                    <p className="break-words text-[12.5px] font-semibold text-ink"><bdi>{player.playerName || t('Unnamed player')}</bdi></p>
                    <div className="flex items-center gap-1">
                      {player.starter ? <Badge size="sm" tone="turf">{t('Starter')}</Badge> : null}
                      {player.position ? <span className="rounded-md border border-turf-400/20 bg-turf-400/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-turf-200">{player.position}</span> : null}
                    </div>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-[11.5px] leading-5 text-ink-muted"><bdi>{player.task || t('No task note added.')}</bdi></p>
                </div>
                {shareUrl ? <div className="shrink-0 text-center" data-brief-role-qr={player.id}>
                  <QrCode
                    value={`${shareUrl}#player-${encodeURIComponent(player.id)}`}
                    label={`${t('Role card QR code')} — ${player.playerName || t('Unnamed player')}`}
                    className="size-[76px]"
                  />
                  <span className="mt-1 block text-[8px] font-semibold uppercase tracking-[0.08em] text-ink-subtle">{t('Scan for role')}</span>
                </div> : null}
              </div>
            </article>)}
          </div> : roleCards.length ? <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[11.5px] text-ink-subtle">{t('No player roles match this view.')}</p>
            : <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[11.5px] text-ink-subtle">{t('Add player role notes in Matchweek Hub, then generate the brief.')}</p>}
        </section>
      )}
      </div>

      {/* A4 print handout: always contains the overview and every role card,
          independent of the tab/search state on screen. */}
      <div className="hidden space-y-3 text-[#14231b] print:block" data-brief-print-content="">
        <section className="break-inside-avoid border-b border-[#cadcd1] pb-3" data-brief-print-lineup="">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#1b5b3f]">
            {t('Starting lineup summary')}
          </h3>
          {starters.length ? <div className="mt-2 flex flex-wrap gap-1.5">
            {starters.map((player, index) => <span key={`print-${player.id}`} className="inline-flex items-baseline gap-1.5 rounded border border-[#cadcd1] bg-white px-1.5 py-0.5 text-[9px] text-[#31473e]">
              <span className="font-mono text-[8px] text-[#15704a]">{index + 1}</span>
              <bdi className="font-semibold text-[#122019]">{player.playerName || t('Unnamed player')}</bdi>
              {player.position ? <span className="text-[8px] text-[#52675c]">{player.position}</span> : null}
            </span>)}
          </div> : <p className="mt-1 text-[9px] text-[#52675c]">{t('Add starters in the Matchweek role notes to build this lineup.')}</p>}
        </section>

        <div className="grid grid-cols-3 gap-2.5" data-brief-print-focus="">
          {[
            [t('Attack'), brief.focus.attack, t('No attacking focus added yet.')],
            [t('Defense'), brief.focus.defense, t('No defensive focus added yet.')],
            [t('Set Pieces'), brief.focus.setPieces, t('No set-piece focus added yet.')],
          ].map(([title, lines, empty]) => <section key={String(title)} className="break-inside-avoid rounded border border-[#cadcd1] bg-white p-2.5">
            <h3 className="text-[9px] font-bold uppercase tracking-[0.1em] text-[#1b5b3f]">{title}</h3>
            {(lines as string[]).length ? <ul className="mt-1 space-y-0.5 ps-3 text-[8.5px] leading-[1.35] text-[#263c32]">
              {(lines as string[]).map((line, index) => <li key={`${index}-${line}`} className="list-disc">{line}</li>)}
            </ul> : <p className="mt-1 text-[8px] leading-4 text-[#52675c]">{empty as string}</p>}
          </section>)}
        </div>

        {roleCards.length ? <section className="break-before-auto pt-1" data-brief-print-role-cards="">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#1b5b3f]">{t('Player Role Cards')}</h3>
            <span className="font-mono text-[8px] text-[#52675c]">{roleCards.length} {t('players')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2" data-brief-print-role-grid="">
            {roleCards.map((player) => <article
              key={`print-${player.id}`}
              data-print-role-card={player.id}
              className="break-inside-avoid rounded border border-[#cadcd1] bg-white p-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-1">
                    <p className="break-words text-[10px] font-bold leading-tight text-[#122019]"><bdi>{player.playerName || t('Unnamed player')}</bdi></p>
                    {player.position ? <span className="shrink-0 rounded border border-[#b9d4c4] px-1 font-mono text-[7.5px] font-semibold uppercase text-[#156341]">{player.position}</span> : null}
                  </div>
                  {player.starter ? <span className="mt-0.5 inline-block text-[7.5px] font-semibold uppercase tracking-[0.1em] text-[#1b6c49]">{t('Starter')}</span> : null}
                  <p className="mt-1 whitespace-pre-line text-[8.5px] leading-[1.35] text-[#31473e]"><bdi>{player.task || t('No task note added.')}</bdi></p>
                </div>
                {shareUrl ? <div className="shrink-0 text-center" data-brief-role-qr={player.id}>
                  <QrCode
                    value={`${shareUrl}#player-${encodeURIComponent(player.id)}`}
                    label={`${t('Role card QR code')} — ${player.playerName || t('Unnamed player')}`}
                    className="size-[54px] rounded border border-[#cadcd1] bg-white"
                  />
                  <span className="mt-0.5 block text-[6px] font-semibold uppercase tracking-[0.04em] text-[#52675c]">{t('Scan for role')}</span>
                </div> : null}
              </div>
            </article>)}
          </div>
        </section> : null}
        <p className="border-t border-[#cadcd1] pt-2 text-[8px] leading-4 text-[#52675c]">
          {t('Read-only player brief. Contact the coach for changes.')}
          <span className="float-end font-semibold uppercase tracking-[0.16em]">Tactical Genius</span>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 print:hidden">
        <p className="text-[10px] leading-4 text-ink-subtle">{t('Read-only player brief. Contact the coach for changes.')}</p>
        <p data-brief-watermark="" className="text-[9px] font-semibold uppercase tracking-[0.2em] text-ink-subtle/75">Tactical Genius</p>
      </div>
    </div>
  </article>
}
