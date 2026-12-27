import { describe, expect, it } from 'vitest'
import { CAMERA_PRESET_IDS, CAMERA_PRESETS } from '@/config/studio'
import type { CameraPresetId } from '@/config/studio'
import { PITCH_RUN_OFF } from '@/domain'
import { createPitchConfiguration } from '@/domain'
import type { MatchFormatId } from '@/domain'
import { computeCameraPose, getCameraBasis, projectPointToNdc } from '../cameraPoses'
import type { Vec3 } from '../cameraPoses'

const FORMATS: readonly MatchFormatId[] = ['11-a-side', '7-a-side', '5-a-side']
const ASPECTS = [1.78, 1.3, 0.8, 0.5]
const FULL_PITCH_PRESETS: readonly CameraPresetId[] = ['broadcast', 'tactical', 'touchline', 'end-to-end']
const HALF_PRESETS: readonly CameraPresetId[] = ['attacking-half', 'defending-half']

describe('camera preset metadata', () => {
  it('exposes the full-pitch and half-pitch presets with unique ids and labels', () => {
    expect(CAMERA_PRESET_IDS).toEqual(['broadcast', 'tactical', 'touchline', 'end-to-end', 'attacking-half', 'defending-half'])
    expect(CAMERA_PRESETS).toHaveLength(6)
    expect(new Set(CAMERA_PRESETS.map((preset) => preset.label)).size).toBe(6)
    expect(CAMERA_PRESETS.every((preset) => preset.description.length > 10)).toBe(true)
    expect(CAMERA_PRESETS.filter((preset) => preset.half === 'attacking').map((preset) => preset.id)).toEqual(['attacking-half'])
    expect(CAMERA_PRESETS.filter((preset) => preset.half === 'defending').map((preset) => preset.id)).toEqual(['defending-half'])
  })
})

