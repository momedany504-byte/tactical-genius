import { describe, expect, it } from 'vitest'
import { createPitchConfiguration, DEFAULT_AWAY_COLORS, DEFAULT_BALL_SCALE, DEFAULT_HOME_COLORS, getDefaultFormation, MATCH_FORMAT_IDS } from '@/domain'
import type { MatchFormatId, PlayerDuty, PlayerInstructionTag, SimulationKeyframe, Squad, TeamSide } from '@/domain'
import { createInitialStudioState } from '@/store/studioState'
import { createTeamSetupForSquad } from '@/store/studioTeamSetup'
import { createSimulationScenario, parseSimulationScenario, validateSimulationScenario } from '../scenario'
import { compareSimulationRuns, simulateScenario } from '../engine'
import { distance } from '../geometry'
import { STUDIO_KEYFRAME_PLAYBACK_FPS } from '../studioKeyframes'

const date = '2026-12-18T00:00:00.000Z'
function baseSetup(format: MatchFormatId = '11-a-side') {
  const formation = getDefaultFormation(format)
  const squads: Squad[] = (['home', 'away'] as const).map((side) => ({
    id: `squad-${side}`, name: `${side} test squad`, shortName: side === 'home' ? 'HOM' : 'AWY', formatScope: 'all',
    colors: side === 'home' ? DEFAULT_HOME_COLORS : DEFAULT_AWAY_COLORS, notes: '', createdAt: date, updatedAt: date,
    players: formation.slots.map((slot, index) => ({ id: `${side}-player-${index}`, teamId: `squad-${side}`, fullName: `${side} player ${index}`, shirtNumber: index + 1,
      mainPosition: slot.position, secondaryPosition: null, tacticalRole: '', photoUrl: null, attributes: {} })),
  }))
  const workspace = createInitialStudioState({ initialFormat: format }).session.workspaces[format]!
  workspace.home = createTeamSetupForSquad(format, squads[0]!)
  workspace.away = createTeamSetupForSquad(format, squads[1]!)
  return { squads, workspace }
}
function fixture(format: MatchFormatId = '11-a-side') {
  const { squads, workspace } = baseSetup(format)
  return createSimulationScenario(workspace, squads, { id: 'scenario-test', name: 'Rehearsal', createdAt: date, ballStart: { x: 0.5, y: 0.5 }, possession: 'home', duration: 30, tickSeconds: 0.5, seed: 42 })
}
function singleTeamFixture(
  format: MatchFormatId,
  side: TeamSide,
  options: { singlePlayer?: boolean } = {},
): ReturnType<typeof fixture> {
  const { squads, workspace } = baseSetup(format)
  const other: TeamSide = side === 'home' ? 'away' : 'home'
  const populated = squads.find((squad) => squad.id === `squad-${side}`)!
  const empty = squads.find((squad) => squad.id === `squad-${other}`)!
  let lineupSquad: Squad = populated
  if (options.singlePlayer) {
    const player = populated.players.find((item) => item.mainPosition === 'CM')
      ?? populated.players.find((item) => item.mainPosition !== 'GK')
      ?? populated.players[0]!
    lineupSquad = { ...populated, players: [{ ...player }] }
  }
  workspace[side] = createTeamSetupForSquad(format, lineupSquad)
  workspace[other] = createTeamSetupForSquad(format, { ...empty, players: [] })
  const squadPool = options.singlePlayer ? [lineupSquad, empty] : squads
  return createSimulationScenario(workspace, squadPool, {
    id: `scenario-${side}-only-${format}`, name: `${side} only`, createdAt: date,
    ballStart: { x: 0.5, y: 0.5 }, possession: side, duration: 12, tickSeconds: 0.5, seed: 7,
  })
}
const emptyMetrics = () => ({ possessionSeconds: 0, attemptedPasses: 0, completedPasses: 0, turnoversWon: 0, presses: 0, finalThirdEntries: 0, zoneEntries: 0, distanceMeters: 0 })

