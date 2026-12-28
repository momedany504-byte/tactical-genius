import { DEFAULT_CAMERA_PRESET, DEFAULT_DISPLAY_QUALITY, DEFAULT_PLAYBACK_SPEED, DEFAULT_PLAYER_REPRESENTATION } from '@/config/studio'
import type { CameraPresetId, DisplayQuality, PlaybackSpeed, PlayerRepresentation } from '@/config/studio'
import {
  MATCH_FORMAT_IDS,
  PLAYER_LABEL_MODES,
  SESSION_SCHEMA_VERSION,
  createPitchConfiguration,
  getActiveWorkspace,
  validatePitchConfiguration,
  syncWorkspaceBallPosition,
  syncWorkspaceExtraBallAttachments,
} from '@/domain'
import type {
  EntityId,
  Formation,
  ISODateString,
  MatchFormatId,
  PitchStandard,
  PlayerLabelMode,
  SessionWorkspace,
  Squad,
  SuggestedDrawing,
  TacticalSession,
  TeamSetup,
  TeamSide,
  WorkspaceComparison,
} from '@/domain'
import { MAX_DRAWINGS } from '@/domain/drawing'
import { suggestedDrawingsToTactical } from '@/services/analysis/overlay'
import { createId, nowIso } from '@/lib/id'
import { createWorkspaceWithLinkedSquads } from './studioTeamSetup'
import { emptyHistory } from './editorHistory'
import type { EditorHistory } from './editorHistory'
import type { EditorTool } from '@/domain/drawing'
import type { NormalizedPoint } from '@/domain'

export { createDefaultTeamSetup, createEmptyWorkspace } from './studioTeamSetup'

/**
 * Studio state model (Phase 3).
 *
 * All transitions in this file and its sibling modules are pure functions so
 * format switching, squad/player edits, lineup changes and selection can be
 * unit-tested without React, Three.js or a browser. `studioStore.ts` wraps
 * them in a Zustand store.
 *
 * Persisted-shape data (`session`) stays separate from transient UI state
 * (`cameraPresetByFormat`, `cameraResetNonce`, `displayQuality`, selection).
 * Squads and custom formations live in memory until persistence ships in
 * Phase 5 — no sample players are ever generated.
 */

export interface SelectedSlotRef {
  side: TeamSide
  slotId: EntityId
}

/** Transient non-destructive AI overlay; never persisted inside the session. */
export interface AiOverlayState {
  analysisId: string
  format: MatchFormatId
  suggestions: SuggestedDrawing[]
}

export type CompareSide = 'a' | 'b'
export const DEFAULT_PLAN_A_LABEL = 'Plan A'
export const DEFAULT_PLAN_B_LABEL = 'Plan B'

export interface StudioState {
  editorTool: EditorTool
  editorMessage: string | null
  selectedDrawingId: EntityId | null
  selectedEquipmentId: EntityId | null
  selectedLayerId: EntityId | null
  /** Transient visibility switch for the tactical layer array. */
  showTacticalLayers: boolean
  pendingNote: NormalizedPoint | null
  history: EditorHistory
  session: TacticalSession
  /** Reusable squad library (in-memory until Phase 5). */
  squads: Squad[]
  /** Coach-created formations for any format (in-memory until Phase 5). */
  customFormations: Formation[]
  /** Side whose lineup the inspector edits; follows token selection. */
  activeTeamSide: TeamSide
  /** Currently selected on-pitch lineup slot, or `null`. */
  selectedSlot: SelectedSlotRef | null
  /** Last camera preset used for each created format in this session. */
  cameraPresetByFormat: Partial<Record<MatchFormatId, CameraPresetId>>
  /** Bumped whenever the 3D view should animate back to the active preset. */
  cameraResetNonce: number
  displayQuality: DisplayQuality
  /** Player rendering style: full 3D figures or flat tactical discs (persisted in local preferences). */
  playerRepresentation: PlayerRepresentation
  /** Smart Ball Snap preference (persisted separately in local preferences). */
  smartBallSnap: boolean
  /** Player id highlighted while dragging the ball near them. */
  ballSnapTargetId: EntityId | null
  /** Players that detached during the current ball drag gesture; they stay unsnapped until it ends. */
  ballSnapSuppressedIds: EntityId[]
  /** Pointer-to-foot distance captured when the current ball attachment was created. */
  ballSnapAnchorDistanceMeters: number | null
  /** Player highlighted while dragging an extra ball near them. */
  equipmentSnapTargetId: EntityId | null
  /** Players an extra ball detached from during its current drag gesture. */
  equipmentSnapSuppressedIds: EntityId[]
  /** Pointer-to-foot distance captured when the current extra-ball attachment was created. */
  equipmentSnapAnchorDistanceMeters: number | null
  /** Simulation Mode timeline (keyframes live on the workspace; these are transient UI flags). */
  simulationMode: boolean
  simulationPlaying: boolean
  simulationFrameIndex: number
  simulationSpeed: PlaybackSpeed
  simulationLoop: boolean
  /** Plan A/B comparison is an editing mode; the data itself lives on the session. */
  compareMode: boolean
  /** Which split-view plan receives canvas and inspector edits. */
  compareSide: CompareSide
  /** Non-destructive AI suggestion preview rendered above the current board. */
  aiOverlay: AiOverlayState | null
}

