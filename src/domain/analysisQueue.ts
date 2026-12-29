/**
 * Structured tactical analysis output returned by queue workers and validated
 * on both the server and the browser before rendering.
 */
import type { NormalizedPoint, TeamSide } from './common.js'
import { PLAYER_INSTRUCTION_TAGS } from './tactics.js'
import type { PlayerDuty, PlayerInstructionTag } from './tactics.js'
import type { AnalystMode } from './analysis.js'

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

export interface AnalysisCounterTactic {
  adjustment: string
  reason: string
  execution: string
  risk: string
  pressing_trap_trigger?: string
  target_half_space?: string
  opponent_kill_sequence?: string
  trade_off?: string
}

export interface AnalysisTransitionAudit {
  transition: string
  gap: string
  pressing_risk: string
  cover_shadow: string
  fix: string
  recovery_distance_meters?: string
  most_exposed_channel?: string
  counter_press_rule?: string
}

export interface AnalysisDrill {
  title: string
  objective: string
  setup: string
  dimensions: string
  coaching_points: string[]
  progression: string
  regression: string
  duration: string
  pitch_dimensions_meters?: string
  player_split?: string
  sets?: string
  ball_start_restart_trigger?: string
  scoring_condition?: string
}

/**
 * Non-destructive overlay suggestion. Coordinates are global normalized
 * pitch space (0–1); malformed items are dropped before this type is built.
 */
export type SuggestedDrawing =
  | {
      id: string
      type: 'arrow'
      label: string
      color: string
      from: NormalizedPoint
      to: NormalizedPoint
    }
  | {
      id: string
      type: 'zone'
      label: string
      color: string
      center: NormalizedPoint
      radius: number
    }
  | {
      id: string
      type: 'highlight'
      label: string
      color: string
      center?: NormalizedPoint
      radius?: number
      playerId?: string
    }

/** A safe, structured action the coach can apply to the live board with Undo. */
export type AnalysisBoardAction =
  | {
      type: 'move-player'
      side: TeamSide
      slot_id: string
      x: number
      y: number
      reason?: string
    }
  | {
      type: 'add-arrow'
      side?: TeamSide | null
      from: NormalizedPoint
      to: NormalizedPoint
      style?: 'pass' | 'movement' | 'run'
      label?: string
      reason?: string
    }
  | {
      type: 'update-instruction'
      side: TeamSide
      slot_id: string
      duty?: PlayerDuty
      instruction_tags?: PlayerInstructionTag[]
      note?: string
      reason?: string
    }

export interface TacticalAnalysisOutput {
  executive_summary: string
  principles_of_play: AnalysisPrinciplesOfPlay
  strengths: AnalysisStrength[]
  weaknesses_and_gaps: AnalysisWeakness[]
  player_by_player_movements: AnalysisPlayerMovement[]
  actionable_tactical_solutions: AnalysisTacticalSolution[]
  /** Counter-Tactic mode (also allowed alongside the standard analysis). */
  counter_tactic?: AnalysisCounterTactic[]
  /** Keyframe Transition Audit mode. */
  transition_audit?: AnalysisTransitionAudit[]
  /** Drill Generator mode. */
  drill?: AnalysisDrill
  /** Optional Apply-to-Board payload; validated again before mutating a board. */
  board_actions?: AnalysisBoardAction[]
  /** Full Analysis structural decision layer. */
  blind_spot?: string
  opponent_kill_sequence?: string
  overload_and_halfspace_verdict?: string
  tactical_fix?: string
  trade_off?: string
  training_drill?: string
  /** Non-destructive AI Overlay suggestions for every workflow. */
  suggested_drawings?: SuggestedDrawing[]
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

/** Strips leaked UUIDs from coach-facing prose so player references stay as `#<shirtNumber> <name> (<role>)`. */
const UUID_PATTERN = /#?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi

/** Strips raw normalized coordinates (e.g. `x: 0.05, y: 0.5` or `(0.05, 0.5)`) from coach-facing prose. */
const RAW_COORD_PATTERN = /\(?\s*x\s*:\s*0?\.\d+\s*,\s*y\s*:\s*0?\.\d+\s*\)?|\(\s*0?\.\d+\s*,\s*0?\.\d+\s*\)/g

function stripLeakedUuids(text: string): string {
  return text.replace(UUID_PATTERN, '').replace(/[ \t]+/g, ' ').trim()
}

function stripRawCoords(text: string): string {
  return text.replace(RAW_COORD_PATTERN, ' ').replace(/[ \t]+/g, ' ').trim()
}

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
  return stripLeakedUuids(stripRawCoords(value.trim()))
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

function readCounterTactics(value: unknown): AnalysisCounterTactic[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > MAX_LIST) throw new Error('counter_tactic must be an array.')
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`counter_tactic[${index}] must be an object.`)
    const path = `counter_tactic[${index}]`
    return {
      adjustment: readText(item, 'adjustment', path),
      reason: readText(item, 'reason', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      execution: readText(item, 'execution', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      risk: readText(item, 'risk', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      ...optionalTexts(item, ['pressing_trap_trigger', 'target_half_space', 'opponent_kill_sequence', 'trade_off']),
    }
  })
}

