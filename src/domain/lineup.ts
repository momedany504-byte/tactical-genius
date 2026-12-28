import { clamp } from './coordinates.js'
import type { EntityId, NormalizedPoint } from './common.js'
import { MATCH_FORMAT_IDS } from './format.js'
import type { MatchFormatId } from './format.types.js'
import type { Formation } from './formation.js'
import { PLAYER_ATTRIBUTE_KEYS, PLAYER_POSITIONS, isValidShirtNumber } from './player.js'
import type { Player, PlayerAttributes, PlayerPosition } from './player.js'
import type { LineupSlot, TeamSetup } from './session.js'
import { isKitPatternId } from './squad.js'
import type { Squad, SquadFormatScope, TeamColors } from './squad.js'
import { createDefaultPlayerInstruction } from './tactics.js'

/**
 * Framework-free squad, player and lineup operations.
 *
 * Everything here is deterministic and JSON-safe so the UI and store can rely
 * on the same rules the tests cover. No fake players or auto-generated ratings
 * exist anywhere: only coach-entered data is validated or assigned.
 */

/** Lineup slots stay slightly inside the touchlines/goal lines so tokens remain visible. */
export const SLOT_MIN = 0.02
export const SLOT_MAX = 0.98

const MAX_PHOTO_URL_LENGTH = 600_000
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/* ------------------------------------------------------------------ */
/* Squad & player drafts + validation                                  */
/* ------------------------------------------------------------------ */

export interface SquadDraft {
  name: string
  shortName: string
  colors: TeamColors
  formatScope: SquadFormatScope
  notes: string
  teamPrinciples?: string
  photoUrl?: string | null
}

export interface SquadDraftErrors {
  name?: string
  shortName?: string
  colors?: string
  formatScope?: string
  notes?: string
  teamPrinciples?: string
  photoUrl?: string
}

export function validateSquadDraft(
  draft: SquadDraft,
  existingSquads: readonly Squad[],
  excludeSquadId?: EntityId,
): { valid: boolean; errors: SquadDraftErrors } {
  const errors: SquadDraftErrors = {}
  const name = draft.name.trim()
  if (!name) {
    errors.name = 'Squad name is required.'
  } else if (name.length > 60) {
    errors.name = 'Squad name must be 60 characters or fewer.'
  } else if (
    existingSquads.some(
      (squad) => squad.id !== excludeSquadId && squad.name.trim().toLowerCase() === name.toLowerCase(),
    )
  ) {
    errors.name = `A squad named "${name}" already exists.`
  }

  const shortName = draft.shortName.trim()
  if (shortName.length < 2 || shortName.length > 4) {
    errors.shortName = 'Short name must be 2–4 characters (e.g. HOM).'
  }

  const validColors =
    HEX_COLOR.test(draft.colors.primary) &&
    HEX_COLOR.test(draft.colors.secondary) &&
    HEX_COLOR.test(draft.colors.goalkeeper) &&
    (draft.colors.accent === undefined || draft.colors.accent === '' || HEX_COLOR.test(draft.colors.accent)) &&
    (draft.colors.pattern === undefined || isKitPatternId(draft.colors.pattern))
  if (!validColors) errors.colors = 'Kit colours must be 6-digit hex values.'

  const validScope =
    draft.formatScope === 'all' || (MATCH_FORMAT_IDS as readonly string[]).includes(draft.formatScope)
  if (!validScope) errors.formatScope = 'Choose a valid format scope.'

  if (draft.notes.length > 300) errors.notes = 'Notes must be 300 characters or fewer.'
  if ((draft.teamPrinciples?.length ?? 0) > 1000) errors.teamPrinciples = 'Team principles must be 1000 characters or fewer.'
  if (draft.photoUrl !== undefined && draft.photoUrl !== null &&
    (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(draft.photoUrl) || draft.photoUrl.length > 2_800_000)) {
    errors.photoUrl = 'Choose a compressed JPEG image no larger than 2 MB.'
  }

  return { valid: Object.keys(errors).length === 0, errors }
}

export interface PlayerDraft {
  fullName: string
  shirtNumber: number
  mainPosition: PlayerPosition
  secondaryPosition: PlayerPosition | null
  tacticalRole: string
  photoUrl: string | null
  attributes: PlayerAttributes
}

export interface PlayerDraftErrors {
  fullName?: string
  shirtNumber?: string
  mainPosition?: string
  secondaryPosition?: string
  tacticalRole?: string
  photoUrl?: string
  attributes?: string
}

