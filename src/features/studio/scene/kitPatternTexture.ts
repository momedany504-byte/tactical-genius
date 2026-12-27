import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
} from 'three'
import type { Texture } from 'three'
import type { KitPatternId } from '@/domain'

/**
 * Procedural kit pattern textures for 3D jerseys and flat disc tokens.
 *
 * Patterns are painted on a 2D canvas in normalised [0,1]² space so the same
 * pure painter works for a wrapped jersey (u around the torso, v up the chest)
 * and for the planar top face of a disc token. Textures are cached by
 * layout + pattern + colours, so every token wearing the same kit shares one
 * GPU texture.
 */

export type KitPatternLayout = 'jersey' | 'disc'

export interface KitPatternColors {
  /** Base shirt colour. */
  shirt: string
  /** Pattern accent colour. */
  accent: string
  pattern: KitPatternId
}

export interface DiscTokenTextureColors extends KitPatternColors {
  /** Shirt number printed in the centre of the marker. */
  number: string
  /** High-contrast ink chosen from the shirt colour. */
  textColor: string
}

/** Minimal 2D context surface required by the painter (keeps it testable outside the DOM). */
export interface KitPatternContext {
  fillStyle: CanvasRenderingContext2D['fillStyle']
  fillRect(x: number, y: number, w: number, h: number): void
}

export const KIT_PATTERN_TEXTURE_SIZE = 256

/** Stable cache key for a kit pattern texture. */
export function kitPatternTextureKey(colors: KitPatternColors, layout: KitPatternLayout): string {
  return `${layout}|${colors.pattern}|${colors.shirt.toLowerCase()}|${colors.accent.toLowerCase()}`
}

export function discTokenTextureKey(colors: DiscTokenTextureColors): string {
  return `disc-token|${colors.pattern}|${colors.shirt.toLowerCase()}|${colors.accent.toLowerCase()}|${colors.number}|${colors.textColor.toLowerCase()}`
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** Paints the kit pattern into a `size × size` square using the normalised layout. */
export function paintKitPattern(
  ctx: KitPatternContext,
  size: number,
  colors: KitPatternColors,
  layout: KitPatternLayout,
): void {
  const { shirt, accent, pattern } = colors
  const fill = (color: string, x0: number, y0: number, x1: number, y1: number) => {
    const left = clamp01(Math.min(x0, x1))
    const right = clamp01(Math.max(x0, x1))
    const top = clamp01(Math.min(y0, y1))
    const bottom = clamp01(Math.max(y0, y1))
    if (right - left <= 0 || bottom - top <= 0) return
    ctx.fillStyle = color
    ctx.fillRect(
      Math.round(left * size),
      Math.round(top * size),
      Math.max(1, Math.round((right - left) * size)),
      Math.max(1, Math.round((bottom - top) * size)),
    )
  }

  // Base shirt colour everywhere.
  fill(shirt, 0, 0, 1, 1)

  switch (pattern) {
    case 'solid':
      return
    case 'vertical-stripes': {
      const stripes = 7
      for (let index = 0; index < stripes; index += 2) {
        fill(accent, index / stripes, 0, (index + 1) / stripes, 1)
      }
      return
    }
    case 'horizontal-hoops': {
      const hoops = 7
      for (let index = 0; index < hoops; index += 2) {
        fill(accent, 0, index / hoops, 1, (index + 1) / hoops)
      }
      return
    }
    case 'halves': {
      fill(accent, 0.5, 0, 1, 1)
      return
    }
    case 'diagonal-sash': {
      // A sash rising from bottom-left to top-right, wrapped around the torso.
      const rows = 96
      const halfWidth = 0.15
      for (let row = 0; row < rows; row += 1) {
        const y = (row + 0.5) / rows
        const center = 0.5 - (y - 0.5) * 0.8
        fill(accent, center - halfWidth, row / rows, center + halfWidth, (row + 1) / rows)
      }
      return
    }
    case 'contrast-sleeves': {
      if (layout === 'disc') {
        // Sleeves become an accent outer rim on the flat disc token.
        const rim = 0.12
        fill(accent, 0, 0, 1, rim)
        fill(accent, 0, 1 - rim, 1, 1)
        fill(accent, 0, 0, rim, 1)
        fill(accent, 1 - rim, 0, 1, 1)
      } else {
        // Accent shoulder yoke and cuffs; the sleeves/arms are painted accent on the figure mesh.
        fill(accent, 0, 0, 1, 0.16)
        fill(accent, 0, 0.9, 1, 1)
      }
      return
    }
    case 'chevron': {
      // V-shaped bands centred on the chest (x = 0.5); bands bend upward toward the sides.
      const columns = 128
      const rows = 160
      const bandPeriod = 0.5
      const bandWidth = 0.22
      for (let column = 0; column < columns; column += 1) {
        const x = (column + 0.5) / columns
        const shift = Math.abs(x - 0.5) * 0.85
        const phaseStart = (((shift % bandPeriod) + bandPeriod) % bandPeriod)
        let start = -phaseStart
        while (start < 1) {
          const from = Math.max(0, start)
          const to = Math.min(1, start + bandWidth)
          if (to > from) fill(accent, column / columns, from, (column + 1) / columns, to)
          start += bandPeriod
        }
      }
      void rows
      return
    }
    case 'checkered': {
      const columns = 8
      const rows = 6
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          if ((row + column) % 2 === 1) {
            fill(accent, column / columns, row / rows, (column + 1) / columns, (row + 1) / rows)
          }
        }
      }
      return
    }
  }
}

