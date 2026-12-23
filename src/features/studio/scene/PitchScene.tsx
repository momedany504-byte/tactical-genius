import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { CameraPresetId } from '@/config/studio'
import { buildPitchPlan } from '@/domain'
import type {
  EntityId,
  MatchFormatId,
  NormalizedPoint,
  PitchConfiguration,
  PlayerLabelMode,
  Squad,
  TeamSetup,
  TeamSide,
} from '@/domain'
import { CameraRig } from './CameraRig'
import { CornerFlags } from './CornerFlags'
import { EquipmentLayer } from './EquipmentLayer'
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
  }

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
      <TacticalDrawings dimensions={plan.dimensions} />
      <EquipmentLayer dimensions={plan.dimensions} controlsRef={controlsRef} />
      <PlayerTokens {...tokenProps} side="home" team={homeTeam} squad={homeSquad} />
      <PlayerTokens {...tokenProps} side="away" team={awayTeam} squad={awaySquad} />
      {simulationFrame ? <SimulationBall position={simulationFrame.ball} length={plan.dimensions.length} width={plan.dimensions.width} shadows={renderBudget.shadows} /> : null}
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

function SimulationBall({ position, length, width, shadows }: { position: { x: number; y: number }; length: number; width: number; shadows: boolean }) {
  return <mesh position={[position.x - length / 2, 0.24, position.y - width / 2]} castShadow={shadows}>
    <sphereGeometry args={[0.34, 12, 10]} />
    <meshStandardMaterial color="#f8faf8" roughness={0.34} />
  </mesh>
}
