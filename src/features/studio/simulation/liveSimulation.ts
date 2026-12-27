import type { PitchDimensions, SimulationPose } from '@/domain'

/**
 * Mutable, React-free simulation frame shared between the playback clock and
 * the Three.js scene layers. The clock writes one sampled pose per animation
 * frame; scene components read it inside `useFrame` and mutate their object
 * transforms directly, so playback never triggers a React render per frame.
 */
export interface LiveSimulationState {
  /** True while Simulation Mode drives the scene from this state instead of workspace props. */
  active: boolean
  /** Latest sampled pose (global normalized player/equipment positions, facing yaw, ball motion). */
  pose: SimulationPose | null
  /** Pitch dimensions the pose coordinates belong to. */
  dimensions: PitchDimensions | null
  /** Monotonic counter incremented on every published pose (diagnostics and tests). */
  version: number
}

export interface LiveSimulationRef {
  current: LiveSimulationState
}

export function createLiveSimulationState(): LiveSimulationState {
  return { active: false, pose: null, dimensions: null, version: 0 }
}

/** Publishes a sampled pose to the scene. Passing `active=false` returns the scene to workspace props. */
export function applyLivePose(
  state: LiveSimulationState,
  active: boolean,
  pose: SimulationPose | null,
  dimensions: PitchDimensions | null,
): void {
  state.active = active && pose !== null && dimensions !== null
  state.pose = state.active ? pose : null
  state.dimensions = state.active ? dimensions : null
  state.version += 1
}

export interface LiveWorldPoint {
  x: number
  z: number
}

/** Converts a normalized pitch point to Three.js world ground coordinates (origin at pitch centre). */
export function liveWorldFromNormalized(
  point: readonly [number, number],
  dimensions: PitchDimensions,
): LiveWorldPoint {
  return {
    x: point[0] * dimensions.length - dimensions.length / 2,
    z: point[1] * dimensions.width - dimensions.width / 2,
  }
}

/** Converts a pose point in metres (as used by embedded SimulationFrame data) to normalised [x, y]. */
export function liveNormalizedFromMeters(
  point: { x: number; y: number },
  dimensions: PitchDimensions,
): [number, number] {
  return [point.x / dimensions.length, point.y / dimensions.width]
}

/** World-space ball state derived from a live pose, or null when no pose is published. */
export function liveBallTransform(
  state: LiveSimulationState,
): { x: number; z: number; elevation: number; roll: number; axisX: number; axisZ: number } | null {
  if (!state.active || !state.pose || !state.dimensions) return null
  const world = liveWorldFromNormalized([state.pose.ball.x, state.pose.ball.y], state.dimensions)
  const motion = state.pose.ballMotion
  return {
    x: world.x,
    z: world.z,
    elevation: motion?.elevation ?? 0,
    roll: motion?.roll ?? 0,
    axisX: motion?.axis[0] ?? 0,
    axisZ: motion?.axis[1] ?? -1,
  }
}
