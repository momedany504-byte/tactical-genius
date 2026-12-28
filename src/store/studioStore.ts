import { create } from 'zustand'
import {
  DEFAULT_DISPLAY_QUALITY,
  DEFAULT_PLAYER_REPRESENTATION,
  STUDIO_UI_STORAGE_KEYS,
  isDisplayQuality,
  isPlayerRepresentation,
} from '@/config/studio'
import type { CameraPresetId, DisplayQuality, PlayerRepresentation } from '@/config/studio'
import { getActiveWorkspace, validateSquadDraft } from '@/domain'
import type {
  AnalysisBoardAction,
  EntityId,
  Formation,
  MatchFormatId,
  NormalizedPoint,
  PitchStandard,
  PlayerLabelMode,
  TeamSide,
} from '@/domain'
import { createId, nowIso } from '@/lib/id'
import * as lineupLibrary from './lineupLibraryState'
import type { FormationDraft } from './lineupLibraryState'
import * as squadLibrary from './squadLibraryState'
import type { PlayerDraft, SquadDraft } from './squadLibraryState'
import {
  activateFormat,
  applyCameraPreset,
  applyDisplayQuality,
  applyPitchStandard,
  clearAnalysisOverlay,
  clearSelectedSlot,
  createInitialStudioState,
  copyPlanAToPlanB,
  disableComparison,
  enableComparison,
  ensureComparison,
  keepAnalysisOverlayAsDrawings,
  replaceActiveWorkspace,
  resetActiveCamera,
  selectLineupSlot,
  setActiveTeamSide,
  setAnalysisOverlay,
  setPlayerLabelMode,
  setComparisonLabel,
  swapComparisonPlans,
} from './studioState'
import type { AiOverlayState, CompareSide, StudioState } from './studioState'
import { createEditorActions } from './editorActions'
import type { EditorActions } from './editorActions'
import { createSimulationActions, isSimulationEditing, moveSimulationPlayer } from './simulationState'
import type { SimulationActions } from './simulationState'
import { beginHistoryGroup, endHistoryGroup, cancelHistoryGroup, recordHistory, travelHistory } from './editorHistory'
import { applyBoardActionsToWorkspace } from '@/services/analysis/applyBoardActions'
import type { ApplyBoardActionsResult } from '@/services/analysis/applyBoardActions'

export interface StudioStore extends StudioState, EditorActions, SimulationActions {
  /** Activates a format's workspace, lazily creating one when missing. */
  setActiveFormat: (format: MatchFormatId) => void
  /** Rebuilds the active workspace pitch as official or training (validated). */
  setPitchStandard: (standard: PitchStandard) => void
  /** Selects a camera preset for the active format and refits the camera. */
  setCameraPreset: (preset: CameraPresetId) => void
  /** Refits the camera to the active format's preset without changing it. */
  resetActiveCamera: () => void
  setDisplayQuality: (quality: DisplayQuality) => void
  /** Switches players between 3D figures and flat tactical discs without touching positions or keyframes. */
  setPlayerRepresentation: (representation: PlayerRepresentation) => void
  /** Atomically applies validated AI board actions as one Undo-able edit. */
  applyAnalysisBoardActions: (actions: readonly AnalysisBoardAction[]) => ApplyBoardActionsResult
  /** Shows (or replaces) the transient non-destructive AI overlay; `null` clears it. */
  setAnalysisOverlay: (overlay: AiOverlayState | null) => void
  /** Removes the transient AI overlay without touching the board. */
  clearAnalysisOverlay: () => void
  /** Commits the overlay as undoable board drawings; returns the number added. */
  keepAnalysisOverlayAsDrawings: () => number
  /** Opens/closes the optional side-by-side Plan A/B workspace. */
  setCompareMode: (enabled: boolean) => void
  /** Keeps comparison open while switching both plans to the same format. */
  setCompareFormat: (format: MatchFormatId) => void
  /** Chooses which side receives canvas and inspector edits; transient UI only. */
  setCompareSide: (side: CompareSide) => void
  setComparisonLabel: (side: CompareSide, label: string) => void
  copyPlanAToPlanB: () => void
  swapComparisonPlans: () => void

