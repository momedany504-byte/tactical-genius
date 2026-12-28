import { formationPointToGlobal, globalPointToFormation } from './coordinates.js'
import { attachedBallPoint, resolveBallPosition } from './ball.js'
import type { BallSnapCandidate, BallState } from './ball.js'
import type { NormalizedPoint, TeamSide } from './common.js'
import type { MatchFormatId } from './format.types.js'
import type { PitchDimensions } from './pitch.js'
import type { TrainingEquipmentItem } from './equipment.js'

export const SIMULATION_DEFAULT_FRAME_DURATION = 1.5
export const SIMULATION_MIN_FRAME_DURATION = 0.5
export const SIMULATION_MAX_FRAME_DURATION = 5
export const SIMULATION_MAX_FRAMES = 60
/** Optional pause at the start of a keyframe before the transition to the next one begins. */
export const SIMULATION_HOLD_MAX_SECONDS = 5
/** Free balls travelling at least this far are lofted in a realistic arc. */
export const BALL_LOFT_MIN_DISTANCE_METERS = 8
/** Apex height of a long lofted ball in metres. */
export const BALL_LOFT_MAX_HEIGHT_METERS = 2.4
/** Visual rolling radius used to convert ground travel into ball spin (radians). */
export const BALL_ROLL_RADIUS_METERS = 0.75

/** Compact keyframe: global normalized positions rounded to 2 decimals, no duplicated metadata. */
export interface SimulationKeyframe {
  id: string
  /** Seconds this frame remains active / animates toward the next keyframe (0.5–5 s). */
  duration: number
  /** Optional hold (seconds) at the start of `duration` before motion toward the next keyframe starts. */
  hold?: number
  /** Player id (assigned player, or slot id fallback) → [x, y] in global normalized pitch space. */
  players: Record<string, [number, number]>
  /** Ball position in global normalized space plus the player it is snapped to, when attached. */
  ball: { x: number; y: number; attachedPlayerId?: string }
  /** Equipment id → [x, y, rotationDegrees], omitted when no equipment was placed. */
  equipment?: Record<string, [number, number, number]>
  /** Extra-ball equipment id → active player key it is snapped to in this keyframe. */
  equipmentAttachments?: Record<string, string>
  /** Only hidden drawing ids are stored; an omitted list means every drawing is visible. */
  hiddenDrawings?: string[]
}

export interface SimulationTimeline {
  frames: SimulationKeyframe[]
}

/** Ball flight and rolling state applied on top of the interpolated ground position. */
export interface SimulationBallMotion {
  /** Height above the resting ball centre in metres (0 while grounded or dribbled). */
  elevation: number
  /** Accumulated rolling angle in radians along the timeline. */
  roll: number
  /** Ground-plane roll axis as `[rotationXFactor, rotationZFactor]` for the ball's travel direction. */
  axis: [number, number]
}

export interface SimulationPose {
  players: Record<string, [number, number]>
  ball: { x: number; y: number; attachedPlayerId?: string }
  equipment: Record<string, [number, number, number]>
  /** Extra-ball equipment id → active player key it is snapped to. */
  equipmentAttachments?: Record<string, string>
  hiddenDrawings: string[]
  /** Player key → world yaw in radians for the figure front (+Z), facing travel direction, ball or goal. */
  facing?: Record<string, number>
  /** Optional loft/spin state for the match ball. */
  ballMotion?: SimulationBallMotion
}

type TeamWorkspace = {
  format: MatchFormatId
  pitch: { dimensions: PitchDimensions }
  home: { lineup: Array<{ id: string; label: string; playerId: string | null; x: number; y: number }> }
  away: { lineup: Array<{ id: string; label: string; playerId: string | null; x: number; y: number }> }
  equipment?: Array<{ id: string; x: number; y: number; rotation: number; type?: string; attachedPlayerId?: string | null }>
  drawings?: Array<{ id: string }>
}

