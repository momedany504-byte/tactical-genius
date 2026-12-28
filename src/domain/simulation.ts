import type { NormalizedPoint, TeamSide } from './common.js'
import type { PlayerInstruction } from './tactics.js'
import type { SessionWorkspace } from './session.js'

export const SIMULATION_ENGINE_VERSION = 'rules-1' as const
export const DEFAULT_BALL_SCALE = 1
export const MIN_BALL_SCALE = 0.5
export const MAX_BALL_SCALE = 2
export interface SimulationParameters {
  playerSpeed: number
  ballSpeed: number
  passInterval: number
  tackleRadius: number
}
export interface SimulationParticipant {
  id: string
  playerId: string
  slotId: string
  side: TeamSide
  name: string
  shirtNumber: number
  goalkeeper: boolean
  start: NormalizedPoint
  instruction: PlayerInstruction
}
export interface SimulationScenario {
  schemaVersion: 1
  id: string
  name: string
  createdAt: string
  workspace: SessionWorkspace
  participants: SimulationParticipant[]
  ballStart: NormalizedPoint
  /** Visual multiplier on the format's base ball size; 1 keeps the default scale. */
  ballScale: number
  possession: TeamSide
  duration: number
  tickSeconds: number
  seed: number
  parameters: SimulationParameters
}
/** Positions in metres, measured from the left goal line and top touchline. */
export interface SimulationPosition { x: number; y: number }
export interface SimulationFrame {
  tick: number
  time: number
  ball: SimulationPosition
  possession: TeamSide
  carrierId: string | null
  players: Array<SimulationPosition & { id: string }>
  /** Studio keyframe playback: drawings hidden at this keyframe. */
  hiddenDrawings?: string[]
  /** Studio keyframe playback: equipment id → [x, y, rotation]. */
  equipment?: Record<string, [number, number, number]>
}
export type SimulationEventKind = 'pass' | 'reception' | 'turnover' | 'press' | 'zone-entry' | 'final-third-entry'
export interface SimulationEvent {
  tick: number
  time: number
  kind: SimulationEventKind
  side: TeamSide
  actorId: string | null
  targetId: string | null
  drawingId: string | null
  position: SimulationPosition
}
export interface SimulationTeamMetrics {
  possessionSeconds: number
  attemptedPasses: number
  completedPasses: number
  turnoversWon: number
  presses: number
  finalThirdEntries: number
  zoneEntries: number
  distanceMeters: number
}
export type SimulationRunSource = 'studio-keyframes' | 'auto-match-simulation'

export interface SimulationRun {
  engineVersion: typeof SIMULATION_ENGINE_VERSION
  scenarioId: string
  /** 'studio-keyframes' when saved Simulation Mode keyframes were played instead of the rule engine. */
  source?: SimulationRunSource
  /** Effective playback length in seconds (keyframe timelines sum their frame durations). */
  durationSeconds?: number
  frames: SimulationFrame[]
  events: SimulationEvent[]
  metrics: Record<TeamSide, SimulationTeamMetrics>
  playerDistances: Record<string, number>
}
export interface ScenarioComparison {
  baselineId: string
  alternativeId: string
  /** Alternative minus baseline; raw totals require equal simulation durations. */
  delta: Record<TeamSide, SimulationTeamMetrics>
}