  /** Creates a squad in the in-memory library; returns its id or `null` if invalid. */
  createSquad: (draft: SquadDraft) => EntityId | null
  /** Updates a squad profile and linked team identity; returns whether it changed. */
  updateSquad: (squadId: EntityId, draft: SquadDraft) => boolean
  /** Deletes a squad and detaches linked teams. */
  deleteSquad: (squadId: EntityId) => void
  /** Adds a player to a squad; returns the new player id or `null` if invalid. */
  addPlayer: (squadId: EntityId, draft: PlayerDraft) => EntityId | null
  /** Updates a player profile; returns whether it changed. */
  updatePlayer: (squadId: EntityId, playerId: EntityId, draft: PlayerDraft) => boolean
  /** Moves a player between squads; returns whether it changed. */
  movePlayerToSquad: (playerId: EntityId, fromSquadId: EntityId, toSquadId: EntityId) => boolean
  /** Deletes a player and clears lineup/bench/armband references. */
  deletePlayer: (squadId: EntityId, playerId: EntityId) => void

  /** Switches the side whose lineup is displayed in the inspector. */
  setActiveTeamSide: (side: TeamSide) => void
  /** Links (or unlinks with `null`) a squad to a side in the active workspace. */
  assignSquad: (side: TeamSide, squadId: EntityId | null) => void
  /** Applies a built-in or custom formation to a linked side. */
  applyFormation: (side: TeamSide, formationId: EntityId) => void
  /** Re-runs automatic selection for a linked side. */
  autoPickLineup: (side: TeamSide) => void
  /** Moves a lineup slot to a clamped team-relative point. */
  moveLineupSlot: (side: TeamSide, slotId: EntityId, point: NormalizedPoint) => void
  /** Replaces a starter with a bench player. */
  swapLineupSlot: (side: TeamSide, slotId: EntityId, benchPlayerId: EntityId) => void
  /** Removes a starter back to the bench, leaving the slot empty. */
  vacateLineupSlot: (side: TeamSide, slotId: EntityId) => void
  /** Gives the armband to a starter (or clears it with `null`). */
  makeCaptain: (side: TeamSide, playerId: EntityId | null) => void
  /** Selects a lineup slot (also makes its side active). */
  selectSlot: (side: TeamSide, slotId: EntityId) => void
  /** Deselects the current lineup slot. */
  clearSlotSelection: () => void
  /** Changes player label mode for the active workspace. */
  setPlayerLabelMode: (mode: PlayerLabelMode) => void

  /** Creates a custom formation; returns its id or `null` if invalid. */
  createFormation: (input: FormationDraft & { format: MatchFormatId }) => EntityId | null
  /** Updates a custom formation; returns whether it changed. */
  updateFormation: (formationId: EntityId, draft: FormationDraft) => boolean
  /** Deletes a custom formation (built-ins are protected). */
  deleteFormation: (formationId: EntityId) => void
}

function readStoredQuality(): DisplayQuality {
  try {
    if (typeof window === 'undefined') return DEFAULT_DISPLAY_QUALITY
    const stored = window.localStorage.getItem(STUDIO_UI_STORAGE_KEYS.quality)
    return isDisplayQuality(stored) ? stored : DEFAULT_DISPLAY_QUALITY
  } catch {
    return DEFAULT_DISPLAY_QUALITY
  }
}

function persistQuality(quality: DisplayQuality): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STUDIO_UI_STORAGE_KEYS.quality, quality)
    }
  } catch {
    // UI preference persistence is best-effort only.
  }
}

function readStoredSmartBallSnap(): boolean {
  try {
    if (typeof window === 'undefined') return true
    const stored = window.localStorage.getItem(STUDIO_UI_STORAGE_KEYS.smartBallSnap)
    return stored === null ? true : stored !== '0'
  } catch {
    return true
  }
}

function persistSmartBallSnap(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(STUDIO_UI_STORAGE_KEYS.smartBallSnap, enabled ? '1' : '0')
  } catch {
    // UI preference persistence is best-effort only.
  }
}

function readStoredPlayerRepresentation(): PlayerRepresentation {
  try {
    if (typeof window === 'undefined') return DEFAULT_PLAYER_REPRESENTATION
    const stored = window.localStorage.getItem(STUDIO_UI_STORAGE_KEYS.playerRepresentation)
    return isPlayerRepresentation(stored) ? stored : DEFAULT_PLAYER_REPRESENTATION
  } catch {
    return DEFAULT_PLAYER_REPRESENTATION
  }
}

function persistPlayerRepresentation(representation: PlayerRepresentation): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STUDIO_UI_STORAGE_KEYS.playerRepresentation, representation)
    }
  } catch {
    // UI preference persistence is best-effort only.
  }
}

/** Runs a state transform and reports whether it produced a new state object. */
function commitTransition(
  set: (partial: Partial<StudioStore>) => void,
  transform: (state: StudioState) => StudioState,
  current: StudioState,
): boolean {
  const next = transform(current)
  if (next === current) return false
  set(next)
  return true
}

