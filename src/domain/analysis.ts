import type { MatchFormatId } from './format.types.js'
import type { TeamSide } from './common.js'
import type { NormalizedPoint } from './common.js'
import type { PlayerDuty } from './tactics.js'
import type { EquipmentType } from './equipment.js'

export const ANALYSIS_SCHEMA_VERSION = 1 as const

/** Match format names understood by the analysis prompt and queue clients. */
export const ANALYSIS_MATCH_FORMATS = ['11v11', '7v7', '5v5-futsal'] as const
export type AnalysisMatchFormat = (typeof ANALYSIS_MATCH_FORMATS)[number]

/** Automatic or coach-selected interpretation of the current board. */
export const ANALYSIS_MODES = ['training-drill', 'match-tactic'] as const
export type AnalysisMode = (typeof ANALYSIS_MODES)[number]
export type AnalysisModeSelection = 'auto' | AnalysisMode
/** Batch 2 analyst workflows. `standard` preserves the original full analysis. */
export const ANALYST_MODES = ['standard', 'counter-tactic', 'transition-audit', 'drill-generator'] as const
export type AnalystMode = (typeof ANALYST_MODES)[number]
export const ANALYSIS_CATEGORIES = ['spatial-weakness', 'positioning', 'defensive-gap', 'pressing-structure', 'transition', 'set-up-suggestion'] as const
export type AnalysisCategory = (typeof ANALYSIS_CATEGORIES)[number]
export const ANALYSIS_SEVERITIES = ['info', 'low', 'medium', 'high'] as const
export type AnalysisSeverity = (typeof ANALYSIS_SEVERITIES)[number]

export interface AnalysisEvidence {
  kind: 'player' | 'slot' | 'drawing' | 'fact' | 'workspace'
  id: string
  label: string
  side?: TeamSide
  point?: NormalizedPoint
}

export interface TacticalFact {
  id: string
  label: string
  value: number
  unit: 'players' | 'metres' | 'degrees' | 'count' | 'ratio'
  side?: TeamSide
  evidence: AnalysisEvidence[]
}

export interface AnalysisFinding {
  id: string
  category: AnalysisCategory
  severity: AnalysisSeverity
  title: string
  explanation: string
  recommendation: string
  evidence: AnalysisEvidence[]
  assumptions: string[]
}

export interface AnalysisPayloadPlayer {
  /** Assigned squad player id, never invented. */
  id: string
  /** Formation slot id used by Apply-to-Board actions (present on Batch 2 payloads). */
  slotId?: string
  name: string
  number: number
  /** Coach-entered tactical role, falling back to the position label. */
  role: string
  position: string
  /** Formation slot label, e.g. LCB, CM, ST. */
  slot: string
  duty: PlayerDuty
  /** Exact global normalised pitch coordinate: x 0 left goal line → 1 right goal line. */
  x: number
  /** Exact global normalised pitch coordinate: y 0 top touchline → 1 bottom touchline. */
  y: number
  instructionTags?: string[]
  note?: string
}

export interface AnalysisPayloadTeam {
  name: string
  formation: string
  /** Assigned players only. The away team is the opponent. */
  players: AnalysisPayloadPlayer[]
}

export interface AnalysisPayloadEquipment {
  id: string
  type: EquipmentType
  label: string
  x: number
  y: number
  rotation: number
  color: string
}

/** Pitch format and physical dimensions used for spatial reasoning. */
export interface AnalysisPitchSummary {
  format: AnalysisMatchFormat
  lengthMeters: number
  widthMeters: number
}

/** Equipment counts and where the placed items sit across pitch thirds and channels. */
export interface AnalysisEquipmentSummary {
  total: number
  countsByType: Partial<Record<EquipmentType, number>>
  zones: {
    defensiveThird: number
    middleThird: number
    attackingThird: number
    leftChannel: number
    centralChannel: number
    rightChannel: number
  }
}

/** Compact description of a simulated sequence; never a claim about real-match data. */
export interface AnalysisSimulationSummary {
  frameCount: number
  durationSeconds: number
  ballDistanceMeters: number
  /** Ball position in metres at the start of the sequence, when frames exist. */
  ballStart?: { x: number; y: number }
  passCount: number
  /** Human-readable pass sequence, e.g. "#9 Ali Hassan → #10 Omar Saleh". */
  passChain: string[]
  /** SHA-256 of the normalized frame sequence so cached analyses distinguish identical-looking runs. */
  frameDigest?: string
}

/** Compact Studio keyframes used by the Keyframe Transition Audit. */
export interface AnalysisKeyframeSummary {
  id: string
  duration: number
  hold?: number
  players: Record<string, [number, number]>
  ball: { x: number; y: number; attachedPlayerId?: string }
}

export interface AnalysisPayload {
  schemaVersion: typeof ANALYSIS_SCHEMA_VERSION
  /** Selected cloud workspace, checked against the signed-in role by the analysis server. */
  organizationId?: string
  sessionId: string
  sessionName: string
  format: MatchFormatId
  /** Canonical analysis format label: 11v11, 7v7 or 5v5-futsal. */
  matchFormat: AnalysisMatchFormat
  workspace: unknown
  facts: TacticalFact[]
  language: 'en' | 'ar'
  teamPrinciples?: { squadName: string; principles: string }[]
  /** Explicit global coordinates, names, numbers, roles and opponent setup. */
  teams: { home: AnalysisPayloadTeam; away: AnalysisPayloadTeam }
  /** Placed training equipment in global pitch coordinates. */
  equipment: AnalysisPayloadEquipment[]
  /** Detected or explicitly selected coaching mode for this board. */
  mode?: AnalysisMode
  /** Pitch format and dimensions in metres. */
  pitch?: AnalysisPitchSummary
  /** Equipment type counts and rough spatial distribution. */
  equipmentSummary?: AnalysisEquipmentSummary
  /** Simulation sequence summary when frames are available. */
  simulationSummary?: AnalysisSimulationSummary
  /** Studio keyframe poses, included for transitions between attack/defense states. */
  keyframes?: AnalysisKeyframeSummary[]
  /** Counter-Tactic, keyframe Transition Audit or Drill Generator workflow. */
  analystMode?: AnalystMode
  /** When true, the analyst also returns validated Apply-to-Board actions. */
  includeBoardActions?: boolean
  runSummary?: unknown
}

export interface AnalysisResult {
  schemaVersion: typeof ANALYSIS_SCHEMA_VERSION
  analysisId: string
  createdAt: string
  provider: { model: string; version: string }
  disclaimer: string
  findings: AnalysisFinding[]
  facts: TacticalFact[]
}
