import type { EntityId, ISODateString } from './common.js'
import type { MatchFormatId } from './format.types.js'
import type { Player } from './player.js'

/** Shirt pattern presets shared by 3D jerseys, disc tokens and exports. */
export const KIT_PATTERN_IDS = [
  'solid',
  'vertical-stripes',
  'horizontal-hoops',
  'halves',
  'diagonal-sash',
  'contrast-sleeves',
  'chevron',
  'checkered',
] as const

export type KitPatternId = (typeof KIT_PATTERN_IDS)[number]

export const KIT_PATTERNS: readonly { id: KitPatternId; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'vertical-stripes', label: 'Vertical Stripes' },
  { id: 'horizontal-hoops', label: 'Horizontal Hoops' },
  { id: 'halves', label: 'Split Halves' },
  { id: 'diagonal-sash', label: 'Diagonal Sash' },
  { id: 'contrast-sleeves', label: 'Collar / Sleeves trim' },
  { id: 'chevron', label: 'Chevron / V-band' },
  { id: 'checkered', label: 'Checkered' },
]

export function isKitPatternId(value: unknown): value is KitPatternId {
  return typeof value === 'string' && (KIT_PATTERN_IDS as readonly string[]).includes(value)
}

/** Team kit colours used by the 3D studio and all tactical exports. */
export interface TeamColors {
  /** Outfield shirt colour. */
  primary: string
  /** Shorts / trim colour. */
  secondary: string
  /** Goalkeeper shirt colour. */
  goalkeeper: string
  /** Optional pattern accent colour (falls back to `secondary` when omitted). */
  accent?: string
  /** Optional shirt pattern (defaults to solid when omitted). */
  pattern?: KitPatternId
}

/** Pattern used for rendering, defaulting legacy kits to solid. */
export function kitPatternOf(colors: Pick<TeamColors, 'pattern'>): KitPatternId {
  return isKitPatternId(colors.pattern) ? colors.pattern : 'solid'
}

/** Accent colour paired with the kit pattern; defaults to the shorts/trim colour. */
export function kitAccentOf(colors: Pick<TeamColors, 'accent' | 'secondary'>): string {
  return colors.accent && /^#[0-9a-f]{6}$/i.test(colors.accent) ? colors.accent : colors.secondary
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
