import { useEffect, useMemo } from 'react'
import { Badge } from '@/components/ui/Badge'
import { DEFAULT_CAMERA_PRESET, DEFAULT_DISPLAY_QUALITY } from '@/config/studio'
import type { CameraPresetId } from '@/config/studio'
import { StudioViewport } from '@/features/studio/StudioViewport'
import { SimulationTransport } from '@/features/simulator/SimulationTransport'
import { SimulationSourceBadge } from '@/features/simulator/SimulationSourceBadge'
import { runDurationSeconds, runFrameStartTimes, useSimulationPlayer } from '@/features/simulator/playback'
import { equipmentItemsForFrame, playbackSourceForWorkspace } from '@/services/simulation/studioKeyframes'
import type { CompletedPerformanceRun } from '@/services/performance/summary'
import { DEFAULT_BALL_SCALE } from '@/domain'
import type { Squad } from '@/domain'
import type { SimulationFrame } from '@/domain/simulation'

interface EmbeddedPerformancePlayerProps {
  run: CompletedPerformanceRun['run']
  scenario: CompletedPerformanceRun['scenario']
  squads: readonly Squad[]
  camera: CameraPresetId
  onCameraChange: (preset: CameraPresetId) => void
  /** When the 30-second recorder drives frames, it overrides the local player. */
  overrideFrameIndex?: number | null
  /** Smoother sub-frame sampled frame supplied by the 60 fps video exporter. */
  overrideSimulationFrame?: SimulationFrame | null
}

/**
 * Embedded Performance Analysis player. Uses the same shared playback clock and
 * transport controls as Match Simulator so saved runs behave identically.
 */
export function EmbeddedPerformancePlayer({
  run,
  scenario,
  squads,
  camera,
  onCameraChange,
  overrideFrameIndex = null,
  overrideSimulationFrame = null,
}: EmbeddedPerformancePlayerProps) {
  const frameStartTimes = useMemo(() => runFrameStartTimes(run), [run])
  const totalDurationSeconds = useMemo(() => runDurationSeconds(run, scenario.duration), [run, scenario.duration])
  const player = useSimulationPlayer({ frameStartTimes, totalDurationSeconds, resetKey: scenario.id })
  const exporting = overrideFrameIndex !== null
  const pausePlayer = player.pause
  useEffect(() => { if (exporting) pausePlayer() }, [exporting, pausePlayer])
  const workspace = scenario.workspace
  const frameIndex = exporting ? Math.max(0, overrideFrameIndex) : player.frameIndex
  const frame = exporting
    ? (overrideSimulationFrame ?? run.frames[Math.min(frameIndex, run.frames.length - 1)] ?? null)
    : (run.frames[Math.min(frameIndex, run.frames.length - 1)] ?? null)
  const source = playbackSourceForWorkspace(workspace, run.source)
  const equipment = equipmentItemsForFrame(workspace, frame)
  return <div data-performance-review-run={scenario.id} data-performance-player="" className="min-w-0">
    <StudioViewport
      format={workspace.format}
      pitch={workspace.pitch}
      preset={camera}
      resetNonce={0}
      quality={DEFAULT_DISPLAY_QUALITY}
      homeTeam={workspace.home}
      awayTeam={workspace.away}
      homeSquad={squads.find((item) => item.id === workspace.home.squadId) ?? null}
      awaySquad={squads.find((item) => item.id === workspace.away.squadId) ?? null}
      labelMode={workspace.display.playerLabelMode}
      selectedSlot={null}
      onSelectSlot={() => {}}
      onMoveSlot={() => {}}
      onClearSlotSelection={() => {}}
      onSelectPreset={onCameraChange}
      onResetCamera={() => onCameraChange(DEFAULT_CAMERA_PRESET)}
      simulationFrame={frame}
      ballScale={scenario.ballScale ?? DEFAULT_BALL_SCALE}
      equipmentOverride={equipment}
      hiddenDrawingIds={frame?.hiddenDrawings}
    />
    <div className="mt-3">
      <SimulationTransport
        frameCount={run.frames.length}
        frameIndex={frameIndex}
        positionSeconds={exporting ? (frame?.time ?? 0) : player.positionSeconds}
        totalDurationSeconds={totalDurationSeconds}
        playing={!exporting && player.playing}
        speed={player.speed}
        loop={player.loop}
        onTogglePlay={() => { if (!exporting) player.toggle() }}
        onRestart={player.restart}
        onPrevious={player.previousFrame}
        onNext={player.nextFrame}
        onSelectFrame={player.selectFrame}
        onSpeedChange={player.setSpeed}
        onLoopChange={player.setLoop}
        details={<span className="inline-flex flex-wrap items-center gap-1.5"><SimulationSourceBadge source={source} /><Badge tone="neutral">{run.engineVersion}</Badge></span>}
      />
    </div>
  </div>
}
