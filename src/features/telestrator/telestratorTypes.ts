/**
 * Annotation data for the Video Telestrator.
 *
 * Every point is stored in normalized [0, 1] frame coordinates so drawings stay
 * glued to the media when the rendered size changes. Pure module: no DOM APIs.
 */
export const TELESTRATOR_TOOLS = [
  'arrow',
  'circle',
  'pass',
  'zone',
  'curved-arrow',
  'pen',
  'text',
  'spotlight',
] as const

export type TelestratorTool = (typeof TELESTRATOR_TOOLS)[number]

/** Toolbar tools = the drawing tools plus the non-drawing selection tool. */
export const TELESTRATOR_SELECT_TOOL = 'select' as const
export const TELESTRATOR_TOOLBAR_TOOLS = [TELESTRATOR_SELECT_TOOL, ...TELESTRATOR_TOOLS] as const
export type TelestratorToolbarTool = (typeof TELESTRATOR_TOOLBAR_TOOLS)[number]

export interface NormalizedPoint {
  readonly x: number
  readonly y: number
}

export const TELESTRATOR_STROKE_WIDTHS = ['thin', 'medium', 'thick'] as const
export type TelestratorStrokeWidth = (typeof TELESTRATOR_STROKE_WIDTHS)[number]

/** Optional per-annotation presentation. Omitted fields fall back to tool defaults. */
export interface AnnotationStyle {
  /** Any CSS colour (hex or rgb/rgba). */
  readonly color?: string
  readonly width?: TelestratorStrokeWidth
  readonly dashed?: boolean
  /** Fill opacity for zones and spotlights, clamped to [0, 1]. */
  readonly opacity?: number
}

interface AnnotationBase {
  readonly id: string
  /** Normalized start: arrow/pass tail, circle centre, top-left of a zone/spotlight, or text anchor. */
  readonly start: NormalizedPoint
  /** Normalized end: arrow/pass head, circle edge point, opposite corner, or text anchor. */
  readonly end: NormalizedPoint
  readonly style?: AnnotationStyle
}

export interface ArrowAnnotation extends AnnotationBase {
  readonly kind: 'arrow'
}

export interface CircleAnnotation extends AnnotationBase {
  readonly kind: 'circle'
}

export interface PassAnnotation extends AnnotationBase {
  readonly kind: 'pass'
}

export interface ZoneAnnotation extends AnnotationBase {
  readonly kind: 'zone'
}

/** Quadratic bezier pass/run. `control` is optional so older annotations still load. */
export interface CurvedArrowAnnotation extends AnnotationBase {
  readonly kind: 'curved-arrow'
  readonly control?: NormalizedPoint
}

/** Freehand pen stroke. `start`/`end` mirror the first and last sampled points. */
export interface PenAnnotation extends AnnotationBase {
  readonly kind: 'pen'
  readonly points: readonly NormalizedPoint[]
}

/** Short coach callout / label anchored at the click point. */
export interface TextAnnotation extends AnnotationBase {
  readonly kind: 'text'
  readonly text: string
}

/** Perspective ellipse under a player; the drag defines its bounding box. */
export interface SpotlightAnnotation extends AnnotationBase {
  readonly kind: 'spotlight'
}

export type TelestratorAnnotation =
  | ArrowAnnotation
  | CircleAnnotation
  | PassAnnotation
  | ZoneAnnotation
  | CurvedArrowAnnotation
  | PenAnnotation
  | TextAnnotation
  | SpotlightAnnotation

export interface NewAnnotation {
  readonly id: string
  readonly kind: TelestratorTool
  readonly start: NormalizedPoint
  readonly end: NormalizedPoint
  readonly control?: NormalizedPoint
  readonly points?: readonly NormalizedPoint[]
  readonly text?: string
  readonly style?: AnnotationStyle
}

export function isAnnotationKind(value: unknown): value is TelestratorTool {
  return typeof value === 'string' && (TELESTRATOR_TOOLS as readonly string[]).includes(value)
}
