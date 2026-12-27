/**
 * Pure 9:16 Reel auto-follow camera math (no DOM / Three.js imports).
 *
 * A landscape source frame (typically 16:9) is cropped to a 9:16 region that
 * smoothly follows the ball. All inputs/outputs are deterministic so the same
 * simulation frame always produces the same crop, which keeps exported Reels
 * reproducible and easy to unit-test.
 */

/** Vertical Reel aspect ratio (9:16). */
export const REEL_ASPECT_RATIO = 9 / 16
/** Default crop zoom: 1 = the largest 9:16 rectangle that fits inside the source. */
export const REEL_DEFAULT_ZOOM = 1.3
/** Default per-frame lerp factor toward the focus point (0..1). */
export const REEL_DEFAULT_SMOOTHING = 0.14
export const REEL_MIN_ZOOM = 1
export const REEL_MAX_ZOOM = 4
const DEFAULT_SOURCE_ASPECT = 16 / 9
const ASPECT_EPSILON = 1e-6

export interface ReelPoint {
  x: number
  y: number
}

/** Normalised focus/crop centre inside the source frame (0..1). */
export interface ReelCameraState {
  centerX: number
  centerY: number
  zoom: number
}

export interface ReelCropRect {
  left: number
  top: number
  width: number
  height: number
}

export interface ReelCropUpdate {
  state: ReelCameraState
  crop: ReelCropRect
  /** True when the source is narrower than the target aspect and must be letterboxed. */
  letterboxed: boolean
}

export interface ReelCropOptions {
  zoom?: number
  smoothing?: number
  /** Override source aspect (defaults to 16:9 when unknown). */
  sourceAspect?: number
  targetAspect?: number
}

export interface ReelDestinationRect {
  left: number
  top: number
  width: number
  height: number
  letterboxed: boolean
}

