/**
 * Structured tactical analysis output returned by queue workers and validated
 * on both the server and the browser before rendering.
 */
export const TACTICAL_ANALYSIS_SCHEMA_VERSION = 2 as const

export interface AnalysisPrinciplesInPossession {
  width: string
  depth: string
  support_and_triangles: string
  penetration: string
  gk_build_up_role: string
}

export interface AnalysisPrinciplesOutOfPossession {
  compactness: string
  cover_and_balance: string
  pressing_traps: string
  rest_defense: string
}

export interface AnalysisPrinciplesTransitions {
  attack_to_defense: string
  defense_to_attack: string
}

export interface AnalysisPrinciplesOfPlay {
  in_possession: AnalysisPrinciplesInPossession
  out_of_possession: AnalysisPrinciplesOutOfPossession
  transitions: AnalysisPrinciplesTransitions
}

export interface AnalysisStrength {
  title: string
  detail: string
  exploitable_zone: string
}

export interface AnalysisWeakness {
  title: string
  detail: string
  vulnerability_zone: string
}

export interface AnalysisPlayerMovement {
  player_label: string
  current_role: string
  off_ball_movement: string
  trigger: string
  exact_adjustment: string
}

export interface AnalysisTacticalSolution {
  problem: string
  solution: string
  expected_outcome: string
}

export interface TacticalAnalysisOutput {
  executive_summary: string
  principles_of_play: AnalysisPrinciplesOfPlay
  strengths: AnalysisStrength[]
  weaknesses_and_gaps: AnalysisWeakness[]
  player_by_player_movements: AnalysisPlayerMovement[]
  actionable_tactical_solutions: AnalysisTacticalSolution[]
}

/** Queue row shape as returned by Supabase and consumed by the Operations Room. */
export type AnalysisJobStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface AnalysisQueueRow {
  id: string
  user_id: string
  payload?: unknown
  priority: number
  status: AnalysisJobStatus
  provider_used: string | null
  attempts: number
  error_message: string | null
  result: TacticalAnalysisOutput | null
  created_at: string
  updated_at: string
}

/** Completed analysis persisted in this browser's history. */
export interface QueuedAnalysisResult {
  schemaVersion: typeof TACTICAL_ANALYSIS_SCHEMA_VERSION
  analysisId: string
  createdAt: string
  provider: string
  result: TacticalAnalysisOutput
}

const MAX_SUMMARY = 8000
const MAX_FIELD = 2000
const MAX_LIST = 60

/**
 * Neutral filler for a missing or blank subordinate text field. Providers
 * occasionally omit one principle or one list-item field; a safe placeholder
 * keeps that single field from rejecting an otherwise complete analysis.
 */
export const DEFAULT_ANALYSIS_TEXT = 'Not specified.'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function readText(
  record: Record<string, unknown>,
  key: string,
  path: string,
  max = MAX_FIELD,
  fallback?: string,
): string {
  const value = record[key]
  if (typeof value !== 'string' || value.trim().length === 0) {
    if (fallback !== undefined) return fallback
    throw new Error(`${path}.${key} must be a non-empty string.`)
  }
  if (value.length > max) throw new Error(`${path}.${key} is too long.`)
  return value.trim()
}

/**
 * Reads a group of subordinate text fields. The section itself may be missing
 * or malformed without discarding the analysis: every field falls back to
 * {@link DEFAULT_ANALYSIS_TEXT} so the renderer still has usable strings.
 */
function readSoftTextObject<T>(value: unknown, keys: readonly string[], path: string): T {
  const record = isRecord(value) ? value : {}
  const output: Record<string, string> = {}
  for (const key of keys) output[key] = readText(record, key, path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT)
  return output as T
}

