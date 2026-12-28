import type { EntityId } from './common.js'
import type { MatchFormatId } from './format.types.js'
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

/** Optional per-item configuration for linked walls, ladders, gates, hurdles and goals. */
export interface TrainingEquipmentConfig {
  /** Mannequin wall: linked figures shoulder-to-shoulder (1 = single mannequin, 2–5 = wall). */
  count?: number
  /** Mannequin wall: figures are joined by a wall bar. */
  linked?: boolean
  /** Agility ladder: number of rungs. */
  rungs?: number
  /** Slalom poles: render a passing gate (two poles joined by a bar). */
  paired?: boolean
  /** Hurdles: bar height in centimetres (mini hurdle 15–45 cm). */
  heightCm?: number
  /** Mini goals: standard frame or small target goal. */
  variant?: 'standard' | 'target'
  /** Shaded zones: rectangular or circular drill zone. */
  shape?: 'rect' | 'circle'
}

export const EQUIPMENT_CONFIG_LIMITS = {
  count: { min: 1, max: 5 },
  rungs: { min: 3, max: 16 },
  heightCm: { min: 15, max: 45 },
} as const

export const MAX_MANNEQUIN_WALL = EQUIPMENT_CONFIG_LIMITS.count.max
export const DEFAULT_AGILITY_LADDER_RUNGS = 9
export const DEFAULT_HURDLE_HEIGHT_CM = 30
/** Metres between linked mannequins in a free-kick wall. */
export const MANNEQUIN_WALL_SPACING_METERS = 0.55
/** Half the gap between paired slalom poles forming a passing gate. */
export const PASSING_GATE_HALF_GAP_METERS = 0.55

export const EQUIPMENT_CONFIGURABLE_TYPES: readonly EquipmentType[] = [
  'mannequin',
  'agility-ladder',
  'hurdle',
  'slalom-pole',
  'mini-goal',
  'shaded-zone',
]

export function isConfigurableEquipment(type: EquipmentType): boolean {
  return EQUIPMENT_CONFIGURABLE_TYPES.includes(type)
}

/** Returns a clean config containing only fields relevant to the item type. */
export function sanitizeEquipmentConfig(type: EquipmentType, config: TrainingEquipmentConfig | undefined): TrainingEquipmentConfig | undefined {
  if (!config || typeof config !== 'object') return undefined
  const clean: TrainingEquipmentConfig = {}
  const int = (value: unknown, min: number, max: number): number | undefined => (
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.round(value)))
      : undefined
  )
  if (type === 'mannequin') {
    const count = int(config.count, EQUIPMENT_CONFIG_LIMITS.count.min, EQUIPMENT_CONFIG_LIMITS.count.max)
    if (count !== undefined) clean.count = count
    if (typeof config.linked === 'boolean') clean.linked = config.linked
  }
  if (type === 'agility-ladder') {
    const rungs = int(config.rungs, EQUIPMENT_CONFIG_LIMITS.rungs.min, EQUIPMENT_CONFIG_LIMITS.rungs.max)
    if (rungs !== undefined) clean.rungs = rungs
  }
  if (type === 'hurdle') {
    const height = int(config.heightCm, EQUIPMENT_CONFIG_LIMITS.heightCm.min, EQUIPMENT_CONFIG_LIMITS.heightCm.max)
    if (height !== undefined) clean.heightCm = height
  }
  if (type === 'slalom-pole' && typeof config.paired === 'boolean') clean.paired = config.paired
  if (type === 'mini-goal' && (config.variant === 'standard' || config.variant === 'target')) clean.variant = config.variant
  if (type === 'shaded-zone' && (config.shape === 'rect' || config.shape === 'circle')) clean.shape = config.shape
  return Object.keys(clean).length ? clean : undefined
}

/** Effective config with defaults applied for rendering and inventory summaries. */
export function resolveEquipmentConfig(type: EquipmentType, config?: TrainingEquipmentConfig): Required<Pick<TrainingEquipmentConfig, 'count' | 'linked' | 'rungs' | 'paired' | 'heightCm' | 'variant' | 'shape'>> {
  const clean = sanitizeEquipmentConfig(type, config) ?? {}
  return {
    count: clean.count ?? 1,
    linked: clean.linked ?? false,
    rungs: clean.rungs ?? DEFAULT_AGILITY_LADDER_RUNGS,
    paired: clean.paired ?? false,
    heightCm: clean.heightCm ?? DEFAULT_HURDLE_HEIGHT_CM,
    variant: clean.variant ?? 'standard',
    shape: clean.shape ?? 'rect',
  }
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
  /** Optional per-item configuration (wall count, ladder rungs, gate pairing, hurdle height…). */
  config?: TrainingEquipmentConfig
}

export function normalizeRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360
}

const CONFIG_KEYS = new Set(Object.keys({ count: 0, linked: 0, rungs: 0, paired: 0, heightCm: 0, variant: 0, shape: 0 }))

export function validEquipmentConfig(config: unknown): config is TrainingEquipmentConfig {
  if (config === undefined) return true
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false
  const record = config as Record<string, unknown>
  if (Object.keys(record).some((key) => !CONFIG_KEYS.has(key))) return false
  const isInt = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
  if (record.count !== undefined && !isInt(record.count, EQUIPMENT_CONFIG_LIMITS.count.min, EQUIPMENT_CONFIG_LIMITS.count.max)) return false
  if (record.linked !== undefined && typeof record.linked !== 'boolean') return false
  if (record.rungs !== undefined && !isInt(record.rungs, EQUIPMENT_CONFIG_LIMITS.rungs.min, EQUIPMENT_CONFIG_LIMITS.rungs.max)) return false
  if (record.paired !== undefined && typeof record.paired !== 'boolean') return false
  if (record.heightCm !== undefined && !(typeof record.heightCm === 'number' && Number.isFinite(record.heightCm) && record.heightCm >= EQUIPMENT_CONFIG_LIMITS.heightCm.min && record.heightCm <= EQUIPMENT_CONFIG_LIMITS.heightCm.max)) return false
  if (record.variant !== undefined && record.variant !== 'standard' && record.variant !== 'target') return false
  if (record.shape !== undefined && record.shape !== 'rect' && record.shape !== 'circle') return false
  return true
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
    && validEquipmentConfig(candidate.config)
}

export function validEquipment(items: unknown): items is TrainingEquipmentItem[] {
  return Array.isArray(items) && items.length <= MAX_EQUIPMENT
    && items.every(validEquipmentItem)
    && new Set(items.map((item) => item.id)).size === items.length
}