describe('camera pose framing', () => {
  it.each(FULL_PITCH_PRESETS)('frames the whole apron for every format and aspect ratio (%s)', (preset) => {
    for (const format of FORMATS) {
      const config = createPitchConfiguration(format)
      const runOff = PITCH_RUN_OFF[format]
      const halfX = config.dimensions.length / 2 + runOff
      const halfZ = config.dimensions.width / 2 + runOff
      for (const aspect of ASPECTS) {
        const pose = computeCameraPose(preset, config.dimensions, runOff, aspect, {
          height: config.markings.goal.height,
        })
        expect(pose.target).toEqual([0, 0, 0])
        expect(pose.position.every((value) => Number.isFinite(value))).toBe(true)
        const distance = Math.hypot(...pose.position)
        expect(distance).toBeGreaterThan(halfX)

        for (const level of [0, config.markings.goal.height]) {
          for (const signX of [-1, 1]) {
            for (const signZ of [-1, 1]) {
              const corner: Vec3 = [signX * halfX, level, signZ * halfZ]
              const projected = projectPointToNdc(corner, preset, pose, aspect)
              expect(projected.depth).toBeGreaterThan(0)
              expect(Math.abs(projected.x)).toBeLessThanOrEqual(0.951)
              expect(Math.abs(projected.y)).toBeLessThanOrEqual(0.951)
            }
          }
        }
      }
    }
  })

  it('is deterministic and independent of the previous pose', () => {
    const dimensions = { length: 105, width: 68 }
    const first = computeCameraPose('broadcast', dimensions, 3, 1.6)
    const second = computeCameraPose('broadcast', dimensions, 3, 1.6)
    expect(first).toEqual(second)
  })

  it('moves closer for smaller pitches', () => {
    const eleven = createPitchConfiguration('11-a-side')
    const seven = createPitchConfiguration('7-a-side')
    const futsal = createPitchConfiguration('5-a-side')
    const distance = (format: MatchFormatId) => {
      const config = format === '11-a-side' ? eleven : format === '7-a-side' ? seven : futsal
      const pose = computeCameraPose('broadcast', config.dimensions, PITCH_RUN_OFF[format], 1.6)
      return Math.hypot(...pose.position)
    }
    expect(distance('11-a-side')).toBeGreaterThan(distance('7-a-side'))
    expect(distance('7-a-side')).toBeGreaterThan(distance('5-a-side'))
  })

  it('gives each preset a distinct direction', () => {
    const dimensions = { length: 105, width: 68 }
    const poses = Object.fromEntries(
      FULL_PITCH_PRESETS.map((preset) => [preset, computeCameraPose(preset, dimensions, 3, 1.6)]),
    ) as Record<CameraPresetId, ReturnType<typeof computeCameraPose>>
    const unit = (preset: CameraPresetId) => {
      const pose = poses[preset]
      const length = Math.hypot(...pose.position)
      return pose.position.map((value) => value / length) as [number, number, number]
    }
    const directions = FULL_PITCH_PRESETS.map(unit)
    for (let i = 0; i < directions.length; i += 1) {
      for (let j = i + 1; j < directions.length; j += 1) {
        const a = directions[i]
        const b = directions[j]
        if (!a || !b) throw new Error('missing direction')
        const alignment = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
        expect(alignment).toBeLessThan(0.995)
      }
    }
  })

  it('places each preset in its intended part of the ground', () => {
    const dimensions = { length: 105, width: 68 }
    const broadcast = computeCameraPose('broadcast', dimensions, 3, 1.6)
    const tactical = computeCameraPose('tactical', dimensions, 3, 1.6)
    const touchline = computeCameraPose('touchline', dimensions, 3, 1.6)
    const endToEnd = computeCameraPose('end-to-end', dimensions, 3, 1.6)

    // Broadcast: elevated on the main touchline side (+z), centred on the pitch.
    expect(broadcast.position[2]).toBeGreaterThan(40)
    expect(broadcast.position[1]).toBeGreaterThan(30)
    expect(Math.abs(broadcast.position[0])).toBeLessThan(0.001)

    // Tactical: near vertical, high above the centre.
    const tacticalLength = Math.hypot(...tactical.position)
    expect(tactical.position[1] / tacticalLength).toBeGreaterThan(0.98)
    expect(tactical.position[1]).toBeGreaterThan(broadcast.position[1])

    // Low touchline: closest to the ground of the side-on views.
    expect(touchline.position[2]).toBeGreaterThan(40)
    expect(touchline.position[1]).toBeLessThan(broadcast.position[1] * 0.5)
    expect(touchline.position[1]).toBeLessThan(tactical.position[1] * 0.5)

    // End-to-end: behind the left goal (−x), elevated slightly to the main-stand side.
    expect(endToEnd.position[0]).toBeLessThan(-40)
    expect(endToEnd.position[1]).toBeGreaterThan(10)
    expect(endToEnd.position[2]).toBeGreaterThan(0)
  })

  it('keeps the pitch length horizontal in top-down view', () => {
    const basis = getCameraBasis('tactical')
    // World +x must map to camera right (NDC x increases) and world +z to camera down.
    expect(basis.right[0]).toBeCloseTo(1, 3)
    expect(basis.up[2]).toBeLessThan(-0.9)
  })

  it('handles degenerate aspect ratios safely', () => {
    const pose = computeCameraPose('broadcast', { length: 105, width: 68 }, 3, 0)
    expect(pose.position.every((value) => Number.isFinite(value))).toBe(true)
    const wide = computeCameraPose('broadcast', { length: 105, width: 68 }, 3, 0)
    const capped = computeCameraPose('broadcast', { length: 105, width: 68 }, 3, 1.6)
    expect(wide).toEqual(capped)
  })

  it.each(HALF_PRESETS)('tightly frames only the requested half on desktop and portrait mobile (%s)', (preset) => {
    for (const format of FORMATS) {
      const config = createPitchConfiguration(format)
      const runOff = PITCH_RUN_OFF[format]
      for (const aspect of ASPECTS) {
        const full = computeCameraPose('broadcast', config.dimensions, runOff, aspect)
        const pose = computeCameraPose(preset, config.dimensions, runOff, aspect, {
          height: config.markings.goal.height,
        })
        const attacking = preset === 'attacking-half'
        const expectedTarget = (attacking ? 1 : -1) * config.dimensions.length / 4
        expect(pose.target).toEqual([expectedTarget, 0, 0])
        // Position stays on the same viewing ray from the new target.
        expect(pose.position[0] - pose.target[0]).toBeCloseTo(0, 6)
        // A half-pitch view is materially closer than the full broadcast view.
        const reach = Math.hypot(pose.position[0] - pose.target[0], pose.position[1], pose.position[2])
        expect(reach).toBeLessThan(Math.hypot(...full.position) * 0.8)

        const halfLength = config.dimensions.length / 4 + runOff
        const halfWidth = config.dimensions.width / 2 + runOff
        for (const level of [0, config.markings.goal.height]) {
          for (const signX of [-1, 1]) {
            for (const signZ of [-1, 1]) {
              const corner: Vec3 = [expectedTarget + signX * halfLength, level, signZ * halfWidth]
              const projected = projectPointToNdc(corner, preset, pose, aspect)
              expect(projected.depth).toBeGreaterThan(0)
              expect(Math.abs(projected.x)).toBeLessThanOrEqual(0.951)
              expect(Math.abs(projected.y)).toBeLessThanOrEqual(0.951)
            }
          }
        }
      }
    }
  })

  it('flips the half-pitch target with the active team attacking direction', () => {
    const dimensions = { length: 105, width: 68 }
    const homeAttack = computeCameraPose('attacking-half', dimensions, 5, 1.6)
    const awayAttack = computeCameraPose('attacking-half', dimensions, 5, 1.6, { attackingDirection: -1 })
    expect(homeAttack.target[0]).toBeGreaterThan(0)
    expect(awayAttack.target[0]).toBeLessThan(0)
    expect(Math.abs(homeAttack.target[0] + awayAttack.target[0])).toBeLessThan(1e-9)
    const homeDefend = computeCameraPose('defending-half', dimensions, 5, 1.6)
    const awayDefend = computeCameraPose('defending-half', dimensions, 5, 1.6, { attackingDirection: -1 })
    expect(homeDefend.target[0]).toBeLessThan(0)
    expect(awayDefend.target[0]).toBeGreaterThan(0)
    expect(awayDefend.target[0]).toBeCloseTo(homeAttack.target[0], 9)
  })
})
