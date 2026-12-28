import { describe, expect, it, vi } from 'vitest'
import {
  handleGiftClaimRequest,
  handleGiftSessionRequest,
  handleGiftValidateRequest,
} from '../../../../server/giftHandler'

const BASE = 'https://supabase.example.test'
const SERVICE_KEY = 'service-role-secret'
const CODE = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345'
const ENV = {
  SUPABASE_URL: BASE,
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
}

function token(sessionId: string | null = 'session-1'): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const payload = { sub: 'user-1', ...(sessionId ? { session_id: sessionId } : {}) }
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`
}

function activeInvite(overrides: Record<string, unknown> = {}) {
  return {
    id: 'invite-1',
    code: CODE,
    plan: 'pro',
    duration_days: 30,
    link_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    target_email: 'recipient@example.test',
    used_at: null,
    revoked_at: null,
    single_session: true,
    created_at: new Date().toISOString(),
    ...overrides,
  }
}

function validateFetcher(invite: Record<string, unknown> | null) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/rest/v1/gift_invites?')) return Response.json(invite ? [invite] : [])
    return new Response('unexpected', { status: 500 })
  }) as unknown as typeof fetch
}

function validateUrl(code = CODE): string {
  return `https://app.example.test/api/gift?code=${encodeURIComponent(code)}`
}

describe('GET /api/gift gift-code validation', () => {
  it('validates an active invite server-side and returns only safe claim metadata', async () => {
    const fetcher = validateFetcher(activeInvite())
    const response = await handleGiftValidateRequest(new Request(validateUrl()), ENV, fetcher)
    expect(response.status).toBe(200)
    const body = await response.json() as Record<string, unknown>
    expect(body).toMatchObject({
      ok: true, valid: true, plan: 'pro', durationDays: 30, lifetime: false,
      targetEmail: 'recipient@example.test', singleSession: true,
    })
    expect(body).not.toHaveProperty('usedByEmail')
    expect(body).not.toHaveProperty('createdByEmail')
    expect(JSON.stringify(body)).not.toContain(SERVICE_KEY)
    const [url, init] = (fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/rest/v1/gift_invites?')
    expect(url).toContain(`code=eq.${CODE}`)
    expect(new Headers(init.headers).get('apikey')).toBe(SERVICE_KEY)
  })

  it('returns distinct reasons for missing, used, revoked and expired links and refuses malformed codes', async () => {
    for (const [invite, status, error] of [
      [null, 404, 'gift_not_found'],
      [activeInvite({ used_at: new Date().toISOString() }), 409, 'gift_used'],
      [activeInvite({ revoked_at: new Date().toISOString() }), 410, 'gift_revoked'],
      [activeInvite({ link_expires_at: new Date(Date.now() - 1000).toISOString() }), 410, 'gift_expired'],
    ] as const) {
      const response = await handleGiftValidateRequest(new Request(validateUrl()), ENV, validateFetcher(invite))
      expect(response.status, error).toBe(status)
      expect(await response.json()).toMatchObject({ ok: false, error })
    }
    const fetcher = validateFetcher(activeInvite())
    const invalid = await handleGiftValidateRequest(new Request(validateUrl('short')), ENV, fetcher)
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ error: 'invalid_code' })
    expect((fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0)
  })

  it('reports the missing migration as not configured and other database failures as unavailable', async () => {
    const missingSchema = vi.fn(async () => Response.json({ code: '42P01', message: 'missing table' }, { status: 404 })) as unknown as typeof fetch
    const notConfigured = await handleGiftValidateRequest(new Request(validateUrl()), ENV, missingSchema)
    expect(notConfigured.status).toBe(503)
    expect(await notConfigured.json()).toMatchObject({ error: 'gift_not_configured' })

    const down = vi.fn(async () => { throw new Error('offline') }) as unknown as typeof fetch
    const unavailable = await handleGiftValidateRequest(new Request(validateUrl()), ENV, down)
    expect(unavailable.status).toBe(502)
    expect(await unavailable.json()).toMatchObject({ error: 'gift_unavailable' })

    const unconfigured = await handleGiftValidateRequest(new Request(validateUrl()), { SUPABASE_URL: BASE }, validateFetcher(activeInvite()))
    expect(unconfigured.status).toBe(503)
    expect(await unconfigured.json()).toMatchObject({ error: 'gift_not_configured' })
  })
})

function claimFetcher(rpcResult: unknown, options: { rpcFails?: Response } = {}) {
  const calls: Array<{ url: string; init?: RequestInit; body?: unknown }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined
    calls.push({ url, init, body })
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'user-1', email: 'recipient@example.test' })
    if (url.endsWith('/rest/v1/rpc/tg_redeem_gift_invite')) {
      return options.rpcFails ?? Response.json(rpcResult)
    }
    return new Response('unexpected', { status: 500 })
  }) as unknown as typeof fetch
  return { fetcher, calls }
}

function claimRequest(body: unknown = { code: CODE }, accessToken: string | null = token()) {
  return new Request('https://app.example.test/api/gift', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  })
}

