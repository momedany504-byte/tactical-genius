import type { NormalizedPoint } from './common.js'

export function pointDistance(a: NormalizedPoint, b: NormalizedPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function distanceToSegment(p: NormalizedPoint, a: NormalizedPoint, b: NormalizedPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const squared = dx * dx + dy * dy
  const t = squared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / squared))
  return pointDistance(p, { x: a.x + t * dx, y: a.y + t * dy })
}

/** Includes the boundary so clicking an edge selects its zone. */
export function pointInPolygon(point: NormalizedPoint, vertices: readonly NormalizedPoint[]): boolean {
  let inside = false
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[i]!
    const b = vertices[j]!
    if (distanceToSegment(point, a, b) < 1e-8) return true
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function polygonArea(points: readonly NormalizedPoint[]): number {
  return Math.abs(points.reduce((area, a, i) => {
    const b = points[(i + 1) % points.length]!
    return area + a.x * b.y - b.x * a.y
  }, 0)) / 2
}

/** Ramer–Douglas–Peucker simplification; endpoints remain exact. */
export function simplifyPath(points: readonly NormalizedPoint[], tolerance = 0.002): NormalizedPoint[] {
  if (points.length <= 2) return points.map((point) => ({ ...point }))
  const first = points[0]!
  const last = points[points.length - 1]!
  let farthest = tolerance
  let split = -1
  for (let i = 1; i < points.length - 1; i += 1) {
    const distance = distanceToSegment(points[i]!, first, last)
    if (distance > farthest) { farthest = distance; split = i }
  }
  if (split === -1) return [{ ...first }, { ...last }]
  return [...simplifyPath(points.slice(0, split + 1), tolerance).slice(0, -1), ...simplifyPath(points.slice(split), tolerance)]
}

/** Works in any Cartesian units; callers use metres for consistent arrow sizing. */
export function arrowHead(a: NormalizedPoint, tip: NormalizedPoint, size: number): NormalizedPoint[] {
  const length = pointDistance(a, tip)
  if (length < 1e-8) return []
  const reach = Math.min(size, length * 0.45)
  const dx = (tip.x - a.x) / length
  const dy = (tip.y - a.y) / length
  return [
    { ...tip },
    { x: tip.x - dx * reach - dy * reach * 0.5, y: tip.y - dy * reach + dx * reach * 0.5 },
    { x: tip.x - dx * reach + dy * reach * 0.5, y: tip.y - dy * reach - dx * reach * 0.5 },
  ]
}
