import { describe, expect, it } from 'vitest'
import type { TacticalLayer } from '@/domain'
import { coverShadowPolygon, tacticalLayerPolygon, tacticalLayerToDrawing, validTacticalLayer } from '../tacticalLayer'

const dimensions = { length: 105, width: 68 }
const style = { color: '#F17878', opacity: 0.28 }

function press(overrides: Partial<TacticalLayer> = {}): TacticalLayer {
  return {
    id: 'layer-1', kind: 'press_zone', points: [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, { x: 0.6, y: 0.6 }, { x: 0.4, y: 0.6 }],
    style, createdAt: '2026-12-27T00:00:00.000Z', ...overrides,
  }
}

function shadow(overrides: Partial<TacticalLayer> = {}): TacticalLayer {
  return {
    id: 'layer-2', kind: 'cover_shadow', points: [{ x: 0.5, y: 0.5 }], anchor: { x: 0.5, y: 0.5 },
    directionDeg: 90, angleDeg: 60, rangeMeters: 10.5, style: { color: '#75BDEB', opacity: 0.26 },
    createdAt: '2026-12-27T00:00:00.000Z', ...overrides,
  }
}

describe('tactical layer geometry', () => {
  it('validates Press Zone polygons and Cover Shadow cone parameters', () => {
    expect(validTacticalLayer(press())).toBe(true)
    expect(validTacticalLayer(press({ points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }] }))).toBe(false)
    expect(validTacticalLayer(shadow())).toBe(true)
    expect(validTacticalLayer(shadow({ angleDeg: 200 }))).toBe(false)
    expect(validTacticalLayer(shadow({ rangeMeters: 0 }))).toBe(false)
    expect(validTacticalLayer(shadow({ directionDeg: 361 }))).toBe(false)
    expect(validTacticalLayer(shadow({ points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }] }))).toBe(false)
    expect(validTacticalLayer(press({ style: { color: '#F17878', opacity: 0.05 } }))).toBe(false)
    expect(validTacticalLayer(press({ style: { color: 'red', opacity: 0.28 } }))).toBe(false)
  })

  it('builds a directional Cover Shadow wedge from anchor, direction, spread and range in metres', () => {
    // 90° points down the pitch (+y). A 10.5 m range on a 68 m-wide pitch is 0.1544 in normalized y.
    const points = coverShadowPolygon({ x: 0.5, y: 0.5 }, 90, 60, 10.5, dimensions)
    expect(points).toHaveLength(12)
    expect(points[0]).toEqual({ x: 0.5, y: 0.5 })
    expect(points.every((point) => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)).toBe(true)
    expect(Math.max(...points.slice(1).map((point) => point.y))).toBeCloseTo(0.5 + 10.5 / 68, 5)
    const layer = shadow()
    expect(tacticalLayerPolygon(layer, dimensions)).toEqual(points)
    // Direction 180° points toward the opposite goal line: x decreases.
    const left = coverShadowPolygon({ x: 0.5, y: 0.5 }, 180, 40, 21, dimensions)
    expect(Math.min(...left.slice(1).map((point) => point.x))).toBeCloseTo(0.5 - 21 / 105, 5)
  })

  it('converts both layer kinds to the standard zone render geometry for the 3D board and PNG canvas exports', () => {
    const pressDrawing = tacticalLayerToDrawing(press(), dimensions)
    expect(pressDrawing.kind).toBe('tactical-area')
    expect(pressDrawing.points).toEqual(press().points)
    expect(pressDrawing.style.opacity).toBe(0.28)

    const shadowDrawing = tacticalLayerToDrawing(shadow(), dimensions)
    expect(shadowDrawing.kind).toBe('tactical-area')
    expect(shadowDrawing.points.length).toBeGreaterThanOrEqual(3)
    expect(shadowDrawing.style.color).toBe('#75BDEB')
    expect(shadowDrawing.team).toBeNull()
  })
})
