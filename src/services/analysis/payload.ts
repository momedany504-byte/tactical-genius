import { formationPointToGlobal, PLAYER_POSITION_LABELS } from '@/domain'
import type {
  AnalystMode,
  AnalysisMatchFormat,
  AnalysisMode,
  AnalysisModeSelection,
  AnalysisPayload,
  AnalysisPayloadEquipment,
  AnalysisPayloadPlayer,
  AnalysisSimulationSummary,
  AnalysisPayloadTeam,
  TacticalFact,
} from '@/domain/analysis'
import type { AnalysisEquipmentSummary } from '@/domain/analysis'
import type { MatchFormatId, SessionWorkspace, Squad, TeamSide, TrainingEquipmentItem } from '@/domain'
import type { SimulationEvent, SimulationFrame } from '@/domain/simulation'
import type { Language } from '@/services/localization'

type SquadPrinciples = Pick<Squad, 'id' | 'name' | 'teamPrinciples'>
type SquadWithPlayers = Pick<Squad, 'id'> & { players?: Squad['players'] }

const MATCH_FORMAT_LABELS: Record<MatchFormatId, AnalysisMatchFormat> = {
  '11-a-side': '11v11',
  '7-a-side': '7v7',
  '5-a-side': '5v5-futsal',
}

export function analysisMatchFormat(format: MatchFormatId): AnalysisMatchFormat {
  return MATCH_FORMAT_LABELS[format]
}

export function linkedTeamPrinciples(workspace: SessionWorkspace, squads: readonly SquadPrinciples[]) {
  const linkedIds = new Set([workspace.home.squadId, workspace.away.squadId].filter((id): id is string => id !== null))
  return squads
    .filter((squad) => linkedIds.has(squad.id) && Boolean(squad.teamPrinciples?.trim()))
    .map((squad) => ({ squadName: squad.name, principles: squad.teamPrinciples!.trim() }))
}

function buildTeamPayload(workspace: SessionWorkspace, side: TeamSide, squads: readonly SquadWithPlayers[]): AnalysisPayloadTeam {
  const team = workspace[side]
  const squad = squads.find((item) => item.id === team.squadId)
  const players: AnalysisPayloadPlayer[] = []
  for (const slot of team.lineup) {
    if (!slot.playerId) continue
    const player = squad?.players?.find((item) => item.id === slot.playerId)
    const point = formationPointToGlobal(slot, side)
    const instructionTags = slot.instruction.tags.length ? { instructionTags: [...slot.instruction.tags] } : {}
    const note = slot.instruction.note.trim() ? { note: slot.instruction.note.trim() } : {}
    players.push({
      id: slot.playerId,
      slotId: slot.id,
      name: player?.fullName ?? slot.label,
      number: player?.shirtNumber ?? 0,
      role: player?.tacticalRole?.trim() || PLAYER_POSITION_LABELS[slot.position],
      position: slot.position,
      slot: slot.label,
      duty: slot.instruction.duty,
      x: point.x,
      y: point.y,
      ...instructionTags,
      ...note,
    })
  }
  return { name: team.name, formation: team.formationName, players }
}

function buildEquipmentPayload(workspace: SessionWorkspace): AnalysisPayloadEquipment[] {
  return (workspace.equipment ?? []).map((item) => ({
    id: item.id,
    type: item.type,
    label: item.label,
    x: item.x,
    y: item.y,
    rotation: item.rotation,
    color: item.color,
  }))
}

/** Requested analysis mode for the current Operations Room setup. */
export const DEFAULT_ANALYSIS_MODE: AnalysisMode = 'match-tactic'

/**
 * Legacy-compatible mode resolver: training equipment still auto-detects a
 * Training Drill when `selection` is `'auto'`, while an explicit mode always
 * wins. New requests default to Match Tactic via `DEFAULT_ANALYSIS_MODE`.
 */
export function resolveAnalysisMode(
  equipment: readonly Pick<TrainingEquipmentItem, 'type'>[] | undefined,
  selection: AnalysisModeSelection = 'auto',
): AnalysisMode {
  if (selection !== 'auto') return selection
  return (equipment?.length ?? 0) > 0 ? 'training-drill' : 'match-tactic'
}

export function summarizeEquipment(equipment: readonly Pick<TrainingEquipmentItem, 'type' | 'x' | 'y'>[] | undefined): AnalysisEquipmentSummary {
  const summary: AnalysisEquipmentSummary = {
    total: 0,
    countsByType: {},
    zones: { defensiveThird: 0, middleThird: 0, attackingThird: 0, leftChannel: 0, centralChannel: 0, rightChannel: 0 },
  }
  for (const item of equipment ?? []) {
    summary.total += 1
    summary.countsByType[item.type] = (summary.countsByType[item.type] ?? 0) + 1
    // Global x runs from the home goal line (0) to the away goal line (1).
    if (item.x < 1 / 3) summary.zones.defensiveThird += 1
    else if (item.x > 2 / 3) summary.zones.attackingThird += 1
    else summary.zones.middleThird += 1
    if (item.y < 1 / 3) summary.zones.leftChannel += 1
    else if (item.y > 2 / 3) summary.zones.rightChannel += 1
    else summary.zones.centralChannel += 1
  }
  return summary
}

