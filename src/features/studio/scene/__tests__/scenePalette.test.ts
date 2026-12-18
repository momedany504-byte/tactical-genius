import { describe, expect, it } from 'vitest'
import { MATCH_FORMAT_IDS } from '@/domain'
import { FIELD_BAND_COUNTS, SCENE_PALETTES, buildFieldBands, getScenePalette } from '../scenePalette'

describe('scene palettes', () => {
  it('defines a distinct environment for every format', () => {
    for (const format of MATCH_FORMAT_IDS) {
      const palette = getScenePalette(format)
      expect(palette.background).toMatch(/^#[0-9a-f]{6}$/i)
      expect(palette.fieldBands).toHaveLength(2)
      expect(palette.fieldBands[0]).not.toBe(palette.fieldBands[1])
      expect(palette.fogNear).toBeLessThan(palette.fogFar)
      expect(FIELD_BAND_COUNTS[format]).toBeGreaterThan(0)
    }
    // Outdoor formats share the grass convention but use different turf tones.
    expect(SCENE_PALETTES['11-a-side'].venue).toBe('outdoor')
    expect(SCENE_PALETTES['7-a-side'].venue).toBe('outdoor')
    expect(SCENE_PALETTES['11-a-side'].fieldBands).not.toEqual(
      SCENE_PALETTES['7-a-side'].fieldBands,
    )
    // Futsal is an indoor timber court, not a green pitch.
    expect(SCENE_PALETTES['5-a-side'].venue).toBe('indoor')
    expect(SCENE_PALETTES['5-a-side'].fieldBands).toEqual(['#b47f45', '#bd8a50'])
  })

  it('builds the requested number of alternating bands covering the full length', () => {
    const bands = buildFieldBands('7-a-side', 54.86)
    expect(bands).toHaveLength(FIELD_BAND_COUNTS['7-a-side'])
    expect(bands[0]?.startX).toBe(0)
    expect(bands.at(-1)?.endX).toBeCloseTo(54.86, 10)
    expect(new Set(bands.map((band) => band.color)).size).toBe(2)
  })
})
