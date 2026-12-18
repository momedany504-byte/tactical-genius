import { describe, expect, it } from 'vitest'
import {
  createCaptainBandGeometry,
  createGroundRingGeometry,
  createPlayerFigureGeometry,
} from '../playerTokenGeometry3d'

describe('player token geometry', () => {
  it('builds a single vertex-coloured figure mesh around 2 m tall', () => {
    const geometry = createPlayerFigureGeometry('#2FBF7A', '#0B1F16')
    expect(geometry.getAttribute('position').count).toBeGreaterThan(100)
    expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox
    expect(box).not.toBeNull()
    expect(box!.min.y).toBeCloseTo(0, 1)
    expect(box!.max.y).toBeGreaterThan(1.95)
    expect(box!.max.y).toBeLessThan(2.15)
    expect(box!.max.x).toBeLessThan(1)
    expect(box!.min.x).toBeGreaterThan(-1)
    geometry.dispose()
  })

  it('uses different vertex colours for goalkeeper and outfield kits', () => {
    const outfield = createPlayerFigureGeometry('#E8EDEA', '#101614')
    const keeper = createPlayerFigureGeometry('#7C9CF5', '#101614')
    const outfieldColors = outfield.getAttribute('color')
    const keeperColors = keeper.getAttribute('color')
    let differs = false
    for (let index = 0; index < outfieldColors.count; index += 1) {
      if (outfieldColors.getX(index) !== keeperColors.getX(index)) {
        differs = true
        break
      }
    }
    expect(differs).toBe(true)
    outfield.dispose()
    keeper.dispose()
  })

  it('builds the captain band and ground rings with valid bounds', () => {
    const band = createCaptainBandGeometry()
    expect(band.getAttribute('position').count).toBeGreaterThan(0)
    band.dispose()
    const ring = createGroundRingGeometry(0.95, 1.15)
    ring.computeBoundingBox()
    expect(ring.boundingBox!.min.y).toBeCloseTo(0.035, 5)
    expect(ring.boundingBox!.max.x).toBeGreaterThan(1.1)
    ring.dispose()
  })
})
