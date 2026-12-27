import { isValidAnnotation } from './annotationGeometry'
import type { TelestratorAnnotation } from './telestratorTypes'

/** How many previous drawing states Undo can walk back through. */
export const MAX_ANNOTATION_HISTORY = 50

export interface AnnotationState {
  readonly annotations: readonly TelestratorAnnotation[]
  /** Snapshot stack: the last entry is what Undo restores. */
  readonly past: readonly (readonly TelestratorAnnotation[])[]
}

export type AnnotationAction =
  | { readonly type: 'add'; readonly annotation: TelestratorAnnotation }
  | { readonly type: 'undo' }
  | { readonly type: 'clear' }
  | { readonly type: 'reset' }

export const EMPTY_ANNOTATION_STATE: AnnotationState = { annotations: [], past: [] }

function withPast(state: AnnotationState, annotations: readonly TelestratorAnnotation[]): AnnotationState {
  const past = [...state.past, state.annotations]
  if (past.length > MAX_ANNOTATION_HISTORY) {
    past.splice(0, past.length - MAX_ANNOTATION_HISTORY)
  }
  return { annotations, past }
}

/**
 * Pure state machine for the annotation stack.
 * - add appends one validated annotation (duplicate ids are ignored)
 * - undo restores the previous stack, including the state before a clear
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
    case 'undo': {
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1] ?? []
      return { annotations: previous, past: state.past.slice(0, -1) }
    }
    case 'clear': {
      if (state.annotations.length === 0) return state
      return withPast(state, [])
    }
    case 'reset': {
      if (state.annotations.length === 0 && state.past.length === 0) return state
      return EMPTY_ANNOTATION_STATE
    }
    default:
      return state
  }
}

export function canUndoAnnotations(state: AnnotationState): boolean {
  return state.past.length > 0
}

export function hasAnnotations(state: AnnotationState): boolean {
  return state.annotations.length > 0
}
