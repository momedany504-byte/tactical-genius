import { describe, expect, it, vi } from 'vitest'
import {
  ANALYSIS_IN_PROGRESS_MESSAGE,
  GUEST_BURST_MESSAGE,
  GUEST_IP_LIMIT_MESSAGE,
  GUEST_LIMIT,
  QUOTA_REACHED_MESSAGE,
  handleAnalysisRequest,
  validateAnalysisRequestPayload,
} from '../../../../server/analysisHandler'
import {
  GUEST_COOKIE_MAX_AGE_SECONDS, GUEST_COOKIE_NAME, hashGuestDeviceToken, signGuestCookieValue,
} from '../../../../server/guestQuota'
import { makeTacticalOutput } from '@/test/analysisFixture'

const SUPABASE = 'https://supabase.example.test'
const SECRET = 'guest-cookie-secret-for-tests'
const GUEST_TOKEN = 'a'.repeat(64)

function makePayload(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    sessionName: 'Test session',
    format: '11-a-side',
    matchFormat: '11v11',
    workspace: { id: 'workspace-1' },
    facts: [],
    language: 'en',
    teams: {
      home: {
        name: 'Home',
        formation: '4-3-3',
        players: [
          { id: 'player-1', name: 'Ali Hassan', number: 9, role: 'Pressing Striker', position: 'ST', slot: 'ST', duty: 'attack', x: 0.5, y: 0.5 },
        ],
      },
      away: {
        name: 'Away',
        formation: '4-4-2',
        players: [
          { id: 'player-2', name: 'Omar Saleh', number: 4, role: 'Deep-Lying Playmaker', position: 'CM', slot: 'CM', duty: 'support', x: 0.4, y: 0.5 },
        ],
      },
    },
    equipment: [{ id: 'eq-1', type: 'cone', label: 'Cones', x: 0.3, y: 0.4, rotation: 45, color: '#F59E0B' }],
    ...overrides,
  }
}

function env(overrides: Record<string, string | undefined> = {}) {
  return {
    SUPABASE_URL: SUPABASE,
    SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-secret',
    GUEST_QUOTA_SECRET: SECRET,
    ...overrides,
  }
}

interface BackendOptions {
  user?: { id: string; email?: string } | null
  completed?: unknown[]
  ipWindowCompleted?: unknown[]
  ipBurst?: unknown[]
  active?: unknown[]
  insertId?: string
  workspaceAllowed?: boolean
  failQueue?: boolean
  failUsageInsert?: boolean
  cached?: unknown[]
  jobRows?: unknown[]
}

function rows(count: number): Array<{ id: string }> {
  return Array.from({ length: count }, (_, index) => ({ id: `row-${index}` }))
}