export function validatePlayerDraft(
  draft: PlayerDraft,
  existingPlayers: readonly Player[],
  excludePlayerId?: EntityId,
): { valid: boolean; errors: PlayerDraftErrors } {
  const errors: PlayerDraftErrors = {}
  const fullName = draft.fullName.trim()
  if (!fullName) {
    errors.fullName = 'Player name is required.'
  } else if (fullName.length > 80) {
    errors.fullName = 'Player name must be 80 characters or fewer.'
  }

  if (!isValidShirtNumber(draft.shirtNumber)) {
    errors.shirtNumber = 'Shirt number must be a whole number from 1 to 99.'
  } else {
    const clash = existingPlayers.find(
      (player) => player.id !== excludePlayerId && player.shirtNumber === draft.shirtNumber,
    )
    if (clash) {
      errors.shirtNumber = `Shirt number ${draft.shirtNumber} is already used by ${clash.fullName}.`
    }
  }

  if (!(PLAYER_POSITIONS as readonly string[]).includes(draft.mainPosition)) {
    errors.mainPosition = 'Choose a valid main position.'
  }

  if (draft.secondaryPosition !== null) {
    if (!(PLAYER_POSITIONS as readonly string[]).includes(draft.secondaryPosition)) {
      errors.secondaryPosition = 'Choose a valid secondary position.'
    } else if (draft.secondaryPosition === draft.mainPosition) {
      errors.secondaryPosition = 'Secondary position must differ from the main position.'
    }
  }

  if (draft.tacticalRole.trim().length > 60) {
    errors.tacticalRole = 'Tactical role must be 60 characters or fewer.'
  }

  if (draft.photoUrl !== null) {
    const looksLikeImage =
      draft.photoUrl.startsWith('data:image/') || /^https?:\/\//i.test(draft.photoUrl)
    if (!looksLikeImage) {
      errors.photoUrl = 'Choose a supported JPEG, PNG or WebP image.'
    } else if (draft.photoUrl.length > MAX_PHOTO_URL_LENGTH) {
      errors.photoUrl = 'Photo is too large — use an image under 400 KB.'
    }
  }

  for (const [key, value] of Object.entries(draft.attributes)) {
    if (value === undefined) continue
    if (!(PLAYER_ATTRIBUTE_KEYS as readonly string[]).includes(key)) {
      errors.attributes = `Unknown attribute "${key}".`
      break
    }
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      errors.attributes = 'Attributes must be whole numbers between 0 and 100.'
      break
    }
  }

  return { valid: Object.keys(errors).length === 0, errors }
}

export function isSquadCompatibleWithFormat(squad: Squad, format: MatchFormatId): boolean {
  return squad.formatScope === 'all' || squad.formatScope === format
}

/** True when the same player id appears in this team's lineup or bench. */
export function teamUsesPlayer(team: TeamSetup, playerId: EntityId): boolean {
  return (
    team.lineup.some((slot) => slot.playerId === playerId) || team.benchPlayerIds.includes(playerId)
  )
}

/* ------------------------------------------------------------------ */
/* Position fit & automatic selection                                  */
/* ------------------------------------------------------------------ */

const POSITION_GROUPS: Record<PlayerPosition, readonly PlayerPosition[]> = {
  GK: ['GK'],
  LB: ['LB', 'LWB', 'LCB', 'LM', 'LW'],
  LCB: ['LCB', 'CB', 'RCB', 'LB', 'CDM'],
  CB: ['LCB', 'CB', 'RCB', 'CDM'],
  RCB: ['RCB', 'CB', 'LCB', 'RB', 'CDM'],
  RB: ['RB', 'RWB', 'RCB', 'RM', 'RW'],
  LWB: ['LWB', 'LB', 'LM', 'LW'],
  RWB: ['RWB', 'RB', 'RM', 'RW'],
  CDM: ['CDM', 'CM', 'CB', 'LCB', 'RCB'],
  CM: ['CM', 'CDM', 'CAM'],
  CAM: ['CAM', 'CM', 'CF', 'ST', 'LW', 'RW'],
  LM: ['LM', 'LW', 'LWB', 'LB', 'CM'],
  RM: ['RM', 'RW', 'RWB', 'RB', 'CM'],
  LW: ['LW', 'LM', 'ST', 'CF', 'CAM', 'LWB'],
  RW: ['RW', 'RM', 'ST', 'CF', 'CAM', 'RWB'],
  CF: ['CF', 'ST', 'CAM', 'LW', 'RW'],
  ST: ['ST', 'CF', 'CAM', 'LW', 'RW'],
}

