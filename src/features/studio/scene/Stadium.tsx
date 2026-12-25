import { useLayoutEffect, useMemo, useRef } from 'react'
import type { InstancedMesh } from 'three'
import { Color, Object3D } from 'three'
import type { PitchPlan } from '@/domain'
import { getScenePalette } from './scenePalette'

interface StadiumProps {
  plan: PitchPlan
  shadows: boolean
}

interface SeatInstance {
  position: [number, number, number]
  rotation: number
  color: string
}

interface BoardInstance {
  position: [number, number, number]
  rotation: number
  color: string
}

const MODULE_SPACING = 2.8
const SEAT_ROWS = 5

function buildSeatInstances(plan: PitchPlan, colors: readonly [string, string, string]): SeatInstance[] {
  const { length, width } = plan.dimensions
  const outerLength = length + plan.runOff * 2
  const outerWidth = width + plan.runOff * 2
  const instances: SeatInstance[] = []
  const add = (position: [number, number, number], rotation: number, index: number, row: number) => {
    instances.push({ position, rotation, color: colors[(Math.floor(index / 3) + row) % colors.length] ?? colors[0] ?? '#285447' })
  }

  for (let row = 0; row < SEAT_ROWS; row += 1) {
    const offset = plan.runOff + 1.1 + row * 0.58
    const y = 0.48 + row * 0.32
    const longCount = Math.max(1, Math.floor((outerLength - 4) / MODULE_SPACING))
    for (let index = 0; index < longCount; index += 1) {
      const x = -length / 2 - plan.runOff + 2 + (index + 0.5) * ((outerLength - 4) / longCount)
      add([x, y, -width / 2 - offset], 0, index, row)
      add([x, y, width / 2 + offset], 0, index, row)
    }

    const shortCount = Math.max(1, Math.floor((outerWidth - 4) / MODULE_SPACING))
    for (let index = 0; index < shortCount; index += 1) {
      const z = -width / 2 - plan.runOff + 2 + (index + 0.5) * ((outerWidth - 4) / shortCount)
      add([-length / 2 - plan.runOff - offset, y, z], Math.PI / 2, index, row)
      add([length / 2 + plan.runOff + offset, y, z], Math.PI / 2, index, row)
    }
  }
  return instances
}

function buildBoundaryBoards(plan: PitchPlan, colors: readonly [string, string]): BoardInstance[] {
  const { length, width } = plan.dimensions
  const outerLength = length + plan.runOff * 2
  const outerWidth = width + plan.runOff * 2
  const boards: BoardInstance[] = []
  const longCount = Math.max(1, Math.ceil(outerLength / 4.5))
  const shortCount = Math.max(1, Math.ceil(outerWidth / 4.5))
  for (let index = 0; index < longCount; index += 1) {
    const x = -outerLength / 2 + (index + 0.5) * (outerLength / longCount)
    const color = colors[index % colors.length] ?? colors[0] ?? '#10251e'
    boards.push({ position: [x, 0.5, -width / 2 - plan.runOff + 0.08], rotation: 0, color })
    boards.push({ position: [x, 0.5, width / 2 + plan.runOff - 0.08], rotation: 0, color })
  }
  for (let index = 0; index < shortCount; index += 1) {
    const z = -outerWidth / 2 + (index + 0.5) * (outerWidth / shortCount)
    const color = colors[index % colors.length] ?? colors[0] ?? '#10251e'
    boards.push({ position: [-length / 2 - plan.runOff + 0.08, 0.5, z], rotation: Math.PI / 2, color })
    boards.push({ position: [length / 2 + plan.runOff - 0.08, 0.5, z], rotation: Math.PI / 2, color })
  }
  return boards
}