const round2 = (value: number): number => Math.round(value * 100) / 100

/** Player key used by keyframes and `attachedPlayerId`: assigned player id, falling back to slot id. */
export function simulationPlayerKey(slot: { id: string; playerId: string | null }): string {
  return slot.playerId ?? slot.id
}

export function playerCandidatesFromWorkspace(
  workspace: TeamWorkspace,
  playerPositions?: Readonly<Record<string, [number, number] | readonly [number, number]>>,
): BallSnapCandidate[] {
  const candidates: BallSnapCandidate[] = []
  for (const side of ['home', 'away'] as const) {
    for (const slot of workspace[side].lineup) {
      const key = simulationPlayerKey(slot)
      const override = playerPositions?.[key]
      const point = override ? { x: override[0], y: override[1] } : formationPointToGlobal(slot, side)
      if (slot.playerId || override) candidates.push({ id: key, side, x: point.x, y: point.y })
    }
  }
  return candidates
}

export function resolveKeyframeBall(frame: Pick<SimulationKeyframe, 'players' | 'ball'>, workspace: TeamWorkspace, dimensions: PitchDimensions): NormalizedPoint {
  const candidates = playerCandidatesFromWorkspace(workspace, frame.players)
  return resolveBallPosition({ x: frame.ball.x, y: frame.ball.y, attachedPlayerId: frame.ball.attachedPlayerId }, candidates, dimensions)
}

/** Captures the visible editor state as a compact keyframe snapshot. */
export function captureSimulationFrame(
  workspace: TeamWorkspace & { ball?: BallState; simulation?: SimulationTimeline },
  options: { id: string; duration?: number; hold?: number; hiddenDrawings?: readonly string[] },
): SimulationKeyframe {
  const dimensions = workspace.pitch.dimensions
  const players: Record<string, [number, number]> = {}
  for (const side of ['home', 'away'] as const) {
    for (const slot of workspace[side].lineup) {
      if (!slot.playerId) continue
      const point = formationPointToGlobal(slot, side)
      players[slot.playerId] = [round2(point.x), round2(point.y)]
    }
  }
  const candidates = playerCandidatesFromWorkspace(workspace, players)
  const baseBall = workspace.ball ?? { x: 0.5, y: 0.5 }
  const resolved = resolveBallPosition(baseBall, candidates, dimensions)
  const attached = baseBall.attachedPlayerId && candidates.some((candidate) => candidate.id === baseBall.attachedPlayerId)
    ? baseBall.attachedPlayerId
    : undefined
  const equipment = workspace.equipment?.length
    ? Object.fromEntries(workspace.equipment.map((item) => [item.id, [round2(item.x), round2(item.y), round2(item.rotation)] as [number, number, number]]))
    : undefined
  const equipmentAttachments = activeExtraBallAttachments(workspace)
  const hidden = options.hiddenDrawings?.filter(Boolean) ?? []
  const duration = clampFrameDuration(options.duration ?? SIMULATION_DEFAULT_FRAME_DURATION)
  const hold = clampFrameHold(options.hold, duration)
  return {
    id: options.id,
    duration,
    ...(hold > 0 ? { hold } : {}),
    players,
    ball: { x: round2(resolved.x), y: round2(resolved.y), ...(attached ? { attachedPlayerId: attached } : {}) },
    ...(equipment ? { equipment } : {}),
    ...(equipmentAttachments ? { equipmentAttachments } : {}),
    ...(hidden.length ? { hiddenDrawings: [...new Set(hidden)] } : {}),
  }
}

/** Assigned player keys (player id, or slot id fallback) currently active in the workspace. */
export function activeSimulationPlayerKeys(workspace: TeamWorkspace): Set<string> {
  const keys = new Set<string>()
  for (const side of ['home', 'away'] as const) {
    for (const slot of workspace[side].lineup) {
      if (slot.playerId) keys.add(simulationPlayerKey(slot))
    }
  }
  return keys
}

