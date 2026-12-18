import { describe, expect, it } from 'vitest'
import { arrowHead, pointInPolygon, simplifyPath } from '../drawingGeometry'
import { defaultDrawingStyle, validDrawing } from '../drawing'
import type { TacticalDrawing } from '../tactics'

describe('tactical geometry and validation', () => {
  it('hit-tests concave polygons and their boundaries', () => {
    const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.4, y: 0.4 }, { x: 0, y: 1 }]
    expect(pointInPolygon({ x: 0.1, y: 0.1 }, points)).toBe(true)
    expect(pointInPolygon({ x: 0.8, y: 0.8 }, points)).toBe(false)
    expect(pointInPolygon({ x: 0.5, y: 0 }, points)).toBe(true)
  })
  it('keeps arrowheads within short segments and rejects zero-length directions', () => {
    expect(arrowHead({ x: 0, y: 0 }, { x: 0, y: 0 }, 2)).toEqual([])
    const head = arrowHead({ x: 0, y: 0 }, { x: 1, y: 0 }, 2)
    expect(head[0]).toEqual({ x: 1, y: 0 })
    expect(head[1]!.x).toBeGreaterThan(0)
    expect(head[1]!.y).toBe(-head[2]!.y)
  })
  it('simplifies freehand noise while retaining a deliberate bend', () => {
    const points = [{ x: 0, y: 0 }, { x: 0.2, y: 0.0001 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }]
    expect(simplifyPath(points)).toEqual([points[0], points[2], points[3]])
  })
  it('rejects invalid coordinates, degenerate strokes and out-of-range styling', () => {
    const drawing: TacticalDrawing = { id: 'drw_test', kind: 'pass', points: [{ x: 0.2, y: 0.3 }, { x: 0.8, y: 0.7 }], style: defaultDrawingStyle('pass', null), label: null, team: null, createdAt: '' }
    expect(validDrawing(drawing)).toBe(true)
    expect(validDrawing({ ...drawing, points: [{ x: NaN, y: 0 }, { x: 0.5, y: 0.5 }] })).toBe(false)
    expect(validDrawing({ ...drawing, points: [drawing.points[0]!, drawing.points[0]!] })).toBe(false)
    expect(validDrawing({ ...drawing, style: { ...drawing.style, opacity: 0 } })).toBe(false)
    expect(validDrawing({ ...drawing, kind: 'note', points: [drawing.points[0]!] })).toBe(false)
  })
})
