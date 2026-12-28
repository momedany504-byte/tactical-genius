import { clampPoint } from './annotationGeometry'
import type { NormalizedPoint, TelestratorAnnotation } from './telestratorTypes'

/** Axis-aligned normalized bounds used for selection boxes and transforms. */
export interface AnnotationBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Selection hit tolerance in normalized frame units (roughly 1.5% of the frame). */
export const SELECTION_HIT_TOLERANCE = 0.025
/** Smallest selection box after a resize drag. */
export const MIN_SELECTION_SIZE = 0.03

export function annotationBounds(annotation: TelestratorAnnotation): AnnotationBounds {
  if (annotation.kind === 'pen') {
    let minX = 1
    let minY = 1
    let maxX = 0
    let maxY = 0
    for (const point of annotation.points) {
      minX = Math.min(minX, point.x)
      minY = Math.min(minY, point.y)
      maxX = Math.max(maxX, point.x)
      maxY = Math.max(maxY, point.y)
    }
    return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) }
  }
  if (annotation.kind === 'circle') {
    const radius = Math.max(
      Math.abs(annotation.end.x - annotation.start.x),
      Math.abs(annotation.end.y - annotation.start.y),
    )
    return {
      x: annotation.start.x - radius,
      y: annotation.start.y - radius,
      width: radius * 2,
      height: radius * 2,
    }
  }
  if (annotation.kind === 'text') {
    const width = Math.min(0.92, Math.max(0.12, annotation.text.length * 0.017))
    return { x: annotation.start.x, y: annotation.start.y, width, height: 0.075 }
  }
  let minX = Math.min(annotation.start.x, annotation.end.x)
  let minY = Math.min(annotation.start.y, annotation.end.y)
  let maxX = Math.max(annotation.start.x, annotation.end.x)
  let maxY = Math.max(annotation.start.y, annotation.end.y)
  if (annotation.kind === 'curved-arrow' && annotation.control) {
    minX = Math.min(minX, annotation.control.x)
    minY = Math.min(minY, annotation.control.y)
    maxX = Math.max(maxX, annotation.control.x)
    maxY = Math.max(maxY, annotation.control.y)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

function distanceToSegment(
  point: NormalizedPoint,
  start: NormalizedPoint,
  end: NormalizedPoint,
): number {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared <= 1e-12) return Math.hypot(point.x - start.x, point.y - start.y)
  const t = Math.min(1, Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared))
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy))
}

function curvePoints(annotation: TelestratorAnnotation & { kind: 'curved-arrow' }): NormalizedPoint[] {
  const control = annotation.control ?? {
    x: (annotation.start.x + annotation.end.x) / 2,
    y: (annotation.start.y + annotation.end.y) / 2,
  }
  const points: NormalizedPoint[] = []
  for (let index = 0; index <= 24; index += 1) {
    const t = index / 24
    const inverse = 1 - t
    points.push({
      x: inverse * inverse * annotation.start.x + 2 * inverse * t * control.x + t * t * annotation.end.x,
      y: inverse * inverse * annotation.start.y + 2 * inverse * t * control.y + t * t * annotation.end.y,
    })
  }
  return points
}

