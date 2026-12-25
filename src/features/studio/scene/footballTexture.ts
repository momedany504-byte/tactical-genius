import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three'

type Vec3 = readonly [number, number, number]

export type FootballPanelKind = 'pentagon' | 'hexagon'

export interface FootballPanel {
  kind: FootballPanelKind
  /** Unit direction of the panel centre on the ball. */
  normal: Vec3
}

export interface FootballPanelSample {
  panelIndex: number
  kind: FootballPanelKind
  /** 0 at the panel interior → 1 exactly on a seam. */
  seam: number
}

/** Angular thickness of the stitched seam band on the unit sphere (radians). */
export const FOOTBALL_SEAM_WIDTH = 0.03
/** Equirectangular texture width used for the classic ball (height is half). */
export const FOOTBALL_TEXTURE_WIDTH = 1024

function normalize([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z) || 1
  return [x / length, y / length, z / length]
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2

const RAW_VERTICES: readonly Vec3[] = [
  [0, 1, GOLDEN_RATIO],
  [0, -1, GOLDEN_RATIO],
  [0, 1, -GOLDEN_RATIO],
  [0, -1, -GOLDEN_RATIO],
  [1, GOLDEN_RATIO, 0],
  [1, -GOLDEN_RATIO, 0],
  [-1, GOLDEN_RATIO, 0],
  [-1, -GOLDEN_RATIO, 0],
  [GOLDEN_RATIO, 0, 1],
  [GOLDEN_RATIO, 0, -1],
  [-GOLDEN_RATIO, 0, 1],
  [-GOLDEN_RATIO, 0, -1],
]

/** The twelve icosahedron vertices: the centres of the black pentagon panels. */
export const FOOTBALL_VERTICES: readonly Vec3[] = RAW_VERTICES.map(normalize)

/**
 * Classic 32-panel football layout: the 12 icosahedron vertices become
 * pentagons and the 20 face centres become hexagons. Their spherical Voronoi
 * diagram is the truncated icosahedron used on a real football.
 */
export const FOOTBALL_PANELS: readonly FootballPanel[] = (() => {
  const panels: FootballPanel[] = FOOTBALL_VERTICES.map((normal) => ({
    kind: 'pentagon',
    normal,
  }))
  const adjacentDot = 1 / Math.sqrt(5)
  for (let i = 0; i < FOOTBALL_VERTICES.length; i += 1) {
    for (let j = i + 1; j < FOOTBALL_VERTICES.length; j += 1) {
      for (let k = j + 1; k < FOOTBALL_VERTICES.length; k += 1) {
        const a = FOOTBALL_VERTICES[i]!
        const b = FOOTBALL_VERTICES[j]!
        const c = FOOTBALL_VERTICES[k]!
        if (
          Math.abs(dot(a, b) - adjacentDot) < 1e-6 &&
          Math.abs(dot(a, c) - adjacentDot) < 1e-6 &&
          Math.abs(dot(b, c) - adjacentDot) < 1e-6
        ) {
          panels.push({
            kind: 'hexagon',
            normal: normalize([a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]),
          })
        }
      }
    }
  }
  return panels
})()

export const FOOTBALL_PENTAGON_COUNT = FOOTBALL_PANELS.filter(
  (panel) => panel.kind === 'pentagon',
).length
export const FOOTBALL_HEXAGON_COUNT = FOOTBALL_PANELS.length - FOOTBALL_PENTAGON_COUNT

/**
 * Samples the classic panel layout for one unit direction. Nearest and
 * second-nearest panel centres give both the panel colour and the distance to
 * the stitched boundary, with no dependency on a canvas (so it is testable in
 * Node and reusable if panels ever drive geometry instead of a texture).
 */
export function sampleFootballPanels(x: number, y: number, z: number): FootballPanelSample {
  const length = Math.hypot(x, y, z) || 1
  const dx = x / length
  const dy = y / length
  const dz = z / length
  let best = -Infinity
  let second = -Infinity
  let bestIndex = 0
  for (let index = 0; index < FOOTBALL_PANELS.length; index += 1) {
    const normal = FOOTBALL_PANELS[index]!.normal
    const value = dx * normal[0] + dy * normal[1] + dz * normal[2]
    if (value > best) {
      second = best
      best = value
      bestIndex = index
    } else if (value > second) {
      second = value
    }
  }
  const sinTheta = Math.sqrt(Math.max(0, 1 - best * best))
  // At a panel centre sinTheta → 0 while the second-nearest panel is far
  // away, so clamp the denominator instead of treating that as a seam.
  const angularGap = (best - second) / Math.max(sinTheta, 0.08)
  const seam = Math.min(1, Math.max(0, 1 - angularGap / FOOTBALL_SEAM_WIDTH))
  return { panelIndex: bestIndex, kind: FOOTBALL_PANELS[bestIndex]!.kind, seam }
}

function grainAt(x: number, y: number): number {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return value - Math.floor(value)
}

function configureTexture(
  texture: CanvasTexture,
  anisotropy: number,
  repeatHorizontally: boolean,
): CanvasTexture {
  texture.wrapS = repeatHorizontally ? RepeatWrapping : ClampToEdgeWrapping
  texture.wrapT = ClampToEdgeWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

function createContactShadowTexture(anisotropy: number): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const centre = size / 2
    const gradient = context.createRadialGradient(centre, centre, 0, centre, centre, centre)
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0.86)')
    gradient.addColorStop(0.3, 'rgba(0, 0, 0, 0.6)')
    gradient.addColorStop(0.58, 'rgba(0, 0, 0, 0.26)')
    gradient.addColorStop(0.82, 'rgba(0, 0, 0, 0.06)')
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  }
  return configureTexture(new CanvasTexture(canvas), anisotropy, false)
}