function mockBackend(options: BackendOptions = {}) {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body: unknown }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const headers = Object.fromEntries(new Headers(init?.headers).entries())
    let body: unknown = null
    if (typeof init?.body === 'string') {
      try { body = JSON.parse(init.body) } catch { body = init.body }
    }
    calls.push({ url, method, headers, body })
    if (url.endsWith('/auth/v1/user')) {
      return options.user ? Response.json(options.user) : new Response('{}', { status: 401 })
    }
    if (url.includes('/rpc/tg_can_analyze_workspace')) return Response.json(options.workspaceAllowed ?? true)
    if (url.includes('/rest/v1/guest_analysis_usage')) {
      if (method === 'GET') {
        if (url.includes('status=eq.completed') && url.includes('device_hash=eq.')) return Response.json(options.completed ?? [])
        if (url.includes('status=eq.pending')) return Response.json(options.active ?? [])
        if (url.includes('completed_at=gte.')) return Response.json(options.ipWindowCompleted ?? [])
        if (url.includes('created_at=gte.')) return Response.json(options.ipBurst ?? [])
        return Response.json([])
      }
      if (method === 'POST') {
        if (options.failUsageInsert) return new Response('{}', { status: 500 })
        return new Response(null, { status: 201 })
      }
    }
    if (url.includes('/rest/v1/analysis_queue') && method === 'GET') {
      if (options.failQueue) return new Response('{}', { status: 500 })
      if (url.includes('payload_hash=eq.')) return Response.json(options.cached ?? [])
      if (url.includes('id=eq.')) return Response.json(options.jobRows ?? [])
      if (url.includes('guest_ip_hash=eq.') && url.includes('status=eq.completed') && url.includes('updated_at=gte.')) return Response.json(options.ipWindowCompleted ?? [])
      if (url.includes('guest_ip_hash=eq.') && url.includes('updated_at=gte.')) return Response.json(options.ipBurst ?? [])
      if (url.includes('status=eq.completed')) return Response.json(options.completed ?? [])
      if (url.includes('status=eq.pending')) return Response.json(options.active ?? [])
      return Response.json([])
    }
    if (url.includes('/rest/v1/analysis_queue') && method === 'POST') {
      if (options.failQueue) return new Response('{}', { status: 500 })
      const inserted = { id: options.insertId ?? 'job-123', ...(body as Record<string, unknown>) }
      return Response.json([inserted], { status: 201 })
    }
    if (url.includes('/rest/v1/analysis_queue') && method === 'DELETE') return new Response(null, { status: 204 })
    return new Response('unexpected request', { status: 500 })
  })
  return { fetcher, calls }
}

function analyzeRequest(payload: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }, url = 'https://app.example.test/api/analyze') {
  return new Request(url, { method: 'POST', headers, body: JSON.stringify(payload) })
}

function guestCookieHeader(): string {
  return `${GUEST_COOKIE_NAME}=${encodeURIComponent(signGuestCookieValue(GUEST_TOKEN, SECRET))}`
}

