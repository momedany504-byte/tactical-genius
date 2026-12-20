import type { EntityId, ISODateString } from './common'
import type { MatchFormatId } from './format.types'
import type { Player } from './player'

/** Team kit colours used by the 3D studio and all tactical exports. */
export interface TeamColors {
  /** Outfield shirt colour. */
  primary: string
  /** Shorts / trim colour. */
  secondary: string
  /** Goalkeeper shirt colour. */
  goalkeeper: string
}

export const DEFAULT_HOME_COLORS: TeamColors = {
  primary: '#2FBF7A',
  secondary: '#0B1F16',
  goalkeeper: '#F2C14E',
}

export const DEFAULT_AWAY_COLORS: TeamColors = {
  primary: '#E8EDEA',
  secondary: '#101614',
  goalkeeper: '#7C9CF5',
}

export type SquadFormatScope = MatchFormatId | 'all'

/**
 * A reusable squad (team roster) profile.
 *
 * Squads are format-agnostic by default (`formatScope: 'all'`). Switching the
 * match format inside a session only changes which players are selected for the
 * active lineup; it never removes players from a saved squad.
 *
 * `players[i].teamId` must equal the squad's `id`.
 */
export interface Squad {
  id: EntityId
  name: string
  shortName: string
  colors: TeamColors
  formatScope: SquadFormatScope
  players: Player[]
  notes: string
  /** Optional coaching principles used as context for analysis requests. */
  teamPrinciples?: string
  /** Compressed JPEG data URL, stored with the local and synced workspace. */
  photoUrl?: string | null
  createdAt: ISODateString
  updatedAt: ISODateString
}
