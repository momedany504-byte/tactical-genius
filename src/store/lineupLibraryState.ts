import {
  MATCH_FORMAT_IDS,
  MATCH_FORMATS,
  getDefaultFormation,
  isBuiltInFormationId,
  isFormationNameTaken,
  isSquadCompatibleWithFormat,
  moveSlotInLineup,
  setTeamCaptain,
  swapSlotWithBench,
  vacateSlot,
  validateFormation,
} from '@/domain'
import type {
  EntityId,
  Formation,
  FormationSlot,
  ISODateString,
  NormalizedPoint,
  Squad,
  TeamSetup,
  TeamSide,
} from '@/domain'
import { nowIso } from '@/lib/id'
import { normalizeSelectedSlot, replaceEditingWorkspace, selectEditingWorkspace } from './studioState'
import type { StudioState } from './studioState'
import {
  createDefaultTeamSetup,
  createTeamSetupForSquad,
  rebuildTeamWithFormation,
  resolveFormationForFormat,
} from './studioTeamSetup'

/**
 * Pure team, lineup and formation-library transitions for the active
 * workspace (Phase 3). Invalid requests never throw: they return the exact
 * previous state so UI handlers can stay simple and tests can assert no-ops.
 */

export interface FormationDraft {
  name: string
  description: string
  slots: FormationSlot[]
}

function getTeam(state: StudioState, side: TeamSide): TeamSetup {
  const workspace = selectEditingWorkspace(state)
  return side === 'home' ? workspace.home : workspace.away
}

function setTeam(
  state: StudioState,
  side: TeamSide,
  team: TeamSetup,
  now: ISODateString,
): StudioState {
  const workspace = selectEditingWorkspace(state)
  return replaceEditingWorkspace(state, { ...workspace, [side]: team }, now)
}

function findSquad(state: StudioState, squadId: EntityId | null): Squad | null {
  if (!squadId) return null
  return state.squads.find((squad) => squad.id === squadId) ?? null
}

/* ------------------------------------------------------------------ */
/* Squad assignment                                                    */
/* ------------------------------------------------------------------ */

/**
 * Links a squad to a side (or unassigns with `null`). Linking builds a lineup
 * from the team's existing formation when it still belongs to the active
 * format, otherwise from the format's default formation, with automatic
 * position-fit selection. Unassigning restores an honest empty team.
 */
export function assignSquadToTeam(
  state: StudioState,
  side: TeamSide,
  squadId: EntityId | null,
  now: ISODateString = nowIso(),
): StudioState {
  const team = getTeam(state, side)
  if (squadId === null) {
    if (team.squadId === null) return state
    return normalizeSelectedSlot(setTeam(state, side, createDefaultTeamSetup(side), now))
  }
  const squad = findSquad(state, squadId)
  if (!squad || !isSquadCompatibleWithFormat(squad, state.session.activeFormat)) return state
  if (team.squadId === squad.id) return state

  const formation = resolveFormationForFormat(
    state.session.activeFormat,
    team.formationId,
    state.customFormations,
  )
  const nextTeam = createTeamSetupForSquad(
    state.session.activeFormat,
    squad,
    formation,
    team.tactics,
  )
  return normalizeSelectedSlot(setTeam(state, side, nextTeam, now))
}

/* ------------------------------------------------------------------ */
/* Lineup operations                                                   */
/* ------------------------------------------------------------------ */

/** Rebuilds a linked team's lineup from a built-in or format-matching custom formation. */
export function applyFormationToTeam(
  state: StudioState,
  side: TeamSide,
  formationId: EntityId,
  now: ISODateString = nowIso(),
): StudioState {
  const formation = resolveFormationForFormat(
    state.session.activeFormat,
    formationId,
    state.customFormations,
  )
  if (!formation) return state
  const team = getTeam(state, side)
  const squad = findSquad(state, team.squadId)
  if (!squad) return state
  const nextTeam = rebuildTeamWithFormation(team, formation, squad)
  return normalizeSelectedSlot(setTeam(state, side, nextTeam, now))
}

/** Re-runs automatic position-fit selection for the team's current formation. */
export function autoPickTeamLineup(
  state: StudioState,
  side: TeamSide,
  now: ISODateString = nowIso(),
): StudioState {
  const team = getTeam(state, side)
  const squad = findSquad(state, team.squadId)
  if (!squad) return state
  const formation =
    resolveFormationForFormat(state.session.activeFormat, team.formationId, state.customFormations) ??
    getDefaultFormation(state.session.activeFormat)
  const nextTeam = rebuildTeamWithFormation(team, formation, squad)
  return normalizeSelectedSlot(setTeam(state, side, nextTeam, now))
}

