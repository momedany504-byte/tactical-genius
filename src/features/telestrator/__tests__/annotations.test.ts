import { describe, expect, it } from 'vitest'
import {
  annotationSpan,
  clamp01,
  createAnnotation,
  isDrawableSpan,
  isValidAnnotation,
  makeAnnotation,
  MIN_ANNOTATION_SPAN,
  normalizePointer,
} from '../annotationGeometry'
import {
  annotationReducer,
  canUndoAnnotations,
  EMPTY_ANNOTATION_STATE,
  hasAnnotations,
  MAX_ANNOTATION_HISTORY,
} from '../annotationReducer'
import type { AnnotationState } from '../annotationReducer'
import type { TelestratorAnnotation, TelestratorTool } from '../telestratorTypes'

const START = { x: 0.2, y: 0.3 }
const END = { x: 0.6, y: 0.7 }

function mustCreate(
  id: string,
  kind: TelestratorTool = 'arrow',
  start = START,
  end = END,
): TelestratorAnnotation {
  const annotation = createAnnotation({ id, kind, start, end })
  if (!annotation) throw new Error(`Expected a valid ${kind} annotation`)
  return annotation
}

describe('pointer normalization and geometry', () => {
  it('maps client pixels into normalized frame coordinates and clamps to the frame', () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 }
    expect(normalizePointer(150, 100, rect)).toEqual({ x: 0.25, y: 0.5 })
    expect(normalizePointer(0, 9999, rect)).toEqual({ x: 0, y: 1 })
    expect(normalizePointer(9999, -9999, rect)).toEqual({ x: 1, y: 0 })
    expect(normalizePointer(150, 75, { ...rect, width: 0 })).toBeNull()
    expect(normalizePointer(150, 75, { ...rect, height: -1 })).toBeNull()
    expect(normalizePointer(Number.NaN, 75, rect)).toBeNull()
  })

  it('clamps numeric values safely', () => {
    expect(clamp01(-1)).toBe(0)
    expect(clamp01(2)).toBe(1)
    expect(clamp01(Number.NaN)).toBe(0)
    expect(clamp01(0.4)).toBe(0.4)
  })

  it('rejects taps and zero-area zones while accepting real drags', () => {
    expect(createAnnotation({ id: 'tap', kind: 'arrow', start: START, end: START })).toBeNull()
    expect(isDrawableSpan('arrow', START, { x: START.x + 0.001, y: START.y })).toBe(false)
    expect(
      isDrawableSpan('zone', { x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }),
    ).toBe(false)
    expect(isDrawableSpan('zone', { x: 0.1, y: 0.5 }, { x: 0.9, y: 0.8 })).toBe(true)
    expect(isDrawableSpan('circle', START, { x: START.x + MIN_ANNOTATION_SPAN, y: START.y })).toBe(true)
    for (const kind of ['arrow', 'circle', 'pass', 'zone'] as const) {
      expect(createAnnotation({ id: `valid-${kind}`, kind, start: START, end: END })).not.toBeNull()
    }
  })

  it('builds typed draft annotations and validates untrusted shapes', () => {
    const draft = makeAnnotation({ id: 'draft', kind: 'circle', start: END, end: END })
    expect(draft).toEqual({ id: 'draft', kind: 'circle', start: END, end: END })
    expect(annotationSpan(draft)).toBe(0)

    const arrow = mustCreate('a1')
    expect(isValidAnnotation(arrow)).toBe(true)
    expect(isValidAnnotation(null)).toBe(false)
    expect(isValidAnnotation('arrow')).toBe(false)
    expect(isValidAnnotation({ ...arrow, start: { x: 1.2, y: 0.2 } })).toBe(false)
    expect(isValidAnnotation({ ...arrow, end: { x: Number.NaN, y: 0.2 } })).toBe(false)
    expect(isValidAnnotation({ ...arrow, kind: 'line' })).toBe(false)
    expect(isValidAnnotation({ ...arrow, id: '' })).toBe(false)
    expect(isValidAnnotation({ ...arrow, start: START, end: START })).toBe(false)

    const bogusKind = 'bogus' as unknown as TelestratorTool
    expect(createAnnotation({ id: 'x', kind: bogusKind, start: START, end: END })).toBeNull()
  })
})

