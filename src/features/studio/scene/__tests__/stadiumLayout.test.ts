import { describe, expect, it } from 'vitest'
import { MATCH_FORMAT_IDS, buildPitchPlan, createPitchConfiguration } from '@/domain'
import type { MatchFormatId, PitchPlan } from '@/domain'
import { getScenePalette } from '../scenePalette'
import {
  STADIUM_BOARD_SIZE,
  STADIUM_SEAT_SIZE,
  buildStadiumBoards,
  buildStadiumSeats,
  buildStadiumStructureLayout,
  stadiumBoxBounds,
} from '../stadiumLayout'
import type { StadiumBounds } from '../stadiumLayout'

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

describe('stadium silhouettes stay outside every pitch format', () => {
  it.each(MATCH_FORMAT_IDS)('%s: stands, rails, bowl, roof and floodlights never cross the pitch', (format) => {
    const plan = planFor(format)
    const palette = getScenePalette(format)
    const indoor = palette.venue === 'indoor'
    const layout = buildStadiumStructureLayout(plan, indoor)
    expect(layout.boxes.length).toBeGreaterThan(0)
    for (const box of layout.boxes) expectOutsidePitch(format, plan, box.id, stadiumBoxBounds(box))

    const seats = buildStadiumSeats(plan, palette.seatColors)
    const boards = buildStadiumBoards(plan, palette.boardColors)
    expect(seats.length).toBeGreaterThan(0)
    expect(boards.length).toBeGreaterThan(0)
    for (const [index, seat] of seats.entries()) {
      expectOutsidePitch(format, plan, `seat-${index}`, stadiumBoxBounds({
        position: seat.position,
        size: STADIUM_SEAT_SIZE,
        rotationY: seat.rotation,
      }))
    }
    for (const [index, board] of boards.entries()) {
      expectOutsidePitch(format, plan, `board-${index}`, stadiumBoxBounds({
        position: board.position,
        size: STADIUM_BOARD_SIZE,
        rotationY: board.rotation,
      }))
    }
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

  it('places all four futsal roof trusses at the hall perimeter, never over the court', () => {
    const plan = planFor('5-a-side')
    const layout = buildStadiumStructureLayout(plan, true)
    const trusses = layout.boxes.filter((box) => box.id.startsWith('truss-'))
    expect(trusses).toHaveLength(4)
    for (const truss of trusses) {
      const bounds = stadiumBoxBounds(truss)
      const halfLength = plan.dimensions.length / 2
      const halfWidth = plan.dimensions.width / 2
      expect(bounds.max[0] < -halfLength || bounds.min[0] > halfLength
        || bounds.max[2] < -halfWidth || bounds.min[2] > halfWidth).toBe(true)
    }
    // No truss centre sits above the playing rectangle on both axes.
    expect(trusses.every((truss) => Math.abs(truss.position[0]) > plan.dimensions.length / 2
      || Math.abs(truss.position[2]) > plan.dimensions.width / 2)).toBe(true)
  })
})
