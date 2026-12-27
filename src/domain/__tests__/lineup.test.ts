import { describe, expect, it } from 'vitest'
import { getDefaultFormation } from '../formationPresets'
import {
  SLOT_MAX,
  SLOT_MIN,
  buildLineupSnapshot,
  countAssignedPlayers,
  isSquadCompatibleWithFormat,
  moveSlotInLineup,
  pickLineupPlayers,
  positionFitScore,
  removePlayerFromTeam,
  setTeamCaptain,
  sortPlayersByNumber,
  swapSlotWithBench,
  vacateSlot,
  validatePlayerDraft,
  validateSquadDraft,
} from '../lineup'
import type { PlayerDraft, SquadDraft } from '../lineup'
import type { Player, PlayerPosition } from '../player'
import type { Squad } from '../squad'
import { createDefaultTeamTactics } from '../tactics'
import type { TeamSetup } from '../session'

const NOW = '2026-12-18T10:00:00.000Z'

interface PlayerSeed {
  id?: string
  name?: string
  number: number
  position: PlayerPosition
  secondary?: PlayerPosition | null
  role?: string
}

function makePlayer(seed: PlayerSeed): Player {
  return {
    id: seed.id ?? `ply_${seed.number}_${seed.position.toLowerCase()}`,
    teamId: 'sqd_test',
    fullName: seed.name ?? `Player ${seed.number}`,
    shirtNumber: seed.number,
    mainPosition: seed.position,
    secondaryPosition: seed.secondary ?? null,
    tacticalRole: seed.role ?? '',
    photoUrl: null,
    attributes: {},
  }
}

const SQUAD_PLAYERS: Player[] = [
  makePlayer({ id: 'p_gk', number: 1, position: 'GK' }),
  makePlayer({ id: 'p_lb', number: 3, position: 'LB' }),
  makePlayer({ id: 'p_lcb', number: 4, position: 'LCB' }),
  makePlayer({ id: 'p_rcb', number: 5, position: 'RCB' }),
  makePlayer({ id: 'p_rb', number: 2, position: 'RB' }),
  makePlayer({ id: 'p_cdm', number: 6, position: 'CDM' }),
  makePlayer({ id: 'p_lcm', number: 8, position: 'CM' }),
  makePlayer({ id: 'p_rcm', number: 10, position: 'CM' }),
  makePlayer({ id: 'p_lw', number: 11, position: 'LW' }),
  makePlayer({ id: 'p_st', number: 9, position: 'ST' }),
  makePlayer({ id: 'p_rw', number: 7, position: 'RW' }),
  makePlayer({ id: 'p_sub_st', number: 19, position: 'ST' }),
  makePlayer({ id: 'p_sub_cm', number: 14, position: 'CM' }),
  makePlayer({ id: 'p_sub_gk', number: 13, position: 'GK' }),
]

