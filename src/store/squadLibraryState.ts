import {
  MATCH_FORMAT_IDS,
  PLAYER_ATTRIBUTE_KEYS,
  removePlayerFromTeam,
  validatePlayerDraft,
  validateSquadDraft,
} from '@/domain'
import type {
  EntityId,
  ISODateString,
  Player,
  PlayerAttributes,
  Squad,
  SquadFormatScope,
  TeamColors,
  TeamSetup,
} from '@/domain'
import { nowIso } from '@/lib/id'
import { normalizeSelectedSlot } from './studioState'
import type { StudioState } from './studioState'
import { createDefaultTeamSetup, sortBenchIds, withBenchPlayer } from './studioTeamSetup'

/**
 * Pure squad & player library transitions (Phase 3). Every function returns
 * the previous state object unchanged when validation fails or nothing
 * changes, so callers can rely on reference equality for no-ops.
 */

export interface SquadDraft {
  name: string
  shortName: string
  colors: TeamColors
  formatScope: SquadFormatScope
  notes: string
  teamPrinciples?: string
  photoUrl?: string | null
}

export interface PlayerDraft {
  fullName: string
  shirtNumber: number
  mainPosition: Player['mainPosition']
  secondaryPosition: Player['secondaryPosition']
  tacticalRole: string
  photoUrl: string | null
  attributes: PlayerAttributes
}

export function squadToDraft(squad: Squad): SquadDraft {
  return {
    name: squad.name,
    shortName: squad.shortName,
    colors: { ...squad.colors },
    formatScope: squad.formatScope,
    notes: squad.notes,
    teamPrinciples: squad.teamPrinciples ?? '',
    photoUrl: squad.photoUrl ?? null,
  }
}

export function playerToDraft(player: Player): PlayerDraft {
  return {
    fullName: player.fullName,
    shirtNumber: player.shirtNumber,
    mainPosition: player.mainPosition,
    secondaryPosition: player.secondaryPosition,
    tacticalRole: player.tacticalRole,
    photoUrl: player.photoUrl,
    attributes: { ...player.attributes },
  }
}

/** Copies only defined, validated attribute numbers (empty entries stay unset). */
export function cleanAttributes(attributes: PlayerAttributes): PlayerAttributes {
  const clean: PlayerAttributes = {}
  for (const key of PLAYER_ATTRIBUTE_KEYS) {
    const value = attributes[key]
    if (typeof value === 'number' && Number.isFinite(value)) clean[key] = value
  }
  return clean
}

export function squadFromDraft(
  id: EntityId,
  draft: SquadDraft,
  now: ISODateString,
  players: Player[] = [],
): Squad {
  return {
    id,
    name: draft.name.trim(),
    shortName: draft.shortName.trim().toUpperCase(),
    colors: { ...draft.colors },
    formatScope: draft.formatScope,
    players,
    notes: draft.notes.trim(),
    teamPrinciples: draft.teamPrinciples?.trim() ?? '',
    photoUrl: draft.photoUrl ?? null,
    createdAt: now,
    updatedAt: now,
  }
}

export function playerFromDraft(id: EntityId, squadId: EntityId, draft: PlayerDraft): Player {
  return {
    id,
    teamId: squadId,
    fullName: draft.fullName.trim(),
    shirtNumber: draft.shirtNumber,
    mainPosition: draft.mainPosition,
    secondaryPosition: draft.secondaryPosition,
    tacticalRole: draft.tacticalRole.trim(),
    photoUrl: draft.photoUrl,
    attributes: cleanAttributes(draft.attributes),
  }
}

/** Applies `transform` to every team linked to `squadId` in every created workspace. */
function mapLinkedTeams(
  state: StudioState,
  squadId: EntityId,
  transform: (team: TeamSetup, side: 'home' | 'away') => TeamSetup,
  now: ISODateString,
): StudioState {
  let changed = false
  let comparisonChanged = false
  const workspaces = { ...state.session.workspaces }
  const comparisons = state.session.comparisons ? { ...state.session.comparisons } : undefined
  for (const format of MATCH_FORMAT_IDS) {
    const workspace = workspaces[format]
    if (!workspace) continue
    const home =
      workspace.home.squadId === squadId ? transform(workspace.home, 'home') : workspace.home
    const away =
      workspace.away.squadId === squadId ? transform(workspace.away, 'away') : workspace.away
    if (home !== workspace.home || away !== workspace.away) {
      workspaces[format] = { ...workspace, home, away }
      changed = true
    }
  }
  if (comparisons) {
    for (const format of MATCH_FORMAT_IDS) {
      const comparison = comparisons[format]
      if (!comparison) continue
      const workspace = comparison.planB
      const home = workspace.home.squadId === squadId ? transform(workspace.home, 'home') : workspace.home
      const away = workspace.away.squadId === squadId ? transform(workspace.away, 'away') : workspace.away
      if (home !== workspace.home || away !== workspace.away) {
        comparisons[format] = { ...comparison, planB: { ...workspace, home, away } }
        comparisonChanged = true
      }
    }
  }
  if (!changed && !comparisonChanged) return state
  return { ...state, session: { ...state.session, workspaces, ...(comparisonChanged ? { comparisons } : {}), updatedAt: now } }
}

