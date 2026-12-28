import type { NormalizedPoint, NumericRange, TeamSide } from './common.js'
import type { PitchDimensions } from './pitch.js'

/** A point in physical pitch metres. `x` runs along the length, `y` across the width. */
export interface PitchMeterPoint {
  x: number
  y: number
}

/**
 * Coordinate conventions
 * ======================
 *
 * Global normalised pitch space (drawings, free ball positions, 3D anchors):
 *   x: 0 = left goal line → 1 = right goal line
 *   y: 0 = top touchline → 1 = bottom touchline
 *
 * Team-relative attacking space (formations, lineup slots):
 *   x: 0 = own goal line → 1 = opponent goal line
 *   y: 0 = team's left touchline → 1 = team's right touchline, facing the opponent goal
 *
 * Home always attacks left → right in global space; away always attacks right → left.
 * Converting the away team is therefore a 180° rotation (mirror both axes).
 */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1)
}

/** Keep a point inside the playable pitch. */
export function clampToPitch(point: NormalizedPoint): NormalizedPoint {
  return { x: clamp01(point.x), y: clamp01(point.y) }
}

/** Convert a team-relative attacking point to global pitch space. */
export function formationPointToGlobal(point: NormalizedPoint, side: TeamSide): NormalizedPoint {
  if (side === 'home') {
    return { x: point.x, y: point.y }
  }
  return { x: 1 - point.x, y: 1 - point.y }
}

/** Convert a global pitch point into team-relative attacking space. */
export function globalPointToFormation(point: NormalizedPoint, side: TeamSide): NormalizedPoint {
  if (side === 'home') {
    return { x: point.x, y: point.y }
  }
  return { x: 1 - point.x, y: 1 - point.y }
}

/** Scale a normalised pitch point into metres. Renderers map `y` onto their depth axis. */
export function normalizedToMeters(point: NormalizedPoint, dimensions: PitchDimensions): PitchMeterPoint {
  return {
    x: point.x * dimensions.length,
    y: point.y * dimensions.width,
  }
}

/** Convert metres back to normalised pitch space. */
export function metersToNormalized(point: PitchMeterPoint, dimensions: PitchDimensions): NormalizedPoint {
  return {
    x: point.x / dimensions.length,
    y: point.y / dimensions.width,
  }
}

/** Clamp a numeric value into an inclusive range. */
export function clampToRange(value: number, range: NumericRange): number {
  return clamp(value, range.min, range.max)
}

export function isWithinRange(value: number, range: NumericRange): boolean {
  return Number.isFinite(value) && value >= range.min && value <= range.max
}
