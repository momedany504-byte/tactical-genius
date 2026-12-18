import { describe, expect, it } from 'vitest'
import { MATCH_FORMAT_IDS } from '../format'
import { createPitchConfiguration } from '../pitch'
import type { PitchConfiguration } from '../pitch'
import {
  PITCH_RUN_OFF,
  buildPenaltyArcPoints,
  buildPitchPlan,
  meterToWorld,
  sampleArc,
  worldToMeter,
} from '../pitchGeometry'
import type { PlanPoint, PlanPolyline, PitchPlan } from '../pitchGeometry'

function line(plan: PitchPlan, id: string): PlanPolyline {
  const found = plan.lines.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`Missing plan line "${id}"`)
  return found
}

function distance(a: PlanPoint, b: PlanPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function expectPointClose(actual: PlanPoint | undefined, expected: PlanPoint, digits = 6): void {
  expect(actual).toBeDefined()
  expect(actual?.x).toBeCloseTo(expected.x, digits)
  expect(actual?.y).toBeCloseTo(expected.y, digits)
}

function expectFinitePlan(plan: PitchPlan): void {
  const points = [
    ...plan.lines.flatMap((polyline) => polyline.points),
    ...plan.accentLines.flatMap((polyline) => polyline.points),
    ...plan.marks,
    ...plan.cornerFlags,
  ]
  for (const point of points) {
    expect(Number.isFinite(point.x)).toBe(true)
    expect(Number.isFinite(point.y)).toBe(true)
  }
}

describe('world coordinate mapping', () => {
  const dimensions = { length: 105, width: 68 }

  it('maps the pitch centre to the world origin', () => {
    expect(meterToWorld({ x: 52.5, y: 34 }, dimensions)).toEqual({ x: 0, y: 0, z: 0 })
  })

  it('maps metre corners onto half-extents with correct signs', () => {
    // Top-left corner (left goal line, top touchline) → negative x, negative z.
    expect(meterToWorld({ x: 0, y: 0 }, dimensions)).toEqual({ x: -52.5, y: 0, z: -34 })
    // Bottom-right corner (right goal line, bottom touchline) → positive x, positive z.
    expect(meterToWorld({ x: 105, y: 68 }, dimensions)).toEqual({ x: 52.5, y: 0, z: 34 })
  })

  it('keeps height on the y axis and ignores it when converting back', () => {
    const world = meterToWorld({ x: 10, y: 20 }, dimensions, 2.44)
    expect(world).toEqual({ x: -42.5, y: 2.44, z: -14 })
    expect(worldToMeter(world, dimensions)).toEqual({ x: 10, y: 20 })
  })

  it('round-trips normalised global points through metres and world space', () => {
    // Global (0, 0.5) is the midpoint of the left goal line where home defends.
    const metres = { x: 0, y: 0.5 * dimensions.width }
    const world = meterToWorld(metres, dimensions)
    expect(world.x).toBe(-dimensions.length / 2)
    expect(world.z).toBe(0)
    const back = worldToMeter(world, dimensions)
    expect(back.x / dimensions.length).toBeCloseTo(0, 10)
    expect(back.y / dimensions.width).toBeCloseTo(0.5, 10)
  })

  it.each(MATCH_FORMAT_IDS)('places %s pitches at the scene centre', (format) => {
    const config = createPitchConfiguration(format)
    const plan = buildPitchPlan(format, config)
    const centre = meterToWorld({ x: config.dimensions.length / 2, y: config.dimensions.width / 2 }, config.dimensions)
    expect(centre).toEqual({ x: 0, y: 0, z: 0 })
    expect(plan.pitch).toEqual({
      minX: 0,
      minY: 0,
      maxX: config.dimensions.length,
      maxY: config.dimensions.width,
    })
  })
})

describe('pitch plan generation', () => {
  it.each(MATCH_FORMAT_IDS)('%s official configuration produces finite, run-off-adjusted geometry', (format) => {
    const config = createPitchConfiguration(format)
    const plan = buildPitchPlan(format, config)
    expectFinitePlan(plan)
    expect(plan.format).toBe(format)
    expect(plan.runOff).toBe(PITCH_RUN_OFF[format])
    expect(plan.pitch.maxX).toBe(config.dimensions.length)
    expect(plan.goals).toHaveLength(2)
    expect(plan.lines[0]).toMatchObject({ id: 'boundary', closed: true })
    expect(plan.lines[0]?.points).toEqual([
      { x: 0, y: 0 },
      { x: config.dimensions.length, y: 0 },
      { x: config.dimensions.length, y: config.dimensions.width },
      { x: 0, y: config.dimensions.width },
    ])
    // Boundary is closed, halfway line spans the width.
    expect(line(plan, 'halfway').points).toEqual([
      { x: config.dimensions.length / 2, y: 0 },
      { x: config.dimensions.length / 2, y: config.dimensions.width },
    ])
  })

  it('11-a-side renders IFAB boxes, goal areas, penalty arcs and corner arcs', () => {
    const config = createPitchConfiguration('11-a-side')
    const plan = buildPitchPlan('11-a-side', config)
    const length = 105
    const centreY = 34

    expect(line(plan, 'penalty-area-left').points).toEqual([
      { x: 0, y: centreY - 20.16 },
      { x: 16.5, y: centreY - 20.16 },
      { x: 16.5, y: centreY + 20.16 },
      { x: 0, y: centreY + 20.16 },
    ])
    expect(line(plan, 'penalty-area-right').points).toEqual([
      { x: length, y: centreY - 20.16 },
      { x: length - 16.5, y: centreY - 20.16 },
      { x: length - 16.5, y: centreY + 20.16 },
      { x: length, y: centreY + 20.16 },
    ])
    expectPointClose(line(plan, 'goal-area-left').points[1], { x: 5.5, y: centreY - 9.16 })
    expectPointClose(line(plan, 'goal-area-right').points[1], { x: length - 5.5, y: centreY - 9.16 })

    // Penalty arc: every sample sits on the 9.15 m circle around the 11 m mark and
    // only the section outside the 16.5 m box is drawn.
    const arcLeft = line(plan, 'penalty-arc-left').points
    expect(arcLeft.length).toBe(25)
    for (const point of arcLeft) {
      expect(Math.hypot(point.x - 11, point.y - centreY)).toBeCloseTo(9.15, 6)
      expect(point.x).toBeGreaterThanOrEqual(16.5 - 1e-6)
      expect(point.x).toBeLessThanOrEqual(20.15 + 1e-6)
    }
    expectPointClose(arcLeft[0], { x: 16.5, y: centreY - Math.sqrt(9.15 ** 2 - 5.5 ** 2) })
    expectPointClose(arcLeft[12], { x: 20.15, y: centreY })
    expectPointClose(arcLeft[24], { x: 16.5, y: centreY + Math.sqrt(9.15 ** 2 - 5.5 ** 2) })

    const arcRight = line(plan, 'penalty-arc-right').points
    expectPointClose(arcRight[0], { x: length - 16.5, y: centreY - Math.sqrt(9.15 ** 2 - 5.5 ** 2) })
    expectPointClose(arcRight[12], { x: length - 20.15, y: centreY })

    // Corner arcs: 10 segments, 11 points, radius 1 around each corner.
    for (const id of ['corner-tl', 'corner-tr', 'corner-bl', 'corner-br']) {
      const arc = line(plan, id).points
      expect(arc).toHaveLength(11)
      const corner = { x: id.endsWith('tr') || id.endsWith('br') ? length : 0, y: id.startsWith('corner-t') ? 0 : 68 }
      for (const point of arc) {
        expect(distance(point, corner)).toBeCloseTo(1, 6)
        expect(point.x).toBeGreaterThanOrEqual(0)
        expect(point.x).toBeLessThanOrEqual(length)
        expect(point.y).toBeGreaterThanOrEqual(0)
        expect(point.y).toBeLessThanOrEqual(68)
      }
    }

    // Centre circle is closed and every vertex is 9.15 m from the centre spot.
    const circle = line(plan, 'centre-circle')
    expect(circle.closed).toBe(true)
    expect(circle.points).toHaveLength(72)
    for (const point of circle.points) {
      expect(distance(point, { x: 52.5, y: centreY })).toBeCloseTo(9.15, 6)
    }

    expect(plan.marks.map((mark) => `${mark.kind}:${mark.x.toFixed(2)},${mark.y.toFixed(2)}`)).toEqual([
      'centre:52.50,34.00',
      'penalty:11.00,34.00',
      'penalty:94.00,34.00',
    ])
    expect(plan.accentLines).toHaveLength(0)
    expect(plan.cornerFlags).toHaveLength(4)
    expect(plan.goals[0]).toMatchObject({ side: 'left', goalLineX: 0, outward: -1, width: 7.32, height: 2.44, depth: 2 })
    expect(plan.goals[1]).toMatchObject({ side: 'right', goalLineX: 105, outward: 1 })
  })

  it('7-a-side keeps its distinct layout: box and spot, no goal area, no penalty arc, no D', () => {
    const config = createPitchConfiguration('7-a-side')
    const plan = buildPitchPlan('7-a-side', config)
    const length = 54.86
    const centreY = 18.29

    expect(line(plan, 'penalty-area-left').points).toEqual([
      { x: 0, y: centreY - 8.23 },
      { x: 9.14, y: centreY - 8.23 },
      { x: 9.14, y: centreY + 8.23 },
      { x: 0, y: centreY + 8.23 },
    ])
    expect(plan.lines.some((polyline) => polyline.id.startsWith('goal-area'))).toBe(false)
    expect(plan.lines.some((polyline) => polyline.id.startsWith('penalty-arc'))).toBe(false)
    expect(line(plan, 'centre-circle').points.every((point) => Math.abs(distance(point, { x: length / 2, y: centreY }) - 5.49) < 1e-6)).toBe(true)
    expect(plan.marks.map((mark) => `${mark.kind}:${mark.x.toFixed(2)}`)).toEqual([
      'centre:27.43',
      'penalty:7.32',
      'penalty:47.54',
    ])
    expect(plan.cornerFlags).toHaveLength(4)
    expect(plan.goals[0]).toMatchObject({ width: 3.66, height: 1.83, depth: 1.2 })
  })

  it('futsal builds quarter-circle penalty areas with a 3.16 m join, spots, zones and no flags', () => {
    const config = createPitchConfiguration('5-a-side')
    const plan = buildPitchPlan('5-a-side', config)
    const length = 40
    const centreY = 10
    const radius = 6
    const halfJoin = 3.16 / 2

    const area = line(plan, 'penalty-area-left').points
    // 18 segments per quarter arc → 19 points each, joined across the 3.16 m straight line.
    expect(area).toHaveLength(38)
    // Starts on the goal line 6 m outside the top arc centre; ends symmetrically.
    expectPointClose(area[0], { x: 0, y: centreY - halfJoin - radius })
    expectPointClose(area[18], { x: radius, y: centreY - halfJoin })
    expectPointClose(area[19], { x: radius, y: centreY + halfJoin })
    expectPointClose(area[37], { x: 0, y: centreY + halfJoin + radius })
    // Width along the goal line: 2 × 6 m + 3.16 m = 15.16 m; depth 6 m.
    expect((area[37]?.y ?? 0) - (area[0]?.y ?? 0)).toBeCloseTo(15.16, 6)
    expect(Math.max(...area.map((point) => point.x))).toBeCloseTo(6, 6)
    // Every point on the two arcs is 6 m from its arc centre.
    for (let index = 0; index <= 18; index += 1) {
      const point = area[index]
      if (!point) throw new Error('missing futsal arc point')
      expect(distance(point, { x: 0, y: centreY - halfJoin })).toBeCloseTo(radius, 6)
    }
    for (let index = 19; index <= 37; index += 1) {
      const point = area[index]
      if (!point) throw new Error('missing futsal arc point')
      expect(distance(point, { x: 0, y: centreY + halfJoin })).toBeCloseTo(radius, 6)
    }
    // No bulge beyond the 6 m line: both join points sit on x = 6.
    expect(area[18]?.x).toBeCloseTo(radius, 10)
    expect(area[19]?.x).toBeCloseTo(radius, 10)
    expect((area[19]?.y ?? 0) - (area[18]?.y ?? 0)).toBeCloseTo(3.16, 6)

    const areaRight = line(plan, 'penalty-area-right').points
    expect(areaRight).toHaveLength(38)
    expectPointClose(areaRight[0], { x: length, y: centreY - halfJoin - radius })
    expectPointClose(areaRight[18], { x: length - radius, y: centreY - halfJoin })
    expectPointClose(areaRight[19], { x: length - radius, y: centreY + halfJoin })
    expectPointClose(areaRight[37], { x: length, y: centreY + halfJoin + radius })

    expect(line(plan, 'corner-bl').points.every((point) => Math.abs(distance(point, { x: 0, y: 20 }) - 0.25) < 1e-6)).toBe(true)
    expect(plan.lines.some((polyline) => polyline.id.startsWith('goal-area'))).toBe(false)
    expect(plan.lines.some((polyline) => polyline.id.startsWith('penalty-arc'))).toBe(false)

    // Spots: centre, two 6 m penalty marks, two 10 m second marks and four flank marks.
    const marks = plan.marks.map((mark) => `${mark.kind}:${mark.x.toFixed(2)},${mark.y.toFixed(2)}`)
    expect(marks).toEqual([
      'centre:20.00,10.00',
      'penalty:6.00,10.00',
      'second-penalty:10.00,10.00',
      'flank:10.00,5.00',
      'flank:10.00,15.00',
      'penalty:34.00,10.00',
      'second-penalty:30.00,10.00',
      'flank:30.00,5.00',
      'flank:30.00,15.00',
    ])

    // Substitution zones: 5 m clear zone either side of halfway, 5 m long, beyond the bench touchline.
    expect(plan.accentLines).toHaveLength(2)
    expect(plan.accentLines[0]).toMatchObject({ id: 'substitution-zone-left' })
    expectPointClose(plan.accentLines[0]?.points[0], { x: 15, y: 19.6 })
    expectPointClose(plan.accentLines[0]?.points[1], { x: 15, y: 21.125 })
    expectPointClose(plan.accentLines[0]?.points[2], { x: 10, y: 21.125 })
    expectPointClose(plan.accentLines[0]?.points[3], { x: 10, y: 19.6 })
    expectPointClose(plan.accentLines[1]?.points[2], { x: 30, y: 21.125 })

    expect(plan.cornerFlags).toHaveLength(0)
    expect(plan.goals[0]).toMatchObject({ width: 3, height: 2, depth: 1 })
  })

  it('keeps the format marking family when training dimensions change', () => {
    const elevenTraining: PitchConfiguration = createPitchConfiguration('11-a-side', {
      standard: 'training',
      dimensions: { length: 90, width: 60 },
    })
    const elevenPlan = buildPitchPlan('11-a-side', elevenTraining)
    expect(elevenPlan.pitch.maxX).toBe(90)
    expect(elevenPlan.pitch.maxY).toBe(60)
    expect(line(elevenPlan, 'penalty-area-left').points[1]).toEqual({ x: 16.5, y: 30 - 20.16 })
    expect(elevenPlan.lines.some((polyline) => polyline.id === 'penalty-arc-left')).toBe(true)

    const futsalTraining = createPitchConfiguration('5-a-side', {
      standard: 'training',
      dimensions: { length: 36, width: 22 },
    })
    const futsalPlan = buildPitchPlan('5-a-side', futsalTraining)
    expect(futsalPlan.pitch.maxX).toBe(36)
    expect(futsalPlan.lines.some((polyline) => polyline.id.startsWith('penalty-area'))).toBe(true)
    expect(futsalPlan.accentLines).toHaveLength(2)
    // Zones follow the resized length: centre 18, clear zone 5 → start at 13 and 23.
    expectPointClose(futsalPlan.accentLines[0]?.points[0], { x: 13, y: 21.6 })
    expectPointClose(futsalPlan.accentLines[1]?.points[2], { x: 28, y: 23.125 })
  })
})

describe('arc helpers', () => {
  it('buildPenaltyArcPoints returns null when the circle does not cross the box line', () => {
    expect(buildPenaltyArcPoints(11, 34, 16.5, 11, 5, 1)).toBeNull()
    expect(buildPenaltyArcPoints(11, 34, 16.5, 11, 5.5, 1)).toBeNull()
  })

  it('sampleArc includes both end points and respects direction', () => {
    const points = sampleArc(0, 0, 2, 0, Math.PI / 2, 4)
    expect(points).toHaveLength(5)
    expectPointClose(points[0], { x: 2, y: 0 })
    expectPointClose(points[2], { x: Math.SQRT2, y: Math.SQRT2 })
    expectPointClose(points[4], { x: 0, y: 2 })
  })
})
