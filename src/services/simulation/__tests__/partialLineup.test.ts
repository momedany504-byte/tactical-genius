import { describe, expect, it } from 'vitest'
import { attachedBallPoint, formationPointToGlobal, getActiveWorkspace } from '@/domain'
import type { SessionWorkspace, SimulationKeyframe, SimulationRun, TrainingEquipmentItem } from '@/domain'
import { createInitialStudioState } from '@/store/studioState'
import { createTeamSetupForSquad } from '@/store/studioTeamSetup'
import { makeSquads, makeScenario } from '@/test/fixtures'
import { createSimulationScenario, parseSimulationScenario } from '../scenario'
import { simulateScenario } from '../engine'
import { equipmentItemsForFrame } from '../studioKeyframes'
import { participantDistanceMeters, summarizePerformance, summarizeWorkload } from '@/services/performance/summary'
import { buildPerformanceReport } from '@/services/performance/report'
import { makeProject } from '@/test/fixtures'
import { visibleTokenSlotIds } from '@/features/studio/scene/playerTokens3d'

const DATE = '2026-12-18T00:00:00.000Z'
const activeExtraBall = (attachedPlayerId: string): TrainingEquipmentItem => ({
  id: 'extra-active', type: 'extra-ball', label: 'Extra Balls',
  x: 0.2, y: 0.2, rotation: 0, color: '#F8FAFC', attachedPlayerId,
})
const vacatedExtraBall = (attachedPlayerId: string): TrainingEquipmentItem => ({
  id: 'extra-vacated', type: 'extra-ball', label: 'Extra Balls',
  x: 0.7, y: 0.7, rotation: 0, color: '#F8FAFC', attachedPlayerId,
})

/**
 * Six of the home side's eleven slots are filled (a short squad) and the away
 * side is empty. Five home players stay on the bench and must never leak into
 * the saved scenario, its keyframes or its simulated frames.
 */
function partialLineup() {
  const squads = makeSquads()
  const state = createInitialStudioState({ initialFormat: '11-a-side' })
  const workspace: SessionWorkspace = getActiveWorkspace(state.session)
  workspace.home = createTeamSetupForSquad('11-a-side', squads[0]!)
  workspace.away = createTeamSetupForSquad('11-a-side', { ...squads[1]!, players: [] })

  const vacatedSlots = workspace.home.lineup.slice(1, 6)
  const vacatedIds = new Set(vacatedSlots.map((slot) => slot.playerId!))
  workspace.home.lineup = workspace.home.lineup.map((slot) => (
    slot.playerId && vacatedIds.has(slot.playerId) ? { ...slot, playerId: null } : slot
  ))
  workspace.home.benchPlayerIds = [
    ...vacatedSlots.map((slot) => slot.playerId!),
    ...workspace.home.benchPlayerIds.filter((id) => !vacatedIds.has(id)),
  ]
  if (workspace.home.captainId && vacatedIds.has(workspace.home.captainId)) workspace.home.captainId = null
  const activeSlots = workspace.home.lineup.filter((slot) => slot.playerId)
  return { squads, workspace, vacatedIds, activeSlots }
}

