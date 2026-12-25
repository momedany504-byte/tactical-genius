import { getPitchObjectScale } from '@/domain'
import type { MatchFormatId } from '@/domain'

/** Base simulation ball radius in metres before the format and user scale multipliers. */
export const BASE_BALL_RADIUS = 0.34
/** Inner and outer radii of the ground contact ring as ratios of the ball radius. */
export const BALL_RING_INNER_RATIO = 0.92
export const BALL_RING_OUTER_RATIO = 1.18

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
