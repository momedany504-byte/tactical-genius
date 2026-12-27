import { describe, expect, it } from 'vitest'
import { getPitchObjectScale, MATCH_FORMAT_IDS } from '@/domain'
import type { MatchFormatId } from '@/domain'
import {
  BALL_RING_INNER_RATIO,
  BALL_RING_OUTER_RATIO,
  BASE_BALL_RADIUS,
  ballVisualGeometry,
  extraBallVisualGeometry,
} from '../ballGeometry3d'

describe('3D simulation ball geometry', () => {
  it('derives extra-ball local geometry from the exact primary match-ball dimensions', () => {
    for (const format of MATCH_FORMAT_IDS) {
      for (const ballScale of [0.5, 1, 1.4]) {
        for (const equipmentScale of [2.5, 3, 3.2]) {
          const primary = ballVisualGeometry(format, ballScale)
          const extra = extraBallVisualGeometry(format, ballScale, equipmentScale)
          expect(extra.worldRadius).toBe(primary.radius)
          expect(extra.localRadius * equipmentScale).toBeCloseTo(primary.radius, 8)
          expect(extra.localGroundY * equipmentScale).toBeCloseTo(primary.groundY, 8)
        }
      }
    }
  })

  it.each(MATCH_FORMAT_IDS)('rests on the pitch plane and scales with the format in %s', (format) => {
    const geometry = ballVisualGeometry(format, 1)
    const expectedRadius = BASE_BALL_RADIUS * getPitchObjectScale(format).ball

    expect(geometry.radius).toBeCloseTo(expectedRadius, 10)
    // Sphere bottom touches the pitch plane (center height equals radius), so it never sinks or floats.
    expect(geometry.centerY).toBe(geometry.radius)
    expect(geometry.centerY - geometry.radius).toBe(0)
    expect(geometry.groundY).toBeGreaterThan(0)
    expect(geometry.groundY).toBeLessThan(geometry.centerY)
    expect(geometry.ringInnerRadius).toBeCloseTo(geometry.radius * BALL_RING_INNER_RATIO, 10)
    expect(geometry.ringOuterRadius).toBeCloseTo(geometry.radius * BALL_RING_OUTER_RATIO, 10)
    expect(geometry.ringOuterRadius).toBeGreaterThan(geometry.ringInnerRadius)
  })

  it.each(MATCH_FORMAT_IDS)('honours the full ball size range without lifting or burying the ball in %s', (format) => {
    const base = ballVisualGeometry(format, 1)
    for (const scale of [0.5, 0.75, 1, 1.5, 2]) {
      const geometry = ballVisualGeometry(format, scale)
      expect(geometry.radius).toBeCloseTo(base.radius * scale, 10)
      expect(geometry.centerY).toBe(geometry.radius)
      expect(geometry.groundY).toBe(base.groundY)
      expect(geometry.ringInnerRadius).toBeCloseTo(geometry.radius * BALL_RING_INNER_RATIO, 10)
      expect(geometry.ringOuterRadius).toBeCloseTo(geometry.radius * BALL_RING_OUTER_RATIO, 10)
    }
    const smaller = ballVisualGeometry(format, 0.5)
    const larger = ballVisualGeometry(format, 2)
    expect(smaller.radius).toBeLessThan(base.radius)
    expect(larger.radius).toBeGreaterThan(base.radius)
    expect(larger.centerY).toBeGreaterThan(smaller.centerY)
    expect(larger.ringOuterRadius).toBeGreaterThan(smaller.ringOuterRadius)
  })

  it('scales consistently across formats and falls back to the neutral size for invalid input', () => {
    const radii = MATCH_FORMAT_IDS.map((format) => ballVisualGeometry(format, 1).radius)
    expect(new Set(radii).size).toBe(MATCH_FORMAT_IDS.length)
    const format: MatchFormatId = '7-a-side'
    expect(ballVisualGeometry(format, Number.NaN)).toEqual(ballVisualGeometry(format, 1))
    expect(ballVisualGeometry(format, 0)).toEqual(ballVisualGeometry(format, 1))
    expect(ballVisualGeometry(format, -2)).toEqual(ballVisualGeometry(format, 1))
    expect(ballVisualGeometry(format)).toEqual(ballVisualGeometry(format, 1))
  })
})
