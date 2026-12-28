import {
  TELESTRATOR_STROKE_WIDTHS,
  isAnnotationKind,
} from './telestratorTypes'
import type {
  AnnotationStyle,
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
/** Maximum number of characters accepted for a coach label/callout. */
export const MAX_ANNOTATION_TEXT_LENGTH = 120
/** Maximum sampled freehand points kept for one stroke. */
export const MAX_PEN_POINTS = 600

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
  return isAnnotationKind(value)
}

/** Validates and normalizes optional per-annotation presentation. */
export function normalizeAnnotationStyle(style: unknown): AnnotationStyle | undefined {
  if (typeof style !== 'object' || style === null) return undefined
  const candidate = style as Record<string, unknown>
  const normalized: {
    color?: string
    width?: AnnotationStyle['width']
    dashed?: boolean
    opacity?: number
  } = {}
  if (typeof candidate.color === 'string' && candidate.color.trim()) {
    const color = candidate.color.trim().slice(0, 64)
    // Accept hex and rgb(a)/hsl(a)/named CSS colours; reject url()/expression injection.
    if (!/[;{}<>]|url\s*\(|expression\s*\(/i.test(color)) normalized.color = color
  }
  if (
    typeof candidate.width === 'string' &&
    (TELESTRATOR_STROKE_WIDTHS as readonly string[]).includes(candidate.width)
  ) {
    normalized.width = candidate.width as AnnotationStyle['width']
  }
  if (typeof candidate.dashed === 'boolean') normalized.dashed = candidate.dashed
  if (typeof candidate.opacity === 'number' && Number.isFinite(candidate.opacity)) {
    normalized.opacity = clamp01(candidate.opacity)
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined
}

function isValidAnnotationStyle(value: unknown): boolean {
  if (value === undefined) return true
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  if (candidate.color !== undefined && typeof candidate.color !== 'string') return false
  if (candidate.width !== undefined) {
    if (typeof candidate.width !== 'string' || !(TELESTRATOR_STROKE_WIDTHS as readonly string[]).includes(candidate.width)) {
      return false
    }
  }
  if (candidate.dashed !== undefined && typeof candidate.dashed !== 'boolean') return false
  if (candidate.opacity !== undefined) {
    if (typeof candidate.opacity !== 'number' || !Number.isFinite(candidate.opacity)) return false
    if (candidate.opacity < 0 || candidate.opacity > 1) return false
  }
  return true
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
  if (kind === 'text') return true
  const dx = Math.abs(end.x - start.x)
  const dy = Math.abs(end.y - start.y)
  if (kind === 'zone') {
    return dx >= MIN_ANNOTATION_SPAN && dy >= MIN_ANNOTATION_SPAN
  }
  return Math.hypot(dx, dy) >= MIN_ANNOTATION_SPAN
}

/**
 * Control point for a curved arrow: a quadratic bezier that bows to one side
 * of the straight chord. Stored in normalized coordinates so it scales with
 * the frame and exports cleanly.
 */
export function defaultCurveControl(start: NormalizedPoint, end: NormalizedPoint): NormalizedPoint {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (length < 0.0001) return clampPoint({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 })
  const bow = Math.min(0.3, Math.max(0.12, length * 0.2))
  return clampPoint({
    x: (start.x + end.x) / 2 + (dy / length) * bow,
    y: (start.y + end.y) / 2 - (dx / length) * bow,
  })
}

function styleFields(style: AnnotationStyle | undefined): { readonly style?: AnnotationStyle } {
  return style ? { style } : {}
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
  control,
  points,
  text,
  style,
}: NewAnnotation): TelestratorAnnotation {
  const from = clampPoint(start)
  const to = clampPoint(end)
  const normalizedStyle = normalizeAnnotationStyle(style)
  const styled = styleFields(normalizedStyle)
  switch (kind) {
    case 'arrow':
      return { id, kind: 'arrow', start: from, end: to, ...styled }
    case 'circle':
      return { id, kind: 'circle', start: from, end: to, ...styled }
    case 'pass':
      return { id, kind: 'pass', start: from, end: to, ...styled }
    case 'zone':
      return { id, kind: 'zone', start: from, end: to, ...styled }
    case 'curved-arrow':
      return {
        id,
        kind: 'curved-arrow',
        start: from,
        end: to,
        control: control ? clampPoint(control) : defaultCurveControl(from, to),
        ...styled,
      }
    case 'pen': {
      const sampled = (points && points.length > 1 ? points : [from, to])
        .slice(0, MAX_PEN_POINTS)
        .map(clampPoint)
      const first = sampled[0] ?? from
      const last = sampled[sampled.length - 1] ?? to
      return { id, kind: 'pen', start: first, end: last, points: sampled, ...styled }
    }
    case 'text':
      return {
        id,
        kind: 'text',
        start: from,
        end: from,
        text: (text ?? '').slice(0, MAX_ANNOTATION_TEXT_LENGTH),
        ...styled,
      }
    case 'spotlight':
      return { id, kind: 'spotlight', start: from, end: to, ...styled }
  }
}

/** Creates a finished annotation, or null when the shape would be invisible. */
export function createAnnotation(input: NewAnnotation): TelestratorAnnotation | null {
  if (typeof input.id !== 'string' || input.id.length === 0) return null
  if (!isTelestratorTool(input.kind)) return null
  if (!isNormalizedPoint(input.start) || !isNormalizedPoint(input.end)) return null
  if (input.kind === 'text') {
    if (typeof input.text !== 'string' || !input.text.trim()) return null
    if (input.text.length > MAX_ANNOTATION_TEXT_LENGTH) return null
    return makeAnnotation(input)
  }
  if (input.kind === 'pen') {
    const points = input.points ?? [input.start, input.end]
    if (!Array.isArray(points) || points.length < 2) return null
    if (!points.every(isNormalizedPoint)) return null
    let visible = false
    for (let index = 1; index < points.length; index += 1) {
      if (isDrawableSpan('arrow', points[index - 1]!, points[index]!)) visible = true
    }
    if (!visible) return null
    return makeAnnotation(input)
  }
  if (!isDrawableSpan(input.kind, input.start, input.end)) return null
  if (input.kind === 'curved-arrow' && input.control !== undefined && !isNormalizedPoint(input.control)) return null
  return makeAnnotation(input)
}

/** Structural validation for untrusted annotation-like values (saved files, imports). */
export function isValidAnnotation(value: unknown): value is TelestratorAnnotation {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  if (
    typeof candidate.id !== 'string' ||
    candidate.id.length === 0 ||
    !isTelestratorTool(candidate.kind) ||
    !isNormalizedPoint(candidate.start) ||
    !isNormalizedPoint(candidate.end) ||
    !isValidAnnotationStyle(candidate.style)
  ) {
    return false
  }
  if (candidate.kind === 'text') {
    return (
      typeof candidate.text === 'string' &&
      candidate.text.trim().length > 0 &&
      candidate.text.length <= MAX_ANNOTATION_TEXT_LENGTH
    )
  }
  if (candidate.kind === 'pen') {
    return (
      Array.isArray(candidate.points) &&
      candidate.points.length >= 2 &&
      candidate.points.length <= MAX_PEN_POINTS &&
      candidate.points.every(isNormalizedPoint)
    )
  }
  if (candidate.kind === 'curved-arrow' && candidate.control !== undefined) {
    if (!isNormalizedPoint(candidate.control)) return false
  }
  return isDrawableSpan(candidate.kind, candidate.start, candidate.end)
}
