import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  Check,
  FileText,
  FolderKanban,
  GitCompareArrows,
  ListChecks,
  Plus,
  Presentation,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { MATCH_FORMAT_IDS, MATCH_FORMATS, MATCHWEEK_SLOT_IDS, withMatchweekLink } from '@/domain'
import type { MatchFormatId, Matchweek, MatchweekLink, MatchweekLinkKind, MatchweekSlotId, MatchweekStatus } from '@/domain'
import { createId } from '@/lib/id'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'
import { firstMatchweekBoardLink, readMatchweekPickerGroups } from '@/services/matchweek/references'
import { openProjectSession, saveProjectMatchweek, useProjectStore } from '@/store/projectStore'
import { MatchweekLinkPicker } from './MatchweekLinkPicker'

const SLOT_LABELS: Record<MatchweekSlotId, string> = {
  'training-1': 'Training Day 1',
  'training-2': 'Training Day 2',
  'set-pieces': 'Set Pieces',
  matchday: 'Matchday',
}
const SLOT_ICONS: Record<MatchweekSlotId, typeof CalendarDays> = {
  'training-1': CalendarDays, 'training-2': CalendarDays, 'set-pieces': FileText, matchday: ListChecks,
}
const KIND_LABELS: Record<MatchweekLinkKind, string> = {
  session: 'Session', board: 'Studio board', report: 'AI report', telestrator: 'Telestrator clip',
}
const STATUS_LABELS: Record<MatchweekStatus, string> = {
  planning: 'Planning', in_progress: 'In progress', ready: 'Ready', completed: 'Completed',
}
const STATUS_TONES: Record<MatchweekStatus, 'neutral' | 'gold' | 'turf'> = {
  planning: 'neutral', in_progress: 'gold', ready: 'turf', completed: 'turf',
}

/**
 * One Matchweek card: editable details, reference-only timeline, persistent
 * checklist and the coaching content that feeds the read-only Player Brief.
 */
