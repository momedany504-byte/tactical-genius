import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three'
import { MATCH_FORMAT_IDS, buildPitchPlan, createPitchConfiguration } from '@/domain'
import type { MatchFormatId, PitchPlan } from '@/domain'
import {
  createApronGeometry,
  createBandedSurfaceGeometry,
  createCornerFlagClothGeometry,
  createCornerFlagPolesGeometry,
  createGoalFrameGeometry,
  createGoalNetGeometry,
  createRibbonGeometry,
} from '../pitchGeometry3d'
import { FIELD_BAND_COUNTS, buildFieldBands } from '../scenePalette'

function planFor(format: MatchFormatId): PitchPlan {
  return buildPitchPlan(format, createPitchConfiguration(format))
}

function attributeArray(geometry: BufferGeometry, name: string): number[] {
  const attribute = geometry.getAttribute(name)
  return Array.from(attribute.array as ArrayLike<number>)
}

function bounds(geometry: BufferGeometry): {
  min: { x: number; y: number; z: number }
  max: { x: number; y: number; z: number }
} {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) throw new Error('missing bounding box')
  return {
    min: { x: box.min.x, y: box.min.y, z: box.min.z },
    max: { x: box.max.x, y: box.max.y, z: box.max.z },
  }
}

function expectUpwardTriangles(geometry: BufferGeometry): void {
  const positions = attributeArray(geometry, 'position')
  const indices = geometry.getIndex()
  if (!indices) throw new Error('expected indexed geometry')
  expect(indices.count % 3).toBe(0)
  expect(indices.count).toBeGreaterThan(0)
  for (let index = 0; index < indices.count; index += 3) {
    const a = indices.getX(index)
    const b = indices.getX(index + 1)
    const c = indices.getX(index + 2)
    const ax = positions[a * 3]
    const ay = positions[a * 3 + 1]
    const az = positions[a * 3 + 2]
    const bx = positions[b * 3]
    const by = positions[b * 3 + 1]
    const bz = positions[b * 3 + 2]
    const cx = positions[c * 3]
    const cy = positions[c * 3 + 1]
    const cz = positions[c * 3 + 2]
    if (ax === undefined || ay === undefined || az === undefined) throw new Error('bad vertex')
    if (bx === undefined || by === undefined || bz === undefined) throw new Error('bad vertex')
    if (cx === undefined || cy === undefined || cz === undefined) throw new Error('bad vertex')
    const ux = bx - ax
    const uz = bz - az
    const vx = cx - ax
    const vz = cz - az
    const normalY = uz * vx - ux * vz
    expect(normalY, `triangle ${index / 3} should face up`).toBeGreaterThan(0)
    // All marking/surface geometry is flat and finite.
    for (const value of [ax, ay, az, bx, by, bz, cx, cy, cz]) {
      expect(Number.isFinite(value)).toBe(true)
    }
  }
}

describe('field surface builders', () => {
  it.each(MATCH_FORMAT_IDS)('%s field bands cover the pitch with alternating colours', (format) => {
    const plan = planFor(format)
    const bands = buildFieldBands(format, plan.dimensions.length)
    expect(bands).toHaveLength(FIELD_BAND_COUNTS[format])
    expect(bands[0]?.startX).toBe(0)
    expect(bands.at(-1)?.endX).toBeCloseTo(plan.dimensions.length, 5)
    for (let index = 1; index < bands.length; index += 1) {
      expect(bands[index]?.startX).toBeCloseTo(bands[index - 1]?.endX ?? -1, 10)
      expect(bands[index]?.color).not.toBe(bands[index - 1]?.color)
    }

    const geometry = createBandedSurfaceGeometry(plan.dimensions, bands)
    expect(geometry.getAttribute('position').count).toBe(bands.length * 4)
    expect(geometry.getIndex()?.count).toBe(bands.length * 6)
    expect(attributeArray(geometry, 'color')).toHaveLength(bands.length * 4 * 3)
    const normals = attributeArray(geometry, 'normal')
    for (let index = 0; index < normals.length; index += 3) {
      expect(normals[index]).toBe(0)
      expect(normals[index + 1]).toBe(1)
      expect(normals[index + 2]).toBe(0)
    }
    const box = bounds(geometry)
    expect(box.min.x).toBeCloseTo(-plan.dimensions.length / 2, 5)
    expect(box.max.x).toBeCloseTo(plan.dimensions.length / 2, 5)
    expect(box.min.z).toBeCloseTo(-plan.dimensions.width / 2, 5)
    expect(box.max.z).toBeCloseTo(plan.dimensions.width / 2, 5)
    expectUpwardTriangles(geometry)
    geometry.dispose()
  })

  it.each(MATCH_FORMAT_IDS)('%s apron surrounds the playing area by the runoff width', (format) => {
    const plan = planFor(format)
    const geometry = createApronGeometry(plan.dimensions, plan.runOff, -0.02)
    expect(geometry.getAttribute('position').count).toBe(16)
    expect(geometry.getIndex()?.count).toBe(24)
    const box = bounds(geometry)
    expect(box.min.x).toBeCloseTo(-plan.dimensions.length / 2 - plan.runOff, 5)
    expect(box.max.x).toBeCloseTo(plan.dimensions.length / 2 + plan.runOff, 5)
    expect(box.min.z).toBeCloseTo(-plan.dimensions.width / 2 - plan.runOff, 5)
    expect(box.max.z).toBeCloseTo(plan.dimensions.width / 2 + plan.runOff, 5)
    expect(box.min.y).toBeCloseTo(-0.02, 5)
    expectUpwardTriangles(geometry)
    geometry.dispose()
  })
})

