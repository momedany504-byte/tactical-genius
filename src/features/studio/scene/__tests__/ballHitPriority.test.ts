import { describe, expect, it } from 'vitest'
import { BALL_HIT_PRIORITY_KEY, hasBallHitPriority } from '../ballHitPriority'

describe('ball drag hit priority', () => {
  it('detects the ball handle even when a player hit cylinder is nearer in the intersection list', () => {
    const player = { object: { userData: {} } }
    const ball = { object: { userData: { [BALL_HIT_PRIORITY_KEY]: true } } }
    expect(hasBallHitPriority([player, ball])).toBe(true)
    expect(hasBallHitPriority([player])).toBe(false)
    expect(hasBallHitPriority([])).toBe(false)
    expect(hasBallHitPriority(undefined)).toBe(false)
  })
})