/** Moves one slot to a clamped team-relative coordinate. */
export function moveTeamSlot(
  state: StudioState,
  side: TeamSide,
  slotId: EntityId,
  point: NormalizedPoint,
  now: ISODateString = nowIso(),
): StudioState {
  const team = getTeam(state, side)
  const lineup = moveSlotInLineup(team.lineup, slotId, point)
  if (lineup === team.lineup) return state
  return setTeam(state, side, { ...team, lineup }, now)
}

/** Replaces a starter with a bench player (armband follows if the captain leaves). */
export function swapTeamSlotWithBench(
  state: StudioState,
  side: TeamSide,
  slotId: EntityId,
  benchPlayerId: EntityId,
  now: ISODateString = nowIso(),
): StudioState {
  const team = getTeam(state, side)
  if (!team.lineup.some((slot) => slot.id === slotId)) return state
  if (!team.benchPlayerIds.includes(benchPlayerId)) return state
  const nextTeam = swapSlotWithBench(team, slotId, benchPlayerId)
  if (nextTeam === team) return state
  return setTeam(state, side, nextTeam, now)
}

/** Sends a starter back to the bench, leaving an empty slot in the lineup. */
export function vacateTeamSlot(
  state: StudioState,
  side: TeamSide,
  slotId: EntityId,
  now: ISODateString = nowIso(),
): StudioState {
  const team = getTeam(state, side)
  const slot = team.lineup.find((candidate) => candidate.id === slotId)
  if (!slot || !slot.playerId) return state
  return setTeam(state, side, vacateSlot(team, slotId), now)
}

/** Gives the armband to a starting player (or clears it with `null`). */
export function setTeamCaptainForSide(
  state: StudioState,
  side: TeamSide,
  playerId: EntityId | null,
  now: ISODateString = nowIso(),
): StudioState {
  const team = getTeam(state, side)
  if (playerId !== null && !team.lineup.some((slot) => slot.playerId === playerId)) return state
  const nextTeam = setTeamCaptain(team, playerId)
  if (nextTeam === team) return state
  return setTeam(state, side, nextTeam, now)
}

/* ------------------------------------------------------------------ */
/* Custom formation library                                            */
/* ------------------------------------------------------------------ */

function normalizeFormationCandidate(formation: Formation, now: ISODateString): Formation {
  return {
    ...formation,
    name: formation.name.trim(),
    description: formation.description.trim(),
    slots: formation.slots.map((slot) => ({
      ...slot,
      key: slot.key.trim(),
      label: slot.label.trim(),
      position: slot.position,
    })),
    isBuiltIn: false,
    updatedAt: now,
  }
}

function sameFormationContent(a: Formation, b: Formation): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    a.format === b.format &&
    a.isBuiltIn === b.isBuiltIn &&
    a.slots.length === b.slots.length &&
    a.slots.every((slot, index) => {
      const other = b.slots[index]
      return (
        other !== undefined &&
        slot.key === other.key &&
        slot.label === other.label &&
        slot.position === other.position &&
        slot.x === other.x &&
        slot.y === other.y
      )
    })
  )
}

/** Adds a coach-created formation after structural and name validation. */
export function addCustomFormation(
  state: StudioState,
  formation: Formation,
  now: ISODateString = nowIso(),
): StudioState {
  if (formation.isBuiltIn || isBuiltInFormationId(formation.id)) return state
  if (!(MATCH_FORMAT_IDS as readonly string[]).includes(formation.format)) return state
  if (state.customFormations.some((existing) => existing.id === formation.id)) return state
  if (isFormationNameTaken(formation.format, formation.name, state.customFormations, formation.id)) {
    return state
  }
  const candidate = normalizeFormationCandidate(formation, now)
  const playersPerTeam = MATCH_FORMATS[candidate.format].playersPerTeam
  if (!validateFormation(candidate, playersPerTeam).valid) return state
  return { ...state, customFormations: [...state.customFormations, candidate] }
}

/**
 * Updates a custom formation. Existing team lineups are independent snapshots
 * and are never rewritten — only the provenance name on linked teams is synced.
 * Built-in presets are immutable and rejected here.
 */
