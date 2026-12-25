import type { RefObject } from 'react'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { ThreeEvent } from '@react-three/fiber'
import { formationPointToGlobal, simulationPlayerKey } from '@/domain'
import type { BallState, MatchFormatId, PitchDimensions, TeamSetup } from '@/domain'
import { useStudioStore } from '@/store'
import { useBallDrag } from './useBallDrag'
import { BALL_HIT_PRIORITY_KEY } from './ballHitPriority'
import { ballVisualGeometry } from './ballGeometry3d'

interface BallLayerProps {
  format: MatchFormatId
  dimensions: PitchDimensions
  ball: BallState
  homeTeam: TeamSetup
  awayTeam: TeamSetup
  controlsRef: RefObject<OrbitControlsImpl | null>
  locked?: boolean
  ballScale?: number
}

/** Editable football with Smart Ball Snap highlight ring and subtle ground contact ring. */
export function BallLayer({ format, dimensions, ball, homeTeam, awayTeam, controlsRef, locked = false, ballScale = 1 }: BallLayerProps) {
  const { startDrag } = useBallDrag({ controlsRef, dimensions })
  const snapTargetId = useStudioStore((state) => state.ballSnapTargetId)
  const { radius, centerY: y, groundY, ringInnerRadius, ringOuterRadius } = ballVisualGeometry(format, ballScale)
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
    <mesh position={[x, y, z]} castShadow>
      <sphereGeometry args={[radius, 24, 16]} />
      <meshStandardMaterial color="#f8faf8" roughness={0.34} />
    </mesh>
    {/* Larger invisible handle so the ball wins the hit-test over token hit cylinders. */}
    <mesh
      position={[x, y, z]}
      userData={{ [BALL_HIT_PRIORITY_KEY]: true }}
      onPointerDown={handlePointerDown}
    >
      <sphereGeometry args={[radius * 1.35, 16, 12]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
    {/* Dark accents make the enlarged white ball readable against grass stripes. */}
    {[[0, 0.98, 0.15], [0.68, 0.2, 0.7], [-0.62, 0.15, -0.74]].map(([ax, ay, az], index) => (
      <mesh key={index} position={[x + ax! * radius, y + ay! * radius, z + az! * radius]}>
        <sphereGeometry args={[radius * 0.2, 8, 6]} />
        <meshStandardMaterial color="#1f2937" roughness={0.55} />
      </mesh>
    ))}
    <mesh position={[x, groundY, z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <ringGeometry args={[ringInnerRadius, ringOuterRadius, 32]} />
      <meshBasicMaterial color="#08130f" transparent opacity={0.34} depthWrite={false} toneMapped={false} />
    </mesh>
    {snapWorld ? (
      <mesh position={[snapWorld.x, 0.06, snapWorld.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
        <ringGeometry args={[1.15, 1.48, 44]} />
        <meshBasicMaterial color="#F2D37A" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
      </mesh>
    ) : null}
  </group>
}
