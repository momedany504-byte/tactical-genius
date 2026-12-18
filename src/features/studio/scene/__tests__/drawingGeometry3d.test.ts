import { describe, expect, it } from 'vitest'
import { defaultDrawingStyle } from '@/domain/drawing'
import type { TacticalDrawing } from '@/domain'
import { drawingFillGeometry, drawingStrokeGeometry } from '../drawingGeometry3d'

describe('drawing render geometry', () => {
  const drawing: TacticalDrawing = { id: 'drw_geometry', kind: 'pass', points: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }], style: defaultDrawingStyle('pass', null), label: null, team: null, createdAt: '' }
  it('builds finite arrows above turf in all three physical pitch sizes', () => {
    for (const dimensions of [{ length: 105, width: 68 }, { length: 60, width: 40 }, { length: 40, width: 20 }]) {
      const geometry = drawingStrokeGeometry(drawing, dimensions)
      const positions = geometry.getAttribute('position')
      expect(positions.count).toBe(9)
      for (let i = 0; i < positions.count; i += 1) {
        expect(Number.isFinite(positions.getX(i))).toBe(true)
        expect(positions.getY(i)).toBeGreaterThan(0.05)
      }
      geometry.dispose()
    }
  })
  it('triangulates a concave tactical area and adds a dashed border', () => {
    const zone: TacticalDrawing = { ...drawing, kind: 'tactical-area', points: [{ x: 0.1, y: 0.1 }, { x: 0.8, y: 0.1 }, { x: 0.4, y: 0.4 }, { x: 0.1, y: 0.8 }], style: { ...drawing.style, dashed: true } }
    const dimensions = { length: 40, width: 20 }
    const fill = drawingFillGeometry(zone, dimensions)!
    const stroke = drawingStrokeGeometry(zone, dimensions)
    expect(fill.getIndex()!.count).toBe(6)
    expect(stroke.getAttribute('position').count).toBeGreaterThan(24)
    fill.dispose()
    stroke.dispose()
  })
})
