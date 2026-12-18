import type { EntityId, ISODateString, NormalizedPoint, TeamSide } from './common'

/**
 * Tactical drawing model.
 *
 * Drawings live in global normalised pitch space (see `domain/coordinates.ts`),
 * independent of the 3D renderer. Stroke widths are stored in metres so scenes
 * look consistent on every pitch size and in exported PNGs.
 */

export const DRAWING_KINDS = [
  'pass',
  'movement',
  'run',
  'defensive-line',
  'pressing-zone',
  'tactical-area',
  'freehand',
  'note',
] as const

export type DrawingKind = (typeof DRAWING_KINDS)[number]

export type DrawingShape = 'path' | 'zone' | 'note'

export interface DrawingKindInfo {
  label: string
  description: string
  shape: DrawingShape
  /** Minimum number of anchor points required before a drawing can be committed. */
  minPoints: number
}

export const DRAWING_KIND_INFO: Record<DrawingKind, DrawingKindInfo> = {
  pass: {
    label: 'Passing line',
    description: 'Directed line showing a pass between players.',
    shape: 'path',
    minPoints: 2,
  },
  movement: {
    label: 'Movement arrow',
    description: 'Player movement from one position to another.',
    shape: 'path',
    minPoints: 2,
  },
  run: {
    label: 'Running path',
    description: 'Multi-point curved run, such as a third-man run or overlap.',
    shape: 'path',
    minPoints: 2,
  },
  'defensive-line': {
    label: 'Defensive line',
    description: 'Straight line marking the back line or a compact unit.',
    shape: 'path',
    minPoints: 2,
  },
  'pressing-zone': {
    label: 'Pressing zone',
    description: 'Polygon area where the team looks to trap or press.',
    shape: 'zone',
    minPoints: 3,
  },
  'tactical-area': {
    label: 'Tactical area',
    description: 'Polygon area highlighting a space to attack or protect.',
    shape: 'zone',
    minPoints: 3,
  },
  freehand: {
    label: 'Freehand',
    description: 'Freehand annotation drawn directly on the pitch.',
    shape: 'path',
    minPoints: 2,
  },
  note: {
    label: 'Text note',
    description: 'Short coaching note anchored to a point on the pitch.',
    shape: 'note',
    minPoints: 1,
  },
}

export interface DrawingStyle {
  /** CSS hex colour, e.g. `#F2C14E`. */
  color: string
  /** Stroke width in metres. */
  lineWidthMeters: number
  dashed: boolean
  /** 0–1 */
  opacity: number
}

export interface TacticalDrawing {
  id: EntityId
  kind: DrawingKind
  /** Global normalised points. Paths need 2+, zones 3+, notes 1. */
  points: NormalizedPoint[]
  style: DrawingStyle
  /** Text content for `note` drawings, or an optional caption for any other drawing. */
  label: string | null
  /** Optional team association used for colouring and analysis. */
  team: TeamSide | null
  createdAt: ISODateString
}

export type PlayerDuty = 'defend' | 'support' | 'attack'

export const PLAYER_DUTY_OPTIONS = [
  { value: 'defend', label: 'Defend' },
  { value: 'support', label: 'Support' },
  { value: 'attack', label: 'Attack' },
] as const satisfies ReadonlyArray<{ value: PlayerDuty; label: string }>

/** Controlled vocabulary of coaching instructions that the simulator can interpret. */
export const PLAYER_INSTRUCTION_TAGS = [
  'stay-wide',
  'stay-narrow',
  'cut-inside',
  'overlap',
  'underlap',
  'hold-position',
  'drop-deeper',
  'push-higher',
  'run-in-behind',
  'show-for-ball',
  'press-aggressively',
  'delay-press',
  'man-mark',
  'cover-space',
  'mark-posts',
  'sweeper-keeper',
] as const

export type PlayerInstructionTag = (typeof PLAYER_INSTRUCTION_TAGS)[number]

