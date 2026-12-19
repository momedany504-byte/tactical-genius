import { afterEach, describe, expect, it, vi } from 'vitest'

const sync = vi.hoisted(() => ({ flush: vi.fn(), wait: vi.fn(), order: [] as string[] }))
vi.mock('../sync', () => ({
  flushWorkspaceSync: sync.flush,
  waitForActiveWorkspaceWrite: sync.wait,
}))

import { signOutWithWorkspaceSync } from '../signOut'

describe('safe workspace sign-out', () => {
  afterEach(() => { vi.clearAllMocks(); sync.order.length = 0 })

  it('waits for the IndexedDB save and queued cloud write before signing out', async () => {
    let finishLocal!: (saved: boolean) => void
    sync.flush.mockImplementation(async () => { sync.order.push('cloud flushed'); return 'synced' })
    const saveLocal = vi.fn(() => new Promise<boolean>((resolve) => { finishLocal = resolve }))
    const signOut = vi.fn(async () => { sync.order.push('signed out') })

    const pending = signOutWithWorkspaceSync(saveLocal, signOut)
    await Promise.resolve()
    expect(sync.flush).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
    finishLocal(true)

    await expect(pending).resolves.toBe('synced')
    expect(sync.order).toEqual(['cloud flushed', 'signed out'])
  })

  it('keeps the user signed in when local saving fails', async () => {
    const signOut = vi.fn(async () => undefined)
    await expect(signOutWithWorkspaceSync(async () => false, signOut)).rejects.toThrow(/export a backup/i)
    expect(sync.flush).not.toHaveBeenCalled()
    expect(sync.wait).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it('keeps the user signed in when cloud changes are offline or conflicted', async () => {
    const signOut = vi.fn(async () => undefined)
    sync.flush.mockResolvedValueOnce('pending').mockResolvedValueOnce('pending')
    await expect(signOutWithWorkspaceSync(async () => true, signOut)).resolves.toBe('pending')
    await expect(signOutWithWorkspaceSync(async () => true, signOut)).resolves.toBe('pending')
    expect(signOut).not.toHaveBeenCalled()
  })

  it('allows device-only sign-out only after saving locally and waiting for active cloud writes', async () => {
    const signOut = vi.fn(async () => { sync.order.push('signed out') })
    sync.wait.mockImplementation(async () => { sync.order.push('active write finished') })
    await expect(signOutWithWorkspaceSync(async () => { sync.order.push('local saved'); return true }, signOut, true)).resolves.toBe('local-only')
    expect(sync.order).toEqual(['local saved', 'active write finished', 'signed out'])
    expect(sync.flush).not.toHaveBeenCalled()
  })
})