function writeInstances<T extends { position: [number, number, number]; rotation: number; color: string }>(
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

/** Static, instanced venue details; all seating stays outside the regulation runoff. */
export function Stadium({ plan, shadows }: StadiumProps) {
  const palette = getScenePalette(plan.format)
  const seatRef = useRef<InstancedMesh>(null)
  const boardRef = useRef<InstancedMesh>(null)
  const seats = useMemo(() => buildSeatInstances(plan, palette.seatColors), [plan, palette.seatColors])
  const boards = useMemo(() => buildBoundaryBoards(plan, palette.boardColors), [plan, palette.boardColors])

  useLayoutEffect(() => writeInstances(seatRef.current, seats), [seats])
  useLayoutEffect(() => writeInstances(boardRef.current, boards), [boards])

  const halfLength = plan.dimensions.length / 2
  const halfWidth = plan.dimensions.width / 2
  const sideOffset = halfWidth + plan.runOff + 2.3
  const endOffset = halfLength + plan.runOff + 2.3
  const standLength = plan.dimensions.length + plan.runOff * 2 + 1
  const standWidth = plan.dimensions.width + plan.runOff * 2 + 1
  const indoor = palette.venue === 'indoor'
  const bowlOffset = plan.runOff + 5.4
  const bowlLength = plan.dimensions.length + plan.runOff * 2 + 11
  const bowlWidth = plan.dimensions.width + plan.runOff * 2 + 11
  const bowlHeight = indoor ? 7 : 9
  const upperHeight = indoor ? 0 : 5.5
  const mastOffsetX = halfLength + plan.runOff + 10.5
  const mastOffsetZ = halfWidth + plan.runOff + 10.5

  return (
    <group name="stadium-atmosphere">
      <mesh position={[0, 0.1, -sideOffset]} receiveShadow={shadows}>
        <boxGeometry args={[standLength, 0.22, 0.82]} />
        <meshStandardMaterial color={palette.stand} roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.1, sideOffset]} receiveShadow={shadows}>
        <boxGeometry args={[standLength, 0.22, 0.82]} />
        <meshStandardMaterial color={palette.stand} roughness={0.88} />
      </mesh>
      <mesh position={[-endOffset, 0.1, 0]} rotation-y={Math.PI / 2} receiveShadow={shadows}>
        <boxGeometry args={[standWidth, 0.22, 0.82]} />
        <meshStandardMaterial color={palette.stand} roughness={0.88} />
      </mesh>
      <mesh position={[endOffset, 0.1, 0]} rotation-y={Math.PI / 2} receiveShadow={shadows}>
        <boxGeometry args={[standWidth, 0.22, 0.82]} />
        <meshStandardMaterial color={palette.stand} roughness={0.88} />
      </mesh>

      <instancedMesh ref={seatRef} args={[undefined, undefined, seats.length]} castShadow={shadows} receiveShadow={shadows}>
        <boxGeometry args={[1.55, 0.34, 0.46]} />
        <meshStandardMaterial vertexColors roughness={0.72} metalness={0.04} />
      </instancedMesh>
      <instancedMesh ref={boardRef} args={[undefined, undefined, boards.length]}>
        <boxGeometry args={[4.5, 0.82, 0.22]} />
        <meshStandardMaterial vertexColors color={palette.boundary} roughness={0.46} metalness={0.12} emissive={palette.boardGlow} emissiveIntensity={indoor ? 0.16 : 0.08} />
      </instancedMesh>

      {/* Lower bowl silhouette, well beyond the seating and runoff. */}
      <group name="stadium-bowl">
        <mesh position={[0, bowlHeight / 2, -bowlOffset]} receiveShadow={shadows}>
          <boxGeometry args={[bowlLength, bowlHeight, 2.2]} />
          <meshStandardMaterial color={palette.standShadow} roughness={0.94} />
        </mesh>
        <mesh position={[0, bowlHeight / 2, bowlOffset]} receiveShadow={shadows}>
          <boxGeometry args={[bowlLength, bowlHeight, 2.2]} />
          <meshStandardMaterial color={palette.standShadow} roughness={0.94} />
        </mesh>
        <mesh position={[-bowlOffset, bowlHeight / 2, 0]} rotation-y={Math.PI / 2} receiveShadow={shadows}>
          <boxGeometry args={[bowlWidth, bowlHeight, 2.2]} />
          <meshStandardMaterial color={palette.standShadow} roughness={0.94} />
        </mesh>
        <mesh position={[bowlOffset, bowlHeight / 2, 0]} rotation-y={Math.PI / 2} receiveShadow={shadows}>
          <boxGeometry args={[bowlWidth, bowlHeight, 2.2]} />
          <meshStandardMaterial color={palette.standShadow} roughness={0.94} />
        </mesh>

        {!indoor ? (
          <>
            {/* Upper tier and a faint lit roof rim close the bowl against the sky. */}
            <mesh position={[0, bowlHeight + upperHeight / 2, -bowlOffset - 2.8]}>
              <boxGeometry args={[bowlLength + 6, upperHeight, 2.4]} />
              <meshStandardMaterial color={palette.stand} roughness={0.9} />
            </mesh>
            <mesh position={[0, bowlHeight + upperHeight / 2, bowlOffset + 2.8]}>
              <boxGeometry args={[bowlLength + 6, upperHeight, 2.4]} />
              <meshStandardMaterial color={palette.stand} roughness={0.9} />
            </mesh>
            <mesh position={[-bowlOffset - 2.8, bowlHeight + upperHeight / 2, 0]} rotation-y={Math.PI / 2}>
              <boxGeometry args={[bowlWidth + 6, upperHeight, 2.4]} />
              <meshStandardMaterial color={palette.stand} roughness={0.9} />
            </mesh>
            <mesh position={[bowlOffset + 2.8, bowlHeight + upperHeight / 2, 0]} rotation-y={Math.PI / 2}>
              <boxGeometry args={[bowlWidth + 6, upperHeight, 2.4]} />
              <meshStandardMaterial color={palette.stand} roughness={0.9} />
            </mesh>
            <mesh position={[0, bowlHeight + upperHeight + 0.2, -bowlOffset - 2]}>
              <boxGeometry args={[bowlLength + 8, 0.28, 0.34]} />
              <meshBasicMaterial color={palette.roofGlow} transparent opacity={0.16} />
            </mesh>
            <mesh position={[0, bowlHeight + upperHeight + 0.2, bowlOffset + 2]}>
              <boxGeometry args={[bowlLength + 8, 0.28, 0.34]} />
              <meshBasicMaterial color={palette.roofGlow} transparent opacity={0.16} />
            </mesh>
          </>
        ) : (
          <>
            {/* Low arena roof trusses for the futsal hall. */}
            {[-0.28, 0.28].map((fraction) => (
              <mesh key={`truss-x-${fraction}`} position={[0, bowlHeight + 8.4, fraction * plan.dimensions.width]}>
                <boxGeometry args={[bowlLength + 6, 0.24, 0.42]} />
                <meshStandardMaterial color={palette.standShadow} roughness={0.8} />
              </mesh>
            ))}
            {[-0.3, 0.3].map((fraction) => (
              <mesh key={`truss-z-${fraction}`} position={[fraction * plan.dimensions.length, bowlHeight + 9.1, 0]}>
                <boxGeometry args={[0.42, 0.24, bowlWidth + 6]} />
                <meshStandardMaterial color={palette.standShadow} roughness={0.8} />
              </mesh>
            ))}
          </>
        )}
      </group>

      {!indoor
        ? [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([xSign, zSign], index) => (
            <group
              key={index}
              name="floodlight-mast"
              position={[xSign! * mastOffsetX, 0, zSign! * mastOffsetZ]}
            >
              <mesh position={[0, 11.5, 0]}>
                <cylinderGeometry args={[0.26, 0.42, 23, 6]} />
                <meshStandardMaterial color={palette.standShadow} roughness={0.72} metalness={0.35} />
              </mesh>
              <mesh position={[0, 23.3, 0]}>
                <boxGeometry args={[5.2, 1.25, 0.38]} />
                <meshStandardMaterial
                  color={palette.floodlightWarm}
                  emissive={palette.floodlightWarm}
                  emissiveIntensity={1.15}
                  roughness={0.4}
                />
              </mesh>
            </group>
          ))
        : null}
    </group>
  )
}
