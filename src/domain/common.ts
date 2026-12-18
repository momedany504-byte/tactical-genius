/**
 * Shared primitive types used across the Tactical Genius domain layer.
 *
 * The domain layer is intentionally framework-free: it must never import React,
 * Three.js, Zustand, or any browser-only API. Every tactical project is plain,
 * serialisable JSON built from these types.
 */

/** Opaque identifier for a persisted entity (players, formations, sessions...). */
export type EntityId = string

/** ISO-8601 timestamp, e.g. `2026-12-17T10:30:00.000Z`. */
export type ISODateString = string

/** The two teams on the pitch. `home` always defends the left goal in global space. */
export type TeamSide = 'home' | 'away'

/**
 * A point in normalised pitch space.
 *
 * - `x`: 0 = left goal line, 1 = right goal line (global pitch space)
 * - `y`: 0 = top touchline, 1 = bottom touchline (global pitch space)
 *
 * Formation and lineup coordinates use a team-relative variant of this space;
 * see `domain/coordinates.ts` for the mapping rules.
 */
export interface NormalizedPoint {
  x: number
  y: number
}

export interface NumericRange {
  min: number
  max: number
}

/** Returns the opposing side for a given team. */
export function oppositeSide(side: TeamSide): TeamSide {
  return side === 'home' ? 'away' : 'home'
}