function readTransitionAudit(value: unknown): AnalysisTransitionAudit[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > MAX_LIST) throw new Error('transition_audit must be an array.')
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`transition_audit[${index}] must be an object.`)
    const path = `transition_audit[${index}]`
    return {
      transition: readText(item, 'transition', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      gap: readText(item, 'gap', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      pressing_risk: readText(item, 'pressing_risk', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      cover_shadow: readText(item, 'cover_shadow', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      fix: readText(item, 'fix', path, MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
      ...optionalTexts(item, ['recovery_distance_meters', 'most_exposed_channel', 'counter_press_rule']),
    }
  })
}

function readDrill(value: unknown): AnalysisDrill | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw new Error('drill must be an object.')
  const coachingPoints = value.coaching_points
  if (!Array.isArray(coachingPoints) || coachingPoints.length === 0 || coachingPoints.length > 20
    || !coachingPoints.every((item) => typeof item === 'string' && item.trim().length > 0 && item.length <= MAX_FIELD)) {
    throw new Error('drill.coaching_points must be a non-empty list of coaching cues.')
  }
  return {
    title: readText(value, 'title', 'drill'),
    objective: readText(value, 'objective', 'drill', MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
    setup: readText(value, 'setup', 'drill', MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
    dimensions: readText(value, 'dimensions', 'drill', MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
    coaching_points: coachingPoints.map((item) => (item as string).trim()),
    progression: readText(value, 'progression', 'drill', MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
    regression: readText(value, 'regression', 'drill', MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
    duration: readText(value, 'duration', 'drill', MAX_FIELD, DEFAULT_ANALYSIS_TEXT),
    ...optionalTexts(value, ['pitch_dimensions_meters', 'player_split', 'sets', 'ball_start_restart_trigger', 'scoring_condition']),
  }
}

function optionalTexts<K extends string>(record: Record<string, unknown>, keys: readonly K[]): Partial<Record<K, string>> {
  const result: Partial<Record<K, string>> = {}
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim() && value.length <= MAX_FIELD) result[key] = stripLeakedUuids(stripRawCoords(value.trim()))
  }
  return result
}

function unitPoint(value: unknown, path: string): NormalizedPoint | null {
  if (!isRecord(value)) return null
  const x = value.x
  const y = value.y
  if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 1) return null
  if (typeof y !== 'number' || !Number.isFinite(y) || y < 0 || y > 1) return null
  void path
  return { x, y }
}

/** Parses one untrusted model action; returns null rather than risking a board write. */
export function parseAnalysisBoardAction(value: unknown): AnalysisBoardAction | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null
  const reasonValue = value.reason
  if (reasonValue !== undefined && (typeof reasonValue !== 'string' || reasonValue.length > MAX_FIELD)) return null
  const reason = typeof reasonValue === 'string' && reasonValue.trim() ? reasonValue.trim() : undefined
  const sideValue = value.side
  if (value.type === 'move-player') {
    if (sideValue !== 'home' && sideValue !== 'away') return null
    const slotId = value.slot_id ?? value.slotId
    if (typeof slotId !== 'string' || !slotId.trim() || slotId.length > 200) return null
    const x = value.x
    const y = value.y
    if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 1) return null
    if (typeof y !== 'number' || !Number.isFinite(y) || y < 0 || y > 1) return null
    return { type: 'move-player', side: sideValue, slot_id: slotId.trim(), x, y, ...(reason ? { reason } : {}) }
  }
  if (value.type === 'add-arrow') {
    if (sideValue !== undefined && sideValue !== null && sideValue !== 'home' && sideValue !== 'away') return null
    const from = unitPoint(value.from, 'from')
    const to = unitPoint(value.to, 'to')
    if (!from || !to) return null
    if (Math.hypot(to.x - from.x, to.y - from.y) < 0.015) return null
    const style = value.style === 'pass' || value.style === 'movement' || value.style === 'run' ? value.style : 'movement'
    const labelValue = value.label
    if (labelValue !== undefined && (typeof labelValue !== 'string' || labelValue.length > 240)) return null
    const label = typeof labelValue === 'string' && labelValue.trim() ? labelValue.trim() : undefined
    return {
      type: 'add-arrow', ...(sideValue === 'home' || sideValue === 'away' ? { side: sideValue } : {}),
      from, to, style, ...(label ? { label } : {}), ...(reason ? { reason } : {}),
    }
  }
  if (value.type === 'update-instruction') {
    if (sideValue !== 'home' && sideValue !== 'away') return null
    const slotId = value.slot_id ?? value.slotId
    if (typeof slotId !== 'string' || !slotId.trim() || slotId.length > 200) return null
    const dutyValue = value.duty
    if (dutyValue !== undefined && dutyValue !== 'defend' && dutyValue !== 'support' && dutyValue !== 'attack') return null
    const rawTags = value.instruction_tags ?? value.instructionTags ?? value.tags
    let tags: PlayerInstructionTag[] | undefined
    if (rawTags !== undefined) {
      if (!Array.isArray(rawTags)) return null
      tags = [...new Set(rawTags.filter((tag): tag is PlayerInstructionTag =>
        typeof tag === 'string' && (PLAYER_INSTRUCTION_TAGS as readonly string[]).includes(tag)))]
    }
    const noteValue = value.note
    if (noteValue !== undefined && (typeof noteValue !== 'string' || noteValue.length > 2000)) return null
    const note = typeof noteValue === 'string' ? noteValue.trim() : undefined
    if (dutyValue === undefined && tags === undefined && note === undefined) return null
    return {
      type: 'update-instruction', side: sideValue, slot_id: slotId.trim(),
      ...(dutyValue !== undefined ? { duty: dutyValue } : {}),
      ...(tags !== undefined ? { instruction_tags: tags } : {}),
      ...(note !== undefined ? { note } : {}),
      ...(reason ? { reason } : {}),
    }
  }
  return null
}

/** Keeps only well-formed actions; unknown or invalid items are ignored. */
export function parseAnalysisBoardActions(value: unknown): AnalysisBoardAction[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error('board_actions must be an array.')
  if (value.length > MAX_LIST) throw new Error('board_actions has too many entries.')
  return value.flatMap((item) => {
    const parsed = parseAnalysisBoardAction(item)
    return parsed ? [parsed] : []
  })
}

function clampUnit(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(1, value))
}

