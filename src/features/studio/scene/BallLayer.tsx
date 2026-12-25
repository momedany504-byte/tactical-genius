import type { RefObject } from 'react'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ThreeEvent } from '@react-three/fiber'
import { formationPointToGlobal, simulationPlayerKey } from '@/domain'
import type { BallState, MatchFormatId, PitchDimensions, TeamSetup } from '@/domain'
import { useStudioStore } from '@/store'
import { useBallDrag } from './useBallDrag'
import { BALL_HIT_PRIORITY_KEY } from './ballHitPriority'
import { ballVisualGeometry } from './ballGeometry3d'
import { FootballBall } from './FootballBall'
import type { FootballTextureSet } from './footballTexture'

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
}: BallLayerProps) {
  const { startDrag } = useBallDrag({ controlsRef, dimensions })
  const snapTargetId = useStudioStore((state) => state.ballSnapTargetId)
  const { radius, centerY, groundY } = ballVisualGeometry(format, ballScale)
  const x = (ball.x - 0.5) * dimensions.length
  const z = (ball.y - 0.5) * dimensions.width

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
      shadows
      textures={textures}
    />
    {/* Larger invisible handle so the ball wins the hit-test over token hit cylinders. */}
    <mesh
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