export function addSquad(
  state: StudioState,
  squad: Squad,
  now: ISODateString = nowIso(),
): StudioState {
  if (state.squads.some((existing) => existing.id === squad.id)) return state
  const validation = validateSquadDraft(squadToDraft(squad), state.squads)
  if (!validation.valid) return state
  const clean: Squad = {
    ...squad,
    name: squad.name.trim(),
    shortName: squad.shortName.trim().toUpperCase(),
    colors: { ...squad.colors },
    players: squad.players.map((player) => ({
      ...player,
      teamId: squad.id,
      attributes: { ...player.attributes },
    })),
    notes: squad.notes.trim(),
    teamPrinciples: squad.teamPrinciples?.trim() ?? '',
    photoUrl: squad.photoUrl ?? null,
    updatedAt: now,
  }
  return { ...state, squads: [...state.squads, clean] }
}

/** Updates a squad profile and syncs name, short name and colours to linked teams. */
export function updateSquad(
  state: StudioState,
  squadId: EntityId,
  draft: SquadDraft,
  now: ISODateString = nowIso(),
): StudioState {
  const existing = state.squads.find((squad) => squad.id === squadId)
  if (!existing) return state
  const validation = validateSquadDraft(draft, state.squads, squadId)
  if (!validation.valid) return state
  const updated: Squad = {
    ...existing,
    name: draft.name.trim(),
    shortName: draft.shortName.trim().toUpperCase(),
    colors: { ...draft.colors },
    formatScope: draft.formatScope,
    notes: draft.notes.trim(),
    teamPrinciples: draft.teamPrinciples?.trim() ?? '',
    photoUrl: draft.photoUrl === undefined ? existing.photoUrl ?? null : draft.photoUrl,
    updatedAt: now,
  }
  const withSquad: StudioState = {
    ...state,
    squads: state.squads.map((squad) => (squad.id === squadId ? updated : squad)),
  }
  return mapLinkedTeams(
    withSquad,
    squadId,
    (team) => ({
      ...team,
      name: updated.name,
      shortName: updated.shortName,
      colors: { ...updated.colors },
    }),
    now,
  )
}

/** Deletes a squad and detaches every team that was linked to it. */
export function deleteSquad(
  state: StudioState,
  squadId: EntityId,
  now: ISODateString = nowIso(),
): StudioState {
  if (!state.squads.some((squad) => squad.id === squadId)) return state
  const squads = state.squads.filter((squad) => squad.id !== squadId)
  let changed = false
  let comparisonChanged = false
  const workspaces = { ...state.session.workspaces }
  const comparisons = state.session.comparisons ? { ...state.session.comparisons } : undefined
  for (const format of MATCH_FORMAT_IDS) {
    const workspace = workspaces[format]
    if (!workspace) continue
    const home = workspace.home.squadId === squadId ? createDefaultTeamSetup('home') : workspace.home
    const away = workspace.away.squadId === squadId ? createDefaultTeamSetup('away') : workspace.away
    if (home !== workspace.home || away !== workspace.away) {
      workspaces[format] = { ...workspace, home, away }
      changed = true
    }
  }
  if (comparisons) {
    for (const format of MATCH_FORMAT_IDS) {
      const comparison = comparisons[format]
      if (!comparison) continue
      const workspace = comparison.planB
      const home = workspace.home.squadId === squadId ? createDefaultTeamSetup('home') : workspace.home
      const away = workspace.away.squadId === squadId ? createDefaultTeamSetup('away') : workspace.away
      if (home !== workspace.home || away !== workspace.away) {
        comparisons[format] = { ...comparison, planB: { ...workspace, home, away } }
        comparisonChanged = true
      }
    }
  }
  const session = changed
    ? { ...state.session, workspaces, ...(comparisonChanged ? { comparisons } : {}), updatedAt: now }
    : comparisonChanged ? { ...state.session, comparisons, updatedAt: now }
    : state.session
  return normalizeSelectedSlot({ ...state, squads, session })
}

