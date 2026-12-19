import type { MatchFormatId } from './format.types'
import type { TeamSide } from './common'
import type { NormalizedPoint } from './common'

export const ANALYSIS_SCHEMA_VERSION = 1 as const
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

export interface AnalysisPayload {
  schemaVersion: typeof ANALYSIS_SCHEMA_VERSION
  /** Selected cloud workspace, checked against the signed-in role by the analysis server. */
  organizationId?: string
  sessionId: string
  sessionName: string
  format: MatchFormatId
  workspace: unknown
  facts: TacticalFact[]
  language?: 'en' | 'ar'
  teamPrinciples?: { squadName: string; principles: string }[]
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