export interface InitialStudioOptions {
  sessionId?: string
  now?: ISODateString
  initialFormat?: MatchFormatId
  quality?: DisplayQuality
  squads?: Squad[]
  customFormations?: Formation[]
  activeTeamSide?: TeamSide
  smartBallSnap?: boolean
  playerRepresentation?: PlayerRepresentation
}

export function createStudioSession(options: InitialStudioOptions = {}): TacticalSession {
  const now = options.now ?? nowIso()
  const format = options.initialFormat ?? '11-a-side'
  const base: TacticalSession = {
    schemaVersion: SESSION_SCHEMA_VERSION,
    id: options.sessionId ?? createId('session'),
    name: 'Studio session',
    description: 'Tactical workspace',
    activeFormat: format,
    workspaces: {},
    createdAt: now,
    updatedAt: now,
  }
  return ensureWorkspace(base, format, now, options.squads ?? [])
}

/** Adds a format workspace without touching existing workspaces. */
function ensureWorkspace(
  session: TacticalSession,
  format: MatchFormatId,
  now: ISODateString,
  squads: readonly Squad[],
): TacticalSession {
  if (session.workspaces[format]) return session
  const workspace = createWorkspaceWithLinkedSquads(format, squads, {
    home: findLinkedSquadId(session, 'home'),
    away: findLinkedSquadId(session, 'away'),
  })
  return {
    ...session,
    workspaces: { ...session.workspaces, [format]: workspace },
    updatedAt: now,
  }
}

/**
 * Finds the squad linked to a side in the most relevant existing workspace.
 * The active workspace wins; then formats are scanned in canonical order.
 */
function findLinkedSquadId(session: TacticalSession, side: TeamSide): EntityId | null {
  const order = [
    session.activeFormat,
    ...MATCH_FORMAT_IDS.filter((format) => format !== session.activeFormat),
  ]
  for (const format of order) {
    const squadId = session.workspaces[format]?.[side].squadId
    if (squadId) return squadId
  }
  return null
}

export function createInitialStudioState(options: InitialStudioOptions = {}): StudioState {
  const squads = options.squads ? [...options.squads] : []
  const session = createStudioSession({ ...options, squads })
  return {
    session,
    editorTool: 'select',
    editorMessage: null,
    selectedDrawingId: null,
    selectedEquipmentId: null,
    selectedLayerId: null,
    showTacticalLayers: true,
    pendingNote: null,
    history: emptyHistory(),
    squads,
    customFormations: options.customFormations ? [...options.customFormations] : [],
    activeTeamSide: options.activeTeamSide ?? 'home',
    selectedSlot: null,
    cameraPresetByFormat: { [session.activeFormat]: DEFAULT_CAMERA_PRESET },
    cameraResetNonce: 0,
    displayQuality: options.quality ?? DEFAULT_DISPLAY_QUALITY,
    playerRepresentation: options.playerRepresentation ?? DEFAULT_PLAYER_REPRESENTATION,
    smartBallSnap: options.smartBallSnap ?? true,
    ballSnapTargetId: null,
    ballSnapSuppressedIds: [],
    ballSnapAnchorDistanceMeters: null,
    equipmentSnapTargetId: null,
    equipmentSnapSuppressedIds: [],
    equipmentSnapAnchorDistanceMeters: null,
    simulationMode: false,
    simulationPlaying: false,
    simulationFrameIndex: 0,
    simulationSpeed: DEFAULT_PLAYBACK_SPEED,
    simulationLoop: false,
    compareMode: false,
    compareSide: 'a',
    aiOverlay: null,
  }
}

