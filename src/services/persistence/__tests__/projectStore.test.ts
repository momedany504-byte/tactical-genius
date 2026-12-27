import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectEnvelope } from '../project'

const storage = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }))
vi.mock('../indexedDb', () => ({ IndexedDbAdapter: class {
  load = storage.load
  save = storage.save
} }))

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  storage.load.mockReset().mockResolvedValue(null)
  storage.save.mockReset().mockImplementation(async (_project: ProjectEnvelope, revision: number) => revision + 1)
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

async function setup() {
  const projects = await import('@/store/projectStore')
  const { useStudioStore } = await import('@/store/studioStore')
  await projects.initializeProjects()
  const rename = (name: string) => useStudioStore.setState({ session: { ...useStudioStore.getState().session, name } })
  return { ...projects, useStudioStore, rename }
}

describe('project save coordinator', () => {
  it('creates a blank Open Play board, opens it in the Studio and exposes no set-piece template API', async () => {
    const app = await setup()
    const before = app.useProjectStore.getState().sessions.length
    expect('createProjectSessionFromTemplate' in app).toBe(false)
    expect(app.createProjectSession('Open Play', '', '11-a-side')).toBe(true)
    const active = app.useStudioStore.getState().session
    const session = app.useProjectStore.getState().sessions.find((candidate) => candidate.id === active.id)
    expect(session?.name).toBe('Open Play')
    expect(session).not.toHaveProperty('boardCategory')
    expect(session).not.toHaveProperty('setPieceType')
    expect(app.currentProject().data.sessions).toHaveLength(before + 1)
    await app.saveProject()
    expect(app.useProjectStore.getState().status).toBe('saved')
  })

  it('saves a local Club Brand Kit (no account needed) inside the same project payload', async () => {
    const app = await setup()
    const kit = {
      teamName: 'Local Club', primaryColor: '#2FBF7A', secondaryColor: '#0B1F16', coachName: 'Coach',
      logoDataUrl: null, updatedAt: '2026-12-27T00:00:00.000Z',
    }
    expect(app.saveBrandKit(kit)).toBe(true)
    expect(app.currentProject().data.brandKit).toEqual(kit)
    await app.saveProject()
    expect((storage.save.mock.calls.at(-1)![0] as ProjectEnvelope).data.brandKit).toEqual(kit)
    expect(app.saveBrandKit({ ...kit, primaryColor: 'red' })).toBe(false)
    expect(app.useProjectStore.getState().brandKit).toEqual(kit)
  })

  it('serializes edits made during a save and only then reports saved', async () => {
    const app = await setup()
    await app.saveProject()
    let finish!: (revision: number) => void
    storage.save.mockImplementationOnce(() => new Promise<number>((resolve) => { finish = resolve }))
    app.rename('First edit')
    const pending = app.saveProject()
    expect(app.useProjectStore.getState().status).toBe('saving')
    app.rename('Second edit')
    expect(app.useProjectStore.getState().status).toBe('unsaved')
    finish(2)
    expect(await pending).toBe(true)
    expect(storage.save.mock.calls.slice(-2).map(([project]) => project.data.sessions[0].name)).toEqual(['First edit', 'Second edit'])
    expect(storage.save.mock.calls.slice(-2).map(([, revision]) => revision)).toEqual([1, 2])
    expect(app.useProjectStore.getState().status).toBe('saved')
  })

  it('retains edits across session switches before the debounce expires', async () => {
    const app = await setup()
    const original = app.useStudioStore.getState().session.id
    app.rename('Edited before switching')
    expect(app.createProjectSession('Second session', '', '7-a-side')).toBe(true)
    app.openProjectSession(original)
    expect(app.useStudioStore.getState().session.name).toBe('Edited before switching')
    await vi.advanceTimersByTimeAsync(700)
    const project = storage.save.mock.calls.at(-1)![0] as ProjectEnvelope
    expect(project.data.sessions).toHaveLength(2)
    expect(project.data.activeSessionId).toBe(original)
    expect(app.useProjectStore.getState().status).toBe('saved')
  })

  it('retries after a rejected transaction without losing unsaved work', async () => {
    const app = await setup()
    app.rename('Keep me')
    storage.save.mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
    expect(await app.saveProject()).toBe(false)
    expect(app.useProjectStore.getState().status).toBe('error')
    expect(app.useStudioStore.getState().session.name).toBe('Keep me')
    expect(await app.saveProject()).toBe(true)
    expect(storage.save.mock.calls.at(-1)![1]).toBe(0)
  })

  it('preserves corrupt raw data and never autosaves over it', async () => {
    const raw = { schemaVersion: 900, data: { recoverable: 'keep original' } }
    storage.load.mockResolvedValue({ revision: 4, raw })
    const app = await setup()
    app.rename('Memory work')
    await vi.advanceTimersByTimeAsync(1500)
    expect(app.useProjectStore.getState().rawBackup).toBe(raw)
    expect(app.useProjectStore.getState().status).toBe('memory')
    expect(await app.saveProject()).toBe(false)
    expect(storage.save).not.toHaveBeenCalled()
  })

  it('does not persist intermediate drag snapshots', async () => {
    const app = await setup()
    app.useStudioStore.getState().beginEditGroup()
    app.rename('Intermediate drag')
    expect(await app.saveProject()).toBe(false)
    expect(storage.save).not.toHaveBeenCalled()
    app.useStudioStore.getState().cancelEditGroup()
    await vi.advanceTimersByTimeAsync(700)
    expect(app.useProjectStore.getState().status).toBe('saved')
    expect((storage.save.mock.calls.at(-1)![0] as ProjectEnvelope).data.sessions[0]!.name).not.toBe('Intermediate drag')
  })
})
