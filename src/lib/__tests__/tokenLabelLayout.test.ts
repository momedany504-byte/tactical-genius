import { describe, expect, it } from 'vitest'
import type { CameraPresetId } from '@/config/studio'
import { MATCH_FORMAT_IDS, createPitchConfiguration } from '@/domain'
import type { MatchFormatId } from '@/domain'
import { computeCameraPose, projectPointToNdc } from '@/features/studio/scene/cameraPoses'
import type { CameraPose } from '@/features/studio/scene/cameraPoses'
import {
  TOKEN_LABEL_ELEVATION_LIFT,
  TOKEN_LABEL_GAP_PX,
  computeTokenLabelPlacement,
  labelRectFromAnchor,
  projectTokenLabelBounds,
  tokenLabelScale,
} from '../tokenLabelLayout'
import type { TokenLabelPlacementOptions, TokenLabelProjector } from '../tokenLabelLayout'

const VIEWPORT = { width: 1280, height: 800 }
const ASPECT = VIEWPORT.width / VIEWPORT.height
const CHIP = { width: 92, height: 13 }
const TOKEN = { height: 2.05, radius: 0.45 }
// Full-pitch presets only: these cases sample points around the centre of the pitch.
const PRESETS: readonly CameraPresetId[] = ['broadcast', 'tactical', 'touchline', 'end-to-end']

function projectorFor(format: MatchFormatId, preset: CameraPresetId, zoom = 1): TokenLabelProjector {
  const dimensions = createPitchConfiguration(format).dimensions
  const base = computeCameraPose(preset, dimensions, 12, ASPECT, { height: 4.2 })
  const pose: CameraPose = {
    position: [base.position[0] * zoom, base.position[1] * zoom, base.position[2] * zoom],
    target: [0, 0, 0],
  }
  return (x, y, z) => {
    const ndc = projectPointToNdc([x, y, z], preset, pose, ASPECT)
    if (ndc.depth <= 0.5) return null
    if (ndc.x < -1.5 || ndc.x > 1.5 || ndc.y < -1.5 || ndc.y > 1.5) return null
    return {
      x: ((ndc.x + 1) * VIEWPORT.width) / 2,
      y: ((1 - ndc.y) * VIEWPORT.height) / 2,
    }
  }
}

function options(format: MatchFormatId, overrides: Partial<TokenLabelPlacementOptions> = {}): TokenLabelPlacementOptions {
  return { compact: format === '11-a-side', viewport: VIEWPORT, ...overrides }
}