/** Shows or replaces the transient AI suggestion overlay without touching the board. */
export function setAnalysisOverlay(state: StudioState, overlay: AiOverlayState | null): StudioState {
  if (!overlay || !overlay.suggestions.length) {
    return state.aiOverlay === null ? state : { ...state, aiOverlay: null }
  }
  if (
    state.aiOverlay
    && state.aiOverlay.analysisId === overlay.analysisId
    && state.aiOverlay.format === overlay.format
    && state.aiOverlay.suggestions === overlay.suggestions
  ) return state
  return { ...state, aiOverlay: overlay }
}

/** Drops the transient AI overlay; saved and user drawings stay untouched. */
export function clearAnalysisOverlay(state: StudioState): StudioState {
  return state.aiOverlay === null ? state : { ...state, aiOverlay: null }
}

/**
 * Commits the overlay as real, undoable drawings on the active board and clears
 * the overlay. Returns how many drawings were added (zero when none fit).
 */
export function keepAnalysisOverlayAsDrawings(
  state: StudioState,
  now: ISODateString = nowIso(),
): { state: StudioState; added: number } {
  const overlay = state.aiOverlay
  if (!overlay || overlay.format !== state.session.activeFormat) return { state, added: 0 }
  const workspace = getActiveWorkspace(state.session)
  const available = Math.max(0, MAX_DRAWINGS - workspace.drawings.length)
  if (available === 0) return { state, added: 0 }
  const drawings = suggestedDrawingsToTactical(overlay.suggestions, workspace, { createdAt: now, idPrefix: 'ai' })
    .slice(0, available)
    .map((drawing) => ({ ...drawing, id: createId('drawing'), createdAt: now }))
  if (!drawings.length) return { state, added: 0 }
  const next = replaceActiveWorkspace(state, { ...workspace, drawings: [...workspace.drawings, ...drawings] }, now)
  return { state: { ...next, aiOverlay: null }, added: drawings.length }
}

/** Replaces the active workspace and bumps the session timestamp. */
export function replaceActiveWorkspace(
  state: StudioState,
  workspace: SessionWorkspace,
  now: ISODateString = nowIso(),
): StudioState {
  const syncedWorkspace = syncWorkspaceExtraBallAttachments(syncWorkspaceBallPosition(workspace))
  return {
    ...state,
    session: {
      ...state.session,
      workspaces: { ...state.session.workspaces, [syncedWorkspace.format]: syncedWorkspace },
      updatedAt: now,
    },
  }
}

/** The workspace edited by canvas/toolbar/inspector controls, honouring Plan B in Compare mode. */
export function selectEditingWorkspace(state: StudioState): SessionWorkspace {
  const active = getActiveWorkspace(state.session)
  if (!state.compareMode || state.compareSide !== 'b') return active
  return state.session.comparisons?.[active.format]?.planB ?? active
}

/**
 * Writes a domain transition to the currently edited plan. Plan A keeps the
 * original replaceActiveWorkspace behaviour; Plan B changes only the optional
 * comparison copy and never touches the base board.
 */
export function replaceEditingWorkspace(
  state: StudioState,
  workspace: SessionWorkspace,
  now: ISODateString = nowIso(),
): StudioState {
  const syncedWorkspace = syncWorkspaceExtraBallAttachments(syncWorkspaceBallPosition(workspace))
  if (!state.compareMode || state.compareSide !== 'b') {
    return replaceActiveWorkspace(state, syncedWorkspace, now)
  }
  const activeFormat = state.session.activeFormat
  const existing = state.session.comparisons?.[activeFormat]
  if (!existing || syncedWorkspace.format !== activeFormat) return state
  if (existing.planB === syncedWorkspace) return state
  return {
    ...state,
    session: {
      ...state.session,
      comparisons: {
        ...state.session.comparisons,
        [activeFormat]: { ...existing, planB: syncedWorkspace },
      },
      updatedAt: now,
    },
  }
}

/** Creates Plan B from the current board once; existing comparisons are never overwritten here. */
export function ensureComparison(state: StudioState): StudioState {
  const format = state.session.activeFormat
  if (state.session.comparisons?.[format]) return state
  const workspace = getActiveWorkspace(state.session)
  const comparison: WorkspaceComparison = {
    aLabel: DEFAULT_PLAN_A_LABEL,
    bLabel: DEFAULT_PLAN_B_LABEL,
    planB: structuredClone(workspace),
  }
  return {
    ...state,
    session: {
      ...state.session,
      comparisons: { ...state.session.comparisons, [format]: comparison },
      updatedAt: nowIso(),
    },
  }
}