function parsePoint(value: unknown): NormalizedPoint | null {
  if (!isRecord(value)) return null
  const x = clampUnit(value.x)
  const y = clampUnit(value.y)
  return x === null || y === null ? null : { x, y }
}

function validOverlayColor(value: unknown): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '#2FBF7A'
}

/** Parses AI overlay suggestions defensively; malformed entries disappear. */
export function parseSuggestedDrawings(value: unknown): SuggestedDrawing[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return []
  const parsed: SuggestedDrawing[] = []
  for (const [index, item] of value.slice(0, 24).entries()) {
    if (!isRecord(item) || typeof item.type !== 'string') continue
    const id = typeof item.id === 'string' && item.id.trim() && item.id.length <= 120
      ? item.id.trim() : `ai-overlay-${index + 1}`
    const labelValue = typeof item.label === 'string' ? item.label.trim().slice(0, 120) : ''
    const label = labelValue || 'AI suggestion'
    const color = validOverlayColor(item.color)
    if (item.type === 'arrow') {
      const from = parsePoint(item.from)
      const to = parsePoint(item.to)
      if (!from || !to || Math.hypot(to.x - from.x, to.y - from.y) < 0.008) continue
      parsed.push({ id, type: 'arrow', label, color, from, to })
      continue
    }
    if (item.type === 'zone') {
      const center = parsePoint(item.center)
      const radius = typeof item.radius === 'number' && Number.isFinite(item.radius)
        ? Math.max(0.02, Math.min(0.45, item.radius)) : null
      if (!center || radius === null) continue
      parsed.push({ id, type: 'zone', label, color, center, radius })
      continue
    }
    if (item.type === 'highlight') {
      const center = parsePoint(item.center) ?? undefined
      const playerId = typeof item.playerId === 'string' && item.playerId.trim()
        ? item.playerId.trim().slice(0, 200) : undefined
      if (!center && !playerId) continue
      const radius = typeof item.radius === 'number' && Number.isFinite(item.radius)
        ? Math.max(0.015, Math.min(0.25, item.radius)) : undefined
      parsed.push({
        id, type: 'highlight', label, color,
        ...(center ? { center } : {}),
        ...(radius !== undefined ? { radius } : {}),
        ...(playerId ? { playerId } : {}),
      })
    }
  }
  return parsed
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
export function validateTacticalAnalysisOutput(
  value: unknown,
  options: { analystMode?: AnalystMode } = {},
): TacticalAnalysisOutput {
  if (!isRecord(value)) throw new Error('The analysis response could not be read.')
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
  const counter_tactic = readCounterTactics(value.counter_tactic)
  const transition_audit = readTransitionAudit(value.transition_audit)
  const drill = readDrill(value.drill)
  const board_actions = parseAnalysisBoardActions(value.board_actions)
  const suggested_drawings = parseSuggestedDrawings(value.suggested_drawings)
  const structural = optionalTexts(value, [
    'blind_spot', 'opponent_kill_sequence', 'overload_and_halfspace_verdict',
    'tactical_fix', 'trade_off', 'training_drill',
  ])
  const mode = options.analystMode ?? 'standard'
  if (mode === 'counter-tactic' && !counter_tactic?.length) throw new Error('counter_tactic must contain at least one counter-adjustment.')
  if (mode === 'transition-audit' && !transition_audit?.length) throw new Error('transition_audit must contain at least one transition finding.')
  if (mode === 'drill-generator' && !drill) throw new Error('drill is required for the Drill Generator.')
  // Transitions are coach-critical: never render the placeholder for either field.
  for (const key of transitionKeys) {
    if (principles_of_play.transitions[key] === DEFAULT_ANALYSIS_TEXT) {
      throw new Error(`principles_of_play.transitions.${key} must be a meaningful non-empty string.`)
    }
  }
  return {
    executive_summary,
    principles_of_play,
    strengths,
    weaknesses_and_gaps,
    player_by_player_movements,
    actionable_tactical_solutions,
    ...(counter_tactic !== undefined ? { counter_tactic } : {}),
    ...(transition_audit !== undefined ? { transition_audit } : {}),
    ...(drill !== undefined ? { drill } : {}),
    ...(board_actions !== undefined ? { board_actions } : {}),
    ...(suggested_drawings !== undefined ? { suggested_drawings } : {}),
    ...structural,
  }
}

export function isAnalysisJobStatus(value: unknown): value is AnalysisJobStatus {
  return value === 'pending' || value === 'processing' || value === 'completed' || value === 'failed'
}
