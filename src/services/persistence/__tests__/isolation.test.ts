import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeIndexedDb, type FakeIndexedDb } from '@/test/fakeIndexedDb'
import { createMemoryStorage, installBrowserStubs, type MemoryStorage } from '@/test/browserEnv'
import {
  FIXTURE_DATE,
  makeAnalysis,
  makeProject,
  makeScenario,
  seedLegacyProjectDatabase,
  seedLegacySimulationDatabase,
} from '@/test/fixtures'

const CLOUD_SESSION_KEY = 'tg:cloud-session:v1'
const LEGACY_PROJECT_DB = 'tactical-genius-projects'
const LEGACY_SIMULATION_DB = 'tactical-genius-simulations'
const LEGACY_ANALYSIS_KEY = 'tg:analysis-history:v1'
const LEGACY_DECISION_KEY = 'tg:legacy-local-decision:v1'

function sessionFor(userId: string) {
  return {
    access_token: `token-${userId}`,
    refresh_token: 'refresh-token',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: userId, email: `${userId}@example.test` },
  }
}

async function boot(options: { user?: string | null; fake?: FakeIndexedDb; memory?: MemoryStorage; online?: boolean } = {}) {
  const fake = options.fake ?? createFakeIndexedDb()
  const memory = options.memory ?? createMemoryStorage()
  vi.resetModules()
  installBrowserStubs(memory.storage, options.online ?? true)
  vi.stubGlobal('indexedDB', fake.factory)
  vi.stubEnv('VITE_SUPABASE_URL', '')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('Unexpected network request in local-only test.') }))
  const user = options.user ?? null
  if (user) memory.data.set(CLOUD_SESSION_KEY, JSON.stringify(sessionFor(user)))
  else memory.data.delete(CLOUD_SESSION_KEY)

  const scope = await import('@/services/persistence/scope')
  const session = await import('@/services/cloud/session')
  const projects = await import('@/store/projectStore')
  const studio = await import('@/store/studioStore')
  const simulation = await import('@/services/simulation/storage')
  const history = await import('@/services/analysis/history')
  const cloudSync = await import('@/services/cloud/sync')
  const legacy = await import('@/services/persistence/legacy')
  const journal = await import('@/services/cloud/journal')

  await projects.initializeProjects()
  await projects.saveProject()
  return { fake, memory, scope, session, projects, studio, simulation, history, cloudSync, legacy, journal }
}

type App = Awaited<ReturnType<typeof boot>>

function renameStudio(app: App, name: string): void {
  const state = app.studio.useStudioStore.getState()
  app.studio.useStudioStore.setState({ session: { ...state.session, name } })
}

async function switchUser(app: App, userId: string | null): Promise<void> {
  app.session.writeCloudSession(userId ? sessionFor(userId) : null)
  await app.projects.whenProjectsReady()
  await app.projects.saveProject()
}

async function signOutLocal(app: App): Promise<void> {
  await switchUser(app, null)
}