/** Fits at or above this score may be auto-picked: exact, secondary or related role. */
export const MIN_AUTOMATIC_FIT = 55

/**
 * How well a player fits a slot: exact main position (100), secondary (85),
 * related role group (55), any other outfield role (12), and 0 when a
 * goalkeeper would have to play outfield or an outfield player would have to
 * go in goal. Auto-pick only uses fits of `MIN_AUTOMATIC_FIT` or better.
 */
export function positionFitScore(slotPosition: PlayerPosition, player: Player): number {
  if (slotPosition === 'GK') {
    if (player.mainPosition === 'GK') return 100
    if (player.secondaryPosition === 'GK') return 85
    return 0
  }
  if (player.mainPosition === 'GK') return 0

  if (player.mainPosition === slotPosition) return 100
  if (player.secondaryPosition === slotPosition) return 85
  const related = POSITION_GROUPS[slotPosition]
  if (related.includes(player.mainPosition) || (player.secondaryPosition && related.includes(player.secondaryPosition))) {
    return 55
  }
  return 12
}

/**
 * Picks one player per formation slot from the linked squad using a global
 * greedy assignment: the strongest slot↔player fits are locked in first, ties
 * broken by shirt number, name, then slot order. Only exact, secondary and
 * related-position fits are used, so specialists are never forced into
 * unsuitable roles (including outfield players in goal). Slots that cannot be
 * filled stay `null`; the caller reports how many players are short.
 */
export function pickLineupPlayers(
  formation: Pick<Formation, 'slots'>,
  squad: Squad | null,
): (EntityId | null)[] {
  const slots = formation.slots
  const result: (EntityId | null)[] = slots.map(() => null)
  if (!squad || squad.players.length === 0) return result

  const players = sortPlayersByNumber(squad.players)
  const pairs: { slotIndex: number; player: Player; score: number }[] = []
  slots.forEach((slot, slotIndex) => {
    for (const player of players) {
      const score = positionFitScore(slot.position, player)
      if (score >= MIN_AUTOMATIC_FIT) pairs.push({ slotIndex, player, score })
    }
  })
  pairs.sort(
    (a, b) =>
      b.score - a.score ||
      a.player.shirtNumber - b.player.shirtNumber ||
      a.player.fullName.localeCompare(b.player.fullName) ||
      a.slotIndex - b.slotIndex,
  )

  const takenPlayers = new Set<EntityId>()
  for (const pair of pairs) {
    if (result[pair.slotIndex] !== null || takenPlayers.has(pair.player.id)) continue
    result[pair.slotIndex] = pair.player.id
    takenPlayers.add(pair.player.id)
  }
  return result
}

export interface LineupSnapshot {
  lineup: LineupSlot[]
  benchPlayerIds: EntityId[]
  captainId: EntityId | null
  assignedCount: number
  missingCount: number
}

/** Deterministic slot id for a formation snapshot (unique within one team line). */
export function lineupSlotId(formationId: EntityId, slotKey: string): EntityId {
  return `lnp_${formationId}_${slotKey}`
}

/**
 * Builds a fresh lineup snapshot from a formation and an optional linked squad.
 * The snapshot is independent of later edits to the formation definition.
 */
export function buildLineupSnapshot(
  formation: Pick<Formation, 'id' | 'slots'>,
  squad: Squad | null,
  preferredCaptainId: EntityId | null = null,
): LineupSnapshot {
  const picked = pickLineupPlayers(formation, squad)
  const lineup: LineupSlot[] = formation.slots.map((slot, index) => ({
    id: lineupSlotId(formation.id, slot.key),
    key: slot.key,
    label: slot.label,
    position: slot.position,
    x: slot.x,
    y: slot.y,
    playerId: picked[index] ?? null,
    instruction: createDefaultPlayerInstruction(),
  }))

  const startedIds = new Set(
    lineup.map((slot) => slot.playerId).filter((id): id is EntityId => id !== null),
  )
  const benchPlayerIds = squad
    ? [...squad.players]
        .filter((player) => !startedIds.has(player.id))
        .sort((a, b) => a.shirtNumber - b.shirtNumber || a.fullName.localeCompare(b.fullName))
        .map((player) => player.id)
    : []

  const firstOutfield =
    lineup.find((slot) => slot.playerId !== null && slot.position !== 'GK')?.playerId ??
    lineup.find((slot) => slot.playerId !== null)?.playerId ??
    null
  const captainId =
    preferredCaptainId && startedIds.has(preferredCaptainId)
      ? preferredCaptainId
      : firstOutfield

  return {
    lineup,
    benchPlayerIds,
    captainId,
    assignedCount: startedIds.size,
    missingCount: Math.max(0, formation.slots.length - startedIds.size),
  }
}

