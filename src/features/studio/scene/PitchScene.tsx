import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { CameraPresetId } from '@/config/studio'
import { buildPitchPlan, formationPointToGlobal, simulationPlayerKey } from '@/domain'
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
import { CameraRig } from './CameraRig'
import { CornerFlags } from './CornerFlags'
import { EquipmentLayer } from './EquipmentLayer'
import { BallLayer } from './BallLayer'
import { ballVisualGeometry } from './ballGeometry3d'
import { FootballBall } from './FootballBall'
import { createFootballTextureSet } from './footballTexture'
import { Goals } from './Goals'
import { Pitch } from './Pitch'
import { PlayerTokens } from './PlayerTokens'
import type { SelectedLineupSlot } from './PlayerTokens'
import { TacticalDrawings } from './TacticalDrawings'
import { SnapshotBridge } from './SnapshotBridge'
import { Stadium } from './Stadium'
import { StadiumAtmosphere } from './StadiumAtmosphere'
import { getScenePalette } from './scenePalette'
import type { CameraTelemetry } from './sceneTelemetry'
import type { SimulationFrame } from '@/domain/simulation'
import type { SceneRenderBudget } from './renderBudget'
import { useStudioStore } from '@/store'
import type { LiveSimulationRef } from '../simulation/liveSimulation'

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
        intensity={palette.fillIntensity}
        color={palette.fillColor}
      />
      <directionalLight
        position={[shadowExtent * 0.5, shadowExtent * 0.5, shadowExtent * 0.95]}
        intensity={palette.rimIntensity}
        color={palette.rimColor}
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
  /** Mutable Simulation Mode frame sampled by the rAF loop (never React-rendered per frame). */
  liveSimulation?: LiveSimulationRef
  drawingsOverride?: readonly TacticalDrawing[]
  tacticalLayersOverride?: readonly TacticalLayer[]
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
  liveSimulation,
  drawingsOverride,
  tacticalLayersOverride,
}: PitchSceneProps) {
  const palette = getScenePalette(format)
  const plan = useMemo(() => buildPitchPlan(format, pitch), [format, pitch])
  const gl = useThree((state) => state.gl)
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const equipmentSnapTargetId = useStudioStore((state) => state.equipmentSnapTargetId)
  const footballTextures = useMemo(
    () => createFootballTextureSet({ anisotropy: renderBudget.textureAnisotropy }),
    [renderBudget.textureAnisotropy],
  )

  useEffect(() => {
    setToneMappingExposure(gl, palette.exposure)
  }, [gl, palette.exposure])

  useEffect(() => () => footballTextures?.dispose(), [footballTextures])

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
    liveSimulation,
  }
  const simulationBallPosition = simulationFrame?.ball ?? (ballPreview ? { x: ballPreview.x * plan.dimensions.length, y: ballPreview.y * plan.dimensions.width } : null)
  let equipmentSnapWorld: { x: number; z: number } | null = null
  if (equipmentSnapTargetId && !simulationFrame) {
    for (const [side, team] of [['home', homeTeam], ['away', awayTeam]] as const) {
      const slot = team.lineup.find((entry) => entry.playerId && simulationPlayerKey(entry) === equipmentSnapTargetId)
      if (!slot) continue
      const point = formationPointToGlobal(slot, side)
      equipmentSnapWorld = {
        x: (point.x - 0.5) * plan.dimensions.length,
        z: (point.y - 0.5) * plan.dimensions.width,
      }
      break
    }
  }

  return (
    <>
      <color attach="background" args={[palette.background]} />
      <fogExp2 attach="fog" args={[palette.fogColor, palette.fogDensity]} />
      <SceneLights
        format={format}
        highQuality={renderBudget.shadows}
        shadowMapSize={renderBudget.shadowMapSize}
        shadowExtent={shadowExtent}
      />
      <Pitch plan={plan} textureAnisotropy={renderBudget.textureAnisotropy} />
      <StadiumAtmosphere plan={plan} />
      <Stadium plan={plan} />
      <Goals plan={plan} shadows={renderBudget.shadows} textureAnisotropy={renderBudget.textureAnisotropy} />
      <CornerFlags plan={plan} />
      <TacticalDrawings
        dimensions={plan.dimensions}
        hiddenIds={hiddenDrawingIds}
        interactive={drawingsInteractive}
        drawingsOverride={drawingsOverride}
        layersOverride={tacticalLayersOverride}
      />
      <EquipmentLayer
        format={format}
        dimensions={plan.dimensions}
        controlsRef={controlsRef}
        equipmentOverride={equipmentOverride}
        locked={locked}
        onMoveEquipment={onMoveEquipment}
        liveSimulation={liveSimulation}
        textures={footballTextures}
        ballScale={ballScale}
        shadows={renderBudget.shadows}
      />
      <PlayerTokens {...tokenProps} side="home" team={homeTeam} squad={homeSquad} />
      <PlayerTokens {...tokenProps} side="away" team={awayTeam} squad={awaySquad} />
      {simulationBallPosition ? <SimulationBall position={simulationBallPosition} length={plan.dimensions.length} width={plan.dimensions.width} shadows={renderBudget.shadows} format={format} ballScale={ballScale} textures={footballTextures} /> : null}
      {ball ? <BallLayer format={format} dimensions={plan.dimensions} ball={ball} homeTeam={homeTeam} awayTeam={awayTeam} controlsRef={controlsRef} locked={locked} ballScale={ballScale} textures={footballTextures} liveSimulation={liveSimulation} /> : null}
      {equipmentSnapWorld ? (
        <mesh position={[equipmentSnapWorld.x, 0.06, equipmentSnapWorld.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
          <ringGeometry args={[1.15, 1.48, 44]} />
          <meshBasicMaterial color="#F2D37A" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
      <CameraRig
        preset={preset}
        resetNonce={resetNonce}
        dimensions={plan.dimensions}
        runOff={framingRunOff}
        goalHeight={Math.max(plan.goals[0]?.height ?? 2, 4.2)}
        controlsRef={controlsRef}
        onCameraChange={onCameraChange}
      />
      <SnapshotBridge />
    </>
  )
}

function SimulationBall({
  position,
  length,
  width,
  shadows,
  format,
  ballScale,
  textures,
}: {
  position: { x: number; y: number }
  length: number
  width: number
  shadows: boolean
  format: MatchFormatId
  ballScale: number
  textures: ReturnType<typeof createFootballTextureSet>
}) {
  const { radius, centerY, groundY } = ballVisualGeometry(format, ballScale)
  const x = position.x - length / 2
  const z = position.y - width / 2
  return (
    <FootballBall
      radius={radius}
      position={[x, centerY, z]}
      groundY={groundY}
      shadows={shadows}
      textures={textures}
    />
  )
}
