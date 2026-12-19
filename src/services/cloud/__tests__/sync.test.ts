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

async function setup(local: ProjectEnvelope, remote: ReturnType<typeof cloudRecord> | null, online = true, established = false) {
  vi.resetModules()
  memory.journal = {
    binding: established && remote ? {
      userId: 'coach-1', workspaceId: 'workspace-1', revision: remote.revision,
      base: { schemaVersion: 1, project: structuredClone(remote.project), simulations: structuredClone(remote.simulations) },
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

describe('workspace recovery and sync confirmation', () => {
  beforeEach(() => vi.unstubAllGlobals())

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

  it('never pushes an unbound empty device copy over existing cloud work and keeps both copies recoverable', async () => {
    const emptyDevice = project('Studio session')
    const shared = project('Existing shared work')
    const app = await setup(emptyDevice, cloudRecord(shared), true, true)

    await app.sync.selectCloudWorkspace('workspace-1')
    const result = await app.sync.flushWorkspaceSync()

    expect(result).toBe('pending')
    expect(memory.migrateProject).not.toHaveBeenCalled()
    expect(app.sync.getCloudSyncSnapshot().status).toBe('conflict')
    expect(memory.backups.map(({ bundle }) => bundle)).toEqual(expect.arrayContaining([
      expect.objectContaining({ project: expect.objectContaining({ data: expect.objectContaining({ sessions: expect.arrayContaining([expect.objectContaining({ name: 'Studio session' })]) }) }) }),
      expect.objectContaining({ project: expect.objectContaining({ data: expect.objectContaining({ sessions: expect.arrayContaining([expect.objectContaining({ name: 'Existing shared work' })]) }) }) }),
    ]))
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