export const PLAYER_INSTRUCTION_TAG_LABELS: Record<PlayerInstructionTag, string> = {
  'stay-wide': 'Stay wide',
  'stay-narrow': 'Stay narrow',
  'cut-inside': 'Cut inside',
  overlap: 'Overlap',
  underlap: 'Underlap',
  'hold-position': 'Hold position',
  'drop-deeper': 'Drop deeper',
  'push-higher': 'Push higher',
  'run-in-behind': 'Run in behind',
  'show-for-ball': 'Show for the ball',
  'press-aggressively': 'Press aggressively',
  'delay-press': 'Delay press',
  'man-mark': 'Man-mark',
  'cover-space': 'Cover space',
  'mark-posts': 'Mark posts',
  'sweeper-keeper': 'Sweeper-keeper',
}

export interface PlayerInstruction {
  duty: PlayerDuty
  tags: PlayerInstructionTag[]
  /** Free-form note. Not interpreted by the simulation engine. */
  note: string
}

export function createDefaultPlayerInstruction(): PlayerInstruction {
  return { duty: 'support', tags: [], note: '' }
}

interface TacticalOption<T extends string> {
  value: T
  label: string
}

export const TEAM_MENTALITY_OPTIONS = [
  { value: 'very-defensive', label: 'Very defensive' },
  { value: 'defensive', label: 'Defensive' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'attacking', label: 'Attacking' },
  { value: 'very-attacking', label: 'Very attacking' },
] as const satisfies ReadonlyArray<TacticalOption<string>>

export type TeamMentality = (typeof TEAM_MENTALITY_OPTIONS)[number]['value']

export const TEAM_BUILD_UP_OPTIONS = [
  { value: 'short', label: 'Short build-up' },
  { value: 'mixed', label: 'Mixed build-up' },
  { value: 'direct', label: 'Direct' },
] as const satisfies ReadonlyArray<TacticalOption<string>>

export type TeamBuildUp = (typeof TEAM_BUILD_UP_OPTIONS)[number]['value']

export const TEAM_PRESSING_OPTIONS = [
  { value: 'low', label: 'Low block' },
  { value: 'mid', label: 'Mid block' },
  { value: 'high', label: 'High press' },
] as const satisfies ReadonlyArray<TacticalOption<string>>

export type TeamPressing = (typeof TEAM_PRESSING_OPTIONS)[number]['value']

export const TEAM_WIDTH_OPTIONS = [
  { value: 'narrow', label: 'Narrow' },
  { value: 'normal', label: 'Normal' },
  { value: 'wide', label: 'Wide' },
] as const satisfies ReadonlyArray<TacticalOption<string>>

export type TeamWidth = (typeof TEAM_WIDTH_OPTIONS)[number]['value']

export const TEAM_DEFENSIVE_LINE_OPTIONS = [
  { value: 'low', label: 'Low line' },
  { value: 'mid', label: 'Mid line' },
  { value: 'high', label: 'High line' },
] as const satisfies ReadonlyArray<TacticalOption<string>>

export type TeamDefensiveLine = (typeof TEAM_DEFENSIVE_LINE_OPTIONS)[number]['value']

export const TEAM_TRANSITION_OPTIONS = [
  { value: 'counter', label: 'Counter-attack' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'rest-defense', label: 'Rest defence' },
] as const satisfies ReadonlyArray<TacticalOption<string>>

export type TeamTransition = (typeof TEAM_TRANSITION_OPTIONS)[number]['value']

/**
 * Structured team instructions. Phase 6's simulation engine will map these
 * values to movement rules; until then they are editable data only.
 */
export interface TeamTactics {
  mentality: TeamMentality
  buildUp: TeamBuildUp
  pressing: TeamPressing
  width: TeamWidth
  defensiveLine: TeamDefensiveLine
  transition: TeamTransition
  notes: string
}

export const DEFAULT_TEAM_TACTICS: TeamTactics = {
  mentality: 'balanced',
  buildUp: 'mixed',
  pressing: 'mid',
  width: 'normal',
  defensiveLine: 'mid',
  transition: 'balanced',
  notes: '',
}

export function createDefaultTeamTactics(): TeamTactics {
  return { ...DEFAULT_TEAM_TACTICS }
}

/** True for drawings rendered as filled polygons rather than open paths. */
export function isZoneDrawing(kind: DrawingKind): boolean {
  return DRAWING_KIND_INFO[kind].shape === 'zone'
}