/**
 * Snapped extra-ball equipment for the workspace, restricted to balls that are
 * bound to a player who is actually active (assigned) in the lineup.
 */
export function activeExtraBallAttachments(workspace: TeamWorkspace): Record<string, string> | undefined {
  const active = activeSimulationPlayerKeys(workspace)
  const entries = (workspace.equipment ?? []).flatMap((item) => (
    item.type === 'extra-ball' && item.attachedPlayerId && active.has(item.attachedPlayerId)
      ? [[item.id, item.attachedPlayerId] as const]
      : []
  ))
  return entries.length ? Object.fromEntries(entries) : undefined
}

/**
 * Keeps snapped extra balls at the attached active player's foot after lineup
 * edits, and detaches balls whose player is no longer an active/assigned slot.
 */
export function syncWorkspaceExtraBallAttachments<
  T extends {
    pitch: { dimensions: PitchDimensions }
    home: { lineup: Array<{ id: string; playerId: string | null; x: number; y: number }> }
    away: { lineup: Array<{ id: string; playerId: string | null; x: number; y: number }> }
    equipment?: TrainingEquipmentItem[]
  },
>(workspace: T): T {
  const items = workspace.equipment
  if (!items?.some((item) => item.type === 'extra-ball' && item.attachedPlayerId)) return workspace
  let changed = false
  const next = items.map((item) => {
    if (item.type !== 'extra-ball' || !item.attachedPlayerId) return item
    const attached = (['home', 'away'] as const).flatMap((side) =>
      workspace[side].lineup.filter((slot) => slot.playerId).map((slot) => ({ side, slot })),
    ).find(({ slot }) => simulationPlayerKey(slot) === item.attachedPlayerId)
    if (!attached) {
      changed = true
      const { attachedPlayerId: _detached, ...free } = item
      void _detached
      return free
    }
    const point = formationPointToGlobal(attached.slot, attached.side)
    const foot = attachedBallPoint(point, attached.side, workspace.pitch.dimensions)
    if (item.x === foot.x && item.y === foot.y) return item
    changed = true
    return { ...item, x: foot.x, y: foot.y }
  })
  return changed ? { ...workspace, equipment: next } : workspace
}

export function clampFrameDuration(duration: number): number {
  if (!Number.isFinite(duration)) return SIMULATION_DEFAULT_FRAME_DURATION
  return Math.round(Math.min(SIMULATION_MAX_FRAME_DURATION, Math.max(SIMULATION_MIN_FRAME_DURATION, duration)) * 10) / 10
}

/** Keyframe hold stays inside the frame's own duration (0 = move immediately). */
export function clampFrameHold(hold: number | undefined, duration: number): number {
  if (hold === undefined || !Number.isFinite(hold)) return 0
  const max = clampFrameDuration(duration)
  return Math.round(Math.min(max, Math.max(0, hold)) * 10) / 10
}

/** Seconds of a frame used for motion toward the next keyframe (duration minus the hold). */
export function frameMotionSeconds(frame: Pick<SimulationKeyframe, 'duration' | 'hold'>): number {
  const duration = clampFrameDuration(frame.duration)
  return Math.max(0, duration - clampFrameHold(frame.hold, duration))
}

export function frameStartTimes(frames: readonly Pick<SimulationKeyframe, 'duration'>[]): number[] {
  const times: number[] = []
  let total = 0
  for (const frame of frames) {
    times.push(total)
    total += clampFrameDuration(frame.duration)
  }
  return times
}

export function timelineDurationSeconds(frames: readonly Pick<SimulationKeyframe, 'duration'>[]): number {
  return frames.reduce((sum, frame) => sum + clampFrameDuration(frame.duration), 0)
}

