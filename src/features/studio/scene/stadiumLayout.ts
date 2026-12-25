import type { PitchPlan } from '@/domain'

/**
 * Pure geometry description for every stadium silhouette. Keeping the layout
 * out of JSX makes it possible to assert that nothing crosses the playing
 * surface for any format or camera preset.
 */

export type StadiumBoxMaterial = 'stand' | 'standShadow' | 'roofGlow'

export interface StadiumBox {
  id: string
  position: [number, number, number]
  size: [number, number, number]
  rotationY?: number
  material: StadiumBoxMaterial
  roughness: number
  receiveShadow: boolean
}

export interface StadiumFloodlight {
  id: string
  position: [number, number, number]
  pole: {
    y: number
    height: number
    topRadius: number
    bottomRadius: number
  }
  head: {
    position: [number, number, number]
    size: [number, number, number]
  }
}

export interface StadiumStructureLayout {
  boxes: StadiumBox[]
  floodlights: StadiumFloodlight[]
}

export interface StadiumSeatInstance {
  position: [number, number, number]
  rotation: number
  color: string
}

export interface StadiumBoardInstance {
  position: [number, number, number]
  rotation: number
  color: string
}

export const STADIUM_SEAT_SIZE: [number, number, number] = [1.55, 0.34, 0.46]
export const STADIUM_BOARD_SIZE: [number, number, number] = [4.5, 0.82, 0.22]
export const STADIUM_SEAT_ROWS = 5

const MODULE_SPACING = 2.8

