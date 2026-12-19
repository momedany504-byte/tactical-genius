import { DEFAULT_AWAY_COLORS, DEFAULT_HOME_COLORS, getDefaultFormation } from '@/domain'
import type { MatchFormatId, SessionWorkspace, Squad } from '@/domain'
import type { AnalysisResult } from '@/domain/analysis'
import type { SimulationScenario } from '@/domain/simulation'
import { createInitialStudioState } from '@/store/studioState'
import { createTeamSetupForSquad } from '@/store/studioTeamSetup'
import { createSimulationScenario } from '@/services/simulation/scenario'
import type { ProjectEnvelope } from '@/services/persistence/project'
import type { FakeIndexedDb } from './fakeIndexedDb'
import { LEGACY_PROJECT_DATABASE, LEGACY_SIMULATION_DATABASE } from '@/services/persistence/scope'

export const FIXTURE_DATE = '2026-12-18T00:00:00.000Z'

export function makeSquads(format: MatchFormatId = '11-a-side'): Squad[] {
  const formation = getDefaultFormation(format)
  return (['home', 'away'] as const).map((side) => ({
    id: `squad-${side}`, name: `${side} test squad`, shortName: side === 'home' ? 'HOM' : 'AWY', formatScope: 'all',
    colors: side === 'home' ? DEFAULT_HOME_COLORS : DEFAULT_AWAY_COLORS, notes: '', createdAt: FIXTURE_DATE, updatedAt: FIXTURE_DATE,
    players: formation.slots.map((slot, index) => ({
      id: `${side}-player-${index}`, teamId: `squad-${side}`, fullName: `${side} player ${index}`, shirtNumber: index + 1,
      mainPosition: slot.position, secondaryPosition: null, tacticalRole: '', photoUrl: null, attributes: {},
    })),
  }))
}

export function makeWorkspace(squads: Squad[], format: MatchFormatId = '11-a-side'): SessionWorkspace {
  const workspace = createInitialStudioState({ initialFormat: format }).session.workspaces[format]!
  workspace.home = createTeamSetupForSquad(format, squads[0]!)
  workspace.away = createTeamSetupForSquad(format, squads[1]!)
  workspace.drawings.push({
    id: 'zone-1', kind: 'pressing-zone', team: 'away', label: 'Press zone', createdAt: FIXTURE_DATE,
    points: [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, { x: 0.6, y: 0.6 }, { x: 0.4, y: 0.6 }],
    style: { color: '#ff0000', lineWidthMeters: 0.1, dashed: false, opacity: 0.3 },
  })
  return workspace
}

export function makeScenario(name = 'Rehearsal', id = 'scenario-test'): SimulationScenario {
  const squads = makeSquads()
  const workspace = makeWorkspace(squads)
  return createSimulationScenario(workspace, squads, {
    id, name, createdAt: FIXTURE_DATE, ballStart: { x: 0.5, y: 0.5 }, possession: 'home', duration: 30, tickSeconds: 0.5, seed: 42,
  })
}

export function makeProject(name = 'Coach plan', sessionId = 'ses_plan'): ProjectEnvelope {
  const squads = makeSquads()
  const workspace = makeWorkspace(squads)
  const base = createInitialStudioState({ initialFormat: '11-a-side', sessionId, now: FIXTURE_DATE }).session
  const session = { ...base, name, workspaces: { '11-a-side': workspace }, updatedAt: FIXTURE_DATE }
  return { schemaVersion: 1, savedAt: FIXTURE_DATE, data: { activeSessionId: session.id, sessions: [session], squads, formations: [] } }
}

export function makeAnalysis(analysisId = 'analysis-1'): AnalysisResult {
  return {
    schemaVersion: 1,
    analysisId,
    createdAt: FIXTURE_DATE,
    provider: { model: 'test-model', version: '1' },
    disclaimer: 'Decision support only.',
    findings: [],
    facts: [],
  }
}

export function seedLegacyProjectDatabase(fake: FakeIndexedDb, project: ProjectEnvelope, revision = 2): void {
  fake.seed(LEGACY_PROJECT_DATABASE, {
    meta: { entries: [['project', { schemaVersion: project.schemaVersion, savedAt: project.savedAt, activeSessionId: project.data.activeSessionId, revision }]] },
    sessions: { keyPath: 'id', entries: project.data.sessions.map((session) => [session.id, session]) },
    squads: { keyPath: 'id', entries: project.data.squads.map((squad) => [squad.id, squad]) },
    formations: { keyPath: 'id', entries: project.data.formations.map((item) => [item.id, item]) },
  })
}

export function seedLegacySimulationDatabase(fake: FakeIndexedDb, scenarios: SimulationScenario[]): void {
  fake.seed(LEGACY_SIMULATION_DATABASE, {
    scenarios: {
      keyPath: 'id',
      entries: scenarios.map((scenario) => [scenario.id, { id: scenario.id, schemaVersion: 1, scenario, engineVersion: null }]),
    },
  })
}