describe('POST /api/gift atomic claim', () => {
  it('verifies the Supabase user, passes the verified id + session id to the service-role RPC and returns the grant', async () => {
    const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    const { fetcher, calls } = claimFetcher({
      ok: true, redeemed: true, already_claimed: false, plan: 'pro', source: 'gift',
      duration_days: 30, expires_at: expires, lifetime: false,
    })
    const response = await handleGiftClaimRequest(claimRequest(), ENV, fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      ok: true, redeemed: true, alreadyClaimed: false, plan: 'pro', source: 'gift',
      durationDays: 30, expiresAt: expires, lifetime: false,
    })
    const authCall = calls.find((call) => call.url.endsWith('/auth/v1/user'))!
    expect(new Headers(authCall.init?.headers).get('authorization')).toBe(`Bearer ${token()}`)
    const rpc = calls.find((call) => call.url.endsWith('/rpc/tg_redeem_gift_invite'))!
    expect(rpc.init?.method).toBe('POST')
    expect(new Headers(rpc.init?.headers).get('apikey')).toBe(SERVICE_KEY)
    expect(rpc.body).toEqual({ p_code: CODE, p_user_id: 'user-1', p_session_id: 'session-1' })
  })

  it('returns structured reasons for used, revoked, expired, locked-email and unconfirmed-email claims', async () => {
    for (const [reason, status, error] of [
      ['gift_used', 409, 'gift_used'],
      ['gift_revoked', 410, 'gift_revoked'],
      ['gift_expired', 410, 'gift_expired'],
      ['email_mismatch', 403, 'email_mismatch'],
      ['email_not_confirmed', 403, 'email_not_confirmed'],
      ['gift_not_found', 404, 'gift_not_found'],
      ['user_not_found', 401, 'sign_in_required'],
    ] as const) {
      const { fetcher } = claimFetcher({ ok: false, reason })
      const response = await handleGiftClaimRequest(claimRequest(), ENV, fetcher)
      expect(response.status, reason).toBe(status)
      expect(await response.json()).toMatchObject({ ok: false, error })
    }
  })

  it('requires a verified bearer session and never accepts an email from the request body', async () => {
    const { fetcher, calls } = claimFetcher({ ok: true, redeemed: true })
    const anonymous = await handleGiftClaimRequest(claimRequest({ code: CODE, email: 'owner@example.com' }, null), ENV, fetcher)
    expect(anonymous.status).toBe(401)
    expect(calls).toHaveLength(0)

    const invalid = await handleGiftClaimRequest(claimRequest(), ENV, claimFetcher({ ok: true }).fetcher)
    expect(invalid.status).toBe(200)
    const badCode = await handleGiftClaimRequest(claimRequest({ code: 'nope' }), ENV, claimFetcher({ ok: true }).fetcher)
    expect(badCode.status).toBe(400)
  })

  it('handles same-user idempotent re-claims and reports missing schema / RPC failures', async () => {
    const { fetcher } = claimFetcher({
      ok: true, redeemed: true, already_claimed: true, plan: 'pro', source: 'gift',
      duration_days: 365, expires_at: null, lifetime: true,
    })
    const replayed = await handleGiftClaimRequest(claimRequest(), ENV, fetcher)
    expect(replayed.status).toBe(200)
    expect(await replayed.json()).toMatchObject({ ok: true, alreadyClaimed: true, lifetime: true, expiresAt: null })

    const missingFunction = await handleGiftClaimRequest(claimRequest(), ENV, claimFetcher(null, {
      rpcFails: Response.json({ code: 'PGRST202', message: 'function not found' }, { status: 404 }),
    }).fetcher)
    expect(missingFunction.status).toBe(503)
    expect(await missingFunction.json()).toMatchObject({ error: 'gift_not_configured' })

    const down = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/auth/v1/user')) return Response.json({ id: 'user-1', email: 'recipient@example.test' })
      throw new Error('offline')
    }) as unknown as typeof fetch
    const unavailable = await handleGiftClaimRequest(claimRequest(), ENV, down)
    expect(unavailable.status).toBe(502)
  })
})

function sessionFetcher(result: unknown) {
  const calls: Array<{ url: string; body?: unknown }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, body: typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined })
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'user-1', email: 'recipient@example.test' })
    if (url.endsWith('/rest/v1/rpc/tg_register_gift_session')) return Response.json(result)
    return new Response('unexpected', { status: 500 })
  }) as unknown as typeof fetch
  return { fetcher, calls }
}

describe('POST /api/gift/session single-session hook', () => {
  it('registers the session_id claim from the verified access token', async () => {
    const { fetcher, calls } = sessionFetcher({ ok: true, registered: true, previous_session_replaced: true })
    const response = await handleGiftSessionRequest(new Request('https://app.example.test/api/gift/session', {
      method: 'POST', headers: { authorization: `Bearer ${token('device-2-session')}` },
    }), ENV, fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, registered: true, previousSessionReplaced: true })
    const rpc = calls.find((call) => call.url.endsWith('/rpc/tg_register_gift_session'))!
    expect(rpc.body).toEqual({ p_user_id: 'user-1', p_session_id: 'device-2-session' })
  })

  it('is a no-op for non-gift accounts and rejects tokens without a session id', async () => {
    const { fetcher } = sessionFetcher({ ok: true, registered: false, reason: 'no_active_gift' })
    const response = await handleGiftSessionRequest(new Request('https://app.example.test/api/gift/session', {
      method: 'POST', headers: { authorization: `Bearer ${token('device-1')}` },
    }), ENV, fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ ok: true, registered: false })

    const { fetcher: noSessionFetcher, calls } = sessionFetcher({ ok: true, registered: true })
    const missing = await handleGiftSessionRequest(new Request('https://app.example.test/api/gift/session', {
      method: 'POST', headers: { authorization: `Bearer ${token(null)}` },
    }), ENV, noSessionFetcher)
    expect(missing.status).toBe(400)
    expect(await missing.json()).toMatchObject({ error: 'session_claim_missing' })
    expect(calls.some((call) => call.url.includes('/rpc/'))).toBe(false)
  })
})
