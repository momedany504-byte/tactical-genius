import { describe, expect, it, vi } from 'vitest'
import { handleAdminGiftRequest } from '../../../../server/adminGiftHandler'

const OWNER_EMAIL = 'momedany504@gmail.com'
const BASE = 'https://supabase.example.test'
const SERVICE_KEY = 'service-role-secret'
const INVITE_A = '11111111-1111-4111-8111-111111111111'
const INVITE_B = '22222222-2222-4222-8222-222222222222'
const INVITE_C = '33333333-3333-4333-8333-333333333333'
const INVITE_D = '44444444-4444-4444-8444-444444444444'

const ENV = {
  SUPABASE_URL: BASE,
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  APP_ORIGIN: 'https://app.example.test',
}

interface StoredInvite {
  id: string
  code: string
  plan: string
  duration_days: number | null
  link_expires_at: string
  target_email: string | null
  created_by_email: string
  used_by_user_id: string | null
  used_by_email: string | null
  used_at: string | null
  revoked_at: string | null
  single_session: boolean
  created_at: string
}

interface StoredEntitlement {
  user_id: string
  email: string
  gift_invite_id: string | null
  plan: string
  source: string
  expires_at: string | null
  current_period_end: string | null
  subscription_status: string | null
  active_session_id: string | null
  single_session: boolean
}

function iso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString()
}

function invite(overrides: Partial<StoredInvite> & { id: string }): StoredInvite {
  return {
    code: `code${overrides.id.replaceAll('-', '')}abcdefghijklmnop`,
    plan: 'pro',
    duration_days: 30,
    link_expires_at: iso(24 * 60 * 60 * 1000),
    target_email: null,
    created_by_email: OWNER_EMAIL,
    used_by_user_id: null,
    used_by_email: null,
    used_at: null,
    revoked_at: null,
    single_session: true,
    created_at: iso(-60_000),
    ...overrides,
  }
}

function entitlement(overrides: Partial<StoredEntitlement> = {}): StoredEntitlement {
  return {
    user_id: 'user-recipient-1',
    email: 'recipient@example.test',
    gift_invite_id: INVITE_B,
    plan: 'pro',
    source: 'gift',
    expires_at: iso(30 * 24 * 60 * 60 * 1000),
    current_period_end: null,
    subscription_status: 'gift',
    active_session_id: 'session-1',
    single_session: true,
    ...overrides,
  }
}

