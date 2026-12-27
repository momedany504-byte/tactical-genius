import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStudioSession } from '@/store/studioState'
import type { ProjectEnvelope } from '@/services/persistence/project'
import { makeScenario } from '@/test/fixtures'
import { validateSimulationScenario } from '@/services/simulation/scenario'
import { createPitchConfiguration } from '@/domain'

const memory = vi.hoisted(() => ({
  journal: { binding: null as unknown, pendingInstall: null as unknown },
  backups: [] as Array<{ label: string; bundle: unknown }>,
  loadCloudProject: vi.fn(),
  migrateProject: vi.fn(),
}))

vi.mock('../client', () => ({
  CloudClientError: class CloudClientError extends Error {
    readonly code: string
    constructor(message: string, code = 'server') { super(message); this.code = code }
  },
  loadCloudProject: memory.loadCloudProject,
  migrateProject: memory.migrateProject,
  ensurePersonalWorkspace: vi.fn(async () => ({ id: 'personal-workspace', name: 'Personal workspace', role: 'owner', kind: 'personal' })),
}))
vi.mock('../session', () => ({
  readCloudSession: () => ({ access_token: 'test-token', user: { id: 'coach-1' } }),
}))
vi.mock('../config', () => ({ cloudConfigured: () => true }))
vi.mock('@/services/auth/capabilities', () => ({
  ensureAdminAccess: vi.fn(async () => true),
  ensureCloudAccess: vi.fn(async () => true),
}))
vi.mock('../journal', () => ({
  readJournal: async () => structuredClone(memory.journal),
  writeJournal: async (journal: typeof memory.journal) => { memory.journal = structuredClone(journal) },
  preserveCopy: async (label: string, bundle: unknown) => { memory.backups.push({ label, bundle: structuredClone(bundle) }) },
}))

function project(name: string): ProjectEnvelope {
  const session = { ...createStudioSession(), name }
  return { schemaVersion: 1, savedAt: session.updatedAt, data: { activeSessionId: session.id, sessions: [session], squads: [], formations: [] } }
}
function cloudRecord(value: ProjectEnvelope) {
  return { project: value, revision: 3, simulations: [] }
}

async function setup(local: ProjectEnvelope, remote: ReturnType<typeof cloudRecord> | null, online = true, established = false, base?: ProjectEnvelope) {
  vi.resetModules()
  memory.journal = {
    binding: established && remote ? {
      userId: 'coach-1', workspaceId: 'workspace-1', revision: remote.revision,
      base: { schemaVersion: 1, project: structuredClone(base ?? remote.project), simulations: structuredClone(remote.simulations) },
    } : null,
    pendingInstall: null,
  }
  memory.backups = []
  memory.loadCloudProject.mockReset().mockImplementation(async () => remote)
  memory.migrateProject.mockReset().mockResolvedValue(4)
  vi.stubGlobal('navigator', {
    onLine: online,
    locks: { request: async (_name: string, action: () => Promise<void>) => action() },
  })
  const sync = await import('../sync')
  let current = { schemaVersion: 1 as const, project: structuredClone(local), simulations: [] as unknown[] }
  const install = vi.fn(async (bundle: typeof current) => { current = structuredClone(bundle) })
  await sync.initializeCloudSync({ read: async () => structuredClone(current), install })
  return { sync, read: () => current, install }
}

