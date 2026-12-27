import type { Formation, Squad, TacticalSession } from '@/domain'
import type { StudioState } from './studioState'

export const HISTORY_LIMIT = 80
export interface EditorSnapshot {
  session: TacticalSession
  squads: Squad[]
  customFormations: Formation[]
}
export interface EditorHistory {
  past: EditorSnapshot[]
  future: EditorSnapshot[]
  group: EditorSnapshot | null
}
export const emptyHistory = (): EditorHistory => ({ past: [], future: [], group: null })
export function snapshot(state: EditorSnapshot): EditorSnapshot {
  return { session: state.session, squads: state.squads, customFormations: state.customFormations }
}
function changed(a: EditorSnapshot, b: EditorSnapshot): boolean {
  return a.session !== b.session || a.squads !== b.squads || a.customFormations !== b.customFormations
}

/** Libraries join the snapshot so undo can never restore dangling player references. */
export function recordHistory(previous: StudioState, next: StudioState): StudioState {
  if (!changed(previous, next) || previous.history.group) return next
  return { ...next, history: { past: [...previous.history.past, snapshot(previous)].slice(-HISTORY_LIMIT), future: [], group: null } }
}
export function beginHistoryGroup(state: StudioState): StudioState {
  return state.history.group ? state : { ...state, history: { ...state.history, group: snapshot(state) } }
}
export function endHistoryGroup(state: StudioState): StudioState {
  const group = state.history.group
  if (!group) return state
  return { ...state, history: { group: null, past: changed(group, state) ? [...state.history.past, group].slice(-HISTORY_LIMIT) : state.history.past, future: changed(group, state) ? [] : state.history.future } }
}
export function cancelHistoryGroup(state: StudioState): StudioState {
  const group = state.history.group
  return group ? { ...state, ...group, history: { ...state.history, group: null } } : state
}
export function travelHistory(state: StudioState, direction: 'undo' | 'redo'): StudioState {
  const current = endHistoryGroup(state)
  const { past, future } = current.history
  const target = direction === 'undo' ? past.at(-1) : future.at(-1)
  if (!target) return current
  return {
    ...current, ...target, selectedSlot: null, selectedDrawingId: null, selectedEquipmentId: null, selectedLayerId: null, pendingNote: null, editorTool: 'select',
    history: {
      past: direction === 'undo' ? past.slice(0, -1) : [...past, snapshot(current)].slice(-HISTORY_LIMIT),
      future: direction === 'undo' ? [...future, snapshot(current)].slice(-HISTORY_LIMIT) : future.slice(0, -1),
      group: null,
    },
  }
}
