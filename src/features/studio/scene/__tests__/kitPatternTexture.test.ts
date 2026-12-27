import { describe, expect, it } from 'vitest'
import { KIT_PATTERN_IDS } from '@/domain'
import {
  KIT_PATTERN_TEXTURE_SIZE,
  clearKitPatternTextureCache,
  getKitPatternTexture,
  kitPatternTextureCacheSize,
  kitPatternTextureKey,
  paintKitPattern,
} from '../kitPatternTexture'
import type { KitPatternContext } from '../kitPatternTexture'

function fakeContext() {
  const paints: Array<{ color: string; x: number; y: number; width: number; height: number }> = []
  const context: KitPatternContext = {
    fillStyle: '#000000',
    fillRect(x, y, width, height) {
      paints.push({ color: String(context.fillStyle), x, y, width, height })
    },
  }
  return { context, paints }
}

describe('procedural kit pattern textures', () => {
  it('caches by layout, pattern and both colours', () => {
    const base = { shirt: '#123ABC', accent: '#FF00AA', pattern: 'diagonal-sash' as const }
    expect(kitPatternTextureKey(base, 'jersey')).not.toBe(kitPatternTextureKey(base, 'disc'))
    expect(kitPatternTextureKey(base, 'jersey')).not.toBe(kitPatternTextureKey({ ...base, accent: '#00FFAA' }, 'jersey'))
    expect(kitPatternTextureKey({ ...base, shirt: '#123abc' }, 'jersey')).toBe(kitPatternTextureKey(base, 'jersey'))
    expect(getKitPatternTexture(base, 'jersey')).toBeNull()
    expect(kitPatternTextureCacheSize()).toBe(0)
    clearKitPatternTextureCache()
  })

  it('paints every kit pattern inside the square at the requested resolution', () => {
    for (const pattern of KIT_PATTERN_IDS) {
      const { context, paints } = fakeContext()
      paintKitPattern(context, KIT_PATTERN_TEXTURE_SIZE, { shirt: '#0B1F16', accent: '#E8C468', pattern }, 'jersey')
      expect(paints.length, pattern).toBeGreaterThanOrEqual(pattern === 'solid' ? 1 : 2)
      expect(paints[0]).toEqual({ color: '#0B1F16', x: 0, y: 0, width: KIT_PATTERN_TEXTURE_SIZE, height: KIT_PATTERN_TEXTURE_SIZE })
      for (const paint of paints) {
        expect(paint.x).toBeGreaterThanOrEqual(0)
        expect(paint.y).toBeGreaterThanOrEqual(0)
        expect(paint.x + paint.width).toBeLessThanOrEqual(KIT_PATTERN_TEXTURE_SIZE)
        expect(paint.y + paint.height).toBeLessThanOrEqual(KIT_PATTERN_TEXTURE_SIZE)
      }
    }
  })

  it('uses an accent rim on discs and an accent yoke on jerseys for contrast sleeves', () => {
    const jersey = fakeContext()
    paintKitPattern(jersey.context, 256, { shirt: '#FFFFFF', accent: '#111111', pattern: 'contrast-sleeves' }, 'jersey')
    const disc = fakeContext()
    paintKitPattern(disc.context, 256, { shirt: '#FFFFFF', accent: '#111111', pattern: 'contrast-sleeves' }, 'disc')
    expect(jersey.paints.some((paint) => paint.width === 256 && paint.y === 0)).toBe(true)
    expect(disc.paints.some((paint) => paint.height === 256 && paint.x === 0)).toBe(true)
  })
})