function memoryBackend(initial: { invites?: StoredInvite[]; entitlements?: StoredEntitlement[] } = {}) {
  const invites = [...(initial.invites ?? [])]
  const entitlements = [...(initial.entitlements ?? [])]
  const calls: Array<{ url: string; method: string; body: unknown }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    let body: unknown = null
    if (typeof init?.body === 'string') {
      try { body = JSON.parse(init.body) } catch { body = init.body }
    }
    calls.push({ url, method, body })

    if (url.endsWith('/auth/v1/user')) {
      const authorization = new Headers(init?.headers).get('authorization')
      if (authorization === 'Bearer owner-token') return Response.json({ id: 'owner-1', email: OWNER_EMAIL })
      if (authorization === 'Bearer other-token') return Response.json({ id: 'other-1', email: 'boss@example.com' })
      return new Response('{}', { status: 401 })
    }

    const parsed = new URL(url)
    if (parsed.pathname === '/rest/v1/gift_invites') {
      if (method === 'GET') {
        const idFilter = parsed.searchParams.get('id')
        if (idFilter?.startsWith('eq.')) return Response.json(invites.filter((row) => row.id === idFilter.slice(3)))
        return Response.json([...invites].sort((a, b) => b.created_at.localeCompare(a.created_at)))
      }
      if (method === 'POST') {
        const created = {
          ...(body as Record<string, unknown>),
          id: invites.length === 0 ? INVITE_A : `55555555-5555-4555-8555-${String(invites.length).padStart(12, '0')}`,
          used_by_user_id: null,
          used_by_email: null,
          used_at: null,
          revoked_at: null,
          created_at: iso(0),
        } as StoredInvite
        invites.push(created)
        return Response.json([created], { status: 201 })
      }
      if (method === 'PATCH') {
        const idFilter = parsed.searchParams.get('id')
        const mustBeUnused = parsed.searchParams.get('used_at') === 'is.null'
        const mustBeUnrevoked = parsed.searchParams.get('revoked_at') === 'is.null'
        const updated: StoredInvite[] = []
        for (const row of invites) {
          if (idFilter && `eq.${row.id}` !== idFilter) continue
          if (mustBeUnused && row.used_at !== null) continue
          if (mustBeUnrevoked && row.revoked_at !== null) continue
          Object.assign(row, body as Record<string, unknown>)
          updated.push(row)
        }
        return Response.json(updated)
      }
    }

    if (parsed.pathname === '/rest/v1/account_entitlements') {
      if (method === 'GET') {
        const filter = parsed.searchParams.get('gift_invite_id')
        if (filter?.startsWith('eq.')) return Response.json(entitlements.filter((row) => row.gift_invite_id === filter.slice(3)))
        return Response.json(entitlements.filter((row) => row.gift_invite_id !== null))
      }
      if (method === 'PATCH') {
        const filter = parsed.searchParams.get('gift_invite_id')
        const updated: StoredEntitlement[] = []
        for (const row of entitlements) {
          if (filter && `eq.${row.gift_invite_id}` !== filter) continue
          Object.assign(row, body as Record<string, unknown>)
          updated.push(row)
        }
        return Response.json(updated)
      }
    }
    return new Response('unexpected', { status: 500 })
  })
  return { fetcher: fetcher as unknown as typeof fetch, calls, invites, entitlements }
}

