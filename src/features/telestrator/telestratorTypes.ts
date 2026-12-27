/**
 * Annotation data for the Video Telestrator.
 *
 * Every point is stored in normalized [0, 1] frame coordinates so drawings stay
 * glued to the media when the rendered size changes. Pure module: no DOM APIs.
 */
export const TELESTRATOR_TOOLS = ['arrow', 'circle', 'pass', 'zone'] as const

export type TelestratorTool = (typeof TELESTRATOR_TOOLS)[number]

export interface NormalizedPoint {
  readonly x: number
  readonly y: number
}

interface AnnotationBase {
  readonly id: string
  /** Normalized start: arrow/pass tail, circle centre, or first zone corner. */
  readonly start: NormalizedPoint
  /** Normalized end: arrow/pass head, circle edge point, or opposite zone corner. */
  readonly end: NormalizedPoint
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

export type TelestratorAnnotation = ArrowAnnotation | CircleAnnotation | PassAnnotation | ZoneAnnotation

export interface NewAnnotation {
  readonly id: string
  readonly kind: TelestratorTool
  readonly start: NormalizedPoint
  readonly end: NormalizedPoint
}