/** Returns a frame pose with the ball resolved to the attached player's live foot position. */
export function poseFromKeyframe(frame: SimulationKeyframe, workspace: TeamWorkspace, dimensions: PitchDimensions): SimulationPose {
  const resolved = resolveKeyframeBall(frame, workspace, dimensions)
  const equipmentAttachments = frame.equipmentAttachments
    ? Object.fromEntries(Object.entries(frame.equipmentAttachments).filter(([, playerKey]) => Boolean(frame.players[playerKey])))
    : undefined
  return {
    players: frame.players,
    ball: { x: resolved.x, y: resolved.y, ...(frame.ball.attachedPlayerId ? { attachedPlayerId: frame.ball.attachedPlayerId } : {}) },
    equipment: frame.equipment ?? {},
    ...(equipmentAttachments && Object.keys(equipmentAttachments).length ? { equipmentAttachments } : {}),
    hiddenDrawings: frame.hiddenDrawings ?? [],
  }
}

export function applyPoseToWorkspace<T extends TeamWorkspace & { ball?: BallState }>(workspace: T, pose: SimulationPose): T {
  const team = (side: TeamSide) => ({
    ...workspace[side],
    lineup: workspace[side].lineup.map((slot) => {
      const key = simulationPlayerKey(slot)
      const posePoint = pose.players[key]
      if (!posePoint) return slot
      const relative = globalPointToFormation({ x: posePoint[0], y: posePoint[1] }, side)
      return { ...slot, x: relative.x, y: relative.y }
    }),
  })
  const equipment = workspace.equipment?.map((item) => {
    const poseEquipment = pose.equipment[item.id]
    return poseEquipment ? { ...item, x: poseEquipment[0], y: poseEquipment[1], rotation: poseEquipment[2] } : item
  })
  return {
    ...workspace,
    home: team('home'),
    away: team('away'),
    ...(equipment ? { equipment } : {}),
    ball: { x: pose.ball.x, y: pose.ball.y, ...(pose.ball.attachedPlayerId ? { attachedPlayerId: pose.ball.attachedPlayerId } : {}) },
  } as T
}

/** Ease-in-out cubic timing: slow start, fast middle, slow finish. */
export function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2
}

/** Ease-out quadratic: fastest at the start, decelerating to rest (rolling ball / shot). */
export function easeOutQuad(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return 1 - (1 - clamped) * (1 - clamped)
}

/** Ease-out cubic: fast start with a softer finish. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return 1 - Math.pow(1 - clamped, 3)
}

/** World yaw (radians) that points a figure whose front is +Z along the ground vector (dx, dz). */
export function facingYawFromDelta(dx: number, dz: number): number {
  return Math.atan2(dx, dz)
}

/** Home teams attack +X (yaw +π/2); away teams attack −X (yaw −π/2) with +Z as the model front. */
export function defaultFacingYaw(side: TeamSide): number {
  return side === 'home' ? Math.PI / 2 : -Math.PI / 2
}

/** Signed shortest angular delta in (-π, π] that turns `from` into `to`. */
export function shortestAngleDelta(from: number, to: number): number {
  const tau = Math.PI * 2
  return ((((to - from + Math.PI) % tau) + tau) % tau) - Math.PI
}

/** Interpolates two angles along the shortest arc. */
export function interpolateAngle(from: number, to: number, progress: number): number {
  return from + shortestAngleDelta(from, to) * progress
}

/** Uniform Catmull-Rom spline point at `t` (0–1) between p1 and p2 with neighbours p0 and p3. */
export function catmullRomPoint(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
  t: number,
): [number, number] {
  const t2 = t * t
  const t3 = t2 * t
  const axis = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
  return [axis(p0[0], p1[0], p2[0], p3[0]), axis(p0[1], p1[1], p2[1], p3[1])]
}

/** Apex height (metres) of a free ball lofted over `distanceMeters`; 0 for short passes. */
export function ballLoftHeight(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters < BALL_LOFT_MIN_DISTANCE_METERS) return 0
  return Math.min(BALL_LOFT_MAX_HEIGHT_METERS, (distanceMeters - BALL_LOFT_MIN_DISTANCE_METERS) * 0.09)
}

