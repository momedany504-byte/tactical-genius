import type { ISODateString, NormalizedPoint } from './common.js'
import { pointDistance, polygonArea } from './drawingGeometry.js'
import type { DrawingStyle, TacticalDrawing } from './tactics.js'

/**
 * Non-destructive smart coaching layers. They live alongside — never inside —
 * player positions and standard drawings, so base lineups stay untouched.
 * `press_zone` is a polygon. `cover_shadow` stores its anchor in `points[0]`
 * plus an adjustable direction, spread angle and range in metres.
 */
export const TACTICAL_LAYER_KINDS = ['press_zone', 'cover_shadow'] as const
export type TacticalLayerKind = (typeof TACTICAL_LAYER_KINDS)[number]

export const MAX_TACTICAL_LAYERS = 100
export const MAX_LAYER_POINTS = 64

export interface TacticalLayerStyle {
  color: string
  opacity: number
}

export interface TacticalLayer {
  id: string
  kind: TacticalLayerKind
  /** press_zone: polygon corners. cover_shadow: exactly one anchor point. */
  points: NormalizedPoint[]
  anchor?: NormalizedPoint
  /** Direction in degrees (0 = +x / right, increasing clockwise on the pitch plane). */
  directionDeg?: number
  /** Full cone spread in degrees. */
  angleDeg?: number
  /** Cone length in metres. */
  rangeMeters?: number
  style: TacticalLayerStyle
  label?: string | null
  createdAt: ISODateString
}

export interface LayerDimensions {
  length: number
  width: number
}

export function defaultTacticalLayerStyle(kind: TacticalLayerKind): TacticalLayerStyle {
  return kind === 'press_zone'
    ? { color: '#F17878', opacity: 0.28 }
    : { color: '#75BDEB', opacity: 0.26 }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/**
 * Normalised polygon for a cover-shadow wedge anchored at the player/point.
 * The first point is the anchor; the remaining points trace the arc.
 */
export function coverShadowPolygon(
  anchor: NormalizedPoint,
  directionDeg: number,
  angleDeg: number,
  rangeMeters: number,
  dimensions: LayerDimensions,
  steps = 10,
): NormalizedPoint[] {
  const half = angleDeg / 2
  const points: NormalizedPoint[] = [{ x: clamp01(anchor.x), y: clamp01(anchor.y) }]
  const count = Math.max(2, Math.min(32, Math.round(steps)))
  for (let index = 0; index <= count; index += 1) {
    const angle = (directionDeg - half + (angleDeg * index) / count) * Math.PI / 180
    const x = anchor.x + Math.cos(angle) * rangeMeters / dimensions.length
    const y = anchor.y + Math.sin(angle) * rangeMeters / dimensions.width
    points.push({ x: clamp01(x), y: clamp01(y) })
  }
  return points
}

/** Geometry actually drawn/exported for either layer kind. */
export function tacticalLayerPolygon(layer: TacticalLayer, dimensions: LayerDimensions): NormalizedPoint[] {
  if (layer.kind === 'press_zone') return layer.points
  const anchor = layer.anchor ?? layer.points[0]
  if (!anchor) return []
  return coverShadowPolygon(
    anchor,
    layer.directionDeg ?? 0,
    layer.angleDeg ?? 60,
    layer.rangeMeters ?? 12,
    dimensions,
  )
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export function validTacticalLayer(layer: TacticalLayer): boolean {
  if (!layer || typeof layer.id !== 'string' || !layer.id.trim() || layer.id.length > 200) return false
  if (!TACTICAL_LAYER_KINDS.includes(layer.kind)) return false
  if (typeof layer.createdAt !== 'string' || !layer.createdAt) return false
  if (!layer.style || !/^#[0-9a-f]{6}$/i.test(layer.style.color)) return false
  if (!finite(layer.style.opacity) || layer.style.opacity < 0.1 || layer.style.opacity > 1) return false
  if (layer.label !== undefined && layer.label !== null && (typeof layer.label !== 'string' || layer.label.length > 240)) return false
  if (!Array.isArray(layer.points) || layer.points.length === 0 || layer.points.length > MAX_LAYER_POINTS) return false
  if (!layer.points.every((point) => point && finite(point.x) && finite(point.y) && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)) return false
  if (layer.kind === 'press_zone') {
    if (layer.points.length < 3) return false
    if (!layer.points.some((point) => pointDistance(point, layer.points[0]!) > 0.002)) return false
    return polygonArea(layer.points) >= 0.0001
  }
  if (layer.points.length !== 1) return false
  if (!finite(layer.directionDeg) || layer.directionDeg < 0 || layer.directionDeg > 360) return false
  if (!finite(layer.angleDeg) || layer.angleDeg < 5 || layer.angleDeg > 170) return false
  if (!finite(layer.rangeMeters) || layer.rangeMeters < 1 || layer.rangeMeters > 80) return false
  return true
}

/** Reuses the existing zone renderer/geometry so layers export like any drawing. */
export function tacticalLayerToDrawing(layer: TacticalLayer, dimensions: LayerDimensions): TacticalDrawing {
  const style: DrawingStyle = {
    color: layer.style.color,
    lineWidthMeters: 0.12,
    dashed: false,
    opacity: layer.style.opacity,
  }
  return {
    id: layer.id,
    kind: 'tactical-area',
    points: tacticalLayerPolygon(layer, dimensions),
    style,
    label: layer.label ?? null,
    team: null,
    createdAt: layer.createdAt,
  }
}
