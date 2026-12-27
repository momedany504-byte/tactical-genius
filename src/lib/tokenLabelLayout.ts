/**
 * Screen-space placement for the DOM player label chips floating over the 3D
 * studio and the exported simulation video.
 *
 * The anchor is the top of the player's projected 3D bounding box (not the
 * body centre). Chips are placed above that silhouette by a fixed pixel gap,
 * then scaled down gently when the token is zoomed out / crowded so dense
 * 11-a-side views keep labels readable without covering the figure.
 */

export const TOKEN_LABEL_GAP_PX = 8
/** Projected token span (CSS px) at which chips render at full size. */
export const TOKEN_LABEL_SCALE_REFERENCE_PX = 34
export const TOKEN_LABEL_SCALE_MIN = 0.84
/** Extra lift (metres) for hovered / selected chips. */
export const TOKEN_LABEL_ELEVATION_LIFT = 0.28

/** First-strong script direction for a label run (shared by DOM, PNG and video renderers). */
export type LabelTextDirection = 'ltr' | 'rtl'
const RTL_SCRIPT = /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/

export function labelTextDirection(text: string): LabelTextDirection {
  for (const character of text) {
    if (RTL_SCRIPT.test(character)) return 'rtl'
    if (/\p{L}/u.test(character)) return 'ltr'
  }
  return 'ltr'
}

/** Normalises shirt numbers to the `#12` form used on live, PNG and video badges. */
export function normalizeLabelNumber(value: string | undefined | null): string {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('#')) return `#${trimmed.replace(/^#+/, '').trim()}`
  const digits = trimmed.match(/\d+/)?.[0]
  return digits ? `#${digits}` : trimmed
}

export interface TokenLabelViewport {
  width: number
  height: number
}

export interface ProjectedPoint2D {
  x: number
  y: number
}

/** Projects a world-space point to CSS pixels, or returns null when off-frustum. */
export type TokenLabelProjector = (x: number, y: number, z: number) => ProjectedPoint2D | null

export interface TokenLabelBoundsInput {
  /** World-space x/z of the token base. */
  x: number
  z: number
  groundY?: number
  /** Full figure height above ground in metres. */
  height: number
  /** Horizontal half extent of the token silhouette in metres. */
  radius: number
}

export interface ProjectedTokenBounds {
  left: number
  right: number
  top: number
  bottom: number
  /** Horizontal centre of the projected silhouette. */
  centerX: number
  /** Half of the largest projected extent, in CSS pixels. */
  projectedRadiusPx: number
}

export interface TokenLabelPlacement {
  /** Chip centre x in CSS pixels. */
  anchorX: number
  /** Chip bottom-centre y in CSS pixels (already includes the pixel gap). */
  anchorY: number
  /** Top edge of the projected 3D token bounds. */
  topY: number
  bottomY: number
  projectedRadiusPx: number
  gapPx: number
  scale: number
  visible: boolean
}

export interface TokenLabelPlacementOptions {
  compact?: boolean
  elevated?: boolean
  gapPx?: number
  scaleReferencePx?: number
  minScale?: number
  maxScale?: number
  viewport?: TokenLabelViewport
}

export interface LabelRect {
  left: number
  top: number
  width: number
  height: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Projects the eight corners of the player's 3D bounding box and returns the
 * silhouette bounds. Returns null if any corner is outside the view frustum.
 */
export function projectTokenLabelBounds(
  input: TokenLabelBoundsInput,
  project: TokenLabelProjector,
  viewport: TokenLabelViewport,
): ProjectedTokenBounds | null {
  if (!input || !project || !viewport) return null
  if (!Number.isFinite(input.x) || !Number.isFinite(input.z)) return null
  if (!Number.isFinite(viewport.width) || !Number.isFinite(viewport.height)) return null
  if (viewport.width <= 0 || viewport.height <= 0) return null
  const groundY = Number.isFinite(input.groundY) ? input.groundY! : 0
  const height = Math.max(0, Number.isFinite(input.height) ? input.height : 0)
  const radius = Math.max(0.01, Number.isFinite(input.radius) ? input.radius : 0.01)

  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const y of [groundY, groundY + height]) {
    for (const dx of [-radius, radius]) {
      for (const dz of [-radius, radius]) {
        const point = project(input.x + dx, y, input.z + dz)
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
        if (point.x < left) left = point.x
        if (point.x > right) right = point.x
        if (point.y < top) top = point.y
        if (point.y > bottom) bottom = point.y
      }
    }
  }
  const width = right - left
  const projectedHeight = bottom - top
  return {
    left,
    right,
    top,
    bottom,
    centerX: (left + right) / 2,
    projectedRadiusPx: Math.max(width / 2, projectedHeight / 2),
  }
}

/** Screen-space chip scale: full size when close, gently reduced when zoomed out or crowded. */
export function tokenLabelScale(
  bounds: ProjectedTokenBounds,
  options: Pick<TokenLabelPlacementOptions, 'compact' | 'elevated' | 'scaleReferencePx' | 'minScale' | 'maxScale'> = {},
): number {
  const span = Math.max(bounds.bottom - bounds.top, bounds.right - bounds.left)
  const reference = options.scaleReferencePx && options.scaleReferencePx > 0 ? options.scaleReferencePx : TOKEN_LABEL_SCALE_REFERENCE_PX
  const defaultFloor = options.elevated ? 0.96 : options.compact ? 0.84 : 0.9
  const minScale = Math.min(1, Math.max(0.5, options.minScale ?? defaultFloor))
  const maxScale = Math.min(1.25, Math.max(minScale, options.maxScale ?? 1))
  return clamp(span / reference, minScale, maxScale)
}

/** Computes the chip anchor above the projected 3D bounds with a pixel gap. */
export function computeTokenLabelPlacement(
  bounds: ProjectedTokenBounds,
  options: TokenLabelPlacementOptions = {},
): TokenLabelPlacement {
  const gapPx = Number.isFinite(options.gapPx) ? Math.max(0, options.gapPx!) : TOKEN_LABEL_GAP_PX
  const scale = tokenLabelScale(bounds, options)
  const margin = 56
  const visible = options.viewport
    ? bounds.right > -margin
      && bounds.left < options.viewport.width + margin
      && bounds.bottom > -margin
      && bounds.top < options.viewport.height + margin
    : true
  return {
    anchorX: bounds.centerX,
    anchorY: bounds.top - gapPx,
    topY: bounds.top,
    bottomY: bounds.bottom,
    projectedRadiusPx: bounds.projectedRadiusPx,
    gapPx,
    scale,
    visible,
  }
}

/**
 * Rect of a chip whose bottom centre sits at `anchor`. Mirrors the CSS
 * `translate(-50%, -100%) scale(scale)` used by the live overlay.
 */
export function labelRectFromAnchor(
  anchor: { x: number; y: number },
  chip: { width: number; height: number },
  scale = 1,
): LabelRect {
  const width = Math.max(0, chip.width) * scale
  const height = Math.max(0, chip.height) * scale
  return {
    left: anchor.x - width / 2,
    top: anchor.y - height,
    width,
    height,
  }
}

/** Convenience wrapper projecting a token bounding box and placing its chip. */
export function layoutTokenLabel(
  input: TokenLabelBoundsInput,
  project: TokenLabelProjector,
  viewport: TokenLabelViewport,
  options: TokenLabelPlacementOptions = {},
): TokenLabelPlacement | null {
  const bounds = projectTokenLabelBounds(input, project, viewport)
  if (!bounds) return null
  return computeTokenLabelPlacement(bounds, { ...options, viewport })
}
