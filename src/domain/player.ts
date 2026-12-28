import type { EntityId } from './common.js'

/** Canonical position codes used by formation slots, lineups, and player profiles. */
export const PLAYER_POSITIONS = [
  'GK',
  'LB',
  'LCB',
  'CB',
  'RCB',
  'RB',
  'LWB',
  'RWB',
  'CDM',
  'CM',
  'CAM',
  'LM',
  'RM',
  'LW',
  'RW',
  'CF',
  'ST',
] as const

export type PlayerPosition = (typeof PLAYER_POSITIONS)[number]

export const PLAYER_POSITION_LABELS: Record<PlayerPosition, string> = {
  GK: 'Goalkeeper',
  LB: 'Left Back',
  LCB: 'Left Centre Back',
  CB: 'Centre Back',
  RCB: 'Right Centre Back',
  RB: 'Right Back',
  LWB: 'Left Wing-Back',
  RWB: 'Right Wing-Back',
  CDM: 'Defensive Midfielder',
  CM: 'Central Midfielder',
  CAM: 'Attacking Midfielder',
  LM: 'Left Midfielder',
  RM: 'Right Midfielder',
  LW: 'Left Winger',
  RW: 'Right Winger',
  CF: 'Centre Forward',
  ST: 'Striker',
}

/** Optional, coach-entered player attributes on a 0–100 scale. Never auto-generated. */
export const PLAYER_ATTRIBUTE_KEYS = [
  'pace',
  'passing',
  'shooting',
  'dribbling',
  'defending',
  'physical',
  'goalkeeping',
] as const

export type PlayerAttributeKey = (typeof PLAYER_ATTRIBUTE_KEYS)[number]

export type PlayerAttributes = Partial<Record<PlayerAttributeKey, number>>

/** How player labels are rendered on the pitch in the 3D studio. */
export const PLAYER_LABEL_MODES = ['number', 'name', 'name-and-number'] as const

export type PlayerLabelMode = (typeof PLAYER_LABEL_MODES)[number]

export const PLAYER_LABEL_MODE_LABELS: Record<PlayerLabelMode, string> = {
  number: 'Number only',
  name: 'Name only',
  'name-and-number': 'Name and number',
}

export interface Player {
  id: EntityId
  /**
   * Team assignment. References the reusable `Squad` profile the player belongs
   * to, or `null` when the player is currently unassigned.
   */
  teamId: EntityId | null
  fullName: string
  shirtNumber: number
  mainPosition: PlayerPosition
  secondaryPosition: PlayerPosition | null
  /** Free-form tactical role, e.g. "Inverted Full-Back" or "Deep-Lying Playmaker". */
  tacticalRole: string
  /** Optional profile image URL or data URL. */
  photoUrl: string | null
  /** Optional manually entered attributes. Empty object when none are set. */
  attributes: PlayerAttributes
}

export const MIN_SHIRT_NUMBER = 1
export const MAX_SHIRT_NUMBER = 99

/** Maximum number of substitutes allowed in a match-day squad, by format (not enforced on reusable squads). */
export const TYPICAL_SQUAD_SIZE = {
  '11-a-side': 18,
  '7-a-side': 12,
  '5-a-side': 10,
} as const

export function isValidShirtNumber(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_SHIRT_NUMBER && value <= MAX_SHIRT_NUMBER
}

export function isPlayerPosition(value: unknown): value is PlayerPosition {
  return typeof value === 'string' && (PLAYER_POSITIONS as readonly string[]).includes(value)
}