export function enableComparison(state: StudioState): StudioState {
  return {
    ...ensureComparison(state),
    compareMode: true,
    compareSide: 'a',
    simulationMode: false,
    simulationPlaying: false,
  }
}

export function disableComparison(state: StudioState): StudioState {
  if (!state.compareMode) return state
  return { ...state, compareMode: false, compareSide: 'a' }
}

export function setComparisonLabel(
  state: StudioState,
  side: CompareSide,
  label: string,
  now: ISODateString = nowIso(),
): StudioState {
  const format = state.session.activeFormat
  const existing = state.session.comparisons?.[format]
  if (!existing) return state
  const clean = label.trim().slice(0, 80)
  if (!clean) return state
  const key = side === 'a' ? 'aLabel' : 'bLabel'
  if (existing[key] === clean) return state
  return {
    ...state,
    session: {
      ...state.session,
      comparisons: { ...state.session.comparisons, [format]: { ...existing, [key]: clean } },
      updatedAt: now,
    },
  }
}

/** Deep-clones the current Plan A workspace into Plan B without changing any other format. */
export function copyPlanAToPlanB(state: StudioState, now: ISODateString = nowIso()): StudioState {
  const withComparison = ensureComparison(state)
  const format = withComparison.session.activeFormat
  const existing = withComparison.session.comparisons![format]!
  const planB = structuredClone(getActiveWorkspace(withComparison.session))
  return {
    ...withComparison,
    selectedSlot: null,
    selectedDrawingId: null,
    selectedEquipmentId: null,
    selectedLayerId: null,
    pendingNote: null,
    session: {
      ...withComparison.session,
      comparisons: { ...withComparison.session.comparisons, [format]: { ...existing, planB } },
      updatedAt: now,
    },
  }
}

/** Swaps the two plans and their editable labels; format, history and other formats stay intact. */
export function swapComparisonPlans(state: StudioState, now: ISODateString = nowIso()): StudioState {
  const withComparison = ensureComparison(state)
  const format = withComparison.session.activeFormat
  const existing = withComparison.session.comparisons![format]!
  const planA = getActiveWorkspace(withComparison.session)
  return {
    ...withComparison,
    selectedSlot: null,
    selectedDrawingId: null,
    selectedEquipmentId: null,
    selectedLayerId: null,
    pendingNote: null,
    session: {
      ...withComparison.session,
      workspaces: { ...withComparison.session.workspaces, [format]: existing.planB },
      comparisons: {
        ...withComparison.session.comparisons,
        [format]: { aLabel: existing.bLabel, bLabel: existing.aLabel, planB: planA },
      },
      updatedAt: now,
    },
  }
}

/** Drops a selection that no longer points at an existing slot in the active workspace. */
export function normalizeSelectedSlot(state: StudioState): StudioState {
  const selection = state.selectedSlot
  if (!selection) return state
  const workspace = selectEditingWorkspace(state)
  const team = workspace?.[selection.side]
  if (team?.lineup.some((slot) => slot.id === selection.slotId)) return state
  return { ...state, selectedSlot: null }
}

/**
 * Switches the active format. If the format has never been opened, its
 * workspace is created lazily with the official pitch and any compatible
 * squads already linked on the same side are carried over: each side gets the
 * new format's default formation and an automatic position-fit lineup.
 * Previously created workspaces keep their exact object references and are
 * never modified.
 */
export function activateFormat(
  state: StudioState,
  format: MatchFormatId,
  now: ISODateString = nowIso(),
): StudioState {
  if (state.session.activeFormat === format) return state

  let session = ensureWorkspace(state.session, format, now, state.squads)
  session = { ...session, activeFormat: format, updatedAt: now }

  return {
    ...state,
    session,
    selectedSlot: null,
    selectedDrawingId: null,
    selectedEquipmentId: null,
    pendingNote: null,
    editorTool: 'select',
    compareMode: false,
    compareSide: 'a',
    cameraPresetByFormat: {
      ...state.cameraPresetByFormat,
      [format]: state.cameraPresetByFormat[format] ?? DEFAULT_CAMERA_PRESET,
    },
  }
}