export function updateCustomFormation(
  state: StudioState,
  formationId: EntityId,
  draft: FormationDraft,
  now: ISODateString = nowIso(),
): StudioState {
  if (isBuiltInFormationId(formationId)) return state
  const existing = state.customFormations.find((formation) => formation.id === formationId)
  if (!existing) return state
  if (isFormationNameTaken(existing.format, draft.name, state.customFormations, formationId)) {
    return state
  }
  const candidate = normalizeFormationCandidate(
    { ...existing, name: draft.name, description: draft.description, slots: draft.slots },
    now,
  )
  const playersPerTeam = MATCH_FORMATS[candidate.format].playersPerTeam
  if (!validateFormation(candidate, playersPerTeam).valid) return state
  if (sameFormationContent(existing, candidate)) return state

  const customFormations = state.customFormations.map((formation) =>
    formation.id === formationId ? candidate : formation,
  )
  let changed = false
  const workspaces = { ...state.session.workspaces }
  let comparisons = state.session.comparisons ? { ...state.session.comparisons } : undefined
  let comparisonChanged = false
  for (const format of MATCH_FORMAT_IDS) {
    const workspace = workspaces[format]
    if (!workspace) continue
    const rename = (team: TeamSetup): TeamSetup =>
      team.formationId === formationId && team.formationName !== candidate.name
        ? { ...team, formationName: candidate.name }
        : team
    const home = rename(workspace.home)
    const away = rename(workspace.away)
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
      const rename = (team: TeamSetup): TeamSetup =>
        team.formationId === formationId && team.formationName !== candidate.name
          ? { ...team, formationName: candidate.name }
          : team
      const home = rename(workspace.home)
      const away = rename(workspace.away)
      if (home !== workspace.home || away !== workspace.away) {
        comparisons[format] = { ...comparison, planB: { ...workspace, home, away } }
        comparisonChanged = true
      }
    }
  }
  if (comparisonChanged) comparisons = { ...comparisons }
  const session = changed
    ? { ...state.session, workspaces, ...(comparisonChanged ? { comparisons } : {}), updatedAt: now }
    : comparisonChanged ? { ...state.session, comparisons, updatedAt: now } : state.session
  return { ...state, customFormations, session }
}

/**
 * Deletes a custom formation (built-ins are protected). Any team using it is
 * rebuilt with its format's default formation and auto-picked squad players,
 * or reset to an honest empty team if unassigned.
 */
export function deleteCustomFormation(
  state: StudioState,
  formationId: EntityId,
  now: ISODateString = nowIso(),
): StudioState {
  if (isBuiltInFormationId(formationId)) return state
  if (!state.customFormations.some((formation) => formation.id === formationId)) return state
  const customFormations = state.customFormations.filter((formation) => formation.id !== formationId)

  let changed = false
  let comparisonChanged = false
  const workspaces = { ...state.session.workspaces }
  let comparisons = state.session.comparisons ? { ...state.session.comparisons } : undefined
  for (const format of MATCH_FORMAT_IDS) {
    const workspace = workspaces[format]
    if (!workspace) continue
    const replaceTeam = (side: TeamSide, team: TeamSetup): TeamSetup => {
      if (team.formationId !== formationId) return team
      const squad = findSquad(state, team.squadId)
      if (squad) return rebuildTeamWithFormation(team, getDefaultFormation(format), squad)
      return {
        ...createDefaultTeamSetup(side),
        name: team.name,
        shortName: team.shortName,
        colors: { ...team.colors },
        tactics: team.tactics,
      }
    }
    const home = replaceTeam('home', workspace.home)
    const away = replaceTeam('away', workspace.away)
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
      const replaceTeam = (side: TeamSide, team: TeamSetup): TeamSetup => {
        if (team.formationId !== formationId) return team
        const squad = findSquad(state, team.squadId)
        if (squad) return rebuildTeamWithFormation(team, getDefaultFormation(format), squad)
        return {
          ...createDefaultTeamSetup(side),
          name: team.name,
          shortName: team.shortName,
          colors: { ...team.colors },
          tactics: team.tactics,
        }
      }
      const home = replaceTeam('home', workspace.home)
      const away = replaceTeam('away', workspace.away)
      if (home !== workspace.home || away !== workspace.away) {
        comparisons[format] = { ...comparison, planB: { ...workspace, home, away } }
        comparisonChanged = true
      }
    }
  }
  if (comparisonChanged) comparisons = { ...comparisons }
  const session = changed
    ? { ...state.session, workspaces, ...(comparisonChanged ? { comparisons } : {}), updatedAt: now }
    : comparisonChanged ? { ...state.session, comparisons, updatedAt: now } : state.session
  return normalizeSelectedSlot({ ...state, customFormations, session })
}