function blendPoses(from: SimulationPose, to: SimulationPose, eased: number, ballProgress: number): SimulationPose {
  const t = eased
  const players: Record<string, [number, number]> = {}
  for (const id of new Set([...Object.keys(from.players), ...Object.keys(to.players)])) {
    const a = from.players[id] ?? to.players[id]
    const b = to.players[id] ?? from.players[id]
    if (!a || !b) continue
    players[id] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }
  const equipment: Record<string, [number, number, number]> = {}
  for (const id of new Set([...Object.keys(from.equipment), ...Object.keys(to.equipment)])) {
    const a = from.equipment[id] ?? to.equipment[id]
    const b = to.equipment[id] ?? from.equipment[id]
    if (!a || !b) continue
    const rotationDelta = ((b[2] - a[2] + 540) % 360) - 180
    equipment[id] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ((a[2] + rotationDelta * t) % 360 + 360) % 360]
  }
  const facing = from.facing || to.facing
    ? Object.fromEntries(
        [...new Set([...Object.keys(from.facing ?? {}), ...Object.keys(to.facing ?? {})])].flatMap((id) => {
          const a = from.facing?.[id]
          const b = to.facing?.[id]
          if (a === undefined && b === undefined) return []
          if (a === undefined) return [[id, b!] as const]
          if (b === undefined) return [[id, a] as const]
          return [[id, interpolateAngle(a, b, t)] as const]
        }),
      )
    : undefined
  const ballMotion: SimulationBallMotion | undefined = from.ballMotion || to.ballMotion
    ? {
        elevation: (from.ballMotion?.elevation ?? 0) + ((to.ballMotion?.elevation ?? 0) - (from.ballMotion?.elevation ?? 0)) * ballProgress,
        roll: (from.ballMotion?.roll ?? 0) + ((to.ballMotion?.roll ?? 0) - (from.ballMotion?.roll ?? 0)) * ballProgress,
        axis: to.ballMotion?.axis ?? from.ballMotion?.axis ?? [0, -1],
      }
    : undefined
  return {
    players,
    ball: {
      x: from.ball.x + (to.ball.x - from.ball.x) * ballProgress,
      y: from.ball.y + (to.ball.y - from.ball.y) * ballProgress,
    },
    equipment,
    ...(from.equipmentAttachments || to.equipmentAttachments
      ? { equipmentAttachments: t < 0.5 ? from.equipmentAttachments ?? {} : to.equipmentAttachments ?? {} }
      : {}),
    hiddenDrawings: t < 0.5 ? from.hiddenDrawings : to.hiddenDrawings,
    ...(facing && Object.keys(facing).length ? { facing } : {}),
    ...(ballMotion ? { ballMotion } : {}),
  }
}

export function interpolatePoses(from: SimulationPose, to: SimulationPose, linearProgress: number): SimulationPose {
  const t = easeInOutCubic(linearProgress)
  return blendPoses(from, to, t, t)
}

export interface PoseAtTime {
  frameIndex: number
  linearProgress: number
  pose: SimulationPose
}

/**
 * Precomputed timeline data so playback can sample a pose every animation
 * frame without re-deriving keyframe poses, splines or facing tables.
 */
export interface CompiledSimulationTimeline {
  frames: readonly SimulationKeyframe[]
  dimensions: PitchDimensions
  times: number[]
  totalDurationSeconds: number
  poses: SimulationPose[]
  playerIds: string[]
  sides: Record<string, TeamSide>
  positionsByPlayer: Record<string, Array<[number, number] | undefined>>
  facingByFrame: Array<Record<string, number>>
  rollBase: number[]
  axisBySegment: Array<[number, number]>
  travelBySegment: number[]
}