function request(method: string, body?: unknown, token?: string) {
  return new Request('https://app.example.test/api/admin-gift', {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

describe('admin gift endpoint owner enforcement', () => {
  it('returns 403 on GET, POST and PATCH unless the verified Supabase email is exactly the owner', async () => {
    const backend = memoryBackend({ invites: [invite({ id: INVITE_A })] })
    for (const [method, body] of [['GET', undefined], ['POST', { duration_days: 30 }], ['PATCH', { id: INVITE_A }]] as const) {
      const missing = await handleAdminGiftRequest(request(method, body), ENV, backend.fetcher)
      expect(missing.status, `${method} without token`).toBe(403)
      const other = await handleAdminGiftRequest(request(method, body, 'other-token'), ENV, backend.fetcher)
      expect(other.status, `${method} non-owner`).toBe(403)
      expect(await other.json()).toEqual({ ok: false, error: 'forbidden' })
    }
    // Only the Supabase identity checks happened; nothing touched the gift tables.
    expect(backend.calls.every((call) => call.url.endsWith('/auth/v1/user'))).toBe(true)
    expect(backend.invites[0]!.revoked_at).toBeNull()
    expect(backend.entitlements).toHaveLength(0)
  })

  it('does not accept admin priority allowlist emails, only the product owner', async () => {
    const backend = memoryBackend()
    // The other token mock is a different email that ADMIN_PRIORITY_EMAILS could
    // contain; the gift handler has no allowlist fallback.
    const response = await handleAdminGiftRequest(request('GET', undefined, 'other-token'), ENV, backend.fetcher)
    expect(response.status).toBe(403)
  })
})

describe('POST /api/admin-gift link generation', () => {
  it('creates a cryptographically random, single-use 30-day invite with target lock, TTL and single-session flag', async () => {
    const backend = memoryBackend()
    const before = Date.now()
    const response = await handleAdminGiftRequest(request('POST', {
      duration_days: 30,
      link_ttl_hours: 48,
      target_email: '  Recipient@Example.COM  ',
      single_session: false,
    }, 'owner-token'), ENV, backend.fetcher)
    expect(response.status).toBe(201)
    const body = await response.json() as { ok: boolean; invite: Record<string, unknown>; url: string }
    expect(body.ok).toBe(true)
    expect(body.invite).toMatchObject({
      plan: 'pro', durationDays: 30, targetEmail: 'recipient@example.com',
      createdByEmail: OWNER_EMAIL, singleSession: false, status: 'active', accessActive: false,
    })
    expect(String(body.invite.code)).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(body.url).toBe(`https://app.example.test/activate-account?gift=${body.invite.code as string}`)
    expect(body.invite).not.toHaveProperty('serviceKey')
    expect(JSON.stringify(body)).not.toContain(SERVICE_KEY)

    const persisted = backend.invites[0]!
    expect(persisted.link_expires_at).toBe(body.invite.linkExpiresAt)
    const ttlHours = (Date.parse(persisted.link_expires_at) - before) / 3_600_000
    expect(ttlHours).toBeGreaterThan(47.99)
    expect(ttlHours).toBeLessThan(48.01)

    const insert = backend.calls.find((call) => call.method === 'POST')!
    expect(insert.url).toBe(`${BASE}/rest/v1/gift_invites`)
    expect(insert.body).toMatchObject({
      plan: 'pro', duration_days: 30, target_email: 'recipient@example.com',
      created_by_email: OWNER_EMAIL, single_session: false,
    })
  })

  it('defaults TTL to 24 hours and accepts null for lifetime; rejects invalid duration, TTL and emails', async () => {
    const backend = memoryBackend()
    const before = Date.now()
    const lifetime = await handleAdminGiftRequest(request('POST', { duration_days: null }, 'owner-token'), ENV, backend.fetcher)
    expect(lifetime.status).toBe(201)
    const lifetimeBody = await lifetime.json() as { invite: Record<string, unknown> }
    expect(lifetimeBody.invite).toMatchObject({ durationDays: null, status: 'active', singleSession: true })
    const defaultTtl = (Date.parse(backend.invites[0]!.link_expires_at) - before) / 3_600_000
    expect(defaultTtl).toBeGreaterThan(23.99)
    expect(defaultTtl).toBeLessThan(24.01)

    for (const [body, error] of [
      [{ duration_days: 45 }, 'invalid_duration'],
      [{ duration_days: 30, link_ttl_hours: 0 }, 'invalid_link_ttl'],
      [{ duration_days: 30, target_email: 'not-an-email' }, 'invalid_target_email'],
      [{ duration_days: 30, single_session: 'yes' }, 'invalid_request'],
    ] as const) {
      const invalid = await handleAdminGiftRequest(request('POST', body, 'owner-token'), ENV, backend.fetcher)
      expect(invalid.status, JSON.stringify(body)).toBe(400)
      expect(await invalid.json()).toMatchObject({ error })
    }
    expect(backend.invites).toHaveLength(1)
  })
})

describe('GET /api/admin-gift listing', () => {
  it('returns statuses, redemption details and entitlement expiry for every invite', async () => {
    const future = iso(7 * 24 * 60 * 60 * 1000)
    const backend = memoryBackend({
      invites: [
        invite({ id: INVITE_A }),
        invite({ id: INVITE_B, used_at: iso(-3_600_000), used_by_email: 'recipient@example.test', used_by_user_id: 'user-recipient-1' }),
        invite({ id: INVITE_C, link_expires_at: iso(-60_000) }),
        invite({ id: INVITE_D, revoked_at: iso(-60_000) }),
      ],
      entitlements: [entitlement({ gift_invite_id: INVITE_B, expires_at: future })],
    })
    const response = await handleAdminGiftRequest(request('GET', undefined, 'owner-token'), ENV, backend.fetcher)
    expect(response.status).toBe(200)
    const body = await response.json() as { ok: boolean; invites: Array<Record<string, unknown>> }
    const byId = new Map(body.invites.map((row) => [row.id as string, row]))
    expect(byId.get(INVITE_A)).toMatchObject({ status: 'active', accessActive: false, usedByEmail: null })
    expect(byId.get(INVITE_B)).toMatchObject({
      status: 'used', usedByEmail: 'recipient@example.test', usedByUserId: 'user-recipient-1',
      accessActive: true, hasEntitlement: true, entitlementExpiresAt: future,
    })
    expect(byId.get(INVITE_B)).toHaveProperty('usedAt')
    expect(byId.get(INVITE_C)).toMatchObject({ status: 'expired' })
    expect(byId.get(INVITE_D)).toMatchObject({ status: 'revoked' })
    for (const row of body.invites) {
      expect(String(row.activationUrl)).toBe(`https://app.example.test/activate-account?gift=${row.code as string}`)
    }
    expect(JSON.stringify(body)).not.toContain(SERVICE_KEY)
  })
})

describe('PATCH /api/admin-gift revocation', () => {
  it('revokes an unused invite with a conditional update (used_at IS NULL AND revoked_at IS NULL)', async () => {
    const backend = memoryBackend({ invites: [invite({ id: INVITE_A })] })
    const response = await handleAdminGiftRequest(request('PATCH', { id: INVITE_A }, 'owner-token'), ENV, backend.fetcher)
    expect(response.status).toBe(200)
    const body = await response.json() as { action: string; invite: Record<string, unknown> }
    expect(body.action).toBe('revoked_invite')
    expect(body.invite).toMatchObject({ status: 'revoked' })
    expect(body.invite.revokedAt).toBeTruthy()
    expect(backend.invites[0]!.revoked_at).toBeTruthy()
    const patch = backend.calls.find((call) => call.method === 'PATCH')!
    expect(patch.url).toContain(`id=eq.${INVITE_A}`)
    expect(patch.url).toContain('used_at=is.null')
    expect(patch.url).toContain('revoked_at=is.null')
    expect(backend.entitlements).toHaveLength(0)
  })

  it('immediately expires the gift entitlement for a redeemed invite, keeping redemption history', async () => {
    const backend = memoryBackend({
      invites: [invite({
        id: INVITE_B, used_at: iso(-3_600_000), used_by_email: 'recipient@example.test', used_by_user_id: 'user-recipient-1',
      })],
      entitlements: [entitlement({ gift_invite_id: INVITE_B, expires_at: null })],
    })
    const response = await handleAdminGiftRequest(request('PATCH', { id: INVITE_B }, 'owner-token'), ENV, backend.fetcher)
    expect(response.status).toBe(200)
    const body = await response.json() as { action: string; invite: Record<string, unknown> }
    expect(body.action).toBe('revoked_access')
    expect(body.invite).toMatchObject({
      status: 'revoked', usedByEmail: 'recipient@example.test', accessActive: false,
      entitlement: { lifetime: false, active: false },
    })
    expect(backend.entitlements[0]!.expires_at).not.toBeNull()
    expect(Date.parse(backend.entitlements[0]!.expires_at!)).toBeLessThanOrEqual(Date.now() + 1000)
    expect(backend.invites[0]!.revoked_at).toBeTruthy()
    expect(backend.invites[0]!.used_by_email).toBe('recipient@example.test')
    const entitlementPatch = backend.calls.find((call) => call.method === 'PATCH' && call.url.includes('account_entitlements'))
    expect(entitlementPatch?.url).toContain(`gift_invite_id=eq.${INVITE_B}`)
  })

  it('rejects malformed or missing invite ids without touching state', async () => {
    const backend = memoryBackend({ invites: [invite({ id: INVITE_A })] })
    const invalid = await handleAdminGiftRequest(request('PATCH', { id: 'not-a-uuid' }, 'owner-token'), ENV, backend.fetcher)
    expect(invalid.status).toBe(400)
    const missing = await handleAdminGiftRequest(request('PATCH', { id: INVITE_C }, 'owner-token'), ENV, backend.fetcher)
    expect(missing.status).toBe(404)
    expect(backend.invites[0]!.revoked_at).toBeNull()
  })
})
