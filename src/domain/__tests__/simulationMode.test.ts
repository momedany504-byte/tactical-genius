import { describe, expect, it } from 'vitest'
import {
  BALL_FOOT_FORWARD_OFFSET_METERS,
  applyPoseToWorkspace,
  attachedBallPoint,
  captureSimulationFrame,
  easeInOutCubic,
  interpolatePoses,
  poseAtTimelineTime,
  poseFromKeyframe,
  resolveBallPosition,
  snapBallToNearestPlayer,
  syncWorkspaceBallPosition,
} from '@/domain'
import type { BallSnapCandidate, PitchDimensions, SimulationKeyframe } from '@/domain'
import { makeSquads, makeWorkspace } from '@/test/fixtures'
import { validateWorkspaceSnapshot } from '@/services/persistence/validation'

const DIMS: PitchDimensions = { length: 105, width: 68 }
const HOME = { id: 'home-player-0', side: 'home' as const, x: 0.5, y: 0.5 }
const AWAY = { id: 'away-player-0', side: 'away' as const, x: 0.7, y: 0.5 }

function fixture() {
  return makeWorkspace(makeSquads())
}

describe('Smart Ball Snap', () => {
  const candidates: BallSnapCandidate[] = [HOME, AWAY]

  it('snaps to the nearest player inside the format radius and clears attachment outside it', () => {
    const near = snapBallToNearestPlayer({ x: 0.5 + 1 / 105, y: 0.5 }, candidates, DIMS, 2.4)
    expect(near.snappedTo).toBe(HOME.id)
    expect(near.ball.attachedPlayerId).toBe(HOME.id)
    expect(near.ball.x).toBeCloseTo(0.5 + BALL_FOOT_FORWARD_OFFSET_METERS / 105, 6)
    expect(near.ball.y).toBeCloseTo(0.5, 6)

    const far = snapBallToNearestPlayer({ x: 0.2, y: 0.2 }, candidates, DIMS, 2.4)
    expect(far.snappedTo).toBeNull()
    expect(far.ball.attachedPlayerId).toBeUndefined()
    expect(far.ball).toMatchObject({ x: 0.2, y: 0.2 })

    const disabled = snapBallToNearestPlayer({ x: 0.5, y: 0.5 }, candidates, DIMS, 2.4, false)
    expect(disabled.snappedTo).toBeNull()
    expect(disabled.ball.attachedPlayerId).toBeUndefined()
  })

  it('uses a format-scaled radius and offsets the ball forward for either team direction', () => {
    const distance = 1.8 / 105
    expect(snapBallToNearestPlayer({ x: 0.5 + distance, y: 0.5 }, candidates, DIMS, 1.5).snappedTo).toBeNull()
    expect(snapBallToNearestPlayer({ x: 0.5 + distance, y: 0.5 }, candidates, DIMS, 2.4).snappedTo).toBe(HOME.id)
    expect(attachedBallPoint({ x: 0.7, y: 0.5 }, 'away', DIMS).x).toBeCloseTo(0.7 - BALL_FOOT_FORWARD_OFFSET_METERS / 105, 6)
  })

  it('follows the attached player when they move and detaches when the player no longer exists', () => {
    const workspace = fixture()
    const slot = workspace.home.lineup[0]!
    slot.x = 0.5
    slot.y = 0.5
    workspace.ball = { x: 0.5, y: 0.5, attachedPlayerId: slot.playerId! }
    const before = resolveBallPosition(workspace.ball, [{ id: slot.playerId!, side: 'home', x: slot.x, y: slot.y }], DIMS)
    slot.x = 0.6
    const synced = syncWorkspaceBallPosition(workspace)
    expect(synced.ball?.x).toBeCloseTo(0.6 + BALL_FOOT_FORWARD_OFFSET_METERS / 105, 6)
    expect(synced.ball?.attachedPlayerId).toBe(slot.playerId)
    expect(synced.ball!.x).toBeGreaterThan(before.x)
    const detached = syncWorkspaceBallPosition({ ...workspace, ball: { x: 0.2, y: 0.3, attachedPlayerId: 'missing-player' } })
    expect(detached.ball?.attachedPlayerId).toBeUndefined()
    expect(detached.ball).toMatchObject({ x: 0.2, y: 0.3 })
  })

  it('detaches past the small threshold and honours gesture-level suppressed players', () => {
    const foot = attachedBallPoint(HOME, 'home', DIMS)
    const threshold = 0.3
    const pulled = snapBallToNearestPlayer(
      { x: foot.x + (threshold + 0.05) / DIMS.length, y: foot.y },
      candidates,
      DIMS,
      2.4,
      true,
      { attachedPlayerId: HOME.id, detachThresholdMeters: threshold },
    )
    expect(pulled.snappedTo).toBeNull()
    expect(pulled.ball.attachedPlayerId).toBeUndefined()
    expect(pulled.ball.x).toBeCloseTo(foot.x + (threshold + 0.05) / DIMS.length, 6)

    // Returning to the same player would re-snap unless the gesture suppresses them.
    const withoutHysteresis = snapBallToNearestPlayer(
      foot, candidates, DIMS, 2.4, true,
      { attachedPlayerId: HOME.id, detachThresholdMeters: threshold },
    )
    expect(withoutHysteresis.snappedTo).toBe(HOME.id)
    const suppressed = snapBallToNearestPlayer(foot, candidates, DIMS, 2.4, true, {
      suppressedPlayerIds: [HOME.id],
    })
    expect(suppressed.snappedTo).toBeNull()
    expect(suppressed.ball.attachedPlayerId).toBeUndefined()

    // A different player still snaps smoothly while the first is suppressed.
    const awayFoot = attachedBallPoint(AWAY, 'away', DIMS)
    const toAway = snapBallToNearestPlayer(awayFoot, candidates, DIMS, 2.4, true, {
      attachedPlayerId: HOME.id,
      suppressedPlayerIds: [HOME.id],
      detachThresholdMeters: threshold,
    })
    expect(toAway.snappedTo).toBe(AWAY.id)
    expect(toAway.ball.attachedPlayerId).toBe(AWAY.id)
  })
})