function simulationSideMap(workspace: TeamWorkspace): Map<string, TeamSide> {
  const sides = new Map<string, TeamSide>()
  for (const side of ['home', 'away'] as const) {
    for (const slot of workspace[side].lineup) sides.set(simulationPlayerKey(slot), side)
  }
  return sides
}

/** Precomputes keyframe poses, spline neighbours, facing yaws and ball roll data once per timeline edit. */
export function compileSimulationTimeline(
  frames: readonly SimulationKeyframe[],
  workspace: TeamWorkspace,
  dimensions: PitchDimensions,
): CompiledSimulationTimeline {
  const times = frameStartTimes(frames)
  const totalDurationSeconds = timelineDurationSeconds(frames)
  const poses = frames.map((entry) => poseFromKeyframe(entry, workspace, dimensions))
  const sideMap = simulationSideMap(workspace)
  const sides: Record<string, TeamSide> = {}
  const playerIds = new Set<string>()
  for (const pose of poses) for (const id of Object.keys(pose.players)) playerIds.add(id)
  const positionsByPlayer: Record<string, Array<[number, number] | undefined>> = {}
  for (const id of playerIds) {
    const side = sideMap.get(id)
    if (side) sides[id] = side
    positionsByPlayer[id] = poses.map((pose) => pose.players[id])
  }

  const rollBase: number[] = [0]
  const axisBySegment: Array<[number, number]> = []
  const travelBySegment: number[] = []
  for (let i = 0; i < Math.max(0, poses.length - 1); i += 1) {
    const a = poses[i]!.ball
    const b = poses[i + 1]!.ball
    const dx = (b.x - a.x) * dimensions.length
    const dz = (b.y - a.y) * dimensions.width
    const travelled = Math.hypot(dx, dz)
    travelBySegment.push(travelled)
    rollBase.push((rollBase[i] ?? 0) + travelled / BALL_ROLL_RADIUS_METERS)
    // Rolling toward (dx, dz): +Z travel spins around +X, +X travel spins around −Z.
    axisBySegment.push(travelled > 1e-6 ? [dz / travelled, -dx / travelled] : [0, -1])
  }

  const facingByFrame: Array<Record<string, number>> = poses.map((pose, frameIndex) => {
    const facing: Record<string, number> = {}
    for (const id of playerIds) {
      const yaw = facingYawAtKeyframe(positionsByPlayer[id]!, frameIndex, pose.ball, sides[id], dimensions, frameIndex === 0)
      if (yaw !== undefined) facing[id] = yaw
    }
    return facing
  })

  return {
    frames,
    dimensions,
    times,
    totalDurationSeconds,
    poses,
    playerIds: [...playerIds],
    sides,
    positionsByPlayer,
    facingByFrame,
    rollBase,
    axisBySegment,
    travelBySegment,
  }
}

