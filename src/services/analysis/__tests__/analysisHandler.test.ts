import { describe, expect, it, vi } from 'vitest'
import {
  ANALYSIS_IN_PROGRESS_MESSAGE,
  DAILY_LIMIT,
  DAILY_LIMIT_MESSAGE,
  handleAnalysisRequest,
  validateAnalysisRequestPayload,
} from '../../../../server/analysisHandler'
import { makeTacticalOutput } from '@/test/analysisFixture'

const SUPABASE = 'https://supabase.example.test'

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
    ...overrides,
  }
}

interface BackendOptions {
  user?: { id: string; email?: string } | null
  today?: unknown[]
  active?: unknown[]
  insertId?: string
  workspaceAllowed?: boolean
  failQueue?: boolean
  cached?: unknown[]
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
    if (url.includes('/rpc/tg_can_analyze_workspace')) {
      return Response.json(options.workspaceAllowed ?? true)
    }
    if (url.includes('/rest/v1/analysis_queue') && method === 'GET') {
      if (options.failQueue) return new Response('{}', { status: 500 })
      if (url.includes('payload_hash=eq.')) return Response.json(options.cached ?? [])
      if (url.includes('status=in.')) return Response.json(options.active ?? [])
      if (url.includes('created_at=gte.')) return Response.json(options.today ?? [])
      return Response.json([])
    }
    if (url.includes('/rest/v1/analysis_queue') && method === 'POST') {
      if (options.failQueue) return new Response('{}', { status: 500 })
      const inserted = { id: options.insertId ?? 'job-123', ...(body as Record<string, unknown>) }
      return Response.json([inserted], { status: 201 })
    }
    return new Response('unexpected request', { status: 500 })
  })
  return { fetcher, calls }
}