describe('Simulation Mode keyframe interpolation', () => {
  it('validates persisted ball state and compact keyframes with the workspace snapshot boundary', () => {
    const workspace = makeWorkspace(makeSquads())
    workspace.ball = { x: 0.4, y: 0.5, attachedPlayerId: workspace.home.lineup[0]!.playerId! }
    workspace.equipment = [{ id: 'cone-1', type: 'cone', label: 'Cones', x: 0.2, y: 0.2, rotation: 45, color: '#F59E0B' }]
    const frame = captureSimulationFrame(workspace, { id: 'kf_1', duration: 1.5, hiddenDrawings: ['zone-1'] })
    expect(() => validateWorkspaceSnapshot({ ...workspace, simulation: { frames: [frame] } })).not.toThrow()
    expect(() => validateWorkspaceSnapshot({ ...workspace, simulation: { frames: [{ ...frame, duration: 9 }] } })).toThrow()
    expect(() => validateWorkspaceSnapshot({ ...workspace, ball: { x: 2, y: 0.5 } })).toThrow()
  })

  it('uses ease-in-out cubic timing (slow start, fast middle, slow end)', () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6)
    expect(easeInOutCubic(1)).toBe(1)
    expect(easeInOutCubic(0.25)).toBeCloseTo(0.0625, 6)
    expect(easeInOutCubic(0.75)).toBeCloseTo(0.9375, 6)
    expect(easeInOutCubic(-1)).toBe(0)
    expect(easeInOutCubic(2)).toBe(1)
  })

  it('interpolates players, ball, equipment positions and shortest-path rotations', () => {
    const from = { players: { a: [0, 0] as [number, number], b: [1, 1] as [number, number] }, ball: { x: 0, y: 0 }, equipment: { cone: [0, 0, 350] as [number, number, number] }, hiddenDrawings: [] }
    const to = { players: { a: [1, 0] as [number, number], b: [1, 1] as [number, number] }, ball: { x: 2, y: 4 }, equipment: { cone: [2, 1, 10] as [number, number, number] }, hiddenDrawings: ['d1'] }
    const quarter = interpolatePoses(from, to, 0.25)
    expect(quarter.players.a![0]).toBeCloseTo(0.0625, 6)
    expect(quarter.players.b).toEqual([1, 1])
    expect(quarter.ball.x).toBeCloseTo(0.125, 6)
    expect(quarter.equipment.cone?.[0]).toBeCloseTo(0.125, 6)
    expect(quarter.equipment.cone?.[2]).toBeCloseTo(351.25, 6)
    const half = interpolatePoses(from, to, 0.5)
    expect(half.players.a).toEqual([0.5, 0])
    expect(half.ball).toMatchObject({ x: 1, y: 2 })
    expect(half.equipment.cone?.[2]).toBeCloseTo(0, 6)
    expect(half.hiddenDrawings).toEqual(['d1'])
  })

  it('animates a pass along the feet path when frame 1 is snapped to Player A and frame 2 to Player B', () => {
    const workspace = makeWorkspace(makeSquads())
    const homePlayer = workspace.home.lineup[0]!.playerId!
    const awayPlayer = workspace.away.lineup[0]!.playerId!
    const frame = (id: string, ballAttached: string, players: SimulationKeyframe['players']): SimulationKeyframe => ({
      id, duration: 1.5, players, ball: { x: 0.5, y: 0.5, attachedPlayerId: ballAttached },
    })
    const frames = [
      frame('f1', homePlayer, { [homePlayer]: [0.4, 0.5], [awayPlayer]: [0.7, 0.5] }),
      frame('f2', awayPlayer, { [homePlayer]: [0.5, 0.4], [awayPlayer]: [0.6, 0.5] }),
    ]
    const start = poseFromKeyframe(frames[0]!, workspace, DIMS)
    const end = poseFromKeyframe(frames[1]!, workspace, DIMS)
    expect(start.ball.x).toBeCloseTo(0.4 + BALL_FOOT_FORWARD_OFFSET_METERS / 105, 6)
    expect(end.ball.x).toBeCloseTo(0.6 - BALL_FOOT_FORWARD_OFFSET_METERS / 105, 6)
    const initial = poseAtTimelineTime(frames, 0, workspace, DIMS)!
    const mid = poseAtTimelineTime(frames, 0.75, workspace, DIMS)!
    const late = poseAtTimelineTime(frames, 1.49, workspace, DIMS)!
    expect(initial.pose.ball.x).toBeCloseTo(start.ball.x, 6)
    expect(mid.pose.ball.x).toBeCloseTo((start.ball.x + end.ball.x) / 2, 6)
    expect(late.pose.ball.x).toBeGreaterThan(mid.pose.ball.x)
    expect(late.pose.ball.x).toBeCloseTo(end.ball.x, 2)
    expect(mid.pose.players[homePlayer]![0]).toBeCloseTo(0.45, 6)
    expect(mid.frameIndex).toBe(0)
    expect(mid.linearProgress).toBeCloseTo(0.5, 6)
    expect(poseAtTimelineTime(frames, 1.5, workspace, DIMS)?.frameIndex).toBe(1)
  })

  it('captures compact rounded snapshots, applies poses and omits empty metadata', () => {
    const workspace = makeWorkspace(makeSquads())
    workspace.home.lineup[0]!.x = 0.123456
    workspace.home.lineup[0]!.y = 0.987654
    workspace.equipment = [{ id: 'cone-1', type: 'cone', label: 'Cones', x: 0.123456, y: 0.678912, rotation: 45.678, color: '#F59E0B' }]
    workspace.ball = { x: 0.456789, y: 0.333333, attachedPlayerId: undefined }
    const frame = captureSimulationFrame(workspace, { id: 'f-compact', duration: 1.5, hiddenDrawings: ['zone-1'] })
    expect(frame.players[workspace.home.lineup[0]!.playerId!]).toEqual([0.12, 0.99])
    expect(frame.ball).toMatchObject({ x: 0.46, y: 0.33 })
    expect(frame.equipment).toEqual({ 'cone-1': [0.12, 0.68, 45.68] })
    expect(frame.hiddenDrawings).toEqual(['zone-1'])
    expect(frame).not.toHaveProperty('workspace')
    expect(frame).not.toHaveProperty('label')
    const noExtras = captureSimulationFrame({ ...workspace, equipment: undefined }, { id: 'plain' })
    expect(noExtras).not.toHaveProperty('equipment')
    expect(noExtras).not.toHaveProperty('hiddenDrawings')
    expect(noExtras.duration).toBe(1.5)

    const pose = poseFromKeyframe(frame, workspace, DIMS)
    const applied = applyPoseToWorkspace(workspace, pose)
    expect(applied.home.lineup[0]!.x).toBeCloseTo(0.12, 4)
    expect(applied.home.lineup[0]!.y).toBeCloseTo(0.99, 4)
    expect(applied.equipment?.[0]).toMatchObject({ x: 0.12, y: 0.68, rotation: 45.68 })
  })
})
