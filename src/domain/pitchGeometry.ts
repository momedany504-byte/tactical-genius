import { MATCH_FORMATS } from './format.js'
import type { MatchFormatId } from './format.types.js'
import type { PitchConfiguration, PitchDimensions } from './pitch.js'

/**
 * Plan-view pitch geometry derived from a resolved `PitchConfiguration`.
 *
 * Every coordinate here is in physical pitch metres:
 *   x: 0 = left goal line → length = right goal line
 *   y: 0 = top touchline → width = bottom touchline
 *
 * Nothing in this module knows about React, Three.js or the DOM. The 3D scene
 * (and a future PNG exporter) converts these polylines, marks and goal anchors
 * into world space with `meterToWorld`.
 */

export interface PlanPoint {
  x: number
  y: number
}

/** An open or closed path in metre space. Closed paths do not repeat the first point. */
export interface PlanPolyline {
  id: string
  points: readonly PlanPoint[]
  closed: boolean
}

export type PlanMarkKind = 'centre' | 'penalty' | 'second-penalty' | 'flank'

export interface PlanMark {
  id: string
  kind: PlanMarkKind
  x: number
  y: number
  /** Visual spot radius in metres (the laws do not fix a spot diameter). */
  radius: number
}

export interface PlanRect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface PlanGoal {
  side: 'left' | 'right'
  /** x position of the goal line in metres. */
  goalLineX: number
  centreY: number
  width: number
  height: number
  depth: number
  postThickness: number
  /** Direction the goal net extends beyond the goal line (−1 = left, +1 = right). */
  outward: -1 | 1
}

export interface PitchPlan {
  format: MatchFormatId
  dimensions: PitchDimensions
  lineWidth: number
  /** Playing area rectangle in metres. */
  pitch: PlanRect
  /** Apron around the playing area in metres. */
  runOff: number
  /** White regulation markings (boundary, boxes, arcs, circles). */
  lines: readonly PlanPolyline[]
  /** Format-specific accent markings outside the playing area (futsal substitution zones). */
  accentLines: readonly PlanPolyline[]
  /** Spots: centre mark, penalty marks, futsal second penalty marks and flank marks. */
  marks: readonly PlanMark[]
  goals: readonly PlanGoal[]
  /** Corner flag positions; empty for indoor formats. */
  cornerFlags: readonly PlanPoint[]
}

/** 3D world-space vector (Three.js convention: y is height). */
export interface WorldPoint {
  x: number
  y: number
  z: number
}

/**
 * Visual run-off apron around each playing area in metres.
 * Outdoor values follow the FA Guide to Pitch and Goalpost Safety (61 × 43 m
 * including runoff for a 55 × 37 m 7v7 pitch, i.e. 3 m each side). The futsal
 * value is a presentation apron that also carries the substitution-zone marks.
 */
export const PITCH_RUN_OFF: Record<MatchFormatId, number> = {
  '11-a-side': 3,
  '7-a-side': 3,
  '5-a-side': 1.5,
}

const TWO_PI = Math.PI * 2

/**
 * Canonical mapping from pitch metres to Three.js world space (see docs/ARCHITECTURE.md §6):
 * world x = metreX − length / 2, world z = metreY − width / 2, y is height.
 * The scene centre sits at the origin; home attacks towards +x.
 */
export function meterToWorld(
  point: PlanPoint,
  dimensions: PitchDimensions,
  height = 0,
): WorldPoint {
  return {
    x: point.x - dimensions.length / 2,
    y: height,
    z: point.y - dimensions.width / 2,
  }
}

/** Inverse of `meterToWorld`; the height component is ignored. */
export function worldToMeter(point: WorldPoint, dimensions: PitchDimensions): PlanPoint {
  return {
    x: point.x + dimensions.length / 2,
    y: point.z + dimensions.width / 2,
  }
}

/** Samples a circular arc in metre space, including both end points. */
export function sampleArc(
  centreX: number,
  centreY: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  segments: number,
): PlanPoint[] {
  const count = Math.max(2, Math.floor(segments))
  const points: PlanPoint[] = []
  for (let index = 0; index <= count; index += 1) {
    const angle = startAngle + ((endAngle - startAngle) * index) / count
    points.push({
      x: centreX + radius * Math.cos(angle),
      y: centreY + radius * Math.sin(angle),
    })
  }
  return points
}

/** Samples a full circle without duplicating the first point (used with `closed: true`). */
export function sampleCircle(
  centreX: number,
  centreY: number,
  radius: number,
  segments: number,
): PlanPoint[] {
  const count = Math.max(8, Math.floor(segments))
  const points: PlanPoint[] = []
  for (let index = 0; index < count; index += 1) {
    const angle = (TWO_PI * index) / count
    points.push({
      x: centreX + radius * Math.cos(angle),
      y: centreY + radius * Math.sin(angle),
    })
  }
  return points
}

