import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStudioSession } from '@/store/studioState'
import type { ProjectEnvelope } from '@/services/persistence/project'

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

  it('restores an existing shared workspace on a new device after preserving the device copy', async () => {
    const local = project('Device copy')
    const shared = project('Shared coaching plan')
    const app = await setup(local, cloudRecord(shared))

    await app.sync.selectCloudWorkspace('workspace-1')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('conflict')
    await app.sync.resolveWorkspace('shared')

    expect(app.read().project.data.sessions[0]?.name).toBe('Shared coaching plan')
    expect(app.install).toHaveBeenCalledOnce()
    expect(memory.backups.map(({ label }) => label)).toEqual(expect.arrayContaining(['Local copy at sync review', 'Shared copy at sync review', 'Device copy before resolution', 'Before loading shared workspace']))
    expect(app.sync.getCloudSyncSnapshot().status).toBe('synced')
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
    const app = await setup(project('Local'), cloudRecord(project('Shared')))
    await app.sync.selectCloudWorkspace('workspace-1')
    expect(app.sync.getCloudSyncSnapshot().status).toBe('conflict')
    await expect(app.sync.flushWorkspaceSync()).resolves.toBe('pending')

    const offline = await setup(project('Offline local'), null, false)
    await offline.sync.selectCloudWorkspace('workspace-1')
    expect(offline.sync.getCloudSyncSnapshot().status).toBe('offline')
    await expect(offline.sync.flushWorkspaceSync()).resolves.toBe('pending')
    expect(offline.sync.getCloudSyncSnapshot().status).not.toBe('synced')
  })
})