export interface AnalysisSimulationInput {
  frames: readonly SimulationFrame[]
  events?: readonly SimulationEvent[]
  participants?: readonly { id: string; name: string; shirtNumber: number }[]
  /** SHA-256 hex digest of the normalized frames (computed asynchronously by the caller). */
  frameDigest?: string
}

/** Summarizes simulated frames/events without ever claiming they are real-match data. */
export function summarizeSimulation(input: AnalysisSimulationInput | null | undefined): AnalysisSimulationSummary | undefined {
  if (!input || !input.frames.length) return undefined
  const frames = input.frames
  const first = frames[0]!
  const last = frames[frames.length - 1]!
  let ballDistanceMeters = 0
  for (let index = 1; index < frames.length; index += 1) {
    const previous = frames[index - 1]!.ball
    const current = frames[index]!.ball
    ballDistanceMeters += Math.hypot(current.x - previous.x, current.y - previous.y)
  }
  const labels = new Map((input.participants ?? []).map((participant) => [participant.id, `#${participant.shirtNumber} ${participant.name}`.trim()]))
  const passes = (input.events ?? []).filter((event) => event.kind === 'pass').sort((a, b) => a.tick - b.tick || a.time - b.time)
  const passChain = passes.slice(0, 80).map((event) => {
    const from = labels.get(event.actorId ?? '') ?? event.actorId ?? 'unknown'
    const to = labels.get(event.targetId ?? '') ?? event.targetId ?? 'unknown'
    return `${from} → ${to}`
  })
  return {
    frameCount: frames.length,
    durationSeconds: Math.round((last.time - first.time) * 100) / 100,
    ballDistanceMeters: Math.round(ballDistanceMeters * 100) / 100,
    ballStart: { x: Math.round(first.ball.x * 100) / 100, y: Math.round(first.ball.y * 100) / 100 },
    passCount: passes.length,
    passChain,
    ...(input.frameDigest ? { frameDigest: input.frameDigest } : {}),
  }
}

export function buildAnalysisPayload(input: {
  sessionId: string
  sessionName: string
  format: MatchFormatId
  workspace: SessionWorkspace
  facts: TacticalFact[]
  squads: readonly (SquadPrinciples & { players?: Squad['players'] })[]
  language: Language
  includeTeamPrinciples: boolean
  /** Explicit mode override; defaults to Match Tactic. Legacy callers may still pass `'auto'`. */
  mode?: AnalysisModeSelection
  /** Active simulated sequence (frames/events) to summarize for the analyst. */
  simulation?: AnalysisSimulationInput | null
  /** Batch 2 analyst workflow; defaults to the original full analysis. */
  analystMode?: AnalystMode
  /** Ask the provider for validated Apply-to-Board actions. */
  includeBoardActions?: boolean
}): AnalysisPayload {
  const principles = input.includeTeamPrinciples ? linkedTeamPrinciples(input.workspace, input.squads) : []
  const squadsWithPlayers: readonly SquadWithPlayers[] = input.squads
  const equipmentSummary = summarizeEquipment(input.workspace.equipment)
  const simulationSummary = summarizeSimulation(input.simulation)
  // Keyframe arrays are represented to the analyst by the compact simulationSummary instead of raw frame blobs.
  const workspaceSnapshot = structuredClone(input.workspace)
  delete workspaceSnapshot.simulation
  return {
    schemaVersion: 1,
    sessionId: input.sessionId,
    sessionName: input.sessionName,
    format: input.format,
    matchFormat: analysisMatchFormat(input.format),
    workspace: workspaceSnapshot,
    facts: input.facts,
    language: input.language,
    teams: {
      home: buildTeamPayload(input.workspace, 'home', squadsWithPlayers),
      away: buildTeamPayload(input.workspace, 'away', squadsWithPlayers),
    },
    equipment: buildEquipmentPayload(input.workspace),
    mode: resolveAnalysisMode(input.workspace.equipment, input.mode ?? DEFAULT_ANALYSIS_MODE),
    pitch: {
      format: analysisMatchFormat(input.format),
      lengthMeters: input.workspace.pitch.dimensions.length,
      widthMeters: input.workspace.pitch.dimensions.width,
    },
    equipmentSummary,
    ...(simulationSummary ? { simulationSummary } : {}),
    ...(input.workspace.simulation?.frames.length
      ? {
          keyframes: input.workspace.simulation.frames.map((frame) => ({
            id: frame.id,
            duration: frame.duration,
            ...(frame.hold !== undefined ? { hold: frame.hold } : {}),
            players: structuredClone(frame.players),
            ball: structuredClone(frame.ball),
          })),
        }
      : {}),
    ...(principles.length ? { teamPrinciples: principles } : {}),
    ...(input.analystMode && input.analystMode !== 'standard' ? { analystMode: input.analystMode } : {}),
    ...(input.includeBoardActions ? { includeBoardActions: true } : {}),
  }
}
