import { describe, expect, it } from 'vitest'
import { getBuiltInFormation, getDefaultFormation } from '@/domain'
import type {
  Formation,
  FormationSlot,
  PlayerLabelMode,
  PlayerPosition,
  Squad,
  SquadFormatScope,
  TeamColors,
} from '@/domain'
import {
  addCustomFormation,
  applyFormationToTeam,
  assignSquadToTeam,
  autoPickTeamLineup,
  deleteCustomFormation,
  moveTeamSlot,
  setTeamCaptainForSide,
  swapTeamSlotWithBench,
  updateCustomFormation,
  vacateTeamSlot,
} from '../lineupLibraryState'
import {
  addPlayer,
  addSquad,
  deletePlayer,
  deleteSquad,
  movePlayerToSquad,
  playerFromDraft,
  playerToDraft,
  squadFromDraft,
  squadToDraft,
  updatePlayer,
  updateSquad,
} from '../squadLibraryState'
import {
  activateFormat,
  clearSelectedSlot,
  createInitialStudioState,
  selectActiveWorkspace,
  selectLineupSlot,
  selectSelectedSlot,
  setActiveTeamSide,
  setPlayerLabelMode,
} from '../studioState'
import type { InitialStudioOptions, StudioState } from '../studioState'

const NOW = '2026-12-18T10:00:00.000Z'
const LATER = '2026-12-18T10:05:00.000Z'
const HOME_COLORS: TeamColors = { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' }
const AWAY_COLORS: TeamColors = { primary: '#E8EDEA', secondary: '#101614', goalkeeper: '#7C9CF5' }

interface RosterSeed {
  id: string
  name: string
  number: number
  position: PlayerPosition
  secondary?: PlayerPosition | null
}

function fullRoster(prefix: string): RosterSeed[] {
  return [
    { id: `${prefix}_gk`, name: 'Gus Keeper', number: 1, position: 'GK' },
    { id: `${prefix}_lb`, name: 'Leo Back', number: 3, position: 'LB' },
    { id: `${prefix}_lcb`, name: 'Cal Back', number: 4, position: 'LCB' },
    { id: `${prefix}_rcb`, name: 'Rio Back', number: 5, position: 'RCB' },
    { id: `${prefix}_rb`, name: 'Ray Back', number: 2, position: 'RB' },
    { id: `${prefix}_cdm`, name: 'Dee Mid', number: 6, position: 'CDM' },
    { id: `${prefix}_lcm`, name: 'Mac Mid', number: 8, position: 'CM' },
    { id: `${prefix}_rcm`, name: 'Cam Mid', number: 10, position: 'CM' },
    { id: `${prefix}_lw`, name: 'Will Wing', number: 11, position: 'LW' },
    { id: `${prefix}_st`, name: 'Sam Strike', number: 9, position: 'ST' },
    { id: `${prefix}_rw`, name: 'Rob Wing', number: 7, position: 'RW' },
    { id: `${prefix}_sub_gk`, name: 'Ben Keeper', number: 13, position: 'GK' },
    { id: `${prefix}_sub_cm`, name: 'Milo Mid', number: 14, position: 'CM' },
    { id: `${prefix}_sub_st`, name: 'Theo Strike', number: 19, position: 'ST' },
  ]
}

function sevenRoster(prefix: string): RosterSeed[] {
  return [
    { id: `${prefix}_gk`, name: 'Gus Keeper', number: 1, position: 'GK' },
    { id: `${prefix}_lb`, name: 'Leo Back', number: 2, position: 'LB' },
    { id: `${prefix}_rb`, name: 'Ray Back', number: 3, position: 'RB' },
    { id: `${prefix}_lm`, name: 'Lou Mid', number: 4, position: 'LM' },
    { id: `${prefix}_cm`, name: 'Mac Mid', number: 5, position: 'CM' },
    { id: `${prefix}_rm`, name: 'Rob Mid', number: 6, position: 'RM' },
    { id: `${prefix}_st`, name: 'Sam Strike', number: 9, position: 'ST' },
    { id: `${prefix}_sub_cb`, name: 'Cal Back', number: 12, position: 'CB' },
  ]
}

function futsalRoster(prefix: string): RosterSeed[] {
  return [
    { id: `${prefix}_gk`, name: 'Gus Keeper', number: 1, position: 'GK' },
    { id: `${prefix}_lb`, name: 'Leo Back', number: 4, position: 'LB' },
    { id: `${prefix}_rb`, name: 'Ray Back', number: 5, position: 'RB' },
    { id: `${prefix}_cf1`, name: 'Finn Finisher', number: 9, position: 'CF' },
    { id: `${prefix}_cf2`, name: 'Fred Finisher', number: 10, position: 'ST' },
    { id: `${prefix}_sub_gk`, name: 'Ben Keeper', number: 12, position: 'GK' },
  ]
}

function makeSquad(
  id: string,
  name: string,
  shortName: string,
  seeds: RosterSeed[],
  scope: SquadFormatScope = 'all',
  colors: TeamColors = HOME_COLORS,
): Squad {
  const base = squadFromDraft(
    id,
    { name, shortName, colors, formatScope: scope, notes: '' },
    NOW,
  )
  return {
    ...base,
    players: seeds.map((seed) =>
      playerFromDraft(seed.id, id, {
        fullName: seed.name,
        shirtNumber: seed.number,
        mainPosition: seed.position,
        secondaryPosition: seed.secondary ?? null,
        tacticalRole: '',
        photoUrl: null,
        attributes: {},
      }),
    ),
  }
}

function baseState(options: InitialStudioOptions = {}): StudioState {
  return createInitialStudioState({
    sessionId: 'ses_test',
    now: NOW,
    initialFormat: '11-a-side',
    ...options,
  })
}

function homeSlot(state: StudioState, key: string) {
  const slot = selectActiveWorkspace(state).home.lineup.find((candidate) => candidate.key === key)
  if (!slot) throw new Error(`missing home slot ${key}`)
  return slot
}

function linkedElevenState(): StudioState {
  const squad = makeSquad('sqd_home', 'Reds', 'RDS', fullRoster('h'))
  const state = baseState({ squads: [squad] })
  return assignSquadToTeam(state, 'home', 'sqd_home', LATER)
}

function customCopyOfDefault(id: string, name: string): Formation {
  const base = getDefaultFormation('11-a-side')
  return {
    ...base,
    id,
    name,
    isBuiltIn: false,
    slots: base.slots.map((slot) => ({ ...slot })),
  }
}

describe('squad library transitions', () => {
  it('adds, trims and updates squads while rejecting invalid drafts', () => {
    let state = baseState()
    const squad = makeSquad('sqd_a', 'Reds', 'RDS', fullRoster('a'))
    state = addSquad(state, squad, LATER)
    expect(state.squads.map((entry) => entry.id)).toEqual(['sqd_a'])
    expect(addSquad(state, makeSquad('sqd_b', 'reds', 'RDS', []), LATER)).toBe(state)
    expect(addSquad(state, { ...squad }, LATER)).toBe(state)

    const draft = squadToDraft(squad)
    const updated = updateSquad(
      state,
      'sqd_a',
      {
        ...draft,
        name: '  Crimson  ',
        shortName: 'crm',
        colors: AWAY_COLORS,
        notes: '  Press high  ',
        teamPrinciples: '  Protect the centre  ',
      },
      LATER,
    )
    const saved = updated.squads[0]!
    expect(saved.name).toBe('Crimson')
    expect(saved.shortName).toBe('CRM')
    expect(saved.notes).toBe('Press high')
    expect(saved.teamPrinciples).toBe('Protect the centre')
    expect(saved.colors).toEqual(AWAY_COLORS)
    expect(saved.updatedAt).toBe(LATER)
    expect(saved.players).toBe(state.squads[0]!.players)
    expect(updateSquad(state, 'sqd_a', { ...draft, name: '   ' }, LATER)).toBe(state)
    expect(updateSquad(state, 'sqd_a', { ...draft, shortName: 'X' }, LATER)).toBe(state)
    expect(updateSquad(state, 'sqd_missing', draft, LATER)).toBe(state)
  })

  it('syncs squad name, short name and colours to linked teams in every workspace', () => {
    let state = linkedElevenState()
    const elevenBefore = state.session.workspaces['11-a-side']!
    state = activateFormat(state, '7-a-side', LATER)
    expect(state.session.workspaces['7-a-side']?.home.squadId).toBe('sqd_home')
    const squad = state.squads[0]!
    state = updateSquad(
      state,
      'sqd_home',
      {
        ...squadToDraft(squad),
        name: 'Crimson FC',
        shortName: 'CRM',
        colors: AWAY_COLORS,
        formatScope: 'all',
      },
      LATER,
    )
    for (const format of ['11-a-side', '7-a-side'] as const) {
      const workspace = state.session.workspaces[format]!
      expect(workspace.home.name).toBe('Crimson FC')
      expect(workspace.home.shortName).toBe('CRM')
      expect(workspace.home.colors).toEqual(AWAY_COLORS)
      expect(workspace.away.squadId).toBeNull()
    }
    expect(state.session.workspaces['11-a-side']!.home.lineup).toBe(elevenBefore.home.lineup)
    expect(state.session.updatedAt).toBe(LATER)
  })

  it('deletes a squad, detaches linked teams everywhere and clears stale selection', () => {
    let state = linkedElevenState()
    state = activateFormat(state, '7-a-side', LATER)
    state = activateFormat(state, '11-a-side', LATER)
    const slot = homeSlot(state, 'st')
    state = selectLineupSlot(state, 'home', slot.id)
    expect(selectSelectedSlot(state)).toEqual({ side: 'home', slotId: slot.id })

    const deleted = deleteSquad(state, 'sqd_home', LATER)
    expect(deleted.squads).toEqual([])
    expect(selectSelectedSlot(deleted)).toBeNull()
    for (const format of ['11-a-side', '7-a-side'] as const) {
      const workspace = deleted.session.workspaces[format]!
      expect(workspace.home.squadId).toBeNull()
      expect(workspace.home.name).toBe('Home')
      expect(workspace.home.formationName).toBe('Unassigned')
      expect(workspace.home.lineup).toEqual([])
      expect(workspace.home.benchPlayerIds).toEqual([])
      expect(workspace.away.squadId).toBeNull()
    }
    expect(deleteSquad(deleted, 'sqd_home', LATER)).toBe(deleted)
  })

  it('adds players to the linked bench, validates drafts and re-sorts the bench on edits', () => {
    let state = linkedElevenState()
    expect(selectActiveWorkspace(state).home.benchPlayerIds).toEqual([
      'h_sub_gk',
      'h_sub_cm',
      'h_sub_st',
    ])

    const draft = {
      fullName: '  Nico New  ',
      shirtNumber: 12,
      mainPosition: 'CM' as const,
      secondaryPosition: 'CAM' as const,
      tacticalRole: '  Box-to-box  ',
      photoUrl: 'data:image/png;base64,AAAA',
      attributes: { passing: 84, pace: undefined },
    }
    const candidate = playerFromDraft('h_new', 'sqd_home', draft)
    state = addPlayer(state, 'sqd_home', candidate, LATER)
    expect(state.squads[0]!.players).toHaveLength(15)
    expect(state.squads[0]!.players.at(-1)).toMatchObject({
      id: 'h_new',
      fullName: 'Nico New',
      tacticalRole: 'Box-to-box',
      photoUrl: 'data:image/png;base64,AAAA',
    })
    expect(selectActiveWorkspace(state).home.benchPlayerIds).toEqual([
      'h_new',
      'h_sub_gk',
      'h_sub_cm',
      'h_sub_st',
    ])
    expect(state.session.updatedAt).toBe(LATER)

    // Duplicate shirt number or bad attributes are rejected without changes.
    expect(addPlayer(state, 'sqd_home', candidate, LATER)).toBe(state)
    const duplicateNumber = playerFromDraft('h_dup', 'sqd_home', { ...draft, shirtNumber: 9 })
    expect(addPlayer(state, 'sqd_home', duplicateNumber, LATER)).toBe(state)
    const badAttribute = playerFromDraft('h_bad', 'sqd_home', {
      ...draft,
      shirtNumber: 21,
      attributes: { pace: 140 },
    })
    expect(addPlayer(state, 'sqd_home', badAttribute, LATER)).toBe(state)
    expect(addPlayer(state, 'sqd_missing', candidate, LATER)).toBe(state)

    // Editing the shirt number re-sorts the bench and keeps the lineup intact.
    const lineupBefore = selectActiveWorkspace(state).home.lineup
    const editedDraft = { ...playerToDraft(candidate), fullName: 'Nico Sixteen', shirtNumber: 20 }
    state = updatePlayer(state, 'sqd_home', 'h_new', editedDraft, LATER)
    expect(state.squads[0]!.players.find((player) => player.id === 'h_new')).toMatchObject({
      fullName: 'Nico Sixteen',
      shirtNumber: 20,
    })
    expect(selectActiveWorkspace(state).home.benchPlayerIds).toEqual([
      'h_sub_gk',
      'h_sub_cm',
      'h_sub_st',
      'h_new',
    ])
    expect(selectActiveWorkspace(state).home.lineup).toEqual(lineupBefore)
    // Clashing with another player's number fails; keeping one's own number is fine.
    expect(
      updatePlayer(state, 'sqd_home', 'h_new', { ...editedDraft, shirtNumber: 9 }, LATER),
    ).toBe(state)
    expect(updatePlayer(state, 'sqd_home', 'h_new', editedDraft, LATER)).toBe(state)
    expect(
      updatePlayer(state, 'sqd_missing', 'h_new', editedDraft, LATER),
    ).toBe(state)
  })

  it('deletes players and clears lineup, bench and captain references', () => {
    let state = linkedElevenState()
    const captain = selectActiveWorkspace(state).home.captainId
    expect(captain).toBe('h_lb')
    state = deletePlayer(state, 'sqd_home', 'h_lb', LATER)
    expect(state.squads[0]!.players.some((player) => player.id === 'h_lb')).toBe(false)
    expect(selectActiveWorkspace(state).home.lineup.find((slot) => slot.key === 'lb')!.playerId).toBeNull()
    expect(selectActiveWorkspace(state).home.captainId).toBeNull()
    state = deletePlayer(state, 'sqd_home', 'h_sub_cm', LATER)
    expect(selectActiveWorkspace(state).home.benchPlayerIds).not.toContain('h_sub_cm')
    expect(deletePlayer(state, 'sqd_home', 'h_missing', LATER)).toBe(state)
  })

  it('moves players between squads, updating both squads and linked teams', () => {
    const squadA = makeSquad('sqd_a', 'Reds', 'RDS', fullRoster('a'))
    const squadB = makeSquad('sqd_b', 'Blues', 'BLS', fullRoster('b'), 'all', AWAY_COLORS)
    let state = baseState({ squads: [squadA, squadB] })
    state = assignSquadToTeam(state, 'home', 'sqd_a', LATER)
    state = assignSquadToTeam(state, 'away', 'sqd_b', LATER)

    // A shirt-number clash blocks the move.
    expect(movePlayerToSquad(state, 'a_lb', 'sqd_a', 'sqd_b', LATER)).toBe(state)
    expect(movePlayerToSquad(state, 'a_lb', 'sqd_a', 'sqd_missing', LATER)).toBe(state)

    // Free squad B's number 3, then move A's captain across.
    state = deletePlayer(state, 'sqd_b', 'b_lb', LATER)
    const awayBefore = selectActiveWorkspace(state).away
    state = movePlayerToSquad(state, 'a_lb', 'sqd_a', 'sqd_b', LATER)
    expect(state.squads.find((squad) => squad.id === 'sqd_a')!.players.some((p) => p.id === 'a_lb')).toBe(false)
    expect(state.squads.find((squad) => squad.id === 'sqd_b')!.players.find((p) => p.id === 'a_lb')?.teamId).toBe('sqd_b')
    const home = selectActiveWorkspace(state).home
    expect(home.lineup.find((slot) => slot.key === 'lb')!.playerId).toBeNull()
    expect(home.captainId).toBeNull()
    const away = selectActiveWorkspace(state).away
    expect(away.squadId).toBe('sqd_b')
    expect(away.lineup.find((slot) => slot.key === 'lb')!.playerId).toBeNull()
    expect(away.benchPlayerIds).toContain('a_lb')
    expect(away.name).toBe(awayBefore.name)
    expect(movePlayerToSquad(state, 'a_lb', 'sqd_b', 'sqd_b', LATER)).toBe(state)
  })
})

describe('custom formation library transitions', () => {
  it('adds validated custom formations and protects built-in names and ids', () => {
    let state = baseState()
    const custom = customCopyOfDefault('frm_custom', '  Custom 4-3-3  ')
    custom.slots[0] = { ...custom.slots[0]!, label: '  GK  ', key: ' gk ' }
    state = addCustomFormation(state, custom, LATER)
    expect(state.customFormations).toHaveLength(1)
    expect(state.customFormations[0]).toMatchObject({
      id: 'frm_custom',
      name: 'Custom 4-3-3',
      description: getDefaultFormation('11-a-side').description,
      isBuiltIn: false,
      updatedAt: LATER,
    })
    expect(state.customFormations[0]!.slots[0]).toMatchObject({ key: 'gk', label: 'GK' })

    expect(addCustomFormation(state, custom, LATER)).toBe(state)
    expect(addCustomFormation(state, customCopyOfDefault('frm_dup', 'custom 4-3-3'), LATER)).toBe(state)
    expect(addCustomFormation(state, customCopyOfDefault('frm_builtin_name', '4-4-2'), LATER)).toBe(state)
    const builtInId = { ...customCopyOfDefault('builtin-11-4-4-2', 'Sneaky'), isBuiltIn: false }
    expect(addCustomFormation(state, builtInId, LATER)).toBe(state)
    const invalid = customCopyOfDefault('frm_invalid', 'Broken')
    invalid.slots = invalid.slots.slice(0, 10)
    expect(addCustomFormation(state, invalid, LATER)).toBe(state)
    const outOfBounds = customCopyOfDefault('frm_oob', 'Out of bounds')
    outOfBounds.slots[1] = { ...outOfBounds.slots[1]!, x: 1.4 }
    expect(addCustomFormation(state, outOfBounds, LATER)).toBe(state)
  })

  it('updates a custom formation, syncs provenance names and never rewrites lineup snapshots', () => {
    const squad = makeSquad('sqd_home', 'Reds', 'RDS', fullRoster('h'))
    let state = addCustomFormation(
      baseState({ squads: [squad] }),
      customCopyOfDefault('frm_custom', 'Custom 4-3-3'),
      LATER,
    )
    state = assignSquadToTeam(state, 'home', 'sqd_home', LATER)
    state = applyFormationToTeam(state, 'home', 'frm_custom', LATER)
    const lineupBefore = selectActiveWorkspace(state).home.lineup
    const awayBefore = selectActiveWorkspace(state).away
    const custom = state.customFormations[0]!

    const draft = {
      name: '  Custom Shape  ',
      description: '  Narrow front three  ',
      slots: custom.slots.map((slot: FormationSlot) =>
        slot.key === 'st' ? { ...slot, x: 0.86, label: 'CF' } : { ...slot },
      ),
    }
    const updated = updateCustomFormation(state, 'frm_custom', draft, LATER)
    expect(updated.customFormations[0]).toMatchObject({
      name: 'Custom Shape',
      description: 'Narrow front three',
      updatedAt: LATER,
    })
    expect(updated.customFormations[0]!.slots.find((slot) => slot.key === 'st')).toMatchObject({
      x: 0.86,
      label: 'CF',
    })
    const home = selectActiveWorkspace(updated).home
    expect(home.formationName).toBe('Custom Shape')
    expect(home.lineup).toBe(lineupBefore)
    expect(home.lineup.find((slot) => slot.key === 'st')!.x).toBe(0.8)
    expect(selectActiveWorkspace(updated).away).toBe(awayBefore)

    expect(updateCustomFormation(state, 'frm_custom', { ...draft, name: '4-4-2' }, LATER)).toBe(state)
    expect(updateCustomFormation(state, 'frm_custom', { ...draft, slots: draft.slots.slice(0, 5) }, LATER)).toBe(state)
    expect(updateCustomFormation(state, 'frm_custom', { ...draft, name: 'Custom 4-3-3', description: custom.description, slots: custom.slots }, LATER)).toBe(state)
    expect(updateCustomFormation(state, 'builtin-11-4-4-2', draft, LATER)).toBe(state)
    expect(updateCustomFormation(state, 'frm_missing', draft, LATER)).toBe(state)
  })

  it('deletes a custom formation, rebuilds linked teams with the format default and protects built-ins', () => {
    const squadSeven = makeSquad('sqd_seven', 'Sevens', 'SVN', sevenRoster('s'), '7-a-side')
    const custom = {
      ...getDefaultFormation('7-a-side'),
      id: 'frm_custom_7',
      name: 'Custom 2-3-1',
      isBuiltIn: false,
      slots: getDefaultFormation('7-a-side').slots.map((slot) => ({ ...slot, label: `${slot.label}*` })),
    }
    let state = addCustomFormation(
      baseState({ squads: [squadSeven], initialFormat: '7-a-side' }),
      custom,
      LATER,
    )
    state = assignSquadToTeam(state, 'home', 'sqd_seven', LATER)
    state = applyFormationToTeam(state, 'home', 'frm_custom_7', LATER)
    const before = selectActiveWorkspace(state).home
    expect(before.formationId).toBe('frm_custom_7')
    expect(before.formationName).toBe('Custom 2-3-1')
    const captain = before.captainId
    const selectedSlot = before.lineup[1]!
    state = selectLineupSlot(state, 'home', selectedSlot.id)

    const after = deleteCustomFormation(state, 'frm_custom_7', LATER)
    expect(after.customFormations).toEqual([])
    expect(selectSelectedSlot(after)).toBeNull()
    const home = selectActiveWorkspace(after).home
    const defaultSeven = getDefaultFormation('7-a-side')
    expect(home.formationId).toBe(defaultSeven.id)
    expect(home.formationName).toBe(defaultSeven.name)
    expect(home.lineup.map((slot) => slot.label)).toEqual(defaultSeven.slots.map((slot) => slot.label))
    expect(home.lineup.every((slot) => slot.playerId !== null)).toBe(true)
    expect(home.captainId).toBe(captain)
    expect(home.squadId).toBe('sqd_seven')

    expect(deleteCustomFormation(state, 'builtin-7-2-3-1', LATER)).toBe(state)
    expect(deleteCustomFormation(state, 'frm_missing', LATER)).toBe(state)
    expect(deleteCustomFormation(after, 'frm_custom_7', LATER)).toBe(after)
  })
})

describe('team assignment and lineup transitions', () => {
  it('assigns a squad using the default formation, auto-picked lineup and squad identity', () => {
    const squadA = makeSquad('sqd_a', 'Reds', 'RDS', fullRoster('a'))
    const state = baseState({ squads: [squadA] })
    const before = selectActiveWorkspace(state)
    const assigned = assignSquadToTeam(state, 'home', 'sqd_a', LATER)
    const home = selectActiveWorkspace(assigned).home
    const formation = getDefaultFormation('11-a-side')
    expect(home).toMatchObject({
      squadId: 'sqd_a',
      name: 'Reds',
      shortName: 'RDS',
      colors: HOME_COLORS,
      formationId: formation.id,
      formationName: formation.name,
      captainId: 'a_lb',
    })
    expect(home.colors).not.toBe(squadA.colors)
    expect(home.lineup).toHaveLength(11)
    expect(home.lineup.every((slot) => slot.playerId !== null)).toBe(true)
    expect(home.benchPlayerIds).toEqual(['a_sub_gk', 'a_sub_cm', 'a_sub_st'])
    expect(home.tactics).toBe(before.home.tactics)
    expect(selectActiveWorkspace(assigned).away).toBe(before.away)
    expect(assigned.session.updatedAt).toBe(LATER)
    expect(assignSquadToTeam(assigned, 'home', 'sqd_a', LATER)).toBe(assigned)
  })

  it('rejects unknown or format-incompatible squads and keeps an existing same-format formation', () => {
    const squadA = makeSquad('sqd_a', 'Reds', 'RDS', fullRoster('a'))
    const squadB = makeSquad('sqd_b', 'Blues', 'BLS', fullRoster('b'), 'all', AWAY_COLORS)
    const sevenOnly = makeSquad('sqd_7', 'Sevens', 'SVN', sevenRoster('s'), '7-a-side')
    let state = baseState({ squads: [squadA, squadB, sevenOnly] })
    expect(assignSquadToTeam(state, 'home', 'sqd_missing', LATER)).toBe(state)
    expect(assignSquadToTeam(state, 'home', 'sqd_7', LATER)).toBe(state)

    state = assignSquadToTeam(state, 'home', 'sqd_a', LATER)
    state = applyFormationToTeam(state, 'home', 'builtin-11-4-4-2', LATER)
    expect(selectActiveWorkspace(state).home.formationId).toBe('builtin-11-4-4-2')

    const swapped = assignSquadToTeam(state, 'home', 'sqd_b', LATER)
    const home = selectActiveWorkspace(swapped).home
    expect(home.squadId).toBe('sqd_b')
    expect(home.name).toBe('Blues')
    expect(home.colors).toEqual(AWAY_COLORS)
    // 4-4-2 belongs to 11-a-side, so it is retained when swapping squads.
    expect(home.formationId).toBe('builtin-11-4-4-2')
    expect(home.lineup.map((slot) => slot.key)).toEqual(
      getBuiltInFormation('builtin-11-4-4-2')!.slots.map((slot) => slot.key),
    )
    expect(home.captainId).toBe('b_lb')
  })

  it('unassigns a squad back to an honest empty team and clears stale selection', () => {
    let state = linkedElevenState()
    const slot = homeSlot(state, 'st')
    state = selectLineupSlot(state, 'home', slot.id)
    const cleared = assignSquadToTeam(state, 'home', null, LATER)
    const home = selectActiveWorkspace(cleared).home
    expect(home.squadId).toBeNull()
    expect(home.name).toBe('Home')
    expect(home.shortName).toBe('HOM')
    expect(home.formationId).toBeNull()
    expect(home.formationName).toBe('Unassigned')
    expect(home.lineup).toEqual([])
    expect(home.benchPlayerIds).toEqual([])
    expect(home.captainId).toBeNull()
    expect(selectSelectedSlot(cleared)).toBeNull()
    expect(assignSquadToTeam(cleared, 'home', null, LATER)).toBe(cleared)
  })

  it('applies built-in and custom formations to linked teams only and preserves the captain', () => {
    const squad = makeSquad('sqd_home', 'Reds', 'RDS', fullRoster('h'))
    let state = addCustomFormation(
      baseState({ squads: [squad] }),
      customCopyOfDefault('frm_custom', 'Custom 4-3-3'),
      LATER,
    )
    state = assignSquadToTeam(state, 'home', 'sqd_home', LATER)
    const baseLineup = selectActiveWorkspace(state).home.lineup

    const applied = applyFormationToTeam(state, 'home', 'builtin-11-4-4-2', LATER)
    const home = selectActiveWorkspace(applied).home
    expect(home.formationId).toBe('builtin-11-4-4-2')
    expect(home.formationName).toBe('4-4-2')
    expect(home.lineup.map((slot) => slot.key)).toEqual([
      'gk',
      'lb',
      'lcb',
      'rcb',
      'rb',
      'lm',
      'lcm',
      'rcm',
      'rm',
      'lst',
      'rst',
    ])
    expect(selectActiveWorkspace(applied).away.squadId).toBeNull()
    expect(home.captainId).toBe('h_lb')
    expect(home.lineup).toHaveLength(11)

    expect(applyFormationToTeam(state, 'home', 'builtin-7-2-3-1', LATER)).toBe(state)
    expect(applyFormationToTeam(state, 'home', 'frm_missing', LATER)).toBe(state)
    expect(applyFormationToTeam(state, 'away', 'builtin-11-4-4-2', LATER)).toBe(state)

    // Applying the default again restores its original arrangement.
    const restored = applyFormationToTeam(applied, 'home', getDefaultFormation('11-a-side').id, LATER)
    expect(selectActiveWorkspace(restored).home.lineup.map((slot) => slot.key)).toEqual(
      baseLineup.map((slot) => slot.key),
    )
  })

  it('auto-picks again from the linked squad, restoring slots and keeping a starting captain', () => {
    let state = linkedElevenState()
    const st = homeSlot(state, 'st')
    const cdm = homeSlot(state, 'cdm')
    state = moveTeamSlot(state, 'home', st.id, { x: 0.5, y: 0.5 }, LATER)
    state = swapTeamSlotWithBench(state, 'home', cdm.id, 'h_sub_cm', LATER)
    expect(selectActiveWorkspace(state).home.lineup.find((slot) => slot.key === 'st')!.x).toBe(0.5)
    expect(selectActiveWorkspace(state).home.lineup.find((slot) => slot.key === 'cdm')!.playerId).toBe(
      'h_sub_cm',
    )
    const picked = autoPickTeamLineup(state, 'home', LATER)
    const home = selectActiveWorkspace(picked).home
    expect(home.lineup.find((slot) => slot.key === 'st')!.x).toBe(0.8)
    expect(home.lineup.find((slot) => slot.key === 'cdm')!.playerId).toBe('h_cdm')
    expect(home.captainId).toBe('h_lb')
    expect(home.benchPlayerIds).toEqual(['h_sub_gk', 'h_sub_cm', 'h_sub_st'])
    const empty = baseState()
    expect(autoPickTeamLineup(empty, 'home', LATER)).toBe(empty)
  })

  it('moves lineup slots with clamping, keeps selection, and ignores no-ops', () => {
    const movedAt = '2026-12-18T10:10:00.000Z'
    let state = linkedElevenState()
    const st = homeSlot(state, 'st')
    state = selectLineupSlot(state, 'home', st.id)
    const awayBefore = selectActiveWorkspace(state).away
    const moved = moveTeamSlot(state, 'home', st.id, { x: 1.5, y: -0.4 }, movedAt)
    const slot = selectActiveWorkspace(moved).home.lineup.find((candidate) => candidate.id === st.id)!
    expect(slot.x).toBe(0.98)
    expect(slot.y).toBe(0.02)
    expect(slot.playerId).toBe(st.playerId)
    expect(selectSelectedSlot(moved)).toEqual({ side: 'home', slotId: st.id })
    expect(selectActiveWorkspace(moved).away).toBe(awayBefore)
    expect(state.session.updatedAt).toBe(LATER)
    expect(moved.session.updatedAt).toBe(movedAt)
    expect(moveTeamSlot(moved, 'home', st.id, { x: 5, y: -5 }, movedAt)).toBe(moved)
    expect(moveTeamSlot(state, 'home', 'slot_missing', { x: 0.5, y: 0.5 }, LATER)).toBe(state)
  })

  it('swaps starters with bench players, vacates slots and manages the captain', () => {
    let state = linkedElevenState()
    const lb = homeSlot(state, 'lb')
    const st = homeSlot(state, 'st')
    const swapped = swapTeamSlotWithBench(state, 'home', lb.id, 'h_sub_cm', LATER)
    const homeAfterSwap = selectActiveWorkspace(swapped).home
    expect(homeAfterSwap.lineup.find((slot) => slot.id === lb.id)!.playerId).toBe('h_sub_cm')
    expect(homeAfterSwap.benchPlayerIds[0]).toBe('h_lb')
    expect(homeAfterSwap.captainId).toBe('h_sub_cm')
    expect(swapTeamSlotWithBench(state, 'home', lb.id, 'h_lb', LATER)).toBe(state)
    expect(swapTeamSlotWithBench(state, 'home', 'slot_missing', 'h_sub_cm', LATER)).toBe(state)

    const vacated = vacateTeamSlot(state, 'home', st.id, LATER)
    expect(selectActiveWorkspace(vacated).home.lineup.find((slot) => slot.id === st.id)!.playerId).toBeNull()
    expect(selectActiveWorkspace(vacated).home.benchPlayerIds).toContain('h_st')
    expect(vacateTeamSlot(vacated, 'home', st.id, LATER)).toBe(vacated)
    expect(vacateTeamSlot(state, 'home', 'slot_missing', LATER)).toBe(state)

    const captained = setTeamCaptainForSide(state, 'home', 'h_cdm', LATER)
    expect(selectActiveWorkspace(captained).home.captainId).toBe('h_cdm')
    expect(setTeamCaptainForSide(captained, 'home', 'h_cdm', LATER)).toBe(captained)
    expect(setTeamCaptainForSide(state, 'home', 'h_sub_cm', LATER)).toBe(state)
    const cleared = setTeamCaptainForSide(captained, 'home', null, LATER)
    expect(selectActiveWorkspace(cleared).home.captainId).toBeNull()
    expect(setTeamCaptainForSide(cleared, 'home', null, LATER)).toBe(cleared)
  })

  it('selects slots, follows the side and stores the label mode per workspace', () => {
    const squad = makeSquad('sqd_home', 'Reds', 'RDS', fullRoster('h'))
    let state = baseState({ squads: [squad] })
    state = assignSquadToTeam(state, 'home', 'sqd_home', LATER)
    const st = homeSlot(state, 'st')
    const noSelection = clearSelectedSlot(state)
    expect(noSelection).toBe(state)
    expect(setActiveTeamSide(state, 'home')).toBe(state)

    state = selectLineupSlot(state, 'home', st.id)
    expect(selectSelectedSlot(state)).toEqual({ side: 'home', slotId: st.id })
    expect(state.activeTeamSide).toBe('home')
    expect(selectLineupSlot(state, 'home', st.id)).toBe(state)
    expect(selectLineupSlot(state, 'home', 'slot_missing')).toBe(state)
    expect(selectLineupSlot(state, 'away', 'slot_missing')).toBe(state)

    const awaySide = setActiveTeamSide(state, 'away')
    expect(awaySide.activeTeamSide).toBe('away')
    expect(selectSelectedSlot(awaySide)).toBeNull()
    expect(clearSelectedSlot(state).selectedSlot).toBeNull()

    const numbered = setPlayerLabelMode(state, 'number', LATER)
    expect(selectActiveWorkspace(numbered).display.playerLabelMode).toBe('number')
    expect(numbered.session.updatedAt).toBe(LATER)
    expect(setPlayerLabelMode(numbered, 'number', LATER)).toBe(numbered)
    expect(setPlayerLabelMode(numbered, 'bogus' as PlayerLabelMode, LATER)).toBe(numbered)

    const seven = activateFormat(numbered, '7-a-side', LATER)
    const named = setPlayerLabelMode(seven, 'name', LATER)
    expect(selectActiveWorkspace(named).display.playerLabelMode).toBe('name')
    const back = activateFormat(named, '11-a-side', LATER)
    expect(selectActiveWorkspace(back).display.playerLabelMode).toBe('number')
  })
})

describe('format switching with linked squads', () => {
  function seededState(): StudioState {
    const all = makeSquad('sqd_all', 'Reds', 'RDS', fullRoster('a'))
    const sevens = makeSquad('sqd_7', 'Sevens', 'SVN', sevenRoster('s'), '7-a-side', AWAY_COLORS)
    const futsal = makeSquad('sqd_5', 'Futsal Five', 'FUT', futsalRoster('f'), '5-a-side', AWAY_COLORS)
    return baseState({ squads: [all, sevens, futsal] })
  }

  it('builds lazily created workspaces from compatible linked squads with the new format default', () => {
    let state = seededState()
    state = assignSquadToTeam(state, 'home', 'sqd_all', LATER)
    const eleven = state.session.workspaces['11-a-side']!
    const elevenLineup = eleven.home.lineup

    state = activateFormat(state, '7-a-side', LATER)
    const seven = state.session.workspaces['7-a-side']!
    expect(state.session.workspaces['11-a-side']).toBe(eleven)
    expect(seven.home.squadId).toBe('sqd_all')
    expect(seven.home.name).toBe('Reds')
    expect(seven.home.formationId).toBe(getDefaultFormation('7-a-side').id)
    expect(seven.home.formationName).toBe('2-3-1')
    expect(seven.home.lineup).toHaveLength(7)
    expect(seven.home.lineup.every((slot) => slot.playerId !== null)).toBe(true)
    expect(seven.home.lineup[0]!.id).toBe(`lnp_${getDefaultFormation('7-a-side').id}_gk`)
    expect(seven.home.benchPlayerIds).toHaveLength(7)
    expect(seven.away.squadId).toBeNull()
    expect(seven.away.formationName).toBe('Unassigned')
    expect(seven.away.lineup).toEqual([])

    // Link the 7-a-side-only squad away, then open futsal.
    state = assignSquadToTeam(state, 'away', 'sqd_7', LATER)
    const sevenEdited = state.session.workspaces['7-a-side']!
    state = activateFormat(state, '5-a-side', LATER)
    const five = state.session.workspaces['5-a-side']!
    expect(five.home.squadId).toBe('sqd_all')
    expect(five.home.formationId).toBe(getDefaultFormation('5-a-side').id)
    expect(five.home.lineup).toHaveLength(5)
    expect(five.home.lineup.every((slot) => slot.playerId !== null)).toBe(true)
    // The 7-a-side-scoped squad is not compatible with futsal, so away stays empty.
    expect(five.away.squadId).toBeNull()
    expect(five.away.formationName).toBe('Unassigned')

    // Switching back restores the exact earlier workspace object and lineup.
    state = activateFormat(state, '7-a-side', LATER)
    expect(state.session.workspaces['7-a-side']).toBe(sevenEdited)
    expect(state.session.workspaces['7-a-side']!.away.squadId).toBe('sqd_7')
    state = activateFormat(state, '11-a-side', LATER)
    expect(state.session.workspaces['11-a-side']).toBe(eleven)
    expect(state.session.workspaces['11-a-side']!.home.lineup).toBe(elevenLineup)
  })

  it('never links a squad into an incompatible format and keeps pre-existing empty workspaces empty', () => {
    let state = seededState()
    // Create an empty 7-a-side workspace before any squad is linked.
    state = activateFormat(state, '7-a-side', LATER)
    const emptySeven = state.session.workspaces['7-a-side']!
    state = activateFormat(state, '11-a-side', LATER)
    state = assignSquadToTeam(state, 'home', 'sqd_all', LATER)
    state = activateFormat(state, '7-a-side', LATER)
    expect(state.session.workspaces['7-a-side']).toBe(emptySeven)
    expect(state.session.workspaces['7-a-side']!.home.squadId).toBeNull()

    // Link a futsal-scoped squad in futsal, then create an 11-a-side workspace from it.
    let futsalState = baseState({ squads: seededState().squads, initialFormat: '5-a-side' })
    futsalState = assignSquadToTeam(futsalState, 'away', 'sqd_5', LATER)
    expect(futsalState.session.workspaces['5-a-side']!.away.squadId).toBe('sqd_5')
    const freshEleven = activateFormat(futsalState, '11-a-side', LATER)
    expect(freshEleven.session.workspaces['11-a-side']!.away.squadId).toBeNull()
    expect(freshEleven.session.workspaces['11-a-side']!.home.squadId).toBeNull()
    expect(futsalState.session.workspaces['5-a-side']!.away.squadId).toBe('sqd_5')
  })

  it('clears slot selection when switching formats but keeps the active side', () => {
    const squad = makeSquad('sqd_home', 'Reds', 'RDS', fullRoster('h'))
    let state = baseState({ squads: [squad] })
    state = assignSquadToTeam(state, 'away', 'sqd_home', LATER)
    const awaySlot = state.session.workspaces['11-a-side']!.away.lineup[0]!
    state = selectLineupSlot(state, 'away', awaySlot.id)
    expect(state.activeTeamSide).toBe('away')
    expect(state.selectedSlot).not.toBeNull()
    const seven = activateFormat(state, '7-a-side', LATER)
    expect(seven.activeTeamSide).toBe('away')
    expect(seven.selectedSlot).toBeNull()
    expect(seven.session.workspaces['7-a-side']!.away.squadId).toBe('sqd_home')
  })
})
