import {
  clampToPitch,
  EQUIPMENT_COLOR_PATTERN,
  EQUIPMENT_ITEM_INFO,
  EQUIPMENT_TYPES,
  MAX_EQUIPMENT,
  normalizeRotation,
  sanitizeEquipmentConfig,
  PLAYER_DUTY_OPTIONS, TEAM_MENTALITY_OPTIONS, TEAM_BUILD_UP_OPTIONS, TEAM_PRESSING_OPTIONS, TEAM_WIDTH_OPTIONS, TEAM_DEFENSIVE_LINE_OPTIONS, TEAM_TRANSITION_OPTIONS, getActiveWorkspace,
} from '@/domain'
import type { EntityId, EquipmentType, NormalizedPoint, PlayerInstruction, SessionWorkspace, TeamSide, TeamTactics, TacticalDrawing, TrainingEquipmentConfig, TrainingEquipmentItem } from '@/domain'
import { defaultDrawingStyle, MAX_DRAWINGS, validDrawing } from '@/domain/drawing'
import { resolvePlayerInstructionTags } from '@/domain/tactics'
import type { DrawingInput, EditorTool } from '@/domain/drawing'
import { createId, nowIso } from '@/lib/id'
import { replaceActiveWorkspace } from './studioState'
import type { StudioState } from './studioState'
import { isSimulationEditing, moveSimulationEquipment, playerCandidatesForBase, rotateSimulationEquipment, setBallWithSnap, snapExtraBallDrag } from './simulationState'

export interface EditorActions {
  setEditorTool: (tool: EditorTool) => void
  selectDrawing: (id: EntityId | null) => void
  selectEquipment: (id: EntityId | null) => void
  setPendingNote: (point: NormalizedPoint | null) => void
  addDrawing: (input: DrawingInput) => boolean
  updateDrawing: (id: EntityId, patch: Pick<TacticalDrawing, 'style' | 'label'>) => boolean
  deleteSelectedDrawing: () => void
  clearDrawings: () => void
  addEquipment: (type: EquipmentType, point?: NormalizedPoint, config?: TrainingEquipmentConfig) => EntityId | null
  moveEquipment: (id: EntityId, point: NormalizedPoint) => boolean
  rotateEquipment: (id: EntityId, rotation: number) => boolean
  /** Updates a placed item's configuration (wall count, ladder rungs, pairing, hurdle height…). */
  setEquipmentConfig: (id: EntityId, patch: TrainingEquipmentConfig) => boolean
  /** Places the ball (with Smart Ball Snap when enabled) in the base board or active keyframe. */
  setBallPosition: (point: NormalizedPoint) => boolean
  setEquipmentColor: (id: EntityId, color: string) => boolean
  deleteEquipment: (id?: EntityId) => void
  clearEquipment: () => void
  setPlayerInstruction: (side: TeamSide, slotId: EntityId, instruction: PlayerInstruction) => void
  setTeamTactics: (side: TeamSide, tactics: TeamTactics) => void
  beginEditGroup: () => void
  endEditGroup: () => void
  cancelEditGroup: () => void
  undo: () => void
  redo: () => void
}

type SetState = (update: Partial<StudioState> | ((state: StudioState) => Partial<StudioState>)) => void

function workspaceWithEquipment(workspace: SessionWorkspace, equipment: TrainingEquipmentItem[]): SessionWorkspace {
  const next = { ...workspace }
  if (equipment.length) next.equipment = equipment
  else delete next.equipment
  return next
}

