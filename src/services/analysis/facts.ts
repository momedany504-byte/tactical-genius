import { formationPointToGlobal } from '@/domain'
import type { SessionWorkspace, Squad, TeamSide } from '@/domain'
import type { SimulationRun } from '@/domain/simulation'
import type { AnalysisEvidence, TacticalFact } from '@/domain/analysis'

interface PointRecord { id: string; slotId: string; side: TeamSide; label: string; point: { x: number; y: number } }

function evidence(kind: AnalysisEvidence['kind'], id: string, label: string, side?: TeamSide, point?: { x: number; y: number }): AnalysisEvidence {
  return { kind, id, label, ...(side ? { side } : {}), ...(point ? { point } : {}) }
}

function pointsFor(workspace: SessionWorkspace, side: TeamSide, squads: readonly Squad[]): PointRecord[] {
  const team = workspace[side]
  const squad = squads.find((item) => item.id === team.squadId)
  return team.lineup.flatMap((slot) => {
    if (!slot.playerId) return []
    const player = squad?.players.find((item) => item.id === slot.playerId)
    const point = formationPointToGlobal(slot, side)
    return [{ id: slot.playerId, slotId: slot.id, side, label: player?.fullName ?? slot.label, point }]
  })
}

function fact(id: string, label: string, value: number, unit: TacticalFact['unit'], evidenceItems: AnalysisEvidence[], side?: TeamSide): TacticalFact {
  return { id, label, value: Number(value.toFixed(2)), unit, evidence: evidenceItems, ...(side ? { side } : {}) }
}

/** Computes inspectable spatial facts from the active workspace. No ratings or match claims are generated. */
export function buildTacticalFacts(workspace: SessionWorkspace, squads: readonly Squad[], run?: SimulationRun | null): TacticalFact[] {
  const dimensions = workspace.pitch.dimensions
  const all = (['home', 'away'] as const).flatMap((side) => pointsFor(workspace, side, squads))
  const facts: TacticalFact[] = []
  for (const side of ['home', 'away'] as const) {
    const players = all.filter((item) => item.side === side)
    const evidenceItems = players.map((item) => evidence('player', item.id, item.label, side, item.point))
    const width = players.length > 1 ? Math.max(...players.map((item) => item.point.y)) - Math.min(...players.map((item) => item.point.y)) : 0
    const depth = players.length > 1 ? Math.max(...players.map((item) => item.point.x)) - Math.min(...players.map((item) => item.point.x)) : 0
    facts.push(fact(`${side}-players`, `${side} assigned players`, players.length, 'players', evidenceItems, side))
    facts.push(fact(`${side}-width`, `${side} starting width`, width * dimensions.width, 'metres', evidenceItems, side))
    facts.push(fact(`${side}-depth`, `${side} starting depth`, depth * dimensions.length, 'metres', evidenceItems, side))
    const pressing = workspace.drawings.filter((drawing) => drawing.kind === 'pressing-zone' && (!drawing.team || drawing.team === side))
    facts.push(fact(`${side}-pressing-zones`, `${side} pressing zones`, pressing.length, 'count', pressing.map((drawing) => evidence('drawing', drawing.id, drawing.label ?? 'Pressing zone', side)), side))
    const duties = players.filter((item) => workspace[side].lineup.find((slot) => slot.id === item.slotId)?.instruction.duty === 'defend')
    facts.push(fact(`${side}-defensive-duty`, `${side} defensive duties`, duties.length, 'players', duties.map((item) => evidence('slot', item.slotId, item.label, side, item.point)), side))
  }
  const home = all.filter((item) => item.side === 'home')
  const away = all.filter((item) => item.side === 'away')
  const homeAverage = home.length ? home.reduce((sum, item) => sum + item.point.x, 0) / home.length : 0
  const awayAverage = away.length ? away.reduce((sum, item) => sum + item.point.x, 0) / away.length : 0
  facts.push(fact('team-centre-gap', 'Average team centre separation', Math.abs(homeAverage - awayAverage) * dimensions.length, 'metres', [evidence('workspace', workspace.format, 'Active workspace')]))
  const zoneCount = workspace.drawings.filter((drawing) => drawing.kind === 'tactical-area' || drawing.kind === 'pressing-zone').length
  facts.push(fact('drawing-zone-count', 'Tactical and pressing areas', zoneCount, 'count', workspace.drawings.filter((drawing) => drawing.kind === 'tactical-area' || drawing.kind === 'pressing-zone').map((drawing) => evidence('drawing', drawing.id, drawing.label ?? drawing.kind, drawing.team ?? undefined))))
  if (run) {
    for (const side of ['home', 'away'] as const) {
      facts.push(fact(`${side}-simulated-distance`, `${side} simulated distance`, run.metrics[side].distanceMeters, 'metres', [evidence('fact', run.scenarioId, 'Simulation run')], side))
      facts.push(fact(`${side}-simulated-presses`, `${side} simulated presses`, run.metrics[side].presses, 'count', [evidence('fact', run.scenarioId, 'Simulation run')], side))
    }
  }
  return facts
}

export function factUnitLabel(unit: TacticalFact['unit']): string {
  return unit === 'metres' ? 'm' : unit === 'players' ? 'players' : unit === 'degrees' ? '°' : unit === 'ratio' ? 'ratio' : ''
}