export interface ReelFocusSample {
  /** Player position on the pitch in metres. */
  pitchX: number
  pitchY: number
  /** Player label position normalised to the source frame (0..1). */
  screenX: number
  screenY: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

export function clampReelFocus(value: number): number {
  return clamp(finiteOr(value, 0.5), 0, 1)
}

export function clampReelZoom(zoom: number | undefined): number {
  return clamp(finiteOr(zoom ?? REEL_DEFAULT_ZOOM, REEL_DEFAULT_ZOOM), REEL_MIN_ZOOM, REEL_MAX_ZOOM)
}

export function clampReelSmoothing(smoothing: number | undefined): number {
  return clamp(finiteOr(smoothing ?? REEL_DEFAULT_SMOOTHING, REEL_DEFAULT_SMOOTHING), 0.001, 1)
}

export function normalizeReelFocus(focus: ReelPoint | null | undefined): ReelPoint {
  return {
    x: clampReelFocus(focus?.x ?? 0.5),
    y: clampReelFocus(focus?.y ?? 0.5),
  }
}

/**
 * Normalised crop size (fraction of source width/height) for a target aspect.
 * A source narrower than the target cannot be cropped to fill it; the whole
 * source is kept and the renderer letterboxes it.
 */
export function reelCropFractions(
  sourceAspect: number,
  zoom: number,
  targetAspect = REEL_ASPECT_RATIO,
): { width: number; height: number; letterboxed: boolean } {
  const aspect = Number.isFinite(sourceAspect) && sourceAspect > 0 ? sourceAspect : DEFAULT_SOURCE_ASPECT
  const target = Number.isFinite(targetAspect) && targetAspect > 0 ? targetAspect : REEL_ASPECT_RATIO
  if (aspect < target - ASPECT_EPSILON) return { width: 1, height: 1, letterboxed: true }
  const effectiveZoom = clampReelZoom(zoom)
  const height = 1 / effectiveZoom
  const width = clamp((target / aspect) * height, 0, 1)
  return { width, height, letterboxed: false }
}

/**
 * Advances the crop centre toward `focus` with exponential smoothing and keeps
 * the crop fully inside the source frame. With no previous state the camera
 * starts directly on the (clamped) focus so the very first frame is on action.
 */
export function stepReelCamera(
  previous: ReelCameraState | null | undefined,
  focus: ReelPoint | null | undefined,
  options: ReelCropOptions = {},
): ReelCameraState {
  const aspect = Number.isFinite(options.sourceAspect) && options.sourceAspect! > 0
    ? options.sourceAspect!
    : DEFAULT_SOURCE_ASPECT
  const targetAspect = Number.isFinite(options.targetAspect) && options.targetAspect! > 0
    ? options.targetAspect!
    : REEL_ASPECT_RATIO
  const zoom = clampReelZoom(options.zoom ?? previous?.zoom ?? REEL_DEFAULT_ZOOM)
  const fractions = reelCropFractions(aspect, zoom, targetAspect)
  if (fractions.letterboxed) return { centerX: 0.5, centerY: 0.5, zoom }
  const halfWidth = fractions.width / 2
  const halfHeight = fractions.height / 2
  const clampCenter = (value: number, half: number) => clamp(value, half, 1 - half)
  const normalized = normalizeReelFocus(focus)
  const targetX = clampCenter(normalized.x, halfWidth)
  const targetY = clampCenter(normalized.y, halfHeight)
  if (!previous) return { centerX: targetX, centerY: targetY, zoom }
  const smoothing = clampReelSmoothing(options.smoothing)
  const previousX = clampCenter(finiteOr(previous.centerX, 0.5), halfWidth)
  const previousY = clampCenter(finiteOr(previous.centerY, 0.5), halfHeight)
  return {
    centerX: previousX + (targetX - previousX) * smoothing,
    centerY: previousY + (targetY - previousY) * smoothing,
    zoom,
  }
}

/** Pixel crop rectangle inside the source frame for a camera state (always clamped). */
export function reelCropRect(
  sourceWidth: number,
  sourceHeight: number,
  state: Pick<ReelCameraState, 'centerX' | 'centerY' | 'zoom'>,
  targetAspect = REEL_ASPECT_RATIO,
): { crop: ReelCropRect; letterboxed: boolean } {
  const width = Math.max(0, finiteOr(sourceWidth, 0))
  const height = Math.max(0, finiteOr(sourceHeight, 0))
  if (width <= 0 || height <= 0) {
    return { crop: { left: 0, top: 0, width: 0, height: 0 }, letterboxed: true }
  }
  const fractions = reelCropFractions(width / height, state.zoom, targetAspect)
  if (fractions.letterboxed) {
    return { crop: { left: 0, top: 0, width, height }, letterboxed: true }
  }
  const cropWidth = clamp(fractions.width * width, 1, width)
  const cropHeight = clamp(fractions.height * height, 1, height)
  const centerX = clampReelFocus(state.centerX)
  const centerY = clampReelFocus(state.centerY)
  return {
    crop: {
      left: clamp(centerX * width - cropWidth / 2, 0, width - cropWidth),
      top: clamp(centerY * height - cropHeight / 2, 0, height - cropHeight),
      width: cropWidth,
      height: cropHeight,
    },
    letterboxed: false,
  }
}

/** One-step convenience: smooth camera state + clamped crop rect for a focus point. */
export function updateReelCrop(
  sourceWidth: number,
  sourceHeight: number,
  previous: ReelCameraState | null | undefined,
  focus: ReelPoint | null | undefined,
  options: Omit<ReelCropOptions, 'sourceAspect'> = {},
): ReelCropUpdate {
  const width = Math.max(0, finiteOr(sourceWidth, 0))
  const height = Math.max(0, finiteOr(sourceHeight, 0))
  const sourceAspect = width > 0 && height > 0 ? width / height : DEFAULT_SOURCE_ASPECT
  const state = stepReelCamera(previous, focus, { ...options, sourceAspect })
  const { crop, letterboxed } = reelCropRect(width, height, state, options.targetAspect)
  return { state, crop, letterboxed }
}

/**
 * Destination rectangle on the Reel output canvas. Crops already match the
 * target aspect and fill the frame; sources narrower than the target are
 * contained (pillar/letterboxed) instead of stretched.
 */
export function reelDestinationRect(
  sourceWidth: number,
  sourceHeight: number,
  outputWidth: number,
  outputHeight: number,
  targetAspect = REEL_ASPECT_RATIO,
): ReelDestinationRect {
  const srcW = Math.max(0, finiteOr(sourceWidth, 0))
  const srcH = Math.max(0, finiteOr(sourceHeight, 0))
  const outW = Math.max(0, finiteOr(outputWidth, 0))
  const outH = Math.max(0, finiteOr(outputHeight, 0))
  if (srcW <= 0 || srcH <= 0 || outW <= 0 || outH <= 0) {
    return { left: 0, top: 0, width: 0, height: 0, letterboxed: true }
  }
  const target = Number.isFinite(targetAspect) && targetAspect > 0 ? targetAspect : REEL_ASPECT_RATIO
  if (srcW / srcH >= target - ASPECT_EPSILON) {
    return { left: 0, top: 0, width: outW, height: outH, letterboxed: false }
  }
  const scale = Math.min(outW / srcW, outH / srcH)
  const width = srcW * scale
  const height = srcH * scale
  return {
    left: (outW - width) / 2,
    top: (outH - height) / 2,
    width,
    height,
    letterboxed: true,
  }
}

/**
 * Estimates the ball's normalised screen position from the projected labels of
 * nearby players (inverse-distance weighting in pitch metres). When the ball is
 * attached to a player, that player dominates and the focus sits on their chip;
 * during a pass the two nearest players blend smoothly toward the ball path.
 */
export function estimateReelFocusFromBall(
  ball: ReelPoint | null | undefined,
  samples: readonly ReelFocusSample[],
  fallback?: ReelPoint | null,
): ReelPoint {
  const safeFallback = fallback ? normalizeReelFocus(fallback) : { x: 0.5, y: 0.5 }
  if (!ball || !Number.isFinite(ball.x) || !Number.isFinite(ball.y)) return safeFallback
  let weightedX = 0
  let weightedY = 0
  let totalWeight = 0
  for (const sample of samples) {
    if (![sample.pitchX, sample.pitchY, sample.screenX, sample.screenY].every(Number.isFinite)) continue
    const distanceSq = (sample.pitchX - ball.x) ** 2 + (sample.pitchY - ball.y) ** 2
    // 0.25 m² floor keeps an exactly-attached duplicate from producing Infinity.
    const weight = 1 / (distanceSq + 0.25)
    weightedX += clampReelFocus(sample.screenX) * weight
    weightedY += clampReelFocus(sample.screenY) * weight
    totalWeight += weight
  }
  if (totalWeight <= 0) return safeFallback
  return { x: clampReelFocus(weightedX / totalWeight), y: clampReelFocus(weightedY / totalWeight) }
}

/**
 * Cover draw mapping for landscape (16:9) exports: scale the source canvas to
 * fill the output frame without stretching, cropping any aspect overflow
 * symmetrically. Returns the destination rect of the full source.
 */
export function coverDrawRect(
  sourceWidth: number,
  sourceHeight: number,
  outputWidth: number,
  outputHeight: number,
): { left: number; top: number; width: number; height: number } {
  const srcW = Math.max(0, finiteOr(sourceWidth, 0))
  const srcH = Math.max(0, finiteOr(sourceHeight, 0))
  const outW = Math.max(0, finiteOr(outputWidth, 0))
  const outH = Math.max(0, finiteOr(outputHeight, 0))
  if (srcW <= 0 || srcH <= 0 || outW <= 0 || outH <= 0) return { left: 0, top: 0, width: outW, height: outH }
  const scale = Math.max(outW / srcW, outH / srcH)
  const width = srcW * scale
  const height = srcH * scale
  return { left: (outW - width) / 2, top: (outH - height) / 2, width, height }
}
