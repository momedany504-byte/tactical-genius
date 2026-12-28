import type { NormalizedPoint, TeamSide } from './common.js'
import { pointDistance, polygonArea } from './drawingGeometry.js'
import { DRAWING_KINDS, DRAWING_KIND_INFO, isZoneDrawing } from './tactics.js'
import type { DrawingKind, DrawingStyle, TacticalDrawing } from './tactics.js'

/** Smart Pro layer tools are editor tools but commit into `tacticalLayers`, not `drawings`. */
export type TacticalLayerTool = 'press-zone' | 'cover-shadow'
export type EditorTool = 'select' | DrawingKind | TacticalLayerTool
export const MAX_DRAWING_POINTS = 256
export const MAX_ZONE_POINTS = 64
export const MAX_DRAWINGS = 200
export const MAX_DRAWING_LABEL = 240

export function defaultDrawingStyle(kind: DrawingKind, team: TeamSide | null): DrawingStyle {
  const colors: Record<DrawingKind, string> = {
    pass: '#E8C468', movement: '#72DBA6', run: '#75BDEB', 'defensive-line': '#F1A77E',
    'pressing-zone': '#F17878', 'tactical-area': '#9E99EF', freehand: '#D9E8DF', note: '#E8C468',
  }
  return { color: team === 'away' ? '#75BDEB' : colors[kind], lineWidthMeters: 0.22, dashed: kind === 'run', opacity: isZoneDrawing(kind) ? 0.28 : 0.95 }
}

export function validDrawing(drawing: TacticalDrawing): boolean {
  if (!DRAWING_KINDS.includes(drawing.kind)) return false
  const { points, style, kind, label } = drawing
  if (points.length < DRAWING_KIND_INFO[kind].minPoints || points.length > MAX_DRAWING_POINTS) return false
  if (['pass', 'movement', 'defensive-line'].includes(kind) && points.length !== 2) return false
  if (kind === 'note' && (points.length !== 1 || !label?.trim())) return false
  if (label !== null && label.length > MAX_DRAWING_LABEL) return false
  if (!points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) return false
  if (kind !== 'note' && !points.some((p) => pointDistance(p, points[0]!) > 0.002)) return false
  if (isZoneDrawing(kind) && (points.length > MAX_ZONE_POINTS || polygonArea(points) < 0.0001)) return false
  return /^#[0-9a-f]{6}$/i.test(style.color) && Number.isFinite(style.lineWidthMeters)
    && style.lineWidthMeters >= 0.05 && style.lineWidthMeters <= 1.5
    && Number.isFinite(style.opacity) && style.opacity >= 0.1 && style.opacity <= 1
    && typeof style.dashed === 'boolean'
}

export interface DrawingInput {
  kind: DrawingKind
  points: NormalizedPoint[]
  label?: string | null
  team?: TeamSide | null
}
