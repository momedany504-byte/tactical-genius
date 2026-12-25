import { describe, expect, it } from 'vitest'
import { MATCH_FORMAT_IDS } from '@/domain'
import {
  BALL_CONTACT_SHADOW_OPACITY,
  ballContactShadow,
  ballVisualGeometry,
} from '../ballGeometry3d'
import {
  FOOTBALL_HEXAGON_COUNT,
  FOOTBALL_PANELS,
  FOOTBALL_PENTAGON_COUNT,
  FOOTBALL_VERTICES,
  sampleFootballPanels,
} from '../footballTexture'

describe('procedural football panel layout', () => {
  it('builds the classic 12 pentagon + 20 hexagon pattern on the unit sphere', () => {
    expect(FOOTBALL_VERTICES).toHaveLength(12)
    expect(FOOTBALL_PENTAGON_COUNT).toBe(12)
    expect(FOOTBALL_HEXAGON_COUNT).toBe(20)
    expect(FOOTBALL_PANELS).toHaveLength(32)
    for (const panel of FOOTBALL_PANELS) {
      expect(Math.hypot(...panel.normal)).toBeCloseTo(1, 10)
    }
  })

  it('shades panel centres as solid leather and marks the stitched boundaries', () => {
    for (const panel of FOOTBALL_PANELS) {
      const sample = sampleFootballPanels(...panel.normal)
      expect(sample.kind).toBe(panel.kind)
      expect(sample.seam).toBe(0)
    }

    // The normalised midpoint between a pentagon centre and an adjacent
    // hexagon centre sits exactly on the boundary between their panels.
    const pentagon = FOOTBALL_PANELS[0]!.normal
    const neighbour = FOOTBALL_PANELS.slice(12).find(
      (panel) =>
        pentagon[0] * panel.normal[0] +
          pentagon[1] * panel.normal[1] +
          pentagon[2] * panel.normal[2] >
        0.7,
    )!.normal
    const midpoint = [
      pentagon[0] + neighbour[0],
      pentagon[1] + neighbour[1],
      pentagon[2] + neighbour[2],
    ] as const
    expect(sampleFootballPanels(...midpoint).seam).toBeGreaterThan(0.9)
  })

  it('is deterministic for a given direction', () => {
    const direction = [0.31, 0.72, -0.61] as const
    expect(sampleFootballPanels(...direction)).toEqual(sampleFootballPanels(...direction))
  })
})

describe('football contact shadow', () => {
  it.each(MATCH_FORMAT_IDS)('is filled, softly wider than the ball and scales with it in %s', (format) => {
    const { radius } = ballVisualGeometry(format, 1)
    const shadow = ballContactShadow(radius, 0)
    expect(shadow.diameter).toBeGreaterThan(radius * 2)
    expect(shadow.opacity).toBeCloseTo(BALL_CONTACT_SHADOW_OPACITY, 10)
    expect(shadow.elevationRatio).toBe(0)

    for (const scale of [0.5, 1, 2]) {
      const scaled = ballVisualGeometry(format, scale)
      expect(ballContactShadow(scaled.radius, 0).diameter).toBeCloseTo(
        shadow.diameter * scale,
        10,
      )
    }
  })

  it('spreads, fades and softens towards zero as the ball rises', () => {
    let previous = ballContactShadow(0.34, 0)
    for (const elevation of [0.25, 0.5, 0.75, 1]) {
      const raised = ballContactShadow(0.34, elevation)
      expect(raised.diameter).toBeGreaterThan(previous.diameter)
      expect(raised.opacity).toBeLessThan(previous.opacity)
      expect(raised.elevationRatio).toBeGreaterThan(previous.elevationRatio)
      previous = raised
    }
    expect(ballContactShadow(0.34, 1.02).opacity).toBe(0)
    expect(ballContactShadow(0.34, 99).elevationRatio).toBe(1)
  })
})
