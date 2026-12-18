import { useMemo, useState } from 'react'
import { Check, CircleDot, Lock, Search } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import type { BadgeTone } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { Select } from '@/components/ui/Select'
import { TextField } from '@/components/ui/TextField'
import {
  ROADMAP_PHASES,
  ROADMAP_STATUS_FILTER_OPTIONS,
  filterRoadmapPhases,
} from '@/config/roadmap'
import type { RoadmapPhase, RoadmapStatus, RoadmapStatusFilter } from '@/config/roadmap'
import { cn } from '@/lib/cn'

const STATUS_BADGES: Record<RoadmapStatus, { tone: BadgeTone; icon: LucideIcon }> = {
  complete: { tone: 'turf', icon: Check },
  current: { tone: 'gold', icon: CircleDot },
  planned: { tone: 'neutral', icon: Lock },
}

const LEGEND: ReadonlyArray<{ label: string; dotClassName: string }> = [
  { label: 'Complete', dotClassName: 'bg-turf-400' },
  { label: 'Current build', dotClassName: 'bg-gold-300' },
  { label: 'Planned', dotClassName: 'bg-ink-subtle' },
]

export function RoadmapSection() {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<RoadmapStatusFilter>('all')
  const filtered = useMemo(
    () => filterRoadmapPhases(ROADMAP_PHASES, { query, status }),
    [query, status],
  )
  const hasFilters = query.trim().length > 0 || status !== 'all'

  const resetFilters = () => {
    setQuery('')
    setStatus('all')
  }

  return (
    <section
      id="roadmap"
      aria-labelledby="roadmap-heading"
      className="tg-rise tg-rise-3 scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface/75"
    >
      <div className="border-b border-line/80 p-5 sm:p-6">
        <SectionHeader
          id="roadmap-heading"
          eyebrow="Delivery roadmap"
          title="One phase at a time. Every phase reviewed."
          description="Phases 0–5 are live in this build. Phases 6–8 are planned and arrive only after review — every planned module stays clearly labelled until then."
          actions={
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-ink-subtle" aria-label="Status legend">
              {LEGEND.map((item) => (
                <li key={item.label} className="inline-flex items-center gap-1.5">
                  <span className={cn('size-1.5 rounded-full', item.dotClassName)} aria-hidden="true" />
                  {item.label}
                </li>
              ))}
            </ul>
          }
        />

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <TextField
              label="Filter phases"
              hideLabel
              type="search"
              icon={Search}
              value={query}
              onChange={setQuery}
              placeholder="Filter phases…"
              autoComplete="off"
              wrapperClassName="w-full sm:w-64"
            />
            <Select
              label="Filter phases by status"
              hideLabel
              value={status}
              onChange={setStatus}
              options={ROADMAP_STATUS_FILTER_OPTIONS}
              wrapperClassName="w-full sm:w-44"
            />
            {hasFilters ? (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="self-start sm:self-auto">
                Clear filters
              </Button>
            ) : null}
          </div>

          <p aria-live="polite" className="shrink-0 whitespace-nowrap text-[11.5px] text-ink-subtle">
            Showing <span className="font-mono text-ink-muted">{filtered.length}</span> of{' '}
            <span className="font-mono text-ink-muted">{ROADMAP_PHASES.length}</span> phases
          </p>
        </div>
      </div>

      {filtered.length > 0 ? (
        <ul className="grid gap-px bg-line/70 sm:grid-cols-2 xl:grid-cols-3" data-roadmap-list="">
          {filtered.map((phase) => (
            <RoadmapCard key={phase.phase} phase={phase} />
          ))}
        </ul>
      ) : (
        <div className="p-5 sm:p-6">
          <EmptyState
            compact
            icon={Search}
            title="No phases match those filters"
            description="Try a different keyword or reset the status filter to see all nine phases."
            action={
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Reset filters
              </Button>
            }
          />
        </div>
      )}

      <div className="border-t border-line/80 px-5 py-4 text-[11.5px] leading-5 text-ink-subtle sm:px-6">
        Planned modules — Match Simulator, AI Tactical Analyst,
        Performance Analysis and Coach Workspace — are not interactive yet. No simulated statistics,
        fake players or AI insights are shown anywhere in this build.
      </div>
    </section>
  )
}

function RoadmapCard({ phase }: { phase: RoadmapPhase }) {
  const badge = STATUS_BADGES[phase.status]
  const isPlanned = phase.status === 'planned'

  return (
    <li
      data-phase={phase.code}
      className={cn(
        'flex min-h-[142px] flex-col justify-between gap-4 p-5 sm:p-6',
        phase.status === 'current'
          ? 'bg-[#0d1713]'
          : phase.status === 'complete'
            ? 'bg-[#0b1310]'
            : 'bg-[#0c1210]',
      )}
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-ink-subtle">
              {phase.code}
            </span>
            <span className="h-3 w-px bg-line-strong" aria-hidden="true" />
            <h3
              className={cn(
                'text-[14px] font-semibold leading-5 tracking-[-0.01em]',
                isPlanned ? 'text-ink-muted' : 'text-ink',
              )}
            >
              {phase.title}
            </h3>
          </div>
          <Badge tone={badge.tone} icon={badge.icon} size="sm">
            {phase.statusLabel}
          </Badge>
        </div>
        <p className="mt-2 text-[12px] leading-5 text-ink-subtle">{phase.scope}</p>
      </div>

      <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-subtle">
        {phase.targetLabel}
      </p>
    </li>
  )
}