/**
 * Replaces only the active workspace's pitch configuration with a fresh,
 * validated official or training configuration. Teams, drawings, other
 * workspaces and the camera context are preserved.
 */
export function applyPitchStandard(
  state: StudioState,
  standard: PitchStandard,
  now: ISODateString = nowIso(),
): StudioState {
  const format = state.session.activeFormat
  const workspace = getActiveWorkspace(state.session)
  if (workspace.pitch.standard === standard) return state

  const pitch = createPitchConfiguration(format, { standard })
  const validation = validatePitchConfiguration(format, pitch)
  if (!validation.valid) {
    throw new Error(`Invalid ${standard} pitch configuration: ${validation.errors.join(' ')}`)
  }
  return replaceActiveWorkspace(state, { ...workspace, pitch }, now)
}

/** Remembers the preset for the active format and requests a camera refit. */
export function applyCameraPreset(state: StudioState, preset: CameraPresetId): StudioState {
  const format = state.session.activeFormat
  return {
    ...state,
    cameraPresetByFormat: { ...state.cameraPresetByFormat, [format]: preset },
    cameraResetNonce: state.cameraResetNonce + 1,
  }
}

export function resetActiveCamera(state: StudioState): StudioState {
  return { ...state, cameraResetNonce: state.cameraResetNonce + 1 }
}

export function applyDisplayQuality(state: StudioState, quality: DisplayQuality): StudioState {
  if (state.displayQuality === quality) return state
  return { ...state, displayQuality: quality }
}

/** Selects the side shown in the lineup editor; clears a cross-side selection. */
export function setActiveTeamSide(state: StudioState, side: TeamSide): StudioState {
  if (state.activeTeamSide === side) return state
  return {
    ...state,
    activeTeamSide: side,
    selectedSlot: state.selectedSlot?.side === side ? state.selectedSlot : null,
  }
}

/** Selects an existing lineup slot and makes its side active. */
export function selectLineupSlot(
  state: StudioState,
  side: TeamSide,
  slotId: EntityId,
): StudioState {
  const workspace = selectEditingWorkspace(state)
  const team = side === 'home' ? workspace.home : workspace.away
  if (!team.lineup.some((slot) => slot.id === slotId)) return state
  if (state.activeTeamSide === side && state.selectedSlot?.slotId === slotId) return state
  return { ...state, activeTeamSide: side, selectedSlot: { side, slotId }, selectedDrawingId: null, selectedEquipmentId: null }
}

export function clearSelectedSlot(state: StudioState): StudioState {
  return state.selectedSlot ? { ...state, selectedSlot: null } : state
}

/** Updates the active workspace's player label mode. */
export function setPlayerLabelMode(
  state: StudioState,
  mode: PlayerLabelMode,
  now: ISODateString = nowIso(),
): StudioState {
  if (!PLAYER_LABEL_MODES.includes(mode)) return state
  const workspace = selectEditingWorkspace(state)
  if (workspace.display.playerLabelMode === mode) return state
  return replaceEditingWorkspace(
    state,
    { ...workspace, display: { ...workspace.display, playerLabelMode: mode } },
    now,
  )
}

/** Selectors keep components decoupled from the store shape. */
export function selectActiveFormat(state: StudioState): MatchFormatId {
  return state.session.activeFormat
}

export function selectActiveWorkspace(state: StudioState): SessionWorkspace {
  return getActiveWorkspace(state.session)
}

export function selectActiveTeamSide(state: StudioState): TeamSide {
  return state.activeTeamSide
}

export function selectSelectedSlot(state: StudioState): SelectedSlotRef | null {
  return state.selectedSlot
}

export function selectActiveTeam(state: StudioState): TeamSetup {
  const workspace = selectEditingWorkspace(state)
  return state.activeTeamSide === 'home' ? workspace.home : workspace.away
}

/** Linked squad for the active side, or `null` when the team is unassigned. */
export function selectActiveSquad(state: StudioState): Squad | null {
  const team = selectActiveTeam(state)
  return team.squadId ? (state.squads.find((squad) => squad.id === team.squadId) ?? null) : null
}

export function selectActiveCameraPreset(state: StudioState): CameraPresetId {
  return state.cameraPresetByFormat[state.session.activeFormat] ?? DEFAULT_CAMERA_PRESET
}

export function selectCreatedFormats(state: StudioState): MatchFormatId[] {
  return MATCH_FORMAT_IDS.filter((format) => state.session.workspaces[format] !== undefined)
}