describe('annotation reducer', () => {
  it('adds annotations in order and leaves the previous state untouched', () => {
    const first = mustCreate('a1', 'arrow')
    const second = mustCreate('a2', 'pass')
    const state = annotationReducer(EMPTY_ANNOTATION_STATE, { type: 'add', annotation: first })
    const next = annotationReducer(state, { type: 'add', annotation: second })
    expect(next.annotations.map((annotation) => annotation.id)).toEqual(['a1', 'a2'])
    expect(state.annotations.map((annotation) => annotation.id)).toEqual(['a1'])
    expect(next.past).toHaveLength(2)
    expect(canUndoAnnotations(next)).toBe(true)
    expect(hasAnnotations(next)).toBe(true)
  })

  it('undoes one annotation at a time and stops at the empty stack', () => {
    const first = mustCreate('a1')
    const second = mustCreate('a2', 'circle')
    let state: AnnotationState = annotationReducer(EMPTY_ANNOTATION_STATE, {
      type: 'add',
      annotation: first,
    })
    state = annotationReducer(state, { type: 'add', annotation: second })
    state = annotationReducer(state, { type: 'undo' })
    expect(state.annotations.map((annotation) => annotation.id)).toEqual(['a1'])
    state = annotationReducer(state, { type: 'undo' })
    expect(state.annotations).toEqual([])
    expect(state.past).toEqual([])
    expect(canUndoAnnotations(state)).toBe(false)
    const unchanged = annotationReducer(state, { type: 'undo' })
    expect(unchanged).toBe(state)
  })

  it('clears everything and can still undo the clear', () => {
    let state = annotationReducer(EMPTY_ANNOTATION_STATE, {
      type: 'add',
      annotation: mustCreate('a1'),
    })
    state = annotationReducer(state, { type: 'add', annotation: mustCreate('a2', 'zone') })
    state = annotationReducer(state, { type: 'clear' })
    expect(state.annotations).toEqual([])
    expect(canUndoAnnotations(state)).toBe(true)
    expect(hasAnnotations(state)).toBe(false)
    state = annotationReducer(state, { type: 'undo' })
    expect(state.annotations.map((annotation) => annotation.id)).toEqual(['a1', 'a2'])
    // Clearing an already-empty stack is a no-op (it adds no redundant history).
    const empty = annotationReducer(EMPTY_ANNOTATION_STATE, { type: 'clear' })
    expect(empty).toBe(EMPTY_ANNOTATION_STATE)
  })

  it('reset drops annotations and history, as when the media is replaced', () => {
    let state = annotationReducer(EMPTY_ANNOTATION_STATE, {
      type: 'add',
      annotation: mustCreate('a1'),
    })
    state = annotationReducer(state, { type: 'add', annotation: mustCreate('a2', 'pass') })
    state = annotationReducer(state, { type: 'reset' })
    expect(state).toEqual(EMPTY_ANNOTATION_STATE)
    expect(canUndoAnnotations(state)).toBe(false)
  })

  it('ignores invalid and duplicate additions', () => {
    const arrow = mustCreate('a1')
    let state = annotationReducer(EMPTY_ANNOTATION_STATE, { type: 'add', annotation: arrow })
    const duplicate = annotationReducer(state, { type: 'add', annotation: mustCreate('a1', 'pass') })
    expect(duplicate).toBe(state)
    const invalid = { ...arrow, id: '' } as TelestratorAnnotation
    expect(annotationReducer(state, { type: 'add', annotation: invalid })).toBe(state)
    state = annotationReducer(state, { type: 'add', annotation: mustCreate('a2') })
    expect(state.annotations).toHaveLength(2)
  })

  it('caps the undo history to a bounded number of snapshots', () => {
    let state = EMPTY_ANNOTATION_STATE
    for (let index = 0; index < MAX_ANNOTATION_HISTORY + 8; index += 1) {
      state = annotationReducer(state, {
        type: 'add',
        annotation: mustCreate(`a${index}`, 'arrow', { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }),
      })
    }
    expect(state.annotations).toHaveLength(MAX_ANNOTATION_HISTORY + 8)
    expect(state.past).toHaveLength(MAX_ANNOTATION_HISTORY)
    let undone = 0
    while (canUndoAnnotations(state)) {
      state = annotationReducer(state, { type: 'undo' })
      undone += 1
    }
    expect(undone).toBe(MAX_ANNOTATION_HISTORY)
    expect(state.annotations).toHaveLength(8)
  })
})
