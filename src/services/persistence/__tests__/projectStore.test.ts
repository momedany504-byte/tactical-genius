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
  it('keeps live edits out of autosave and explicit exports, then restores the original workspace', async () => {
    const app = await setup()
    app.rename('Saved coach workspace')
    await app.saveProject()
    const original = app.useStudioStore.getState().session
    const writes = storage.save.mock.calls.length
    app.useStudioStore.getState().beginLiveLecture()
    app.rename('Temporary live board')
    app.useStudioStore.getState().setActiveFormat('5-a-side')
    await vi.advanceTimersByTimeAsync(1500)
    expect(storage.save).toHaveBeenCalledTimes(writes)
    expect(app.currentProject().data.sessions[0]!.name).toBe('Saved coach workspace')
    await app.saveProject()
    expect((storage.save.mock.calls.at(-1)![0] as ProjectEnvelope).data.sessions[0]!.name).toBe('Saved coach workspace')
    app.useStudioStore.getState().endLiveLecture()
    expect(app.useStudioStore.getState().session).toBe(original)
    expect(app.useStudioStore.getState().liveLectureBackup).toBeNull()
    expect(app.useProjectStore.getState().status).toBe('saved')
  })

  it('does not restore a previous live backup over an explicitly replaced project', async () => {
    const app = await setup()
    app.useStudioStore.getState().beginLiveLecture()
    expect(app.createProjectSession('Replacement', '', '7-a-side')).toBe(true)
    app.useStudioStore.getState().endLiveLecture()
    expect(app.useStudioStore.getState().session.name).toBe('Replacement')
    expect(app.useStudioStore.getState().liveLectureBackup).toBeNull()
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