export function createEditorActions(set: SetState, get: () => StudioState): Omit<EditorActions, 'beginEditGroup' | 'endEditGroup' | 'cancelEditGroup' | 'undo' | 'redo'> {
  const drawings = (transform: (items: TacticalDrawing[]) => TacticalDrawing[]) => {
    set((state) => {
      const workspace = getActiveWorkspace(state.session)
      return replaceActiveWorkspace(state, { ...workspace, drawings: transform(workspace.drawings) })
    })
  }
  const equipment = (transform: (items: TrainingEquipmentItem[]) => TrainingEquipmentItem[]) => {
    set((state) => {
      const workspace = getActiveWorkspace(state.session)
      const current = workspace.equipment ?? []
      const next = transform(current)
      if (next === current) return state
      return replaceActiveWorkspace(state, workspaceWithEquipment(workspace, next))
    })
  }
  return {
    setEditorTool: (editorTool) => set({ editorTool, editorMessage: null, selectedDrawingId: null, selectedEquipmentId: null, selectedSlot: null, pendingNote: null }),
    selectDrawing: (selectedDrawingId) => set({ selectedDrawingId, selectedEquipmentId: null, selectedSlot: null }),
    selectEquipment: (selectedEquipmentId) => set((state) => {
      if (selectedEquipmentId === null) return state.selectedEquipmentId === null ? state : { selectedEquipmentId: null }
      const exists = (getActiveWorkspace(state.session).equipment ?? []).some((item) => item.id === selectedEquipmentId)
      if (!exists) return state
      return { selectedEquipmentId, selectedDrawingId: null, selectedSlot: null, pendingNote: null, editorTool: 'select' }
    }),
    setPendingNote: (pendingNote) => set({ pendingNote }),
    addDrawing: (input) => {
      const drawing: TacticalDrawing = {
        id: createId('drawing'), kind: input.kind, points: input.points.map((p) => ({ ...p })),
        style: defaultDrawingStyle(input.kind, input.team ?? null), label: input.label?.trim() || null,
        team: input.team ?? null, createdAt: nowIso(),
      }
      if (!validDrawing(drawing)) {
        set({ editorMessage: 'Add distinct points with enough space between them. Zones need at least three corners enclosing an area; notes need text.' })
        return false
      }
      if (getActiveWorkspace(get().session).drawings.length >= MAX_DRAWINGS) {
        set({ editorMessage: 'This workspace has reached 200 drawings. Delete a drawing before adding another.' })
        return false
      }
      drawings((items) => [...items, drawing])
      set({ selectedDrawingId: drawing.id, selectedEquipmentId: null, selectedSlot: null, pendingNote: null, editorMessage: null })
      return true
    },
    updateDrawing: (id, patch) => {
      const original = getActiveWorkspace(get().session).drawings.find((drawing) => drawing.id === id)
      if (!original || !validDrawing({ ...original, ...patch })) return false
      drawings((items) => items.map((drawing) => drawing.id === id ? { ...drawing, label: patch.label, style: { ...patch.style } } : drawing))
      return true
    },
    deleteSelectedDrawing: () => {
      const id = get().selectedDrawingId
      if (!id) return
      drawings((items) => items.filter((drawing) => drawing.id !== id))
      set({ selectedDrawingId: null })
    },
    clearDrawings: () => {
      if (!getActiveWorkspace(get().session).drawings.length) return
      drawings(() => [])
      set({ selectedDrawingId: null })
    },
    addEquipment: (type, point, config) => {
      if (!EQUIPMENT_TYPES.includes(type)) return null
      const current = getActiveWorkspace(get().session).equipment ?? []
      if (current.length >= MAX_EQUIPMENT) {
        set({ editorMessage: 'This workspace has reached the training equipment limit. Delete an item before adding another.' })
        return null
      }
      const info = EQUIPMENT_ITEM_INFO[type]
      const position = clampToPitch(point ?? { x: 0.5, y: 0.5 })
      const cleanConfig = sanitizeEquipmentConfig(type, config)
      const item: TrainingEquipmentItem = {
        id: createId('equipment'), type, label: info.label,
        x: position.x, y: position.y, rotation: 0, color: info.defaultColor,
        ...(cleanConfig ? { config: cleanConfig } : {}),
      }
      equipment((items) => [...items, item])
      set({ selectedEquipmentId: item.id, selectedDrawingId: null, selectedSlot: null, pendingNote: null, editorTool: 'select', editorMessage: null })
      return item.id
    },
    moveEquipment: (id, point) => {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false
      const state = get()
      if (isSimulationEditing(state)) {
        const next = moveSimulationEquipment(state, id, point)
        if (next === state) return false
        set(next)
        return true
      }
      const target = clampToPitch(point)
      const workspace = getActiveWorkspace(state.session)
      const existing = (workspace.equipment ?? []).find((item) => item.id === id)
      if (!existing) return false
      if (existing.type === 'extra-ball') {
        const snap = snapExtraBallDrag(
          state,
          target,
          existing.attachedPlayerId,
          playerCandidatesForBase(workspace),
          workspace.format,
          workspace.pitch.dimensions,
        )
        let changed = false
        equipment((items) => {
          const current = items.find((item) => item.id === id)
          if (!current) return items
          const next: TrainingEquipmentItem = { ...current, x: snap.x, y: snap.y }
          if (snap.attachedPlayerId) next.attachedPlayerId = snap.attachedPlayerId
          else delete next.attachedPlayerId
          if (current.x === next.x && current.y === next.y && (current.attachedPlayerId ?? undefined) === (next.attachedPlayerId ?? undefined)) return items
          changed = true
          return items.map((item) => item.id === id ? next : item)
        })
        // The snap ring/suppression state is transient and never enters undo history.
        set({
          equipmentSnapTargetId: snap.snapTargetId,
          equipmentSnapSuppressedIds: snap.suppressedIds,
          equipmentSnapAnchorDistanceMeters: snap.anchorDistanceMeters,
        })
        return changed
      }
      let changed = false
      equipment((items) => {
        const index = items.findIndex((item) => item.id === id)
        if (index < 0) return items
        const existing = items[index]!
        if (existing.x === target.x && existing.y === target.y) return items
        changed = true
        return items.map((item) => item.id === id ? { ...item, x: target.x, y: target.y } : item)
      })
      return changed
    },
    rotateEquipment: (id, rotation) => {
      if (!Number.isFinite(rotation)) return false
      if (isSimulationEditing(get())) {
        const next = rotateSimulationEquipment(get(), id, rotation)
        if (next === get()) return false
        set(next)
        return true
      }
      const nextRotation = normalizeRotation(rotation)
      let changed = false
      equipment((items) => {
        const existing = items.find((item) => item.id === id)
        if (!existing || existing.rotation === nextRotation) return items
        changed = true
        return items.map((item) => item.id === id ? { ...item, rotation: nextRotation } : item)
      })
      return changed
    },
    setEquipmentConfig: (id, patch) => {
      if (!patch || typeof patch !== 'object') return false
      let changed = false
      equipment((items) => {
        const existing = items.find((item) => item.id === id)
        if (!existing) return items
        const merged = sanitizeEquipmentConfig(existing.type, { ...existing.config, ...patch })
        const before = JSON.stringify(existing.config ?? null)
        const after = JSON.stringify(merged ?? null)
        if (before === after) return items
        changed = true
        return items.map((item) => {
          if (item.id !== id) return item
          if (merged) return { ...item, config: merged }
          const { config: _removed, ...rest } = item
          void _removed
          return rest
        })
      })
      return changed
    },
    setBallPosition: (point) => {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false
      const state = get()
      const result = setBallWithSnap(state, point, state.smartBallSnap)
      set(result.state)
      return true
    },
    setEquipmentColor: (id, color) => {
      if (!EQUIPMENT_COLOR_PATTERN.test(color)) return false
      let changed = false
      equipment((items) => {
        const existing = items.find((item) => item.id === id)
        if (!existing || existing.color === color) return items
        changed = true
        return items.map((item) => item.id === id ? { ...item, color } : item)
      })
      return changed
    },
    deleteEquipment: (id) => {
      const target = id ?? get().selectedEquipmentId
      if (!target) return
      equipment((items) => {
        const next = items.filter((item) => item.id !== target)
        return next.length === items.length ? items : next
      })
      if (get().selectedEquipmentId === target) set({ selectedEquipmentId: null })
    },
    clearEquipment: () => {
      if (!(getActiveWorkspace(get().session).equipment ?? []).length) return
      equipment(() => [])
      set({ selectedEquipmentId: null })
    },
    setPlayerInstruction: (side, slotId, instruction) => {
      if (!PLAYER_DUTY_OPTIONS.some((option) => option.value === instruction.duty) || instruction.note.length > 2000) return
      // Unknown/legacy tags are ignored, duplicates collapse and conflicting pairs resolve deterministically.
      const tags = resolvePlayerInstructionTags(Array.isArray(instruction.tags) ? instruction.tags : [])
      set((state) => {
        const workspace = getActiveWorkspace(state.session)
        const team = workspace[side]
        if (!team.lineup.some((slot) => slot.id === slotId && slot.playerId)) return state
        const lineup = team.lineup.map((slot) => slot.id === slotId ? { ...slot, instruction: { ...instruction, tags } } : slot)
        return replaceActiveWorkspace(state, { ...workspace, [side]: { ...team, lineup } })
      })
    },
    setTeamTactics: (side, tactics) => {
      const options = { mentality: TEAM_MENTALITY_OPTIONS, buildUp: TEAM_BUILD_UP_OPTIONS, pressing: TEAM_PRESSING_OPTIONS, width: TEAM_WIDTH_OPTIONS, defensiveLine: TEAM_DEFENSIVE_LINE_OPTIONS, transition: TEAM_TRANSITION_OPTIONS }
      if (tactics.notes.length > 4000 || (Object.keys(options) as (keyof typeof options)[]).some((key) => !options[key].some((option) => option.value === tactics[key]))) return
      set((state) => {
        const workspace = getActiveWorkspace(state.session)
        return replaceActiveWorkspace(state, { ...workspace, [side]: { ...workspace[side], tactics: { ...tactics } } })
      })
    },
  }
}
