import type { EntityId, ISODateString } from './common.js'
import type { MatchFormatId } from './format.types.js'
import type { PlayerLabelMode, PlayerPosition } from './player.js'
import type { PitchConfiguration } from './pitch.js'
import type { TeamColors } from './squad.js'
import type { PlayerInstruction, TacticalDrawing, TeamTactics } from './tactics.js'
import type { TrainingEquipmentItem } from './equipment.js'
import type { BallState } from './ball.js'
import type { SimulationTimeline } from './simulationMode.js'
import type { TacticalLayer } from './tacticalLayer.js'

/**
 * Version of the serialised tactical session shape. Increment when an existing
 * field changes meaning or is removed; Phase 5's persistence layer will own
 * validation and migrations for every stored version.
 */
export const SESSION_SCHEMA_VERSION = 1 as const

/**
 * A placed player slot in a team's starting lineup.
 * `x` / `y` use the team's attacking coordinate space (see `domain/coordinates.ts`).
 */
export interface LineupSlot {
  id: EntityId
  /** Formation slot key this placement originated from, e.g. `"lcb"`. */
  key: string
  label: string
  position: PlayerPosition
  x: number
  y: number
  /** Reference to a player in the linked squad, or `null` for an empty slot. */
  playerId: EntityId | null
  instruction: PlayerInstruction
}

export interface SceneDisplaySettings {
  playerLabelMode: PlayerLabelMode
}

export const DEFAULT_SCENE_DISPLAY: SceneDisplaySettings = {
  playerLabelMode: 'name-and-number',
}

/** One team's complete setup inside a `SessionWorkspace`. */
export interface TeamSetup {
  /** Reusable squad profile linked to this side, or `null` if empty. */
  squadId: EntityId | null
  name: string
  shortName: string
  colors: TeamColors
  /** Formation the lineup was last generated from (provenance; may be a built-in or custom formation). */
  formationId: EntityId | null
  formationName: string
  /** Snapshot of the on-pitch arrangement. Editing a formation later does not rewrite saved sessions. */
  lineup: LineupSlot[]
  /** Ordered list of substitutes (player IDs from the linked squad). */
  benchPlayerIds: EntityId[]
  /** Player ID wearing the captain's armband, or `null`. */
  captainId: EntityId | null
  tactics: TeamTactics
}

/**
 * Everything needed to render and edit one match format inside a session.
 * All tactical data is plain JSON, completely separated from 3D components.
 */
export interface SessionWorkspace {
  format: MatchFormatId
  pitch: PitchConfiguration
  home: TeamSetup
  away: TeamSetup
  drawings: TacticalDrawing[]
  display: SceneDisplaySettings
  /** Optional placed training equipment; omitted when none is placed so older workspaces keep their shape. */
  equipment?: TrainingEquipmentItem[]
  /** Optional editable ball state used by Studio drag and Smart Ball Snap. */
  ball?: BallState
  /** Optional keyframe animation timeline for Simulation Mode (compact rounded snapshots). */
  simulation?: SimulationTimeline
  /** Optional smart coaching layers (Press Zone / Cover Shadow); players stay untouched. */
  tacticalLayers?: TacticalLayer[]
}

/**
 * Optional scenario comparison for one format. Plan A is always the session's
 * regular format workspace, so adding comparison support never duplicates or
 * rewrites existing boards. Older sessions simply omit this field.
 */
export interface WorkspaceComparison {
  aLabel: string
  bLabel: string
  planB: SessionWorkspace
}

/**
 * A tactical session.
 *
 * A session can hold one workspace per match format. Switching the format in
 * the studio activates (or lazily creates) the matching workspace, so changing
 * format never overwrites drawings, lineups, or squads from another format.
 */
export interface TacticalSession {
  schemaVersion: typeof SESSION_SCHEMA_VERSION
  id: EntityId
  name: string
  description: string
  activeFormat: MatchFormatId
  workspaces: Partial<Record<MatchFormatId, SessionWorkspace>>
  /** Additive, optional Plan A/B data keyed by the shared format. */
  comparisons?: Partial<Record<MatchFormatId, WorkspaceComparison>>
  createdAt: ISODateString
  updatedAt: ISODateString
}


export interface SessionSummary {
  id: EntityId
  name: string
  description: string
  activeFormat: MatchFormatId
  availableFormats: MatchFormatId[]
  updatedAt: ISODateString
}

/** Returns the workspace for a format if it has been created, otherwise `null`. */
export function getWorkspace(session: TacticalSession, format: MatchFormatId): SessionWorkspace | null {
  return session.workspaces[format] ?? null
}

/** Returns the active workspace. Throws for corrupt sessions rather than rendering an invalid pitch. */
export function getActiveWorkspace(session: TacticalSession): SessionWorkspace {
  const workspace = session.workspaces[session.activeFormat]
  if (!workspace) {
    throw new Error(
      `Session "${session.id}" is missing its active "${session.activeFormat}" workspace.`,
    )
  }
  return workspace
}

export function toSessionSummary(session: TacticalSession): SessionSummary {
  const availableFormats = (Object.keys(session.workspaces) as MatchFormatId[]).filter(
    (format) => session.workspaces[format] !== undefined,
  )
  return {
    id: session.id,
    name: session.name,
    description: session.description,
    activeFormat: session.activeFormat,
    availableFormats,
    updatedAt: session.updatedAt,
  }
}