function readList<T>(value: unknown, path: string, keys: readonly string[], map: (item: Record<string, string>, itemPath: string) => T): T[] {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array.`)
  if (value.length > MAX_LIST) throw new Error(`${path} has too many entries.`)
  return value.map((item, index) => {
    const itemPath = `${path}[${index}]`
    if (!isRecord(item)) throw new Error(`${itemPath} must be an object.`)
    const mapped: Record<string, string> = {}
    for (const key of keys) mapped[key] = readText(item, key, itemPath, MAX_FIELD, DEFAULT_ANALYSIS_TEXT)
    return map(mapped, itemPath)
  })
}

const MOVEMENT_KEYS = ['player_label', 'current_role', 'off_ball_movement', 'trigger', 'exact_adjustment'] as const

/**
 * Player movements tolerate individual malformed entries from a provider: the
 * list must still be an array, but non-object items or objects missing required
 * text fields are dropped so one bad element does not reject a valid analysis.
 */
function readPlayerMovements(value: unknown): AnalysisPlayerMovement[] {
  if (!Array.isArray(value)) throw new Error('player_by_player_movements must be an array.')
  if (value.length > MAX_LIST) throw new Error('player_by_player_movements has too many entries.')
  const movements: AnalysisPlayerMovement[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const fields: Record<string, string> = {}
    let valid = true
    for (const key of MOVEMENT_KEYS) {
      const raw = item[key]
      if (typeof raw !== 'string' || raw.trim().length === 0 || raw.length > MAX_FIELD) {
        valid = false
        break
      }
      fields[key] = raw.trim()
    }
    if (!valid) continue
    movements.push({
      player_label: fields.player_label ?? '',
      current_role: fields.current_role ?? '',
      off_ball_movement: fields.off_ball_movement ?? '',
      trigger: fields.trigger ?? '',
      exact_adjustment: fields.exact_adjustment ?? '',
    })
  }
  return movements
}

/**
 * Validates the provider's structured JSON, keeping only the fields defined by
 * the analysis contract. The top-level sections, summary and list containers
 * are required so the worker can fail over on an unusable response. Individual
 * text fields inside `principles_of_play` and the list items are subordinate:
 * blank or missing values are normalized to a safe placeholder instead of
 * rejecting the entire analysis. Malformed individual
 * `player_by_player_movements` entries are still filtered.
 */
export function validateTacticalAnalysisOutput(value: unknown): TacticalAnalysisOutput {
  if (!isRecord(value)) throw new Error('The analysis response must be a JSON object.')
  const executive_summary = readText(value, 'executive_summary', 'result', MAX_SUMMARY)
  const principles = value.principles_of_play
  if (!isRecord(principles)) throw new Error('principles_of_play must be an object.')
  const inPossessionKeys = ['width', 'depth', 'support_and_triangles', 'penetration', 'gk_build_up_role'] as const
  const outOfPossessionKeys = ['compactness', 'cover_and_balance', 'pressing_traps', 'rest_defense'] as const
  const transitionKeys = ['attack_to_defense', 'defense_to_attack'] as const
  const principles_of_play: AnalysisPrinciplesOfPlay = {
    in_possession: readSoftTextObject<AnalysisPrinciplesInPossession>(principles.in_possession, inPossessionKeys, 'principles_of_play.in_possession'),
    out_of_possession: readSoftTextObject<AnalysisPrinciplesOutOfPossession>(principles.out_of_possession, outOfPossessionKeys, 'principles_of_play.out_of_possession'),
    transitions: readSoftTextObject<AnalysisPrinciplesTransitions>(principles.transitions, transitionKeys, 'principles_of_play.transitions'),
  }
  const strengths = readList<AnalysisStrength>(value.strengths, 'strengths', ['title', 'detail', 'exploitable_zone'], (item) => ({
    title: item.title ?? '', detail: item.detail ?? '', exploitable_zone: item.exploitable_zone ?? '',
  }))
  const weaknesses_and_gaps = readList<AnalysisWeakness>(value.weaknesses_and_gaps, 'weaknesses_and_gaps', ['title', 'detail', 'vulnerability_zone'], (item) => ({
    title: item.title ?? '', detail: item.detail ?? '', vulnerability_zone: item.vulnerability_zone ?? '',
  }))
  const player_by_player_movements = readPlayerMovements(value.player_by_player_movements)
  const actionable_tactical_solutions = readList<AnalysisTacticalSolution>(value.actionable_tactical_solutions, 'actionable_tactical_solutions', ['problem', 'solution', 'expected_outcome'], (item) => ({
    problem: item.problem ?? '', solution: item.solution ?? '', expected_outcome: item.expected_outcome ?? '',
  }))
  return {
    executive_summary,
    principles_of_play,
    strengths,
    weaknesses_and_gaps,
    player_by_player_movements,
    actionable_tactical_solutions,
  }
}

export function isAnalysisJobStatus(value: unknown): value is AnalysisJobStatus {
  return value === 'pending' || value === 'processing' || value === 'completed' || value === 'failed'
}