describe('player label anchoring above the projected 3D token silhouette', () => {
  it.each(MATCH_FORMAT_IDS)('places chips above the projected head/body silhouette at every preset and corner (%s)', (format) => {
    const dimensions = createPitchConfiguration(format).dimensions
    const length = dimensions.length
    const width = dimensions.width
    const samplePoints = [
      { x: 0, z: 0 },
      { x: 0, z: width * 0.28 },
      { x: length * 0.3, z: -width * 0.22 },
      { x: -length * 0.34, z: width * 0.16 },
    ]
    for (const preset of PRESETS) {
      const project = projectorFor(format, preset)
      for (const point of samplePoints) {
        const bounds = projectTokenLabelBounds({ ...point, ...TOKEN }, project, VIEWPORT)
        expect(bounds, `${format} ${preset} ${JSON.stringify(point)}`).not.toBeNull()
        if (!bounds) continue
        const placement = computeTokenLabelPlacement(bounds, options(format))
        expect(placement.visible).toBe(true)
        expect(placement.anchorX).toBeCloseTo((bounds.left + bounds.right) / 2, 8)
        // Anchor is the projected silhouette top minus the pixel gap, not the body centre.
        expect(placement.anchorY).toBeCloseTo(bounds.top - TOKEN_LABEL_GAP_PX, 8)
        const bodyCentre = project(point.x, TOKEN.height / 2, point.z)
        expect(bodyCentre).not.toBeNull()
        if (bodyCentre) expect(placement.anchorY).toBeLessThan(bodyCentre.y - 2)

        const chip = labelRectFromAnchor(
          { x: placement.anchorX, y: placement.anchorY },
          CHIP,
          placement.scale,
        )
        // The whole chip clears the projected 3D bounding box by at least the gap.
        expect(chip.top + chip.height).toBeCloseTo(bounds.top - TOKEN_LABEL_GAP_PX, 8)
        expect(chip.top + chip.height).toBeLessThanOrEqual(bounds.top - TOKEN_LABEL_GAP_PX + 1e-6)
        expect(chip.height).toBeCloseTo(CHIP.height * placement.scale, 8)
        // Shifted upward relative to the 3D model from the old body-centre anchor.
        expect(chip.top + chip.height).toBeLessThan(bodyCentre?.y ?? Infinity)
      }
    }
  })

  it('clears the model at top-down and angled zoom levels without clipping off the pitch bounds', () => {
    const format: MatchFormatId = '11-a-side'
    for (const preset of ['broadcast', 'tactical', 'touchline', 'end-to-end'] as const) {
      for (const zoom of [0.7, 1, 1.8]) {
        const bounds = projectTokenLabelBounds({ x: 0, z: 0, ...TOKEN }, projectorFor(format, preset, zoom), VIEWPORT)
        expect(bounds, `${preset} zoom ${zoom}`).not.toBeNull()
        if (!bounds) continue
        const placement = computeTokenLabelPlacement(bounds, options(format))
        const chip = labelRectFromAnchor({ x: placement.anchorX, y: placement.anchorY }, CHIP, placement.scale)
        expect(chip.top + chip.height).toBeLessThanOrEqual(bounds.top - TOKEN_LABEL_GAP_PX + 1e-6)
        expect(placement.scale).toBeGreaterThanOrEqual(0.84)
        expect(placement.scale).toBeLessThanOrEqual(1)
      }
    }
  })

  it('lifts selected/hovered chips and scales down zoomed-out or crowded 11-a-side labels', () => {
    const format: MatchFormatId = '11-a-side'
    const project = projectorFor(format, 'broadcast')
    const base = projectTokenLabelBounds({ x: 0, z: 0, ...TOKEN }, project, VIEWPORT)!
    const normal = computeTokenLabelPlacement(base, options(format))
    const raisedBounds = projectTokenLabelBounds(
      { x: 0, z: 0, ...TOKEN, height: TOKEN.height + TOKEN_LABEL_ELEVATION_LIFT },
      project,
      VIEWPORT,
    )!
    const lifted = computeTokenLabelPlacement(raisedBounds, options(format, { elevated: true }))
    expect(lifted.anchorY).toBeLessThan(normal.anchorY)
    expect(lifted.scale).toBeGreaterThanOrEqual(normal.scale)

    const close = projectTokenLabelBounds({ x: 0, z: 0, ...TOKEN }, projectorFor(format, 'broadcast', 0.55), VIEWPORT)
    const far = projectTokenLabelBounds({ x: 0, z: 0, ...TOKEN }, projectorFor(format, 'broadcast', 2.2), VIEWPORT)
    expect(close).not.toBeNull()
    expect(far).not.toBeNull()
    if (close && far) {
      const closeScale = tokenLabelScale(close, { compact: true })
      const farScale = tokenLabelScale(far, { compact: true })
      expect(farScale).toBeLessThanOrEqual(closeScale)
    }

    const futsalBounds = projectTokenLabelBounds(
      { x: 0, z: 0, ...TOKEN },
      projectorFor('5-a-side', 'broadcast'),
      VIEWPORT,
    )!
    const futsal = computeTokenLabelPlacement(futsalBounds, options('5-a-side'))
    expect(futsal.scale).toBeGreaterThan(normal.scale)
    expect(normal.scale).toBeGreaterThanOrEqual(0.84)

    // Pure synthetic zoom check: smaller silhouette => smaller scale, clamped at the compact floor.
    const tiny = { left: 0, right: 12, top: 100, bottom: 112, centerX: 6, projectedRadiusPx: 6 }
    const huge = { left: 0, right: 120, top: 100, bottom: 120, centerX: 60, projectedRadiusPx: 60 }
    expect(tokenLabelScale(tiny, { compact: true })).toBeCloseTo(0.84, 8)
    expect(tokenLabelScale(tiny, { compact: false })).toBeCloseTo(0.9, 8)
    expect(tokenLabelScale(huge, { compact: true })).toBe(1)
  })

  it('returns null behind the camera and hides labels that leave the viewport', () => {
    expect(projectTokenLabelBounds({ x: 0, z: 0, ...TOKEN }, () => null, VIEWPORT)).toBeNull()
    const bounds = { left: 2000, right: 2010, top: 300, bottom: 316, centerX: 2005, projectedRadiusPx: 8 }
    expect(computeTokenLabelPlacement(bounds, { viewport: VIEWPORT }).visible).toBe(false)
    expect(computeTokenLabelPlacement({ ...bounds, left: 100, right: 112, centerX: 106 }, { viewport: VIEWPORT }).visible).toBe(true)
    expect(computeTokenLabelPlacement(bounds, { gapPx: 12 }).anchorY).toBe(300 - 12)
  })
})
