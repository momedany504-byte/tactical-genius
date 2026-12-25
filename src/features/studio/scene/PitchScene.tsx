import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { CameraPresetId } from '@/config/studio'
import { buildPitchPlan } from '@/domain'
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
import { CameraRig } from './CameraRig'
import { CornerFlags } from './CornerFlags'
import { EquipmentLayer } from './EquipmentLayer'
import { BallLayer } from './BallLayer'
import { ballVisualGeometry } from './ballGeometry3d'
import { Goals } from './Goals'
import { Pitch } from './Pitch'
import { PlayerTokens } from './PlayerTokens'
import type { SelectedLineupSlot } from './PlayerTokens'
import { SceneMetrics } from './SceneMetrics'
import { TacticalDrawings } from './TacticalDrawings'
import { SnapshotBridge } from './SnapshotBridge'
import { Stadium } from './Stadium'
import { getScenePalette } from './scenePalette'
import type { CameraTelemetry, RenderMetrics } from './sceneTelemetry'
import type { SimulationFrame } from '@/domain/simulation'
import type { SceneRenderBudget } from './renderBudget'

interface SceneLightsProps {
  format: MatchFormatId
  highQuality: boolean
  shadowMapSize: number
  shadowExtent: number
}

function SceneLights({ format, highQuality, shadowExtent, shadowMapSize }: SceneLightsProps) {
  const palette = getScenePalette(format)
  return (
    <>
      <hemisphereLight
        args={[palette.hemisphereSky, palette.hemisphereGround, palette.hemisphereIntensity]}
      />
      <ambientLight intensity={palette.ambientIntensity} />
      <directionalLight
        position={[shadowExtent * 0.55, shadowExtent * 0.48, -shadowExtent * 0.62]}
        intensity={0.42}
        color={palette.fillColor}
      />
      <directionalLight
        position={[-shadowExtent * 0.45, shadowExtent * 1.15, shadowExtent * 0.55]}
        intensity={palette.sunIntensity}
        color={palette.sunColor}
        castShadow={highQuality}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={1}
        shadow-camera-far={shadowExtent * 4}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
    </>
  )
}

export interface PitchSceneProps {
  format: MatchFormatId
  pitch: PitchConfiguration
  preset: CameraPresetId
  resetNonce: number
  renderBudget: SceneRenderBudget
  homeTeam: TeamSetup
  awayTeam: TeamSetup
  homeSquad: Squad | null
  awaySquad: Squad | null
  labelMode: PlayerLabelMode
  selectedSlot: SelectedLineupSlot | null
  onSelectSlot: (side: TeamSide, slotId: EntityId) => void
  onMoveSlot: (side: TeamSide, slotId: EntityId, point: NormalizedPoint) => void
  onMetrics?: (metrics: RenderMetrics) => void
  onCameraChange?: (telemetry: CameraTelemetry) => void
  simulationFrame?: SimulationFrame | null
  /** Multiplier on the format's base simulation ball size. */
  ballScale?: number
  /** Normalised preview ball position shown when no simulation frame is active. */
  ballPreview?: NormalizedPoint | null
  ball?: BallState | null
  equipmentOverride?: readonly TrainingEquipmentItem[]
  hiddenDrawingIds?: readonly string[]
  locked?: boolean
  onMoveEquipment?: (equipmentId: string, point: NormalizedPoint) => void
  drawingsInteractive?: boolean
}

function setToneMappingExposure(gl: { toneMappingExposure: number }, exposure: number): void {
  gl.toneMappingExposure = exposure
}

