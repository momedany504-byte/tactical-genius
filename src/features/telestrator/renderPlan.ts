import { defaultCurveControl, MAX_ANNOTATION_TEXT_LENGTH } from './annotationGeometry'
import type {
  AnnotationStyle,
  NormalizedPoint,
  TelestratorAnnotation,
  TelestratorTool,
} from './telestratorTypes'

/**
 * Render plan for annotations. Normalized coordinates are converted to pixels
 * here (pure, unit-testable), and the same executor draws both the live canvas
 * overlay and the exported PNG.
 */
export interface RenderPoint {
  readonly x: number
  readonly y: number
}

export interface RenderRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface ShapeBase {
  readonly id: string
  readonly color: string
  /** Resolved per-annotation stroke width in canvas pixels. */
  readonly strokeWidth: number
  readonly haloWidth: number
  readonly dash?: readonly [number, number]
}

interface ArrowLikeShape extends ShapeBase {
  readonly from: RenderPoint
  readonly to: RenderPoint
  readonly headLeft: RenderPoint
  readonly headRight: RenderPoint
}

export interface ArrowRenderShape extends ArrowLikeShape {
  readonly kind: 'arrow'
}

export interface PassRenderShape extends ArrowLikeShape {
  readonly kind: 'pass'
  readonly dash: readonly [number, number]
}

export interface CurvedArrowRenderShape extends ArrowLikeShape {
  readonly kind: 'curved-arrow'
  readonly control: RenderPoint
}

export interface CircleRenderShape extends ShapeBase {
  readonly kind: 'circle'
  readonly center: RenderPoint
  readonly radius: number
}

export interface ZoneRenderShape extends ShapeBase {
  readonly kind: 'zone'
  readonly rect: RenderRect
  readonly fillAlpha: number
}

export interface SpotlightRenderShape extends ShapeBase {
  readonly kind: 'spotlight'
  readonly center: RenderPoint
  readonly radiusX: number
  readonly radiusY: number
  readonly fillAlpha: number
}

export interface PenRenderShape extends ShapeBase {
  readonly kind: 'pen'
  readonly points: readonly RenderPoint[]
}

export interface TextRenderShape extends ShapeBase {
  readonly kind: 'text'
  readonly position: RenderPoint
  readonly text: string
  readonly fontSize: number
}

export type RenderShape =
  | ArrowRenderShape
  | PassRenderShape
  | CurvedArrowRenderShape
  | CircleRenderShape
  | ZoneRenderShape
  | SpotlightRenderShape
  | PenRenderShape
  | TextRenderShape

export interface RenderPlan {
  readonly width: number
  readonly height: number
  readonly strokeWidth: number
  readonly haloWidth: number
  readonly shapes: readonly RenderShape[]
}

/** High-contrast tactical ink, each drawn over a dark halo for legibility on any frame. */
export const TELESTRATOR_COLORS: Readonly<Record<TelestratorTool, string>> = {
  arrow: '#fde047',
  circle: '#22d3ee',
  pass: '#fb923c',
  zone: '#fb7185',
  'curved-arrow': '#fde047',
  pen: '#f8fafc',
  text: '#ffffff',
  spotlight: '#22d3ee',
}

/** Swatches offered in the style toolbar (custom colours are also accepted). */
export const TELESTRATOR_SWATCHES = [
  { id: 'red', color: '#fb7185' },
  { id: 'yellow', color: '#fde047' },
  { id: 'green', color: '#4ade80' },
  { id: 'cyan', color: '#22d3ee' },
  { id: 'white', color: '#ffffff' },
] as const

export const TELESTRATOR_HALO_COLOR = 'rgba(3, 8, 6, 0.88)'
export const TELESTRATOR_ZONE_FILL_ALPHA = 0.18
export const TELESTRATOR_SPOTLIGHT_FILL_ALPHA = 0.14

const STROKE_WIDTH_FACTORS: Readonly<Record<NonNullable<AnnotationStyle['width']>, number>> = {
  thin: 0.6,
  medium: 1,
  thick: 1.6,
}

