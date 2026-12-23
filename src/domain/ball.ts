import type { NormalizedPoint, TeamSide } from './common'
import type { PitchDimensions } from './pitch'

/** Global normalized ball position (x: 0 left goal line → 1 right goal line, y: top → bottom touchline). */
export interface BallState {
  x: number
  y: number
  /** Assigned player id (or slot fallback) the ball is currently snapped to. Omitted when free. */
  attachedPlayerId?: string | null
}

export interface BallSnapCandidate {
  id: string
  side: TeamSide
  x: number
  y: number
}

/** The ball sits just ahead of the attached player's feet in their attacking direction. */
export const BALL_FOOT_FORWARD_OFFSET_METERS = 0.65

export function clampBallPoint(point: NormalizedPoint): NormalizedPoint {
  return {
    x: Number.isFinite(point.x) ? Math.min(1, Math.max(0, point.x)) : 0.5,
    y: Number.isFinite(point.y) ? Math.min(1, Math.max(0, point.y)) : 0.5,
  }
}

export function ballDistanceMeters(a: NormalizedPoint, b: NormalizedPoint, dimensions: PitchDimensions): number {
  const dx = (a.x - b.x) * dimensions.length
  const dy = (a.y - b.y) * dimensions.width
  return Math.hypot(dx, dy)
}

/** Ball foot position for a player at `position` (global normalized coordinates). */
export function attachedBallPoint(position: NormalizedPoint, side: TeamSide, dimensions: PitchDimensions): NormalizedPoint {
  const forward = side === 'home' ? 1 : -1
  return clampBallPoint({
    x: position.x + (forward * BALL_FOOT_FORWARD_OFFSET_METERS) / dimensions.length,
    y: position.y,
  })
}

/** Returns the live ball location, following the attached player's current position when snapped. */
export function resolveBallPosition(
  ball: BallState | undefined,
  candidates: readonly BallSnapCandidate[],
  dimensions: PitchDimensions,
): NormalizedPoint {
  if (!ball) return { x: 0.5, y: 0.5 }
  if (ball.attachedPlayerId) {
    const attached = candidates.find((candidate) => candidate.id === ball.attachedPlayerId)
    if (attached) return attachedBallPoint(attached, attached.side, dimensions)
  }
  return clampBallPoint({ x: ball.x, y: ball.y })
}

export interface BallSnapResult {
  ball: BallState
  snappedTo: string | null
  distanceMeters: number | null
}

/**
 * Snaps a dragged ball to the nearest player's foot when inside `radiusMeters`.
 * Outside the radius (or when disabled) the ball stays at the pointer with no attachment.
 */
export function snapBallToNearestPlayer(
  point: NormalizedPoint,
  candidates: readonly BallSnapCandidate[],
  dimensions: PitchDimensions,
  radiusMeters: number,
  enabled = true,
): BallSnapResult {
  const clamped = clampBallPoint(point)
  let nearest: BallSnapCandidate | null = null
  let nearestDistance: number | null = null
  for (const candidate of candidates) {
    const distance = ballDistanceMeters(clamped, candidate, dimensions)
    if (nearestDistance === null || distance < nearestDistance) {
      nearest = candidate
      nearestDistance = distance
    }
  }
  if (enabled && nearest && nearestDistance !== null && nearestDistance <= radiusMeters) {
    const foot = attachedBallPoint(nearest, nearest.side, dimensions)
    return { ball: { x: foot.x, y: foot.y, attachedPlayerId: nearest.id }, snappedTo: nearest.id, distanceMeters: nearestDistance }
  }
  return { ball: { x: clamped.x, y: clamped.y }, snappedTo: null, distanceMeters: nearestDistance }
}