/** Adds a player to a squad and places them on the bench of linked teams. */
export function addPlayer(
  state: StudioState,
  squadId: EntityId,
  player: Player,
  now: ISODateString = nowIso(),
): StudioState {
  const squad = state.squads.find((candidate) => candidate.id === squadId)
  if (!squad) return state
  if (player.teamId !== squadId) return state
  if (state.squads.some((candidate) => candidate.players.some((p) => p.id === player.id))) {
    return state
  }
  const clean = playerFromDraft(player.id, squadId, playerToDraft(player))
  if (!validatePlayerDraft(playerToDraft(clean), squad.players).valid) return state

  const updatedSquad: Squad = { ...squad, players: [...squad.players, clean], updatedAt: now }
  const withSquad: StudioState = {
    ...state,
    squads: state.squads.map((candidate) => (candidate.id === squadId ? updatedSquad : candidate)),
  }
  return mapLinkedTeams(
    withSquad,
    squadId,
    (team) => withBenchPlayer(team, updatedSquad, clean.id),
    now,
  )
}

/** Updates a player profile; lineup and bench references stay intact, bench order re-sorts. */
export function updatePlayer(
  state: StudioState,
  squadId: EntityId,
  playerId: EntityId,
  draft: PlayerDraft,
  now: ISODateString = nowIso(),
): StudioState {
  const squad = state.squads.find((candidate) => candidate.id === squadId)
  if (!squad) return state
  const existing = squad.players.find((player) => player.id === playerId)
  if (!existing) return state
  if (!validatePlayerDraft(draft, squad.players, playerId).valid) return state

  const clean = playerFromDraft(playerId, squadId, draft)
  if (
    clean.fullName === existing.fullName &&
    clean.shirtNumber === existing.shirtNumber &&
    clean.mainPosition === existing.mainPosition &&
    clean.secondaryPosition === existing.secondaryPosition &&
    clean.tacticalRole === existing.tacticalRole &&
    clean.photoUrl === existing.photoUrl &&
    PLAYER_ATTRIBUTE_KEYS.every((key) => clean.attributes[key] === existing.attributes[key])
  ) {
    return state
  }
  const updatedSquad: Squad = {
    ...squad,
    players: squad.players.map((player) => (player.id === playerId ? clean : player)),
    updatedAt: now,
  }
  const withSquad: StudioState = {
    ...state,
    squads: state.squads.map((candidate) => (candidate.id === squadId ? updatedSquad : candidate)),
  }
  return mapLinkedTeams(
    withSquad,
    squadId,
    (team) => ({ ...team, benchPlayerIds: sortBenchIds(team.benchPlayerIds, updatedSquad) }),
    now,
  )
}

/**
 * Moves a player to another squad, keeping their shirt number and details.
 * Fails (returns the same state) when the target squad already uses that
 * shirt number. Lineup references in the old squad's teams are cleared and
 * the player joins the new squad's linked benches.
 */
export function movePlayerToSquad(
  state: StudioState,
  playerId: EntityId,
  fromSquadId: EntityId,
  toSquadId: EntityId,
  now: ISODateString = nowIso(),
): StudioState {
  if (fromSquadId === toSquadId) return state
  const from = state.squads.find((squad) => squad.id === fromSquadId)
  const to = state.squads.find((squad) => squad.id === toSquadId)
  if (!from || !to) return state
  const player = from.players.find((candidate) => candidate.id === playerId)
  if (!player) return state
  if (to.players.some((candidate) => candidate.shirtNumber === player.shirtNumber)) return state
  if (state.squads.some((squad) => squad.id !== fromSquadId && squad.players.some((p) => p.id === playerId))) {
    return state
  }

  const moved: Player = { ...player, teamId: toSquadId, attributes: { ...player.attributes } }
  const updatedFrom: Squad = {
    ...from,
    players: from.players.filter((candidate) => candidate.id !== playerId),
    updatedAt: now,
  }
  const updatedTo: Squad = { ...to, players: [...to.players, moved], updatedAt: now }
  let next: StudioState = {
    ...state,
    squads: state.squads.map((squad) =>
      squad.id === fromSquadId ? updatedFrom : squad.id === toSquadId ? updatedTo : squad,
    ),
  }
  next = mapLinkedTeams(
    next,
    fromSquadId,
    (team) => removePlayerFromTeam(team, playerId),
    now,
  )
  next = mapLinkedTeams(
    next,
    toSquadId,
    (team) => withBenchPlayer(team, updatedTo, playerId),
    now,
  )
  return next
}

/** Deletes a player from their squad and clears every lineup, bench and armband reference. */
export function deletePlayer(
  state: StudioState,
  squadId: EntityId,
  playerId: EntityId,
  now: ISODateString = nowIso(),
): StudioState {
  const squad = state.squads.find((candidate) => candidate.id === squadId)
  if (!squad || !squad.players.some((player) => player.id === playerId)) return state
  const updatedSquad: Squad = {
    ...squad,
    players: squad.players.filter((player) => player.id !== playerId),
    updatedAt: now,
  }
  const withSquad: StudioState = {
    ...state,
    squads: state.squads.map((candidate) => (candidate.id === squadId ? updatedSquad : candidate)),
  }
  return mapLinkedTeams(
    withSquad,
    squadId,
    (team) => removePlayerFromTeam(team, playerId),
    now,
  )
}