function analyzeRequest(payload: unknown, headers: Record<string, string> = { authorization: 'Bearer user-token', 'content-type': 'application/json' }) {
  return new Request('https://app.example.test/api/analyze', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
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
  })

  it('rejects malformed payloads and missing authentication before fetching anything', async () => {
    const backend = mockBackend({ user: defaultUser })
    const invalid = await handleAnalysisRequest(analyzeRequest({ schemaVersion: 1, language: 'en' }), env(), backend.fetcher)
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toEqual({ error: 'unsupported_payload' })
    expect(backend.fetcher).not.toHaveBeenCalled()

    const unauthenticated = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { 'content-type': 'application/json' }),
      env(),
      backend.fetcher,
    )
    expect(unauthenticated.status).toBe(401)
    expect(await unauthenticated.json()).toEqual({ error: 'authentication_required' })
    expect(backend.fetcher).not.toHaveBeenCalled()
  })

  it('rejects an expired or forged bearer token when Supabase identity lookup fails', async () => {
    const backend = mockBackend({ user: null })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'unauthorized' })
  })

  it('enqueues a priority 2 first-of-window job and returns the receipt immediately', async () => {
    const backend = mockBackend({ user: defaultUser })
    const payload = makePayload()
    const response = await handleAnalysisRequest(analyzeRequest(payload), env(), backend.fetcher)
    expect(response.status).toBe(202)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ job_id: 'job-123', remaining_today: 4 })

    expect(backend.calls[0]).toMatchObject({ url: `${SUPABASE}/auth/v1/user`, method: 'GET' })
    expect(backend.calls[0]?.headers.authorization).toBe('Bearer user-token')
    expect(backend.calls[0]?.headers.apikey).toBe('anon-key')

    const todayCall = backend.calls.find((call) => call.method === 'GET' && call.url.includes('created_at=gte.'))
    const activeCall = backend.calls.find((call) => call.method === 'GET' && call.url.includes('status=in.'))
    expect(todayCall?.url).toContain('/rest/v1/analysis_queue?')
    expect(todayCall?.url).toContain('user_email=eq.coach%40example.test')
    expect(todayCall?.url).not.toContain('status=neq.failed')
    expect(todayCall?.url).toContain('limit=6')
    // Rolling 24-hour window: created_at >= now - 24h (ISO timestamp encoded).
    const since = todayCall?.url.match(/created_at=gte\.([^&]+)/)?.[1] ?? ''
    const sinceMs = Date.parse(decodeURIComponent(since))
    expect(Number.isFinite(sinceMs)).toBe(true)
    expect(Math.abs(Date.now() - sinceMs - 24 * 60 * 60 * 1000)).toBeLessThan(60_000)
    expect(todayCall?.headers.authorization).toBe('Bearer service-secret')
    expect(activeCall?.url).toContain('status=in.(pending,processing)')
    expect(activeCall?.url).toContain('limit=1')

    const insert = backend.calls.find((call) => call.method === 'POST' && call.url.endsWith('/rest/v1/analysis_queue'))
    expect(insert?.headers).toMatchObject({
      apikey: 'service-secret',
      authorization: 'Bearer service-secret',
      prefer: 'return=representation',
      'content-type': 'application/json',
    })
    expect(insert?.body).toMatchObject({ user_id: 'user-1', user_email: 'coach@example.test', payload, priority: 2, status: 'pending' })
    expect((insert?.body as { payload_hash?: string } | undefined)?.payload_hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('raises priority to 1 for live broadcast or VIP context without bypassing quota', async () => {
    for (const flag of ['liveBroadcast', 'vip'] as const) {
      const backend = mockBackend({ user: defaultUser, today: [] })
      const response = await handleAnalysisRequest(analyzeRequest(makePayload({ [flag]: true })), env(), backend.fetcher)
      expect(response.status).toBe(202)
      const insert = backend.calls.find((call) => call.method === 'POST')
      expect(insert).toBeDefined()
      expect((insert?.body as { priority?: number } | undefined)?.priority).toBe(1)
    }

    const quotaBackend = mockBackend({ user: defaultUser, today: Array.from({ length: 10 }, (_, index) => ({ id: `job-${index}` })) })
    const blocked = await handleAnalysisRequest(analyzeRequest(makePayload({ vip: true })), env(), quotaBackend.fetcher)
    expect(blocked.status).toBe(429)
    expect(quotaBackend.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('uses priority 3 for repeat requests on the same UTC day', async () => {
    const backend = mockBackend({ user: defaultUser, today: [{ id: 'earlier-1' }, { id: 'earlier-2' }] })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(202)
    expect(await response.json()).toEqual({ job_id: 'job-123', remaining_today: 2 })
    const insert = backend.calls.find((call) => call.method === 'POST')
    expect(insert).toBeDefined()
    expect((insert?.body as { priority?: number } | undefined)?.priority).toBe(3)
  })

  it('returns localized 429 quota responses in English and Arabic without inserting', async () => {
    expect(DAILY_LIMIT).toBe(5)
    const today = Array.from({ length: 5 }, (_, index) => ({ id: `job-${index}` }))
    const english = mockBackend({ user: defaultUser, today })
    const englishResponse = await handleAnalysisRequest(analyzeRequest(makePayload({ language: 'en' })), env(), english.fetcher)
    expect(englishResponse.status).toBe(429)
    expect(await englishResponse.json()).toEqual({ error: 'daily_limit_reached', message: DAILY_LIMIT_MESSAGE.en })
    expect(DAILY_LIMIT_MESSAGE.en).toBe('Daily limit reached (5 AI analyses per 24 hours). Please try again after 24 hours or review your saved analyses.')
    expect(DAILY_LIMIT_MESSAGE.ar).toBe('وصلت للحد اليومي (5 تحليلات بالذكاء الاصطناعي كل 24 ساعة). يمكنك المحاولة بعد 24 ساعة أو مراجعة تحليلاتك المحفوظة.')
    expect(english.calls.some((call) => call.method === 'POST')).toBe(false)

    const arabic = mockBackend({ user: defaultUser, today })
    const arabicResponse = await handleAnalysisRequest(analyzeRequest(makePayload({ language: 'ar' })), env(), arabic.fetcher)
    expect(arabicResponse.status).toBe(429)
    expect(await arabicResponse.json()).toEqual({ error: 'daily_limit_reached', message: DAILY_LIMIT_MESSAGE.ar })
    expect(DAILY_LIMIT_MESSAGE.ar).toContain('للحد اليومي')
    expect(arabic.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('returns localized 409 responses while a pending or processing job exists', async () => {
    for (const language of ['en', 'ar'] as const) {
      const backend = mockBackend({ user: defaultUser, today: [{ id: 'past-job' }], active: [{ id: 'active-job' }] })
      const response = await handleAnalysisRequest(analyzeRequest(makePayload({ language })), env(), backend.fetcher)
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: 'analysis_in_progress', message: ANALYSIS_IN_PROGRESS_MESSAGE[language] })
      expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
    }
  })

  it('grants admin priority 0, quota bypass, lock bypass and no remaining count by authenticated email', async () => {
    const backend = mockBackend({
      user: { id: 'admin-1', email: 'Boss@Example.com' },
      today: Array.from({ length: 10 }, (_, index) => ({ id: `job-${index}` })),
      active: [{ id: 'active-job' }],
    })
    const payload = makePayload({ organizationId: '11111111-1111-4111-8111-111111111111' })
    const response = await handleAnalysisRequest(
      analyzeRequest(payload),
      env({ ADMIN_PRIORITY_EMAILS: ' ops@example.com , BOSS@example.com ' }),
      backend.fetcher,
    )
    expect(response.status).toBe(202)
    expect(await response.json()).toEqual({ job_id: 'job-123', remaining_today: null })
    expect(backend.calls.some((call) => call.method === 'GET' && (call.url.includes('created_at=gte.') || call.url.includes('status=in.')))).toBe(false)
    expect(backend.calls.some((call) => call.url.includes('/rpc/tg_can_analyze_workspace'))).toBe(false)
    const insert = backend.calls.find((call) => call.method === 'POST')
    expect(insert?.body).toMatchObject({ user_id: 'admin-1', user_email: 'boss@example.com', payload, priority: 0, status: 'pending' })
    expect((insert?.body as { payload_hash?: string } | undefined)?.payload_hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('keeps the quota and lock for authenticated users not listed in ADMIN_PRIORITY_EMAILS', async () => {
    const backend = mockBackend({
      user: { id: 'user-1', email: 'coach@example.test' },
      today: Array.from({ length: 10 }, (_, index) => ({ id: `job-${index}` })),
    })
    const response = await handleAnalysisRequest(
      analyzeRequest(makePayload()),
      env({ ADMIN_PRIORITY_EMAILS: 'boss@example.com' }),
      backend.fetcher,
    )
    expect(response.status).toBe(429)
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('checks workspace access through the existing RPC when an organization is supplied', async () => {
    const denied = mockBackend({ user: defaultUser, workspaceAllowed: false })
    const payload = makePayload({ organizationId: '11111111-1111-4111-8111-111111111111' })
    const response = await handleAnalysisRequest(analyzeRequest(payload), env(), denied.fetcher)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'workspace_access_denied' })
    const rpc = denied.calls.find((call) => call.url.includes('/rpc/tg_can_analyze_workspace'))
    expect(rpc?.body).toEqual({ target_organization: '11111111-1111-4111-8111-111111111111' })
    expect(rpc?.headers.authorization).toBe('Bearer user-token')
    expect(denied.calls.some((call) => call.method === 'POST' && call.url.includes('analysis_queue'))).toBe(false)
  })

  it('rejects cross-origin browser requests, oversized bodies and missing server configuration', async () => {
    const backend = mockBackend({ user: defaultUser })
    const crossOrigin = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { authorization: 'Bearer user-token', 'content-type': 'application/json', origin: 'https://attacker.example.test' }),
      env({ APP_ORIGIN: 'https://coach.example.test' }),
      backend.fetcher,
    )
    expect(crossOrigin.status).toBe(403)
    expect(backend.fetcher).not.toHaveBeenCalled()

    const allowed = mockBackend({ user: defaultUser })
    const ok = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { authorization: 'Bearer user-token', 'content-type': 'application/json', origin: 'https://coach.example.test' }),
      env({ APP_ORIGIN: 'https://coach.example.test' }),
      allowed.fetcher,
    )
    expect(ok.status).toBe(202)

    const oversized = await handleAnalysisRequest(
      analyzeRequest(makePayload(), { authorization: 'Bearer user-token', 'content-type': 'application/json', 'content-length': '2000000' }),
      env(),
      backend.fetcher,
    )
    expect(oversized.status).toBe(413)
    expect(backend.fetcher).not.toHaveBeenCalled()

    const unconfigured = mockBackend({ user: defaultUser })
    const missing = await handleAnalysisRequest(analyzeRequest(makePayload()), { SUPABASE_URL: SUPABASE, SUPABASE_ANON_KEY: 'anon-key' }, unconfigured.fetcher)
    expect(missing.status).toBe(503)
    expect(await missing.json()).toEqual({ error: 'analysis_not_configured' })
    expect(unconfigured.calls.some((call) => call.method === 'GET' && call.url.includes('/rest/v1/analysis_queue'))).toBe(false)
  })

  it('reports queue store failures as 502 without leaking credentials', async () => {
    const backend = mockBackend({ user: defaultUser, failQueue: true })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(502)
    const body = await response.json()
    expect(body).toEqual({ error: 'queue_unavailable' })
    expect(JSON.stringify(body)).not.toContain('service-secret')
  })

  it('rejects unsupported HTTP methods', async () => {
    const backend = mockBackend({ user: defaultUser })
    const response = await handleAnalysisRequest(
      new Request('https://app.example.test/api/analyze', { method: 'GET' }),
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
    const backend = mockBackend({
      user: defaultUser,
      cached: [cachedRow],
      today: Array.from({ length: 5 }, (_, index) => ({ id: `job-${index}` })),
      active: [{ id: 'active-job' }],
    })
    const response = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), backend.fetcher)
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toMatchObject({ cached: true, remaining_today: null, result: { id: 'cached-job', status: 'completed' } })
    expect(body.result.result.executive_summary).toBe(cachedRow.result.executive_summary)
    const cacheLookup = backend.calls.find((call) => call.method === 'GET' && call.url.includes('payload_hash=eq.'))
    expect(cacheLookup?.url).toContain('payload_hash=eq.')
    expect(cacheLookup?.url).toContain('status=eq.completed')
    // No quota reads, active-lock reads or inserts happen for a cache hit.
    expect(backend.calls.some((call) => call.url.includes('created_at=gte.'))).toBe(false)
    expect(backend.calls.some((call) => call.url.includes('status=in.'))).toBe(false)
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('uses a normalized payload fingerprint so reordered players or equipment hit the same cache entry', async () => {
    const first = mockBackend({ user: defaultUser })
    await handleAnalysisRequest(analyzeRequest(makePayload()), env(), first.fetcher)
    const firstInsert = first.calls.find((call) => call.method === 'POST')
    const original = makePayload()
    const reordered = makePayload({
      teams: {
        ...original.teams,
        home: { ...original.teams.home, players: [...original.teams.home.players].reverse() },
      },
    })
    const second = mockBackend({ user: defaultUser })
    await handleAnalysisRequest(analyzeRequest(reordered), env(), second.fetcher)
    const secondInsert = second.calls.find((call) => call.method === 'POST')
    expect((secondInsert?.body as { payload_hash?: string } | undefined)?.payload_hash).toBe((firstInsert?.body as { payload_hash?: string } | undefined)?.payload_hash)
  })

  it('allows the fifth request in a rolling window, then returns 429 for the sixth', async () => {
    const fourRows = Array.from({ length: 4 }, (_, index) => ({ id: `job-${index}` }))
    const allowed = mockBackend({ user: defaultUser, today: fourRows })
    const ok = await handleAnalysisRequest(analyzeRequest(makePayload()), env(), allowed.fetcher)
    expect(ok.status).toBe(202)
    expect(await ok.json()).toEqual({ job_id: 'job-123', remaining_today: 0 })

    for (const language of ['en', 'ar'] as const) {
      const blocked = mockBackend({ user: defaultUser, today: fiveOrMore() })
      const response = await handleAnalysisRequest(analyzeRequest(makePayload({ language })), env(), blocked.fetcher)
      expect(response.status).toBe(429)
      expect(await response.json()).toEqual({ error: 'daily_limit_reached', message: DAILY_LIMIT_MESSAGE[language] })
      expect(blocked.calls.some((call) => call.method === 'POST')).toBe(false)
    }
    function fiveOrMore() { return Array.from({ length: 5 }, (_, index) => ({ id: `job-${index}` })) }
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
