import { formationPointToGlobal, globalPointToFormation } from './coordinates'
import { attachedBallPoint, resolveBallPosition } from './ball'
import type { BallSnapCandidate, BallState } from './ball'
import type { NormalizedPoint, TeamSide } from './common'
import type { MatchFormatId } from './format.types'
import type { PitchDimensions } from './pitch'

export const SIMULATION_DEFAULT_FRAME_DURATION = 1.5
export const SIMULATION_MIN_FRAME_DURATION = 0.5
export const SIMULATION_MAX_FRAME_DURATION = 5
export const SIMULATION_MAX_FRAMES = 60

/** Compact keyframe: global normalized positions rounded to 2 decimals, no duplicated metadata. */
export interface SimulationKeyframe {
  id: string
  /** Seconds this frame remains active / animates toward the next keyframe (0.5–5 s). */
  duration: number
  /** Player id (assigned player, or slot id fallback) → [x, y] in global normalized pitch space. */
  players: Record<string, [number, number]>
  /** Ball position in global normalized space plus the player it is snapped to, when attached. */
  ball: { x: number; y: number; attachedPlayerId?: string }
  /** Equipment id → [x, y, rotationDegrees], omitted when no equipment was placed. */
  equipment?: Record<string, [number, number, number]>
  /** Only hidden drawing ids are stored; an omitted list means every drawing is visible. */
  hiddenDrawings?: string[]
}

export interface SimulationTimeline {
  frames: SimulationKeyframe[]
}

export interface SimulationPose {
  players: Record<string, [number, number]>
  ball: { x: number; y: number; attachedPlayerId?: string }
  equipment: Record<string, [number, number, number]>
  hiddenDrawings: string[]
}

type TeamWorkspace = {
  format: MatchFormatId
  pitch: { dimensions: PitchDimensions }
  home: { lineup: Array<{ id: string; label: string; playerId: string | null; x: number; y: number }> }
  away: { lineup: Array<{ id: string; label: string; playerId: string | null; x: number; y: number }> }
  equipment?: Array<{ id: string; x: number; y: number; rotation: number }>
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
  options: { id: string; duration?: number; hiddenDrawings?: readonly string[] },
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
  const hidden = options.hiddenDrawings?.filter(Boolean) ?? []
  return {
    id: options.id,
    duration: clampFrameDuration(options.duration ?? SIMULATION_DEFAULT_FRAME_DURATION),
    players,
    ball: { x: round2(resolved.x), y: round2(resolved.y), ...(attached ? { attachedPlayerId: attached } : {}) },
    ...(equipment ? { equipment } : {}),
    ...(hidden.length ? { hiddenDrawings: [...new Set(hidden)] } : {}),
  }
}

export function clampFrameDuration(duration: number): number {
  if (!Number.isFinite(duration)) return SIMULATION_DEFAULT_FRAME_DURATION
  return Math.round(Math.min(SIMULATION_MAX_FRAME_DURATION, Math.max(SIMULATION_MIN_FRAME_DURATION, duration)) * 10) / 10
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
  return {
    players: frame.players,
    ball: { x: resolved.x, y: resolved.y, ...(frame.ball.attachedPlayerId ? { attachedPlayerId: frame.ball.attachedPlayerId } : {}) },
    equipment: frame.equipment ?? {},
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

export function interpolatePoses(from: SimulationPose, to: SimulationPose, linearProgress: number): SimulationPose {
  const t = easeInOutCubic(linearProgress)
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
  return {
    players,
    ball: {
      x: from.ball.x + (to.ball.x - from.ball.x) * t,
      y: from.ball.y + (to.ball.y - from.ball.y) * t,
    },
    equipment,
    hiddenDrawings: t < 0.5 ? from.hiddenDrawings : to.hiddenDrawings,
  }
}

export interface PoseAtTime {
  frameIndex: number
  linearProgress: number
  pose: SimulationPose
}

/** Static or interpolated pose for a playhead time in timeline seconds (sum of frame durations). */
export function poseAtTimelineTime(
  frames: readonly SimulationKeyframe[],
  timeSeconds: number,
  workspace: TeamWorkspace,
  dimensions: PitchDimensions,
): PoseAtTime | null {
  if (!frames.length) return null
  const times = frameStartTimes(frames)
  const total = timelineDurationSeconds(frames)
  const clampedTime = Math.min(Math.max(0, timeSeconds), Math.max(0, total - 0.000001))
  let index = 0
  for (let i = 0; i < frames.length; i += 1) {
    if (times[i]! <= clampedTime + 0.000001) index = i
    else break
  }
  const frame = frames[index]!
  const next = frames[index + 1] ?? frame
  const local = Math.min(1, Math.max(0, (clampedTime - times[index]!) / clampFrameDuration(frame.duration)))
  const from = poseFromKeyframe(frame, workspace, dimensions)
  const to = index + 1 < frames.length ? poseFromKeyframe(next, workspace, dimensions) : from
  return { frameIndex: index, linearProgress: local, pose: interpolatePoses(from, to, local) }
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
