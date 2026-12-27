import {
  formationPointToGlobal,
  globalPointToFormation,
  meterToWorld,
  metersToNormalized,
  normalizedToMeters,
  worldToMeter,
} from '@/domain'
import type {
  LineupSlot,
  MatchFormatId,
  NormalizedPoint,
  PitchDimensions,
  Player,
  PlayerLabelMode,
  PlayerPosition,
  TeamColors,
  TeamSide,
  WorldPoint,
} from '@/domain'

/**
 * Pure coordinate and presentation helpers for the 3D player tokens.
 *
 * Lineup slots live in team-relative normalised attacking space. The 3D scene
 * runs in pitch metres mapped onto Three.js world coordinates by the domain
 * helpers, so these functions are the single source of truth for both placing
 * tokens and turning a ground-plane drag back into slot coordinates.
 */

/** World half-width of the figure silhouette (shoulders and head) in metres. */
export const TOKEN_FIGURE_RADIUS = 0.45
/** Height of the figure geometry above the surface in metres. */
export const TOKEN_FIGURE_HEIGHT = 2.05
/** World height of the floating DOM label chip anchor. */
export const TOKEN_LABEL_HEIGHT = 2.85
/** Height of the invisible raycast cylinder so labels stay clickable. */
export const TOKEN_HIT_HEIGHT = 3.8
export const TOKEN_HIT_RADIUS = 1.5

/** Floating labels lift slightly when hovered or selected so nearby chips clear each other. */
export function tokenLabelHeight(elevated = false): number {
  return TOKEN_LABEL_HEIGHT + (elevated ? 0.3 : 0)
}

const DARK_INK = '#08130f'
const LIGHT_INK = '#f7fbf8'

/** Maps a team-relative lineup point to Three.js world space at an optional height. */
export function lineupPointToWorld(
  point: NormalizedPoint,
  side: TeamSide,
  dimensions: PitchDimensions,
  height = 0,
): WorldPoint {
  const globalPoint = formationPointToGlobal(point, side)
  const meters = normalizedToMeters(globalPoint, dimensions)
  return meterToWorld(meters, dimensions, height)
}

/** Inverse of `lineupPointToWorld`: a world-space ground point back to team-relative slot space. */
export function worldToLineupPoint(
  world: WorldPoint,
  side: TeamSide,
  dimensions: PitchDimensions,
): NormalizedPoint {
  const meters = worldToMeter(world, dimensions)
  const globalPoint = metersToNormalized(meters, dimensions)
  return globalPointToFormation(globalPoint, side)
}

/** Label text for a player token in the three supported label modes. */
export function playerTokenLabel(
  player: Pick<Player, 'fullName' | 'shirtNumber'>,
  mode: PlayerLabelMode,
): string {
  const name = player.fullName.trim()
  if (mode === 'number') return `#${player.shirtNumber}`
  if (mode === 'name') return name
  return `#${player.shirtNumber} ${name}`
}

function parseHex(hex: string): [number, number, number] | null {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex.trim())
  if (!match) return null
  const value = Number.parseInt(match[1]!, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function channelToLinear(channel: number): number {
  const sRGB = channel / 255
  return sRGB <= 0.04045 ? sRGB / 12.92 : Math.pow((sRGB + 0.055) / 1.055, 2.4)
}

/** Relative luminance (0 = black, 1 = white) of a `#rrggbb` colour. */
export function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex)
  if (!rgb) return 1
  const [r, g, b] = rgb
  return (
    0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b)
  )
}

/** Picks a readable chip text colour (dark or light ink) for any kit colour. */
export function getContrastText(hex: string): string {
  if (!parseHex(hex)) return LIGHT_INK
  return relativeLuminance(hex) > 0.36 ? DARK_INK : LIGHT_INK
}

export interface TokenKitColors {
  /** Shirt colour: the outfield kit primary or the goalkeeper kit. */
  shirt: string
  /** Shorts / base disc colour. */
  shorts: string
  /** True when the goalkeeper kit is worn (goalkeeper slot or goalkeeper player). */
  goalkeeperKit: boolean
}

/** Chooses the kit worn by a player in a given lineup slot. */
export function resolveTokenKit(
  colors: TeamColors,
  player: Pick<Player, 'mainPosition'>,
  slotPosition: PlayerPosition,
): TokenKitColors {
  const goalkeeperKit = slotPosition === 'GK' || player.mainPosition === 'GK'
  return {
    shirt: goalkeeperKit ? colors.goalkeeper : colors.primary,
    shorts: colors.secondary,
    goalkeeperKit,
  }
}

/** Small deterministic palette per format used for the behind-token accent shadow. */
export function tokenAccentForFormat(format: MatchFormatId): string {
  if (format === '5-a-side') return '#e8c468'
  if (format === '7-a-side') return '#bfe8cf'
  return '#f3f8f4'
}

/**
 * Lineup slots that may render a player token during simulation playback.
 * Only slots with an assigned player AND a position in the supplied frame are
 * included — empty slots and default formation positions never fall back in.
 * Without simulation positions this returns every assigned slot for editing.
 */
export function visibleTokenSlotIds(
  side: TeamSide,
  lineup: readonly Pick<LineupSlot, 'id' | 'playerId'>[],
  simulationPositions?: Readonly<Record<string, { x: number; y: number }>>,
): Set<string> {
  return new Set(
    lineup
      .filter((slot) => Boolean(slot.playerId))
      .filter((slot) => !simulationPositions || Boolean(simulationPositions[`${side}:${slot.id}`]))
      .map((slot) => slot.id),
  )
}