/* ------------------------------------------------------------------ */
/* Team lineup transitions                                             */
/* ------------------------------------------------------------------ */

/** Sets new team-relative coordinates on one lineup slot, clamped inside the pitch. */
export function moveSlotInLineup(
  lineup: readonly LineupSlot[],
  slotId: EntityId,
  point: NormalizedPoint,
): LineupSlot[] {
  let changed = false
  const next = lineup.map((slot) => {
    if (slot.id !== slotId) return slot
    const x = Number(clamp(point.x, SLOT_MIN, SLOT_MAX).toFixed(4))
    const y = Number(clamp(point.y, SLOT_MIN, SLOT_MAX).toFixed(4))
    if (!Number.isFinite(x) || !Number.isFinite(y) || (slot.x === x && slot.y === y)) return slot
    changed = true
    return { ...slot, x, y }
  })
  return changed ? next : (lineup as LineupSlot[])
}

/** Swaps a starter (or empty slot) with a player from the bench. */
export function swapSlotWithBench(
  team: TeamSetup,
  slotId: EntityId,
  benchPlayerId: EntityId,
): TeamSetup {
  const slot = team.lineup.find((candidate) => candidate.id === slotId)
  if (!slot) throw new Error(`Lineup slot "${slotId}" was not found.`)
  if (!team.benchPlayerIds.includes(benchPlayerId)) {
    throw new Error(`Player "${benchPlayerId}" is not on the bench.`)
  }
  if (slot.playerId === benchPlayerId) return team

  const outgoing = slot.playerId
  const lineup = team.lineup.map((candidate) =>
    candidate.id === slotId ? { ...candidate, playerId: benchPlayerId } : candidate,
  )
  const bench = team.benchPlayerIds.filter((id) => id !== benchPlayerId)
  if (outgoing) bench.unshift(outgoing)

  const captainId =
    outgoing && team.captainId === outgoing ? benchPlayerId : team.captainId

  return { ...team, lineup, benchPlayerIds: bench, captainId }
}

/** Removes a starter back to the bench, leaving an empty slot in the lineup. */
export function vacateSlot(team: TeamSetup, slotId: EntityId): TeamSetup {
  const slot = team.lineup.find((candidate) => candidate.id === slotId)
  if (!slot) throw new Error(`Lineup slot "${slotId}" was not found.`)
  if (!slot.playerId) return team

  const outgoing = slot.playerId
  const lineup = team.lineup.map((candidate) =>
    candidate.id === slotId ? { ...candidate, playerId: null } : candidate,
  )
  const bench = [outgoing, ...team.benchPlayerIds.filter((id) => id !== outgoing)]
  const captainId = team.captainId === outgoing ? null : team.captainId
  return { ...team, lineup, benchPlayerIds: bench, captainId }
}

/** Sets or clears the captain, only allowing players currently in the starting lineup. */
export function setTeamCaptain(team: TeamSetup, playerId: EntityId | null): TeamSetup {
  if (playerId === null) {
    return team.captainId === null ? team : { ...team, captainId: null }
  }
  const inLineup = team.lineup.some((slot) => slot.playerId === playerId)
  if (!inLineup) throw new Error('The captain must be one of the starting lineup players.')
  return team.captainId === playerId ? team : { ...team, captainId: playerId }
}

/** Clears every reference to a removed player from a team (lineup, bench, armband). */
export function removePlayerFromTeam(team: TeamSetup, playerId: EntityId): TeamSetup {
  const used = teamUsesPlayer(team, playerId) || team.captainId === playerId
  if (!used) return team
  return {
    ...team,
    lineup: team.lineup.map((slot) =>
      slot.playerId === playerId ? { ...slot, playerId: null } : slot,
    ),
    benchPlayerIds: team.benchPlayerIds.filter((id) => id !== playerId),
    captainId: team.captainId === playerId ? null : team.captainId,
  }
}

/** Order of players by shirt number for stable display lists. */
export function sortPlayersByNumber(players: readonly Player[]): Player[] {
  return [...players].sort(
    (a, b) => a.shirtNumber - b.shirtNumber || a.fullName.localeCompare(b.fullName),
  )
}

/** Sums the lineup counts across both sides (used by UI summaries and tests). */
export function countAssignedPlayers(team: Pick<TeamSetup, 'lineup'>): number {
  return team.lineup.reduce((total, slot) => total + (slot.playerId ? 1 : 0), 0)
}
