import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { RefreshCw, TriangleAlert, WifiOff } from 'lucide-react'
import { ACESFilmicToneMapping } from 'three'
import type { CameraPresetId, DisplayQuality } from '@/config/studio'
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
import { CAMERA_FOV_DEG } from './cameraPoses'
import { PitchScene } from './PitchScene'
import { SceneErrorBoundary } from './SceneErrorBoundary'
import type { CameraTelemetry } from './sceneTelemetry'
import type { SimulationFrame } from '@/domain/simulation'
import { detectWebGLSupport } from './webgl'
import { detectRenderDeviceProfile, getSceneRenderBudget } from './renderBudget'
import type { LiveSimulationRef } from '../simulation/liveSimulation'

export interface StudioCanvasProps {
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
  drawingsOverride?: readonly TacticalDrawing[]
  tacticalLayersOverride?: readonly TacticalLayer[]
}

function WebGLFallback({ reason }: { reason: string | null }) {
  return (
    <div
      role="alert"
      data-webgl-fallback=""
      className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_at_50%_20%,#10231b_0%,#07100c_70%)] p-5"
    >
      <div className="max-w-md rounded-2xl border border-line-strong bg-surface/90 p-5 text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl border border-gold-300/25 bg-gold-300/10 text-gold-200">
          <WifiOff className="size-5" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h2 className="mt-3 text-[15px] font-semibold text-ink">3D viewport unavailable</h2>
        <p className="mt-1.5 text-[12.5px] leading-5 text-ink-muted">
          {reason ??
            'The 3D view is unavailable in this browser. The studio controls remain usable, but the pitch cannot be drawn.'}
        </p>
        <p className="mt-3 border-t border-line/70 pt-3 text-[11.5px] leading-5 text-ink-subtle">
          Try enabling hardware acceleration in your browser settings, then reload the page.
        </p>
      </div>
    </div>
  )
}

function ContextLostOverlay({ onReload }: { onReload: () => void }) {
  return (
    <div
      role="alert"
      data-context-lost=""
      className="flex h-full w-full items-center justify-center bg-[#07100c] p-5"
    >
      <div className="max-w-md rounded-2xl border border-gold-300/25 bg-surface/90 p-5 text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl border border-gold-300/25 bg-gold-300/10 text-gold-200">
          <TriangleAlert className="size-5" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h2 className="mt-3 text-[15px] font-semibold text-ink">3D view paused</h2>
        <p className="mt-1.5 text-[12.5px] leading-5 text-ink-muted">
          The browser paused the 3D view to free up resources. Your work is untouched — reload the
          view to continue.
        </p>
        <button
          type="button"
          onClick={onReload}
          className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-turf-400 px-3.5 text-xs font-semibold text-canvas transition-colors hover:bg-turf-300"
        >
          <RefreshCw className="size-3.5" strokeWidth={2} aria-hidden="true" />
          Reload 3D view
        </button>
      </div>
    </div>
  )
}

/**
 * Lazy-loaded 3D viewport entry. Owns WebGL capability detection, error
 * isolation and context-loss recovery so the surrounding studio stays usable
 * in every failure mode. Data attributes expose live state for diagnostics.
 */
export default function StudioCanvas({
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
  drawingsOverride,
  tacticalLayersOverride,
}: StudioCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [support] = useState(detectWebGLSupport)
  const [remountKey, setRemountKey] = useState(0)
  const [contextLost, setContextLost] = useState(false)
  const [camera, setCamera] = useState<CameraTelemetry | null>(null)
  const deviceProfile = useMemo(() => detectRenderDeviceProfile(), [])
  const renderBudget = useMemo(() => getSceneRenderBudget(quality, deviceProfile), [deviceProfile, quality])

  const reloadScene = useCallback(() => {
    setContextLost(false)
    setRemountKey((key) => key + 1)
  }, [])

  // WebGL context loss does not bubble, so listen in the capture phase on the wrapper.
  useEffect(() => {
    const container = containerRef.current
    if (!container || !support.supported) return
    const handleLost = (event: Event) => {
      event.preventDefault()
      setContextLost(true)
    }
    const handleRestored = () => setContextLost(false)
    container.addEventListener('webglcontextlost', handleLost, true)
    container.addEventListener('webglcontextrestored', handleRestored, true)
    return () => {
      container.removeEventListener('webglcontextlost', handleLost, true)
      container.removeEventListener('webglcontextrestored', handleRestored, true)
    }
  }, [support.supported, remountKey])

  const cameraState = camera?.state ?? 'preset'
  const cameraPosition = camera ? camera.position.map((value) => value.toFixed(2)).join(',') : ''

  return (
    <div
      ref={containerRef}
      data-studio-viewport=""
      data-format={format}
      data-camera-state={cameraState}
      data-camera-preset={preset}
      data-camera-position={cameraPosition}
      data-quality={quality}
      data-webgl={support.supported ? 'supported' : 'unavailable'}
      className="relative isolate h-full w-full overflow-hidden bg-[#07100c]"
    >
      {!support.supported ? (
        <WebGLFallback reason={support.reason} />
      ) : contextLost ? (
        <ContextLostOverlay onReload={reloadScene} />
      ) : (
        <SceneErrorBoundary key={remountKey} onRetry={reloadScene}>
          <Canvas
            // 'percentage' maps to THREE.PCFShadowMap; R3F's boolean/soft modes
            // still request the removed PCFSoftShadowMap in three r187.
            shadows={renderBudget.shadows ? 'percentage' : false}
            dpr={renderBudget.pixelRatio}
            gl={{
              antialias: true,
              powerPreference: 'high-performance',
              alpha: false,
              stencil: false,
              preserveDrawingBuffer: true,
            }}
            camera={{ fov: CAMERA_FOV_DEG, near: 0.5, far: 900, position: [0, 60, 90] }}
            onCreated={({ gl }) => {
              gl.toneMapping = ACESFilmicToneMapping
              gl.toneMappingExposure = 1.05
            }}
            onPointerMissed={onClearSlotSelection}
          >
            <PitchScene
              format={format}
              pitch={pitch}
              preset={preset}
              resetNonce={resetNonce}
              renderBudget={renderBudget}
              homeTeam={homeTeam}
              awayTeam={awayTeam}
              homeSquad={homeSquad}
              awaySquad={awaySquad}
              labelMode={labelMode}
              selectedSlot={selectedSlot}
              onSelectSlot={onSelectSlot}
              onMoveSlot={onMoveSlot}
              onCameraChange={setCamera}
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
          </Canvas>
        </SceneErrorBoundary>
      )}
    </div>
  )
}
