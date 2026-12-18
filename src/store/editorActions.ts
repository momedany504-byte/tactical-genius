import { getActiveWorkspace, PLAYER_DUTY_OPTIONS, PLAYER_INSTRUCTION_TAGS, TEAM_MENTALITY_OPTIONS, TEAM_BUILD_UP_OPTIONS, TEAM_PRESSING_OPTIONS, TEAM_WIDTH_OPTIONS, TEAM_DEFENSIVE_LINE_OPTIONS, TEAM_TRANSITION_OPTIONS } from '@/domain'
import type { EntityId, NormalizedPoint, PlayerInstruction, TeamSide, TeamTactics, TacticalDrawing } from '@/domain'
import { defaultDrawingStyle, MAX_DRAWINGS, validDrawing } from '@/domain/drawing'
import type { DrawingInput, EditorTool } from '@/domain/drawing'
import { createId, nowIso } from '@/lib/id'
import { replaceActiveWorkspace } from './studioState'
import type { StudioState } from './studioState'

export interface EditorActions {
  setEditorTool: (tool: EditorTool) => void
  selectDrawing: (id: EntityId | null) => void
  setPendingNote: (point: NormalizedPoint | null) => void
  addDrawing: (input: DrawingInput) => boolean
  updateDrawing: (id: EntityId, patch: Pick<TacticalDrawing, 'style' | 'label'>) => boolean
  deleteSelectedDrawing: () => void
  clearDrawings: () => void
  setPlayerInstruction: (side: TeamSide, slotId: EntityId, instruction: PlayerInstruction) => void
  setTeamTactics: (side: TeamSide, tactics: TeamTactics) => void
  beginEditGroup: () => void
  endEditGroup: () => void
  cancelEditGroup: () => void
  undo: () => void
  redo: () => void
}

type SetState = (update: Partial<StudioState> | ((state: StudioState) => StudioState)) => void

export function createEditorActions(set: SetState, get: () => StudioState): Omit<EditorActions, 'beginEditGroup' | 'endEditGroup' | 'cancelEditGroup' | 'undo' | 'redo'> {
  const drawings = (transform: (items: TacticalDrawing[]) => TacticalDrawing[]) => {
    set((state) => {
      const workspace = getActiveWorkspace(state.session)
      return replaceActiveWorkspace(state, { ...workspace, drawings: transform(workspace.drawings) })
    })
  }
  return {
    setEditorTool: (editorTool) => set({ editorTool, editorMessage: null, selectedDrawingId: null, selectedSlot: null, pendingNote: null }),
    selectDrawing: (selectedDrawingId) => set({ selectedDrawingId, selectedSlot: null, editorTool: 'select' }),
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
      set({ selectedDrawingId: drawing.id, selectedSlot: null, pendingNote: null, editorTool: 'select', editorMessage: null })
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
    setPlayerInstruction: (side, slotId, instruction) => {
      if (!PLAYER_DUTY_OPTIONS.some((option) => option.value === instruction.duty) || instruction.note.length > 2000
        || instruction.tags.some((tag) => !PLAYER_INSTRUCTION_TAGS.includes(tag))) return
      set((state) => {
        const workspace = getActiveWorkspace(state.session)
        const team = workspace[side]
        if (!team.lineup.some((slot) => slot.id === slotId && slot.playerId)) return state
        const lineup = team.lineup.map((slot) => slot.id === slotId ? { ...slot, instruction: { ...instruction, tags: [...new Set(instruction.tags)] } } : slot)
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
