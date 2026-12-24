import { poseAtTimelineTime, simulationPlayerKey, timelineDurationSeconds } from '@/domain'
import type { NormalizedPoint, SessionWorkspace, SimulationKeyframe, SimulationPose, TeamSide, TrainingEquipmentItem } from '@/domain'
import { SIMULATION_ENGINE_VERSION } from '@/domain/simulation'
import type {
  SimulationFrame,
  SimulationPosition,
  SimulationRun,
  SimulationRunSource,
  SimulationScenario,
  SimulationTeamMetrics,
} from '@/domain/simulation'

interface FrameParticipant {
  participantId: string
  key: string
  side: TeamSide
  start: NormalizedPoint
}

/** Studio keyframes are sampled at display refresh rate so playback never snaps keyframe-to-keyframe. */
export const STUDIO_KEYFRAME_PLAYBACK_FPS = 60

function emptyMetrics(): SimulationTeamMetrics {
  return {
    possessionSeconds: 0,
    attemptedPasses: 0,
    completedPasses: 0,
    turnoversWon: 0,
    presses: 0,
    finalThirdEntries: 0,
    zoneEntries: 0,
    distanceMeters: 0,
  }
}

/** The saved Simulation Mode keyframes on a Studio workspace, if any. */
export function studioKeyframesFromWorkspace(workspace: Pick<SessionWorkspace, 'simulation'>): readonly SimulationKeyframe[] {
  return workspace.simulation?.frames ?? []
}

export function hasStudioKeyframes(workspace: Pick<SessionWorkspace, 'simulation'>): boolean {
  return studioKeyframesFromWorkspace(workspace).length > 0
}

/** Source used by playback badges; saved keyframes take precedence over the procedural fallback. */
export function playbackSourceForWorkspace(
  workspace: Pick<SessionWorkspace, 'simulation'>,
  runSource?: SimulationRunSource | null,
): SimulationRunSource {
  if (hasStudioKeyframes(workspace)) return 'studio-keyframes'
  return runSource ?? 'auto-match-simulation'
}

export function simulationSourceFor(
  scenario: Pick<SimulationScenario, 'workspace'>,
  run?: Pick<SimulationRun, 'source'> | null,
): SimulationRunSource {
  return playbackSourceForWorkspace(scenario.workspace, run?.source)
}

/**
 * Converts one sampled Studio pose (already interpolated by the shared
 * `poseAtTimelineTime` helper used by Simulation Mode) into the
 * SimulationFrame shape consumed by Match Simulator, Performance Analysis and
 * video export. Coordinates are converted from normalized pitch space to metres.
 */
function frameFromPose(
  pose: SimulationPose,
  index: number,
  time: number,
  scenario: SimulationScenario,
  participants: readonly FrameParticipant[],
): SimulationFrame {
  const { length, width } = scenario.workspace.pitch.dimensions
  const normalizedPlayer = (entry: FrameParticipant): [number, number] => pose.players[entry.key] ?? [entry.start.x, entry.start.y]
  const players: Array<SimulationPosition & { id: string }> = participants.map((entry) => {
    const normalized = normalizedPlayer(entry)
    const point = { x: normalized[0], y: normalized[1] }
    return { id: entry.participantId, x: point.x * length, y: point.y * width }
  })
  const ball = { x: pose.ball.x * length, y: pose.ball.y * width }

  let nearest: FrameParticipant | null = null
  let nearestDistance = Number.POSITIVE_INFINITY
  for (const entry of participants) {
    const point = normalizedPlayer(entry)
    const dx = (point[0] - pose.ball.x) * length
    const dy = (point[1] - pose.ball.y) * width
    const distance = Math.hypot(dx, dy)
    if (distance < nearestDistance) {
      nearest = entry
      nearestDistance = distance
    }
  }

  return {
    tick: index,
    time,
    ball,
    possession: nearest?.side ?? scenario.possession,
    carrierId: nearest?.participantId ?? null,
    players,
    hiddenDrawings: [...pose.hiddenDrawings],
    equipment: { ...pose.equipment },
  }
}

/**
 * Builds a playable run from saved Studio keyframes, or returns null when the
 * scenario has none (the caller then uses the procedural rule engine).
 */
export function runFromStudioKeyframes(scenario: SimulationScenario): SimulationRun | null {
  const keyframes = studioKeyframesFromWorkspace(scenario.workspace)
  if (!keyframes.length) return null

  const participants: FrameParticipant[] = scenario.participants.map((participant) => {
    const slot = scenario.workspace[participant.side].lineup.find((entry) => entry.id === participant.slotId)
    return {
      participantId: participant.id,
      key: slot ? simulationPlayerKey(slot) : participant.playerId,
      side: participant.side,
      start: participant.start,
    }
  })
  const durationSeconds = timelineDurationSeconds(keyframes)
  const sampleCount = Math.max(1, Math.ceil(durationSeconds * STUDIO_KEYFRAME_PLAYBACK_FPS))
  const frames: SimulationFrame[] = []
  for (let index = 0; index <= sampleCount; index += 1) {
    const time = Math.min(durationSeconds, index / STUDIO_KEYFRAME_PLAYBACK_FPS)
    const sampled = poseAtTimelineTime(keyframes, time, scenario.workspace, scenario.workspace.pitch.dimensions)
    if (!sampled) break
    frames.push(frameFromPose(sampled.pose, index, time, scenario, participants))
  }

  const metrics = { home: emptyMetrics(), away: emptyMetrics() }
  const playerDistances = Object.fromEntries(participants.map((entry) => [entry.participantId, 0]))
  const sideByParticipant = new Map(participants.map((entry) => [entry.participantId, entry.side]))
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index]!
    const next = frames[index + 1]
    const activeUntil = next ? next.time : durationSeconds
    metrics[frame.possession].possessionSeconds += Math.max(0, activeUntil - frame.time)
    if (!next) continue
    const previous = new Map(frame.players.map((player) => [player.id, player]))
    for (const player of next.players) {
      const before = previous.get(player.id)
      if (!before) continue
      const travelled = Math.hypot(player.x - before.x, player.y - before.y)
      playerDistances[player.id] = (playerDistances[player.id] ?? 0) + travelled
      metrics[sideByParticipant.get(player.id) ?? 'home'].distanceMeters += travelled
    }
  }

  return {
    engineVersion: SIMULATION_ENGINE_VERSION,
    scenarioId: scenario.id,
    source: 'studio-keyframes',
    durationSeconds,
    frames,
    events: [],
    metrics,
    playerDistances,
  }
}

/** Applies the keyframe's saved equipment poses to the scenario's equipment snapshot. */
export function equipmentItemsForFrame(
  workspace: SessionWorkspace,
  frame: SimulationFrame | null | undefined,
): TrainingEquipmentItem[] | undefined {
  if (!frame?.equipment || !workspace.equipment?.length) return undefined
  return workspace.equipment.map((item) => {
    const pose = frame.equipment?.[item.id]
    return pose ? { ...item, x: pose[0], y: pose[1], rotation: pose[2] } : item
  })
}