export function MatchweekCard({
  matchweek,
  onDelete,
  onOpenBrief,
}: {
  matchweek: Matchweek
  onDelete: (id: string) => void
  onOpenBrief: (matchweek: Matchweek) => void
}) {
  const { t } = useLanguage()
  const sessions = useProjectStore((state) => state.sessions)
  const [opponent, setOpponent] = useState(matchweek.opponent)
  const [linkSlot, setLinkSlot] = useState<MatchweekSlotId | null>(null)
  const [checkLabel, setCheckLabel] = useState('')

  useEffect(() => {
    setOpponent(matchweek.opponent)
  }, [matchweek.id, matchweek.opponent])

  const save = (next: Matchweek) => saveProjectMatchweek({ ...next, format: next.format })
  const groupLinks = Object.values(matchweek.links).flat()
  const firstBoardLink = firstMatchweekBoardLink(matchweek, matchweek.format)
  const compareTo = firstBoardLink
    ? `/studio?session=${encodeURIComponent(firstBoardLink.sessionId ?? '')}&format=${matchweek.format}&compare=1`
    : `/studio?format=${matchweek.format}&compare=1`

  const updateLink = (slotId: MatchweekSlotId, links: MatchweekLink[]) =>
    save({ ...matchweek, links: { ...matchweek.links, [slotId]: links } })

  const addLink = (item: ReturnType<typeof readMatchweekPickerGroups>[MatchweekLinkKind][number]) => {
    if (!linkSlot) return
    const link: MatchweekLink = {
      id: createId('link'), kind: item.kind, referenceId: item.referenceId, label: item.label,
      ...(item.sessionId ? { sessionId: item.sessionId } : {}),
      ...(item.format ? { format: item.format } : {}),
    }
    const next = withMatchweekLink(matchweek, linkSlot, link)
    if (next !== matchweek) save(next)
    setLinkSlot(null)
  }

  const updateCheck = (id: string, checked: boolean) =>
    save({ ...matchweek, checklist: matchweek.checklist.map((item) => item.id === id ? { ...item, checked } : item) })

  const addCheck = () => {
    const label = checkLabel.trim().slice(0, 200)
    if (!label) return
    save({ ...matchweek, checklist: [...matchweek.checklist, { id: createId('check'), label, checked: false, builtIn: false }] })
    setCheckLabel('')
  }

  const updateFocus = (key: keyof Matchweek['focus'], value: string) =>
    save({ ...matchweek, focus: { ...matchweek.focus, [key]: value } })

  const updatePlayer = (id: string, patch: Partial<Matchweek['playerNotes'][number]>) =>
    save({ ...matchweek, playerNotes: matchweek.playerNotes.map((player) => player.id === id ? { ...player, ...patch } : player) })

  const groupData = linkSlot ? readMatchweekPickerGroups(sessions) : null
  const checkedCount = matchweek.checklist.filter((item) => item.checked).length

  return <Card className="min-w-0 p-3.5 sm:p-4" data-matchweek-card={matchweek.id}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <label className="min-w-[160px] flex-1">
            <span className="sr-only">{t('Opponent name')}</span>
            <input
              value={opponent}
              maxLength={120}
              data-matchweek-opponent=""
              onChange={(event) => setOpponent(event.target.value)}
              onBlur={() => {
                const clean = opponent.trim()
                if (!clean) setOpponent(matchweek.opponent)
                else if (clean !== matchweek.opponent) save({ ...matchweek, opponent: clean })
              }}
              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
              className="h-9 w-full rounded-lg border border-line bg-canvas/45 px-2.5 text-[15px] font-bold tracking-[-0.02em] text-ink outline-none focus:border-turf-400/45"
              placeholder={t('Opponent name')}
            />
          </label>
          <Badge size="sm" tone={STATUS_TONES[matchweek.status]}>{t(STATUS_LABELS[matchweek.status])}</Badge>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas/35 px-2 text-[10.5px] text-ink-muted">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            <span className="sr-only">{t('Match date')}</span>
            <input
              type="date"
              value={matchweek.matchDate}
              data-matchweek-date=""
              onChange={(event) => save({ ...matchweek, matchDate: event.target.value })}
              className="h-8 bg-transparent text-[10.5px] font-medium text-ink-muted outline-none [color-scheme:dark]"
            />
          </label>
          <select
            aria-label={t('Pitch format')}
            value={matchweek.format}
            data-matchweek-format=""
            onChange={(event) => save({ ...matchweek, format: event.target.value as MatchFormatId })}
            className="h-8 rounded-lg border border-line bg-canvas/35 px-2 text-[10.5px] font-semibold text-ink-muted outline-none focus:border-turf-400/45"
          >
            {MATCH_FORMAT_IDS.map((format) => <option key={format} value={format}>{t(MATCH_FORMATS[format].name)}</option>)}
          </select>
          <select
            aria-label={t('Matchweek status')}
            value={matchweek.status}
            data-matchweek-status=""
            onChange={(event) => save({ ...matchweek, status: event.target.value as MatchweekStatus })}
            className="h-8 rounded-lg border border-line bg-canvas/35 px-2 text-[10.5px] font-semibold text-ink-muted outline-none focus:border-turf-400/45"
          >
            {(Object.keys(STATUS_LABELS) as MatchweekStatus[]).map((status) => <option key={status} value={status}>{t(STATUS_LABELS[status])}</option>)}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <Button size="sm" variant="secondary" data-matchweek-brief="" onClick={() => onOpenBrief(matchweek)}>
          <FileText className="size-3.5" aria-hidden="true" />{t('Player Brief')}
        </Button>
        <Link to={compareTo} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface/60 px-2.5 text-[11px] font-semibold text-ink-muted hover:border-line-strong hover:text-ink">
          <GitCompareArrows className="size-3.5" aria-hidden="true" />{t('Compare A vs B')}
        </Link>
        <Button size="sm" variant="ghost" onClick={() => onDelete(matchweek.id)} title={t('Delete matchweek')} aria-label={t('Delete matchweek')} data-matchweek-delete="">
          <Trash2 className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>

    <section aria-label={t('Matchweek Plan')} className="mt-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{t('Matchweek Plan')}</h3>
        <span className="font-mono text-[9.5px] text-ink-subtle">{groupLinks.length} {t('linked items')}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {MATCHWEEK_SLOT_IDS.map((slotId) => {
          const Icon = SLOT_ICONS[slotId]
          return <div key={slotId} className="flex min-w-0 flex-col rounded-xl border border-line/80 bg-canvas/30 p-2.5" data-matchweek-slot={slotId}>
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-ink-muted">
              <Icon className="size-3.5 text-turf-300" aria-hidden="true" />{t(SLOT_LABELS[slotId])}
            </div>
            <div className="mt-2 flex min-h-10 flex-1 flex-col gap-1">
              {matchweek.links[slotId].length ? matchweek.links[slotId].map((link) => {
                const target = link.kind === 'report' ? '/analyst' : link.kind === 'telestrator' ? '/telestrator'
                  : `/studio?session=${encodeURIComponent(link.sessionId ?? link.referenceId.split(':')[0] ?? '')}${link.format ? `&format=${link.format}` : ''}`
                const KindIcon = link.kind === 'session' ? FolderKanban : link.kind === 'board' ? Presentation : link.kind === 'report' ? FileText : Video
                return <div key={link.id} className="flex items-center gap-1 rounded-lg border border-line/70 bg-surface/40 px-1.5 py-1">
                  <KindIcon className="size-3 shrink-0 text-ink-subtle" aria-hidden="true" />
                  <Link
                    to={target}
                    onClick={() => { if (link.sessionId) openProjectSession(link.sessionId) }}
                    title={`${t(KIND_LABELS[link.kind])} · ${t('Open linked item')}`}
                    className="min-w-0 flex-1 truncate text-[10.5px] font-medium text-ink-muted hover:text-turf-100"
                  >
                    <bdi>{link.label}</bdi>
                  </Link>
                  <button
                    type="button"
                    aria-label={`${t('Remove link')} ${link.label}`}
                    title={t('Remove link')}
                    onClick={() => updateLink(slotId, matchweek.links[slotId].filter((item) => item.id !== link.id))}
                    className="grid size-5 shrink-0 place-items-center rounded text-ink-subtle hover:bg-white/[0.05] hover:text-ink"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </div>
              }) : <p className="text-[10.5px] leading-4 text-ink-subtle">{t('No linked items yet.')}</p>}
            </div>
            <button
              type="button"
              data-matchweek-add-link={slotId}
              onClick={() => setLinkSlot(slotId)}
              className="mt-2 inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-dashed border-line text-[10px] font-semibold text-ink-subtle transition-colors hover:border-turf-400/40 hover:text-turf-100"
            >
              <Plus className="size-3" aria-hidden="true" />{t('Link item')}
            </button>
          </div>
        })}
      </div>
    </section>

    <section aria-label={t('Matchday Checklist')} className="mt-3.5 rounded-xl border border-line/80 bg-canvas/25 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
          <ListChecks className="size-3.5 text-turf-300" aria-hidden="true" />{t('Matchday Checklist')}
        </h3>
        <span className="font-mono text-[9.5px] text-ink-subtle">{checkedCount}/{matchweek.checklist.length}</span>
      </div>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">
        {matchweek.checklist.map((item) => <li key={item.id} className="flex min-h-8 items-center gap-2 rounded-lg px-1">
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={item.checked}
              data-matchweek-check={item.id}
              onChange={(event) => updateCheck(item.id, event.target.checked)}
              className="size-4 cursor-pointer accent-[#3fc884]"
            />
            <span className={cn('text-[11px] leading-4', item.checked ? 'text-ink-subtle line-through' : 'text-ink-muted')}>
              {item.builtIn ? t(item.label) : <bdi>{item.label}</bdi>}
            </span>
          </label>
          {!item.builtIn ? <button
            type="button"
            onClick={() => save({ ...matchweek, checklist: matchweek.checklist.filter((entry) => entry.id !== item.id) })}
            aria-label={`${t('Remove check item')} ${item.label}`}
            className="grid size-6 shrink-0 place-items-center rounded text-ink-subtle hover:text-ink"
          >
            <X className="size-3" aria-hidden="true" />
          </button> : null}
        </li>)}
      </ul>
      <form className="mt-2 flex flex-wrap items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); addCheck() }}>
        <label className="min-w-[160px] flex-1">
          <span className="sr-only">{t('Add a custom check item')}</span>
          <input
            value={checkLabel}
            maxLength={200}
            onChange={(event) => setCheckLabel(event.target.value)}
            placeholder={t('Add a custom check item')}
            className="h-8 w-full rounded-lg border border-line bg-canvas/45 px-2.5 text-[11px] text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/45"
          />
        </label>
        <Button size="sm" variant="secondary" type="submit" disabled={!checkLabel.trim()} data-matchweek-add-check="">
          <Plus className="size-3.5" aria-hidden="true" />{t('Add check')}
        </Button>
      </form>
    </section>

    <details className="group mt-3 rounded-xl border border-line/80 bg-canvas/25" data-matchweek-brief-content="">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-[11px] font-semibold text-ink-muted">
        <span className="inline-flex items-center gap-1.5"><FileText className="size-3.5 text-turf-300" aria-hidden="true" />{t('Player brief content')}</span>
        <span className="text-[10px] font-normal text-ink-subtle group-open:hidden">{t('Tactical focus, roles and lineup notes')}</span>
        <Check className="hidden size-3.5 text-turf-300 group-open:block" aria-hidden="true" />
      </summary>
      <div className="grid gap-3 border-t border-line/70 p-3">
        <div>
          <h4 className="text-[11px] font-semibold text-ink-muted">{t('Tactical focus points')}</h4>
          <p className="mt-0.5 text-[10px] text-ink-subtle">{t('Up to three short bullets per phase, one per line.')}</p>
          <div className="mt-2 grid gap-2 md:grid-cols-3">
            {(['attack', 'defense', 'setPieces'] as const).map((key) => <label key={key} className="grid gap-1 text-[10.5px] font-semibold text-ink-muted">
              {t(key === 'attack' ? 'Attack focus' : key === 'defense' ? 'Defense focus' : 'Set pieces focus')}
              <textarea
                rows={3}
                value={matchweek.focus[key]}
                maxLength={1500}
                data-matchweek-focus={key}
                onChange={(event) => updateFocus(key, event.target.value)}
                placeholder={t('One short bullet per line')}
                className="resize-y rounded-lg border border-line bg-canvas/55 px-2.5 py-2 text-[11px] font-normal leading-5 text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/45"
              />
            </label>)}
          </div>
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-[11px] font-semibold text-ink-muted">{t('Player roles')}</h4>
              <p className="mt-0.5 text-[10px] text-ink-subtle">{t('Position, player name and the short task note shown on the brief.')}</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              data-matchweek-add-role=""
              onClick={() => save({ ...matchweek, playerNotes: [...matchweek.playerNotes, { id: createId('note'), playerName: '', position: '', task: '', starter: false }] })}
            >
              <Plus className="size-3.5" aria-hidden="true" />{t('Add role card')}
            </Button>
          </div>
          {matchweek.playerNotes.length ? <div className="mt-2 grid gap-1.5">
            {matchweek.playerNotes.map((player, index) => <div key={player.id} data-matchweek-role={player.id} className="grid gap-1.5 rounded-lg border border-line/70 bg-surface/35 p-2 md:grid-cols-[minmax(100px,1fr)_minmax(80px,.6fr)_minmax(160px,1.6fr)_auto_auto] md:items-center">
              <label><span className="sr-only">{t('Player name')}</span>
                <input value={player.playerName} maxLength={120} placeholder={t('Player name')}
                  onChange={(event) => updatePlayer(player.id, { playerName: event.target.value })}
                  className="h-8 w-full rounded-md border border-line bg-canvas/45 px-2 text-[11px] text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/45" /></label>
              <label><span className="sr-only">{t('Position')}</span>
                <input value={player.position} maxLength={60} placeholder={t('Position')}
                  onChange={(event) => updatePlayer(player.id, { position: event.target.value })}
                  className="h-8 w-full rounded-md border border-line bg-canvas/45 px-2 text-[11px] text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/45" /></label>
              <label><span className="sr-only">{t('Role task note')}</span>
                <input value={player.task} maxLength={500} placeholder={t('Role task note')}
                  onChange={(event) => updatePlayer(player.id, { task: event.target.value })}
                  className="h-8 w-full rounded-md border border-line bg-canvas/45 px-2 text-[11px] text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/45" /></label>
              <label className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-muted">
                <input type="checkbox" checked={player.starter} onChange={(event) => updatePlayer(player.id, { starter: event.target.checked })} className="size-3.5 accent-[#3fc884]" />
                {t('Starter')}
              </label>
              <button type="button" aria-label={`${t('Remove role card')} ${index + 1}`} title={t('Remove role card')}
                onClick={() => save({ ...matchweek, playerNotes: matchweek.playerNotes.filter((entry) => entry.id !== player.id) })}
                className="grid size-7 place-items-center rounded-md border border-line text-ink-subtle hover:text-ink">
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            </div>)}
          </div> : <p className="mt-2 rounded-lg border border-dashed border-line px-3 py-3 text-[11px] text-ink-subtle">{t('No player role cards yet. Add one for each player who needs a clear job.')}</p>}
        </div>
      </div>
    </details>

    {linkSlot && groupData ? <MatchweekLinkPicker
      open
      slotId={linkSlot}
      groups={groupData}
      onPick={addLink}
      onClose={() => setLinkSlot(null)}
    /> : null}
  </Card>
}