/**
 * Derives the "D" arc outside a rectangular penalty area.
 * The arc is the part of the circle around the penalty mark that lies beyond
 * the penalty-area line, so it starts and ends on that line.
 */
export function buildPenaltyArcPoints(
  penaltyMarkX: number,
  centreY: number,
  boxDepth: number,
  markDistance: number,
  radius: number,
  inward: 1 | -1,
  segments = 24,
): PlanPoint[] | null {
  const dx = boxDepth - markDistance
  if (!(radius > 0) || dx < 0 || dx >= radius) return null
  const halfAngle = Math.acos(dx / radius)
  return sampleArc(penaltyMarkX, centreY, radius, -halfAngle, halfAngle, segments).map(
    (point) => ({
      x: penaltyMarkX + inward * (point.x - penaltyMarkX),
      y: point.y,
    }),
  )
}

/**
 * Futsal penalty area for one end: quarter-circle arcs (radius `area.radius`)
 * centred on the outside of each goalpost, joined by a straight line
 * `area.joinWidth` long parallel to the goal line.
 */
export function buildFutsalPenaltyAreaPoints(
  goalLineX: number,
  centreY: number,
  radius: number,
  joinWidth: number,
  inward: 1 | -1,
  segmentsPerArc = 18,
): PlanPoint[] {
  const halfJoin = joinWidth / 2
  const topCentreY = centreY - halfJoin
  const bottomCentreY = centreY + halfJoin

  // Top quarter arc: from the goal line (y = centreY − join/2 − radius) to the 6 m line.
  const topArc = sampleArc(goalLineX, topCentreY, radius, -Math.PI / 2, 0, segmentsPerArc).map(
    (point) => ({
      x: goalLineX + inward * (point.x - goalLineX),
      y: point.y,
    }),
  )
  // Bottom quarter arc: from the 6 m line back out to the goal line.
  const bottomArc = sampleArc(goalLineX, bottomCentreY, radius, 0, Math.PI / 2, segmentsPerArc).map(
    (point) => ({
      x: goalLineX + inward * (point.x - goalLineX),
      y: point.y,
    }),
  )

  // topArc ends at (goalLineX + inward·radius, topCentreY) and bottomArc starts at
  // (goalLineX + inward·radius, bottomCentreY), so the join is implicit in the path.
  return [...topArc, ...bottomArc]
}

function buildThreeSidedBox(
  id: string,
  goalLineX: number,
  depth: number,
  centreY: number,
  width: number,
  inward: 1 | -1,
): PlanPolyline {
  const halfWidth = width / 2
  const edgeX = goalLineX + inward * depth
  return {
    id,
    closed: false,
    points: [
      { x: goalLineX, y: centreY - halfWidth },
      { x: edgeX, y: centreY - halfWidth },
      { x: edgeX, y: centreY + halfWidth },
      { x: goalLineX, y: centreY + halfWidth },
    ],
  }
}

/**
 * Builds the complete plan geometry for a resolved pitch configuration.
 * Official and training configurations share the same marking family; futsal
 * arcs stay arcs and rectangular boxes stay boxes.
 */