export function buildStadiumSeats(
  plan: PitchPlan,
  colors: readonly [string, string, string],
): StadiumSeatInstance[] {
  const { length, width } = plan.dimensions
  const outerLength = length + plan.runOff * 2
  const outerWidth = width + plan.runOff * 2
  const instances: StadiumSeatInstance[] = []
  const add = (position: [number, number, number], rotation: number, index: number, row: number) => {
    instances.push({ position, rotation, color: colors[(Math.floor(index / 3) + row) % colors.length] ?? colors[0] ?? '#285447' })
  }

  for (let row = 0; row < STADIUM_SEAT_ROWS; row += 1) {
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

export function buildStadiumBoards(
  plan: PitchPlan,
  colors: readonly [string, string],
): StadiumBoardInstance[] {
  const { length, width } = plan.dimensions
  const outerLength = length + plan.runOff * 2
  const outerWidth = width + plan.runOff * 2
  const boards: StadiumBoardInstance[] = []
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

export function buildStadiumStructureLayout(plan: PitchPlan, indoor: boolean): StadiumStructureLayout {
  const { length, width } = plan.dimensions
  const halfLength = length / 2
  const halfWidth = width / 2
  const sideOffset = halfWidth + plan.runOff + 2.3
  const endOffset = halfLength + plan.runOff + 2.3
  const standLength = length + plan.runOff * 2 + 1
  const standWidth = width + plan.runOff * 2 + 1
  const bowlLength = length + plan.runOff * 2 + 11
  const bowlWidth = width + plan.runOff * 2 + 11
  const bowlHeight = indoor ? 7 : 9
  const upperHeight = indoor ? 0 : 5.5
  // The bowl must clear the whole playing rectangle, not just the runoff. The
  // side walls use the width axis and the end walls use the length axis.
  const bowlSideOffset = halfWidth + plan.runOff + 5.4
  const bowlEndOffset = halfLength + plan.runOff + 5.4
  const boxes: StadiumBox[] = [
    { id: 'rail-north', position: [0, 0.1, -sideOffset], size: [standLength, 0.22, 0.82], material: 'stand', roughness: 0.88, receiveShadow: true },
    { id: 'rail-south', position: [0, 0.1, sideOffset], size: [standLength, 0.22, 0.82], material: 'stand', roughness: 0.88, receiveShadow: true },
    { id: 'rail-west', position: [-endOffset, 0.1, 0], size: [standWidth, 0.22, 0.82], rotationY: Math.PI / 2, material: 'stand', roughness: 0.88, receiveShadow: true },
    { id: 'rail-east', position: [endOffset, 0.1, 0], size: [standWidth, 0.22, 0.82], rotationY: Math.PI / 2, material: 'stand', roughness: 0.88, receiveShadow: true },
    { id: 'bowl-north', position: [0, bowlHeight / 2, -bowlSideOffset], size: [bowlLength, bowlHeight, 2.2], material: 'standShadow', roughness: 0.94, receiveShadow: true },
    { id: 'bowl-south', position: [0, bowlHeight / 2, bowlSideOffset], size: [bowlLength, bowlHeight, 2.2], material: 'standShadow', roughness: 0.94, receiveShadow: true },
    { id: 'bowl-west', position: [-bowlEndOffset, bowlHeight / 2, 0], size: [bowlWidth, bowlHeight, 2.2], rotationY: Math.PI / 2, material: 'standShadow', roughness: 0.94, receiveShadow: true },
    { id: 'bowl-east', position: [bowlEndOffset, bowlHeight / 2, 0], size: [bowlWidth, bowlHeight, 2.2], rotationY: Math.PI / 2, material: 'standShadow', roughness: 0.94, receiveShadow: true },
  ]

  if (!indoor) {
    boxes.push(
      { id: 'upper-north', position: [0, bowlHeight + upperHeight / 2, -bowlSideOffset - 2.8], size: [bowlLength + 6, upperHeight, 2.4], material: 'stand', roughness: 0.9, receiveShadow: false },
      { id: 'upper-south', position: [0, bowlHeight + upperHeight / 2, bowlSideOffset + 2.8], size: [bowlLength + 6, upperHeight, 2.4], material: 'stand', roughness: 0.9, receiveShadow: false },
      { id: 'upper-west', position: [-bowlEndOffset - 2.8, bowlHeight + upperHeight / 2, 0], size: [bowlWidth + 6, upperHeight, 2.4], rotationY: Math.PI / 2, material: 'stand', roughness: 0.9, receiveShadow: false },
      { id: 'upper-east', position: [bowlEndOffset + 2.8, bowlHeight + upperHeight / 2, 0], size: [bowlWidth + 6, upperHeight, 2.4], rotationY: Math.PI / 2, material: 'stand', roughness: 0.9, receiveShadow: false },
      { id: 'roof-north', position: [0, bowlHeight + upperHeight + 0.2, -bowlSideOffset - 2], size: [bowlLength + 8, 0.28, 0.34], material: 'roofGlow', roughness: 0, receiveShadow: false },
      { id: 'roof-south', position: [0, bowlHeight + upperHeight + 0.2, bowlSideOffset + 2], size: [bowlLength + 8, 0.28, 0.34], material: 'roofGlow', roughness: 0, receiveShadow: false },
    )
  } else {
    // The arena roof trusses frame the hall at its perimeter. They must never
    // span across the futsal court (the previous inner fractions crossed both
    // the centre and the players from Perspective/Top-down).
    const trussSideOffset = bowlSideOffset + 1.7
    const trussEndOffset = bowlEndOffset + 1.7
    const trussHeight = bowlHeight + 8.4
    const midTrussHeight = bowlHeight + 9.1
    boxes.push(
      { id: 'truss-north', position: [0, trussHeight, -trussSideOffset], size: [bowlLength + 6, 0.24, 0.42], material: 'standShadow', roughness: 0.8, receiveShadow: false },
      { id: 'truss-south', position: [0, trussHeight, trussSideOffset], size: [bowlLength + 6, 0.24, 0.42], material: 'standShadow', roughness: 0.8, receiveShadow: false },
      { id: 'truss-west', position: [-trussEndOffset, midTrussHeight, 0], size: [bowlWidth + 6, 0.24, 0.42], rotationY: Math.PI / 2, material: 'standShadow', roughness: 0.8, receiveShadow: false },
      { id: 'truss-east', position: [trussEndOffset, midTrussHeight, 0], size: [bowlWidth + 6, 0.24, 0.42], rotationY: Math.PI / 2, material: 'standShadow', roughness: 0.8, receiveShadow: false },
    )
  }

  const mastOffsetX = halfLength + plan.runOff + 10.5
  const mastOffsetZ = halfWidth + plan.runOff + 10.5
  const floodlights: StadiumFloodlight[] = indoor
    ? []
    : ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([xSign, zSign], index) => ({
        id: `floodlight-${index}`,
        position: [xSign * mastOffsetX, 0, zSign * mastOffsetZ],
        pole: { y: 11.5, height: 23, topRadius: 0.26, bottomRadius: 0.42 },
        head: { position: [0, 23.3, 0], size: [5.2, 1.25, 0.38] },
      }))

  return { boxes, floodlights }
}

export interface StadiumBounds {
  min: [number, number, number]
  max: [number, number, number]
}

/** World-space AABB for a rotated box (only y-axis rotation is used by the stadium). */
export function stadiumBoxBounds(box: Pick<StadiumBox, 'position' | 'size' | 'rotationY'>): StadiumBounds {
  const rotation = box.rotationY ?? 0
  const cosine = Math.abs(Math.cos(rotation))
  const sine = Math.abs(Math.sin(rotation))
  const halfWidth = box.size[0] / 2
  const halfDepth = box.size[2] / 2
  const extentX = cosine * halfWidth + sine * halfDepth
  const extentZ = sine * halfWidth + cosine * halfDepth
  return {
    min: [box.position[0] - extentX, box.position[1] - box.size[1] / 2, box.position[2] - extentZ],
    max: [box.position[0] + extentX, box.position[1] + box.size[1] / 2, box.position[2] + extentZ],
  }
}