afterEach(() => {
  vi.clearAllTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('account-scoped local privacy', () => {
  it('isolates guest, account A and account B project, simulator and analysis stores and clears memory on scope switches', async () => {
    const app = await boot()
    const guest = app.scope.currentLocalScope()
    const guestSessionId = app.studio.useStudioStore.getState().session.id
    expect(guest.key).toBe('guest')
    expect(app.scope.projectDatabaseName(guest)).toBe('tactical-genius-projects:guest')
    expect(app.scope.simulationDatabaseName(guest)).toBe('tactical-genius-simulations:guest')

    renameStudio(app, 'Guest plan')
    expect(await app.projects.saveProject()).toBe(true)
    await app.simulation.saveSimulation(makeScenario('Guest rehearsal', 'scenario-guest'), null, guest)
    app.history.saveAnalysisHistory(makeAnalysis('analysis-guest'), guest)
    expect(app.fake.hasDatabase('tactical-genius-projects:guest')).toBe(true)
    expect(app.fake.hasDatabase('tactical-genius-simulations:guest')).toBe(true)

    // Signing in switches both project and simulator runtime state to account A's own scope.
    await switchUser(app, 'user-a')
    const a = app.scope.scopeForUserId('user-a')
    expect(a.key).toBe('account:user-a')
    expect(app.scope.projectDatabaseName(a)).toBe('tactical-genius-projects:account:user-a')
    expect(app.studio.useStudioStore.getState().session.name).toBe('Studio session')
    expect(app.projects.useProjectStore.getState().sessions.map((item) => item.name)).toEqual(['Studio session'])
    expect(await app.simulation.listSimulationScenarios(a)).toEqual([])
    expect(app.history.readAnalysisHistory(a)).toEqual([])

    renameStudio(app, 'A private plan')
    expect(await app.projects.saveProject()).toBe(true)
    await app.simulation.saveSimulation(makeScenario('A rehearsal', 'scenario-a'), null, a)
    app.history.saveAnalysisHistory(makeAnalysis('analysis-a'), a)

    // Account B never sees account A or guest state, even on the same browser origin.
    await switchUser(app, 'user-b')
    const b = app.scope.scopeForUserId('user-b')
    expect(b.key).toBe('account:user-b')
    expect(app.studio.useStudioStore.getState().session.name).toBe('Studio session')
    expect(app.projects.useProjectStore.getState().sessions.some((item) => item.name === 'A private plan')).toBe(false)
    expect(await app.simulation.listSimulationScenarios(b)).toEqual([])
    expect(app.history.readAnalysisHistory(b)).toEqual([])

    renameStudio(app, 'B private plan')
    expect(await app.projects.saveProject()).toBe(true)
    await app.simulation.saveSimulation(makeScenario('B rehearsal', 'scenario-b'), null, b)
    app.history.saveAnalysisHistory(makeAnalysis('analysis-b'), b)

    // Each physical database keeps only its own scope's records.
    expect(app.fake.dump(app.scope.projectDatabaseName(a), 'sessions').map((item) => (item as { name: string }).name)).toEqual(['A private plan'])
    expect(app.fake.dump(app.scope.projectDatabaseName(b), 'sessions').map((item) => (item as { name: string }).name)).toEqual(['B private plan'])
    expect(app.fake.dump(app.scope.projectDatabaseName(guest), 'sessions').map((item) => (item as { name: string }).name)).toEqual(['Guest plan'])
    expect(app.fake.dump(app.scope.projectDatabaseName(a), 'meta')[0]).toMatchObject({ activeSessionId: guestSessionId === '' ? '' : expect.any(String) })
    expect(app.fake.dump(app.scope.simulationDatabaseName(a), 'scenarios').map((item) => (item as { scenario: { name: string } }).scenario.name)).toEqual(['A rehearsal'])
    expect(app.fake.dump(app.scope.simulationDatabaseName(b), 'scenarios').map((item) => (item as { scenario: { name: string } }).scenario.name)).toEqual(['B rehearsal'])
    expect(app.fake.dump(app.scope.simulationDatabaseName(guest), 'scenarios').map((item) => (item as { scenario: { name: string } }).scenario.name)).toEqual(['Guest rehearsal'])

    // Switching back reloads only that scope's saved copies.
    await switchUser(app, 'user-a')
    expect(app.studio.useStudioStore.getState().session.name).toBe('A private plan')
    expect((await app.simulation.listSimulationScenarios()).map((item) => item.scenario.name)).toEqual(['A rehearsal'])
    expect(app.history.readAnalysisHistory().map((item) => item.analysisId)).toEqual(['analysis-a'])

    await switchUser(app, 'user-b')
    expect(app.studio.useStudioStore.getState().session.name).toBe('B private plan')
    expect((await app.simulation.listSimulationScenarios()).map((item) => item.scenario.name)).toEqual(['B rehearsal'])
    expect(app.history.readAnalysisHistory().map((item) => item.analysisId)).toEqual(['analysis-b'])

    await signOutLocal(app)
    expect(app.scope.currentLocalScope().key).toBe('guest')
    expect(app.studio.useStudioStore.getState().session.name).toBe('Guest plan')
    expect((await app.simulation.listSimulationScenarios()).map((item) => item.scenario.name)).toEqual(['Guest rehearsal'])
    expect(app.history.readAnalysisHistory().map((item) => item.analysisId)).toEqual(['analysis-guest'])

    // Unscoped legacy stores are never used as active storage.
    expect(app.fake.hasDatabase(LEGACY_PROJECT_DB)).toBe(false)
    expect(app.fake.hasDatabase(LEGACY_SIMULATION_DB)).toBe(false)
  })

  it('preserves account A data on sign-out while hiding it from guest and account B', async () => {
    const app = await boot({ user: 'user-a' })
    const a = app.scope.scopeForUserId('user-a')
    const aSessionId = app.studio.useStudioStore.getState().session.id
    renameStudio(app, 'A confidential plan')
    expect(await app.projects.saveProject()).toBe(true)
    await app.simulation.saveSimulation(makeScenario('A confidential rehearsal', 'scenario-a'), null, a)
    app.history.saveAnalysisHistory(makeAnalysis('analysis-a'), a)

    await signOutLocal(app)
    expect(app.scope.currentLocalScope().key).toBe('guest')
    expect(app.studio.useStudioStore.getState().session.name).toBe('Studio session')
    expect(app.studio.useStudioStore.getState().session.id).not.toBe(aSessionId)
    expect(app.projects.useProjectStore.getState().sessions.some((item) => item.name === 'A confidential plan')).toBe(false)
    expect(await app.simulation.listSimulationScenarios()).toEqual([])
    expect(app.history.readAnalysisHistory()).toEqual([])

    // Signing out never deletes the account's own browser copy.
    expect(app.fake.dump(app.scope.projectDatabaseName(a), 'sessions').map((item) => (item as { name: string }).name)).toEqual(['A confidential plan'])
    expect(app.fake.dump(app.scope.projectDatabaseName(a), 'meta')[0]).toMatchObject({ activeSessionId: aSessionId })
    expect(app.fake.dump(app.scope.simulationDatabaseName(a), 'scenarios')).toHaveLength(1)
    expect(app.memory.data.get(app.scope.analysisHistoryKey(a))).toContain('analysis-a')

    await switchUser(app, 'user-b')
    expect(app.studio.useStudioStore.getState().session.name).toBe('Studio session')
    expect(await app.simulation.listSimulationScenarios()).toEqual([])
    expect(app.history.readAnalysisHistory()).toEqual([])

    await switchUser(app, 'user-a')
    expect(app.studio.useStudioStore.getState().session.name).toBe('A confidential plan')
    expect((await app.simulation.listSimulationScenarios()).map((item) => item.scenario.name)).toEqual(['A confidential rehearsal'])
    expect(app.history.readAnalysisHistory().map((item) => item.analysisId)).toEqual(['analysis-a'])
  })

  it('deletes a saved simulation only from its own scope and keeps it gone after reload', async () => {
    const fake = createFakeIndexedDb()
    const memory = createMemoryStorage()
    const app = await boot({ fake, memory })
    const guest = app.scope.currentLocalScope()
    const a = app.scope.scopeForUserId('user-a')
    const deleted = makeScenario('Deletable rehearsal', 'scenario-delete')
    const kept = makeScenario('Kept rehearsal', 'scenario-keep')

    await app.simulation.saveSimulation(deleted, null, guest)
    await app.simulation.saveSimulation(kept, null, guest)
    await app.simulation.saveSimulation(deleted, null, a)

    await app.simulation.deleteSimulationScenario(deleted.id, a)

    expect(await app.simulation.listSimulationScenarios(a)).toEqual([])
    await expect(app.simulation.loadSimulation(deleted.id, a)).rejects.toThrow(/cannot be read/)
    // The other scope keeps its own copy of the same scenario id.
    expect((await app.simulation.listSimulationScenarios(guest)).map((item) => item.scenario.id).sort()).toEqual([deleted.id, kept.id].sort())
    expect((await app.simulation.loadSimulation(deleted.id, guest)).scenario.name).toBe('Deletable rehearsal')

    // A fresh runtime (page reload) reads the same scoped databases and never resurrects the deleted run.
    const reloaded = await boot({ fake, memory, user: 'user-a' })
    const reloadedA = reloaded.scope.scopeForUserId('user-a')
    expect(await reloaded.simulation.listSimulationScenarios(reloadedA)).toEqual([])
    await expect(reloaded.simulation.loadSimulation(deleted.id, reloadedA)).rejects.toThrow(/cannot be read/)
    expect((await reloaded.simulation.listSimulationScenarios(reloaded.scope.scopeForUserId(null))).map((item) => item.scenario.id).sort()).toEqual([deleted.id, kept.id].sort())
  })

  it('persists the ball size scale per saved scenario and defaults legacy records', async () => {
    const fake = createFakeIndexedDb()
    const memory = createMemoryStorage()
    const legacyScenario = { ...makeScenario('Legacy ball rehearsal', 'scenario-legacy-ball') } as Record<string, unknown>
    delete legacyScenario.ballScale
    fake.seed('tactical-genius-simulations:account:user-a', {
      scenarios: {
        keyPath: 'id',
        entries: [['scenario-legacy-ball', { id: 'scenario-legacy-ball', schemaVersion: 1, scenario: legacyScenario, engineVersion: null }]],
      },
    })
    const app = await boot({ fake, memory, user: 'user-a' })
    const a = app.scope.scopeForUserId('user-a')

    const legacy = await app.simulation.loadSimulation('scenario-legacy-ball', a)
    expect(legacy.scenario.ballScale).toBe(1)

    const scaled = { ...makeScenario('Scaled rehearsal', 'scenario-scaled'), ballScale: 1.65 }
    await app.simulation.saveSimulation(scaled, null, a)
    const loaded = await app.simulation.loadSimulation(scaled.id, a)
    expect(loaded.scenario.ballScale).toBe(1.65)
    expect(loaded.scenario).toEqual(scaled)
    expect((await app.simulation.listSimulationScenarios(a)).find((item) => item.scenario.id === scaled.id)?.scenario.ballScale).toBe(1.65)
  })
})

describe('legacy unscoped local data recovery', () => {
  it('stays hidden while signed out and for another account, then imports only after an explicit signed-in choice with backups', async () => {
    const fake = createFakeIndexedDb()
    const memory = createMemoryStorage()
    const legacyProject = makeProject('Legacy plan', 'ses_legacy')
    const legacyScenario = makeScenario('Legacy rehearsal', 'scenario-legacy')
    const legacyAnalysis = makeAnalysis('analysis-legacy')
    seedLegacyProjectDatabase(fake, legacyProject, 5)
    seedLegacySimulationDatabase(fake, [legacyScenario])
    memory.data.set(LEGACY_ANALYSIS_KEY, JSON.stringify([legacyAnalysis]))
    // Older unscoped journal belongs to account A only.
    fake.seed('tactical-genius-sync', {
      state: {
        entries: [['active', {
          binding: { userId: 'user-a', workspaceId: 'ws-a', revision: 3, base: { schemaVersion: 1 } },
          pendingInstall: null,
        }]],
      },
      backups: { keyPath: 'id', entries: [] },
    })

    const app = await boot({ fake, memory })
    // Signed-out guest sees neither legacy projects nor legacy simulator/analysis data.
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).toBeNull()
    expect(app.studio.useStudioStore.getState().session.name).toBe('Studio session')
    expect(await app.simulation.listSimulationScenarios()).toEqual([])
    expect(app.history.readAnalysisHistory()).toEqual([])

    // Account B is not the journal owner, so older data is not offered or importable.
    await switchUser(app, 'user-b')
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).toBeNull()
    await expect(app.legacy.importLegacyLocalData()).rejects.toThrow(/different account/i)
    expect(await app.journal.recoveryCopies('account:user-b')).toEqual([])
    expect(app.studio.useStudioStore.getState().session.name).toBe('Studio session')
    expect(await app.simulation.listSimulationScenarios()).toEqual([])
    expect(app.history.readAnalysisHistory()).toEqual([])

    // Account A gets the one-time explicit offer and adds its own current work first.
    await switchUser(app, 'user-a')
    const a = app.scope.scopeForUserId('user-a')
    const detected = await app.legacy.detectLegacyLocalDataForCurrentAccount()
    expect(detected?.project?.data.sessions[0]?.name).toBe('Legacy plan')
    expect(detected?.simulations).toHaveLength(1)
    expect(detected?.analysisHistory.map((item) => item.analysisId)).toEqual(['analysis-legacy'])

    renameStudio(app, 'Current account plan')
    expect(await app.projects.saveProject()).toBe(true)
    await app.simulation.saveSimulation(makeScenario('Current rehearsal', 'scenario-current'), null, a)
    app.history.saveAnalysisHistory(makeAnalysis('analysis-current'), a)

    const result = await app.legacy.importLegacyLocalData()
    expect(result).toMatchObject({ sessions: 1, squads: 2, formations: 0, simulations: 1, analyses: 1 })
    expect(app.studio.useStudioStore.getState().session.name).toBe('Legacy plan')
    expect((await app.simulation.listSimulationScenarios(a)).map((item) => item.scenario.name)).toEqual(['Legacy rehearsal'])
    expect(app.history.readAnalysisHistory(a).map((item) => item.analysisId)).toEqual(['analysis-current', 'analysis-legacy'])

    // Both the previous account copy and the untouched raw legacy source are backed up inside account A's scope only.
    const copies = await app.journal.recoveryCopies(a.key)
    expect(copies.map((copy) => copy.label)).toEqual(expect.arrayContaining([
      'Account copy before importing older local data',
      'Older local data raw source',
      'Older local data prepared for import',
    ]))
    const accountCopy = copies.find((copy) => copy.label === 'Account copy before importing older local data')!.bundle as {
      project: { data: { sessions: Array<{ name: string }> } }
      simulations: Array<{ scenario: { name: string } }>
    }
    expect(accountCopy.project.data.sessions[0]?.name).toBe('Current account plan')
    expect(accountCopy.simulations[0]?.scenario.name).toBe('Current rehearsal')
    const rawSource = copies.find((copy) => copy.label === 'Older local data raw source')!.bundle as {
      legacyProject: { data: { sessions: Array<{ name: string }> } }
      legacySimulations: Array<{ scenario: { name: string } }>
      legacyAnalysisHistory: Array<{ analysisId: string }>
    }
    expect(rawSource.legacyProject.data.sessions[0]?.name).toBe('Legacy plan')
    expect(rawSource.legacySimulations[0]?.scenario.name).toBe('Legacy rehearsal')
    expect(rawSource.legacyAnalysisHistory[0]?.analysisId).toBe('analysis-legacy')
    expect(await app.journal.recoveryCopies('account:user-b')).toEqual([])
    expect(await app.journal.recoveryCopies('guest')).toEqual([])

    // The original legacy stores remain untouched and recoverable.
    expect(fake.dump(LEGACY_PROJECT_DB, 'sessions').map((item) => (item as { name: string }).name)).toEqual(['Legacy plan'])
    expect(fake.dump(LEGACY_PROJECT_DB, 'meta')[0]).toMatchObject({ activeSessionId: 'ses_legacy', revision: 5 })
    expect(fake.dump(LEGACY_SIMULATION_DB, 'scenarios').map((item) => (item as { scenario: { name: string } }).scenario.name)).toEqual(['Legacy rehearsal'])
    expect(memory.data.get(LEGACY_ANALYSIS_KEY)).toBe(JSON.stringify([legacyAnalysis]))
    expect(JSON.parse(memory.data.get(LEGACY_DECISION_KEY) ?? 'null')).toMatchObject({ userId: 'user-a', choice: 'imported' })

    // The one-time choice is not offered again to this or another account.
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).toBeNull()
    await switchUser(app, 'user-b')
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).toBeNull()
    expect(app.studio.useStudioStore.getState().session.name).toBe('Studio session')
  })

  it('keeps dismissed older data hidden and untouched for every account', async () => {
    const fake = createFakeIndexedDb()
    const legacyProject = makeProject('Dismissed plan', 'ses_dismissed')
    seedLegacyProjectDatabase(fake, legacyProject, 2)
    const app = await boot({ fake, user: 'user-a' })
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).not.toBeNull()
    app.legacy.dismissLegacyLocalData()
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).toBeNull()
    await switchUser(app, 'user-b')
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).toBeNull()
    await signOutLocal(app)
    expect(await app.legacy.detectLegacyLocalDataForCurrentAccount()).toBeNull()
    expect(fake.dump(LEGACY_PROJECT_DB, 'sessions').map((item) => (item as { name: string }).name)).toEqual(['Dismissed plan'])
    expect(JSON.parse(app.memory.data.get(LEGACY_DECISION_KEY) ?? 'null')).toMatchObject({ userId: 'user-a', choice: 'dismissed' })
  })

  it('imports valid legacy simulator and analysis records even when the older project is damaged, without replacing the account project', async () => {
    const fake = createFakeIndexedDb()
    const memory = createMemoryStorage()
    // A damaged legacy project row set plus valid simulator/analysis data.
    fake.seed(LEGACY_PROJECT_DB, {
      meta: { entries: [['project', { schemaVersion: 900, savedAt: FIXTURE_DATE, revision: 1, activeSessionId: 'ses-bad' }]] },
      sessions: { keyPath: 'id', entries: [] },
      squads: { keyPath: 'id', entries: [] },
      formations: { keyPath: 'id', entries: [] },
    })
    seedLegacySimulationDatabase(fake, [makeScenario('Recovered rehearsal', 'scenario-recovered')])
    memory.data.set(LEGACY_ANALYSIS_KEY, JSON.stringify([makeAnalysis('analysis-recovered')]))
    const app = await boot({ fake, memory, user: 'user-a' })
    const a = app.scope.scopeForUserId('user-a')
    renameStudio(app, 'Keep this plan')
    expect(await app.projects.saveProject()).toBe(true)
    await app.simulation.saveSimulation(makeScenario('Account rehearsal', 'scenario-account'), null, a)

    const detected = await app.legacy.detectLegacyLocalDataForCurrentAccount()
    expect(detected?.project).toBeNull()
    expect(detected?.projectError).toBeTruthy()
    expect(detected?.simulations).toHaveLength(1)
    const result = await app.legacy.importLegacyLocalData()
    expect(result).toMatchObject({ sessions: 0, squads: 0, formations: 0, simulations: 1, analyses: 1 })
    expect(app.studio.useStudioStore.getState().session.name).toBe('Keep this plan')
    expect((await app.simulation.listSimulationScenarios(a)).map((item) => item.scenario.name)).toEqual(['Recovered rehearsal'])
    expect(app.history.readAnalysisHistory(a).map((item) => item.analysisId)).toEqual(['analysis-recovered'])
    // The damaged raw older project is still preserved in recovery copies.
    const copies = await app.journal.recoveryCopies(a.key)
    const rawSource = copies.find((copy) => copy.label === 'Older local data raw source')!.bundle as { legacyProject: unknown }
    expect(rawSource.legacyProject).toBeTruthy()
  })
})
