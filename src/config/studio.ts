import type { PitchStandard } from '@/domain'
import type { MatchFormatId } from '@/domain'

/** Static studio configuration shared by the store, 3D camera rig and UI controls. */

export const CAMERA_PRESET_IDS = [
  'broadcast',
  'tactical',
  'touchline',
  'end-to-end',
  'attacking-half',
  'defending-half',
] as const

export type CameraPresetId = (typeof CAMERA_PRESET_IDS)[number]

export interface CameraPresetDefinition {
  id: CameraPresetId
  label: string
  description: string
  /** Half-pitch presets frame the active team's attacking or defending end. */
  half?: 'attacking' | 'defending'
}

export const CAMERA_PRESETS: readonly CameraPresetDefinition[] = [
  {
    id: 'broadcast',
    label: 'Broadcast',
    description: 'Elevated main-stand view, like a televised match.',
  },
  {
    id: 'tactical',
    label: 'Tactical',
    description: 'Near top-down view for shape, spacing and zones.',
  },
  {
    id: 'touchline',
    label: 'Low touchline',
    description: 'Low sideline view across the pitch.',
  },
  {
    id: 'end-to-end',
    label: 'End-to-end',
    description: 'Behind the left goal, looking the full length.',
  },
  {
    id: 'attacking-half',
    label: 'Attacking half',
    description: 'Tight view of the active team’s attacking half for small-sided and shooting drills.',
    half: 'attacking',
  },
  {
    id: 'defending-half',
    label: 'Defending half',
    description: 'Tight view of the active team’s defending half for build-up and pressing drills.',
    half: 'defending',
  },
]

export const DEFAULT_CAMERA_PRESET: CameraPresetId = 'broadcast'

export function isCameraPresetId(value: unknown): value is CameraPresetId {
  return typeof value === 'string' && (CAMERA_PRESET_IDS as readonly string[]).includes(value)
}

export function getCameraPreset(id: CameraPresetId): CameraPresetDefinition {
  const preset = CAMERA_PRESETS.find((candidate) => candidate.id === id)
  if (!preset) {
    throw new Error(`Unknown camera preset "${id}".`)
  }
  return preset
}

export const DISPLAY_QUALITY_IDS = ['high', 'performance'] as const

export type DisplayQuality = (typeof DISPLAY_QUALITY_IDS)[number]

export interface DisplayQualityDefinition {
  id: DisplayQuality
  label: string
  description: string
}

export const DISPLAY_QUALITY_OPTIONS: readonly DisplayQualityDefinition[] = [
  {
    id: 'high',
    label: 'High fidelity',
    description: 'Richer lighting and shadows on capable devices; phones automatically cap detail.',
  },
  {
    id: 'performance',
    label: 'Performance',
    description: 'Shadows off and pixel ratio capped at 1× for lower-power GPUs.',
  },
]

export const DEFAULT_DISPLAY_QUALITY: DisplayQuality = 'high'

export function isDisplayQuality(value: unknown): value is DisplayQuality {
  return typeof value === 'string' && (DISPLAY_QUALITY_IDS as readonly string[]).includes(value)
}

export interface PitchStandardOption {
  id: PitchStandard
  label: string
  description: string
}

export const PITCH_STANDARD_OPTIONS: readonly PitchStandardOption[] = [
  {
    id: 'official',
    label: 'Official',
    description: 'Dimensions and markings are locked to the governing-body specification.',
  },
  {
    id: 'training',
    label: 'Training',
    description:
      'Validated training configuration: same marking family and reference dimensions by default, adjustable within format bounds once pitch editing arrives.',
  },
]

/** How players are drawn on the 3D pitch: full 3D figures (default) or flat tactical discs. */
export const PLAYER_REPRESENTATION_IDS = ['3d', 'discs'] as const
export type PlayerRepresentation = (typeof PLAYER_REPRESENTATION_IDS)[number]
export const DEFAULT_PLAYER_REPRESENTATION: PlayerRepresentation = '3d'

export function isPlayerRepresentation(value: unknown): value is PlayerRepresentation {
  return value === '3d' || value === 'discs'
}

/** Non-critical UI preference keys (localStorage, best-effort). */
export const STUDIO_UI_STORAGE_KEYS = {
  quality: 'tg:ui:studio-quality',
  smartBallSnap: 'tg:ui:smart-ball-snap',
  playerRepresentation: 'tg:ui:player-representation',
} as const

/** Smart Ball Snap radius in metres, scaled per pitch format. */
export const BALL_SNAP_RADIUS_METERS: Record<MatchFormatId, number> = {
  '11-a-side': 2.4,
  '7-a-side': 1.9,
  '5-a-side': 1.5,
}

export function getBallSnapRadius(format: MatchFormatId): number {
  return BALL_SNAP_RADIUS_METERS[format]
}

/**
 * Small pull distance from the attached player's foot at which a dragged ball
 * unsnaps. It is deliberately much shorter than the snap radius so dragging
 * the ball away detaches immediately instead of requiring a full-radius pull.
 */
export const BALL_SNAP_DETACH_THRESHOLD_METERS: Record<MatchFormatId, number> = {
  '11-a-side': 0.3,
  '7-a-side': 0.25,
  '5-a-side': 0.2,
}

export function getBallSnapDetachThreshold(format: MatchFormatId): number {
  return BALL_SNAP_DETACH_THRESHOLD_METERS[format]
}

export const PLAYBACK_SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const
export type PlaybackSpeed = (typeof PLAYBACK_SPEED_OPTIONS)[number]
export const DEFAULT_PLAYBACK_SPEED: PlaybackSpeed = 1

export function isPlaybackSpeed(value: unknown): value is PlaybackSpeed {
  return typeof value === 'number' && (PLAYBACK_SPEED_OPTIONS as readonly number[]).includes(value)
}

/** Simulation Mode keyframe limits. */
export const MAX_SIMULATION_KEYFRAMES = 60
export const SIMULATION_FRAME_DURATION_DEFAULT = 1.5
export const SIMULATION_FRAME_DURATION_MIN = 0.5
export const SIMULATION_FRAME_DURATION_MAX = 5
