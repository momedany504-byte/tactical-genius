import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ThreeEvent } from '@react-three/fiber'
import type { Mesh } from 'three'
import { formationPointToGlobal, simulationPlayerKey } from '@/domain'
import type { BallState, MatchFormatId, PitchDimensions, TeamSetup } from '@/domain'
import { useStudioStore } from '@/store'
import { useBallDrag } from './useBallDrag'
import { BALL_HIT_PRIORITY_KEY } from './ballHitPriority'
import { ballVisualGeometry } from './ballGeometry3d'
import { FootballBall } from './FootballBall'
import type { FootballBallRuntime } from './FootballBall'
import type { FootballTextureSet } from './footballTexture'
import { liveBallTransform } from '../simulation/liveSimulation'
import type { LiveSimulationRef } from '../simulation/liveSimulation'

interface BallLayerProps {
  format: MatchFormatId
  dimensions: PitchDimensions
  ball: BallState
  homeTeam: TeamSetup
  awayTeam: TeamSetup
  controlsRef: RefObject<OrbitControlsImpl | null>
  locked?: boolean
  ballScale?: number
  textures?: FootballTextureSet | null
  /** Ref-driven Simulation Mode frame; when active it overrides position, loft and spin per animation frame. */
  liveSimulation?: LiveSimulationRef
}

/** Editable football with Smart Ball Snap highlight ring and soft contact shadow. */
export function BallLayer({
  format,
  dimensions,
  ball,
  homeTeam,
  awayTeam,
  controlsRef,
  locked = false,
  ballScale = 1,
  textures,
  liveSimulation,
}: BallLayerProps) {
  const { startDrag } = useBallDrag({ controlsRef, dimensions })
  const snapTargetId = useStudioStore((state) => state.ballSnapTargetId)
  const { radius, centerY, groundY } = ballVisualGeometry(format, ballScale)
  const x = (ball.x - 0.5) * dimensions.length
  const z = (ball.y - 0.5) * dimensions.width
  const runtimeRef = useRef<FootballBallRuntime | null>(null)
  const hitRef = useRef<Mesh | null>(null)
  const latest = useRef({ x, z, centerY })
  useLayoutEffect(() => {
    latest.current = { x, z, centerY }
  }, [x, z, centerY])

  useFrame(() => {
    const runtime = runtimeRef.current
    if (!runtime) return
    const liveBall = liveSimulation ? liveBallTransform(liveSimulation.current) : null
    if (liveBall) {
      runtime.setTransform({
        x: liveBall.x,
        z: liveBall.z,
        centerY,
        elevation: liveBall.elevation,
        roll: liveBall.roll,
        axisX: liveBall.axisX,
        axisZ: liveBall.axisZ,
      })
      hitRef.current?.position.set(liveBall.x, centerY + liveBall.elevation, liveBall.z)
      return
    }
    const declared = latest.current
    runtime.setTransform({ x: declared.x, z: declared.z, centerY: declared.centerY, elevation: 0, roll: 0, axisX: 0, axisZ: -1 })
    hitRef.current?.position.set(declared.x, declared.centerY, declared.z)
  })

  let snapWorld: { x: number; z: number } | null = null
  if (snapTargetId) {
    for (const [side, team] of [['home', homeTeam], ['away', awayTeam]] as const) {
      const slot = team.lineup.find((entry) => simulationPlayerKey(entry) === snapTargetId || entry.playerId === snapTargetId)
      if (!slot) continue
      const point = formationPointToGlobal(slot, side)
      snapWorld = { x: (point.x - 0.5) * dimensions.length, z: (point.y - 0.5) * dimensions.width }
      break
    }
  }

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (locked || useStudioStore.getState().editorTool !== 'select') return
    const native = event.nativeEvent
    if (native.pointerType === 'mouse' && native.button !== 0) return
    event.stopPropagation()
    startDrag(native)
  }

  return <group>
    <FootballBall
      radius={radius}
      position={[x, centerY, z]}
      groundY={groundY}
      elevation={0}
      shadows
      textures={textures}
      runtimeRef={runtimeRef}
    />
    {/* Larger invisible handle so the ball wins the hit-test over token hit cylinders. */}
    <mesh
      ref={hitRef}
      position={[x, centerY, z]}
      userData={{ [BALL_HIT_PRIORITY_KEY]: true }}
      onPointerDown={handlePointerDown}
    >
      <sphereGeometry args={[radius * 1.35, 16, 12]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
    {snapWorld ? (
      <mesh position={[snapWorld.x, 0.06, snapWorld.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
        <ringGeometry args={[1.15, 1.48, 44]} />
        <meshBasicMaterial color="#F2D37A" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
      </mesh>
    ) : null}
  </group>
}
