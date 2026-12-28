import type { EntityId, ISODateString } from './common.js'
import type { MatchFormatId } from './format.types.js'
import type { PlayerPosition } from './player.js'

/**
 * One positional slot inside a formation.
 *
 * Coordinates are normalised to the team's attacking direction:
 * - `x`: 0 = own goal line, 1 = opponent goal line (progress up the pitch)
 * - `y`: 0 = left touchline, 1 = right touchline (from the team's attacking view)
 *
 * Use `formationPointToGlobal(point, side)` from `domain/coordinates.ts` to map
 * a slot into global pitch space (home attacks left → right, away right → left).
 */
export interface FormationSlot {
  /** Unique within the formation, e.g. `"gk"`, `"ldm"`, `"rw"`. */
  key: string
  /** Short pitch label, e.g. `"GK"`, `"LB"`, `"ST"`. */
  label: string
  position: PlayerPosition
  x: number
  y: number
}

/**
 * A formation is a list of normalised slots for one match format.
 * Built-in presets and coach-created custom formations share this exact shape,
 * so the formation engine never depends on a fixed list.
 */
export interface Formation {
  id: EntityId
  name: string
  format: MatchFormatId
  description: string
  slots: FormationSlot[]
  isBuiltIn: boolean
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface FormationValidationResult {
  valid: boolean
  errors: string[]
}

/**
 * Validates structural invariants for a formation: the right number of slots
 * for its format, unique keys, valid coordinates, and non-empty labels.
 */
export function validateFormation(formation: Formation, playersPerTeam: number): FormationValidationResult {
  const errors: string[] = []

  if (!formation.name.trim()) {
    errors.push('Formation name is required.')
  }

  if (formation.slots.length !== playersPerTeam) {
    errors.push(`Formation needs exactly ${playersPerTeam} slots for ${formation.format}; found ${formation.slots.length}.`)
  }

  const seenKeys = new Set<string>()
  for (const slot of formation.slots) {
    if (!slot.key.trim()) {
      errors.push('Every slot needs a non-empty key.')
    } else if (seenKeys.has(slot.key)) {
      errors.push(`Duplicate slot key "${slot.key}".`)
    }
    seenKeys.add(slot.key)

    if (!slot.label.trim()) {
      errors.push(`Slot "${slot.key || '(unnamed)'}" needs a label.`)
    }
    if (!Number.isFinite(slot.x) || slot.x < 0 || slot.x > 1) {
      errors.push(`Slot "${slot.key}" x must be between 0 and 1.`)
    }
    if (!Number.isFinite(slot.y) || slot.y < 0 || slot.y > 1) {
      errors.push(`Slot "${slot.key}" y must be between 0 and 1.`)
    }
  }

  return { valid: errors.length === 0, errors }
}
