import type { NormalizedPoint } from '@/domain'
import type { SimulationPosition } from '@/domain/simulation'

export const distance = (a: SimulationPosition, b: SimulationPosition): number => Math.hypot(a.x - b.x, a.y - b.y)
export const lerp = (a: SimulationPosition, b: SimulationPosition, t: number): SimulationPosition => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
export function moveToward(from: SimulationPosition, target: SimulationPosition, budget: number): SimulationPosition {
  return lerp(from, target, Math.min(1, budget / Math.max(distance(from, target), 0.00001)))
}
export function insidePolygon(point: NormalizedPoint, points: readonly NormalizedPoint[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]!
    const b = points[j]!
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
