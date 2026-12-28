/**
 * Converts validated AI overlay suggestions (`suggested_drawings`) into real
 * `TacticalDrawing` values for the non-destructive overlay preview and for the
 * explicit Keep-as-Drawing action. Nothing here mutates the saved workspace.
 */
import { formationPointToGlobal } from '@/domain'
import type {
  ISODateString,
  NormalizedPoint,
  SessionWorkspace,
  SuggestedDrawing,
  TacticalDrawing,
} from '@/domain'
import { defaultDrawingStyle, MAX_DRAWING_LABEL, validDrawing } from '@/domain/drawing'
import { nowIso } from '@/lib/id'

const OVERLAY_ID_PREFIX = 'ai-overlay'
const CIRCLE_SEGMENTS = 24

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** Ring-like zone polygon around a global normalized center. */
function circlePolygon(center: NormalizedPoint, radius: number, segments = CIRCLE_SEGMENTS): NormalizedPoint[] {
  const points: NormalizedPoint[] = []
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2
    points.push({
      x: clamp01(center.x + Math.cos(angle) * radius),
      y: clamp01(center.y + Math.sin(angle) * radius),
    })
  }
  return points
}

function playerGlobalPoint(
  workspace: Pick<SessionWorkspace, 'home' | 'away'> | null | undefined,
  playerId: string | undefined,
): NormalizedPoint | null {
  const key = (playerId ?? '').trim()
  if (!key || !workspace) return null
  for (const side of ['home', 'away'] as const) {
    const lineup = workspace[side].lineup
    const slot = lineup.find((entry) => entry.id === key) ?? lineup.find((entry) => entry.playerId === key)
    if (slot) return formationPointToGlobal(slot, side)
  }
  return null
}

function cleanLabel(label: string): string {
  const trimmed = label.trim()
  return (trimmed || 'AI suggestion').slice(0, MAX_DRAWING_LABEL)
}

export interface OverlayConversionOptions {
  createdAt?: ISODateString
  idPrefix?: string
}

/**
 * Produces validated drawings for the overlay. Invalid items (for example a
 * highlight for a player who is no longer on the board) are dropped.
 */
export function suggestedDrawingsToTactical(
  suggestions: readonly SuggestedDrawing[],
  workspace: Pick<SessionWorkspace, 'home' | 'away'> | null = null,
  options: OverlayConversionOptions = {},
): TacticalDrawing[] {
  const createdAt = options.createdAt ?? nowIso()
  const idPrefix = options.idPrefix ?? OVERLAY_ID_PREFIX
  const drawings: TacticalDrawing[] = []
  suggestions.forEach((suggestion, index) => {
    const id = `${idPrefix}:${index}:${suggestion.id}`.slice(0, 200)
    if (suggestion.type === 'arrow') {
      const kind = 'run'
      const drawing: TacticalDrawing = {
        id,
        kind,
        points: [{ ...suggestion.from }, { ...suggestion.to }],
        style: {
          ...defaultDrawingStyle(kind, null),
          color: suggestion.color,
          dashed: true,
          opacity: 0.95,
        },
        label: cleanLabel(suggestion.label),
        team: null,
        createdAt,
      }
      if (validDrawing(drawing)) drawings.push(drawing)
      return
    }
    if (suggestion.type === 'zone') {
      const radius = Math.min(0.45, Math.max(0.02, suggestion.radius))
      const kind = 'tactical-area'
      const drawing: TacticalDrawing = {
        id,
        kind,
        points: circlePolygon(suggestion.center, radius),
        style: {
          ...defaultDrawingStyle(kind, null),
          color: suggestion.color,
          opacity: 0.24,
        },
        label: cleanLabel(suggestion.label),
        team: null,
        createdAt,
      }
      if (validDrawing(drawing)) drawings.push(drawing)
      return
    }
    const center = playerGlobalPoint(workspace, suggestion.playerId) ?? suggestion.center
    if (!center) return
    const radius = Math.min(0.25, Math.max(0.015, suggestion.radius ?? 0.08))
    const kind = 'pressing-zone'
    const drawing: TacticalDrawing = {
      id,
      kind,
      points: circlePolygon(center, radius, 20),
      style: {
        ...defaultDrawingStyle(kind, null),
        color: suggestion.color,
        opacity: 0.2,
      },
      label: cleanLabel(suggestion.label),
      team: null,
      createdAt,
    }
    if (validDrawing(drawing)) drawings.push(drawing)
  })
  return drawings
}