describe('POST /api/analyze queue handler', () => {
  const defaultUser = { id: 'user-1', email: 'coach@example.test' }

  it('validates the expanded payload contract before any network call', () => {
    expect(validateAnalysisRequestPayload(makePayload())).toBe(true)
    expect(validateAnalysisRequestPayload(makePayload({ language: 'fr' }))).toBe(false)
    expect(validateAnalysisRequestPayload(makePayload({ schemaVersion: 2 }))).toBe(false)
    expect(validateAnalysisRequestPayload(makePayload({ matchFormat: '7v7' }))).toBe(false)
    expect(validateAnalysisRequestPayload(makePayload({ teams: { home: { name: 'Home', formation: '4-3-3', players: [] } } }))).toBe(false)
    const badPlayer = makePayload()
    badPlayer.teams.home.players[0] = { ...badPlayer.teams.home.players[0]!, x: 1.4 }
    expect(validateAnalysisRequestPayload(badPlayer)).toBe(false)
    const badEquipment = makePayload()
    badEquipment.equipment[0] = { ...badEquipment.equipment[0]!, type: 'trampoline' }
    expect(validateAnalysisRequestPayload(badEquipment)).toBe(false)
    const badRotation = makePayload()
    badRotation.equipment[0] = { ...badRotation.equipment[0]!, rotation: 361 }
    expect(validateAnalysisRequestPayload(badRotation)).toBe(false)
    expect(validateAnalysisRequestPayload(makePayload({ organizationId: 'not-a-uuid' }))).toBe(false)
    expect(validateAnalysisRequestPayload(makePayload({ liveBroadcast: true }))).toBe(true)
  })

  it('rejects malformed payloads before any network call', async () => {
    const backend = mockBackend({ user: defaultUser })
    const invalid = await handleAnalysisRequest(analyzeRequest({ schemaVersion: 1, language: 'en' }), env(), backend.fetcher)
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toEqual({ error: 'unsupported_payload' })
    expect(backend.fetcher).not.toHaveBeenCalled()
  })

  it('ignores a forged bearer token and serves the request as a guest (no auth required)', async () => {
    const backend = mockBackend({ user: null })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload(), { 'content-type': 'application/json', authorization: 'Bearer forged' }), env(), backend.fetcher)
    expect(response.status).toBe(202)
    expect(await response.json()).toMatchObject({ job_id: 'job-123', remaining_today: 2, remaining_guest: 2, limit: 3 })
    // No call to Supabase Auth is made for POST /api/analyze any more.
    expect(backend.calls.some((call) => call.url.endsWith('/auth/v1/user'))).toBe(false)
  })

  it('serves a guest without authentication, issues a signed HttpOnly 1-year cookie and stores hashed device/IP only', async () => {
    const backend = mockBackend()
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(202)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ job_id: 'job-123', remaining_today: 2, remaining_guest: 2, limit: 3 })

    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toContain(`${GUEST_COOKIE_NAME}=`)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Max-Age=31536000')
    expect(cookie).toContain('Secure')
    expect(GUEST_COOKIE_MAX_AGE_SECONDS).toBe(365 * 24 * 60 * 60)
    // Rotating tokens are unguessable and never stored in plaintext.
    expect(cookie).not.toContain('guest-cookie-secret-for-tests')

    const insert = backend.calls.find((call) => call.method === 'POST' && call.url.endsWith('/rest/v1/analysis_queue'))
    expect(insert).toBeDefined()
    expect(insert!.body).toMatchObject({ user_id: null, user_email: null, priority: 2, status: 'pending' })
    expect((insert!.body as { guest_device_hash?: string }).guest_device_hash).toMatch(/^[a-f0-9]{64}$/)
    expect((insert!.body as { guest_ip_hash?: string }).guest_ip_hash).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(insert!.body)).not.toContain(GUEST_TOKEN)

    const usageInsert = backend.calls.find((call) => call.method === 'POST' && call.url.endsWith('/rest/v1/guest_analysis_usage'))
    expect(usageInsert).toBeDefined()
    expect(usageInsert!.body).toMatchObject({ job_id: 'job-123', status: 'pending' })
    expect((usageInsert!.body as { device_hash?: string }).device_hash).toBe((insert!.body as { guest_device_hash?: string }).guest_device_hash)
  })

  it('does not require the Secure attribute on a plain HTTP local request', async () => {
    const backend = mockBackend()
    const response = await handleAnalysisRequest(analyzeRequest(makePayload(), { 'content-type': 'application/json' }, 'http://localhost:5173/api/analyze'), env({ NODE_ENV: 'test' }), backend.fetcher)
    expect(response.status).toBe(202)
    expect(response.headers.get('set-cookie')).not.toContain('Secure')
  })

  it('enforces a 3-total lifetime guest limit without any day-window or daily reset', async () => {
    expect(GUEST_LIMIT).toBe(3)
    const backend = mockBackend({ completed: rows(3) })
    for (const language of ['en', 'ar'] as const) {
      const response = await handleAnalysisRequest(analyzeRequest(makePayload({ language })), env(), backend.fetcher)
      expect(response.status).toBe(429)
      expect(await response.json()).toEqual({ error: 'quota_reached', message: QUOTA_REACHED_MESSAGE[language], limit: 3, remaining_guest: 0 })
    }
    expect(QUOTA_REACHED_MESSAGE.en).toContain('25')
    expect(QUOTA_REACHED_MESSAGE.en).toContain('Pro')
    expect(backend.calls.some((call) => call.method === 'POST' && call.url.includes('analysis_queue'))).toBe(false)
    const completedQuery = backend.calls.find((call) => call.method === 'GET' && call.url.includes('guest_device_hash=eq.'))
    expect(completedQuery?.url).toContain('status=eq.completed')
    expect(completedQuery?.url).not.toContain('created_at=gte.')
  })

  it('counts only successful usage rows; failed/timed-out attempts do not consume the allowance', async () => {
    const backend = mockBackend({ completed: rows(2) })
    const allowed = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(allowed.status).toBe(202)
    expect(await allowed.json()).toMatchObject({ remaining_guest: 0 })
    const completedQuery = backend.calls.find((call) => call.method === 'GET' && call.url.includes('guest_device_hash=eq.'))
    expect(completedQuery?.url).toContain('status=eq.completed')
    expect(completedQuery?.url).not.toContain('status=eq.failed')
  })

  it('returns a localized 409 while a recent pending usage row blocks another request', async () => {
    for (const language of ['en', 'ar'] as const) {
      const backend = mockBackend({ active: rows(1) })
      const response = await handleAnalysisRequest(analyzeRequest(makePayload({ language })), env(), backend.fetcher)
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: 'analysis_in_progress', message: ANALYSIS_IN_PROGRESS_MESSAGE[language] })
      expect(backend.calls.some((call) => call.method === 'POST' && call.url.includes('analysis_queue'))).toBe(false)
    }
  })

  it('enforces the guest IP burst guard and the generous 30-day successful analysis cap', async () => {
    const burst = mockBackend({ ipBurst: rows(5) })
    const burstResponse = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), burst.fetcher)
    expect(burstResponse.status).toBe(429)
    expect(await burstResponse.json()).toEqual({ error: 'rate_limited', message: GUEST_BURST_MESSAGE.en })
    expect(burst.calls.some((call) => call.method === 'POST' && call.url.includes('analysis_queue'))).toBe(false)

    const windowBackend = mockBackend({ ipWindowCompleted: rows(9) })
    const windowResponse = await handleAnalysisRequest(analyzeRequest(makePayload({ language: 'ar' })), env(), windowBackend.fetcher)
    expect(windowResponse.status).toBe(429)
    expect(await windowResponse.json()).toEqual({ error: 'guest_ip_limit_reached', message: GUEST_IP_LIMIT_MESSAGE.ar })
    expect(windowBackend.calls.some((call) => call.method === 'POST' && call.url.includes('analysis_queue'))).toBe(false)
  })

  it('applies IP caps and device-based quota to all users (no sign-in required)', async () => {
    const backend = mockBackend()
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(202)
    expect(response.headers.get('set-cookie')).not.toBeNull()
    // No Supabase Auth call is made for POST /api/analyze any more.
    expect(backend.calls.some((call) => call.url.endsWith('/auth/v1/user'))).toBe(false)
    const insert = backend.calls.find((call) => call.method === 'POST' && call.url.endsWith('/rest/v1/analysis_queue'))
    expect(insert).toBeDefined()
    expect(insert!.body).toMatchObject({ user_id: null, user_email: null, priority: 2 })
    expect((insert!.body as Record<string, unknown>).guest_device_hash).toBeDefined()
    expect((insert!.body as Record<string, unknown>).guest_ip_hash).toBeDefined()
    const usageInsert = backend.calls.find((call) => call.method === 'POST' && call.url.endsWith('/guest_analysis_usage'))
    expect(usageInsert?.body).toMatchObject({ job_id: 'job-123', status: 'pending' })
  })

  it('returns quota_reached for a signed-in non-admin who used the lifetime allowance', async () => {
    const backend = mockBackend({ user: defaultUser, completed: rows(3) })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload(), { 'content-type': 'application/json', authorization: 'Bearer user-token' }), env(), backend.fetcher)
    expect(response.status).toBe(429)
    expect(await response.json()).toMatchObject({ error: 'quota_reached' })
  })

  it('ignores auth headers and serves all users as guests with standard priority', async () => {
    const backend = mockBackend()
    // A guest request without organizationId succeeds
    const response = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { 'content-type': 'application/json' }),
      env({ ADMIN_PRIORITY_EMAILS: ' ops@example.com , BOSS@example.com ' }),
      backend.fetcher,
    )
    expect(response.status).toBe(202)
    expect(await response.json()).toEqual({ job_id: 'job-123', remaining_today: 2, remaining_guest: 2, limit: 3 })
    expect(response.headers.get('set-cookie')).not.toBeNull()
    // No Supabase Auth call for POST /api/analyze any more.
    expect(backend.calls.some((call) => call.url.endsWith('/auth/v1/user'))).toBe(false)

    // An org-scoped request without a signed-in user is served as a guest
    // (organizationId is ignored in post-auth mode, no RPC call made).
    const payload = makePayload({ organizationId: '11111111-1111-4111-8111-111111111111' })
    const served = await handleAnalysisRequest(
      analyzeRequest(payload, { 'content-type': 'application/json', authorization: 'Bearer admin-token' }),
      env({ ADMIN_PRIORITY_EMAILS: ' ops@example.com , BOSS@example.com ' }),
      backend.fetcher,
    )
    expect(served.status).toBe(202)
    expect(await served.json()).toMatchObject({ job_id: 'job-123', remaining_today: 2, remaining_guest: 2, limit: 3 })
    expect(backend.calls.some((call) => call.url.includes('/rpc/tg_can_analyze_workspace'))).toBe(false)
  })

  it('fails closed to the non-admin allowance when the server admin allowlist is missing', async () => {
    const backend = mockBackend({ user: { id: 'admin-1', email: 'boss@example.com' }, completed: rows(3) })
    const response = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { 'content-type': 'application/json', authorization: 'Bearer admin-token' }),
      env({ ADMIN_PRIORITY_EMAILS: '' }),
      backend.fetcher,
    )
    expect(response.status).toBe(429)
    expect(await response.json()).toMatchObject({ error: 'quota_reached' })
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('serves org-scoped requests as guest when not signed in', async () => {
    // POST /api/analyze no longer does auth, so org-scoped requests are served
    // as guests regardless of authorization header (organizationId ignored).
    const denied = mockBackend({ user: defaultUser, workspaceAllowed: false })
    const payload = makePayload({ organizationId: '11111111-1111-4111-8111-111111111111' })
    const deniedResponse = await handleAnalysisRequest(analyzeRequest(payload, { 'content-type': 'application/json', authorization: 'Bearer user-token' }), env(), denied.fetcher)
    expect(deniedResponse.status).toBe(202)
    expect(await deniedResponse.json()).toMatchObject({ job_id: 'job-123', remaining_today: 2, remaining_guest: 2, limit: 3 })
    expect(denied.calls.some((call) => call.url.includes('/rpc/'))).toBe(false)
    expect(denied.calls.some((call) => call.method === 'POST' && call.url.includes('analysis_queue'))).toBe(true)

    // Guest with org-scoped request: served as guest (organizationId ignored in post-auth mode).
    const guest = mockBackend()
    const guestResponse = await handleAnalysisRequest(analyzeRequest(payload), env(), guest.fetcher)
    expect(guestResponse.status).toBe(202)
    expect(guest.calls.some((call) => call.url.includes('/rpc/'))).toBe(false)
  })

  it('rejects cross-origin browser requests, oversized bodies and missing server configuration', async () => {
    const backend = mockBackend()
    const crossOrigin = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { 'content-type': 'application/json', origin: 'https://attacker.example.test' }),
      env({ APP_ORIGIN: 'https://coach.example.test' }),
      backend.fetcher,
    )
    expect(crossOrigin.status).toBe(403)
    expect(backend.fetcher).not.toHaveBeenCalled()

    const allowed = mockBackend()
    const ok = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { 'content-type': 'application/json', origin: 'https://coach.example.test' }),
      env({ APP_ORIGIN: 'https://coach.example.test' }),
      allowed.fetcher,
    )
    expect(ok.status).toBe(202)

    const oversized = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { 'content-type': 'application/json', 'content-length': '2000000' }),
      env(),
      backend.fetcher,
    )
    expect(oversized.status).toBe(413)
    expect(backend.fetcher).not.toHaveBeenCalled()

    const unconfigured = mockBackend()
    const missing = await handleAnalysisRequest(analyzeRequest(makePayload()), { SUPABASE_URL: SUPABASE, SUPABASE_ANON_KEY: 'anon-key' }, unconfigured.fetcher)
    expect(missing.status).toBe(503)
    expect(await missing.json()).toEqual({ error: 'analysis_not_configured' })
    expect(unconfigured.calls.some((call) => call.method === 'GET' && call.url.includes('/rest/v1/analysis_queue'))).toBe(false)

    // Guests need the server-only cookie secret; absence fails closed instead of issuing an unsigned cookie.
    const noSecret = mockBackend()
    const guestMissing = await handleAnalysisRequest(analyzeRequest(makePayload()), env({ GUEST_QUOTA_SECRET: '' }), noSecret.fetcher)
    expect(guestMissing.status).toBe(503)
    expect(noSecret.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('reports queue or usage store failures as 502 without leaking credentials', async () => {
    const backend = mockBackend({ failQueue: true })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(502)
    const body = await response.json()
    expect(body).toEqual({ error: 'queue_unavailable' })
    expect(JSON.stringify(body)).not.toContain('service-secret')

    const usageFailure = mockBackend({ failUsageInsert: true })
    const failedUsage = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), usageFailure.fetcher)
    expect(failedUsage.status).toBe(502)
    expect(usageFailure.calls.some((call) => call.method === 'DELETE' && call.url.includes('analysis_queue'))).toBe(true)
  })

  it('rejects unsupported HTTP methods', async () => {
    const backend = mockBackend({ user: defaultUser })
    const response = await handleAnalysisRequest(
      new Request('https://app.example.test/api/analyze', { method: 'PUT' }),
      env(),
      backend.fetcher,
    )
    expect(response.status).toBe(405)
  })

  it('serves a completed analysis with the same payload fingerprint without counting quota or inserting', async () => {
    const cachedRow = {
      id: 'cached-job', user_id: 'another-user', status: 'completed', provider_used: 'gemini',
      result: makeTacticalOutput(), created_at: '2026-12-23T10:00:00.000Z', updated_at: '2026-12-23T10:00:05.000Z',
    }
    const backend = mockBackend({ cached: [cachedRow], completed: rows(5), active: rows(1) })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toMatchObject({ cached: true, remaining_today: null, result: { id: 'cached-job', status: 'completed' } })
    expect(body.result.result.executive_summary).toBe(cachedRow.result.executive_summary)
    const cacheLookup = backend.calls.find((call) => call.method === 'GET' && call.url.includes('payload_hash=eq.'))
    expect(cacheLookup?.url).toContain('status=eq.completed')
    expect(backend.calls.some((call) => call.url.includes('guest_analysis_usage'))).toBe(false)
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('uses a normalized payload fingerprint so reordered players or equipment hit the same cache entry', async () => {
    const first = mockBackend()
    await handleAnalysisRequest(analyzeRequest(makePayload()), env(), first.fetcher)
    const firstInsert = first.calls.find((call) => call.method === 'POST')
    const original = makePayload()
    const reordered = makePayload({
      teams: {
        ...original.teams,
        home: { ...original.teams.home, players: [...original.teams.home.players].reverse() },
      },
    })
    const second = mockBackend()
    await handleAnalysisRequest(analyzeRequest(reordered), env(), second.fetcher)
    const secondInsert = second.calls.find((call) => call.method === 'POST')
    expect((secondInsert?.body as { payload_hash?: string } | undefined)?.payload_hash).toBe((firstInsert?.body as { payload_hash?: string } | undefined)?.payload_hash)
  })

  it('validates the new mode, pitch, equipment and simulation context fields', () => {
    const withContext = makePayload({
      mode: 'training-drill',
      pitch: { format: '11v11', lengthMeters: 105, widthMeters: 68 },
      equipmentSummary: { total: 1, countsByType: { cone: 1 }, zones: { defensiveThird: 1, middleThird: 0, attackingThird: 0, leftChannel: 0, centralChannel: 1, rightChannel: 0 } },
      simulationSummary: { frameCount: 2, durationSeconds: 0.5, ballDistanceMeters: 5, ballStart: { x: 1, y: 1 }, passCount: 0, passChain: [] },
    })
    expect(validateAnalysisRequestPayload(withContext)).toBe(true)
    expect(validateAnalysisRequestPayload(makePayload({ mode: 'unknown-mode' }))).toBe(false)
    expect(validateAnalysisRequestPayload(makePayload({ pitch: { format: '7v7', lengthMeters: 105, widthMeters: 68 } }))).toBe(false)
    expect(validateAnalysisRequestPayload(makePayload({ simulationSummary: { frameCount: 2, durationSeconds: 0.5, ballDistanceMeters: 5, passCount: 0, passChain: 'oops' } }))).toBe(false)
  })
})

