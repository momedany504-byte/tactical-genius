import { formationPointToGlobal, syncWorkspaceExtraBallAttachments, validatePitchConfiguration } from '@/domain'
import type { SessionWorkspace, Squad } from '@/domain'
import { DEFAULT_BALL_SCALE, MAX_BALL_SCALE, MIN_BALL_SCALE } from '@/domain/simulation'
import type { SimulationScenario, SimulationParameters } from '@/domain/simulation'
import { sanitizeLegacyScenarioInstructionTags, validateScenarioShape } from '@/services/persistence/validation'

export const DEFAULT_SIMULATION_PARAMETERS: SimulationParameters = { playerSpeed: 5.2, ballSpeed: 14, passInterval: 3, tackleRadius: 1.2 }
type ScenarioOptions = Pick<SimulationScenario, 'id' | 'name' | 'createdAt' | 'ballStart' | 'possession' | 'duration' | 'tickSeconds' | 'seed'> & { ballScale?: number; parameters?: SimulationParameters }

/**
 * Drops references to players who are not active participants from a frozen
 * scenario snapshot: bench players, ball/extra-ball attachments, and stale
 * Studio keyframe poses or equipment bindings. Empty formation slots stay (they
 * carry no player identity) so the pitch geometry still renders correctly.
 */
export function sanitizeScenarioSnapshot(scenario: SimulationScenario): SimulationScenario {
  const activePlayerKeys = new Set(scenario.participants.map((participant) => participant.playerId))
  const snapshot = structuredClone(scenario)
  for (const side of ['home', 'away'] as const) {
    const team = snapshot.workspace[side]
    team.benchPlayerIds = []
    if (team.captainId && !activePlayerKeys.has(team.captainId)) team.captainId = null
  }
  if (snapshot.workspace.ball?.attachedPlayerId && !activePlayerKeys.has(snapshot.workspace.ball.attachedPlayerId)) {
    const { attachedPlayerId: _detached, ...freeBall } = snapshot.workspace.ball
    void _detached
    snapshot.workspace.ball = freeBall
  }
  if (snapshot.workspace.equipment) {
    for (const item of snapshot.workspace.equipment) {
      if (item.attachedPlayerId && !activePlayerKeys.has(item.attachedPlayerId)) delete item.attachedPlayerId
    }
  }
  if (snapshot.workspace.simulation) {
    snapshot.workspace.simulation = {
      frames: snapshot.workspace.simulation.frames.map((frame) => {
        const players = Object.fromEntries(Object.entries(frame.players).filter(([key]) => activePlayerKeys.has(key)))
        const { attachedPlayerId: ballAttachment, ...freeBall } = frame.ball
        const ball = ballAttachment && activePlayerKeys.has(ballAttachment)
          ? frame.ball
          : freeBall
        const equipmentAttachments = frame.equipmentAttachments
          ? Object.fromEntries(Object.entries(frame.equipmentAttachments).filter(([, playerKey]) => activePlayerKeys.has(playerKey)))
          : undefined
        const { equipmentAttachments: _drop, ...rest } = frame
        void _drop
        return {
          ...rest,
          players,
          ball,
          ...(equipmentAttachments && Object.keys(equipmentAttachments).length ? { equipmentAttachments } : {}),
        }
      }),
    }
  }
  const syncedWorkspace = syncWorkspaceExtraBallAttachments(snapshot.workspace)
  return syncedWorkspace === snapshot.workspace ? snapshot : { ...snapshot, workspace: syncedWorkspace }
}

/** Freeze actual coach-entered lineups into a detached snapshot; no invented players. */
export function createSimulationScenario(workspace: SessionWorkspace, squads: readonly Squad[], options: ScenarioOptions): SimulationScenario {
  const participants = (['home', 'away'] as const).flatMap((side) => {
    const team = workspace[side]
    const squad = squads.find((candidate) => candidate.id === team.squadId)
    return team.lineup.flatMap((slot) => {
      if (!slot.playerId) return []
      const player = squad?.players.find((candidate) => candidate.id === slot.playerId)
      if (!player) throw new Error(`The ${side} lineup references a missing player.`)
      return [{ id: `${side}:${slot.id}`, playerId: player.id, slotId: slot.id, side, name: player.fullName, shirtNumber: player.shirtNumber, goalkeeper: slot.position === 'GK', start: formationPointToGlobal(slot, side), instruction: structuredClone(slot.instruction) }]
    })
  })
  const scenario: SimulationScenario = { ...options, ballScale: options.ballScale ?? DEFAULT_BALL_SCALE, schemaVersion: 1, workspace: structuredClone(workspace), participants, parameters: { ...(options.parameters ?? DEFAULT_SIMULATION_PARAMETERS) } }
  scenario.workspace = sanitizeScenarioSnapshot(scenario).workspace
  validateSimulationScenario(scenario)
  return scenario
}

