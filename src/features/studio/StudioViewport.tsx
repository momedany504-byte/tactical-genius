import { lazy, Suspense } from 'react'
import { Box, Camera, CircleDot, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { CAMERA_PRESETS } from '@/config/studio'
import type { CameraPresetId, DisplayQuality } from '@/config/studio'
import type { PlayerRepresentation } from '@/config/studio'
import { MATCH_FORMAT_IDS, MATCH_FORMATS } from '@/domain'
import type {
  BallState,
  EntityId,
  MatchFormatId,
  NormalizedPoint,
  PitchConfiguration,
  PlayerLabelMode,
  Squad,
  TacticalDrawing,
  TacticalLayer,
  TeamSetup,
  TeamSide,
  TrainingEquipmentItem,
} from '@/domain'
import { cn } from '@/lib/cn'
import type { SimulationFrame } from '@/domain/simulation'
import { useLanguage } from '@/services/localization'
import type { LiveSimulationRef } from './simulation/liveSimulation'

const StudioCanvas = lazy(() => import('./scene/StudioCanvas'))

interface StudioViewportProps {
  format: MatchFormatId
  pitch: PitchConfiguration
  preset: CameraPresetId
  resetNonce: number
  quality: DisplayQuality
  homeTeam: TeamSetup
  awayTeam: TeamSetup
  homeSquad: Squad | null
  awaySquad: Squad | null
  labelMode: PlayerLabelMode
  selectedSlot: { side: TeamSide; slotId: EntityId } | null
  onSelectSlot: (side: TeamSide, slotId: EntityId) => void
  onMoveSlot: (side: TeamSide, slotId: EntityId, point: NormalizedPoint) => void
  onClearSlotSelection: () => void
  onSelectPreset: (preset: CameraPresetId) => void
  onResetCamera: () => void
  simulationFrame?: SimulationFrame | null
  ballScale?: number
  ballPreview?: NormalizedPoint | null
  ball?: BallState | null
  equipmentOverride?: readonly TrainingEquipmentItem[]
  hiddenDrawingIds?: readonly string[]
  locked?: boolean
  onMoveEquipment?: (equipmentId: string, point: NormalizedPoint) => void
  drawingsInteractive?: boolean
  liveSimulation?: LiveSimulationRef
  representation?: PlayerRepresentation
  onRepresentationChange?: (representation: PlayerRepresentation) => void
  /** Shows the compact pitch-format segmented control in the LIVE PITCH header. */
  showFormatSwitcher?: boolean
  onSelectFormat?: (format: MatchFormatId) => void
  /** Comparison panels use the same viewport without its duplicate header/camera chrome. */
  compact?: boolean
  /** Explicit board drawings/layers for embedded split views (defaults to the live editing workspace). */
  drawingsOverride?: readonly TacticalDrawing[]
  tacticalLayersOverride?: readonly TacticalLayer[]
}

function CanvasLoading() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#07100c]">
      <span className="size-8 rounded-full border-2 border-turf-400/25 border-t-turf-300" aria-hidden="true" />
      <p role="status" className="text-[12px] text-ink-subtle">
        Building the 3D pitch…
      </p>
    </div>
  )
}

/**
 * Live 3D viewport card: lazy-loaded canvas, camera preset bar and the input
 * hint overlay. The canvas is never remounted for format changes so the WebGL
 * context is reused across all three environments.
 */