function makeSquad(players: Player[], id = 'sqd_test'): Squad {
  return {
    id,
    name: 'Test Squad',
    shortName: 'TST',
    colors: { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' },
    formatScope: 'all',
    players,
    notes: '',
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function baseTeam(overrides: Partial<TeamSetup> = {}): TeamSetup {
  return {
    squadId: null,
    name: 'Home',
    shortName: 'HOM',
    colors: { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' },
    formationId: null,
    formationName: 'Unassigned',
    lineup: [],
    benchPlayerIds: [],
    captainId: null,
    tactics: createDefaultTeamTactics(),
    ...overrides,
  }
}

describe('squad draft validation', () => {
  const valid: SquadDraft = {
    name: 'First XI',
    shortName: 'FXI',
    colors: { primary: '#2FBF7A', secondary: '#0B1F16', goalkeeper: '#F2C14E' },
    formatScope: 'all',
    notes: 'Saturday league',
  }

  it('accepts a well-formed squad', () => {
    expect(validateSquadDraft(valid, [])).toEqual({ valid: true, errors: {} })
  })

  it('accepts compressed JPEG squad images and rejects oversized or unsupported image data', () => {
    const image = `data:image/jpeg;base64,${'A'.repeat(2_700_000)}`
    expect(validateSquadDraft({ ...valid, photoUrl: image }, []).valid).toBe(true)
    expect(validateSquadDraft({ ...valid, photoUrl: `data:image/png;base64,${'A'.repeat(2_700_000)}` }, []).errors.photoUrl).toMatch(/compressed JPEG/)
    expect(validateSquadDraft({ ...valid, photoUrl: `data:image/jpeg;base64,${'A'.repeat(2_800_001)}` }, []).valid).toBe(false)
  })

  it('requires a unique name, case-insensitively, ignoring the edited squad itself', () => {
    const existing = makeSquad([], 'sqd_a')
    existing.name = 'First XI'
    const duplicate = validateSquadDraft(valid, [existing])
    expect(duplicate.valid).toBe(false)
    expect(duplicate.errors.name).toMatch(/already exists/)
    expect(validateSquadDraft(valid, [existing], 'sqd_a').valid).toBe(true)
    expect(validateSquadDraft({ ...valid, name: '   ' }, []).errors.name).toMatch(/required/)
    expect(validateSquadDraft({ ...valid, name: 'x'.repeat(61) }, []).errors.name).toMatch(/60/)
  })

  it('validates short name length, hex colours, format scope and notes', () => {
    expect(validateSquadDraft({ ...valid, shortName: 'A' }, []).errors.shortName).toMatch(/2–4/)
    expect(validateSquadDraft({ ...valid, shortName: 'ABCDE' }, []).errors.shortName).toMatch(/2–4/)
    expect(
      validateSquadDraft({ ...valid, colors: { ...valid.colors, primary: 'green' } }, []).errors
        .colors,
    ).toMatch(/hex/)
    expect(
      validateSquadDraft({ ...valid, formatScope: '9-a-side' as SquadDraft['formatScope'] }, [])
        .errors.formatScope,
    ).toMatch(/format scope/)
    expect(validateSquadDraft({ ...valid, notes: 'n'.repeat(301) }, []).errors.notes).toMatch(/300/)
  })
})

describe('player draft validation', () => {
  const existing = [makePlayer({ id: 'ply_a', number: 9, position: 'ST' })]
  const valid: PlayerDraft = {
    fullName: 'Ada Striker',
    shirtNumber: 10,
    mainPosition: 'ST',
    secondaryPosition: 'CF',
    tacticalRole: 'Pressing forward',
    photoUrl: null,
    attributes: { pace: 88, shooting: 91 },
  }

  it('accepts a complete player and a minimal one', () => {
    expect(validatePlayerDraft(valid, existing)).toEqual({ valid: true, errors: {} })
    expect(
      validatePlayerDraft(
        {
          fullName: 'Minimal',
          shirtNumber: 1,
          mainPosition: 'GK',
          secondaryPosition: null,
          tacticalRole: '',
          photoUrl: null,
          attributes: {},
        },
        existing,
      ),
    ).toEqual({ valid: true, errors: {} })
  })

  it('rejects blank or overlong names', () => {
    expect(validatePlayerDraft({ ...valid, fullName: '  ' }, existing).errors.fullName).toMatch(
      /required/,
    )
    expect(
      validatePlayerDraft({ ...valid, fullName: 'x'.repeat(81) }, existing).errors.fullName,
    ).toMatch(/80/)
  })

  it('enforces whole shirt numbers 1–99 and rejects duplicates except for the edited player', () => {
    for (const shirtNumber of [0, 100, 1.5, Number.NaN]) {
      expect(validatePlayerDraft({ ...valid, shirtNumber }, existing).errors.shirtNumber).toMatch(
        /whole number from 1 to 99/,
      )
    }
    expect(validatePlayerDraft({ ...valid, shirtNumber: 9 }, existing).errors.shirtNumber).toMatch(
      /already used by Player 9/,
    )
    expect(
      validatePlayerDraft({ ...valid, fullName: 'Player 9', shirtNumber: 9 }, existing, 'ply_a')
        .valid,
    ).toBe(true)
    expect(validatePlayerDraft({ ...valid, shirtNumber: 99 }, existing).valid).toBe(true)
    expect(validatePlayerDraft({ ...valid, shirtNumber: 1 }, existing).valid).toBe(true)
  })

  it('validates positions, secondary position clash and tactical role length', () => {
    expect(
      validatePlayerDraft(
        { ...valid, mainPosition: 'SWEEPER' as PlayerPosition },
        existing,
      ).errors.mainPosition,
    ).toMatch(/valid main position/)
    expect(
      validatePlayerDraft({ ...valid, secondaryPosition: 'ST' }, existing).errors.secondaryPosition,
    ).toMatch(/differ/)
    expect(
      validatePlayerDraft({ ...valid, tacticalRole: 'r'.repeat(61) }, existing).errors.tacticalRole,
    ).toMatch(/60/)
  })

  it('accepts image data URLs and http(s) URLs but rejects other or oversized photo values', () => {
    expect(
      validatePlayerDraft({ ...valid, photoUrl: 'data:image/png;base64,AAAA' }, existing).valid,
    ).toBe(true)
    expect(
      validatePlayerDraft({ ...valid, photoUrl: 'https://example.com/a.jpg' }, existing).valid,
    ).toBe(true)
    expect(validatePlayerDraft({ ...valid, photoUrl: 'javascript:alert(1)' }, existing).errors.photoUrl).toMatch(
      /supported JPEG, PNG or WebP image/,
    )
    expect(
      validatePlayerDraft({ ...valid, photoUrl: `data:image/png;base64,${'A'.repeat(600_001)}` }, existing)
        .errors.photoUrl,
    ).toMatch(/too large/)
  })

  it('accepts whole attributes 0–100 and rejects invalid values or keys', () => {
    expect(
      validatePlayerDraft({ ...valid, attributes: { pace: 0, goalkeeping: 100 } }, existing).valid,
    ).toBe(true)
    for (const attributes of [{ pace: 101 }, { pace: -1 }, { pace: 50.5 }]) {
      expect(validatePlayerDraft({ ...valid, attributes }, existing).errors.attributes).toMatch(
        /whole numbers between 0 and 100/,
      )
    }
    expect(
      validatePlayerDraft(
        { ...valid, attributes: { leadership: 80 } as PlayerDraft['attributes'] },
        existing,
      ).errors.attributes,
    ).toMatch(/Unknown attribute/)
  })
})

describe('squad compatibility and position fit', () => {
  it('treats format-scoped squads as compatible only with that format', () => {
    const all = makeSquad([])
    const futsal = { ...makeSquad([]), formatScope: '5-a-side' as const }
    expect(isSquadCompatibleWithFormat(all, '11-a-side')).toBe(true)
    expect(isSquadCompatibleWithFormat(futsal, '5-a-side')).toBe(true)
    expect(isSquadCompatibleWithFormat(futsal, '11-a-side')).toBe(false)
  })

  it('scores exact, secondary, related, unrelated and goalkeeper fits', () => {
    const cb = makePlayer({ number: 4, position: 'CB' })
    const cdm = makePlayer({ number: 6, position: 'CDM' })
    const st = makePlayer({ number: 9, position: 'ST' })
    const gk = makePlayer({ number: 1, position: 'GK' })
    expect(positionFitScore('CB', cb)).toBe(100)
    expect(positionFitScore('CB', cdm)).toBe(55)
    expect(positionFitScore('CB', st)).toBe(12)
    expect(positionFitScore('CDM', makePlayer({ number: 8, position: 'CM', secondary: 'CDM' }))).toBe(85)
    expect(positionFitScore('GK', gk)).toBe(100)
    expect(positionFitScore('GK', st)).toBe(0)
    expect(positionFitScore('CB', gk)).toBe(0)
  })
})

describe('automatic lineup selection', () => {
  const formation = getDefaultFormation('11-a-side')

  it('picks the best positional fit for every slot and leaves the rest on the bench', () => {
    const squad = makeSquad(SQUAD_PLAYERS)
    const snapshot = buildLineupSnapshot(formation, squad)
    const byKey = Object.fromEntries(snapshot.lineup.map((slot) => [slot.key, slot.playerId]))
    expect(byKey).toMatchObject({
      gk: 'p_gk',
      lb: 'p_lb',
      lcb: 'p_lcb',
      rcb: 'p_rcb',
      rb: 'p_rb',
      cdm: 'p_cdm',
      lcm: 'p_lcm',
      rcm: 'p_rcm',
      lw: 'p_lw',
      st: 'p_st',
      rw: 'p_rw',
    })
    expect(snapshot.assignedCount).toBe(11)
    expect(snapshot.missingCount).toBe(0)
    // Bench is sorted by shirt number, not squad insertion order.
    expect(snapshot.benchPlayerIds).toEqual(['p_sub_gk', 'p_sub_cm', 'p_sub_st'])
    // The armband defaults to the first outfield starter in formation order.
    expect(snapshot.captainId).toBe('p_lb')
    expect(snapshot.lineup.map((slot) => slot.id)).toEqual(
      formation.slots.map((slot) => `lnp_${formation.id}_${slot.key}`),
    )
    expect(snapshot.lineup.every((slot) => slot.instruction.duty === 'support')).toBe(true)
  })

  it('snapshots slots so later formation edits do not leak into the lineup', () => {
    const squad = makeSquad(SQUAD_PLAYERS)
    const snapshot = buildLineupSnapshot(formation, squad)
    const xBefore = snapshot.lineup.find((slot) => slot.key === 'st')!.x
    const mutated = { ...formation, slots: formation.slots.map((slot) => ({ ...slot, x: 0.01 })) }
    const second = buildLineupSnapshot(mutated, squad)
    expect(snapshot.lineup.find((slot) => slot.key === 'st')!.x).toBe(xBefore)
    expect(second.lineup.find((slot) => slot.key === 'st')!.x).toBe(0.01)
  })

  it('keeps an honest empty lineup when no squad or fewer players are available', () => {
    const empty = buildLineupSnapshot(formation, null)
    expect(empty.lineup).toHaveLength(11)
    expect(empty.lineup.every((slot) => slot.playerId === null)).toBe(true)
    expect(empty.assignedCount).toBe(0)
    expect(empty.missingCount).toBe(11)
    expect(empty.benchPlayerIds).toEqual([])
    expect(empty.captainId).toBeNull()

    const shortSquad = makeSquad([
      makePlayer({ id: 'only_gk', number: 1, position: 'GK' }),
      makePlayer({ id: 'only_st', number: 9, position: 'ST' }),
    ])
    const partial = buildLineupSnapshot(formation, shortSquad)
    expect(partial.assignedCount).toBe(2)
    expect(partial.missingCount).toBe(9)
    expect(partial.lineup.find((slot) => slot.key === 'gk')!.playerId).toBe('only_gk')
    expect(partial.lineup.find((slot) => slot.key === 'st')!.playerId).toBe('only_st')
    expect(partial.captainId).toBe('only_st')
    expect(partial.benchPlayerIds).toEqual([])
  })

  it('breaks fit ties by shirt number then name and never selects a player twice', () => {
    const twoStrikers = makeSquad([
      makePlayer({ id: 'st_a', name: 'Zed', number: 17, position: 'ST' }),
      makePlayer({ id: 'st_b', name: 'Amy', number: 9, position: 'ST' }),
    ])
    const formationSeven = getDefaultFormation('7-a-side')
    const picked = pickLineupPlayers(formationSeven, twoStrikers)
    expect(picked.filter((id) => id === 'st_b')).toHaveLength(1)
    expect(picked.filter((id) => id === 'st_a')).toHaveLength(0)
  })

  it('never forces unrelated players or outfielders into unsuitable slots', () => {
    const keepersOnly = makeSquad([
      makePlayer({ id: 'gk_a', number: 1, position: 'GK' }),
      makePlayer({ id: 'gk_b', number: 13, position: 'GK' }),
    ])
    const fromKeepers = buildLineupSnapshot(formation, keepersOnly)
    expect(fromKeepers.lineup.filter((slot) => slot.playerId !== null)).toHaveLength(1)
    expect(fromKeepers.assignedCount).toBe(1)
    expect(fromKeepers.missingCount).toBe(10)
    expect(fromKeepers.benchPlayerIds).toEqual(['gk_b'])

    const noKeeper = makeSquad(SQUAD_PLAYERS.filter((player) => player.mainPosition !== 'GK'))
    const fromOutfield = buildLineupSnapshot(formation, noKeeper)
    expect(fromOutfield.lineup.find((slot) => slot.key === 'gk')!.playerId).toBeNull()
    expect(fromOutfield.assignedCount).toBe(10)
    expect(fromOutfield.missingCount).toBe(1)
    expect(fromOutfield.benchPlayerIds).toEqual(['p_sub_cm', 'p_sub_st'])
  })

  it('honours a preferred captain only when that player starts', () => {
    const squad = makeSquad(SQUAD_PLAYERS)
    expect(buildLineupSnapshot(formation, squad, 'p_cdm').captainId).toBe('p_cdm')
    expect(buildLineupSnapshot(formation, squad, 'p_sub_cm').captainId).toBe('p_lb')
  })
})

describe('manual lineup operations', () => {
  const squad = makeSquad(SQUAD_PLAYERS)
  const formation = getDefaultFormation('11-a-side')

  function builtTeam(): TeamSetup {
    const snap = buildLineupSnapshot(formation, squad)
    return baseTeam({
      squadId: squad.id,
      formationId: formation.id,
      formationName: formation.name,
      lineup: snap.lineup,
      benchPlayerIds: snap.benchPlayerIds,
      captainId: snap.captainId,
    })
  }

  it('moves a slot inside the pitch with clamping and 4-decimal rounding', () => {
    const team = builtTeam()
    const target = team.lineup.find((slot) => slot.key === 'st')!
    const moved = moveSlotInLineup(team.lineup, target.id, { x: 1.4, y: -0.2 })
    const updated = moved.find((slot) => slot.id === target.id)!
    expect(updated.x).toBe(SLOT_MAX)
    expect(updated.y).toBe(SLOT_MIN)
    expect(updated.playerId).toBe(target.playerId)
    expect(target.x).not.toBe(SLOT_MAX)

    const rounded = moveSlotInLineup(team.lineup, target.id, { x: 0.123456, y: 0.654321 })
    expect(rounded.find((slot) => slot.id === target.id)).toMatchObject({ x: 0.1235, y: 0.6543 })

    // No-op moves return the exact same array reference.
    expect(moveSlotInLineup(team.lineup, target.id, { x: target.x, y: target.y })).toBe(team.lineup)
    expect(moveSlotInLineup(team.lineup, 'lnp_missing', { x: 0.5, y: 0.5 })).toBe(team.lineup)
  })

  it('swaps a starter with a bench player and passes the armband if the captain leaves', () => {
    const team = builtTeam()
    const slot = team.lineup.find((candidate) => candidate.key === 'lb')!
    expect(team.captainId).toBe('p_lb')
    const swapped = swapSlotWithBench(team, slot.id, 'p_sub_cm')
    expect(swapped.lineup.find((candidate) => candidate.id === slot.id)!.playerId).toBe('p_sub_cm')
    expect(swapped.benchPlayerIds[0]).toBe('p_lb')
    expect(swapped.benchPlayerIds).not.toContain('p_sub_cm')
    expect(swapped.captainId).toBe('p_sub_cm')
    expect(team.lineup.find((candidate) => candidate.id === slot.id)!.playerId).toBe('p_lb')
  })

  it('fills an empty slot from the bench without creating a new bench entry', () => {
    const team = builtTeam()
    const slot = team.lineup.find((candidate) => candidate.key === 'st')!
    const vacated = vacateSlot(team, slot.id)
    expect(vacated.lineup.find((candidate) => candidate.id === slot.id)!.playerId).toBeNull()
    expect(vacated.benchPlayerIds).toContain('p_st')
    expect(vacated.benchPlayerIds).toHaveLength(4)
    expect(vacated.captainId).toBe(team.captainId)

    const refilled = swapSlotWithBench(vacated, slot.id, 'p_st')
    expect(refilled.lineup.find((candidate) => candidate.id === slot.id)!.playerId).toBe('p_st')
    expect(refilled.benchPlayerIds).toHaveLength(3)
    expect(refilled.benchPlayerIds).not.toContain('p_st')
  })

  it('rejects swaps for unknown slots or players who are not on the bench', () => {
    const team = builtTeam()
    const slot = team.lineup[0]!
    expect(() => swapSlotWithBench(team, 'lnp_missing', 'p_sub_cm')).toThrow(/not found/)
    expect(() => swapSlotWithBench(team, slot.id, 'p_lb')).toThrow(/not on the bench/)
    expect(() => swapSlotWithBench(team, slot.id, 'p_gk')).toThrow(/not on the bench/)
  })

  it('sets, clears and validates the captain', () => {
    const team = builtTeam()
    expect(setTeamCaptain(team, 'p_cdm').captainId).toBe('p_cdm')
    expect(setTeamCaptain(team, 'p_cdm').captainId).toBe('p_cdm')
    expect(setTeamCaptain(team, null).captainId).toBeNull()
    expect(setTeamCaptain(team, null).captainId).toBeNull()
    expect(() => setTeamCaptain(team, 'p_sub_cm')).toThrow(/starting lineup/)
  })

  it('cleans lineup, bench and armband references when a player is deleted', () => {
    const team = builtTeam()
    const cleaned = removePlayerFromTeam(team, 'p_st')
    expect(cleaned.lineup.find((slot) => slot.key === 'st')!.playerId).toBeNull()
    expect(countAssignedPlayers(cleaned)).toBe(10)
    const captainRemoved = removePlayerFromTeam(team, 'p_lb')
    expect(captainRemoved.captainId).toBeNull()
    const benchRemoved = removePlayerFromTeam(team, 'p_sub_cm')
    expect(benchRemoved.benchPlayerIds).not.toContain('p_sub_cm')
    expect(removePlayerFromTeam(team, 'ply_unrelated')).toBe(team)
  })

  it('sorts players by shirt number then name', () => {
    const sorted = sortPlayersByNumber([
      makePlayer({ id: 'a', name: 'Zed', number: 7, position: 'RW' }),
      makePlayer({ id: 'b', name: 'Amy', number: 7, position: 'RW' }),
      makePlayer({ id: 'c', name: 'One', number: 1, position: 'GK' }),
    ])
    expect(sorted.map((player) => player.id)).toEqual(['c', 'b', 'a'])
  })
})