function finiteDimension(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1
}

function toPixel(point: NormalizedPoint, width: number, height: number): RenderPoint {
  return { x: point.x * width, y: point.y * height }
}

/** Open arrowhead at `to`, sized in pixels so it stays readable at export resolution. */
function arrowHead(
  from: RenderPoint,
  to: RenderPoint,
  size: number,
): { readonly left: RenderPoint; readonly right: RenderPoint } | null {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 0.001) return null
  const angle = Math.atan2(dy, dx)
  const headLength = Math.min(size, length * 0.9)
  const spread = Math.PI / 7
  return {
    left: {
      x: to.x - headLength * Math.cos(angle - spread),
      y: to.y - headLength * Math.sin(angle - spread),
    },
    right: {
      x: to.x - headLength * Math.cos(angle + spread),
      y: to.y - headLength * Math.sin(angle + spread),
    },
  }
}

function safeStyleColor(style: AnnotationStyle | undefined, fallback: string): string {
  const color = style?.color?.trim()
  if (!color || color.length > 64) return fallback
  if (/[;{}<>]|url\s*\(|expression\s*\(/i.test(color)) return fallback
  return color
}

function resolvedStroke(
  style: AnnotationStyle | undefined,
  base: number,
  unit: number,
): { readonly strokeWidth: number; readonly haloWidth: number } {
  const factor = style?.width ? STROKE_WIDTH_FACTORS[style.width] : 1
  const strokeWidth = Math.max(1.5, base * factor)
  const haloWidth = strokeWidth + Math.max(2, unit * 0.004)
  return { strokeWidth, haloWidth }
}

function shapeDash(
  style: AnnotationStyle | undefined,
  defaultDashed: boolean,
  strokeWidth: number,
): readonly [number, number] | undefined {
  const dashed = style?.dashed ?? defaultDashed
  if (!dashed) return undefined
  return [Math.max(6, strokeWidth * 3.2), Math.max(4, strokeWidth * 2.2)]
}

function fillAlpha(style: AnnotationStyle | undefined, fallback: number): number {
  const value = style?.opacity
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback
}

/**
 * Converts normalized annotations into deterministic pixel shapes.
 * Stroke widths scale with the shorter canvas edge so exports look like the
 * on-screen preview. Degenerate shapes (from a zero-length draft) are skipped.
 * Per-annotation colours, width presets, dashing and fill opacity are resolved
 * here so preview and export stay byte-for-byte consistent.
 */
export function buildRenderPlan(
  annotations: readonly TelestratorAnnotation[],
  width: number,
  height: number,
): RenderPlan {
  const w = finiteDimension(width)
  const h = finiteDimension(height)
  const unit = Math.min(w, h)
  const strokeWidth = Math.max(2, Math.min(unit * 0.006, 16))
  const haloWidth = strokeWidth + Math.max(2, unit * 0.004)
  const headSize = Math.max(strokeWidth * 4.2, unit * 0.03)
  const shapes: RenderShape[] = []

  for (const annotation of annotations) {
    const style = annotation.style
    const color = safeStyleColor(style, TELESTRATOR_COLORS[annotation.kind])
    const stroke = resolvedStroke(style, strokeWidth, unit)
    const from = toPixel(annotation.start, w, h)
    const to = toPixel(annotation.end, w, h)
    const base = { id: annotation.id, color, ...stroke }

    if (annotation.kind === 'arrow') {
      const head = arrowHead(from, to, headSize)
      if (!head) continue
      const dash = shapeDash(style, false, stroke.strokeWidth)
      shapes.push({
        kind: 'arrow', ...base, ...(dash ? { dash } : {}), from, to,
        headLeft: head.left, headRight: head.right,
      })
    } else if (annotation.kind === 'pass') {
      const head = arrowHead(from, to, headSize * 0.82)
      if (!head) continue
      const dash = shapeDash(style, true, stroke.strokeWidth) ?? [8, 6] as const
      shapes.push({ kind: 'pass', ...base, dash, from, to, headLeft: head.left, headRight: head.right })
    } else if (annotation.kind === 'curved-arrow') {
      const controlNormalized = annotation.control ?? defaultCurveControl(annotation.start, annotation.end)
      const control = toPixel(controlNormalized, w, h)
      const head = arrowHead(control, to, headSize)
      if (!head) continue
      const dash = shapeDash(style, false, stroke.strokeWidth)
      shapes.push({
        kind: 'curved-arrow', ...base, ...(dash ? { dash } : {}), from, to, control,
        headLeft: head.left, headRight: head.right,
      })
    } else if (annotation.kind === 'circle') {
      const radius = Math.hypot(to.x - from.x, to.y - from.y)
      if (radius < 0.5) continue
      const dash = shapeDash(style, false, stroke.strokeWidth)
      shapes.push({
        kind: 'circle', ...base, ...(dash ? { dash } : {}), center: from, radius,
      })
    } else if (annotation.kind === 'zone') {
      const x = Math.min(from.x, to.x)
      const y = Math.min(from.y, to.y)
      const rectWidth = Math.abs(to.x - from.x)
      const rectHeight = Math.abs(to.y - from.y)
      if (rectWidth < 0.5 || rectHeight < 0.5) continue
      const dash = shapeDash(style, false, stroke.strokeWidth)
      shapes.push({
        kind: 'zone', ...base, ...(dash ? { dash } : {}),
        rect: { x, y, width: rectWidth, height: rectHeight },
        fillAlpha: fillAlpha(style, TELESTRATOR_ZONE_FILL_ALPHA),
      })
    } else if (annotation.kind === 'spotlight') {
      const radiusX = Math.abs(to.x - from.x) / 2
      const radiusY = Math.abs(to.y - from.y) / 2
      if (radiusX < 0.5 || radiusY < 0.5) continue
      const dash = shapeDash(style, false, stroke.strokeWidth)
      shapes.push({
        kind: 'spotlight', ...base, ...(dash ? { dash } : {}),
        center: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
        radiusX,
        radiusY,
        fillAlpha: fillAlpha(style, TELESTRATOR_SPOTLIGHT_FILL_ALPHA),
      })
    } else if (annotation.kind === 'pen') {
      const points = annotation.points.map((point) => toPixel(point, w, h))
      if (points.length < 2) continue
      const dash = shapeDash(style, false, stroke.strokeWidth)
      shapes.push({
        kind: 'pen', ...base, ...(dash ? { dash } : {}), points,
      })
    } else {
      const text = annotation.text.trim().slice(0, MAX_ANNOTATION_TEXT_LENGTH)
      if (!text) continue
      const dash = shapeDash(style, false, stroke.strokeWidth)
      const fontSize = Math.max(16, Math.min(unit * 0.055, 64))
      shapes.push({
        kind: 'text', ...base, ...(dash ? { dash } : {}), position: from, text,
        fontSize,
      })
    }
  }

  return { width: w, height: h, strokeWidth, haloWidth, shapes }
}

function applyDash(
  ctx: CanvasRenderingContext2D,
  dash: readonly [number, number] | undefined,
): void {
  ctx.setLineDash(dash ? [dash[0], dash[1]] : [])
}

function strokeOpenArrow(
  ctx: CanvasRenderingContext2D,
  shape: ArrowLikeShape,
  halo: boolean,
  curved: boolean,
): void {
  ctx.lineWidth = halo ? shape.haloWidth : shape.strokeWidth
  ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
  // The dashed shaft is used for passing lines; the arrowhead always stays solid.
  applyDash(ctx, shape.dash)
  ctx.beginPath()
  ctx.moveTo(shape.from.x, shape.from.y)
  if (curved && 'control' in shape) {
    const control = (shape as CurvedArrowRenderShape).control
    ctx.quadraticCurveTo(control.x, control.y, shape.to.x, shape.to.y)
  } else {
    ctx.lineTo(shape.to.x, shape.to.y)
  }
  ctx.stroke()

  applyDash(ctx, undefined)
  ctx.beginPath()
  ctx.moveTo(shape.headLeft.x, shape.headLeft.y)
  ctx.lineTo(shape.to.x, shape.to.y)
  ctx.lineTo(shape.headRight.x, shape.headRight.y)
  ctx.stroke()
}

function ellipsePath(
  ctx: CanvasRenderingContext2D,
  center: RenderPoint,
  radiusX: number,
  radiusY: number,
): void {
  // Scale a circular arc instead of relying on ctx.ellipse so tests with a
  // minimal 2D context and older browsers draw the same perspective oval.
  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.scale(radiusX, radiusY)
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.restore()
}

/** Executes a render plan on a 2D canvas context. Shared by preview and PNG export. */
export function drawRenderPlan(ctx: CanvasRenderingContext2D, plan: RenderPlan): void {
  if (plan.shapes.length === 0) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (const shape of plan.shapes) {
    ctx.save()

    if (shape.kind === 'arrow' || shape.kind === 'pass') {
      strokeOpenArrow(ctx, shape, true, false)
      strokeOpenArrow(ctx, shape, false, false)
    } else if (shape.kind === 'curved-arrow') {
      strokeOpenArrow(ctx, shape, true, true)
      strokeOpenArrow(ctx, shape, false, true)
    } else if (shape.kind === 'circle') {
      for (const halo of [true, false]) {
        ctx.lineWidth = halo ? shape.haloWidth : shape.strokeWidth
        ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
        applyDash(ctx, shape.dash)
        ctx.beginPath()
        ctx.arc(shape.center.x, shape.center.y, shape.radius, 0, Math.PI * 2)
        ctx.stroke()
      }
    } else if (shape.kind === 'zone') {
      ctx.fillStyle = shape.color
      ctx.globalAlpha = shape.fillAlpha
      ctx.beginPath()
      ctx.rect(shape.rect.x, shape.rect.y, shape.rect.width, shape.rect.height)
      ctx.fill()
      ctx.globalAlpha = 1
      for (const halo of [true, false]) {
        ctx.lineWidth = halo ? shape.haloWidth : shape.strokeWidth
        ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
        applyDash(ctx, shape.dash)
        ctx.beginPath()
        ctx.rect(shape.rect.x, shape.rect.y, shape.rect.width, shape.rect.height)
        ctx.stroke()
      }
    } else if (shape.kind === 'spotlight') {
      ellipsePath(ctx, shape.center, shape.radiusX, shape.radiusY)
      ctx.fillStyle = shape.color
      ctx.globalAlpha = shape.fillAlpha
      ctx.fill()
      ctx.globalAlpha = 1
      for (const halo of [true, false]) {
        ctx.lineWidth = halo ? shape.haloWidth : shape.strokeWidth
        ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
        applyDash(ctx, shape.dash)
        ellipsePath(ctx, shape.center, shape.radiusX, shape.radiusY)
        ctx.stroke()
      }
    } else if (shape.kind === 'pen') {
      for (const halo of [true, false]) {
        ctx.lineWidth = halo ? shape.haloWidth : shape.strokeWidth
        ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
        applyDash(ctx, shape.dash)
        ctx.beginPath()
        shape.points.forEach((point, index) => {
          if (index === 0) ctx.moveTo(point.x, point.y)
          else ctx.lineTo(point.x, point.y)
        })
        ctx.stroke()
      }
    } else {
      ctx.font = `800 ${shape.fontSize}px "Manrope", "Noto Sans Arabic", sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.lineJoin = 'round'
      ctx.lineWidth = shape.haloWidth
      ctx.strokeStyle = TELESTRATOR_HALO_COLOR
      ctx.strokeText(shape.text, shape.position.x, shape.position.y)
      ctx.fillStyle = shape.color
      ctx.fillText(shape.text, shape.position.x, shape.position.y)
    }

    ctx.restore()
  }

  ctx.restore()
}
