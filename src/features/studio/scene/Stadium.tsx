import { useLayoutEffect, useMemo, useRef } from 'react'
import type { InstancedMesh } from 'three'
import { Color, Object3D } from 'three'
import type { PitchPlan } from '@/domain'
import { getScenePalette } from './scenePalette'
import {
  STADIUM_BOARD_SIZE,
  STADIUM_SEAT_SIZE,
  buildStadiumBoards,
  buildStadiumSeats,
  buildStadiumStructureLayout,
} from './stadiumLayout'
import type { StadiumBoardInstance, StadiumSeatInstance } from './stadiumLayout'

interface StadiumProps {
  plan: PitchPlan
  shadows: boolean
}

function writeInstances<T extends StadiumSeatInstance | StadiumBoardInstance>(
  mesh: InstancedMesh | null,
  instances: readonly T[],
): void {
  if (!mesh) return
  const transform = new Object3D()
  const color = new Color()
  for (let index = 0; index < instances.length; index += 1) {
    const instance = instances[index]
    if (!instance) continue
    transform.position.set(...instance.position)
    transform.rotation.set(0, instance.rotation, 0)
    transform.updateMatrix()
    mesh.setMatrixAt(index, transform.matrix)
    mesh.setColorAt(index, color.set(instance.color))
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
}

/** Static, instanced venue details; all seating and every silhouette stay outside the regulation runoff. */
export function Stadium({ plan, shadows }: StadiumProps) {
  const palette = getScenePalette(plan.format)
  const seatRef = useRef<InstancedMesh>(null)
  const boardRef = useRef<InstancedMesh>(null)
  const seats = useMemo(() => buildStadiumSeats(plan, palette.seatColors), [plan, palette.seatColors])
  const boards = useMemo(() => buildStadiumBoards(plan, palette.boardColors), [plan, palette.boardColors])
  const layout = useMemo(
    () => buildStadiumStructureLayout(plan, palette.venue === 'indoor'),
    [plan, palette.venue],
  )

  useLayoutEffect(() => writeInstances(seatRef.current, seats), [seats])
  useLayoutEffect(() => writeInstances(boardRef.current, boards), [boards])

  const indoor = palette.venue === 'indoor'

  return (
    <group name="stadium-atmosphere">
      {layout.boxes.map((box) => (
        <mesh
          key={box.id}
          name={box.id}
          position={box.position}
          rotation-y={box.rotationY ?? 0}
          receiveShadow={shadows && box.receiveShadow}
        >
          <boxGeometry args={box.size} />
          {box.material === 'roofGlow' ? (
            <meshBasicMaterial color={palette.roofGlow} transparent opacity={0.16} />
          ) : (
            <meshStandardMaterial
              color={box.material === 'stand' ? palette.stand : palette.standShadow}
              roughness={box.roughness}
            />
          )}
        </mesh>
      ))}

      <instancedMesh ref={seatRef} args={[undefined, undefined, seats.length]} castShadow={shadows} receiveShadow={shadows}>
        <boxGeometry args={STADIUM_SEAT_SIZE} />
        <meshStandardMaterial vertexColors roughness={0.72} metalness={0.04} />
      </instancedMesh>
      <instancedMesh ref={boardRef} args={[undefined, undefined, boards.length]}>
        <boxGeometry args={STADIUM_BOARD_SIZE} />
        <meshStandardMaterial
          vertexColors
          color={palette.boundary}
          roughness={0.46}
          metalness={0.12}
          emissive={palette.boardGlow}
          emissiveIntensity={indoor ? 0.16 : 0.08}
        />
      </instancedMesh>

      {layout.floodlights.map((light) => (
        <group key={light.id} name="floodlight-mast" position={light.position}>
          <mesh position={[0, light.pole.y, 0]}>
            <cylinderGeometry
              args={[light.pole.topRadius, light.pole.bottomRadius, light.pole.height, 6]}
            />
            <meshStandardMaterial color={palette.standShadow} roughness={0.72} metalness={0.35} />
          </mesh>
          <mesh position={light.head.position}>
            <boxGeometry args={light.head.size} />
            <meshStandardMaterial
              color={palette.floodlightWarm}
              emissive={palette.floodlightWarm}
              emissiveIntensity={1.15}
              roughness={0.4}
            />
          </mesh>
        </group>
      ))}
    </group>
  )
}