export function buildPitchPlan(format: MatchFormatId, config: PitchConfiguration): PitchPlan {
  const { length, width } = config.dimensions
  const markings = config.markings
  const centreX = length / 2
  const centreY = width / 2
  const runOff = PITCH_RUN_OFF[format]
  const lines: PlanPolyline[] = []
  const accentLines: PlanPolyline[] = []
  const marks: PlanMark[] = []

  // Boundary, halfway line, centre circle.
  lines.push({
    id: 'boundary',
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: length, y: 0 },
      { x: length, y: width },
      { x: 0, y: width },
    ],
  })
  lines.push({
    id: 'halfway',
    closed: false,
    points: [
      { x: centreX, y: 0 },
      { x: centreX, y: width },
    ],
  })
  lines.push({
    id: 'centre-circle',
    closed: true,
    points: sampleCircle(centreX, centreY, markings.centreCircleRadius, 72),
  })

  // Corner arcs (quarter circles inside each corner).
  const cornerRadius = markings.cornerArcRadius
  const corners: ReadonlyArray<{ id: string; x: number; y: number; start: number; end: number }> = [
    { id: 'corner-tl', x: 0, y: 0, start: 0, end: Math.PI / 2 },
    { id: 'corner-tr', x: length, y: 0, start: Math.PI / 2, end: Math.PI },
    { id: 'corner-bl', x: 0, y: width, start: -Math.PI / 2, end: 0 },
    { id: 'corner-br', x: length, y: width, start: Math.PI, end: Math.PI * 1.5 },
  ]
  for (const corner of corners) {
    lines.push({
      id: corner.id,
      closed: false,
      points: sampleArc(corner.x, corner.y, cornerRadius, corner.start, corner.end, 10),
    })
  }

  // Ends: boxes or futsal arcs, goal areas, penalty arcs and spots.
  const ends: ReadonlyArray<{
    side: 'left' | 'right'
    goalLineX: number
    inward: 1 | -1
  }> = [
    { side: 'left', goalLineX: 0, inward: 1 },
    { side: 'right', goalLineX: length, inward: -1 },
  ]

  const spotScale = (base: number, factor: number) => Math.max(base, markings.lineWidth * factor)

  for (const end of ends) {
    const area = markings.penaltyArea
    if (area.kind === 'box') {
      lines.push(
        buildThreeSidedBox(
          `penalty-area-${end.side}`,
          end.goalLineX,
          area.depth,
          centreY,
          area.width,
          end.inward,
        ),
      )
    } else {
      lines.push({
        id: `penalty-area-${end.side}`,
        closed: false,
        points: buildFutsalPenaltyAreaPoints(
          end.goalLineX,
          centreY,
          area.radius,
          area.joinWidth,
          end.inward,
        ),
      })
    }

    if (markings.goalArea) {
      lines.push(
        buildThreeSidedBox(
          `goal-area-${end.side}`,
          end.goalLineX,
          markings.goalArea.depth,
          centreY,
          markings.goalArea.width,
          end.inward,
        ),
      )
    }

    const markDistance = markings.penaltyMarkDistance
    const arcRadius = markings.penaltyArcRadius
    const markX = markDistance !== null ? end.goalLineX + end.inward * markDistance : null
    if (markX !== null) {
      marks.push({
        id: `penalty-mark-${end.side}`,
        kind: 'penalty',
        x: markX,
        y: centreY,
        radius: spotScale(0.14, 1.3),
      })
    }

    if (arcRadius !== null && markX !== null && markDistance !== null && area.kind === 'box') {
      const arcPoints = buildPenaltyArcPoints(
        markX,
        centreY,
        area.depth,
        markDistance,
        arcRadius,
        end.inward,
      )
      if (arcPoints) {
        lines.push({ id: `penalty-arc-${end.side}`, closed: false, points: arcPoints })
      }
    }

    const secondMarkDistance = markings.secondPenaltyMarkDistance
    const flankDistance = markings.secondPenaltyMarkFlankDistance
    if (secondMarkDistance !== null) {
      const secondX = end.goalLineX + end.inward * secondMarkDistance
      marks.push({
        id: `second-penalty-mark-${end.side}`,
        kind: 'second-penalty',
        x: secondX,
        y: centreY,
        radius: spotScale(0.11, 1),
      })
      if (flankDistance !== null) {
        for (const direction of [-1, 1] as const) {
          marks.push({
            id: `flank-mark-${end.side}-${direction < 0 ? 'top' : 'bottom'}`,
            kind: 'flank',
            x: secondX,
            y: centreY + direction * flankDistance,
            radius: spotScale(0.09, 0.9),
          })
        }
      }
    }
  }

  marks.unshift({
    id: 'centre-mark',
    kind: 'centre',
    x: centreX,
    y: centreY,
    radius: spotScale(0.18, 1.6),
  })

  // Futsal substitution zones along the bench (bottom) touchline, outside the court.
  const zone = markings.substitutionZone
  if (zone) {
    const connectorOffset = PITCH_RUN_OFF['5-a-side'] * 0.75
    const innerTick = 0.4
    for (const direction of [-1, 1] as const) {
      const startX = centreX + direction * zone.clearZone
      const endX = centreX + direction * (zone.clearZone + zone.length)
      accentLines.push({
        id: `substitution-zone-${direction < 0 ? 'left' : 'right'}`,
        closed: false,
        points: [
          { x: startX, y: width - innerTick },
          { x: startX, y: width + connectorOffset },
          { x: endX, y: width + connectorOffset },
          { x: endX, y: width - innerTick },
        ],
      })
    }
  }

  const goal = markings.goal
  const goals: PlanGoal[] = [
    {
      side: 'left',
      goalLineX: 0,
      centreY,
      width: goal.width,
      height: goal.height,
      depth: goal.depth,
      postThickness: goal.postThickness,
      outward: -1,
    },
    {
      side: 'right',
      goalLineX: length,
      centreY,
      width: goal.width,
      height: goal.height,
      depth: goal.depth,
      postThickness: goal.postThickness,
      outward: 1,
    },
  ]

  const isOutdoor = MATCH_FORMATS[format].venue === 'outdoor'
  const cornerFlags: PlanPoint[] = isOutdoor
    ? [
        { x: 0, y: 0 },
        { x: length, y: 0 },
        { x: length, y: width },
        { x: 0, y: width },
      ]
    : []

  return {
    format,
    dimensions: { ...config.dimensions },
    lineWidth: markings.lineWidth,
    pitch: { minX: 0, minY: 0, maxX: length, maxY: width },
    runOff,
    lines,
    accentLines,
    marks,
    goals,
    cornerFlags,
  }
}
