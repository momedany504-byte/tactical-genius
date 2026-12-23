import type { MatchFormatId } from './format.types'
import type { TeamSide } from './common'
import type { NormalizedPoint } from './common'
import type { PlayerDuty } from './tactics'
import type { EquipmentType } from './equipment'

export const ANALYSIS_SCHEMA_VERSION = 1 as const

/** Match format names understood by the analysis prompt and queue clients. */
export const ANALYSIS_MATCH_FORMATS = ['11v11', '7v7', '5v5-futsal'] as const
export type AnalysisMatchFormat = (typeof ANALYSIS_MATCH_FORMATS)[number]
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
  /** Live broadcast context grants priority 1 without bypassing the daily quota. */
  liveBroadcast?: boolean
  /** VIP context grants priority 1 without bypassing the daily quota. */
  vip?: boolean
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