describe('deterministic tactical rehearsal', () => {
  it('produces identical frames and events without mutating the snapshot', () => {
    const scenario = fixture()
    const before = JSON.stringify(scenario)
    const first = simulateScenario(scenario)
    expect(simulateScenario(scenario)).toEqual(first)
    expect(JSON.stringify(scenario)).toBe(before)
    expect(first.frames).toHaveLength(61)
    expect(first.events.some((event) => event.kind === 'pass')).toBe(true)
  })

  it('plays saved Studio keyframes with Simulation Mode interpolation and never runs the procedural engine instead', () => {
    const scenario = fixture()
    const { length, width } = scenario.workspace.pitch.dimensions
    scenario.workspace.equipment = [
      { id: 'cone-1', type: 'cone', label: 'Cones', x: 0.2, y: 0.2, rotation: 0, color: '#F59E0B' },
    ]
    const poses = (offset: number): Record<string, [number, number]> => Object.fromEntries(
      scenario.participants.map((participant, index) => [
        participant.playerId,
        [0.1 + (index % 4) * 0.1 + offset, 0.2 + Math.floor(index / 4) * 0.05] as [number, number],
      ]),
    )
    const keyframes: SimulationKeyframe[] = [
      {
        id: 'kf-1', duration: 2, players: poses(0), ball: { x: 0.33, y: 0.41 },
        equipment: { 'cone-1': [0.3, 0.4, 45] }, hiddenDrawings: ['zone-1'],
      },
      {
        id: 'kf-2', duration: 1.5, players: poses(0.03), ball: { x: 0.52, y: 0.5 },
        equipment: { 'cone-1': [0.35, 0.45, 90] }, hiddenDrawings: [],
      },
    ]
    scenario.workspace.simulation = { frames: keyframes }

    const run = simulateScenario(scenario)

    expect(run.source).toBe('studio-keyframes')
    expect(run.durationSeconds).toBe(3.5)
    expect(run.frames).toHaveLength(Math.ceil(3.5 * STUDIO_KEYFRAME_PLAYBACK_FPS) + 1)
    expect(run.frames[0]!.time).toBe(0)
    expect(run.frames[1]!.time).toBeCloseTo(1 / STUDIO_KEYFRAME_PLAYBACK_FPS, 8)
    expect(run.frames.at(-1)!.time).toBeCloseTo(3.5, 8)
    expect(run.events).toEqual([])
    expect(run.metrics.home.possessionSeconds + run.metrics.away.possessionSeconds).toBeCloseTo(3.5, 8)
    expect(run.frames[0]!.hiddenDrawings).toEqual(['zone-1'])
    expect(run.frames.at(-1)!.hiddenDrawings).toEqual([])
    expect(run.frames[0]!.equipment).toEqual({ 'cone-1': [0.3, 0.4, 45] })
    expect(run.frames.at(-1)!.equipment).toEqual({ 'cone-1': [0.35, 0.45, 90] })
    expect(run.frames[0]!.ball).toEqual({ x: 0.33 * length, y: 0.41 * width })
    expect(run.frames.at(-1)!.ball).toEqual({ x: 0.52 * length, y: 0.5 * width })

    for (const [index, participant] of scenario.participants.entries()) {
      const first = run.frames[0]!.players.find((player) => player.id === participant.id)!
      const second = run.frames.at(-1)!.players.find((player) => player.id === participant.id)!
      expect(first.x).toBeCloseTo((0.1 + (index % 4) * 0.1) * length, 8)
      expect(first.y).toBeCloseTo((0.2 + Math.floor(index / 4) * 0.05) * width, 8)
      expect(second.x).toBeCloseTo((0.13 + (index % 4) * 0.1) * length, 8)
      expect(second.y).toBeCloseTo(first.y, 8)
    }

    // Halfway through the first keyframe's 2 s duration, the shared Studio
    // interpolation helper eases every position, ball and rotation smoothly.
    const midpoint = run.frames.find((frame) => Math.abs(frame.time - 1) < 1e-8)!
    for (const [index, participant] of scenario.participants.entries()) {
      const sampled = midpoint.players.find((player) => player.id === participant.id)!
      expect(sampled.x).toBeCloseTo((0.115 + (index % 4) * 0.1) * length, 8)
      expect(sampled.y).toBeCloseTo((0.2 + Math.floor(index / 4) * 0.05) * width, 8)
    }
    // The free ball releases quickly and decelerates over the ground (ease-out at t = 0.5 → 0.75).
    expect(midpoint.ball.x).toBeCloseTo((0.33 + (0.52 - 0.33) * 0.75) * length, 8)
    expect(midpoint.ball.y).toBeCloseTo((0.41 + (0.5 - 0.41) * 0.75) * width, 8)
    const midpointCone = midpoint.equipment?.['cone-1']
    expect(midpointCone?.[0]).toBeCloseTo(0.325, 10)
    expect(midpointCone?.[1]).toBeCloseTo(0.425, 10)
    expect(midpointCone?.[2]).toBeCloseTo(67.5, 10)
  })

  it.each(MATCH_FORMAT_IDS)('keeps every position in bounds and respects speed for %s', (format) => {
    const scenario = fixture(format)
    const run = simulateScenario(scenario)
    const { length, width } = scenario.workspace.pitch.dimensions
    expect(run.frames[0]!.ball).toEqual({ x: length / 2, y: width / 2 })
    for (const [index, frame] of run.frames.entries()) {
      for (const position of [...frame.players, frame.ball]) {
        expect(Number.isFinite(position.x) && Number.isFinite(position.y)).toBe(true)
        expect(position.x).toBeGreaterThanOrEqual(0); expect(position.x).toBeLessThanOrEqual(length)
        expect(position.y).toBeGreaterThanOrEqual(0); expect(position.y).toBeLessThanOrEqual(width)
      }
      if (!index) continue
      const previous = run.frames[index - 1]!
      for (const player of frame.players) expect(distance(player, previous.players.find((p) => p.id === player.id)!)).toBeLessThanOrEqual(scenario.parameters.playerSpeed * (frame.time - previous.time) + 1e-8)
    }
  })

  it.each(MATCH_FORMAT_IDS)('moves Attack duty and high-impact attacking tags clearly forward in %s without leaving the pitch', (format) => {
    const scenario = fixture(format)
    scenario.duration = 10
    // A controlled possession phase isolates instruction movement from turnover noise.
    scenario.parameters = { ...scenario.parameters, passInterval: 10, tackleRadius: 0.2 }
    const { length, width } = scenario.workspace.pitch.dimensions
    const attacker = scenario.participants
      .filter((participant) => participant.side === 'home' && !participant.goalkeeper)
      .sort((a, b) => b.start.x - a.start.x || a.id.localeCompare(b.id))[0]!
    const attackerSlot = scenario.workspace.home.lineup.find((slot) => slot.id === attacker.slotId)!
    const meanDepthWith = (duty: PlayerDuty, tags: readonly PlayerInstructionTag[]): number => {
      attacker.instruction = { ...attacker.instruction, duty, tags: [...tags] }
      attackerSlot.instruction = structuredClone(attacker.instruction)
      const run = simulateScenario(scenario)
      for (const frame of run.frames) {
        for (const position of [...frame.players, frame.ball]) {
          expect(position.x).toBeGreaterThanOrEqual(0)
          expect(position.y).toBeGreaterThanOrEqual(0)
          expect(position.x).toBeLessThanOrEqual(length)
          expect(position.y).toBeLessThanOrEqual(width)
        }
      }
      return run.frames.reduce((sum, frame) => sum + frame.players.find((player) => player.id === attacker.id)!.x / length, 0) / run.frames.length
    }

    const support = meanDepthWith('support', [])
    const defend = meanDepthWith('defend', [])
    const attack = meanDepthWith('attack', [])
    expect(attack - support).toBeGreaterThan(0.04)
    expect(support - defend).toBeGreaterThan(0.04)

    for (const tag of ['push-higher', 'run-in-behind', 'stay-forward'] as const) {
      const advanced = meanDepthWith('attack', [tag])
      expect(advanced - support, tag).toBeGreaterThan(0.04)
      expect(advanced - defend, tag).toBeGreaterThan(0.04)
    }
  })

  it('derives possession, passes, turnovers and player distances from the produced run', () => {
    const scenario = fixture('5-a-side')
    const run = simulateScenario(scenario)
    expect(run.metrics.home.possessionSeconds + run.metrics.away.possessionSeconds).toBeCloseTo(scenario.duration, 7)
    for (const side of ['home', 'away'] as const) {
      expect(run.metrics[side].attemptedPasses).toBe(run.events.filter((e) => e.side === side && e.kind === 'pass').length)
      expect(run.metrics[side].completedPasses).toBe(run.events.filter((e) => e.side === side && e.kind === 'reception').length)
      expect(run.metrics[side].turnoversWon).toBe(run.events.filter((e) => e.side === side && e.kind === 'turnover').length)
    }
    for (const player of scenario.participants) {
      let travelled = 0
      for (let index = 1; index < run.frames.length; index += 1) travelled += distance(run.frames[index - 1]!.players.find((p) => p.id === player.id)!, run.frames[index]!.players.find((p) => p.id === player.id)!)
      expect(run.playerDistances[player.id]).toBeCloseTo(travelled, 7)
    }
    expect(run.events.every((e) => !e.actorId || scenario.participants.some((p) => p.id === e.actorId))).toBe(true)
  })

  it('high pressing and a coach-drawn pressing zone trigger earlier engagement', () => {
    const low = fixture()
    low.duration = 5
    low.workspace.away.tactics.pressing = 'low'
    low.participants = low.participants.map((player) => ({ ...player, goalkeeper: false, start: { x: player.side === 'home' ? 0.5 : 0.5 + 12 / low.workspace.pitch.dimensions.length, y: 0.5 } }))
    for (const player of low.participants) {
      const slot = low.workspace[player.side].lineup.find((item) => item.id === player.slotId)!
      slot.position = 'CM'
      slot.x = player.side === 'home' ? player.start.x : 1 - player.start.x
      slot.y = 0.5
      player.start.x = player.side === 'home' ? slot.x : 1 - slot.x
    }
    const high = structuredClone(low)
    high.workspace.away.tactics.pressing = 'high'
    const zone = structuredClone(low)
    zone.workspace.drawings.push({ id: 'press-zone', kind: 'pressing-zone', team: 'away', label: null, createdAt: date,
      points: [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, { x: 0.6, y: 0.6 }, { x: 0.4, y: 0.6 }], style: { color: '#ff0000', lineWidthMeters: 0.1, dashed: false, opacity: 0.3 } })
    const firstPress = (scenario: typeof low) => simulateScenario(scenario).events.find((e) => e.kind === 'press' && e.side === 'away')?.time ?? Infinity
    expect(firstPress(high)).toBe(0.5)
    expect(firstPress(zone)).toBe(0.5)
    expect(firstPress(low)).toBeGreaterThan(0.5)
  })

  it.each(MATCH_FORMAT_IDS)('ignores goalkeeper-only instructions carried by outfielders in %s', (format) => {
    const scenario = fixture(format)
    scenario.duration = 8
    const baseline = simulateScenario(scenario)
    const tagged = structuredClone(scenario)
    for (const participant of tagged.participants.filter((player) => !player.goalkeeper)) {
      participant.instruction = { ...participant.instruction, tags: ['sweeper-keeper', 'fly-keeper-join-build-up'] }
      const slot = tagged.workspace[participant.side].lineup.find((item) => item.id === participant.slotId)!
      slot.instruction = structuredClone(participant.instruction)
    }
    expect(simulateScenario(tagged)).toEqual(baseline)
  })

  it('sanitizes legacy, unknown and conflicting tags when parsing a saved scenario', () => {
    const scenario = fixture('7-a-side')
    const player = scenario.participants.find((participant) => participant.side === 'home' && !participant.goalkeeper)!
    const slot = scenario.workspace.home.lineup.find((item) => item.id === player.slotId)!
    const rawInstruction = { ...slot.instruction, tags: ['removed-legacy-tag', 'stay-narrow', 'stay-wide', 'come-short'] }
    slot.instruction = rawInstruction as typeof slot.instruction
    player.instruction = structuredClone(rawInstruction) as typeof player.instruction
    expect(() => validateSimulationScenario(scenario)).toThrow()

    const parsed = parseSimulationScenario(JSON.parse(JSON.stringify(scenario)))
    expect(parsed.participants.find((participant) => participant.id === player.id)!.instruction.tags).toEqual(['stay-wide', 'come-short'])
    expect(parsed.workspace.home.lineup.find((item) => item.id === slot.id)!.instruction.tags).toEqual(['stay-wide', 'come-short'])
  })

  it.each(MATCH_FORMAT_IDS)('resets drifted official pitch markings when parsing a saved %s scenario, without relaxing new-edit validation', (format) => {
    const scenario = fixture(format)
    const official = createPitchConfiguration(format, { standard: 'official' })
    scenario.workspace.pitch = {
      ...structuredClone(official),
      markings: { ...structuredClone(official.markings), lineWidth: official.markings.lineWidth + 0.01 },
    }
    // New edits are still strictly rejected: only the saved-scenario sanitizer normalizes.
    expect(() => validateSimulationScenario(scenario)).toThrow(/markings cannot be modified/)

    const parsed = parseSimulationScenario(JSON.parse(JSON.stringify(scenario)))

    expect(parsed.workspace.pitch).toEqual(official)
    expect(() => validateSimulationScenario(parsed)).not.toThrow()
  })

  it('keeps coach-adjusted training pitch values when parsing a saved scenario', () => {
    const scenario = fixture()
    const training = createPitchConfiguration('11-a-side', { standard: 'training', dimensions: { length: 95 } })
    scenario.workspace.pitch = training

    const parsed = parseSimulationScenario(JSON.parse(JSON.stringify(scenario)))

    expect(parsed.workspace.pitch).toEqual(training)
  })

  it('preserves all formats and rejects empty teams or invalid run parameters', () => {
    const scenario = fixture()
    expect(() => validateSimulationScenario({ ...scenario, duration: 10000 })).toThrow(/duration/)
    expect(() => validateSimulationScenario({ ...scenario, seed: NaN })).toThrow(/Seed/)
    expect(() => validateSimulationScenario({ ...scenario, ballStart: { x: -1, y: 0.5 } })).toThrow(/inside/)
    expect(() => validateSimulationScenario({ ...scenario, participants: [] })).toThrow(/real players/)
    expect(() => validateSimulationScenario({ ...scenario, parameters: { ...scenario.parameters, playerSpeed: Infinity } })).toThrow(/physical ranges/)
  })

  it('compares actual runs and rejects unequal time bases', () => {
    const scenario = fixture()
    const baseline = simulateScenario(scenario)
    const changed = structuredClone(scenario)
    changed.workspace.home.tactics.width = 'wide'
    changed.workspace.home.tactics.mentality = 'very-attacking'
    const alternative = simulateScenario(changed)
    expect(alternative.frames).not.toEqual(baseline.frames)
    const comparison = compareSimulationRuns(baseline, alternative)
    expect(comparison.delta.home.distanceMeters).toBe(alternative.metrics.home.distanceMeters - baseline.metrics.home.distanceMeters)
    expect(compareSimulationRuns(baseline, baseline).delta.home.distanceMeters).toBe(0)
    changed.duration = 5
    expect(() => compareSimulationRuns(baseline, simulateScenario(changed))).toThrow(/equal durations/)
  })

  it('runs the maximum tick budget without unbounded frames', () => {
    const scenario = fixture()
    scenario.duration = 180
    scenario.tickSeconds = 0.1
    const start = performance.now()
    const run = simulateScenario(scenario)
    expect(run.frames).toHaveLength(1801)
    expect(run.frames.at(-1)!.time).toBe(180)
    expect(performance.now() - start).toBeLessThan(5000)
  })

  it.each(MATCH_FORMAT_IDS)('simulates a lone populated side (home or away) safely in %s', (format) => {
    for (const side of ['home', 'away'] as const) {
      const other = side === 'home' ? 'away' : 'home'
      for (const singlePlayer of [false, true]) {
        const scenario = singleTeamFixture(format, side, { singlePlayer })
        expect(scenario.possession).toBe(side)
        expect(scenario.participants.length).toBeGreaterThanOrEqual(1)
        expect(scenario.participants.every((participant) => participant.side === side)).toBe(true)

        const run = simulateScenario(scenario)
        const { length, width } = scenario.workspace.pitch.dimensions

        expect(run.frames.length).toBeGreaterThan(1)
        expect(run.frames[0]!.possession).toBe(side)
        expect(run.metrics[side].possessionSeconds).toBeCloseTo(scenario.duration, 7)
        expect(run.metrics[other]).toEqual(emptyMetrics())
        expect(run.events.every((event) => event.side === side)).toBe(true)

        for (const frame of run.frames) {
          expect(frame.players.every((player) => player.id.startsWith(`${side}:`))).toBe(true)
          for (const position of [...frame.players, frame.ball]) {
            expect(Number.isFinite(position.x) && Number.isFinite(position.y)).toBe(true)
            expect(position.x).toBeGreaterThanOrEqual(0); expect(position.x).toBeLessThanOrEqual(length)
            expect(position.y).toBeGreaterThanOrEqual(0); expect(position.y).toBeLessThanOrEqual(width)
          }
        }
        for (const value of Object.values(run.metrics[side])) expect(Number.isFinite(value)).toBe(true)
        expect(scenario.participants.some((player) => (run.playerDistances[player.id] ?? 0) > 0)).toBe(true)
      }
    }
  })

  it.each(MATCH_FORMAT_IDS)('moves Attack duty and forward instruction tags on a single-team side in %s', (format) => {
    for (const side of ['home', 'away'] as const) {
      const scenario = singleTeamFixture(format, side)
      scenario.duration = 10
      // A controlled lone-team possession isolates instruction movement from turnovers.
      scenario.parameters = { ...scenario.parameters, passInterval: 10, tackleRadius: 0.2 }
      const direction = side === 'home' ? 1 : -1
      const { length, width } = scenario.workspace.pitch.dimensions
      const attacker = scenario.participants
        .filter((participant) => !participant.goalkeeper)
        .sort((a, b) => direction * b.start.x - direction * a.start.x || a.id.localeCompare(b.id))[0]!
      const attackerSlot = scenario.workspace[side].lineup.find((slot) => slot.id === attacker.slotId)!
      const meanDepthWith = (duty: PlayerDuty, tags: readonly PlayerInstructionTag[]): number => {
        attacker.instruction = { ...attacker.instruction, duty, tags: [...tags] }
        attackerSlot.instruction = structuredClone(attacker.instruction)
        const run = simulateScenario(scenario)
        for (const frame of run.frames) {
          for (const position of [...frame.players, frame.ball]) {
            expect(Number.isFinite(position.x) && Number.isFinite(position.y)).toBe(true)
            expect(position.x).toBeGreaterThanOrEqual(0); expect(position.x).toBeLessThanOrEqual(length)
            expect(position.y).toBeGreaterThanOrEqual(0); expect(position.y).toBeLessThanOrEqual(width)
          }
        }
        return run.frames.reduce((sum, frame) => sum + direction * frame.players.find((player) => player.id === attacker.id)!.x / length, 0) / run.frames.length
      }

      const support = meanDepthWith('support', [])
      const defend = meanDepthWith('defend', [])
      const attack = meanDepthWith('attack', [])
      expect(attack - support, `${format} ${side} attack vs support`).toBeGreaterThan(0.04)
      expect(support - defend, `${format} ${side} support vs defend`).toBeGreaterThan(0.04)

      for (const tag of ['push-higher', 'run-in-behind', 'stay-forward'] as const) {
        const advanced = meanDepthWith('attack', [tag])
        expect(advanced - support, `${format} ${side} ${tag} vs support`).toBeGreaterThan(0.04)
        expect(advanced - defend, `${format} ${side} ${tag} vs defend`).toBeGreaterThan(0.04)
      }
    }
  })

  it.each(MATCH_FORMAT_IDS)('requires starting possession to belong to a populated side in %s', (format) => {
    const homeOnly = singleTeamFixture(format, 'home')
    const awayOnly = singleTeamFixture(format, 'away')
    expect(() => validateSimulationScenario(homeOnly)).not.toThrow()
    expect(() => validateSimulationScenario(awayOnly)).not.toThrow()
    expect(() => validateSimulationScenario({ ...homeOnly, possession: 'away' })).toThrow(/starts with possession/)
    expect(() => validateSimulationScenario({ ...awayOnly, possession: 'home' })).toThrow(/starts with possession/)
    expect(() => validateSimulationScenario({ ...homeOnly, participants: [] })).toThrow(/real players/)
    expect(() => validateSimulationScenario(fixture(format))).not.toThrow()
  })

  it('defaults, bounds and round-trips the Match Simulator ball size scale', () => {
    const scenario = fixture()
    expect(scenario.ballScale).toBe(DEFAULT_BALL_SCALE)
    expect(DEFAULT_BALL_SCALE).toBe(1)

    const { squads, workspace } = baseSetup()
    const options = {
      id: 'scenario-ball-scale', name: 'Ball scale rehearsal', createdAt: date,
      ballStart: { x: 0.5, y: 0.5 }, possession: 'home' as const, duration: 20, tickSeconds: 0.5, seed: 11,
    }
    const defaultRun = simulateScenario(createSimulationScenario(workspace, squads, options))
    expect(createSimulationScenario(workspace, squads, options).ballScale).toBe(DEFAULT_BALL_SCALE)

    for (const ballScale of [0.5, 0.75, 1.5, 2]) {
      const scaled = createSimulationScenario(workspace, squads, { ...options, ballScale })
      expect(scaled.ballScale).toBe(ballScale)
      expect(parseSimulationScenario(JSON.parse(JSON.stringify(scaled)))).toEqual(scaled)
      // Ball size is presentation state and never changes deterministic play.
      expect(simulateScenario(scaled)).toEqual(defaultRun)
    }

    for (const invalid of [0.49, 2.01, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => simulateScenario({ ...scenario, ballScale: invalid })).toThrow(/Ball size scale/)
    }

    // Older saved snapshots predate the ball size field; parsing restores the neutral default.
    const legacy = JSON.parse(JSON.stringify(scenario)) as Record<string, unknown>
    delete legacy.ballScale
    const restored = parseSimulationScenario(legacy)
    expect(restored.ballScale).toBe(DEFAULT_BALL_SCALE)
    expect(simulateScenario(restored)).toEqual(simulateScenario(scenario))
    expect(() => parseSimulationScenario({ ...legacy, ballScale: 3 })).toThrow(/ballScale/)
  })
})
