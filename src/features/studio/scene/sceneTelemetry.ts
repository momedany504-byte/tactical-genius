import type { CameraPresetId } from '@/config/studio'

/** Per-second renderer diagnostics shown in the studio inspector. */
export interface RenderMetrics {
  fps: number
  drawCalls: number
  triangles: number
}

/** Live camera context reported by the camera rig when the pose or preset changes. */
export interface CameraTelemetry {
  preset: CameraPresetId
  /** "preset" while sitting on the computed preset pose, "custom" after the user orbits, pans or zooms. */
  state: 'preset' | 'custom'
  position: readonly [number, number, number]
}
