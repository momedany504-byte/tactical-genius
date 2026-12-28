import { isValidAnnotation } from './annotationGeometry'
import type { TelestratorAnnotation } from './telestratorTypes'

/** How many previous drawing states Undo can walk back through. */
export const MAX_ANNOTATION_HISTORY = 50

export interface AnnotationState {
  readonly annotations: readonly TelestratorAnnotation[]
  /** Snapshot stack: the last entry is what Undo restores. */
  readonly past: readonly (readonly TelestratorAnnotation[])[]
  /** Redo stack: the last entry is what Redo restores after an Undo. */
  readonly future: readonly (readonly TelestratorAnnotation[])[]
}

export type AnnotationAction =
  | { readonly type: 'add'; readonly annotation: TelestratorAnnotation }
  | { readonly type: 'update'; readonly annotation: TelestratorAnnotation }
  | { readonly type: 'delete'; readonly id: string }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  | { readonly type: 'clear' }
  | { readonly type: 'reset' }

export const EMPTY_ANNOTATION_STATE: AnnotationState = { annotations: [], past: [], future: [] }

function bounded(snapshots: readonly (readonly TelestratorAnnotation[])[]): readonly (readonly TelestratorAnnotation[])[] {
  const extra = snapshots.length - MAX_ANNOTATION_HISTORY
  return extra > 0 ? snapshots.slice(extra) : snapshots
}

/** Stores the previous stack for Undo and invalidates any redo branch. */
function withPast(
  state: AnnotationState,
  annotations: readonly TelestratorAnnotation[],
): AnnotationState {
  return {
    annotations,
    past: bounded([...state.past, state.annotations]),
    future: [],
  }
}

/**
 * Pure state machine for the annotation stack.
 * - add appends one validated annotation (duplicate ids are ignored)
 * - update replaces an existing annotation (move, resize, style or text edit)
 * - delete removes one annotation
 * - undo/redo walk the snapshot history; a new edit clears the redo branch
 * - clear empties the stack but stays undoable
 * - reset drops drawings and history (used when the media is replaced)
 */
export function annotationReducer(state: AnnotationState, action: AnnotationAction): AnnotationState {
  switch (action.type) {
    case 'add': {
      if (!isValidAnnotation(action.annotation)) return state
      if (state.annotations.some((annotation) => annotation.id === action.annotation.id)) return state
      return withPast(state, [...state.annotations, action.annotation])
    }
    case 'update': {
      if (!isValidAnnotation(action.annotation)) return state
      const index = state.annotations.findIndex((annotation) => annotation.id === action.annotation.id)
      if (index < 0) return state
      const current = state.annotations[index]
      if (current === action.annotation) return state
      const annotations = [...state.annotations]
      annotations[index] = action.annotation
      return withPast(state, annotations)
    }
    case 'delete': {
      if (!state.annotations.some((annotation) => annotation.id === action.id)) return state
      return withPast(
        state,
        state.annotations.filter((annotation) => annotation.id !== action.id),
      )
    }
    case 'undo': {
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1] ?? []
      return {
        annotations: previous,
        past: state.past.slice(0, -1),
        future: bounded([...state.future, state.annotations]),
      }
    }
    case 'redo': {
      if (state.future.length === 0) return state
      const next = state.future[state.future.length - 1] ?? []
      return {
        annotations: next,
        past: bounded([...state.past, state.annotations]),
        future: state.future.slice(0, -1),
      }
    }
    case 'clear': {
      if (state.annotations.length === 0) return state
      return withPast(state, [])
    }
    case 'reset': {
      if (
        state.annotations.length === 0 &&
        state.past.length === 0 &&
        state.future.length === 0
      ) {
        return state
      }
      return EMPTY_ANNOTATION_STATE
    }
    default:
      return state
  }
}

export function canUndoAnnotations(state: AnnotationState): boolean {
  return state.past.length > 0
}

export function canRedoAnnotations(state: AnnotationState): boolean {
  return state.future.length > 0
}

export function hasAnnotations(state: AnnotationState): boolean {
  return state.annotations.length > 0
}
