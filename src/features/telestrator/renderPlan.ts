import type { NormalizedPoint, TelestratorAnnotation, TelestratorTool } from './telestratorTypes'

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

interface ArrowLikeShape {
  readonly id: string
  readonly color: string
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

export interface CircleRenderShape {
  readonly kind: 'circle'
  readonly id: string
  readonly color: string
  readonly center: RenderPoint
  readonly radius: number
}

export interface ZoneRenderShape {
  readonly kind: 'zone'
  readonly id: string
  readonly color: string
  readonly rect: RenderRect
}

export type RenderShape = ArrowRenderShape | PassRenderShape | CircleRenderShape | ZoneRenderShape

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
}

export const TELESTRATOR_HALO_COLOR = 'rgba(3, 8, 6, 0.88)'
export const TELESTRATOR_ZONE_FILL_ALPHA = 0.18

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

/**
 * Converts normalized annotations into deterministic pixel shapes.
 * Stroke widths scale with the shorter canvas edge so exports look like the
 * on-screen preview. Degenerate shapes (from a zero-length draft) are skipped.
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
  const dash: readonly [number, number] = [Math.max(6, strokeWidth * 3.2), Math.max(4, strokeWidth * 2.2)]
  const shapes: RenderShape[] = []

  for (const annotation of annotations) {
    const color = TELESTRATOR_COLORS[annotation.kind]
    const from = toPixel(annotation.start, w, h)
    const to = toPixel(annotation.end, w, h)
    if (annotation.kind === 'arrow') {
      const head = arrowHead(from, to, headSize)
      if (!head) continue
      shapes.push({ kind: 'arrow', id: annotation.id, color, from, to, headLeft: head.left, headRight: head.right })
    } else if (annotation.kind === 'pass') {
      const head = arrowHead(from, to, headSize * 0.82)
      if (!head) continue
      shapes.push({ kind: 'pass', id: annotation.id, color, from, to, headLeft: head.left, headRight: head.right, dash })
    } else if (annotation.kind === 'circle') {
      const radius = Math.hypot(to.x - from.x, to.y - from.y)
      if (radius < 0.5) continue
      shapes.push({ kind: 'circle', id: annotation.id, color, center: from, radius })
    } else {
      const x = Math.min(from.x, to.x)
      const y = Math.min(from.y, to.y)
      const rectWidth = Math.abs(to.x - from.x)
      const rectHeight = Math.abs(to.y - from.y)
      if (rectWidth < 0.5 || rectHeight < 0.5) continue
      shapes.push({ kind: 'zone', id: annotation.id, color, rect: { x, y, width: rectWidth, height: rectHeight } })
    }
  }

  return { width: w, height: h, strokeWidth, haloWidth, shapes }
}

function strokeArrowLike(
  ctx: CanvasRenderingContext2D,
  plan: RenderPlan,
  shape: ArrowRenderShape | PassRenderShape,
  halo: boolean,
): void {
  ctx.lineWidth = halo ? plan.haloWidth : plan.strokeWidth
  ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
  if (shape.kind === 'pass') {
    ctx.setLineDash([shape.dash[0], shape.dash[1]])
  } else {
    ctx.setLineDash([])
  }
  ctx.beginPath()
  ctx.moveTo(shape.from.x, shape.from.y)
  ctx.lineTo(shape.to.x, shape.to.y)
  ctx.stroke()

  ctx.setLineDash([])
  ctx.beginPath()
  ctx.moveTo(shape.headLeft.x, shape.headLeft.y)
  ctx.lineTo(shape.to.x, shape.to.y)
  ctx.lineTo(shape.headRight.x, shape.headRight.y)
  ctx.stroke()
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
      strokeArrowLike(ctx, plan, shape, true)
      strokeArrowLike(ctx, plan, shape, false)
    } else if (shape.kind === 'circle') {
      for (const halo of [true, false]) {
        ctx.lineWidth = halo ? plan.haloWidth : plan.strokeWidth
        ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
        ctx.beginPath()
        ctx.arc(shape.center.x, shape.center.y, shape.radius, 0, Math.PI * 2)
        ctx.stroke()
      }
    } else {
      ctx.fillStyle = shape.color
      ctx.globalAlpha = TELESTRATOR_ZONE_FILL_ALPHA
      ctx.beginPath()
      ctx.rect(shape.rect.x, shape.rect.y, shape.rect.width, shape.rect.height)
      ctx.fill()
      ctx.globalAlpha = 1
      for (const halo of [true, false]) {
        ctx.lineWidth = halo ? plan.haloWidth : plan.strokeWidth
        ctx.strokeStyle = halo ? TELESTRATOR_HALO_COLOR : shape.color
        ctx.beginPath()
        ctx.rect(shape.rect.x, shape.rect.y, shape.rect.width, shape.rect.height)
        ctx.stroke()
      }
    }

    ctx.restore()
  }

  ctx.restore()
}
