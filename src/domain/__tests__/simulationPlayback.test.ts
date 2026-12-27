import { describe, expect, it } from 'vitest'
import {
  BALL_LOFT_MIN_DISTANCE_METERS,
  ballLoftHeight,
  compileSimulationTimeline,
  defaultFacingYaw,
  easeInOutCubic,
  sampleCompiledTimeline,
  shortestAngleDelta,
} from '@/domain'
import type { SimulationKeyframe } from '@/domain'
import { makeSquads, makeWorkspace } from '@/test/fixtures'

function setup() {
  const workspace = makeWorkspace(makeSquads())
  const homeKey = workspace.home.lineup[0]!.playerId!
  const awayKey = workspace.away.lineup[0]!.playerId!
  return { workspace, homeKey, awayKey, dimensions: workspace.pitch.dimensions }
}

describe('smooth simulation playback', () => {
  it('uses ease-in-out acceleration and deceleration around the endpoints', () => {
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25)
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75)
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 8)
  })

  it('curves a player path through three or more keyframes with a Catmull-Rom spline', () => {
    const { workspace, homeKey, awayKey, dimensions } = setup()
    const frames: SimulationKeyframe[] = [
      { id: 'a', duration: 1.5, players: { [homeKey]: [0, 0.5], [awayKey]: [0.8, 0.5] }, ball: { x: 0.5, y: 0.5 } },
      { id: 'b', duration: 1.5, players: { [homeKey]: [0.5, 0], [awayKey]: [0.8, 0.5] }, ball: { x: 0.5, y: 0.5 } },
      { id: 'c', duration: 1.5, players: { [homeKey]: [1, 0.5], [awayKey]: [0.8, 0.5] }, ball: { x: 0.5, y: 0.5 } },
    ]
    const sample = sampleCompiledTimeline(compileSimulationTimeline(frames, workspace, dimensions), 0.75)!
    // Linear midpoint would be [0.25, 0.25]; the curved spline bows lower.
    expect(sample.pose.players[homeKey]![0]).toBeCloseTo(0.21875, 5)
    expect(sample.pose.players[homeKey]![1]).toBeCloseTo(0.21875, 5)
    expect(sample.pose.players[homeKey]![1]).not.toBeCloseTo(0.25, 2)
    expect(sample.linearProgress).toBeCloseTo(0.5, 8)
  })

  it('holds a keyframe for the optional hold interval before easing toward the next', () => {
    const { workspace, homeKey, awayKey, dimensions } = setup()
    const frames: SimulationKeyframe[] = [
      { id: 'a', duration: 2, hold: 0.5, players: { [homeKey]: [0.25, 0.5], [awayKey]: [0.75, 0.5] }, ball: { x: 0.5, y: 0.5 } },
      { id: 'b', duration: 2, players: { [homeKey]: [0.75, 0.5], [awayKey]: [0.75, 0.5] }, ball: { x: 0.5, y: 0.5 } },
    ]
    const compiled = compileSimulationTimeline(frames, workspace, dimensions)
    expect(sampleCompiledTimeline(compiled, 0.5)!.pose.players[homeKey]).toEqual([0.25, 0.5])
    const moving = sampleCompiledTimeline(compiled, 1.25)!
    expect(moving.linearProgress).toBeCloseTo(0.5, 5)
    expect(moving.pose.players[homeKey]![0]).toBeGreaterThan(0.25)
    expect(moving.pose.players[homeKey]![0]).toBeLessThan(0.75)
  })

  it('defaults home and away players toward the opponent goal, then turns stationary players toward the ball', () => {
    const { workspace, homeKey, awayKey, dimensions } = setup()
    expect(defaultFacingYaw('home')).toBeCloseTo(Math.PI / 2, 8)
    expect(defaultFacingYaw('away')).toBeCloseTo(-Math.PI / 2, 8)
    const frames: SimulationKeyframe[] = [
      { id: 'a', duration: 1.5, players: { [homeKey]: [0.5, 0.5], [awayKey]: [0.5, 0.5] }, ball: { x: 0.5, y: 0.5 } },
      { id: 'b', duration: 1.5, players: { [homeKey]: [0.5, 0.5], [awayKey]: [0.5, 0.5] }, ball: { x: 0.7, y: 0.5 } },
    ]
    const compiled = compileSimulationTimeline(frames, workspace, dimensions)
    expect(compiled.facingByFrame[0]![homeKey]).toBeCloseTo(Math.PI / 2, 8)
    expect(compiled.facingByFrame[0]![awayKey]).toBeCloseTo(-Math.PI / 2, 8)
    const towardBall = Math.atan2((0.7 - 0.5) * dimensions.length, 0)
    expect(Math.abs(shortestAngleDelta(compiled.facingByFrame[1]![homeKey]!, towardBall))).toBeLessThan(0.001)
  })

  it('lofts long free passes, keeps short passes grounded, rolls naturally and returns travelled distance', () => {
    const { workspace, homeKey, awayKey, dimensions } = setup()
    const frames: SimulationKeyframe[] = [
      { id: 'a', duration: 1.5, players: { [homeKey]: [0.2, 0.5], [awayKey]: [0.8, 0.5] }, ball: { x: 0.2, y: 0.5 } },
      { id: 'b', duration: 1.5, players: { [homeKey]: [0.2, 0.5], [awayKey]: [0.8, 0.5] }, ball: { x: 0.8, y: 0.5 } },
    ]
    const half = sampleCompiledTimeline(compileSimulationTimeline(frames, workspace, dimensions), 0.75)!
    expect(half.pose.ballMotion?.elevation).toBeCloseTo(ballLoftHeight(0.6 * dimensions.length), 5)
    expect(half.pose.ballMotion?.elevation).toBeGreaterThan(0)
    expect(half.pose.ballMotion!.roll).toBeGreaterThan(0)
    expect(half.pose.ballMotion!.axis[0]).toBeCloseTo(0, 8)
    expect(half.pose.ballMotion!.axis[1]).toBeCloseTo(-1, 8)
    // The free ball uses a decelerating ease-out: farther than linear at halfway.
    expect(half.pose.ball.x).toBeGreaterThan(0.5)

    const shortFrames: SimulationKeyframe[] = [
      { id: 'a', duration: 1.5, players: { [homeKey]: [0.5, 0.5], [awayKey]: [0.8, 0.5] }, ball: { x: 0.5, y: 0.5 } },
      { id: 'b', duration: 1.5, players: { [homeKey]: [0.5, 0.5], [awayKey]: [0.8, 0.5] }, ball: { x: 0.52, y: 0.5 } },
    ]
    const shortHalf = sampleCompiledTimeline(compileSimulationTimeline(shortFrames, workspace, dimensions), 0.75)!
    expect(shortHalf.pose.ballMotion?.elevation).toBe(0)
    expect(ballLoftHeight(BALL_LOFT_MIN_DISTANCE_METERS - 0.1)).toBe(0)
  })
})