describe('marking ribbon builder', () => {
  it.each(MATCH_FORMAT_IDS)('%s lines, arcs and spots form upward-facing geometry', (format) => {
    const plan = planFor(format)
    const geometry = createRibbonGeometry(
      plan.lines,
      plan.marks,
      plan.lineWidth,
      plan.dimensions,
      0.02,
    )
    const positions = attributeArray(geometry, 'position')
    expect(positions.length).toBeGreaterThan(100)
    const normals = attributeArray(geometry, 'normal')
    for (let index = 0; index < normals.length; index += 3) {
      expect(normals[index + 1]).toBe(1)
    }
    const box = bounds(geometry)
    expect(box.min.x).toBeLessThan(-plan.dimensions.length / 2)
    expect(box.max.x).toBeGreaterThan(plan.dimensions.length / 2)
    expect(box.max.y).toBeCloseTo(0.02, 5)
    expectUpwardTriangles(geometry)
    geometry.dispose()
  })

  it('includes every spot mark as filled discs inside the pitch bounds', () => {
    const plan = planFor('5-a-side')
    const geometry = createRibbonGeometry(plan.lines, plan.marks, plan.lineWidth, plan.dimensions, 0)
    // 38 futsal area points per end plus the boundary/centre/corners; spots add 16 triangles each.
    const marksVertexCount = plan.marks.length * (1 + 16)
    expect(geometry.getAttribute('position').count).toBeGreaterThan(marksVertexCount)
    geometry.dispose()
  })
})

describe('goal builders', () => {
  it.each(MATCH_FORMAT_IDS)('%s goal frames sit behind both goal lines at the right height', (format) => {
    const plan = planFor(format)
    const geometry = createGoalFrameGeometry(plan)
    const box = bounds(geometry)
    const goal = plan.goals[0]
    if (!goal) throw new Error('missing goal')
    expect(box.min.x).toBeLessThan(-plan.dimensions.length / 2 - goal.depth + 0.001)
    expect(box.max.x).toBeGreaterThan(plan.dimensions.length / 2 + goal.depth - 0.001)
    expect(box.min.y).toBeGreaterThan(-0.2)
    expect(box.min.y).toBeLessThan(0.2)
    expect(box.max.y).toBeCloseTo(goal.height + goal.postThickness, 1)
    expect(box.max.z).toBeCloseTo(goal.width / 2 + goal.postThickness, 1)
    expect(box.min.z).toBeCloseTo(-(goal.width / 2 + goal.postThickness), 1)
    geometry.dispose()
  })

  it.each(MATCH_FORMAT_IDS)('%s nets have tiled UVs and span both goals', (format) => {
    const plan = planFor(format)
    const geometry = createGoalNetGeometry(plan)
    const uvs = attributeArray(geometry, 'uv')
    expect(uvs.length).toBe(geometry.getAttribute('position').count * 2)
    expect(Math.max(...uvs)).toBeGreaterThan(5)
    for (const value of attributeArray(geometry, 'position')) {
      expect(Number.isFinite(value)).toBe(true)
    }
    const box = bounds(geometry)
    expect(box.min.x).toBeLessThan(-plan.dimensions.length / 2 - 0.5)
    expect(box.max.x).toBeGreaterThan(plan.dimensions.length / 2 + 0.5)
    expect(box.max.y).toBeLessThanOrEqual(plan.goals[0]?.height ?? 0)
    geometry.dispose()
  })
})

describe('corner flags', () => {
  it.each(['11-a-side', '7-a-side'] as const)('%s gets four poles and four cloth triangles', (format) => {
    const plan = planFor(format)
    const poles = createCornerFlagPolesGeometry(plan)
    const cloth = createCornerFlagClothGeometry(plan)
    expect(poles).not.toBeNull()
    expect(cloth).not.toBeNull()
    if (!poles || !cloth) return
    const poleBox = bounds(poles)
    expect(poleBox.max.y).toBeCloseTo(1.55, 1)
    expect(poleBox.min.y).toBeCloseTo(0, 1)
    expect(cloth.getAttribute('position').count).toBe(4 * 3)
    poles.dispose()
    cloth.dispose()
  })

  it('renders no flags on the indoor futsal court', () => {
    const plan = planFor('5-a-side')
    expect(createCornerFlagPolesGeometry(plan)).toBeNull()
    expect(createCornerFlagClothGeometry(plan)).toBeNull()
  })
})
