import { describe, expect, it } from 'vitest'
import type { SimulationRun, SimulationScenario } from '@/domain/simulation'
import { summarizePerformance, summarizeWorkload } from '../summary'

function completedRun(id: string, passes: number, completed: number, distance: number) {
  const scenario = { id, name: id, duration: 10, participants: [{ id: `participant-${id}`, playerId: 'player-1', slotId: 'slot-1', side: 'home' as const, name: 'Coach-entered player', shirtNumber: 8, goalkeeper: false, start: { x: 0.5, y: 0.5 }, instruction: { duty: 'balanced', tags: [], note: '' } }], workspace: { drawings: [] } } as unknown as SimulationScenario
  const metrics = { possessionSeconds: 5, attemptedPasses: passes, completedPasses: completed, turnoversWon: 0, presses: 0, finalThirdEntries: 0, zoneEntries: 2, distanceMeters: distance }
  const run = { engineVersion: 'rules-1', scenarioId: id, frames: [], events: [], metrics: { home: metrics, away: { ...metrics, possessionSeconds: 5, attemptedPasses: 0, completedPasses: 0, zoneEntries: 0, distanceMeters: 0 } }, playerDistances: { [`participant-${id}`]: distance } } as SimulationRun
  return { scenario, run }
}

describe('performance summaries', () => {
  it('aggregates only supplied completed run metrics and participant distances', () => {
    const runs = [completedRun('run-a', 4, 3, 12), completedRun('run-b', 2, 1, 8)]
    const summary = summarizePerformance(runs)
    expect(summary.runCount).toBe(2)
    expect(summary.attemptedPasses).toBe(6)
    expect(summary.completedPasses).toBe(4)
    expect(summary.completionPercent).toBeCloseTo(66.6667)
    expect(summary.zoneEntries).toBe(4)
    expect(summary.totalPlayerDistanceMeters).toBe(20)
    expect(summarizeWorkload(runs)).toMatchObject([{ playerId: 'player-1', name: 'Coach-entered player', runCount: 2, distanceMeters: 20 }])
  })

  it('does not invent a completion rate when no passes were attempted', () => {
    expect(summarizePerformance([]).completionPercent).toBeNull()
  })
})