const textureCache = new Map<string, Texture>()
const discTokenCache = new Map<string, Texture>()

/** Returns a cached procedural pattern texture, or null when no 2D canvas is available. */
export function getKitPatternTexture(colors: KitPatternColors, layout: KitPatternLayout): Texture | null {
  const key = kitPatternTextureKey(colors, layout)
  const cached = textureCache.get(key)
  if (cached) return cached
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = KIT_PATTERN_TEXTURE_SIZE
  canvas.height = KIT_PATTERN_TEXTURE_SIZE
  const context = canvas.getContext('2d')
  if (!context) return null
  paintKitPattern(context, KIT_PATTERN_TEXTURE_SIZE, colors, layout)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = ClampToEdgeWrapping
  texture.wrapT = ClampToEdgeWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  textureCache.set(key, texture)
  return texture
}

/** Paints a complete flat disc token: kit pattern, outer rim and a large shirt number. */
export function paintDiscToken(
  ctx: CanvasRenderingContext2D,
  size: number,
  colors: DiscTokenTextureColors,
): void {
  const centre = size / 2
  const radius = size * 0.49
  ctx.save()
  ctx.beginPath()
  ctx.arc(centre, centre, radius, 0, Math.PI * 2)
  ctx.clip()
  paintKitPattern(ctx, size, colors, 'disc')
  // A subtle woven-token sheen keeps the flat marker readable at broadcast distance.
  const sheen = ctx.createRadialGradient(centre, centre, radius * 0.16, centre, centre, radius)
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)')
  sheen.addColorStop(0.7, 'rgba(255,255,255,0)')
  sheen.addColorStop(1, 'rgba(0,0,0,0.22)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, size, size)
  ctx.restore()

  ctx.save()
  ctx.strokeStyle = colors.textColor
  ctx.globalAlpha = 0.72
  ctx.lineWidth = size * 0.025
  ctx.beginPath()
  ctx.arc(centre, centre, radius - size * 0.035, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalAlpha = 1
  const fontSize = fontForShirtNumber(colors.number) * size * 0.5
  ctx.font = `900 ${fontSize}px "Manrope", "Noto Sans Arabic", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(0,0,0,0.26)'
  ctx.lineWidth = size * 0.028
  ctx.strokeText(colors.number, centre, centre + size * 0.018, radius * 1.5)
  ctx.fillStyle = colors.textColor
  ctx.fillText(colors.number, centre, centre + size * 0.018, radius * 1.5)
  ctx.restore()
}

function fontForShirtNumber(number: string): number {
  return Math.max(0.64, Math.min(0.92, 1.36 - Math.max(0, number.length - 1) * 0.2))
}

/** Returns a cached full disc-token texture, or null when no 2D canvas is available. */
export function getDiscTokenTexture(colors: DiscTokenTextureColors): Texture | null {
  const key = discTokenTextureKey(colors)
  const cached = discTokenCache.get(key)
  if (cached) return cached
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = KIT_PATTERN_TEXTURE_SIZE
  canvas.height = KIT_PATTERN_TEXTURE_SIZE
  const context = canvas.getContext('2d')
  if (!context) return null
  paintDiscToken(context, KIT_PATTERN_TEXTURE_SIZE, colors)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = ClampToEdgeWrapping
  texture.wrapT = ClampToEdgeWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  discTokenCache.set(key, texture)
  return texture
}

/** Number of cached pattern textures (diagnostics and tests). */
export function kitPatternTextureCacheSize(): number {
  return textureCache.size + discTokenCache.size
}

/** Disposes and clears every cached pattern texture. */
export function clearKitPatternTextureCache(): void {
  for (const texture of textureCache.values()) texture.dispose()
  textureCache.clear()
  for (const texture of discTokenCache.values()) texture.dispose()
  discTokenCache.clear()
}
