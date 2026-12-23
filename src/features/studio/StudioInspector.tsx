import type { ReactNode } from 'react'
import {
  Activity,
  CircleCheck,
  Gauge,
  Layers3,
  Lock,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { DISPLAY_QUALITY_OPTIONS, PITCH_STANDARD_OPTIONS } from '@/config/studio'
import type { DisplayQuality } from '@/config/studio'
import { MATCH_FORMAT_IDS, MATCH_FORMATS, validatePitchConfiguration } from '@/domain'
import type { MatchFormatId, SessionWorkspace } from '@/domain'
import { cn } from '@/lib/cn'
import { formatDimensions, formatNumber } from '@/lib/format'
import { useStudioStore } from '@/store'
import { useLanguage } from '@/services/localization'
import { LineupCard } from './LineupCard'
import type { RenderMetrics } from './scene/sceneTelemetry'
import { SelectedSlotCard } from './SelectedSlotCard'
import { DrawingInspector } from './editor/DrawingInspector'
import { EquipmentInspector } from './editor/EquipmentInspector'
import { InstructionPanels } from './editor/InstructionPanels'

const FORMAT_LABELS: Record<MatchFormatId, string> = {
  '11-a-side': '11-a-side',
  '7-a-side': '7-a-side',
  '5-a-side': 'Futsal',
}

const PLANNED_INSPECTOR = [
  { label: 'Rule-based simulation', phase: 'Phase 6' },
] as const

interface SegmentButtonProps {
  active: boolean
  onClick: () => void
  children: ReactNode
}

function SegmentButton({ active, onClick, children }: SegmentButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors duration-200',
        active
          ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
          : 'border border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

interface StudioInspectorProps {
  format: MatchFormatId
  workspace: SessionWorkspace
  quality: DisplayQuality
  metrics: RenderMetrics | null
}

/**
 * Studio inspector: live lineup and selected-slot editors, pitch-standard and
 * quality controls, honest workspace status and live renderer diagnostics.
 * Panels that belong to later phases stay clearly marked as planned.
 */
export function StudioInspector({ format, workspace, quality, metrics }: StudioInspectorProps) {
  const { t } = useLanguage()
  const setPitchStandard = useStudioStore((state) => state.setPitchStandard)
  const setDisplayQuality = useStudioStore((state) => state.setDisplayQuality)
  const sessionName = useStudioStore((state) => state.session.name)
  const squadCount = useStudioStore((state) => state.squads.length)
  // Subscribe to the stable workspaces record and derive the list during render;
  // a selector returning a fresh array would loop useSyncExternalStore.
  const workspaces = useStudioStore((state) => state.session.workspaces)
  const createdFormats = MATCH_FORMAT_IDS.filter((candidate) => workspaces[candidate] !== undefined)
  const validation = validatePitchConfiguration(format, workspace.pitch)
  const standardOption = PITCH_STANDARD_OPTIONS.find(
    (option) => option.id === workspace.pitch.standard,
  )
  const qualityOption = DISPLAY_QUALITY_OPTIONS.find((option) => option.id === quality)
  const pitch = workspace.pitch

  return (
    <aside
      aria-label="Studio inspector"
      className="tg-rise tg-rise-3 grid gap-4 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto xl:overscroll-contain xl:pr-1.5"
    >
      <LineupCard workspace={workspace} />
      <SelectedSlotCard workspace={workspace} />
      <InstructionPanels />
      <DrawingInspector />
      <EquipmentInspector equipment={workspace.equipment} />

      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
            <SlidersHorizontal className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
            Pitch standard
          </h2>
          <Badge
            size="sm"
            tone={validation.valid ? 'turf' : 'danger'}
            icon={validation.valid ? CircleCheck : TriangleAlert}
          >
            {validation.valid ? 'Validated' : 'Invalid'}
          </Badge>
        </div>
        <div role="group" aria-label="Pitch standard" className="mt-3 grid grid-cols-2 gap-1.5">
          {PITCH_STANDARD_OPTIONS.map((option) => (
            <SegmentButton
              key={option.id}
              active={pitch.standard === option.id}
              onClick={() => setPitchStandard(option.id)}
            >
              {option.label}
            </SegmentButton>
          ))}
        </div>
        <p className="mt-2.5 text-[11.5px] leading-5 text-ink-subtle">{standardOption?.description}</p>
        <p className="mt-2 font-mono text-[10px] uppercase leading-4 tracking-[0.08em] text-ink-subtle">
          {formatDimensions(pitch.dimensions.length, pitch.dimensions.width)} ·{' '}
          {formatNumber(pitch.markings.lineWidth)} m lines
        </p>
        <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
          {MATCH_FORMATS[format].officialReference}
        </p>
      </Card>

      <Card className="p-4">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <Gauge className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
          Render quality
        </h2>
        <div role="group" aria-label="Render quality" className="mt-3 grid grid-cols-2 gap-1.5">
          {DISPLAY_QUALITY_OPTIONS.map((option) => (
            <SegmentButton
              key={option.id}
              active={quality === option.id}
              onClick={() => setDisplayQuality(option.id)}
            >
              {t(option.label)}
            </SegmentButton>
          ))}
        </div>
        <p className="mt-2.5 text-[11.5px] leading-5 text-ink-subtle">
          {qualityOption ? t(qualityOption.description) : null}
        </p>
      </Card>

      <Card className="p-4">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <Layers3 className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
          Workspace
        </h2>
        <dl className="mt-3 space-y-2 text-[11.5px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-subtle">Session</dt>
            <dd className="truncate font-medium text-ink">{sessionName}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-subtle">Active format</dt>
            <dd className="font-medium text-ink">{MATCH_FORMATS[format].name}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-subtle">Home squad</dt>
            <dd className="truncate font-medium text-ink">
              {workspace.home.squadId ? workspace.home.name : 'Unassigned'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-subtle">Away squad</dt>
            <dd className="truncate font-medium text-ink">
              {workspace.away.squadId ? workspace.away.name : 'Unassigned'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-subtle">Squad library</dt>
            <dd className="font-medium text-ink">
              {squadCount} {squadCount === 1 ? 'squad' : 'squads'} · local library
            </dd>
          </div>
        </dl>
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Created format workspaces">
          {MATCH_FORMAT_IDS.map((candidate) => {
            const created = createdFormats.includes(candidate)
            return (
              <li key={candidate}>
                <Badge size="sm" tone={created ? 'turf' : 'neutral'}>
                  {FORMAT_LABELS[candidate]}
                  {created ? '' : ' · new'}
                </Badge>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 border-t border-line/70 pt-2.5 text-[11px] leading-5 text-ink-subtle">
          Sessions, squads, formations, lineups and drawings autosave locally. Check the toolbar's
          save status before closing. Camera changes are temporary.
        </p>
      </Card>

      <Card className="p-4">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <Activity className="size-3.5 text-turf-300" strokeWidth={1.9} aria-hidden="true" />
          Render diagnostics
        </h2>
        <dl className="mt-3 grid grid-cols-3 gap-2">
          {[
            { label: 'Draw calls', value: metrics ? String(metrics.drawCalls) : '—' },
            { label: 'Triangles', value: metrics ? formatNumber(metrics.triangles) : '—' },
            { label: 'FPS', value: metrics ? String(metrics.fps) : '—' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-line/70 bg-canvas/45 px-2.5 py-2"
            >
              <dt className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
                {item.label}
              </dt>
              <dd className="mt-1 font-mono text-[13px] font-medium text-turf-200">{item.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[10.5px] leading-4 text-ink-subtle">
          Measured live from the WebGL renderer and sampled once per second.
        </p>
      </Card>

      <Card className="p-4">
        <h2 className="text-[12px] font-semibold text-ink">What&apos;s next</h2>
        <ul className="mt-3 space-y-2">
          {PLANNED_INSPECTOR.map((item) => (
            <li key={item.label} className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="flex min-w-0 items-center gap-1.5 text-ink-muted">
                <Lock className="size-3.5 shrink-0 text-ink-subtle" strokeWidth={1.8} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              <Badge size="sm" tone="neutral">
                {item.phase}
              </Badge>
            </li>
          ))}
        </ul>
        <p className="mt-3 border-t border-line/70 pt-2.5 text-[11px] leading-5 text-ink-subtle">
          Planned panels are labelled, not stubbed with fake controls or invented player data.
        </p>
      </Card>
    </aside>
  )
}