/** The complete Three.js scene graph: atmosphere, lights, pitch, goals, flags, player tokens, camera rig and metrics. */
export function PitchScene({
  format,
  pitch,
  preset,
  resetNonce,
  renderBudget,
  homeTeam,
  awayTeam,
  homeSquad,
  awaySquad,
  labelMode,
  selectedSlot,
  onSelectSlot,
  onMoveSlot,
  onMetrics,
  onCameraChange,
  simulationFrame,
  ballScale = 1,
  ballPreview = null,
  ball,
  equipmentOverride,
  hiddenDrawingIds,
  locked = false,
  onMoveEquipment,
  drawingsInteractive = true,
}: PitchSceneProps) {
  const palette = getScenePalette(format)
  const plan = useMemo(() => buildPitchPlan(format, pitch), [format, pitch])
  const gl = useThree((state) => state.gl)
  const controlsRef = useRef<OrbitControlsImpl | null>(null)

  useEffect(() => {
    setToneMappingExposure(gl, palette.exposure)
  }, [gl, palette.exposure])

  const venueMargin = plan.format === '5-a-side' ? 5 : 7
  const framingRunOff = plan.runOff + venueMargin
  const shadowExtent = Math.max(plan.dimensions.length, plan.dimensions.width) / 2 + framingRunOff + 5

  const tokenProps = {
    format,
    labelMode,
    selectedSlot,
    dimensions: plan.dimensions,
    controlsRef,
    shadows: renderBudget.shadows,
    onSelectSlot,
    onMoveSlot,
    simulationPositions: simulationFrame ? Object.fromEntries(simulationFrame.players.map(({ id, x, y }) => [id, { x, y }])) : undefined,
    locked,
  }
  const simulationBallPosition = simulationFrame?.ball ?? (ballPreview ? { x: ballPreview.x * plan.dimensions.length, y: ballPreview.y * plan.dimensions.width } : null)

  return (
    <>
      <color attach="background" args={[palette.background]} />
      <fog attach="fog" args={[palette.fogColor, palette.fogNear, palette.fogFar]} />
      <SceneLights
        format={format}
        highQuality={renderBudget.shadows}
        shadowMapSize={renderBudget.shadowMapSize}
        shadowExtent={shadowExtent}
      />
      <Pitch plan={plan} textureAnisotropy={renderBudget.textureAnisotropy} />
      <Stadium plan={plan} shadows={renderBudget.shadows} />
      <Goals plan={plan} shadows={renderBudget.shadows} textureAnisotropy={renderBudget.textureAnisotropy} />
      <CornerFlags plan={plan} />
      <TacticalDrawings dimensions={plan.dimensions} hiddenIds={hiddenDrawingIds} interactive={drawingsInteractive} />
      <EquipmentLayer format={format} dimensions={plan.dimensions} controlsRef={controlsRef} equipmentOverride={equipmentOverride} locked={locked} onMoveEquipment={onMoveEquipment} />
      <PlayerTokens {...tokenProps} side="home" team={homeTeam} squad={homeSquad} />
      <PlayerTokens {...tokenProps} side="away" team={awayTeam} squad={awaySquad} />
      {simulationBallPosition ? <SimulationBall position={simulationBallPosition} length={plan.dimensions.length} width={plan.dimensions.width} shadows={renderBudget.shadows} format={format} ballScale={ballScale} /> : null}
      {ball ? <BallLayer format={format} dimensions={plan.dimensions} ball={ball} homeTeam={homeTeam} awayTeam={awayTeam} controlsRef={controlsRef} locked={locked} ballScale={ballScale} /> : null}
      <CameraRig
        preset={preset}
        resetNonce={resetNonce}
        dimensions={plan.dimensions}
        runOff={framingRunOff}
        goalHeight={Math.max(plan.goals[0]?.height ?? 2, 4.2)}
        controlsRef={controlsRef}
        onCameraChange={onCameraChange}
      />
      <SceneMetrics onMetrics={onMetrics} />
      <SnapshotBridge />
    </>
  )
}

function SimulationBall({ position, length, width, shadows, format, ballScale }: { position: { x: number; y: number }; length: number; width: number; shadows: boolean; format: MatchFormatId; ballScale: number }) {
  const { radius, centerY, groundY, ringInnerRadius, ringOuterRadius } = ballVisualGeometry(format, ballScale)
  const x = position.x - length / 2
  const z = position.y - width / 2
  return <>
    <mesh position={[x, centerY, z]} castShadow={shadows}>
      <sphereGeometry args={[radius, 18, 14]} />
      <meshStandardMaterial color="#f8faf8" roughness={0.34} />
    </mesh>
    {/* Subtle ground contact ring keeps the ball readable against grass stripes. */}
    <mesh position={[x, groundY, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[ringInnerRadius, ringOuterRadius, 32]} />
      <meshBasicMaterial color="#08130f" transparent opacity={0.34} depthWrite={false} toneMapped={false} />
    </mesh>
  </>
}