describe('workspace recovery and automatic cloud sync', () => {
  beforeEach(() => { vi.unstubAllGlobals() })

  it('merges local and cloud boards on the first sync without overwriting either side', async () => {
    const local = project('Device copy')
    const shared = project('Shared coaching plan')
    const app = await setup(local, cloudRecord(shared))

    await app.sync.selectCloudWorkspace('workspace-1')

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.status).toBe('synced')
    expect(snapshot.review).toBeNull()
    // Both the device board and the cloud board survive the first merge.
    expect(app.read().project.data.sessions.map((session) => session.name).sort()).toEqual(['Device copy', 'Shared coaching plan'])
    expect(app.install).toHaveBeenCalledOnce()
    expect(memory.migrateProject).toHaveBeenCalledOnce()
    expect(memory.backups.map(({ label }) => label)).toEqual(expect.arrayContaining(['Shared copy before first-sync merge', 'Before loading shared workspace']))
  })

  it('automatically loads an existing cloud workspace onto a fresh starter device without a review prompt', async () => {
    const starterDevice = project('Studio session')
    const shared = project('Existing shared work')
    const app = await setup(starterDevice, cloudRecord(shared))

    await app.sync.selectCloudWorkspace('workspace-1')

    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.sync.getCloudSyncSnapshot().review).toBeNull()
    expect(app.read().project.data.sessions[0]?.name).toBe('Existing shared work')
    expect(app.install).toHaveBeenCalledOnce()
    expect(memory.migrateProject).not.toHaveBeenCalled()
    expect(memory.backups.map(({ label }) => label)).toContain('Before loading shared workspace')
  })

  it('automatically opens the private workspace and loads its cloud copy after sign-in', async () => {
    const cloudPlan = project('Cloud lecture plan')
    const app = await setup(project('Studio session'), cloudRecord(cloudPlan))

    await app.sync.resumeAccountSync()

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.workspaceId).toBe('personal-workspace')
    expect(snapshot.status).toBe('synced')
    expect(snapshot.review).toBeNull()
    expect(app.read().project.data.sessions[0]?.name).toBe('Cloud lecture plan')
  })

  it('restores cloud work when a bound device cache only contains the starter copy', async () => {
    const shared = project('Existing shared work')
    const app = await setup(project('Studio session'), cloudRecord(shared), true, true)

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.status).toBe('synced')
    expect(snapshot.review).toBeNull()
    expect(app.install).toHaveBeenCalledOnce()
    expect(memory.migrateProject).not.toHaveBeenCalled()
    expect(app.read().project.data.sessions[0]?.name).toBe('Existing shared work')
    await expect(app.sync.flushWorkspaceSync()).resolves.toBe('synced')
  })

  it('uploads local account work automatically when the workspace has no cloud copy yet', async () => {
    const plan = project('Coach plan')
    const app = await setup(plan, null)

    await app.sync.selectCloudWorkspace('workspace-1')

    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.sync.getCloudSyncSnapshot().review).toBeNull()
    expect(memory.migrateProject).toHaveBeenCalledOnce()
    expect(memory.migrateProject).toHaveBeenCalledWith(expect.any(Object), 'workspace-1', undefined, [], 'coach-1')
    expect(app.read().project.data.sessions[0]?.name).toBe('Coach plan')
  })

  it('auto-pushes local edits when the cloud copy has not changed since the shared base', async () => {
    const base = project('Common plan')
    const localEdit = project('Device edit')
    const app = await setup(localEdit, cloudRecord(base), true, true, base)

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.status).toBe('synced')
    expect(snapshot.review).toBeNull()
    expect(memory.migrateProject).toHaveBeenCalledOnce()
    expect(app.read().project.data.sessions[0]?.name).toBe('Device edit')
  })

  it('shows a review only when both the device and cloud copies changed since their shared base', async () => {
    const base = project('Common plan')
    const localEdit = project('Device edit')
    const cloudEdit = project('Cloud edit')
    const app = await setup(localEdit, cloudRecord(cloudEdit), true, true, base)

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.status).toBe('conflict')
    expect(snapshot.review?.local.project.data.sessions[0]?.name).toBe('Device edit')
    expect(snapshot.review?.remote?.project.data.sessions[0]?.name).toBe('Cloud edit')
    expect(memory.migrateProject).not.toHaveBeenCalled()
    expect(app.read().project.data.sessions[0]?.name).toBe('Device edit')
    expect(memory.backups.map(({ label }) => label)).toEqual(expect.arrayContaining(['Local copy at sync review', 'Shared copy at sync review']))
    await expect(app.sync.flushWorkspaceSync()).resolves.toBe('pending')
  })

  it('flushes local edits to the current workspace before opening another workspace', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    await app.install({ schemaVersion: 1, project: project('Unsynced personal edit'), simulations: [] })
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1' ? cloudRecord(personal) : cloudRecord(team))
    memory.migrateProject.mockClear()

    await app.sync.selectCloudWorkspace('team-workspace')

    expect(memory.migrateProject).toHaveBeenCalledOnce()
    expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe('team-workspace')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.read().project.data.sessions[0]?.name).toBe('Team plan')
  })

  it('opens a clean workspace directly from its cloud copy without a review prompt', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1' ? cloudRecord(personal) : cloudRecord(team))

    await app.sync.selectCloudWorkspace('team-workspace')

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.workspaceId).toBe('team-workspace')
    expect(snapshot.status).toBe('synced')
    expect(snapshot.review).toBeNull()
    expect(app.read().project.data.sessions[0]?.name).toBe('Team plan')
    expect(memory.migrateProject).not.toHaveBeenCalled()
  })

  it('does not report an offline or conflicted workspace as synced', async () => {
    const base = project('Base plan')
    const app = await setup(project('Local edited'), cloudRecord(project('Shared edited')), true, true, base)
    await app.sync.selectCloudWorkspace('workspace-1')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('conflict')
    await expect(app.sync.flushWorkspaceSync()).resolves.toBe('pending')

    const offline = await setup(project('Offline local'), null, false)
    await offline.sync.selectCloudWorkspace('workspace-1')
    expect(offline.sync.getCloudSyncSnapshot().status).toBe('offline')
    await expect(offline.sync.flushWorkspaceSync()).resolves.toBe('pending')
    expect(offline.sync.getCloudSyncSnapshot().status).not.toBe('synced')
  })

  it('switches rapidly between clean existing workspaces without locking or reporting a sync issue', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const third = project('Third plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => {
      if (workspaceId === 'workspace-1') return cloudRecord(personal)
      if (workspaceId === 'team-workspace') return cloudRecord(team)
      if (workspaceId === 'third-workspace') return cloudRecord(third)
      return null
    })
    const history: string[] = []
    const unsubscribe = app.sync.subscribeCloudSync(() => {
      const current = app.sync.getCloudSyncSnapshot()
      history.push(`${current.status}:${current.message}`)
    })

    // Two Open clicks fired before either switch settles must be serialized.
    const results = await Promise.allSettled([
      app.sync.selectCloudWorkspace('team-workspace'),
      app.sync.selectCloudWorkspace('third-workspace'),
    ])
    unsubscribe()

    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled'])
    expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe('third-workspace')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.read().project.data.sessions[0]?.name).toBe('Third plan')
    expect(history.some((entry) => entry.includes('still syncing'))).toBe(false)
    expect(history.some((entry) => entry.startsWith('error:'))).toBe(false)

    // Repeatedly cycling back and forth must keep settling on Synced.
    for (const workspaceId of ['workspace-1', 'team-workspace', 'workspace-1', 'third-workspace', 'team-workspace']) {
      await app.sync.selectCloudWorkspace(workspaceId)
      expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
      expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe(workspaceId)
    }
    expect(memory.migrateProject).not.toHaveBeenCalled()
  })

  it('ignores local-only timestamp metadata when deciding whether a workspace is clean', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1' ? cloudRecord(personal) : cloudRecord(team))

    // Another tab re-saved the same clean bundle with a new envelope timestamp:
    // it is the same coaching content, not newer work.
    const binding = memory.journal.binding as { base: { project: { savedAt: string } } }
    binding.base.project.savedAt = '2030-01-01T00:00:00.000Z'
    await app.sync.refreshWorkspace()
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')

    // A timestamp-only refresh of the local session is not an unsynced edit either.
    const bumped = structuredClone(app.read())
    bumped.project.data.sessions[0]!.updatedAt = '2030-01-01T00:00:00.000Z'
    await app.install(bumped)
    await app.sync.selectCloudWorkspace('team-workspace')
    expect(memory.migrateProject).not.toHaveBeenCalled()
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.read().project.data.sessions[0]?.name).toBe('Team plan')
  })

  it('awaits an in-flight background save before switching and succeeds once it completes', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1' ? cloudRecord(personal) : cloudRecord(team))
    await app.install({ schemaVersion: 1, project: project('Unsynced personal edit'), simulations: [] })
    let release!: () => void
    memory.migrateProject.mockImplementationOnce(() => new Promise<number>((resolve) => { release = () => resolve(4) }))
    const inFlight = app.sync.refreshWorkspace()
    await vi.waitFor(() => expect(memory.migrateProject).toHaveBeenCalledOnce())

    const switching = app.sync.selectCloudWorkspace('team-workspace')
    let settled = false
    void switching.then(() => { settled = true }, () => { settled = true })
    await new Promise((resolve) => setTimeout(resolve, 25))

    // The switch is waiting for the background save instead of failing with "still syncing".
    expect(settled).toBe(false)
    expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe('workspace-1')
    expect(app.sync.getCloudSyncSnapshot().status).not.toBe('error')

    release()
    await inFlight
    await expect(switching).resolves.toBeUndefined()
    expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe('team-workspace')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.read().project.data.sessions[0]?.name).toBe('Team plan')
  })

  it('clears Saving… and surfaces the real error when a pre-switch flush fails, without locking switching', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1' ? cloudRecord(personal) : cloudRecord(team))
    await app.install({ schemaVersion: 1, project: project('Unsynced personal edit'), simulations: [] })
    memory.migrateProject.mockRejectedValueOnce(Object.assign(new Error('The cloud service returned HTTP 503.'), { code: 'server' }))

    const failure = await app.sync.selectCloudWorkspace('team-workspace').then(
      () => null,
      (error: unknown) => error,
    )
    expect(failure).toBeInstanceOf(app.sync.WorkspaceSwitchBlockedError)
    expect((failure as Error).message).toContain('HTTP 503')
    expect((failure as Error).message).not.toContain('still syncing')

    const failed = app.sync.getCloudSyncSnapshot()
    expect(failed.status).toBe('error')
    expect(failed.status).not.toBe('syncing')
    expect(failed.message).toContain('HTTP 503')
    expect(failed.message).not.toBe('Syncing changes…')
    expect(failed.workspaceId).toBe('workspace-1')
    expect(app.read().project.data.sessions[0]?.name).toBe('Unsynced personal edit')

    // Once the service recovers a plain retry must still switch: the failure
    // did not leave the previous workspace permanently locked.
    memory.migrateProject.mockResolvedValue(4)
    await expect(app.sync.selectCloudWorkspace('team-workspace')).resolves.toBeUndefined()
    expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe('team-workspace')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.read().project.data.sessions[0]?.name).toBe('Team plan')
  })

  it('allows an explicit discard-and-switch after a failed flush and keeps a recovery copy', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1' ? cloudRecord(personal) : cloudRecord(team))
    await app.install({ schemaVersion: 1, project: project('Unsynced personal edit'), simulations: [] })
    memory.migrateProject.mockRejectedValueOnce(Object.assign(new Error('Cloud authentication has expired or does not allow this action. Sign in again.'), { code: 'unauthorized' }))

    await expect(app.sync.selectCloudWorkspace('team-workspace')).rejects.toMatchObject({ canDiscardLocal: true, code: 'error' })
    await expect(app.sync.selectCloudWorkspace('team-workspace', { discardLocalChanges: true })).resolves.toBeUndefined()

    expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe('team-workspace')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
    expect(app.read().project.data.sessions[0]?.name).toBe('Team plan')
    expect(memory.backups.map(({ label }) => label)).toContain('Before loading shared workspace')
  })

  it('stops waiting for a hung background sync at the switch timeout and clears Saving…', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1' ? cloudRecord(personal) : cloudRecord(team))
    await app.install({ schemaVersion: 1, project: project('Unsynced personal edit'), simulations: [] })
    let release!: () => void
    memory.migrateProject.mockImplementationOnce(() => new Promise<number>((resolve) => { release = () => resolve(4) }))
    const inFlight = app.sync.refreshWorkspace()
    await vi.waitFor(() => expect(memory.migrateProject).toHaveBeenCalledOnce())

    vi.useFakeTimers()
    try {
      const switching = app.sync.selectCloudWorkspace('team-workspace').then(
        () => null,
        (error: unknown) => error,
      )
      await vi.advanceTimersByTimeAsync(app.sync.WORKSPACE_SWITCH_TIMEOUT_MS + 25)
      const failure = await switching
      expect(failure).toBeInstanceOf(app.sync.WorkspaceSwitchBlockedError)
      expect((failure as InstanceType<typeof app.sync.WorkspaceSwitchBlockedError>).code).toBe('timeout')
      expect(app.sync.getCloudSyncSnapshot().status).toBe('error')
      expect(app.sync.getCloudSyncSnapshot().message).toContain('did not finish in time')
      expect(app.sync.getCloudSyncSnapshot().workspaceId).toBe('workspace-1')
    } finally {
      vi.useRealTimers()
      release()
      await inFlight
    }
  })

  it('switches from a clean existing workspace to a legacy-backed workspace without a conflict', async () => {
    const personal = project('Personal plan')
    const legacyPlan = project('Older shared plan')
    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => {
      if (workspaceId === 'workspace-1') return cloudRecord(personal)
      if (workspaceId === 'legacy-workspace') return { project: legacyPlan, revision: 2, simulations: [], legacy: true }
      return null
    })

    await app.sync.selectCloudWorkspace('legacy-workspace')

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.workspaceId).toBe('legacy-workspace')
    expect(snapshot.status).toBe('synced')
    expect(snapshot.review).toBeNull()
    expect(app.read().project.data.sessions[0]?.name).toBe('Older shared plan')
    expect(memory.migrateProject).toHaveBeenCalledWith(expect.any(Object), 'legacy-workspace', undefined, [], 'coach-1')
  })

  it('syncs an existing workspace whose saved simulation scenario has drifted official pitch markings', async () => {
    const personal = project('Personal plan')
    const team = project('Team plan')
    const legacy = structuredClone(makeScenario('Legacy rehearsal', 'legacy-scenario'))
    // Official markings from an older IFAB preset: slightly drifted from today's canonical values.
    legacy.workspace.pitch.markings.goal = { ...legacy.workspace.pitch.markings.goal, width: 7.33 }
    // The strict validator must still reject this snapshot (so this is a genuine regression).
    expect(() => validateSimulationScenario(legacy)).toThrow(/IFAB standard markings cannot be modified/)
    const legacyRecord = { id: legacy.id, schemaVersion: 1, scenario: legacy, engineVersion: null }

    const app = await setup(personal, cloudRecord(personal), true, true)
    memory.loadCloudProject.mockImplementation(async (workspaceId: string) => workspaceId === 'workspace-1'
      ? cloudRecord(personal)
      : { ...cloudRecord(team), simulations: [legacyRecord] })

    await expect(app.sync.selectCloudWorkspace('team-workspace')).resolves.toBeUndefined()

    const snapshot = app.sync.getCloudSyncSnapshot()
    expect(snapshot.workspaceId).toBe('team-workspace')
    expect(snapshot.status).toBe('synced')
    expect(snapshot.review).toBeNull()
    const installed = app.read().simulations[0] as { scenario: { workspace: { pitch: unknown } } }
    expect(installed.scenario.workspace.pitch).toEqual(createPitchConfiguration('11-a-side', { standard: 'official' }))
  })
})
