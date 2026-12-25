import type { PitchPlan } from '@/domain'

/**
 * Pure geometry description for the open venue around the pitch.
 *
 * The 3D scene deliberately renders no bowl, stand tiers, perimeter walls, seat
 * blocks, advertising boards or roof trusses. The pitch stays clean and open at
 * every camera angle and in all three formats (11v11, 7v7 and futsal). Only the
 * free-standing floodlight masts remain: they carry the arena lighting while
 * sitting far outside the playing rectangle, and the atmosphere layer keeps the
 * horizon glow, fog and bokeh particles.
 */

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
  floodlights: StadiumFloodlight[]
}

export interface StadiumBounds {
  min: [number, number, number]
  max: [number, number, number]
}

/** A simple axis-aligned box footprint, used to check that lights stay clear of play. */
export interface StadiumFootprint {
  position: [number, number, number]
  size: [number, number, number]
  rotationY?: number
}

/**
 * The clean open layout: free-standing floodlights only, positioned well
 * outside the pitch, apron and run-off for every format. Indoor futsal keeps
 * the arena lights from the atmosphere layer and needs no extra structure.
 */
export function buildStadiumStructureLayout(plan: PitchPlan, indoor: boolean): StadiumStructureLayout {
  const halfLength = plan.dimensions.length / 2
  const halfWidth = plan.dimensions.width / 2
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

  return { floodlights }
}

/** World-space AABB for a rotated box (only y-axis rotation is used by the lights). */
export function stadiumBoxBounds(box: Pick<StadiumFootprint, 'position' | 'size' | 'rotationY'>): StadiumBounds {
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