/** True when a normalized pointer position is on (or close to) the annotation. */
export function hitTestAnnotation(
  annotation: TelestratorAnnotation,
  point: NormalizedPoint,
  tolerance = SELECTION_HIT_TOLERANCE,
): boolean {
  const bounds = annotationBounds(annotation)
  if (
    point.x < bounds.x - tolerance ||
    point.y < bounds.y - tolerance ||
    point.x > bounds.x + bounds.width + tolerance ||
    point.y > bounds.y + bounds.height + tolerance
  ) {
    return false
  }
  if (annotation.kind === 'zone' || annotation.kind === 'text') return true
  if (annotation.kind === 'spotlight') {
    const rx = Math.max(0.005, Math.abs(annotation.end.x - annotation.start.x) / 2)
    const ry = Math.max(0.005, Math.abs(annotation.end.y - annotation.start.y) / 2)
    const cx = (annotation.start.x + annotation.end.x) / 2
    const cy = (annotation.start.y + annotation.end.y) / 2
    return ((point.x - cx) / (rx + tolerance)) ** 2 + ((point.y - cy) / (ry + tolerance)) ** 2 <= 1
  }
  if (annotation.kind === 'circle') {
    const radius = Math.hypot(annotation.end.x - annotation.start.x, annotation.end.y - annotation.start.y)
    const distance = Math.hypot(point.x - annotation.start.x, point.y - annotation.start.y)
    return Math.abs(distance - radius) <= tolerance * 1.5 || distance <= radius
  }
  if (annotation.kind === 'pen') {
    for (let index = 1; index < annotation.points.length; index += 1) {
      if (distanceToSegment(point, annotation.points[index - 1]!, annotation.points[index]!) <= tolerance) return true
    }
    return false
  }
  if (annotation.kind === 'curved-arrow') {
    const points = curvePoints(annotation)
    for (let index = 1; index < points.length; index += 1) {
      if (distanceToSegment(point, points[index - 1]!, points[index]!) <= tolerance) return true
    }
    return false
  }
  return distanceToSegment(point, annotation.start, annotation.end) <= tolerance
}

/** Returns the topmost (last drawn) annotation under a normalized pointer point. */
export function hitTestAnnotations(
  annotations: readonly TelestratorAnnotation[],
  point: NormalizedPoint,
  tolerance = SELECTION_HIT_TOLERANCE,
): TelestratorAnnotation | null {
  for (let index = annotations.length - 1; index >= 0; index -= 1) {
    const annotation = annotations[index]!
    if (hitTestAnnotation(annotation, point, tolerance)) return annotation
  }
  return null
}

/** Clamps a desired translation so the annotation never leaves the frame. */
export function translateAnnotation(
  annotation: TelestratorAnnotation,
  dx: number,
  dy: number,
): TelestratorAnnotation {
  const bounds = annotationBounds(annotation)
  const safeDx = Math.min(Math.max(dx, -bounds.x), 1 - bounds.x - bounds.width)
  const safeDy = Math.min(Math.max(dy, -bounds.y), 1 - bounds.y - bounds.height)
  const move = (point: NormalizedPoint): NormalizedPoint => clampPoint({ x: point.x + safeDx, y: point.y + safeDy })
  const start = move(annotation.start)
  const end = move(annotation.end)
  switch (annotation.kind) {
    case 'curved-arrow':
      return { ...annotation, start, end, ...(annotation.control ? { control: move(annotation.control) } : {}) }
    case 'pen':
      return { ...annotation, start: move(annotation.start), end: move(annotation.end), points: annotation.points.map(move) }
    case 'text':
      return { ...annotation, start, end: start }
    default:
      return { ...annotation, start, end }
  }
}

/** Maps every stored point from the old bounds into new bounds anchored at (x, y). */
export function resizeAnnotationTo(
  annotation: TelestratorAnnotation,
  target: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): TelestratorAnnotation {
  const old = annotationBounds(annotation)
  const width = Math.max(MIN_SELECTION_SIZE, Math.min(target.width, 1 - target.x))
  const height = Math.max(MIN_SELECTION_SIZE, Math.min(target.height, 1 - target.y))
  const oldWidth = Math.max(old.width, 0.001)
  const oldHeight = Math.max(old.height, 0.001)
  const map = (point: NormalizedPoint): NormalizedPoint =>
    clampPoint({
      x: target.x + ((point.x - old.x) / oldWidth) * width,
      y: target.y + ((point.y - old.y) / oldHeight) * height,
    })
  const start = map(annotation.start)
  const end = map(annotation.end)
  switch (annotation.kind) {
    case 'curved-arrow':
      return { ...annotation, start, end, ...(annotation.control ? { control: map(annotation.control) } : {}) }
    case 'pen':
      return { ...annotation, start: map(annotation.start), end: map(annotation.end), points: annotation.points.map(map) }
    case 'text':
      return { ...annotation, start, end: start }
    default:
      return { ...annotation, start, end }
  }
}