/** Samples an interpolated pose (spline paths, eased timing, facing yaw, loft & spin) from a compiled timeline. */
export function sampleCompiledTimeline(
  compiled: CompiledSimulationTimeline,
  timeSeconds: number,
): PoseAtTime | null {
  const { frames, poses, times, dimensions } = compiled
  if (!frames.length || !poses.length) return null
  const clampedTime = Math.min(Math.max(0, timeSeconds), Math.max(0, compiled.totalDurationSeconds - 0.000001))
  let index = 0
  for (let i = 0; i < frames.length; i += 1) {
    if (times[i]! <= clampedTime + 0.000001) index = i
    else break
  }
  const frame = frames[index]!
  const duration = clampFrameDuration(frame.duration)
  const hold = clampFrameHold(frame.hold, duration)
  const localTime = Math.max(0, clampedTime - times[index]!)
  const motionSeconds = Math.max(0, duration - hold)
  const local = motionSeconds > 0.0001 ? Math.min(1, Math.max(0, (localTime - hold) / motionSeconds)) : 0
  const from = poses[index]!
  const hasNext = index + 1 < frames.length
  const to = hasNext ? poses[index + 1]! : from

  const segment = Math.min(index, Math.max(0, compiled.axisBySegment.length - 1))
  const axis = compiled.axisBySegment[segment] ?? ([0, -1] as [number, number])
  const baseRoll = compiled.rollBase[index] ?? 0
  const facingStart = compiled.facingByFrame[index] ?? {}

  if (!hasNext || local <= 0) {
    return {
      frameIndex: index,
      linearProgress: 0,
      pose: {
        ...from,
        ...(Object.keys(facingStart).length ? { facing: { ...facingStart } } : {}),
        ballMotion: { elevation: 0, roll: baseRoll, axis },
      },
    }
  }

  const eased = easeInOutCubic(local)
  const nextFrame = frames[index + 1]!
  const ballTravelMeters = compiled.travelBySegment[index] ?? 0
  const ballFree = !frame.ball.attachedPlayerId && !nextFrame.ball.attachedPlayerId
  // A free ball on the ground decelerates (fast release, slower arrival), even
  // on short passes; dribbled balls follow the feet with the shared easing.
  const ballProgress = ballFree ? easeOutQuad(local) : eased
  const apex = ballFree ? ballLoftHeight(ballTravelMeters) : 0
  const elevation = apex > 0 ? 4 * local * (1 - local) * apex : 0
  const roll = baseRoll + (ballTravelMeters * ballProgress) / BALL_ROLL_RADIUS_METERS
  const blended = blendPoses(from, to, eased, ballProgress)

  const players: Record<string, [number, number]> = { ...blended.players }
  const facingEnd = compiled.facingByFrame[index + 1] ?? {}
  const facing: Record<string, number> = {}
  for (const id of compiled.playerIds) {
    const positions = compiled.positionsByPlayer[id]!
    const a = positions[index]
    const b = positions[index + 1]
    if (a && b) {
      const before = positions[index - 1] ?? a
      const after = positions[index + 2] ?? b
      // Catmull-Rom needs a third keyframe contributing to the path; two-frame moves stay straight.
      const spline = poses.length >= 3 && (positions[index - 1] !== undefined || positions[index + 2] !== undefined)
      const point: [number, number] = spline
        ? catmullRomPoint(before, a, b, after, eased)
        : [a[0] + (b[0] - a[0]) * eased, a[1] + (b[1] - a[1]) * eased]
      players[id] = [Math.min(1, Math.max(0, point[0])), Math.min(1, Math.max(0, point[1]))]
    }
    const yawStart = facingStart[id]
    const yawEnd = facingEnd[id]
    if (yawStart !== undefined && yawEnd !== undefined) facing[id] = interpolateAngle(yawStart, yawEnd, eased)
    else if (yawStart !== undefined) facing[id] = yawStart
    else if (yawEnd !== undefined) facing[id] = yawEnd
  }

  // A ball dribbled by the same player through both keyframes rides the player's (possibly curved) path.
  let ball: SimulationPose['ball'] = blended.ball
  const attachedId = frame.ball.attachedPlayerId
  if (attachedId && nextFrame.ball.attachedPlayerId === attachedId) {
    const carrier = players[attachedId]
    const side = compiled.sides[attachedId]
    if (carrier && side) {
      const foot = attachedBallPoint({ x: carrier[0], y: carrier[1] }, side, dimensions)
      ball = { x: foot.x, y: foot.y }
    }
  }

  // Extra balls snapped to the same player in both keyframes ride that player's interpolated foot too.
  let equipment = blended.equipment
  const attachments = blended.equipmentAttachments
  if (attachments && Object.keys(attachments).length) {
    let nextEquipment: Record<string, [number, number, number]> | null = null
    for (const [equipmentId, playerKey] of Object.entries(attachments)) {
      if (from.equipmentAttachments?.[equipmentId] !== playerKey || to.equipmentAttachments?.[equipmentId] !== playerKey) continue
      const holder = players[playerKey]
      const side = compiled.sides[playerKey]
      const existing = (nextEquipment ?? equipment)[equipmentId]
      if (!holder || !side || !existing) continue
      const foot = attachedBallPoint({ x: holder[0], y: holder[1] }, side, dimensions)
      nextEquipment ??= { ...equipment }
      nextEquipment[equipmentId] = [foot.x, foot.y, existing[2]]
    }
    if (nextEquipment) equipment = nextEquipment
  }

  return {
    frameIndex: index,
    linearProgress: local,
    pose: {
      ...blended,
      players,
      ball,
      equipment,
      ...(Object.keys(facing).length ? { facing } : {}),
      ballMotion: { elevation, roll, axis },
    },
  }
}

