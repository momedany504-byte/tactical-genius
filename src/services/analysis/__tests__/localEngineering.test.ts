import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeSquads, makeWorkspace } from '@/test/fixtures'
import { computeLocalGeometricMetrics } from '../metrics'

describe('unlimited Local Engineering Analysis', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('computes line spacing, left/right balance, dominance per third and compactness with zero API calls', () => {
    const squads = makeSquads()
    const workspace = makeWorkspace(squads)
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const metrics = computeLocalGeometricMetrics(workspace, squads)
    expect(fetchSpy).not.toHaveBeenCalled()

    expect(metrics.home.assigned).toBe(11)
    expect(metrics.away.assigned).toBe(11)
    for (const team of [metrics.home, metrics.away]) {
      expect(team.lineSpacingMeters).not.toBeNull()
      expect(team.compactnessMeters).not.toBeNull()
      expect(team.compactnessMeters!).toBeGreaterThan(0)
      expect(team.leftRightBalance.left + team.leftRightBalance.centre + team.leftRightBalance.right).toBe(team.assigned)
      expect(team.leftRightBalance.balance).toBeGreaterThanOrEqual(-1)
      expect(team.leftRightBalance.balance).toBeLessThanOrEqual(1)
      expect(team.thirds.defensive + team.thirds.middle + team.thirds.attacking).toBe(team.assigned)
    }
    expect(Object.keys(metrics.numericalSuperiority)).toEqual(['defensive', 'middle', 'attacking'])
    for (const value of Object.values(metrics.numericalSuperiority)) expect(Number.isInteger(value)).toBe(true)
  })

  it('returns safe zeroed balance/third/compactness values for an empty setup', () => {
    const workspace = makeWorkspace(makeSquads())
    for (const side of ['home', 'away'] as const) {
      workspace[side].lineup = []
    }
    const metrics = computeLocalGeometricMetrics(workspace, [])
    for (const team of [metrics.home, metrics.away]) {
      expect(team.leftRightBalance).toEqual({ left: 0, centre: 0, right: 0, balance: 0 })
      expect(team.thirds).toEqual({ defensive: 0, middle: 0, attacking: 0 })
      expect(team.compactnessMeters).toBeNull()
    }
    expect(metrics.numericalSuperiority).toEqual({ defensive: 0, middle: 0, attacking: 0 })
  })
})