export function StudioViewport({
  format,
  pitch,
  preset,
  resetNonce,
  quality,
  homeTeam,
  awayTeam,
  homeSquad,
  awaySquad,
  labelMode,
  selectedSlot,
  onSelectSlot,
  onMoveSlot,
  onClearSlotSelection,
  onSelectPreset,
  onResetCamera,
  simulationFrame,
  ballScale,
  ballPreview,
  ball,
  equipmentOverride,
  hiddenDrawingIds,
  locked,
  onMoveEquipment,
  drawingsInteractive,
  liveSimulation,
  representation,
  onRepresentationChange,
  showFormatSwitcher = false,
  onSelectFormat,
  compact = false,
  drawingsOverride,
  tacticalLayersOverride,
}: StudioViewportProps) {
  const info = MATCH_FORMATS[format]
  const { t } = useLanguage()

  return (
    <section dir="ltr" aria-labelledby="studio-viewport-heading" className="tg-rise tg-rise-2 min-w-0">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface/75">
        {!compact ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line/80 px-3.5 py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2
              id="studio-viewport-heading"
              className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-ink-subtle"
            >
              Live pitch · {info.name}
            </h2>
            <Badge size="sm" tone="neutral">
              {pitch.dimensions.length} × {pitch.dimensions.width} m
            </Badge>
            <Badge size="sm" tone={pitch.standard === 'official' ? 'turf' : 'gold'}>
              {pitch.standard === 'official' ? 'Official spec' : 'Training spec'}
            </Badge>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {showFormatSwitcher && onSelectFormat ? (
              <div
                role="group"
                aria-label={t('Pitch format')}
                data-studio-format-switcher=""
                className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-canvas/45 p-0.5"
              >
                {MATCH_FORMAT_IDS.map((id) => {
                  const active = format === id
                  return <button
                    key={id}
                    type="button"
                    data-format-switcher={id}
                    aria-pressed={active}
                    onClick={() => { if (!active) onSelectFormat(id) }}
                    className={cn(
                      'inline-flex h-7 items-center rounded-md px-2 text-[10.5px] font-semibold transition-colors',
                      active
                        ? 'bg-turf-400/15 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
                        : 'text-ink-subtle hover:text-ink',
                    )}
                  >
                    {t(MATCH_FORMATS[id].name)}
                  </button>
                })}
              </div>
            ) : null}
            {representation && onRepresentationChange ? (
              <div role="group" aria-label={t('Player representation')} data-player-representation-toggle="" className="inline-flex items-center rounded-lg border border-line bg-canvas/45 p-0.5">
                {(['3d', 'discs'] as const).map((mode) => {
                  const active = representation === mode
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      data-player-representation={mode}
                      title={t(mode === '3d' ? 'Show full 3D player models' : 'Show flat numbered tactical discs')}
                      onClick={() => onRepresentationChange(mode)}
                      className={cn(
                        'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[10.5px] font-semibold transition-colors',
                        active ? 'bg-turf-400/15 text-turf-100' : 'text-ink-subtle hover:text-ink',
                      )}
                    >
                      {mode === '3d' ? <Box className="size-3" aria-hidden="true" /> : <CircleDot className="size-3" aria-hidden="true" />}
                      {t(mode === '3d' ? '3D Players' : 'Discs')}
                    </button>
                  )
                })}
              </div>
            ) : null}
            <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-subtle">
              <Camera className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              Perspective
            </span>
          </div>
        </div>
        ) : null}

        <div className={cn('relative w-full', compact ? 'h-[clamp(300px,42vh,470px)]' : 'h-[clamp(320px,52vh,540px)]')}>
          <Suspense fallback={<CanvasLoading />}>
            <StudioCanvas
              format={format}
              pitch={pitch}
              preset={preset}
              resetNonce={resetNonce}
              quality={quality}
              homeTeam={homeTeam}
              awayTeam={awayTeam}
              homeSquad={homeSquad}
              awaySquad={awaySquad}
              labelMode={labelMode}
              selectedSlot={selectedSlot}
              onSelectSlot={onSelectSlot}
              onMoveSlot={onMoveSlot}
              onClearSlotSelection={onClearSlotSelection}
              simulationFrame={simulationFrame}
              ballScale={ballScale}
              ballPreview={ballPreview}
              ball={ball}
              equipmentOverride={equipmentOverride}
              hiddenDrawingIds={hiddenDrawingIds}
              locked={locked}
              onMoveEquipment={onMoveEquipment}
              drawingsInteractive={drawingsInteractive}
              liveSimulation={liveSimulation}
              drawingsOverride={drawingsOverride}
              tacticalLayersOverride={tacticalLayersOverride}
            />
          </Suspense>
          {!compact ? <p className="pointer-events-none absolute bottom-3 left-3 z-10 hidden rounded-lg border border-white/10 bg-canvas/70 px-2.5 py-1.5 text-[10.5px] font-medium text-ink-muted backdrop-blur-sm sm:block">
            Drag a player token to move · Drag the pitch to orbit · Scroll or pinch to zoom · Right-drag to pan
          </p> : null}
        </div>

        {!compact ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 px-3.5 py-2.5">
          <div role="group" aria-label={t('Camera presets')} className="flex flex-wrap items-center gap-1">
            {CAMERA_PRESETS.map((option) => {
              const active = option.id === preset
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  data-camera-preset={option.id}
                  title={t(option.description)}
                  onClick={() => onSelectPreset(option.id)}
                  className={cn(
                    'inline-flex h-8 items-center whitespace-nowrap rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors duration-200',
                    active
                      ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
                      : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
                  )}
                >
                  {t(option.label)}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={onResetCamera}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface/60 px-2.5 text-[11.5px] font-semibold text-ink-muted transition-colors duration-200 hover:border-line-strong hover:text-ink"
          >
            <RotateCcw className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
            {t('Reset view')}
          </button>
        </div>
        ) : null}
      </div>
    </section>
  )
}