/**
 * Facing yaw at one keyframe: travel direction from the neighbouring keyframes
 * when the player is moving, otherwise toward the ball when it is nearby, and
 * finally the team's attacking direction (+X home / −X away).
 */
function facingYawAtKeyframe(
  positions: ReadonlyArray<[number, number] | undefined>,
  index: number,
  ball: { x: number; y: number },
  side: TeamSide | undefined,
  dimensions: PitchDimensions,
  initial = false,
): number | undefined {
  const here = positions[index]
  if (!here) return undefined
  const previous = positions[index - 1] ?? here
  const next = positions[index + 1] ?? here
  const dx = (next[0] - previous[0]) * dimensions.length
  const dz = (next[1] - previous[1]) * dimensions.width
  if (Math.hypot(dx, dz) > 0.6) return Math.atan2(dx, dz)
  // The opening frame still faces the opponent's goal unless the player is
  // already moving; the ball only turns stationary players after play starts.
  if (initial) return defaultFacingYaw(side ?? 'home')
  const bx = (ball.x - here[0]) * dimensions.length
  const bz = (ball.y - here[1]) * dimensions.width
  const ballDistance = Math.hypot(bx, bz)
  if (ballDistance > 0.2 && ballDistance <= 16) return Math.atan2(bx, bz)
  return defaultFacingYaw(side ?? 'home')
}

/** Static or interpolated pose for a playhead time in timeline seconds (sum of frame durations). */
export function poseAtTimelineTime(
  frames: readonly SimulationKeyframe[],
  timeSeconds: number,
  workspace: TeamWorkspace,
  dimensions: PitchDimensions,
): PoseAtTime | null {
  if (!frames.length) return null
  return sampleCompiledTimeline(compileSimulationTimeline(frames, workspace, dimensions), timeSeconds)
}

/** Keeps a persisted workspace ball locked to its attached player's foot after lineup edits. */
export function syncWorkspaceBallPosition<T extends TeamWorkspace & { ball?: BallState }>(workspace: T): T {
  if (!workspace.ball?.attachedPlayerId) return workspace
  const candidates = playerCandidatesFromWorkspace(workspace)
  const attached = candidates.find((candidate) => candidate.id === workspace.ball!.attachedPlayerId)
  if (!attached) {
    const { attachedPlayerId: _removed, ...rest } = workspace.ball
    void _removed
    return { ...workspace, ball: rest }
  }
  const foot = attachedBallPoint(attached, attached.side, workspace.pitch.dimensions)
  return { ...workspace, ball: { ...workspace.ball, x: foot.x, y: foot.y } }
}

/** Ball position (global normalized) that follows the attached player's foot when snapped. */
export function resolvedWorkspaceBall(workspace: TeamWorkspace & { ball?: BallState }): BallState {
  const candidates = playerCandidatesFromWorkspace(workspace)
  const raw = workspace.ball ?? { x: 0.5, y: 0.5 }
  const position = resolveBallPosition(raw, candidates, workspace.pitch.dimensions)
  const attached = raw.attachedPlayerId && candidates.some((candidate) => candidate.id === raw.attachedPlayerId)
    ? raw.attachedPlayerId
    : undefined
  return { x: position.x, y: position.y, ...(attached ? { attachedPlayerId: attached } : {}) }
}
