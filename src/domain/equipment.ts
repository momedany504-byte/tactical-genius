import type { EntityId } from './common'
import type { MatchFormatId } from './format.types'
/**
 * Training equipment placed on the pitch.
 *
 * Coordinates use the same global normalised pitch space as drawings:
 * `x` 0 = left goal line → 1 = right goal line, `y` 0 = top touchline →
 * 1 = bottom touchline. Rotation is stored in degrees clockwise from north.
 */

export const EQUIPMENT_CATEGORY_IDS = ['markings', 'agility-speed', 'goals-finishing', 'balls-zones'] as const
export type EquipmentCategoryId = (typeof EQUIPMENT_CATEGORY_IDS)[number]

export const EQUIPMENT_TYPES = [
  'cone',
  'flat-disc-cone',
  'slalom-pole',
  'agility-ring',
  'hurdle',
  'agility-ladder',
  'mini-goal',
  'mannequin',
  'rebounder',
  'extra-ball',
  'shaded-zone',
] as const
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number]

export interface EquipmentCategoryInfo {
  id: EquipmentCategoryId
  /** English label, also the localization message key. */
  label: string
}

export interface EquipmentItemInfo {
  type: EquipmentType
  category: EquipmentCategoryId
  /** English label, also the localization message key. */
  label: string
  defaultColor: string
  /** Approximate ground footprint diameter in metres, used for hit areas and selection. */
  footprintMeters: number
}

export const EQUIPMENT_CATEGORIES: readonly EquipmentCategoryInfo[] = [
  { id: 'markings', label: 'Markings' },
  { id: 'agility-speed', label: 'Agility & Speed' },
  { id: 'goals-finishing', label: 'Goals & Finishing' },
  { id: 'balls-zones', label: 'Balls & Zones' },
]

export const EQUIPMENT_ITEM_INFO: Record<EquipmentType, EquipmentItemInfo> = {
  cone: { type: 'cone', category: 'markings', label: 'Cones', defaultColor: '#F59E0B', footprintMeters: 0.9 },
  'flat-disc-cone': { type: 'flat-disc-cone', category: 'markings', label: 'Flat Disc Cones', defaultColor: '#FB923C', footprintMeters: 0.8 },
  'slalom-pole': { type: 'slalom-pole', category: 'markings', label: 'Slalom Poles', defaultColor: '#FACC15', footprintMeters: 0.8 },
  'agility-ring': { type: 'agility-ring', category: 'markings', label: 'Agility Rings', defaultColor: '#F97316', footprintMeters: 0.9 },
  hurdle: { type: 'hurdle', category: 'agility-speed', label: 'Hurdles', defaultColor: '#FDE047', footprintMeters: 1.4 },
  'agility-ladder': { type: 'agility-ladder', category: 'agility-speed', label: 'Agility Ladder', defaultColor: '#FACC15', footprintMeters: 3.2 },
  'mini-goal': { type: 'mini-goal', category: 'goals-finishing', label: 'Mini Goals', defaultColor: '#F8FAFC', footprintMeters: 3.2 },
  mannequin: { type: 'mannequin', category: 'goals-finishing', label: 'Training Mannequins', defaultColor: '#38BDF8', footprintMeters: 0.9 },
  rebounder: { type: 'rebounder', category: 'goals-finishing', label: 'Rebounder', defaultColor: '#E2E8F0', footprintMeters: 2.8 },
  'extra-ball': { type: 'extra-ball', category: 'balls-zones', label: 'Extra Balls', defaultColor: '#F8FAFC', footprintMeters: 0.7 },
  'shaded-zone': { type: 'shaded-zone', category: 'balls-zones', label: 'Shaded Drill Zones', defaultColor: '#38BDF8', footprintMeters: 3.5 },
}

export const EQUIPMENT_TYPES_BY_CATEGORY: Record<EquipmentCategoryId, readonly EquipmentType[]> = {
  markings: ['cone', 'flat-disc-cone', 'slalom-pole', 'agility-ring'],
  'agility-speed': ['hurdle', 'agility-ladder'],
  'goals-finishing': ['mini-goal', 'mannequin', 'rebounder'],
  'balls-zones': ['extra-ball', 'shaded-zone'],
}

export const MAX_EQUIPMENT = 120
export const MAX_EQUIPMENT_LABEL = 80
export const EQUIPMENT_COLOR_PATTERN = /^#[0-9a-f]{6}$/i

