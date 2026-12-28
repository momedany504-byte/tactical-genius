import type { NormalizedPoint, TeamSide } from './common.js'
import type { PitchDimensions } from './pitch.js'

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
  /**
   * Pointer-to-foot distance captured when the ball attached to its current
   * player. The caller keeps it for the gesture so a fresh snap entered at the
   * edge of the radius is not detached by the small pull threshold immediately.
   */
  anchorDistanceMeters: number | null
}

export interface BallSnapOptions {
  /** Player the ball is attached to when this drag update arrives. */
  attachedPlayerId?: string | null
  /** Players that detached during this drag gesture and must not re-snap. */
  suppressedPlayerIds?: readonly string[]
  /** Distance from the attached foot beyond which the ball immediately detaches. */
  detachThresholdMeters?: number
  /** Pointer-to-foot distance recorded when the current attachment was created. */
  attachedAnchorDistanceMeters?: number
}

/**
 * Snaps a dragged ball to the nearest player's foot when inside `radiusMeters`.
 * Outside the radius (or when disabled) the ball stays at the pointer with no attachment.
 * When an attached ball is pulled farther than `detachThresholdMeters` from its
 * player's foot, that player is excluded for this update; the caller keeps a
 * gesture-scoped suppression list so the same player cannot immediately re-snap.
 */
export function snapBallToNearestPlayer(
  point: NormalizedPoint,
  candidates: readonly BallSnapCandidate[],
  dimensions: PitchDimensions,
  radiusMeters: number,
  enabled = true,
  options: BallSnapOptions = {},
): BallSnapResult {
  const clamped = clampBallPoint(point)
  const suppressed = new Set(options.suppressedPlayerIds ?? [])
  const attachedAnchor = Math.max(0, options.attachedAnchorDistanceMeters ?? 0)

  const nearestEligible = (excludedId?: string): { candidate: BallSnapCandidate; distance: number } | null => {
    let nearest: BallSnapCandidate | null = null
    let nearestDistance: number | null = null
    for (const candidate of candidates) {
      if (suppressed.has(candidate.id) || candidate.id === excludedId) continue
      const distance = ballDistanceMeters(clamped, candidate, dimensions)
      if (nearestDistance === null || distance < nearestDistance) {
        nearest = candidate
        nearestDistance = distance
      }
    }
    return nearest && nearestDistance !== null ? { candidate: nearest, distance: nearestDistance } : null
  }

  const nearest = nearestEligible()
  if (!enabled) {
    return { ball: { x: clamped.x, y: clamped.y }, snappedTo: null, distanceMeters: nearest?.distance ?? null, anchorDistanceMeters: null }
  }

  const attachedId = options.attachedPlayerId ?? null
  const attached = attachedId ? candidates.find((candidate) => candidate.id === attachedId) ?? null : null

  // The ball currently sits at the attached player's foot. Once the pointer is
  // pulled more than the small detach threshold from that foot, stop treating
  // that player as a candidate for this update (even though the pointer is
  // still well inside the normal snap radius).
  if (attached && nearest?.candidate.id === attached.id && options.detachThresholdMeters !== undefined) {
    const foot = attachedBallPoint(attached, attached.side, dimensions)
    const distanceFromFoot = ballDistanceMeters(clamped, foot, dimensions)
    if (distanceFromFoot > attachedAnchor + options.detachThresholdMeters) {
      const alternative = nearestEligible(attached.id)
      if (alternative && alternative.distance <= radiusMeters) {
        const alternativeFoot = attachedBallPoint(alternative.candidate, alternative.candidate.side, dimensions)
        return {
          ball: { x: alternativeFoot.x, y: alternativeFoot.y, attachedPlayerId: alternative.candidate.id },
          snappedTo: alternative.candidate.id,
          distanceMeters: alternative.distance,
          anchorDistanceMeters: ballDistanceMeters(clamped, alternativeFoot, dimensions),
        }
      }
      return { ball: { x: clamped.x, y: clamped.y }, snappedTo: null, distanceMeters: nearest?.distance ?? null, anchorDistanceMeters: null }
    }
  }

  if (nearest && nearest.distance <= radiusMeters) {
    const foot = attachedBallPoint(nearest.candidate, nearest.candidate.side, dimensions)
    return {
      ball: { x: foot.x, y: foot.y, attachedPlayerId: nearest.candidate.id },
      snappedTo: nearest.candidate.id,
      distanceMeters: nearest.distance,
      anchorDistanceMeters: nearest.candidate.id === attachedId
        ? attachedAnchor
        : ballDistanceMeters(clamped, foot, dimensions),
    }
  }
  return { ball: { x: clamped.x, y: clamped.y }, snappedTo: null, distanceMeters: nearest?.distance ?? null, anchorDistanceMeters: null }
}
