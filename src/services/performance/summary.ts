import type { SimulationRun, SimulationScenario, SimulationTeamMetrics } from '@/domain/simulation'

export interface CompletedPerformanceRun {
  scenario: SimulationScenario
  run: SimulationRun
}

export interface PerformanceTotals {
  runCount: number
  attemptedPasses: number
  completedPasses: number
  completionPercent: number | null
  zoneEntries: number
  totalPlayerDistanceMeters: number
  bySide: Record<'home' | 'away', SimulationTeamMetrics>
}

const emptyMetrics = (): SimulationTeamMetrics => ({ possessionSeconds: 0, attemptedPasses: 0, completedPasses: 0, turnoversWon: 0, presses: 0, finalThirdEntries: 0, zoneEntries: 0, distanceMeters: 0 })

/**
 * Distance for the players actually frozen into this scenario. Saved runs may
 * carry extra `playerDistances` keys from older builds or malformed imports;
 * those must never inflate performance metrics.
 */
export function participantDistanceMeters(scenario: SimulationScenario, run: SimulationRun): number {
  let total = 0
  for (const participant of scenario.participants) {
    const distance = run.playerDistances[participant.id]
    if (typeof distance === 'number' && Number.isFinite(distance)) total += distance
  }
  return total
}

export function summarizePerformance(runs: readonly CompletedPerformanceRun[]): PerformanceTotals {
  const bySide = { home: emptyMetrics(), away: emptyMetrics() }
  let attemptedPasses = 0
  let completedPasses = 0
  let zoneEntries = 0
  let totalPlayerDistanceMeters = 0
  for (const { scenario, run } of runs) {
    for (const side of ['home', 'away'] as const) {
      for (const [key, value] of Object.entries(run.metrics[side]) as Array<[keyof SimulationTeamMetrics, number]>) bySide[side][key] += value
      attemptedPasses += run.metrics[side].attemptedPasses
      completedPasses += run.metrics[side].completedPasses
      zoneEntries += run.metrics[side].zoneEntries
    }
    totalPlayerDistanceMeters += participantDistanceMeters(scenario, run)
  }
  return { runCount: runs.length, attemptedPasses, completedPasses, completionPercent: attemptedPasses > 0 ? completedPasses / attemptedPasses * 100 : null, zoneEntries, totalPlayerDistanceMeters, bySide }
}

export interface WorkloadRow { participantId: string; playerId: string; name: string; shirtNumber: number; side: 'home' | 'away'; runCount: number; distanceMeters: number }

export function summarizeWorkload(runs: readonly CompletedPerformanceRun[]): WorkloadRow[] {
  const rows = new Map<string, WorkloadRow>()
  for (const { scenario, run } of runs) for (const participant of scenario.participants) {
    const distance = run.playerDistances[participant.id]
    if (typeof distance !== 'number' || !Number.isFinite(distance)) continue
    const key = `${participant.playerId}:${participant.side}`
    const row = rows.get(key) ?? { participantId: participant.id, playerId: participant.playerId, name: participant.name, shirtNumber: participant.shirtNumber, side: participant.side, runCount: 0, distanceMeters: 0 }
    row.runCount += 1
    row.distanceMeters += distance
    rows.set(key, row)
  }
  return [...rows.values()].sort((a, b) => b.distanceMeters - a.distanceMeters || a.name.localeCompare(b.name))
}
