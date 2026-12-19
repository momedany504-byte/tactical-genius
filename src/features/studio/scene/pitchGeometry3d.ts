import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { meterToWorld } from '@/domain'
import type { PitchDimensions, PitchPlan, PlanMark, PlanPoint, PlanPolyline } from '@/domain'

/**
 * Three.js buffer builders for the 3D pitch. Every marking polyline, spot,
 * goal frame and corner flag group is merged into a single BufferGeometry so
 * the whole environment renders in a handful of draw calls.
 */

const TWO_PI = Math.PI * 2
const NET_CELL_METRES = 0.4
const FLAG_HEIGHT = 1.55
const FLAG_WIDTH = 0.46

export interface SurfaceBand {
  startX: number
  endX: number
  color: string
}

/** Flat, y-up surface built from vertex-coloured bands running touchline to touchline. */
export function createBandedSurfaceGeometry(
  dimensions: PitchDimensions,
  bands: readonly SurfaceBand[],
  height = 0,
): BufferGeometry {
  const halfLength = dimensions.length / 2
  const halfWidth = dimensions.width / 2
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const colour = new Color()

  for (const band of bands) {
    const start = band.startX - halfLength
    const end = band.endX - halfLength
    if (!(end > start)) continue
    const base = positions.length / 3
    // a (top-left), b (top-right), c (bottom-right), d (bottom-left) in world space.
    positions.push(
      start, height, -halfWidth,
      end, height, -halfWidth,
      end, height, halfWidth,
      start, height, halfWidth,
    )
    const tileScale = 0.55
    uvs.push(start * tileScale, -halfWidth * tileScale, end * tileScale, -halfWidth * tileScale, end * tileScale, halfWidth * tileScale, start * tileScale, halfWidth * tileScale)
    for (let index = 0; index < 4; index += 1) normals.push(0, 1, 0)
    colour.set(band.color)
    for (let index = 0; index < 4; index += 1) colors.push(colour.r, colour.g, colour.b)
    // Counter-clockwise from above (+y normal): a → c → b and a → d → c.
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

/** Small local procedural grain tile; its subtle contrast adds surface detail at negligible render cost. */
export function createSurfaceTexture(indoor: boolean, anisotropy = 4): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, size, size)
  let seed = indoor ? 0x5eeda : 0x71a55
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000 }
  if (indoor) {
    for (let y = 0; y < size; y += 8) {
      context.fillStyle = `rgba(48,30,12,${0.025 + random() * 0.025})`
      context.fillRect(0, y, size, 1)
    }
    for (let index = 0; index < 260; index += 1) {
      context.fillStyle = `rgba(64,43,20,${0.015 + random() * 0.025})`
      context.fillRect(random() * size, random() * size, 1 + random() * 3, 1)
    }
  } else {
    for (let index = 0; index < 2600; index += 1) {
      const alpha = 0.035 + random() * 0.085
      context.strokeStyle = random() > 0.52
        ? `rgba(7,34,16,${alpha})`
        : `rgba(230,255,226,${alpha * 0.58})`
      context.lineWidth = 0.45 + random() * 0.8
      const x = random() * size
      const y = random() * size
      const bladeLength = 1.5 + random() * 5
      const lean = (random() - 0.5) * 2.2
      context.beginPath()
      context.moveTo(x, y)
      context.lineTo(x + lean, y - bladeLength)
      context.stroke()
    }
    for (let index = 0; index < 240; index += 1) {
      const alpha = 0.018 + random() * 0.035
      context.fillStyle = `rgba(12,31,16,${alpha})`
      context.beginPath()
      context.ellipse(random() * size, random() * size, 1 + random() * 4, 0.8 + random() * 2.5, random() * TWO_PI, 0, TWO_PI)
      context.fill()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.format = RGBAFormat
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

interface PlanVector {
  x: number
  y: number
}

function segmentNormal(from: PlanPoint, to: PlanPoint): PlanVector | null {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 1e-8) return null
  return { x: -dy / length, y: dx / length }
}

/** Offsets a polyline vertex along its averaged join normal, limited to a miter of 1 / 0.35. */
function miterOffset(
  previous: PlanVector | null,
  next: PlanVector,
  halfWidth: number,
): PlanVector {
  if (!previous) return { x: next.x * halfWidth, y: next.y * halfWidth }
  const sumX = previous.x + next.x
  const sumY = previous.y + next.y
  const sumLength = Math.hypot(sumX, sumY)
  if (sumLength < 1e-6) return { x: next.x * halfWidth, y: next.y * halfWidth }
  const unitX = sumX / sumLength
  const unitY = sumY / sumLength
  const denominator = Math.max(0.35, unitX * next.x + unitY * next.y)
  return { x: (unitX * halfWidth) / denominator, y: (unitY * halfWidth) / denominator }
}

/**
 * Converts plan polylines and spot marks into one flat ribbon mesh at `height`.
 * True line width is kept in metres, so markings stay regulation-width on every
 * pitch size. All triangles face +y.
 */
export function createRibbonGeometry(
  polylines: readonly PlanPolyline[],
  marks: readonly PlanMark[],
  lineWidth: number,
  dimensions: PitchDimensions,
  height: number,
): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  const halfWidth = Math.max(0.01, lineWidth) / 2

  for (const polyline of polylines) {
    const points = polyline.points
    const count = points.length
    if (count < 2) continue
    const segmentCount = polyline.closed ? count : count - 1
    const normalsBySegment: Array<PlanVector | null> = []
    for (let index = 0; index < segmentCount; index += 1) {
      const from = points[index]
      const to = points[polyline.closed ? (index + 1) % count : index + 1]
      normalsBySegment.push(from && to ? segmentNormal(from, to) : null)
    }

    const baseVertex = positions.length / 3
    for (let index = 0; index < count; index += 1) {
      const point = points[index]
      if (!point) continue
      const previousNormal = polyline.closed
        ? normalsBySegment[(index - 1 + segmentCount) % segmentCount] ?? null
        : index > 0
          ? normalsBySegment[index - 1] ?? null
          : null
      const nextNormal = polyline.closed
        ? normalsBySegment[index] ?? null
        : index < count - 1
          ? normalsBySegment[index] ?? null
          : normalsBySegment[segmentCount - 1] ?? null
      if (!nextNormal) continue
      // Only apply a miter join where two segments meet at an interior vertex.
      const isJoin = polyline.closed || (index > 0 && index < count - 1)
      const offset = miterOffset(isJoin ? previousNormal : null, nextNormal, halfWidth)
      const left = meterToWorld({ x: point.x + offset.x, y: point.y + offset.y }, dimensions, height)
      const right = meterToWorld({ x: point.x - offset.x, y: point.y - offset.y }, dimensions, height)
      positions.push(left.x, left.y, left.z, right.x, right.y, right.z)
      normals.push(0, 1, 0, 0, 1, 0)
    }

    for (let index = 0; index < segmentCount; index += 1) {
      const nextIndex = polyline.closed ? (index + 1) % count : index + 1
      const leftIndex = baseVertex + index * 2
      const rightIndex = leftIndex + 1
      const nextLeft = baseVertex + nextIndex * 2
      const nextRight = nextLeft + 1
      indices.push(leftIndex, nextLeft, rightIndex, rightIndex, nextLeft, nextRight)
    }
  }

  // Spot marks as small filled discs merged into the same geometry.
  const markSegments = 16
  for (const mark of marks) {
    const centre = meterToWorld(mark, dimensions, height)
    const centreIndex = positions.length / 3
    positions.push(centre.x, centre.y, centre.z)
    normals.push(0, 1, 0)
    const ringStart = centreIndex + 1
    for (let index = 0; index < markSegments; index += 1) {
      const angle = (TWO_PI * index) / markSegments
      const point = meterToWorld(
        { x: mark.x + mark.radius * Math.cos(angle), y: mark.y + mark.radius * Math.sin(angle) },
        dimensions,
        height,
      )
      positions.push(point.x, point.y, point.z)
      normals.push(0, 1, 0)
    }
    for (let index = 0; index < markSegments; index += 1) {
      const current = ringStart + index
      const next = ringStart + ((index + 1) % markSegments)
      indices.push(centreIndex, next, current)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

function beamBox(start: Vector3, end: Vector3, thickness: number): BoxGeometry {
  const direction = new Vector3().subVectors(end, start)
  const length = direction.length()
  const geometry = new BoxGeometry(thickness, length, thickness)
  const quaternion = new Quaternion().setFromUnitVectors(
    new Vector3(0, 1, 0),
    direction.clone().normalize(),
  )
  const midpoint = new Vector3().addVectors(start, end).multiplyScalar(0.5)
  geometry.applyMatrix4(new Matrix4().compose(midpoint, quaternion, new Vector3(1, 1, 1)))
  return geometry
}

/** Flat rectangular ring around the playing area (top, bottom, left and right apron strips) in one geometry. */
export function createApronGeometry(
  dimensions: PitchDimensions,
  runOff: number,
  height = 0,
): BufferGeometry {
  const halfLength = dimensions.length / 2
  const halfWidth = dimensions.width / 2
  const outerX = halfLength + runOff
  const outerZ = halfWidth + runOff
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  // Each strip is a rectangle listed as (x0,z0) → (x1,z0) → (x1,z1) → (x0,z1) with x0 < x1 and z0 < z1.
  const pushStrip = (x0: number, x1: number, z0: number, z1: number) => {
    const base = positions.length / 3
    positions.push(x0, height, z0, x1, height, z0, x1, height, z1, x0, height, z1)
    for (let index = 0; index < 4; index += 1) normals.push(0, 1, 0)
    // (a, c, b) and (a, d, c) face +y.
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }
  pushStrip(-outerX, outerX, -outerZ, -halfWidth) // top touchline apron
  pushStrip(-outerX, outerX, halfWidth, outerZ) // bottom touchline apron
  pushStrip(-outerX, -halfLength, -halfWidth, halfWidth) // left goal-line apron
  pushStrip(halfLength, outerX, -halfWidth, halfWidth) // right goal-line apron

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

/** Both goal frames (posts, crossbars, back stanchions and rails) merged into one geometry. */
export function createGoalFrameGeometry(plan: PitchPlan): BufferGeometry {
  const parts: BoxGeometry[] = []
  const halfLength = plan.dimensions.length / 2

  for (const goal of plan.goals) {
    const thickness = Math.max(goal.postThickness, 0.07)
    const halfGoal = goal.width / 2
    const postZ = halfGoal + thickness / 2
    const goalLineX = goal.goalLineX - halfLength
    const backX = goal.goalLineX + goal.outward * goal.depth - halfLength
    const crossbarY = goal.height + thickness / 2
    const backHeight = goal.height * 0.58

    // Front frame.
    for (const sign of [-1, 1]) {
      parts.push(beamBox(new Vector3(goalLineX, 0, sign * postZ), new Vector3(goalLineX, crossbarY, sign * postZ), thickness))
      // Back uprights and sloped top rails.
      parts.push(beamBox(new Vector3(backX, 0, sign * postZ), new Vector3(backX, backHeight, sign * postZ), thickness))
      parts.push(beamBox(new Vector3(goalLineX, crossbarY, sign * postZ), new Vector3(backX, backHeight, sign * postZ), thickness * 0.85))
    }
    parts.push(beamBox(new Vector3(goalLineX, crossbarY, -(halfGoal + thickness)), new Vector3(goalLineX, crossbarY, halfGoal + thickness), thickness))
    parts.push(beamBox(new Vector3(backX, backHeight, -postZ), new Vector3(backX, backHeight, postZ), thickness * 0.85))
    parts.push(beamBox(new Vector3(backX, thickness / 2, -postZ), new Vector3(backX, thickness / 2, postZ), thickness * 0.85))
  }

  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Unable to build goal frame geometry.')
  merged.computeBoundingSphere()
  return merged
}

interface QuadInput {
  a: [number, number, number]
  b: [number, number, number]
  c: [number, number, number]
  d: [number, number, number]
  uvA: [number, number]
  uvB: [number, number]
  uvC: [number, number]
  uvD: [number, number]
}

function pushQuad(
  positions: number[],
  uvs: number[],
  indices: number[],
  quad: QuadInput,
): void {
  const base = positions.length / 3
  positions.push(...quad.a, ...quad.b, ...quad.c, ...quad.d)
  uvs.push(...quad.uvA, ...quad.uvB, ...quad.uvC, ...quad.uvD)
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

/**
 * Net panels for both goals in one geometry. UVs are expressed in net-cell
 * units so a single tiled grid texture draws realistic mesh on every panel.
 */
export function createGoalNetGeometry(plan: PitchPlan): BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const halfLength = plan.dimensions.length / 2
  const cell = NET_CELL_METRES

  for (const goal of plan.goals) {
    const halfGoal = goal.width / 2
    const frontX = goal.goalLineX - halfLength
    const backX = goal.goalLineX + goal.outward * goal.depth - halfLength
    const netBackX = backX - goal.outward * 0.03
    const topY = goal.height - 0.015
    const backHeight = goal.height * 0.58
    const slope = Math.hypot(goal.depth, topY - backHeight)

    // Back panel.
    pushQuad(positions, uvs, indices, {
      a: [netBackX, 0, -halfGoal],
      b: [netBackX, 0, halfGoal],
      c: [netBackX, backHeight, halfGoal],
      d: [netBackX, backHeight, -halfGoal],
      uvA: [0, 0],
      uvB: [goal.width / cell, 0],
      uvC: [goal.width / cell, backHeight / cell],
      uvD: [0, backHeight / cell],
    })
    // Sloped top panel between crossbar and back top rail.
    pushQuad(positions, uvs, indices, {
      a: [frontX, topY, -halfGoal],
      b: [frontX, topY, halfGoal],
      c: [netBackX, backHeight, halfGoal],
      d: [netBackX, backHeight, -halfGoal],
      uvA: [0, 0],
      uvB: [goal.width / cell, 0],
      uvC: [goal.width / cell, slope / cell],
      uvD: [0, slope / cell],
    })
    // Two side panels.
    for (const sign of [-1, 1]) {
      const z = sign * (halfGoal - 0.01)
      pushQuad(positions, uvs, indices, {
        a: [frontX, 0, z],
        b: [netBackX, 0, z],
        c: [netBackX, backHeight, z],
        d: [frontX, topY, z],
        uvA: [0, 0],
        uvB: [goal.depth / cell, 0],
        uvC: [goal.depth / cell, backHeight / cell],
        uvD: [0, topY / cell],
      })
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * Procedural net texture: one grid cell per tile so UVs expressed in net cells
 * repeat correctly on every goal panel. Returns null outside the browser.
 */
export function createNetTexture(anisotropy = 4): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return null
  context.clearRect(0, 0, size, size)
  context.fillStyle = '#ffffff'
  const cord = 3
  context.fillRect(0, 0, size, cord)
  context.fillRect(0, 0, cord, size)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

/** Corner flag poles for outdoor pitches, merged into one geometry (null for indoor courts). */
export function createCornerFlagPolesGeometry(plan: PitchPlan): BufferGeometry | null {
  if (plan.cornerFlags.length === 0) return null
  const parts: CylinderGeometry[] = []
  for (const corner of plan.cornerFlags) {
    const world = meterToWorld(corner, plan.dimensions)
    const pole = new CylinderGeometry(0.02, 0.028, FLAG_HEIGHT, 6)
    pole.translate(world.x, FLAG_HEIGHT / 2, world.z)
    parts.push(pole)
  }
  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  if (merged) merged.computeBoundingSphere()
  return merged
}

/** Triangular corner flags in one geometry (double-sided gold cloth). */
export function createCornerFlagClothGeometry(plan: PitchPlan): BufferGeometry | null {
  if (plan.cornerFlags.length === 0) return null
  const positions: number[] = []
  const indices: number[] = []
  const halfLength = plan.dimensions.length / 2

  for (const corner of plan.cornerFlags) {
    const world = meterToWorld(corner, plan.dimensions)
    const direction = corner.x < halfLength ? 1 : -1
    const base = positions.length / 3
    positions.push(
      world.x, FLAG_HEIGHT - 0.04, world.z,
      world.x, FLAG_HEIGHT - 0.36, world.z,
      world.x + direction * FLAG_WIDTH, FLAG_HEIGHT - 0.11, world.z,
    )
    indices.push(base, base + 1, base + 2)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
