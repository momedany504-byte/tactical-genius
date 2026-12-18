import { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Tabs } from '@/components/ui/Tabs'
import { FormatBlueprintPreview } from '@/components/pitch/FormatBlueprintPreview'
import { MATCH_FORMAT_IDS, MATCH_FORMATS, PITCH_FORMATS } from '@/domain'
import type { MatchFormatId } from '@/domain'
import { formatDimensions, formatMetres, formatNumber, formatRange } from '@/lib/format'

const FORMAT_TAB_LABELS: Record<MatchFormatId, string> = {
  '11-a-side': '11-a-side',
  '7-a-side': '7-a-side',
  '5-a-side': 'Futsal',
}

const TABS = MATCH_FORMAT_IDS.map((id) => ({ value: id, label: FORMAT_TAB_LABELS[id] }))

interface SpecRow {
  label: string
  value: string
}

function buildSpecRows(format: MatchFormatId): SpecRow[] {
  const info = MATCH_FORMATS[format]
  const { official, training } = PITCH_FORMATS[format]
  const markings = official.markings
  const penaltyArea =
    markings.penaltyArea.kind === 'box'
      ? `Box · ${formatNumber(markings.penaltyArea.depth)} × ${formatNumber(markings.penaltyArea.width)} m`
      : `Arcs · r ${formatMetres(markings.penaltyArea.radius)}, join ${formatMetres(markings.penaltyArea.joinWidth)}`

  return [
    {
      label: 'Pitch length × width',
      value: formatDimensions(official.dimensions.length, official.dimensions.width),
    },
    {
      label: 'Training range',
      value: `${formatRange(training.bounds.length.min, training.bounds.length.max)} × ${formatRange(
        training.bounds.width.min,
        training.bounds.width.max,
      )} m`,
    },
    { label: 'Players per team', value: `${info.playersPerTeam}v${info.playersPerTeam}` },
    {
      label: 'Venue · surface',
      value: `${info.venue === 'indoor' ? 'Indoor' : 'Outdoor'} · ${info.surface}`,
    },
    { label: 'Penalty area', value: penaltyArea },
    {
      label: 'Goal area',
      value: markings.goalArea
        ? `Box · ${formatNumber(markings.goalArea.depth)} × ${formatNumber(markings.goalArea.width)} m`
        : 'Not used',
    },
    {
      label: 'Penalty mark',
      value: markings.penaltyMarkDistance !== null ? formatMetres(markings.penaltyMarkDistance) : 'Not used',
    },
    {
      label: 'Penalty arc',
      value:
        markings.penaltyArcRadius !== null
          ? `Radius ${formatMetres(markings.penaltyArcRadius)}`
          : 'Not used',
    },
    {
      label: 'Goal (width × height × depth)',
      value: `${formatNumber(markings.goal.width)} × ${formatNumber(markings.goal.height)} × ${formatNumber(
        markings.goal.depth,
      )} m`,
    },
    { label: 'Centre circle', value: `Radius ${formatMetres(markings.centreCircleRadius)}` },
    { label: 'Corner arc', value: `Radius ${formatMetres(markings.cornerArcRadius)}` },
    { label: 'Line width', value: formatMetres(markings.lineWidth) },
    {
      label: 'Second penalty mark',
      value:
        markings.secondPenaltyMarkDistance !== null
          ? `${formatMetres(markings.secondPenaltyMarkDistance)} · flank marks ${
              markings.secondPenaltyMarkFlankDistance !== null
                ? formatMetres(markings.secondPenaltyMarkFlankDistance)
                : '—'
            }`
          : 'Not used',
    },
    {
      label: 'Substitution zone',
      value: markings.substitutionZone
        ? `${formatNumber(markings.substitutionZone.length)} m zone · ${formatNumber(
            markings.substitutionZone.clearZone,
          )} m clear zone`
        : 'Not used',
    },
  ]
}

export interface FormatSpecExplorerProps {
  /** Unique prefix for tab and panel ids on the page. */
  idPrefix: string
  className?: string
}

/**
 * Real, domain-driven comparison of the three official pitch systems. Used on
 * the dashboard and in the live Tactical Studio.
 */
export function FormatSpecExplorer({ idPrefix, className }: FormatSpecExplorerProps) {
  const [format, setFormat] = useState<MatchFormatId>('11-a-side')
  const info = MATCH_FORMATS[format]
  const { official } = PITCH_FORMATS[format]
  const rows = buildSpecRows(format)

  return (
    <div className={className}>
      <Tabs
        items={TABS}
        value={format}
        onChange={setFormat}
        idPrefix={idPrefix}
        label="Choose a match format"
      >
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
          <div className="rounded-2xl border border-line/80 bg-canvas/60 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-subtle">
                  Official layout
                </p>
                <h3 className="mt-1 text-[15px] font-semibold tracking-[-0.015em] text-ink">
                  {info.name}
                </h3>
              </div>
              <Badge tone="turf" size="sm" className="shrink-0">
                Official
              </Badge>
            </div>

            <div className="mt-4">
              <FormatBlueprintPreview format={format} />
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line/70 pt-4 text-[12px]">
              <div>
                <dt className="text-ink-subtle">Length × width</dt>
                <dd className="mt-1 font-mono text-[12px] text-ink">
                  {formatDimensions(official.dimensions.length, official.dimensions.width)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Goal (W × H × D)</dt>
                <dd className="mt-1 whitespace-nowrap font-mono text-[11.5px] text-ink">
                  {formatNumber(official.markings.goal.width)} ×{' '}
                  {formatNumber(official.markings.goal.height)} ×{' '}
                  {formatNumber(official.markings.goal.depth)} m
                </dd>
              </div>
            </dl>

            <p className="mt-4 text-[11.5px] leading-5 text-ink-subtle">{official.reference}</p>
          </div>

          <div>
            <dl className="grid gap-2.5 sm:grid-cols-2">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="rounded-xl border border-line/70 bg-surface/45 px-3.5 py-3"
                >
                  <dt className="text-[9.5px] font-semibold uppercase tracking-[0.15em] text-ink-subtle">
                    {row.label}
                  </dt>
                  <dd className="mt-1 text-[12.5px] font-medium leading-5 text-ink">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] leading-5 text-ink-subtle">
              Training pitches keep this format&apos;s marking family — boxes stay boxes, futsal arcs
              stay arcs — while dimensions and marking sizes can be adjusted inside the training
              range.
            </p>
          </div>
        </div>
      </Tabs>
    </div>
  )
}