/**
 * Central pitch-format scale configuration for 3D objects. Equipment, the
 * match ball and player tokens stay legible from the default camera on all
 * three pitches: training equipment is 2.5–3.5× its base geometry, the ball is
 * 2–2.5× and tokens receive a slight hitbox/badge boost.
 */
export const PITCH_EQUIPMENT_SCALE: Record<MatchFormatId, number> = {
  '5-a-side': 3.2,
  '7-a-side': 3.0,
  '11-a-side': 3.0,
}

/**
 * Scale multiplier for the football (ball) visual size per format. Futsal uses
 * a roughly 38% smaller ball than the previous 2.5× scale so it stays
 * proportional to the smaller players on a 40×20 m pitch; 7- and 11-a-side
 * keep their original sizes.
 */
export const PITCH_BALL_SCALE: Record<MatchFormatId, number> = {
  '5-a-side': 1.55,
  '7-a-side': 2.3,
  '11-a-side': 2.2,
}

/** Slight hitbox and label boost for player tokens on each pitch size. */
export const PITCH_TOKEN_SCALE: Record<MatchFormatId, number> = {
  '5-a-side': 1.16,
  '7-a-side': 1.12,
  '11-a-side': 1.08,
}

export interface PitchObjectScale {
  equipment: number
  ball: number
  token: number
}

/** Single lookup used by every 3D scene layer so object sizes change together per format. */
export function getPitchObjectScale(format: MatchFormatId): PitchObjectScale {
  return {
    equipment: PITCH_EQUIPMENT_SCALE[format],
    ball: PITCH_BALL_SCALE[format],
    token: PITCH_TOKEN_SCALE[format],
  }
}

/** Approximate unscaled 3D model height in metres, used for raycast hitboxes. */
export const EQUIPMENT_MODEL_HEIGHT_METERS: Record<EquipmentType, number> = {
  cone: 0.55,
  'flat-disc-cone': 0.08,
  'slalom-pole': 1.95,
  'agility-ring': 0.11,
  hurdle: 0.72,
  'agility-ladder': 0.06,
  'mini-goal': 1.28,
  mannequin: 1.88,
  rebounder: 1.8,
  'extra-ball': 0.44,
  'shaded-zone': 0.04,
}

export interface TrainingEquipmentItem {
  id: EntityId
  type: EquipmentType
  /** Canonical English item name used for accessible labels and analysis payloads. */
  label: string
  x: number
  y: number
  /** Degrees clockwise, normalised to 0–360. */
  rotation: number
  color: string
  /**
   * Only used by `extra-ball` items: the active player key (assigned player id,
   * or slot id fallback) this extra ball is snapped to. Omitted when the ball
   * is free on the pitch.
   */
  attachedPlayerId?: string | null
}

export function normalizeRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360
}

export function validEquipmentItem(item: unknown): item is TrainingEquipmentItem {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false
  const candidate = item as Partial<TrainingEquipmentItem>
  const attachment = candidate.attachedPlayerId
  return typeof candidate.id === 'string' && candidate.id.length > 0 && candidate.id.length <= 200
    && typeof candidate.type === 'string' && EQUIPMENT_TYPES.includes(candidate.type as EquipmentType)
    && typeof candidate.label === 'string' && candidate.label.trim().length > 0 && candidate.label.length <= MAX_EQUIPMENT_LABEL
    && typeof candidate.x === 'number' && Number.isFinite(candidate.x) && candidate.x >= 0 && candidate.x <= 1
    && typeof candidate.y === 'number' && Number.isFinite(candidate.y) && candidate.y >= 0 && candidate.y <= 1
    && typeof candidate.rotation === 'number' && Number.isFinite(candidate.rotation) && candidate.rotation >= 0 && candidate.rotation <= 360
    && typeof candidate.color === 'string' && EQUIPMENT_COLOR_PATTERN.test(candidate.color)
    && (attachment === undefined || attachment === null || (typeof attachment === 'string' && attachment.length > 0 && attachment.length <= 200))
    && (candidate.type === 'extra-ball' || attachment === undefined || attachment === null)
}

export function validEquipment(items: unknown): items is TrainingEquipmentItem[] {
  return Array.isArray(items) && items.length <= MAX_EQUIPMENT
    && items.every(validEquipmentItem)
    && new Set(items.map((item) => item.id)).size === items.length
}