export function validateSimulationScenario(scenario: SimulationScenario): void {
  const bounded = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max
  if (scenario.schemaVersion !== 1 || !scenario.id || !scenario.name.trim() || scenario.name.length > 200) throw new Error('Give the scenario a name of up to 200 characters.')
  if (!bounded(scenario.duration, 5, 180) || !bounded(scenario.tickSeconds, 0.1, 1)) throw new Error('Use a duration of 5–180 seconds and a tick interval of 0.1–1 seconds.')
  if (!Number.isInteger(scenario.seed) || !bounded(scenario.seed, 0, 4294967295)) throw new Error('Seed must be a whole number from 0 to 4294967295.')
  if (!bounded(scenario.ballStart.x, 0, 1) || !bounded(scenario.ballStart.y, 0, 1)) throw new Error('Place the ball inside the pitch.')
  if (!bounded(scenario.ballScale, MIN_BALL_SCALE, MAX_BALL_SCALE)) throw new Error(`Ball size scale must be between ${MIN_BALL_SCALE} and ${MAX_BALL_SCALE}.`)
  if (!['home', 'away'].includes(scenario.possession)) throw new Error('Choose the initial possession side.')
  const pitch = validatePitchConfiguration(scenario.workspace.format, scenario.workspace.pitch)
  if (!pitch.valid) throw new Error(pitch.errors.join('; '))
  const p = scenario.parameters
  if (!bounded(p.playerSpeed, 1, 10) || !bounded(p.ballSpeed, 3, 30) || !bounded(p.passInterval, 1, 10) || !bounded(p.tackleRadius, 0.2, 2)) throw new Error('Simulation parameters are outside the supported physical ranges.')
  if (new Set(scenario.participants.map((player) => player.id)).size !== scenario.participants.length) throw new Error('Simulation participant identifiers must be unique.')
  if (new Set(scenario.participants.map((player) => player.playerId)).size !== scenario.participants.length) throw new Error('A real player can only appear on one simulated side.')
  const capacity = scenario.workspace.format === '11-a-side' ? 11 : scenario.workspace.format === '7-a-side' ? 7 : 5
  const homePlayers = scenario.participants.filter((player) => player.side === 'home').length
  const awayPlayers = scenario.participants.filter((player) => player.side === 'away').length
  if (homePlayers + awayPlayers < 1) throw new Error(`Assign real players to at least one side before simulating (up to ${capacity} per side).`)
  if (homePlayers > capacity || awayPlayers > capacity) throw new Error(`Assign real players to at least one side before simulating (up to ${capacity} per side).`)
  if ((scenario.possession === 'home' ? homePlayers : awayPlayers) < 1) throw new Error('Assign at least one real player to the side that starts with possession.')
  for (const player of scenario.participants) {
    if (!['home', 'away'].includes(player.side) || !bounded(player.start.x, 0, 1) || !bounded(player.start.y, 0, 1)) throw new Error('Player starts must be inside the pitch.')
    const slot = scenario.workspace[player.side].lineup.find((item) => item.id === player.slotId)
    if (!slot || slot.playerId !== player.playerId || !player.name.trim()) throw new Error('Simulation participants must reference real assigned lineup slots.')
    const start = formationPointToGlobal(slot, player.side)
    if (start.x !== player.start.x || start.y !== player.start.y || JSON.stringify(slot.instruction) !== JSON.stringify(player.instruction) || player.goalkeeper !== (slot.position === 'GK')) throw new Error('Participant position and instructions must match the frozen lineup.')
  }
  for (const side of ['home', 'away'] as const) {
    const slots = scenario.workspace[side].lineup.filter((slot) => slot.playerId)
    const players = scenario.participants.filter((player) => player.side === side)
    if (new Set(players.map((player) => player.slotId)).size !== players.length || new Set(players.map((player) => player.playerId)).size !== players.length || players.length !== slots.length) throw new Error('Every assigned slot needs exactly one simulation participant.')
  }
  validateScenarioShape(scenario)
}

export function parseSimulationScenario(raw: unknown): SimulationScenario {
  // Saved scenarios from older builds may contain unknown or legacy tags and
  // predate the ball-size field; fill those defaults before strict validation.
  const sanitized = sanitizeLegacyScenarioInstructionTags(raw)
  if (sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized) && (sanitized as Record<string, unknown>).ballScale === undefined) {
    (sanitized as Record<string, unknown>).ballScale = DEFAULT_BALL_SCALE
  }
  validateScenarioShape(sanitized)
  const scenario = sanitized as SimulationScenario
  validateSimulationScenario(scenario)
  return structuredClone(sanitizeScenarioSnapshot(scenario))
}
