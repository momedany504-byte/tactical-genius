import { useMemo, useState } from 'react'
import { CalendarRange, Plus, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { MATCH_FORMAT_IDS, MATCH_FORMATS, MATCHWEEK_STATUSES } from '@/domain'
import type { MatchFormatId, MatchweekStatus } from '@/domain'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useLanguage } from '@/services/localization'
import { createProjectMatchweek, deleteProjectMatchweek, useProjectStore } from '@/store/projectStore'
import { ProjectStatus } from '@/features/sessions/ProjectStatus'
import { MatchweekCard } from './MatchweekCard'
import { PlayerBriefDialog } from './PlayerBriefDialog'

const STATUS_LABELS: Record<MatchweekStatus, string> = {
  planning: 'Planning', in_progress: 'In progress', ready: 'Ready', completed: 'Completed',
}

/**
 * Matchweek Hub is the weekly plan around a match: linked resources, checklist
 * and player brief. It is deliberately separate from Sessions, which remains
 * the library of saved tactical boards.
 */
export function MatchweekHubPage() {
  const { t } = useLanguage()
  useDocumentTitle('Matchweek Hub')
  const matchweeks = useProjectStore((state) => state.matchweeks)
  const ready = useProjectStore((state) => state.ready)
  const [opponent, setOpponent] = useState('')
  const [matchDate, setMatchDate] = useState('')
  const [format, setFormat] = useState<MatchFormatId>('11-a-side')
  const [status, setStatus] = useState<MatchweekStatus>('planning')
  const [error, setError] = useState('')
  const [remove, setRemove] = useState<string | null>(null)
  const [briefId, setBriefId] = useState<string | null>(null)

  const sorted = useMemo(() => [...matchweeks].sort((left, right) => {
    if (left.matchDate && right.matchDate && left.matchDate !== right.matchDate) return left.matchDate.localeCompare(right.matchDate)
    if (left.matchDate && !right.matchDate) return -1
    if (!left.matchDate && right.matchDate) return 1
    return right.updatedAt.localeCompare(left.updatedAt)
  }), [matchweeks])
  const brief = briefId ? (matchweeks.find((week) => week.id === briefId) ?? null) : null

  const create = () => {
    if (!opponent.trim()) {
      setError(t('Enter an opponent name before creating a Matchweek.'))
      return
    }
    const id = createProjectMatchweek({ opponent, matchDate, format, status })
    if (!id) {
      setError(t('The Matchweek could not be created. Check the details or local save status and try again.'))
      return
    }
    setOpponent('')
    setMatchDate('')
    setStatus('planning')
    setError('')
  }

  return <div className="mx-auto w-full max-w-[1240px] space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8" data-matchweek-page="">
    <PageHeader
      eyebrow="Workspace · Matchweek planning"
      title="Matchweek Hub"
      description="Plan the week around the next match. Link sessions, boards, reports and clips, track matchday checks, then generate a read-only Player Brief. Your saved boards stay in Sessions."
      icon={CalendarRange}
      meta={<ProjectStatus />}
    />

    <Card className="p-3.5 sm:p-4">
      <h2 className="text-[12px] font-semibold text-ink">{t('Plan a new matchweek')}</h2>
      <form
        className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(160px,1.4fr)_minmax(130px,1fr)_minmax(130px,1fr)_minmax(130px,1fr)_auto] xl:items-end"
        onSubmit={(event) => { event.preventDefault(); create() }}
      >
        <label className="grid gap-1 text-[10.5px] font-semibold text-ink-muted">
          {t('Opponent name')}
          <input
            value={opponent}
            onChange={(event) => setOpponent(event.target.value)}
            maxLength={120}
            data-new-matchweek-opponent=""
            placeholder={t('For example, North FC')}
            className="h-9 rounded-lg border border-line bg-canvas/55 px-2.5 text-[12px] font-normal text-ink outline-none placeholder:text-ink-subtle focus:border-turf-400/45"
          />
        </label>
        <label className="grid gap-1 text-[10.5px] font-semibold text-ink-muted">
          {t('Match date')}
          <input
            type="date"
            value={matchDate}
            onChange={(event) => setMatchDate(event.target.value)}
            data-new-matchweek-date=""
            className="h-9 rounded-lg border border-line bg-canvas/55 px-2.5 text-[12px] font-normal text-ink outline-none [color-scheme:dark] focus:border-turf-400/45"
          />
        </label>
        <label className="grid gap-1 text-[10.5px] font-semibold text-ink-muted">
          {t('Pitch format')}
          <select
            value={format}
            onChange={(event) => setFormat(event.target.value as MatchFormatId)}
            data-new-matchweek-format=""
            className="h-9 rounded-lg border border-line bg-canvas/55 px-2.5 text-[12px] font-normal text-ink outline-none focus:border-turf-400/45"
          >
            {MATCH_FORMAT_IDS.map((id) => <option key={id} value={id}>{t(MATCH_FORMATS[id].name)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-[10.5px] font-semibold text-ink-muted">
          {t('Matchweek status')}
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as MatchweekStatus)}
            data-new-matchweek-status=""
            className="h-9 rounded-lg border border-line bg-canvas/55 px-2.5 text-[12px] font-normal text-ink outline-none focus:border-turf-400/45"
          >
            {MATCHWEEK_STATUSES.map((value) => <option key={value} value={value}>{t(STATUS_LABELS[value])}</option>)}
          </select>
        </label>
        <Button type="submit" data-create-matchweek="" disabled={!ready}><Plus className="size-4" aria-hidden="true" />{t('Create matchweek')}</Button>
      </form>
      {error ? <p role="alert" className="mt-2 text-[11px] text-gold-200">{error}</p> : null}
    </Card>

    {sorted.length ? <div className="grid gap-3">
      {sorted.map((week) => <MatchweekCard
        key={week.id}
        matchweek={week}
        onOpenBrief={(selected) => setBriefId(selected.id)}
        onDelete={(id) => setRemove(id)}
      />)}
    </div> : <EmptyState
      icon={CalendarRange}
      title={t('No matchweeks yet')}
      description={t('Create a matchweek above to organise training, set pieces and matchday around one opponent. Saved Sessions remain your board library.')}
      action={<span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/50 px-3 py-1.5 text-[10.5px] text-ink-subtle"><Sparkles className="size-3.5 text-turf-300" aria-hidden="true" />{t('Local-first · saved with your workspace')}</span>}
    />}

    {brief ? <PlayerBriefDialog matchweek={brief} onClose={() => setBriefId(null)} /> : null}
    <ConfirmDialog
      open={remove !== null}
      title={t('Delete matchweek?')}
      description={t('This removes the weekly plan and its checklist. Linked sessions, boards, reports and clips are kept.')}
      confirmLabel={t('Delete matchweek')}
      confirmDataAttr="confirm-delete-matchweek"
      onClose={() => setRemove(null)}
      onConfirm={() => { if (remove) deleteProjectMatchweek(remove); setRemove(null) }}
    />
  </div>
}
