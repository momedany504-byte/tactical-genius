import { describe, expect, it } from 'vitest'
import { PITCH_VIEW, slotRadius, slotToSvg, svgToFormationPoint } from '../formationUi'

describe('formation preview geometry', () => {
  it('keeps pitch boundaries, goals and edge markers within the SVG view', () => {
    expect(PITCH_VIEW.x + PITCH_VIEW.width).toBeLessThan(PITCH_VIEW.viewWidth)
    expect(PITCH_VIEW.y + PITCH_VIEW.height + 8).toBeLessThan(PITCH_VIEW.viewHeight)
    for (const x of [0.02, 0.98]) {
      for (const y of [0.02, 0.98]) {
        const { cx, cy } = slotToSvg({ x, y })
        const radius = slotRadius(5)
        expect(cx - radius).toBeGreaterThan(0)
        expect(cy - radius).toBeGreaterThan(0)
        expect(cx + radius).toBeLessThan(PITCH_VIEW.viewWidth)
        expect(cy + radius).toBeLessThan(PITCH_VIEW.viewHeight)
      }
    }
  })

  it('round-trips team-relative coordinates through the vertical pitch', () => {
    for (const point of [{ x: 0.1, y: 0.45 }, { x: 0.98, y: 0.02 }, { x: 0.5, y: 0.5 }]) {
      const { cx, cy } = slotToSvg(point)
      expect(svgToFormationPoint(cx, cy)).toEqual(point)
    }
    expect(svgToFormationPoint(-100, 1000)).toEqual({ x: 0.02, y: 0.02 })
  })
})
