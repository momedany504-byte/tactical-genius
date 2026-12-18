import { describe, expect, it } from 'vitest'
import {
  CAMERA_PRESETS,
  CAMERA_PRESET_IDS,
  DEFAULT_CAMERA_PRESET,
  DEFAULT_DISPLAY_QUALITY,
  DISPLAY_QUALITY_OPTIONS,
  PITCH_STANDARD_OPTIONS,
  getCameraPreset,
  isCameraPresetId,
  isDisplayQuality,
} from '../studio'

describe('studio configuration', () => {
  it('exposes four camera presets with the default included', () => {
    expect(CAMERA_PRESET_IDS).toHaveLength(4)
    expect(CAMERA_PRESETS.map((preset) => preset.id)).toEqual([...CAMERA_PRESET_IDS])
    expect(isCameraPresetId(DEFAULT_CAMERA_PRESET)).toBe(true)
    expect(isCameraPresetId('tactical')).toBe(true)
    expect(isCameraPresetId('drone')).toBe(false)
    expect(isCameraPresetId(null)).toBe(false)
    expect(getCameraPreset('touchline').label).toBe('Low touchline')
  })

  it('throws for an unknown camera preset id', () => {
    // @ts-expect-error -- deliberately invalid at runtime
    expect(() => getCameraPreset('drone')).toThrow(/Unknown camera preset/)
  })

  it('validates display quality and lists both pitch standards', () => {
    expect(isDisplayQuality(DEFAULT_DISPLAY_QUALITY)).toBe(true)
    expect(isDisplayQuality('performance')).toBe(true)
    expect(isDisplayQuality('ultra')).toBe(false)
    expect(DISPLAY_QUALITY_OPTIONS.map((option) => option.id)).toEqual(['high', 'performance'])
    expect(PITCH_STANDARD_OPTIONS.map((option) => option.id)).toEqual(['official', 'training'])
  })
})
