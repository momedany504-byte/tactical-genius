import { lazy, Suspense } from 'react'
import { Camera, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { CAMERA_PRESETS } from '@/config/studio'
import type { CameraPresetId, DisplayQuality } from '@/config/studio'
import { MATCH_FORMATS } from '@/domain'
import type {
  BallState,
  EntityId,
  MatchFormatId,
  NormalizedPoint,
  PitchConfiguration,
  PlayerLabelMode,
  Squad,
  TeamSetup,
  TeamSide,
  TrainingEquipmentItem,
} from '@/domain'
import { cn } from '@/lib/cn'
import type { RenderMetrics } from './scene/sceneTelemetry'
import type { SimulationFrame } from '@/domain/simulation'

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
  onMetrics: (metrics: RenderMetrics) => void
  simulationFrame?: SimulationFrame | null
  ballScale?: number
  ballPreview?: NormalizedPoint | null
  ball?: BallState | null
  equipmentOverride?: readonly TrainingEquipmentItem[]
  hiddenDrawingIds?: readonly string[]
  locked?: boolean
  onMoveEquipment?: (equipmentId: string, point: NormalizedPoint) => void
  drawingsInteractive?: boolean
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
  onMetrics,
  simulationFrame,
  ballScale,
  ballPreview,
  ball,
  equipmentOverride,
  hiddenDrawingIds,
  locked,
  onMoveEquipment,
  drawingsInteractive,
}: StudioViewportProps) {
  const info = MATCH_FORMATS[format]

  return (
    <section dir="ltr" aria-labelledby="studio-viewport-heading" className="tg-rise tg-rise-2 min-w-0">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface/75">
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
          <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-subtle">
            <Camera className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
            Perspective
          </span>
        </div>

        <div className="relative h-[clamp(320px,52vh,540px)] w-full">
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
              onMetrics={onMetrics}
              simulationFrame={simulationFrame}
              ballScale={ballScale}
              ballPreview={ballPreview}
              ball={ball}
              equipmentOverride={equipmentOverride}
              hiddenDrawingIds={hiddenDrawingIds}
              locked={locked}
              onMoveEquipment={onMoveEquipment}
              drawingsInteractive={drawingsInteractive}
            />
          </Suspense>
          <p className="pointer-events-none absolute bottom-3 left-3 z-10 hidden rounded-lg border border-white/10 bg-canvas/70 px-2.5 py-1.5 text-[10.5px] font-medium text-ink-muted backdrop-blur-sm sm:block">
            Drag a player token to move · Drag the pitch to orbit · Scroll or pinch to zoom · Right-drag to pan
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 px-3.5 py-2.5">
          <div role="group" aria-label="Camera presets" className="flex flex-wrap items-center gap-1">
            {CAMERA_PRESETS.map((option) => {
              const active = option.id === preset
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  data-camera-preset={option.id}
                  title={option.description}
                  onClick={() => onSelectPreset(option.id)}
                  className={cn(
                    'inline-flex h-8 items-center rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors duration-200',
                    active
                      ? 'bg-turf-400/10 text-turf-100 shadow-[inset_0_0_0_1px_rgba(63,200,132,0.28)]'
                      : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink',
                  )}
                >
                  {option.label}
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
            Reset view
          </button>
        </div>
      </div>
    </section>
  )
}
