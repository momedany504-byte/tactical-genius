import { TELESTRATOR_TOOLS } from './telestratorTypes'
import type {
  NewAnnotation,
  NormalizedPoint,
  TelestratorAnnotation,
  TelestratorTool,
} from './telestratorTypes'

/** The rendered media box in client (viewport) pixels. Mirrors the fields of DOMRect we need. */
export interface PointerRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/**
 * Smallest normalized drag that becomes an annotation. It keeps an accidental
 * tap (no visible drag) from creating a zero-length arrow or empty zone.
 */
export const MIN_ANNOTATION_SPAN = 0.012

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

export function clampPoint(point: NormalizedPoint): NormalizedPoint {
  return { x: clamp01(point.x), y: clamp01(point.y) }
}

export function isNormalizedPoint(value: unknown): value is NormalizedPoint {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    candidate.x >= 0 &&
    candidate.x <= 1 &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y) &&
    candidate.y >= 0 &&
    candidate.y <= 1
  )
}

export function isTelestratorTool(value: unknown): value is TelestratorTool {
  return typeof value === 'string' && (TELESTRATOR_TOOLS as readonly string[]).includes(value)
}

/**
 * Converts a pointer position into normalized frame coordinates. Returns null
 * when the media has no measurable box yet; positions outside the frame clamp
 * to its edges so a drag that leaves the canvas still ends on the frame.
 */
export function normalizePointer(
  clientX: number,
  clientY: number,
  rect: PointerRect,
): NormalizedPoint | null {
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY)
  ) {
    return null
  }
  return clampPoint({
    x: (clientX - rect.left) / rect.width,
    y: (clientY - rect.top) / rect.height,
  })
}

export function annotationSpan(annotation: Pick<TelestratorAnnotation, 'start' | 'end'>): number {
  return Math.hypot(annotation.end.x - annotation.start.x, annotation.end.y - annotation.start.y)
}

/** True when the drag is large enough to become a visible shape of this kind. */
export function isDrawableSpan(
  kind: TelestratorTool,
  start: NormalizedPoint,
  end: NormalizedPoint,
): boolean {
  const dx = Math.abs(end.x - start.x)
  const dy = Math.abs(end.y - start.y)
  if (kind === 'zone') {
    return dx >= MIN_ANNOTATION_SPAN && dy >= MIN_ANNOTATION_SPAN
  }
  return Math.hypot(dx, dy) >= MIN_ANNOTATION_SPAN
}

/**
 * Builds a correctly typed annotation from already normalized points, without
 * the minimum-size check. Used for live drafts that start as a single point.
 */
export function makeAnnotation({
  id,
  kind,
  start,
  end,
}: NewAnnotation): TelestratorAnnotation {
  const from = clampPoint(start)
  const to = clampPoint(end)
  switch (kind) {
    case 'arrow':
      return { id, kind: 'arrow', start: from, end: to }
    case 'circle':
      return { id, kind: 'circle', start: from, end: to }
    case 'pass':
      return { id, kind: 'pass', start: from, end: to }
    case 'zone':
      return { id, kind: 'zone', start: from, end: to }
  }
}

/** Creates a finished annotation, or null when the shape would be invisible. */
export function createAnnotation(input: NewAnnotation): TelestratorAnnotation | null {
  if (typeof input.id !== 'string' || input.id.length === 0) return null
  if (!isTelestratorTool(input.kind)) return null
  if (!isNormalizedPoint(input.start) || !isNormalizedPoint(input.end)) return null
  if (!isDrawableSpan(input.kind, input.start, input.end)) return null
  return makeAnnotation(input)
}

/** Structural validation for untrusted annotation-like values. */
export function isValidAnnotation(value: unknown): value is TelestratorAnnotation {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    isTelestratorTool(candidate.kind) &&
    isNormalizedPoint(candidate.start) &&
    isNormalizedPoint(candidate.end) &&
    isDrawableSpan(candidate.kind, candidate.start, candidate.end)
  )
}