describe('partial lineup simulation snapshots', () => {
  it('saves, simulates and animates only the six assigned players', () => {
    const { squads, workspace, vacatedIds, activeSlots } = partialLineup()
    expect(activeSlots).toHaveLength(6)

    const scenario = createSimulationScenario(workspace, squads, {
      id: 'partial-six', name: 'Six-player drill', createdAt: DATE,
      ballStart: { x: 0.5, y: 0.5 }, possession: 'home', duration: 12, tickSeconds: 0.5, seed: 7,
    })

    expect(scenario.participants).toHaveLength(6)
    expect(scenario.participants.every((participant) => participant.side === 'home')).toBe(true)
    const activePlayerIds = new Set(scenario.participants.map((participant) => participant.playerId))
    expect(activePlayerIds.size).toBe(6)
    for (const id of vacatedIds) expect(activePlayerIds.has(id)).toBe(false)

    // The frozen workspace keeps empty formation slots but no unused player references.
    expect(scenario.workspace.home.lineup.filter((slot) => slot.playerId)).toHaveLength(6)
    expect(scenario.workspace.home.benchPlayerIds).toEqual([])
    expect(scenario.workspace.away.benchPlayerIds).toEqual([])
    expect(scenario.workspace.home.captainId === null || activePlayerIds.has(scenario.workspace.home.captainId)).toBe(true)

    const run = simulateScenario(scenario)
    const participantIds = new Set(scenario.participants.map((participant) => participant.id))
    expect(run.frames.length).toBeGreaterThan(1)
    for (const frame of run.frames) {
      expect(frame.players).toHaveLength(6)
      expect(new Set(frame.players.map((player) => player.id))).toEqual(participantIds)
      expect(frame.players.some((player) => [...vacatedIds].some((id) => player.id.includes(id)))).toBe(false)
    }
    expect(Object.keys(run.playerDistances).sort()).toEqual([...participantIds].sort())

    // A save/load round trip preserves the reduced participant set.
    const restored = parseSimulationScenario(JSON.parse(JSON.stringify(scenario)))
    expect(restored.participants).toHaveLength(6)
    expect(simulateScenario(restored).frames[0]!.players).toHaveLength(6)
  })

  it('prunes stale full-lineup keyframe poses, ball attachments and equipment bindings to active players', () => {
    const { squads, workspace, vacatedIds, activeSlots } = partialLineup()
    const activePlayerId = activeSlots[0]!.playerId!
    const vacatedPlayerId = [...vacatedIds][0]!
    const dimensions = workspace.pitch.dimensions
    const fullPose = Object.fromEntries(squads[0]!.players.map((player) => [player.id, [0.5, 0.5] as [number, number]]))
    const staleFrame: SimulationKeyframe = {
      id: 'kf-full', duration: 2,
      players: fullPose,
      ball: { x: 0.4, y: 0.4, attachedPlayerId: vacatedPlayerId },
      equipment: { 'extra-active': [0.2, 0.2, 0], 'extra-vacated': [0.7, 0.7, 0] },
      equipmentAttachments: { 'extra-active': activePlayerId, 'extra-vacated': vacatedPlayerId },
    }
    workspace.simulation = { frames: [staleFrame] }
    workspace.equipment = [activeExtraBall(activePlayerId), vacatedExtraBall(vacatedPlayerId)]

    const scenario = createSimulationScenario(workspace, squads, {
      id: 'partial-keyframes', name: 'Six-player keyframes', createdAt: DATE,
      ballStart: { x: 0.5, y: 0.5 }, possession: 'home', duration: 12, tickSeconds: 0.5, seed: 7,
    })
    const frame = scenario.workspace.simulation!.frames[0]!
    expect(Object.keys(frame.players)).toHaveLength(6)
    expect(Object.keys(frame.players).every((key) => !vacatedIds.has(key))).toBe(true)
    expect(frame.ball.attachedPlayerId).toBeUndefined()
    expect(frame.equipmentAttachments).toEqual({ 'extra-active': activePlayerId })

    const equipment = scenario.workspace.equipment!
    expect(equipment.find((item) => item.id === 'extra-active')?.attachedPlayerId).toBe(activePlayerId)
    expect(equipment.find((item) => item.id === 'extra-vacated')?.attachedPlayerId).toBeUndefined()
    const baseFoot = attachedBallPoint(formationPointToGlobal(activeSlots[0]!, 'home'), 'home', dimensions)
    expect(equipment.find((item) => item.id === 'extra-active')?.x).toBeCloseTo(
      baseFoot.x, 6,
    )

    const run = simulateScenario(scenario)
    expect(run.source).toBe('studio-keyframes')
    for (const simulated of run.frames) expect(simulated.players).toHaveLength(6)
    expect(Object.keys(run.playerDistances)).toHaveLength(6)

    // The surviving extra ball is drawn at the attached player's sampled foot,
    // using the reduced participant set from the recovered frame.
    const activeParticipant = scenario.participants.find((participant) => participant.playerId === activePlayerId)!
    const first = run.frames[0]!
    const pose = first.players.find((player) => player.id === activeParticipant.id)!
    const foot = attachedBallPoint({ x: pose.x / dimensions.length, y: pose.y / dimensions.width }, 'home', dimensions)
    const items = equipmentItemsForFrame(scenario.workspace, first)!
    expect(items.find((item) => item.id === 'extra-active')).toMatchObject({ x: foot.x, y: foot.y })
  })

  it('resolves extra-ball attachments from rule-engine frames without needing saved equipment poses', () => {
    const { squads, workspace, activeSlots } = partialLineup()
    const activePlayerId = activeSlots.find((slot) => slot.position !== 'GK')!.playerId!
    workspace.equipment = [activeExtraBall(activePlayerId)]
    const scenario = createSimulationScenario(workspace, squads, {
      id: 'partial-rule', name: 'Six-player rules', createdAt: DATE,
      ballStart: { x: 0.5, y: 0.5 }, possession: 'home', duration: 12, tickSeconds: 0.5, seed: 7,
    })
    const run = simulateScenario(scenario)
    expect(run.source).toBe('auto-match-simulation')
    expect(run.frames[0]!.equipment).toBeUndefined()
    const frame = run.frames[Math.floor(run.frames.length / 2)]!
    const { length, width } = scenario.workspace.pitch.dimensions
    const participant = scenario.participants.find((item) => item.playerId === activePlayerId)!
    const pose = frame.players.find((player) => player.id === participant.id)!
    const foot = attachedBallPoint({ x: pose.x / length, y: pose.y / width }, 'home', scenario.workspace.pitch.dimensions)
    const resolved = equipmentItemsForFrame(scenario.workspace, frame)!
    expect(resolved.find((item) => item.id === 'extra-active')).toMatchObject({ x: foot.x, y: foot.y })
    expect(frame.players).toHaveLength(6)
  })

  it('renders playback tokens only for assigned slots present in the frame (never empty/default slots)', () => {
    const { workspace, activeSlots } = partialLineup()
    const positions = Object.fromEntries(activeSlots.map((slot) => [`home:${slot.id}`, { x: 10, y: 20 }]))
    const visible = visibleTokenSlotIds('home', workspace.home.lineup, positions)
    expect(visible.size).toBe(6)
    expect([...visible].sort()).toEqual(activeSlots.map((slot) => slot.id).sort())
    // An assigned slot missing from the frame is not shown at its default position.
    const missing = new Map(Object.entries(positions).slice(1))
    expect(visibleTokenSlotIds('home', workspace.home.lineup, Object.fromEntries(missing)).size).toBe(5)
    // Editing (no frame positions) shows every assigned slot.
    expect(visibleTokenSlotIds('home', workspace.home.lineup, undefined).size).toBe(6)
    // Empty slots are never playable tokens.
    expect(visibleTokenSlotIds('away', workspace.away.lineup, {}).size).toBe(0)
  })

  it('excludes non-participant distance keys from performance metrics and reports', () => {
    const { squads, workspace } = partialLineup()
    const scenario = createSimulationScenario(workspace, squads, {
      id: 'partial-metrics', name: 'Six-player metrics', createdAt: DATE,
      ballStart: { x: 0.5, y: 0.5 }, possession: 'home', duration: 12, tickSeconds: 0.5, seed: 7,
    })
    const run: SimulationRun = simulateScenario(scenario)
    const participantIds = scenario.participants.map((participant) => participant.id)
    const participantTotal = participantIds.reduce((sum, id) => sum + run.playerDistances[id]!, 0)
    // A legacy/malformed run may carry distances for players not in the drill.
    run.playerDistances['ghost:stale-slot'] = 999
    expect(participantDistanceMeters(scenario, run)).toBeCloseTo(participantTotal, 9)
    const summary = summarizePerformance([{ scenario, run }])
    expect(summary.totalPlayerDistanceMeters).toBeCloseTo(participantTotal, 9)
    expect(summarizeWorkload([{ scenario, run }])).toHaveLength(6)
    expect(summarizeWorkload([{ scenario, run }]).some((row) => row.participantId.includes('ghost'))).toBe(false)
    const html = buildPerformanceReport(makeProject(), [{ scenario, run }])
    expect(html).toContain(`${participantTotal.toFixed(1)} m`)
    expect(html).not.toContain('ghost')
  })

  it('keeps a complete fixture scenario unchanged by snapshot sanitisation', () => {
    const full = makeScenario()
    expect(parseSimulationScenario(JSON.parse(JSON.stringify(full)))).toEqual(full)
  })
})
