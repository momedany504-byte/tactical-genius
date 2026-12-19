import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryStorage, installBrowserStubs, type MemoryStorage } from '@/test/browserEnv'
import { makeProject } from '@/test/fixtures'
import {
  CloudClientError,
  createOrganization,
  ensurePersonalWorkspace,
  listOrganizations,
  loadCloudProject,
  migrateProject,
  readCloudSession,
  signOut,
} from '../client'

const SESSION_KEY = 'tg:cloud-session:v1'
const USER_1 = { access_token: 'token-user-1', refresh_token: 'refresh-1', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-1', email: 'one@example.test' } }

function json(status: number, body: unknown): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), { status })
}

function signInAs(memory: MemoryStorage, value: unknown): void {
  memory.data.set(SESSION_KEY, JSON.stringify(value))
}

let memory: MemoryStorage

beforeEach(() => {
  memory = createMemoryStorage()
  installBrowserStubs(memory.storage)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://supabase.example.test')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('cloud account checks before any request', () => {
  it('rejects every signed-out read/write without touching the network', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const project = makeProject()

    await expect(loadCloudProject('org-1', 'user-1')).rejects.toMatchObject({ code: 'unauthorized' })
    await expect(migrateProject(project, 'org-1', undefined, [], 'user-1')).rejects.toMatchObject({ code: 'unauthorized' })
    await expect(listOrganizations()).rejects.toMatchObject({ code: 'unauthorized' })
    await expect(createOrganization('Team')).rejects.toMatchObject({ code: 'unauthorized' })
    await expect(ensurePersonalWorkspace()).rejects.toMatchObject({ code: 'unauthorized' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects cross-account calls for a different expected user before loading or writing a workspace', async () => {
    signInAs(memory, USER_1)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const project = makeProject()

    await expect(loadCloudProject('org-1', 'user-2')).rejects.toMatchObject({ code: 'conflict' })
    await expect(migrateProject(project, 'org-1', 1, [], 'user-2')).rejects.toMatchObject({ code: 'conflict' })
    await expect(loadCloudProject('org-1', '')).rejects.toMatchObject({ code: 'conflict' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('propagates RLS 401/403 rejection instead of returning empty or cached data', async () => {
    signInAs(memory, USER_1)
    const fetchMock = vi.fn(async () => json(403, { message: 'permission denied' }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(loadCloudProject('other-workspace', 'user-1')).rejects.toMatchObject({ code: 'unauthorized' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/rest/v1/workspace_snapshots?')
    expect(url).toContain('organization_id=eq.other-workspace')
    expect(init.headers).toMatchObject({ authorization: 'Bearer token-user-1' })
  })

  it('never adopts a refreshed token that belongs to a different account', async () => {
    signInAs(memory, { ...USER_1, expires_at: 1 })
    const refreshed = { access_token: 'new-token', refresh_token: 'new-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-2' } }
    const fetchMock = vi.fn(async () => json(200, refreshed))
    vi.stubGlobal('fetch', fetchMock)

    await expect(loadCloudProject('org-1', 'user-1')).rejects.toMatchObject({ code: 'unauthorized' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(readCloudSession()).toBeNull()
    expect(memory.data.has(SESSION_KEY)).toBe(false)
  })
})

describe('personal workspace and session boundaries', () => {
  it('looks up only the signed-in user’s personal workspace, then creates it and retries after a conflict', async () => {
    signInAs(memory, USER_1)
    const created = { id: 'personal-1', name: 'Personal workspace', owner_id: 'user-1', created_at: '2026-12-19T00:00:00.000Z' }
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      if (init?.method === 'POST') return json(409, { code: '23505', message: 'duplicate key value' })
      return calls.filter((call) => call.init?.method !== 'POST').length === 1 ? json(200, []) : json(200, [created])
    })
    vi.stubGlobal('fetch', fetchMock)

    const workspace = await ensurePersonalWorkspace()
    expect(workspace).toMatchObject({ id: 'personal-1', kind: 'personal', ownerId: 'user-1', role: 'owner' })
    expect(calls).toHaveLength(3)
    for (const lookup of calls.filter((call) => call.init?.method !== 'POST')) {
      expect(lookup.url).toContain('kind=eq.personal')
      expect(lookup.url).toContain('owner_id=eq.user-1')
      expect(lookup.init?.headers).toMatchObject({ authorization: 'Bearer token-user-1' })
    }
    const post = calls.find((call) => call.init?.method === 'POST')!
    expect(post.url).toBe('https://supabase.example.test/rest/v1/organizations')
    expect(JSON.parse(String(post.init?.body))).toEqual({ name: 'Personal workspace', owner_id: 'user-1', kind: 'personal' })
  })

  it('returns an existing personal workspace without attempting creation', async () => {
    signInAs(memory, USER_1)
    const created = { id: 'personal-1', name: 'My private space', owner_id: 'user-1', created_at: '2026-12-19T00:00:00.000Z' }
    const fetchMock = vi.fn(async () => json(200, [created]))
    vi.stubGlobal('fetch', fetchMock)
    await expect(ensurePersonalWorkspace()).resolves.toMatchObject({ id: 'personal-1', name: 'My private space', kind: 'personal', ownerId: 'user-1' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fails rather than guessing a personal workspace when the retry finds nothing', async () => {
    signInAs(memory, USER_1)
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => init?.method === 'POST' ? json(409, {}) : json(200, []))
    vi.stubGlobal('fetch', fetchMock)
    await expect(ensurePersonalWorkspace()).rejects.toBeInstanceOf(CloudClientError)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('clears the stored session on sign-out even if the logout request fails', async () => {
    signInAs(memory, USER_1)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    await expect(signOut()).resolves.toBeUndefined()
    expect(readCloudSession()).toBeNull()
    expect(memory.data.has(SESSION_KEY)).toBe(false)
  })
})