/**
 * Zustand studio store. The session, squad library and custom formations live
 * in memory for the lifetime of the page; persistence arrives in Phase 5.
 * Only the non-critical display quality preference is written to localStorage.
 */
export const useStudioStore = create<StudioStore>()((rawSet, get) => {
  // Every domain transition shares one history boundary; transient UI edits are ignored.
  const set = (update: Partial<StudioStore> | ((state: StudioStore) => Partial<StudioStore>)) => {
    rawSet((current) => {
      const partial = typeof update === 'function' ? update(current) : update
      return recordHistory(current, { ...current, ...partial })
    })
  }
  return ({
  ...createInitialStudioState({
    quality: readStoredQuality(),
    smartBallSnap: readStoredSmartBallSnap(),
    playerRepresentation: readStoredPlayerRepresentation(),
  }),
  ...createEditorActions(set, get),
  ...createSimulationActions(set, get),
  setSmartBallSnap: (enabled) => {
    persistSmartBallSnap(enabled)
    set({
      smartBallSnap: enabled,
      ...(enabled ? {} : {
        ballSnapTargetId: null, ballSnapSuppressedIds: [], ballSnapAnchorDistanceMeters: null,
        equipmentSnapTargetId: null, equipmentSnapSuppressedIds: [], equipmentSnapAnchorDistanceMeters: null,
      }),
    })
  },
  beginEditGroup: () => rawSet((state) => beginHistoryGroup(state)),
  endEditGroup: () => rawSet((state) => endHistoryGroup(state)),
  cancelEditGroup: () => rawSet((state) => cancelHistoryGroup(state)),
  undo: () => rawSet((state) => {
    const next = travelHistory(state, 'undo')
    return next.compareMode && !next.session.comparisons?.[next.session.activeFormat]
      ? { ...next, compareMode: false, compareSide: 'a' }
      : next
  }),
  redo: () => rawSet((state) => {
    const next = travelHistory(state, 'redo')
    return next.compareMode && !next.session.comparisons?.[next.session.activeFormat]
      ? { ...next, compareMode: false, compareSide: 'a' }
      : next
  }),
  setActiveFormat: (format) => set((state) => activateFormat(state, format)),
  setPitchStandard: (standard) => set((state) => applyPitchStandard(state, standard)),
  setCameraPreset: (preset) => set((state) => applyCameraPreset(state, preset)),
  resetActiveCamera: () => set((state) => resetActiveCamera(state)),
  setDisplayQuality: (quality) => {
    persistQuality(quality)
    set((state) => applyDisplayQuality(state, quality))
  },
  setPlayerRepresentation: (representation) => {
    if (!isPlayerRepresentation(representation) || get().playerRepresentation === representation) return
    persistPlayerRepresentation(representation)
    rawSet({ playerRepresentation: representation })
  },
  applyAnalysisBoardActions: (actions) => {
    const state = get()
    const result = applyBoardActionsToWorkspace(getActiveWorkspace(state.session), actions)
    if (result.applied === 0) return result
    const next = replaceActiveWorkspace(state, result.workspace)
    set({
      ...next,
      simulationMode: false,
      simulationPlaying: false,
      selectedSlot: null,
      selectedDrawingId: null,
      selectedEquipmentId: null,
      selectedLayerId: null,
      editorMessage: `Applied ${result.applied} AI board adjustment${result.applied === 1 ? '' : 's'}. Undo restores the previous setup.`,
    })
    return result
  },
  setAnalysisOverlay: (overlay) => rawSet((state) => setAnalysisOverlay(state, overlay)),
  clearAnalysisOverlay: () => rawSet((state) => clearAnalysisOverlay(state)),
  keepAnalysisOverlayAsDrawings: () => {
    const state = get()
    const next = keepAnalysisOverlayAsDrawings(state)
    if (next.added === 0) return 0
    set({
      ...next.state,
      editorMessage: `Kept ${next.added} AI overlay drawing${next.added === 1 ? '' : 's'} on the board. Undo restores the previous setup.`,
    })
    return next.added
  },
  // Opening/closing the comparison view is a transient UI choice, not an
  // undoable board edit. Initial Plan B data is still autosaved with the session.
  setCompareMode: (enabled) => rawSet((state) => enabled ? enableComparison(state) : disableComparison(state)),
  setCompareFormat: (format) => set((state) => {
    if (state.session.activeFormat === format) return state
    const switched = activateFormat(state, format)
    return {
      ...ensureComparison(switched),
      compareMode: true,
      compareSide: 'a',
      simulationMode: false,
      simulationPlaying: false,
    }
  }),
  setCompareSide: (compareSide) => rawSet((state) => state.compareMode && state.compareSide !== compareSide
    ? { compareSide, selectedSlot: null, selectedDrawingId: null, selectedEquipmentId: null, selectedLayerId: null, pendingNote: null }
    : state),
  setComparisonLabel: (side, label) => set((state) => setComparisonLabel(state, side, label)),
  copyPlanAToPlanB: () => set((state) => copyPlanAToPlanB(state)),
  swapComparisonPlans: () => set((state) => swapComparisonPlans(state)),

  createSquad: (draft) => {
    const state = get()
    if (!validateSquadDraft(draft, state.squads).valid) return null
    const id = createId('squad')
    const now = nowIso()
    set(squadLibrary.addSquad(state, squadLibrary.squadFromDraft(id, draft, now), now))
    return id
  },
  updateSquad: (squadId, draft) => {
    const state = get()
    return commitTransition(
      set,
      (current) => squadLibrary.updateSquad(current, squadId, draft, nowIso()),
      state,
    )
  },
  deleteSquad: (squadId) =>
    set((state) => squadLibrary.deleteSquad(state, squadId, nowIso())),
  addPlayer: (squadId, draft) => {
    const state = get()
    if (!state.squads.some((squad) => squad.id === squadId)) return null
    const player = squadLibrary.playerFromDraft(createId('player'), squadId, draft)
    const next = squadLibrary.addPlayer(state, squadId, player, nowIso())
    if (next === state) return null
    set(next)
    return player.id
  },
  updatePlayer: (squadId, playerId, draft) => {
    const state = get()
    return commitTransition(
      set,
      (current) => squadLibrary.updatePlayer(current, squadId, playerId, draft, nowIso()),
      state,
    )
  },
  movePlayerToSquad: (playerId, fromSquadId, toSquadId) => {
    const state = get()
    return commitTransition(
      set,
      (current) =>
        squadLibrary.movePlayerToSquad(current, playerId, fromSquadId, toSquadId, nowIso()),
      state,
    )
  },
  deletePlayer: (squadId, playerId) =>
    set((state) => squadLibrary.deletePlayer(state, squadId, playerId, nowIso())),

  setActiveTeamSide: (side) => set((state) => setActiveTeamSide(state, side)),
  assignSquad: (side, squadId) =>
    set((state) => lineupLibrary.assignSquadToTeam(state, side, squadId, nowIso())),
  applyFormation: (side, formationId) =>
    set((state) => lineupLibrary.applyFormationToTeam(state, side, formationId, nowIso())),
  autoPickLineup: (side) =>
    set((state) => lineupLibrary.autoPickTeamLineup(state, side, nowIso())),
  moveLineupSlot: (side, slotId, point) =>
    set((state) => isSimulationEditing(state) ? moveSimulationPlayer(state, side, slotId, point) : lineupLibrary.moveTeamSlot(state, side, slotId, point, nowIso())),
  swapLineupSlot: (side, slotId, benchPlayerId) =>
    set((state) =>
      lineupLibrary.swapTeamSlotWithBench(state, side, slotId, benchPlayerId, nowIso()),
    ),
  vacateLineupSlot: (side, slotId) =>
    set((state) => lineupLibrary.vacateTeamSlot(state, side, slotId, nowIso())),
  makeCaptain: (side, playerId) =>
    set((state) => lineupLibrary.setTeamCaptainForSide(state, side, playerId, nowIso())),
  selectSlot: (side, slotId) => set((state) => selectLineupSlot(state, side, slotId)),
  clearSlotSelection: () => set((state) => clearSelectedSlot(state)),
  setPlayerLabelMode: (mode) =>
    set((state) => setPlayerLabelMode(state, mode, nowIso())),

  createFormation: (input) => {
    const state = get()
    const id = createId('formation')
    const now = nowIso()
    const formation: Formation = {
      id,
      name: input.name,
      format: input.format,
      description: input.description,
      slots: input.slots.map((slot) => ({ ...slot })),
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    }
    const next = lineupLibrary.addCustomFormation(state, formation, now)
    if (next === state) return null
    set(next)
    return id
  },
  updateFormation: (formationId, draft) => {
    const state = get()
    return commitTransition(
      set,
      (current) => lineupLibrary.updateCustomFormation(current, formationId, draft, nowIso()),
      state,
    )
  },
  deleteFormation: (formationId) =>
    set((state) => lineupLibrary.deleteCustomFormation(state, formationId, nowIso())),
  })
})
