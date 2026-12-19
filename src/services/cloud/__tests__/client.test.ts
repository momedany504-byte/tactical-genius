import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStudioSession } from '@/store/studioState'
import { CloudClientError, listOrganizations, loadCloudProject, migrateProject } from '../client'

describe('cloud project adapter', () => {
  const storage = new Map<string, string>()
  const session = { access_token: 'access-token', refresh_token: 'refresh-token', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-1', email: 'coach@example.test' } }

  beforeEach(() => {
    storage.clear()
    storage.set('tg:cloud-session:v1', JSON.stringify(session))
    vi.stubEnv('VITE_SUPABASE_URL', 'https://supabase.example.test')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    vi.stubGlobal('window', { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) } })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('loads a versioned cloud snapshot and its revision using the signed-in token', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify([{ schema_version: 1, payload: { activeSessionId: 'ses-1', sessions: [], squads: [], formations: [] }, local_saved_at: '2026-12-18T00:00:00.000Z', revision: 4 }]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const record = await loadCloudProject('org-1', 'user-1')
    expect(record?.revision).toBe(4)
    expect(record?.project.data.activeSessionId).toBe('ses-1')
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({ authorization: 'Bearer access-token', apikey: 'public-anon-key' })
  })

  it('shows explicitly accepted team workspaces returned for the signed-in account', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{
      role: 'analyst', organization: { id: 'team-1', name: 'Northside', kind: 'team', owner_id: 'owner-1', created_at: '2026-12-20T00:00:00Z' },
    }]), { status: 200 })))
    await expect(listOrganizations()).resolves.toMatchObject([{ id: 'team-1', name: 'Northside', role: 'analyst', kind: 'team' }])
  })

  it('uses a revision-checked update and reports a stale cloud record', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify([]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const active = createStudioSession()
    const project = { schemaVersion: 1 as const, savedAt: active.updatedAt, data: { activeSessionId: active.id, sessions: [active], squads: [], formations: [] } }
    await expect(migrateProject(project, 'org-1', 4, [], 'user-1')).rejects.toMatchObject({ code: 'conflict' })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toContain('revision=eq.4')
    expect(init?.method).toBe('PATCH')
    expect(JSON.parse(String(init?.body)).revision).toBe(5)
  })

  it('rejects a malformed cloud revision instead of returning an unusable project', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ schema_version: 1, payload: {}, local_saved_at: 'now', revision: 0 }]), { status: 200 })))
    await expect(loadCloudProject('org-1', 'user-1')).rejects.toBeInstanceOf(CloudClientError)
  })
})
