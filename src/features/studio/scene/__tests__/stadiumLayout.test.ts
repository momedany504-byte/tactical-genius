import { describe, expect, it } from 'vitest'
import { MATCH_FORMAT_IDS, buildPitchPlan, createPitchConfiguration } from '@/domain'
import type { MatchFormatId, PitchPlan } from '@/domain'
import { getScenePalette } from '../scenePalette'
import { buildStadiumStructureLayout, stadiumBoxBounds } from '../stadiumLayout'
import type { StadiumBounds } from '../stadiumLayout'
import * as stadiumLayout from '../stadiumLayout'

const MARGIN = 0.5

function planFor(format: MatchFormatId): PitchPlan {
  return buildPitchPlan(format, createPitchConfiguration(format))
}

function expectOutsidePitch(format: MatchFormatId, plan: PitchPlan, label: string, bounds: StadiumBounds): void {
  const halfLength = plan.dimensions.length / 2 + MARGIN
  const halfWidth = plan.dimensions.width / 2 + MARGIN
  const outside = bounds.max[0] < -halfLength
    || bounds.min[0] > halfLength
    || bounds.max[2] < -halfWidth
    || bounds.min[2] > halfWidth
  expect(outside, `${format} ${label} crosses the playing surface`).toBe(true)
}

describe('clean open stadium layout', () => {
  it.each(MATCH_FORMAT_IDS)('%s: exposes floodlights only — no bowl, walls, stands, seats, boards or trusses', (format) => {
    const plan = planFor(format)
    const palette = getScenePalette(format)
    const layout = buildStadiumStructureLayout(plan, palette.venue === 'indoor')

    // The layout object is deliberately reduced to the free-standing lights.
    expect(Object.keys(layout)).toEqual(['floodlights'])
    expect('boxes' in (layout as unknown as Record<string, unknown>)).toBe(false)
    expect(layout.floodlights).toHaveLength(palette.venue === 'outdoor' ? 4 : 0)
    for (const light of layout.floodlights) {
      expect(light.id).toMatch(/^floodlight-/)
      expect(light.head.size.every((value) => value > 0)).toBe(true)
    }
  })

  it('no longer exports seating, advertising board or bowl geometry builders', () => {
    const exported = stadiumLayout as unknown as Record<string, unknown>
    for (const legacy of [
      'buildStadiumSeats',
      'buildStadiumBoards',
      'STADIUM_SEAT_SIZE',
      'STADIUM_BOARD_SIZE',
      'STADIUM_SEAT_ROWS',
    ]) {
      expect(legacy in exported, `${legacy} must stay removed`).toBe(false)
    }
  })

  it.each(['11-a-side', '7-a-side'] as const)('%s: every floodlight pole and head stays far outside the pitch and run-off', (format) => {
    const plan = planFor(format)
    const layout = buildStadiumStructureLayout(plan, false)
    expect(layout.floodlights).toHaveLength(4)
    for (const light of layout.floodlights) {
      const [x, , z] = light.position
      const radius = light.pole.bottomRadius
      expectOutsidePitch(format, plan, `${light.id}-pole`, {
        min: [x - radius, 0, z - radius],
        max: [x + radius, light.pole.height, z + radius],
      })
      const headX = x + light.head.position[0]
      const headZ = z + light.head.position[2]
      expectOutsidePitch(format, plan, `${light.id}-head`, {
        min: [headX - light.head.size[0] / 2, 0, headZ - light.head.size[2] / 2],
        max: [headX + light.head.size[0] / 2, light.pole.height, headZ + light.head.size[2] / 2],
      })
    }
  })

  it('futsal court is fully open: no roof truss, wall or stand geometry remains', () => {
    const plan = planFor('5-a-side')
    const palette = getScenePalette('5-a-side')
    expect(palette.venue).toBe('indoor')

    const layout = buildStadiumStructureLayout(plan, true)
    expect(layout.floodlights).toHaveLength(0)
    expect(Object.keys(layout)).toEqual(['floodlights'])

    // Nothing in the layout footprint can sit above the court.
    const footprints = layout.floodlights.map((light) => stadiumBoxBounds({
      position: light.position,
      size: [light.pole.bottomRadius * 2, light.pole.height, light.pole.bottomRadius * 2],
    }))
    for (const bounds of footprints) {
      expectOutsidePitch('5-a-side', plan, 'futsal-light-footprint', bounds)
    }
  })

  it('measures free-standing light footprints without rotating them over the pitch', () => {
    const bounds = stadiumBoxBounds({ position: [45, 2, -40], size: [4, 4, 2] })
    expect(bounds.min).toEqual([43, 0, -41])
    expect(bounds.max).toEqual([47, 4, -39])

    const rotated = stadiumBoxBounds({ position: [45, 2, -40], size: [4, 4, 2], rotationY: Math.PI / 2 })
    expect(rotated.min).toEqual([44, 0, -42])
    expect(rotated.max).toEqual([46, 4, -38])
  })
})