export interface FootballTextureSet {
  map: CanvasTexture
  bumpMap: CanvasTexture
  roughnessMap: CanvasTexture
  contactShadowMap: CanvasTexture
  dispose: () => void
}

/**
 * Builds the football's procedural textures on a canvas:
 * - albedo: off-white hexagons, charcoal pentagons and dark stitched seams
 * - bump: raised leather panels with recessed seam lines
 * - roughness: matte leather panels with rougher seams
 * - contact shadow: a filled radial gradient for the pitch beneath the ball
 *
 * Returns null outside the browser so callers can fall back to a plain ball.
 */
export function createFootballTextureSet({
  width = FOOTBALL_TEXTURE_WIDTH,
  anisotropy = 8,
}: { width?: number; anisotropy?: number } = {}): FootballTextureSet | null {
  if (typeof document === 'undefined') return null
  const mapWidth = Math.max(256, Math.round(width))
  const mapHeight = Math.round(mapWidth / 2)

  const mapCanvas = document.createElement('canvas')
  mapCanvas.width = mapWidth
  mapCanvas.height = mapHeight
  const mapContext = mapCanvas.getContext('2d')

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = mapWidth
  bumpCanvas.height = mapHeight
  const bumpContext = bumpCanvas.getContext('2d')

  const roughnessCanvas = document.createElement('canvas')
  roughnessCanvas.width = mapWidth
  roughnessCanvas.height = mapHeight
  const roughnessContext = roughnessCanvas.getContext('2d')

  if (!mapContext || !bumpContext || !roughnessContext) return null

  const mapImage = mapContext.createImageData(mapWidth, mapHeight)
  const bumpImage = bumpContext.createImageData(mapWidth, mapHeight)
  const roughnessImage = roughnessContext.createImageData(mapWidth, mapHeight)

  const writeLeatherPixel = (
    pixel: Uint8ClampedArray,
    offset: number,
    hexagon: boolean,
    seam: number,
    grain: number,
  ): void => {
    const grainDelta = (grain - 0.5) * 0.08
    if (hexagon) {
      const base = 0.9 + grainDelta
      pixel[offset] = Math.round(241 * base)
      pixel[offset + 1] = Math.round(239 * base)
      pixel[offset + 2] = Math.round(229 * base)
    } else {
      const base = 0.86 + grainDelta
      pixel[offset] = Math.round(30 * base)
      pixel[offset + 1] = Math.round(35 * base)
      pixel[offset + 2] = Math.round(39 * base)
    }
    const seamWeight = Math.min(1, Math.max(0, seam)) ** 2
    pixel[offset] = Math.round(pixel[offset]! * (1 - seamWeight) + 8 * seamWeight)
    pixel[offset + 1] = Math.round(pixel[offset + 1]! * (1 - seamWeight) + 10 * seamWeight)
    pixel[offset + 2] = Math.round(pixel[offset + 2]! * (1 - seamWeight) + 12 * seamWeight)
    pixel[offset + 3] = 255
  }

  for (let y = 0; y < mapHeight; y += 1) {
    const v = (y + 0.5) / mapHeight
    const theta = v * Math.PI
    const sinTheta = Math.max(1e-5, Math.sin(theta))
    const dy = Math.cos(theta)
    for (let x = 0; x < mapWidth; x += 1) {
      const phi = ((x + 0.5) / mapWidth) * Math.PI * 2
      const dx = sinTheta * Math.cos(phi)
      const dz = sinTheta * Math.sin(phi)
      const sample = sampleFootballPanels(dx, dy, dz)
      const offset = (y * mapWidth + x) * 4
      const hexagon = sample.kind === 'hexagon'

      const grain = grainAt(x, y)
      writeLeatherPixel(mapImage.data, offset, hexagon, sample.seam, grain)

      const relief =
        (hexagon ? 0.86 : 0.68) - sample.seam * 0.56 + (grain - 0.5) * 0.07
      const bump = Math.round(Math.min(1, Math.max(0, relief)) * 255)
      bumpImage.data[offset] = bump
      bumpImage.data[offset + 1] = bump
      bumpImage.data[offset + 2] = bump
      bumpImage.data[offset + 3] = 255

      const base = sample.kind === 'hexagon' ? 0.58 : 0.46
      const rough = base + (0.84 - base) * sample.seam + (grain - 0.5) * 0.05
      const value = Math.round(Math.min(1, Math.max(0.2, rough)) * 255)
      roughnessImage.data[offset] = value
      roughnessImage.data[offset + 1] = value
      roughnessImage.data[offset + 2] = value
      roughnessImage.data[offset + 3] = 255
    }
  }

  mapContext.putImageData(mapImage, 0, 0)
  bumpContext.putImageData(bumpImage, 0, 0)
  roughnessContext.putImageData(roughnessImage, 0, 0)

  const map = configureTexture(new CanvasTexture(mapCanvas), anisotropy, true)
  map.colorSpace = SRGBColorSpace
  map.name = 'football-albedo'
  const bumpMap = configureTexture(new CanvasTexture(bumpCanvas), anisotropy, true)
  bumpMap.name = 'football-bump'
  const roughnessMap = configureTexture(new CanvasTexture(roughnessCanvas), anisotropy, true)
  roughnessMap.name = 'football-roughness'
  const contactShadowMap = createContactShadowTexture(anisotropy)
  contactShadowMap.name = 'football-contact-shadow'

  return {
    map,
    bumpMap,
    roughnessMap,
    contactShadowMap,
    dispose: () => {
      map.dispose()
      bumpMap.dispose()
      roughnessMap.dispose()
      contactShadowMap.dispose()
    },
  }
}
