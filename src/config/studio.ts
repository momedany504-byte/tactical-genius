import type { PitchStandard } from '@/domain'

/** Static studio configuration shared by the store, 3D camera rig and UI controls. */

export const CAMERA_PRESET_IDS = ['broadcast', 'tactical', 'touchline', 'end-to-end'] as const

export type CameraPresetId = (typeof CAMERA_PRESET_IDS)[number]

export interface CameraPresetDefinition {
  id: CameraPresetId
  label: string
  description: string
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

/** Non-critical UI preference keys (localStorage, best-effort). */
export const STUDIO_UI_STORAGE_KEYS = {
  quality: 'tg:ui:studio-quality',
} as const
