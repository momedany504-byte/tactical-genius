import {
  DEFAULT_AWAY_COLORS,
  DEFAULT_HOME_COLORS,
  DEFAULT_SCENE_DISPLAY,
  buildLineupSnapshot,
  createDefaultTeamTactics,
  createPitchConfiguration,
  getBuiltInFormation,
  getDefaultFormation,
  isSquadCompatibleWithFormat,
  sortPlayersByNumber,
} from '@/domain'
import type {
  EntityId,
  Formation,
  MatchFormatId,
  SessionWorkspace,
  Squad,
  TeamSetup,
  TeamSide,
} from '@/domain'

/**
 * Pure team/workspace builders shared by the studio state transitions.
 *
 * Keeping these separate from the state machine lets both format activation
 * and lineup/formation transitions build identical team setups without
 * circular imports.
 */

/** Empty team setup with default colours and tactics; no players are invented. */
export function createDefaultTeamSetup(side: TeamSide): TeamSetup {
  const isHome = side === 'home'
  const colors = isHome ? DEFAULT_HOME_COLORS : DEFAULT_AWAY_COLORS
  return {
    squadId: null,
    name: isHome ? 'Home' : 'Away',
    shortName: isHome ? 'HOM' : 'AWY',
    colors: { ...colors },
    formationId: null,
    formationName: 'Unassigned',
    lineup: [],
    benchPlayerIds: [],
    captainId: null,
    tactics: createDefaultTeamTactics(),
  }
}

/** Fresh workspace for a format with its official pitch and empty tactical data. */
export function createEmptyWorkspace(format: MatchFormatId): SessionWorkspace {
  return {
    format,
    pitch: createPitchConfiguration(format, { standard: 'official' }),
    home: createDefaultTeamSetup('home'),
    away: createDefaultTeamSetup('away'),
    drawings: [],
    display: { ...DEFAULT_SCENE_DISPLAY },
  }
}

/** Resolves a built-in or custom formation that belongs to the given format. */
export function resolveFormationForFormat(
  format: MatchFormatId,
  formationId: EntityId | null,
  customFormations: readonly Formation[],
): Formation | null {
  if (!formationId) return null
  const custom = customFormations.find(
    (candidate) => candidate.id === formationId && candidate.format === format,
  )
  if (custom) return custom
  const builtIn = getBuiltInFormation(formationId)
  return builtIn && builtIn.format === format ? builtIn : null
}

/** Builds a team from a linked squad plus formation/bench/captain snapshot. */
export function createTeamSetupForSquad(
  format: MatchFormatId,
  squad: Squad,
  formation?: Formation | null,
  tactics?: TeamSetup['tactics'],
): TeamSetup {
  const resolved = formation && formation.format === format ? formation : getDefaultFormation(format)
  const snapshot = buildLineupSnapshot(resolved, squad)
  return {
    squadId: squad.id,
    name: squad.name,
    shortName: squad.shortName,
    colors: { ...squad.colors },
    formationId: resolved.id,
    formationName: resolved.name,
    lineup: snapshot.lineup,
    benchPlayerIds: snapshot.benchPlayerIds,
    captainId: snapshot.captainId,
    tactics: tactics ?? createDefaultTeamTactics(),
  }
}

/**
 * Rebuilds a squad-linked team's lineup from a formation, preserving its
 * identity, tactics and (when still a starter) its captain.
 */
export function rebuildTeamWithFormation(
  team: TeamSetup,
  formation: Formation,
  squad: Squad,
): TeamSetup {
  const snapshot = buildLineupSnapshot(formation, squad, team.captainId)
  return {
    ...team,
    name: squad.name,
    shortName: squad.shortName,
    colors: { ...squad.colors },
    formationId: formation.id,
    formationName: formation.name,
    lineup: snapshot.lineup,
    benchPlayerIds: snapshot.benchPlayerIds,
    captainId: snapshot.captainId,
  }
}

/** Orders a team's bench to match squad order (shirt number, then name). */
export function sortBenchIds(benchPlayerIds: readonly EntityId[], squad: Squad): EntityId[] {
  const order = new Map(
    sortPlayersByNumber(squad.players).map((player, index) => [player.id, index]),
  )
  return [...benchPlayerIds].sort(
    (a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER),
  )
}

/** Adds a newly available squad player to the end of a linked team's bench order. */
export function withBenchPlayer(team: TeamSetup, squad: Squad, playerId: EntityId): TeamSetup {
  if (team.squadId !== squad.id) return team
  if (team.benchPlayerIds.includes(playerId)) return team
  if (team.lineup.some((slot) => slot.playerId === playerId)) return team
  return { ...team, benchPlayerIds: sortBenchIds([...team.benchPlayerIds, playerId], squad) }
}

/**
 * Creates a workspace for `format`, linking each side to a compatible squad
 * when one is supplied. Linked squads use the format's default formation and
 * automatic position-fit selection; everything else stays honestly empty.
 */
export function createWorkspaceWithLinkedSquads(
  format: MatchFormatId,
  squads: readonly Squad[],
  linkedSquadIds: Partial<Record<TeamSide, EntityId | null>>,
): SessionWorkspace {
  const workspace = createEmptyWorkspace(format)
  const teamFor = (side: TeamSide): TeamSetup => {
    const squadId = linkedSquadIds[side] ?? null
    if (!squadId) return createDefaultTeamSetup(side)
    const squad = squads.find((candidate) => candidate.id === squadId)
    if (!squad || !isSquadCompatibleWithFormat(squad, format)) return createDefaultTeamSetup(side)
    return createTeamSetupForSquad(format, squad)
  }
  return { ...workspace, home: teamFor('home'), away: teamFor('away') }
}
