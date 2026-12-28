import type { EntityId, ISODateString, NormalizedPoint, TeamSide } from './common.js'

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
  'stay-central',
  'drift-wide',
  'come-short',
  'drop-between-defenders',
  'late-arrival-in-box',
  'get-into-box',
  'stay-forward',
  'cut-passing-lanes',
  'tackle-harder',
  'stay-back-while-attacking',
  'come-back-on-defence',
  'fly-keeper-join-build-up',
  'shorter-passing',
  'direct-passing',
  'take-risks',
  'hold-up-ball',
  'dribble-more',
  'shoot-more-often',
  'distribute-quickly',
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
  'stay-central': 'Stay central',
  'drift-wide': 'Drift wide',
  'come-short': 'Come short',
  'drop-between-defenders': 'Drop between defenders',
  'late-arrival-in-box': 'Late arrival in box',
  'get-into-box': 'Get into box',
  'stay-forward': 'Stay forward',
  'cut-passing-lanes': 'Cut passing lanes',
  'tackle-harder': 'Tackle harder',
  'stay-back-while-attacking': 'Stay back while attacking',
  'come-back-on-defence': 'Come back on defence',
  'fly-keeper-join-build-up': 'Fly keeper / Join build-up',
  'shorter-passing': 'Shorter passing',
  'direct-passing': 'Direct passing',
  'take-risks': 'Take risks',
  'hold-up-ball': 'Hold up ball',
  'dribble-more': 'Dribble more',
  'shoot-more-often': 'Shoot more often',
  'distribute-quickly': 'Distribute quickly',
}

export interface PlayerInstructionTagGroup {
  id: string
  label: string
  tags: readonly PlayerInstructionTag[]
}

/**
 * Coach-facing organization of the instruction catalogue. The groups are a
 * presentation layer only: the canonical PLAYER_INSTRUCTION_TAGS order, IDs,
 * conflict rules and legacy sanitization stay unchanged.
 */
export const PLAYER_INSTRUCTION_TAG_GROUPS = [
  {
    id: 'movement-positioning',
    label: 'Movement & Positioning',
    tags: ['stay-wide', 'stay-narrow', 'cut-inside', 'overlap', 'underlap', 'hold-position', 'stay-central', 'drift-wide', 'drop-deeper', 'push-higher', 'drop-between-defenders', 'come-short'],
  },
  {
    id: 'attacking-runs',
    label: 'Attacking Runs',
    tags: ['run-in-behind', 'stay-forward', 'get-into-box', 'late-arrival-in-box', 'stay-back-while-attacking'],
  },
  {
    id: 'on-the-ball-passing',
    label: 'On the Ball & Passing',
    tags: ['show-for-ball', 'shorter-passing', 'direct-passing', 'take-risks', 'hold-up-ball', 'dribble-more', 'shoot-more-often'],
  },
  {
    id: 'pressing-defending',
    label: 'Pressing & Defending',
    tags: ['press-aggressively', 'delay-press', 'man-mark', 'cover-space', 'cut-passing-lanes', 'tackle-harder', 'come-back-on-defence', 'mark-posts'],
  },
  {
    id: 'goalkeeper',
    label: 'Goalkeeper',
    tags: ['sweeper-keeper', 'fly-keeper-join-build-up', 'distribute-quickly'],
  },
] as const satisfies readonly PlayerInstructionTagGroup[]

/**
 * Tags that only make sense for a goalkeeper. The simulator applies them only
 * to goalkeepers and safely ignores them when carried by an outfielder.
 */
export const GOALKEEPER_ONLY_INSTRUCTION_TAGS = ['sweeper-keeper', 'fly-keeper-join-build-up'] as const
export type GoalkeeperOnlyInstructionTag = (typeof GOALKEEPER_ONLY_INSTRUCTION_TAGS)[number]

export function isGoalkeeperOnlyInstructionTag(tag: PlayerInstructionTag): boolean {
  return (GOALKEEPER_ONLY_INSTRUCTION_TAGS as readonly string[]).includes(tag)
}

/**
 * Mutually exclusive instruction pairs. The first entry wins when stale or
 * imported data contains both tags; UI toggles always remove the counterpart
 * of the tag the coach has just chosen.
 */
export const PLAYER_INSTRUCTION_CONFLICTS: ReadonlyArray<readonly [PlayerInstructionTag, PlayerInstructionTag]> = [
  ['stay-wide', 'stay-narrow'],
  ['stay-wide', 'cut-inside'],
  ['stay-wide', 'stay-central'],
  ['stay-wide', 'drift-wide'],
  ['stay-narrow', 'drift-wide'],
  ['stay-central', 'drift-wide'],
  ['stay-forward', 'come-back-on-defence'],
  ['press-aggressively', 'delay-press'],
  ['hold-position', 'run-in-behind'],
  ['shorter-passing', 'direct-passing'],
]

/** Every tag that conflicts with the supplied tag, from either side of a pair. */
export function conflictingInstructionTags(tag: PlayerInstructionTag): PlayerInstructionTag[] {
  const conflicts: PlayerInstructionTag[] = []
  for (const [first, second] of PLAYER_INSTRUCTION_CONFLICTS) {
    if (first === tag) conflicts.push(second)
    else if (second === tag) conflicts.push(first)
  }
  return conflicts
}

/** Adds or removes a tag in the UI while enforcing mutual exclusion. */
export function togglePlayerInstructionTag(
  tags: readonly PlayerInstructionTag[],
  tag: PlayerInstructionTag,
  checked: boolean,
): PlayerInstructionTag[] {
  if (!checked) return tags.filter((item) => item !== tag)
  if (tags.includes(tag)) return [...tags]
  const blocked = new Set<PlayerInstructionTag>(conflictingInstructionTags(tag))
  return [...tags.filter((item) => !blocked.has(item)), tag]
}

/**
 * Sanitizes arbitrary persisted tag input: unknown/legacy tags are ignored,
 * duplicates collapse, conflicting pairs resolve deterministically (first
 * entry of each conflict pair wins) and the result is in canonical order.
 */
export function resolvePlayerInstructionTags(tags: readonly unknown[]): PlayerInstructionTag[] {
  const present = new Set<PlayerInstructionTag>()
  for (const tag of tags) {
    if (typeof tag === 'string' && (PLAYER_INSTRUCTION_TAGS as readonly string[]).includes(tag)) {
      present.add(tag as PlayerInstructionTag)
    }
  }
  for (const [winner, loser] of PLAYER_INSTRUCTION_CONFLICTS) {
    if (present.has(winner) && present.has(loser)) present.delete(loser)
  }
  return PLAYER_INSTRUCTION_TAGS.filter((tag) => present.has(tag))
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
