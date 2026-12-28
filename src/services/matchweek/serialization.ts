import type { Matchweek } from '@/domain'
import { validateMatchweek } from '@/services/persistence/validation'

/** Canonical JSON for copying/exporting one Matchweek without losing links/history metadata. */
export function serializeMatchweek(week: Matchweek): string {
  return JSON.stringify(validateMatchweek(week))
}

/** Strict round-trip reader used by tests and future Matchweek file import. */
export function deserializeMatchweek(text: string): Matchweek {
  if (text.length > 1_000_000) throw new Error('Matchweek JSON is too large.')
  return validateMatchweek(JSON.parse(text) as unknown)
}
