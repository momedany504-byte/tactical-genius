import type { CameraPresetId } from '@/config/studio'
import type { PitchDimensions } from '@/domain'

/**
 * Pure camera preset framing math (no Three.js or React imports).
 *
 * Every preset is a view direction from the target (the scene origin) toward
 * the camera. The distance is solved so that the run-off rectangle fits the
 * perspective frustum at any aspect ratio, which keeps all three formats fully
 * framed on desktop, tablet and portrait mobile viewports.
 *
 * Half-pitch presets move the target to the centre of the active team's
 * attacking or defending half and frame only that half (plus run-off), so the
 * same solver produces a clean, tighter view on every viewport.
 */

export type Vec3 = readonly [number, number, number]

export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
}

export interface CameraPoseOptions {
  fovDeg?: number
  /** Extra framing margin around the apron (1.07 = 7%). */
  padding?: number
  /** Tallest pitch-side object (goal height) kept inside the frame. */
  height?: number
  /**
   * Pitch-length direction the active team attacks: `1` is left → right (home,
   * the default), `-1` is right → left (away). Only used by half-pitch presets.
   */
  attackingDirection?: 1 | -1
}

export interface CameraBasis {
  forward: Vec3
  right: Vec3
  up: Vec3
}

interface PresetFrame {
  /** Unit direction from the target towards the camera. */
  direction: Vec3
  /** Top-down presets rotate the camera roll so the pitch length stays horizontal. */
  topDown: boolean
  /** Half-pitch presets frame half of the length, centred on this end. */
  half?: 'attacking' | 'defending'
}

export const CAMERA_FOV_DEG = 40
export const MAX_CAMERA_ASPECT = 4
export const MIN_CAMERA_ASPECT = 0.45

const PRESET_FRAMES: Record<CameraPresetId, PresetFrame> = {
  broadcast: { direction: [0, 0.58, 0.815], topDown: false },
  tactical: { direction: [0, 1, 0.12], topDown: true },
  touchline: { direction: [0, 0.16, 0.987], topDown: false },
  'end-to-end': { direction: [-0.94, 0.33, 0.08], topDown: false },
  'attacking-half': { direction: [0, 0.4, 0.916], topDown: false, half: 'attacking' },
  'defending-half': { direction: [0, 0.4, 0.916], topDown: false, half: 'defending' },
}

function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

/** Camera orientation for a preset, independent of pitch size. */
export function getCameraBasis(preset: CameraPresetId): CameraBasis {
  const frame = PRESET_FRAMES[preset]
  const forward = normalize([-frame.direction[0], -frame.direction[1], -frame.direction[2]])
  const worldUp: Vec3 = frame.topDown ? [0, 0, -1] : [0, 1, 0]
  const right = normalize(cross(forward, worldUp))
  const up = normalize(cross(right, forward))
  return { forward, right, up }
}

function safeAspect(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return 1.6
  return Math.min(MAX_CAMERA_ASPECT, Math.max(MIN_CAMERA_ASPECT, aspect))
}

/**
 * Solves the camera distance for a preset so the apron (plus goal height) stays
 * inside the frustum. For each framing point q and each axis, the NDC limit is
 * linear in distance d:
 *   |q_axis| ≤ (tanHalfAxis / padding) × (d + dot(q, forward))
 */
export function computeCameraPose(
  preset: CameraPresetId,
  dimensions: PitchDimensions,
  runOff: number,
  aspect: number,
  options: CameraPoseOptions = {},
): CameraPose {
  const fovDeg = options.fovDeg ?? CAMERA_FOV_DEG
  const padding = options.padding ?? 1.07
  const height = options.height ?? 0
  const frame = PRESET_FRAMES[preset]
  const direction = normalize(frame.direction)
  const { forward, right, up } = getCameraBasis(preset)
  const clampedAspect = safeAspect(aspect)
  const tanVertical = Math.tan((fovDeg * Math.PI) / 360)
  const tanHorizontal = tanVertical * clampedAspect

  const halfDirection = frame.half
    ? frame.half === 'attacking'
      ? (options.attackingDirection ?? 1)
      : -(options.attackingDirection ?? 1)
    : 0
  // The full-pitch target is the scene origin; half-pitch targets sit at the
  // centre of the requested half (+length/4 attacking, −length/4 defending).
  const targetX = halfDirection * (dimensions.length / 4)
  const halfX = frame.half ? dimensions.length / 4 + runOff : dimensions.length / 2 + runOff
  const halfZ = dimensions.width / 2 + runOff

  let distance = 2
  const levels = height > 0 ? [0, height] : [0]
  for (const level of levels) {
    for (const signX of [-1, 1]) {
      for (const signZ of [-1, 1]) {
        const point: Vec3 = [targetX + signX * halfX, level, signZ * halfZ]
        const relative: Vec3 = [point[0] - targetX, point[1], point[2]]
        const horizontal = Math.abs(dot(relative, right))
        const vertical = Math.abs(dot(relative, up))
        const depthOffset = dot(relative, forward)
        const neededForX = (horizontal * padding) / tanHorizontal - depthOffset
        const neededForY = (vertical * padding) / tanVertical - depthOffset
        distance = Math.max(distance, neededForX, neededForY)
      }
    }
  }

  // Never let the camera dip below a minimum eye height.
  const minHeight = frame.topDown ? 10 : 1.5
  if (direction[1] * distance < minHeight) {
    distance = minHeight / direction[1]
  }

  return {
    position: [
      targetX + direction[0] * distance,
      direction[1] * distance,
      direction[2] * distance,
    ],
    target: [targetX, 0, 0],
  }
}

export interface ProjectedPoint {
  x: number
  y: number
  depth: number
}

/** Projects a world point into normalised device coordinates for a preset framing. */
export function projectPointToNdc(
  point: Vec3,
  preset: CameraPresetId,
  pose: CameraPose,
  aspect: number,
  fovDeg = CAMERA_FOV_DEG,
): ProjectedPoint {
  const { forward, right, up } = getCameraBasis(preset)
  const relative: Vec3 = [
    point[0] - pose.position[0],
    point[1] - pose.position[1],
    point[2] - pose.position[2],
  ]
  const depth = dot(relative, forward)
  const clampedAspect = safeAspect(aspect)
  const tanVertical = Math.tan((fovDeg * Math.PI) / 360)
  const tanHorizontal = tanVertical * clampedAspect
  return {
    x: dot(relative, right) / (depth * tanHorizontal),
    y: dot(relative, up) / (depth * tanVertical),
    depth,
  }
}