describe('GET /api/analyze reads', () => {
  it('mirrors the lifetime guest allowance and issues the signed cookie without queueing a job', async () => {
    const backend = mockBackend({ completed: rows(1) })
    const response = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze?usage=1'), env(), backend.fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ remaining_guest: 2, remaining_today: 2, limit: 3, isAdmin: false })
    expect(response.headers.get('set-cookie')).toContain('HttpOnly')
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
    // Reading the guest allowance queries analysis_queue but never queues a job.
    expect(backend.calls.some((call) => call.method === 'GET' && call.url.includes('analysis_queue'))).toBe(true)
    expect(backend.calls.some((call) => call.method === 'POST' && call.url.includes('analysis_queue'))).toBe(false)
  })

  it('returns isAdmin true with unlimited remaining for a verified admin and false for guests', async () => {
    const admin = mockBackend({ user: { id: 'admin-1', email: 'boss@example.com' } })
    const adminResponse = await handleAnalysisRequest(
      new Request('https://app.example.test/api/analyze?usage=1', { headers: { authorization: 'Bearer admin' } }),
      env({ ADMIN_PRIORITY_EMAILS: 'boss@example.com' }), admin.fetcher,
    )
    expect(await adminResponse.json()).toEqual({ remaining_guest: null, remaining_today: null, limit: 3, isAdmin: true })
    expect(admin.calls.some((call) => call.url.includes('guest_analysis_usage'))).toBe(false)

    const guest = mockBackend({ completed: rows(2) })
    const guestResponse = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze?usage=1'), env(), guest.fetcher)
    expect(await guestResponse.json()).toMatchObject({ remaining_guest: 1, isAdmin: false })
  })

  it('serves a guest-owned job only with a valid signed device cookie', async () => {
    const job = { id: '11111111-1111-4111-8111-111111111111', user_id: null, status: 'completed', result: { ok: true } }
    const backend = mockBackend({ jobRows: [job] })
    const url = 'https://app.example.test/api/analyze?job_id=11111111-1111-4111-8111-111111111111'
    const response = await handleAnalysisRequest(new Request(url, { headers: { cookie: guestCookieHeader() } }), env(), backend.fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ row: job })
    const query = backend.calls.find((call) => call.method === 'GET' && call.url.includes('/rest/v1/analysis_queue'))
    expect(query?.url).toContain(`guest_device_hash=eq.${hashGuestDeviceToken(GUEST_TOKEN)}`)
    expect(query?.url).toContain(`id=eq.${job.id}`)

    const unsigned = mockBackend({ jobRows: [job] })
    const denied = await handleAnalysisRequest(new Request(url), env(), unsigned.fetcher)
    expect(denied.status).toBe(401)
    expect(unsigned.calls).toHaveLength(0)

    const tampered = mockBackend({ jobRows: [job] })
    const tamperedResponse = await handleAnalysisRequest(new Request(url, { headers: { cookie: `${GUEST_COOKIE_NAME}=${GUEST_TOKEN}.${'0'.repeat(64)}` } }), env(), tampered.fetcher)
    expect(tamperedResponse.status).toBe(401)
    expect(tampered.calls).toHaveLength(0)
  })
})
