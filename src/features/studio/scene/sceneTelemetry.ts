import type { CameraPresetId } from '@/config/studio'

/** Live camera context reported by the camera rig when the pose or preset changes. */
export interface CameraTelemetry {
  preset: CameraPresetId
  /** "preset" while sitting on the computed preset pose, "custom" after the user orbits, pans or zooms. */
  state: 'preset' | 'custom'
  position: readonly [number, number, number]
}
