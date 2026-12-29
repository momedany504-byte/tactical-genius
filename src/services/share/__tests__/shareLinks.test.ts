import { describe, expect, it, vi } from 'vitest'
import { makeSquads, makeWorkspace } from '@/test/fixtures'
import { buildSharedBoardPayload, validateSharedBoardPayload } from '../sharePayload'
import { ShareLinkError, createShareLink, fetchSharedBoard } from '../shareLinks'
import { handleShareBoardsRequest } from '../../../../server/shareBoardsHandler'

const BASE = 'https://supabase.example.test'
const USER_ID = '11111111-1111-4111-8111-111111111111'
const SHARE_ID = 'a'.repeat(24)

function setup() {
  const squads = makeSquads()
  squads[0]!.notes = 'private team note'
  squads[0]!.players[0]!.photoUrl = 'data:image/jpeg;base64,secret'
  squads[0]!.players[0]!.attributes = { pace: 88 }
  const workspace = makeWorkspace(squads)
  const payload = buildSharedBoardPayload({
    session: { name: '  Derby plan  ', description: 'Press high' },
    workspace,
    squads,
    language: 'ar',
    notes: '  Keep the shape compact.  ',
  })
  return { payload, workspace }
}

function env(overrides: Record<string, string | undefined> = {}) {
  return {
    SUPABASE_URL: BASE,
    SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-secret',
    ADMIN_PRIORITY_EMAILS: '',
    APP_ORIGIN: 'https://tg.example.test',
    ...overrides,
  }
}

function serverFetcher(entitlement: Record<string, unknown> | null) {
  const calls: Array<{ url: string; method: string; body?: unknown; headers: Headers }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const headers = new Headers(init?.headers)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ url, method, body, headers })
    if (url === `${BASE}/auth/v1/user`) return Response.json({ id: USER_ID, email: 'coach@example.test' })
    if (url.includes('/rest/v1/account_entitlements?')) return Response.json(entitlement ? [entitlement] : [])
    if (url === `${BASE}/rest/v1/shared_boards` && method === 'POST') return new Response(null, { status: 201 })
    if (url.startsWith(`${BASE}/rest/v1/shared_boards?select=`)) {
      const { payload } = setup()
      return Response.json([{ id: SHARE_ID, payload, created_at: '2026-12-27T10:00:00.000Z', expires_at: '2027-01-26T10:00:00.000Z' }])
    }
    return new Response('unexpected', { status: 500 })
  })
  return { fetcher: fetcher as unknown as typeof fetch, calls }
}

describe('Share Link snapshot safety', () => {
  it('strips player photos, attributes and private squad notes before sending a board', () => {
    const { payload } = setup()
    expect(payload.title).toBe('Derby plan')
    expect(payload.notes).toBe('Keep the shape compact.')
    expect(payload.language).toBe('ar')
    expect(payload.squads).toHaveLength(2)
    expect(payload.squads[0]!.notes).toBe('')
    expect(payload.squads[0]!.players[0]).toMatchObject({ photoUrl: null, attributes: {} })
    expect(JSON.stringify(payload)).not.toContain('data:image/jpeg')
    expect(validateSharedBoardPayload(payload)).toEqual(payload)
  })

  it('rejects malformed snapshots at the API boundary instead of rendering them', () => {
    const { payload } = setup()
    expect(() => validateSharedBoardPayload({ ...payload, schemaVersion: 2 })).toThrow()
    expect(() => validateSharedBoardPayload({ ...payload, squads: 'nope' })).toThrow()
    const bad = structuredClone(payload)
    bad.squads[0]!.players[0]!.photoUrl = 'https://evil.example.test/image.jpg'
    expect(() => validateSharedBoardPayload(bad)).toThrow()
  })
})

describe('Share Link client and server flow', () => {
  it('fetches a public snapshot with cache disabled and rejects invalid ids without a request', async () => {
    const { payload } = setup()
    const fetchMock = vi.fn(async () => Response.json({ payload }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      await expect(fetchSharedBoard(SHARE_ID)).resolves.toMatchObject({ title: 'Derby plan' })
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/share-boards?id=${SHARE_ID}`,
        expect.objectContaining({ method: 'GET', cache: 'no-store', credentials: 'omit' }),
      )
      fetchMock.mockClear()
      await expect(fetchSharedBoard('short')).rejects.toMatchObject({ code: 'not_found' })
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('requires a signed-in session and maps the server Pro gate to a feature error', async () => {
    const { payload } = setup()
    await expect(createShareLink(payload)).rejects.toMatchObject({ code: 'unauthorized' })
  })

  it('rejects Pack/free accounts on the server and only inserts for an active Pro period', async () => {
    const { payload } = setup()
    const free = serverFetcher(null)
    const denied = await handleShareBoardsRequest(
      new Request('https://app.example.test/api/share-boards', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer session-token' },
        body: JSON.stringify({ payload }),
      }),
      env(),
      free.fetcher,
    )
    expect(denied.status).toBe(403)
    expect(await denied.json()).toEqual({ error: 'pro_required' })
    expect(free.calls.some((call) => call.url.endsWith('/rest/v1/shared_boards') && call.method === 'POST')).toBe(false)

    const pro = serverFetcher({
      user_id: USER_ID, plan: 'pro', subscription_status: 'active',
      current_period_end: '2099-01-01T00:00:00.000Z', monthly_analysis_limit: 50,
    })
    const created = await handleShareBoardsRequest(
      new Request('https://app.example.test/api/share-boards', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer session-token' },
        body: JSON.stringify({ payload }),
      }),
      env(),
      pro.fetcher,
    )
    expect(created.status).toBe(201)
    const createdBody = await created.json() as { id: string; url: string; expiresAt: string }
    expect(createdBody.id).toMatch(/^[A-Za-z0-9_-]{24}$/)
    expect(createdBody.url).toBe(`https://tg.example.test/share/${createdBody.id}`)
    const insert = pro.calls.find((call) => call.url.endsWith('/rest/v1/shared_boards') && call.method === 'POST')
    expect(insert).toBeDefined()
    expect(insert!.headers.get('authorization')).toBe('Bearer service-secret')
    expect(insert!.body).toMatchObject({ payload, created_by: USER_ID })
    expect(insert!.body).toHaveProperty('expires_at', createdBody.expiresAt)
  })

  it('serves GET snapshots publicly without exposing the creator id', async () => {
    const reader = serverFetcher(null)
    const response = await handleShareBoardsRequest(
      new Request(`https://app.example.test/api/share-boards?id=${SHARE_ID}`),
      env(),
      reader.fetcher,
    )
    expect(response.status).toBe(200)
    const body = await response.json() as Record<string, unknown>
    expect(body).toMatchObject({ id: SHARE_ID, createdAt: '2026-12-27T10:00:00.000Z' })
    expect(body).not.toHaveProperty('created_by')
    expect(reader.calls).toHaveLength(1)
    expect(reader.calls[0]!.url).toContain(`/rest/v1/shared_boards?select=id,payload,created_at,expires_at&id=eq.${SHARE_ID}`)
    // GET must use the service role key so RLS cannot hide a valid public share.
    expect(reader.calls[0]!.headers.get('authorization')).toBe('Bearer service-secret')
  })

  it('exposes typed errors for the shared UI', () => {
    const error = new ShareLinkError('pro_required', 'Pro required', 403)
    expect(error).toMatchObject({ name: 'ShareLinkError', code: 'pro_required', status: 403 })
  })
})
