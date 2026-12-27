import { getPitchObjectScale } from '@/domain'
import type { MatchFormatId } from '@/domain'

/** Base simulation ball radius in metres before the format and user scale multipliers. */
export const BASE_BALL_RADIUS = 0.34
/** Inner and outer radii of the legacy ground ring as ratios of the ball radius. */
export const BALL_RING_INNER_RATIO = 0.92
export const BALL_RING_OUTER_RATIO = 1.18
/** Diameter of the filled contact shadow at rest, as a ratio of the ball radius. */
export const BALL_CONTACT_SHADOW_DIAMETER_RATIO = 2.7
/** Peak opacity of the filled contact shadow while the ball rests on the pitch. */
export const BALL_CONTACT_SHADOW_OPACITY = 0.48

export interface BallVisualGeometry {
  /** Sphere radius in metres. */
  radius: number
  /** Sphere center height above the pitch plane; equal to the radius so the ball rests on the grass. */
  centerY: number
  /** Height of the contact ring above the pitch plane to avoid z-fighting. */
  groundY: number
  /** Contact ring inner radius in metres. */
  ringInnerRadius: number
  /** Contact ring outer radius in metres. */
  ringOuterRadius: number
}

export interface BallContactShadow {
  /** Plane diameter in metres; grows as the ball lifts away from the pitch. */
  diameter: number
  /** Peak opacity of the soft radial gradient; fades out as the ball lifts. */
  opacity: number
  /** Normalised elevation above rest, 0 (grounded) → 1 (fully airborne). */
  elevationRatio: number
}

/** Shared size and ground-contact geometry for live preview, studio and playback balls. */
export function ballVisualGeometry(format: MatchFormatId, ballScale = 1): BallVisualGeometry {
  const multiplier = Number.isFinite(ballScale) && ballScale > 0 ? ballScale : 1
  const radius = BASE_BALL_RADIUS * getPitchObjectScale(format).ball * multiplier
  return {
    radius,
    centerY: radius,
    groundY: 0.03,
    ringInnerRadius: radius * BALL_RING_INNER_RATIO,
    ringOuterRadius: radius * BALL_RING_OUTER_RATIO,
  }
}

export interface ExtraBallVisualGeometry {
  /** Radius after the parent equipment group scale has been applied to the shared FootballBall. */
  localRadius: number
  /** Contact-shadow height in the parent equipment group's local space. */
  localGroundY: number
  /** Shared world-space radius; equal to the primary match ball at the same scale. */
  worldRadius: number
}

/**
 * Extra balls share the exact FootballBall component with the primary ball.
 * They live inside the pitch-scaled equipment group, so their local radius is
 * the primary ball's world radius divided by that group scale.
 */
export function extraBallVisualGeometry(format: MatchFormatId, ballScale: number, equipmentScale: number): ExtraBallVisualGeometry {
  const world = ballVisualGeometry(format, ballScale)
  const scale = Number.isFinite(equipmentScale) && equipmentScale > 0 ? equipmentScale : 1
  return {
    localRadius: world.radius / scale,
    localGroundY: world.groundY / scale,
    worldRadius: world.radius,
  }
}

/**
 * Filled contact shadow geometry for a ball at the given elevation above the
 * pitch. At rest the shadow sits tightly under the ball; as the ball rises the
 * shadow spreads, grows softer through its radial gradient and fades away.
 * Scaling the ball radius (format or slider) scales the shadow with it.
 */
export function ballContactShadow(radius: number, elevation = 0): BallContactShadow {
  const safeRadius = Number.isFinite(radius) ? Math.max(0, radius) : 0
  const safeElevation = Number.isFinite(elevation) ? Math.max(0, elevation) : 0
  const elevationRatio =
    safeRadius > 0 ? Math.min(1, safeElevation / (safeRadius * 3)) : 0
  return {
    diameter:
      safeRadius * BALL_CONTACT_SHADOW_DIAMETER_RATIO * (1 + elevationRatio * 1.35),
    opacity: BALL_CONTACT_SHADOW_OPACITY * Math.pow(1 - elevationRatio, 1.6),
    elevationRatio,
  }
}
