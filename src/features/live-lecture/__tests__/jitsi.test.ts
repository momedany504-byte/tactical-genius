/// <reference types="node" />
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  handleJitsiTokenRequest,
  LIVE_LECTURE_ACTIVE_ROOM_MESSAGE,
  LIVE_LECTURE_DAILY_LIMIT,
  LIVE_LECTURE_DAILY_LIMIT_MESSAGE,
} from '../../../../server/jitsiTokenHandler'
import {
  bindJitsiEvents,
  createJitsiOptions,
  DEFAULT_JITSI_DOMAIN,
  filmstripOverwriteConfig,
  getOrCreateViewerId,
  jitsiRejoinUrl,
  jitsiRoomName,
  jitsiRoomUrl,
  JITSI_EVENTS,
  JITSI_FILMSTRIP_CONFIG,
  JITSI_TOOLBAR_BUTTONS,
  JITSI_VIEWER_ID_KEY,
  loadJitsiExternalApi,
  publicJitsiConfig,
  resolveJitsiDomain,
} from '../jitsi'
import type { JitsiApi, JitsiEvent } from '../jitsi'

const host = '11111111-1111-4111-8111-111111111111'
const otherHost = '22222222-2222-4222-8222-222222222222'
const viewerId = '33333333-3333-4333-8333-333333333333'
const hostEmail = 'coach@example.test'
const env = {
  APP_ORIGIN: 'https://app.example.test', SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'public-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'server-service-role-secret', ADMIN_PRIORITY_EMAILS: 'admin@example.test, Owner@Example.Test',
  JITSI_PROVIDER: 'self-hosted', JITSI_DOMAIN: 'meet.example.test', JITSI_EXTERNAL_API_URL: 'https://meet.example.test/external_api.js',
  JITSI_JWT_APP_ID: 'app', JITSI_JWT_SECRET: 'server-only-test-secret', JITSI_JWT_ISSUER: 'issuer', JITSI_JWT_AUDIENCE: 'audience', JITSI_JWT_SUBJECT: 'meet.example.test',
}
const roomFor = (hostId: string, char: string) => `${hostId}.${char.repeat(32)}`
const roomId = roomFor(host, 'a')
interface SessionRow {
  id: string
  room_id: string
  created_by: string
  host_email: string | null
  status: 'active' | 'ended'
  created_at: string
  ended_at: string | null
  updated_at: string
}
type BackendOptions = {
  user?: { id: string; email?: string } | null
  rows?: Array<Partial<SessionRow> & Pick<SessionRow, 'room_id' | 'created_by'>>
  failOn?: 'GET' | 'POST' | 'PATCH'
}
type RecordedCall = { url: URL; method: string; headers: Record<string, string>; body: unknown; cache: RequestCache | undefined }

/** Minimal stateful stand-in for Supabase auth + PostgREST live_lecture_sessions. */
function createBackend(options: BackendOptions = {}) {
  const rows: SessionRow[] = (options.rows ?? []).map((row, index) => ({
    id: row.id ?? `seed-${index}`,
    room_id: row.room_id,
    created_by: row.created_by,
    host_email: row.host_email ?? null,
    status: row.status ?? 'active',
    created_at: row.created_at ?? new Date(Date.now()).toISOString(),
    ended_at: row.ended_at ?? null,
    updated_at: row.updated_at ?? new Date(Date.now()).toISOString(),
  }))
  const calls: RecordedCall[] = []
  let sequence = 0
  const applyFilters = (source: SessionRow[], params: URLSearchParams) => source.filter((row) => {
    for (const [key, value] of params) {
      if (key === 'select' || key === 'order' || key === 'limit') continue
      if (key === 'created_at' && value.startsWith('gte.')) {
        if (row.created_at < value.slice(4)) return false
      } else if (key === 'room_id' || key === 'created_by' || key === 'status' || key === 'host_email') {
        if (!value.startsWith('eq.') || String(row[key]) !== value.slice(3)) return false
      }
    }
    return true
  })
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const url = new URL(rawUrl)
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = Object.fromEntries(new Headers(init?.headers).entries())
    let body: unknown
    if (typeof init?.body === 'string') {
      try { body = JSON.parse(init.body) } catch { body = init.body }
    }
    calls.push({ url, method, headers, body, cache: init?.cache })
    if (url.pathname === '/auth/v1/user') {
      return options.user ? Response.json(options.user) : new Response('{}', { status: 401 })
    }
    if (url.pathname === '/rest/v1/live_lecture_sessions') {
      const expectedKey = env.SUPABASE_SERVICE_ROLE_KEY
      if (headers.apikey !== expectedKey || headers.authorization !== `Bearer ${expectedKey}`) return new Response('{}', { status: 401 })
      if (options.failOn === method) return new Response('{}', { status: 500 })
      if (method === 'GET') {
        let matched = applyFilters(rows, url.searchParams)
        const limit = Number(url.searchParams.get('limit') ?? Number.NaN)
        if (Number.isFinite(limit)) matched = matched.slice(0, limit)
        return Response.json(matched)
      }
      if (method === 'POST') {
        const record = body as Record<string, unknown>
        const room = typeof record.room_id === 'string' ? record.room_id : ''
        if (rows.some((row) => row.room_id === room)) return new Response('{}', { status: 409 })
        if (rows.some((row) => row.status === 'active' && row.created_by === record.created_by)) return new Response('{}', { status: 409 })
        const nowIso = new Date(Date.now()).toISOString()
        const row: SessionRow = {
          id: `session-${++sequence}`,
          room_id: room,
          created_by: String(record.created_by),
          host_email: typeof record.host_email === 'string' ? record.host_email : null,
          status: 'active',
          created_at: nowIso,
          ended_at: null,
          updated_at: nowIso,
        }
        rows.push(row)
        return Response.json([row], { status: 201 })
      }
      if (method === 'PATCH') {
        const updates = body as Partial<SessionRow>
        const matched = applyFilters(rows, url.searchParams)
        for (const row of matched) {
          if (updates.status !== undefined) row.status = updates.status
          if (updates.ended_at !== undefined) row.ended_at = updates.ended_at
          if (updates.updated_at !== undefined) row.updated_at = updates.updated_at
        }
        return Response.json(matched)
      }
    }
    return new Response('{}', { status: 404 })
  })
  return { fetcher, rows, calls }
}
function request(body: unknown, authorization?: string, overrides: HeadersInit = {}) {
  return new Request('https://app.example.test/api/jitsi-token', { method: 'POST', headers: { origin: 'https://app.example.test', 'content-type': 'application/json', ...(authorization ? { authorization } : {}), ...Object.fromEntries(new Headers(overrides)) }, body: JSON.stringify(body) })
}
async function data(response: Response) { return await response.json() as Record<string, unknown> }
function decode(token: string) { return JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as Record<string, unknown> }
function startHostRoom(backend: ReturnType<typeof createBackend>, room: string, body: Record<string, unknown> = {}, auth = 'Bearer access-token') {
  return handleJitsiTokenRequest(request({ roomId: room, role: 'host', displayName: 'Coach', ...body }, auth), env, backend.fetcher)
}
function endHostRoom(backend: ReturnType<typeof createBackend>, room: string, body: Record<string, unknown> = {}, auth = 'Bearer access-token') {
  return handleJitsiTokenRequest(request({ roomId: room, role: 'host', action: 'end', ...body }, auth), env, backend.fetcher)
}

afterEach(() => { vi.restoreAllMocks() })

describe('Jitsi token handler', () => {
  it('mints a room-scoped viewer token using a valid pseudonymous viewer ID', async () => {
    const response = await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: ' Guest <script>  ', viewerId }), env)
    const result = await data(response)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(result.roomName).toBe(`tactical-genius-${'a'.repeat(32)}`)
    const claims = decode(result.token as string)
    expect(claims.room).toBe(result.roomName)
    expect((claims.context as { user: { id: string; name: string; moderator: boolean } }).user).toMatchObject({ id: viewerId, name: 'Guest script', moderator: false })
    expect(JSON.stringify(result)).not.toContain(env.JITSI_JWT_SECRET)
  })

  it('requires the server-verified user to own a host room', async () => {
    expect(LIVE_LECTURE_DAILY_LIMIT).toBe(2)
    const backend = createBackend({ user: { id: host, email: hostEmail } })
    const suppliedViewerId = '33333333-3333-4333-8333-333333333333'
    const response = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach', viewerId: suppliedViewerId }, 'Bearer access'), env, backend.fetcher)
    expect(response.status).toBe(200)
    const result = await data(response)
    const claims = decode(result.token as string)
    expect((claims.context as { user: { id: string; moderator: boolean } }).user).toMatchObject({ id: host, moderator: true })
    expect(result.remainingToday).toBe(LIVE_LECTURE_DAILY_LIMIT - 1)
    expect(backend.calls.filter((call) => call.url.pathname === '/auth/v1/user')).toHaveLength(1)
    expect(backend.rows).toHaveLength(1)
    const wrongUser = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach' }, 'Bearer access'), env, createBackend({ user: { id: otherHost, email: 'other@example.test' } }).fetcher)
    expect(wrongUser.status).toBe(401)
    expect(await data(wrongUser)).toEqual({ error: 'host_auth_required' })
    const missingAuth = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach' }), env, backend.fetcher)
    expect(missingAuth.status).toBe(401)
  })

  it('never rate-limits viewers and never touches the host session store for viewer joins', async () => {
    // Three ended sessions for the host would exceed the host allowance if viewers shared it.
    const backend = createBackend({
      rows: ['a', 'b', 'c'].map((char) => ({ room_id: roomFor(host, char), created_by: host, host_email: hostEmail, status: 'ended' as const })),
    })
    for (const room of [roomFor(host, 'a'), roomFor(host, 'd')]) {
      const response = await handleJitsiTokenRequest(request({ roomId: room, role: 'viewer', displayName: 'Guest', viewerId }), env, backend.fetcher)
      expect(response.status).toBe(200)
      expect((await data(response)).token).toBeTruthy()
    }
    expect(backend.calls).toHaveLength(0)
    const untouched = vi.fn(async () => { throw new Error('viewers must not call Supabase') })
    const response = await handleJitsiTokenRequest(request({ roomId: roomFor(host, 'e'), role: 'viewer', displayName: 'Guest' }), env, untouched)
    expect(response.status).toBe(200)
    expect(untouched).not.toHaveBeenCalled()
  })

  it('reads and writes the live lecture store server-side with the service-role key and no-store caching', async () => {
    const backend = createBackend({ user: { id: host, email: hostEmail } })
    const response = await startHostRoom(backend, roomId)
    expect(response.status).toBe(200)
    const restCalls = backend.calls.filter((call) => call.url.pathname === '/rest/v1/live_lecture_sessions')
    expect(restCalls.length).toBeGreaterThan(0)
    for (const call of restCalls) {
      expect(call.headers.apikey).toBe(env.SUPABASE_SERVICE_ROLE_KEY)
      expect(call.headers.authorization).toBe(`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`)
      if (call.method === 'GET') expect(call.cache).toBe('no-store')
    }
    expect(response.headers.get('cache-control')).toBe('no-store')
    const text = JSON.stringify(await data(response))
    expect(text).not.toContain(env.SUPABASE_SERVICE_ROLE_KEY)
    expect(backend.rows[0]).toMatchObject({ room_id: roomId, created_by: host, host_email: hostEmail.toLowerCase(), status: 'active' })
  })

  it('enforces 2 new host rooms per rolling 24 hours and returns localized 429 responses on the third', async () => {
    const backend = createBackend({ user: { id: host, email: 'Coach@Example.Test' } })
    const first = await startHostRoom(backend, roomFor(host, 'a'))
    expect(first.status).toBe(200)
    expect(await data(first)).toMatchObject({
      remainingToday: 1, limit: LIVE_LECTURE_DAILY_LIMIT, unlimited: false,
      session: { roomId: roomFor(host, 'a'), created: true, rejoined: false },
    })
    const endedFirst = await endHostRoom(backend, roomFor(host, 'a'))
    expect(endedFirst.status).toBe(200)
    expect(await data(endedFirst)).toMatchObject({ ended: true, remainingToday: 1, limit: LIVE_LECTURE_DAILY_LIMIT })
    const second = await startHostRoom(backend, roomFor(host, 'b'))
    expect(second.status).toBe(200)
    expect(await data(second)).toMatchObject({
      remainingToday: 0, limit: LIVE_LECTURE_DAILY_LIMIT, unlimited: false,
      session: { roomId: roomFor(host, 'b'), created: true, rejoined: false },
    })
    await endHostRoom(backend, roomFor(host, 'b'))

    const rowsBefore = backend.rows.length
    const insertsBefore = backend.calls.filter((call) => call.method === 'POST' && call.url.pathname === '/rest/v1/live_lecture_sessions').length
    for (const language of ['en', 'ar'] as const) {
      const blocked = await startHostRoom(backend, roomFor(host, 'c'), { language })
      expect(blocked.status).toBe(429)
      expect(blocked.headers.get('cache-control')).toBe('no-store')
      const body = await data(blocked)
      expect(body).toEqual({
        error: 'live_lecture_daily_limit_reached',
        message: LIVE_LECTURE_DAILY_LIMIT_MESSAGE[language],
        remainingToday: 0,
        limit: LIVE_LECTURE_DAILY_LIMIT,
      })
      expect(body).not.toHaveProperty('token')
      expect(String(body.message)).toContain(language === 'ar' ? '24 ساعة' : '24 hours')
      expect(String(body.message)).toContain(language === 'ar' ? 'إعادة الانضمام' : 'rejoin')
    }
    expect(backend.rows).toHaveLength(rowsBefore)
    expect(backend.calls.filter((call) => call.method === 'POST' && call.url.pathname === '/rest/v1/live_lecture_sessions')).toHaveLength(insertsBefore)
  })

  it('counts only sessions created inside the rolling 24-hour window', async () => {
    let clock = Date.parse('2026-12-25T00:00:00.000Z')
    vi.spyOn(Date, 'now').mockImplementation(() => clock)
    const backend = createBackend({ user: { id: host, email: hostEmail } })
    const hour = 60 * 60 * 1000

    expect((await startHostRoom(backend, roomFor(host, 'a'))).status).toBe(200)
    await endHostRoom(backend, roomFor(host, 'a'))
    clock += 12 * hour
    expect((await startHostRoom(backend, roomFor(host, 'b'))).status).toBe(200)
    await endHostRoom(backend, roomFor(host, 'b'))

    // Room A has aged out of the 24h window; room B is still inside it.
    clock += 12 * hour + 1
    const third = await startHostRoom(backend, roomFor(host, 'c'))
    expect(third.status).toBe(200)
    expect(await data(third)).toMatchObject({ remainingToday: 0 })
    await endHostRoom(backend, roomFor(host, 'c'))
    const fourth = await startHostRoom(backend, roomFor(host, 'd'))
    expect(fourth.status).toBe(429)

    // Room B ages out at +36h+1ms while room C remains inside the window.
    clock += 12 * hour
    const fifth = await startHostRoom(backend, roomFor(host, 'd'))
    expect(fifth.status).toBe(200)
    expect(await data(fifth)).toMatchObject({ remainingToday: 0, session: { roomId: roomFor(host, 'd'), created: true, rejoined: false } })
    expect(backend.rows.filter((row) => row.created_by === host)).toHaveLength(4)
  })

  it('exempts ADMIN_PRIORITY_EMAILS hosts from the daily limit across email casing', async () => {
    const backend = createBackend({ user: { id: host, email: 'OWNER@example.test' } })
    for (const char of ['a', 'b', 'c', 'd']) {
      const response = await startHostRoom(backend, roomFor(host, char))
      expect(response.status).toBe(200)
      expect(await data(response)).toMatchObject({ unlimited: true, remainingToday: null, limit: LIVE_LECTURE_DAILY_LIMIT })
      expect((await endHostRoom(backend, roomFor(host, char))).status).toBe(200)
    }
    expect(backend.rows).toHaveLength(4)
    // Admins still keep a single active room at a time.
    expect((await startHostRoom(backend, roomFor(host, 'e'))).status).toBe(200)
    const conflict = await startHostRoom(backend, roomFor(host, 'f'))
    expect(conflict.status).toBe(409)
    expect(await data(conflict)).toMatchObject({ error: 'live_lecture_active_room_exists', activeRoomId: roomFor(host, 'e'), remainingToday: null, limit: LIVE_LECTURE_DAILY_LIMIT })
    await endHostRoom(backend, roomFor(host, 'e'))
    // Quota count queries are skipped entirely for admins.
    expect(backend.calls.some((call) => call.url.pathname === '/rest/v1/live_lecture_sessions' && call.url.searchParams.has('created_at'))).toBe(false)
  })

  it('never charges a credit when a host rejoins an existing room_id, even after reaching the limit', async () => {
    const backend = createBackend({ user: { id: host, email: hostEmail } })
    expect((await startHostRoom(backend, roomFor(host, 'a'))).status).toBe(200)
    const activeRejoin = await startHostRoom(backend, roomFor(host, 'a'))
    expect(activeRejoin.status).toBe(200)
    expect(await data(activeRejoin)).toMatchObject({
      remainingToday: 1, limit: LIVE_LECTURE_DAILY_LIMIT,
      session: { roomId: roomFor(host, 'a'), created: false, rejoined: true },
    })
    expect(backend.rows).toHaveLength(1)

    await endHostRoom(backend, roomFor(host, 'a'))
    const reactivated = await startHostRoom(backend, roomFor(host, 'a'))
    expect(reactivated.status).toBe(200)
    expect(await data(reactivated)).toMatchObject({
      remainingToday: 1,
      session: { roomId: roomFor(host, 'a'), created: false, rejoined: true },
    })
    expect(backend.rows).toHaveLength(1)
    expect(backend.rows[0]?.status).toBe('active')

    await endHostRoom(backend, roomFor(host, 'a'))
    expect((await startHostRoom(backend, roomFor(host, 'b'))).status).toBe(200)
    expect(backend.rows).toHaveLength(2)
    await endHostRoom(backend, roomFor(host, 'b'))

    // Both credits are used, yet rejoining an existing room still succeeds without incrementing.
    const rejoinAtLimit = await startHostRoom(backend, roomFor(host, 'a'))
    expect(rejoinAtLimit.status).toBe(200)
    expect(await data(rejoinAtLimit)).toMatchObject({
      remainingToday: 0,
      session: { roomId: roomFor(host, 'a'), created: false, rejoined: true },
    })
    expect(backend.rows).toHaveLength(2)
    // A third distinct room is still blocked for the same host.
    expect((await startHostRoom(backend, roomFor(host, 'c'))).status).toBe(409) // active room A now exists
  })

  it('keeps one active room per host, offers the existing active room, and ends rooms only for their owner', async () => {
    const backend = createBackend({ user: { id: host, email: hostEmail } })
    expect((await startHostRoom(backend, roomFor(host, 'a'))).status).toBe(200)
    const conflict = await startHostRoom(backend, roomFor(host, 'b'))
    expect(conflict.status).toBe(409)
    expect(await data(conflict)).toEqual({
      error: 'live_lecture_active_room_exists',
      message: LIVE_LECTURE_ACTIVE_ROOM_MESSAGE.en,
      activeRoomId: roomFor(host, 'a'),
      remainingToday: 1,
      limit: LIVE_LECTURE_DAILY_LIMIT,
    })
    const arabicConflict = await startHostRoom(backend, roomFor(host, 'b'), { language: 'ar' })
    expect(arabicConflict.status).toBe(409)
    const arabicBody = await data(arabicConflict)
    expect(arabicBody.message).toBe(LIVE_LECTURE_ACTIVE_ROOM_MESSAGE.ar)
    expect(String(arabicBody.message)).toContain('أعد الانضمام')
    expect(backend.rows).toHaveLength(1)

    // Once an active room exists, rejoining a different ended room offers the active room too.
    await endHostRoom(backend, roomFor(host, 'a'), { displayName: undefined })
    expect((await startHostRoom(backend, roomFor(host, 'a'))).status).toBe(200)
    backend.rows.push({
      id: 'ended-old', room_id: roomFor(host, 'c'), created_by: host, host_email: hostEmail, status: 'ended',
      created_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(), ended_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(), updated_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    })
    const oldRoom = await startHostRoom(backend, roomFor(host, 'c'))
    expect(oldRoom.status).toBe(409)
    expect((await data(oldRoom)).activeRoomId).toBe(roomFor(host, 'a'))

    const viewerEnd = await handleJitsiTokenRequest(request({ roomId: roomFor(host, 'a'), role: 'viewer', action: 'end', displayName: 'Guest' }), env, backend.fetcher)
    expect(viewerEnd.status).toBe(400)
    // Wrong user id fails authentication because the user does not own the prefix UUID.
    const otherBackend = createBackend({ user: { id: otherHost, email: 'other@example.test' } })
    expect((await endHostRoom(otherBackend, roomFor(host, 'a'))).status).toBe(401)
    const ended = await endHostRoom(backend, roomFor(host, 'a'), { displayName: undefined })
    expect(ended.status).toBe(200)
    const endedBody = await data(ended)
    expect(endedBody).toMatchObject({ ended: true, remainingToday: 1, limit: LIVE_LECTURE_DAILY_LIMIT, unlimited: false })
    const row = backend.rows.find((item) => item.room_id === roomFor(host, 'a'))
    expect(row?.status).toBe('ended')
    expect(row?.ended_at).toBeTruthy()
    // With the active room ended, a new room is allowed and consumes the second credit.
    const next = await startHostRoom(backend, roomFor(host, 'b'))
    expect(next.status).toBe(200)
    expect(await data(next)).toMatchObject({ remainingToday: 0, session: { roomId: roomFor(host, 'b'), created: true, rejoined: false } })
  })

  it('reports host quota and active room via the status action without consuming a credit', async () => {
    const backend = createBackend({ user: { id: host, email: hostEmail } })
    expect((await startHostRoom(backend, roomFor(host, 'a'))).status).toBe(200)
    const status = await handleJitsiTokenRequest(request({ role: 'host', action: 'status', language: 'ar' }, 'Bearer access-token'), env, backend.fetcher)
    expect(status.status).toBe(200)
    expect(await data(status)).toEqual({
      limit: LIVE_LECTURE_DAILY_LIMIT,
      remainingToday: 1,
      unlimited: false,
      activeRoomId: roomFor(host, 'a'),
    })
    expect(backend.rows).toHaveLength(1)
  })

  it('fails closed without minting host tokens when the store or service key is unavailable', async () => {
    const noServiceKey = await handleJitsiTokenRequest(
      request({ roomId, role: 'host', displayName: 'Coach' }, 'Bearer access-token'),
      { ...env, SUPABASE_SERVICE_ROLE_KEY: '' },
      createBackend({ user: { id: host, email: hostEmail } }).fetcher,
    )
    expect(noServiceKey.status).toBe(503)
    expect(await data(noServiceKey)).toEqual({ error: 'live_lecture_not_configured' })

    for (const failOn of ['GET', 'POST'] as const) {
      const backend = createBackend({ user: { id: host, email: hostEmail }, failOn })
      const response = await startHostRoom(backend, roomId)
      expect(response.status).toBe(502)
      const body = await data(response)
      expect(body).toEqual({ error: 'live_lecture_store_unavailable' })
      expect(body).not.toHaveProperty('token')
      if (failOn === 'GET') expect(backend.rows).toHaveLength(0)
    }
    const authThrow = vi.fn(async () => { throw new Error('auth offline') })
    const unavailable = await handleJitsiTokenRequest(request({ roomId, role: 'host', displayName: 'Coach' }, 'Bearer access-token'), env, authThrow)
    expect(unavailable.status).toBe(503)
    expect(await data(unavailable)).toEqual({ error: 'host_auth_unavailable' })
  })

  it('falls back to a server UUID when a guest ID is missing or invalid', async () => {
    for (const viewerId of [undefined, 'not-a-uuid']) {
      const response = await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: 'Guest', ...(viewerId ? { viewerId } : {}) }), env)
      const claims = decode((await data(response)).token as string)
      const user = (claims.context as { user: { id: string; moderator: boolean } }).user
      expect(user.id).toMatch(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i)
      expect(user.moderator).toBe(false)
    }
  })

  it('rejects malformed input, cross-origin requests, and unconfigured production', async () => {
    expect((await handleJitsiTokenRequest(request({ roomId, role: 'owner', displayName: 'x' }), env)).status).toBe(400)
    expect((await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: 'x', secret: 'oops' }), env)).status).toBe(400)
    const badOrigin = new Request('https://app.example.test/api/jitsi-token', { method: 'POST', headers: { origin: 'https://evil.test', 'content-type': 'application/json' }, body: JSON.stringify({ roomId, role: 'viewer', displayName: 'x' }) })
    expect((await handleJitsiTokenRequest(badOrigin, env)).status).toBe(403)
    expect((await handleJitsiTokenRequest(request({ roomId, role: 'viewer', displayName: 'x' }), { ...env, JITSI_JWT_SECRET: '' })).status).toBe(503)
  })
})

describe('Jitsi IFrame configuration and events', () => {
  it('reuses a browser-stored viewer ID across joins and refreshes', () => {
    const values = new Map<string, string>()
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
    const first = getOrCreateViewerId(storage)
    expect(values.get(JITSI_VIEWER_ID_KEY)).toBe(first)
    expect(getOrCreateViewerId(storage)).toBe(first)
    expect(first).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i)
  })

  it('keeps an in-memory viewer ID when browser storage is unavailable', () => {
    const unavailable = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    const first = getOrCreateViewerId(unavailable)
    expect(getOrCreateViewerId(unavailable)).toBe(first)
  })

  it('deduplicates and loads the external API script once', async () => {
    const previousWindow = globalThis.window
    let appended = 0
    let listener: (() => void) | undefined
    const script = {
      dataset: {} as Record<string, string>,
      addEventListener: vi.fn((event: string, callback: () => void) => { if (event === 'load') listener = callback }),
      removeEventListener: vi.fn(), remove: vi.fn(),
    }
    const doc = {
      querySelectorAll: () => [], createElement: () => script,
      head: { append: () => { appended += 1; Object.defineProperty(globalThis, 'window', { value: { JitsiMeetExternalAPI: class {} }, configurable: true, writable: true }); listener?.() } },
      documentElement: { append: vi.fn() },
    } as unknown as Document
    try {
      Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true })
      const first = loadJitsiExternalApi('https://meet.example.test/external_api.js', doc)
      const second = loadJitsiExternalApi('https://meet.example.test/external_api.js', doc)
      await expect(first).resolves.toBe(globalThis.window.JitsiMeetExternalAPI)
      await expect(second).resolves.toBe(globalThis.window.JitsiMeetExternalAPI)
      expect(appended).toBe(1)
    } finally { Object.defineProperty(globalThis, 'window', { value: previousWindow, configurable: true, writable: true }) }
  })

  it('starts muted and removes event listeners exactly once', () => {
    const node = {} as HTMLElement
    const options = createJitsiOptions({ roomName: 'room', parentNode: node, token: 'jwt', displayName: 'Coach', language: 'ar', onload: vi.fn() })
    expect(options.configOverwrite.startWithAudioMuted).toBe(true)
    expect(options.configOverwrite.startWithVideoMuted).toBe(true)
    expect(options.lang).toBe('ar')
    expect(options.width).toBe('100%')
    expect(options.height).toBe('100%')
    expect(options.configOverwrite.toolbarButtons).toEqual(JITSI_TOOLBAR_BUTTONS)
    expect(options.configOverwrite.toolbarButtons).not.toContain('chat')
    expect(options.configOverwrite.toolbarButtons).not.toContain('tileview')
    expect(options.configOverwrite.enableAutomaticReconnect).toBe(true)
    expect(options.configOverwrite.prejoinConfig.enabled).toBe(false)
    expect(options.configOverwrite.disableTileView).toBe(true)
    expect(options.configOverwrite.tileView.disabled).toBe(true)
    expect(options.configOverwrite.filmstrip).toEqual(JITSI_FILMSTRIP_CONFIG)
    expect(options.configOverwrite.filmstrip.disableStageFilmstrip).toBe(true)
    expect(options.interfaceConfigOverwrite.SHOW_JITSI_WATERMARK).toBe(false)
    expect(options.interfaceConfigOverwrite.SHOW_CHROME_EXTENSION_BANNER).toBe(false)
    expect(options.interfaceConfigOverwrite.filmStripOnly).toBe(false)
    expect(options.interfaceConfigOverwrite.AUTO_PIN_LATEST_SCREEN_SHARE).toBe('remote-only')
    const listeners = new Map<string, (payload?: JitsiEvent) => void>()
    const on = vi.fn((event: string, handler: (payload?: JitsiEvent) => void) => listeners.set(event, handler))
    const off = vi.fn((event: string) => listeners.delete(event))
    const api = { on, off, executeCommand: vi.fn(), dispose: vi.fn() } as unknown as JitsiApi
    const handler = vi.fn()
    const cleanup = bindJitsiEvents(api, handler)
    const registered = on.mock.calls.length
    listeners.get('videoConferenceJoined')?.({})
    expect(handler).toHaveBeenCalledWith('videoConferenceJoined', {})
    cleanup(); cleanup()
    expect(off).toHaveBeenCalledTimes(registered) // all documented handlers are removed once
    expect(JITSI_EVENTS).toContain('contentSharingParticipantsChanged')
    expect(JITSI_EVENTS).toContain('screenSharingStatusChanged')
  })

  it('builds a reversible filmstrip overwrite for Focus and screen-share suppression', () => {
    expect(filmstripOverwriteConfig(true)).toEqual({ filmstrip: { ...JITSI_FILMSTRIP_CONFIG, disabled: true } })
    expect(filmstripOverwriteConfig(false)).toEqual({ filmstrip: { ...JITSI_FILMSTRIP_CONFIG, disabled: false } })
    expect(filmstripOverwriteConfig(true).filmstrip.disableStageFilmstrip).toBe(true)
    expect(filmstripOverwriteConfig(false).filmstrip.disabled).toBe(false)
  })
})

describe('Jitsi public domain and fallback URL helpers', () => {
  it('defaults to meet.jit.si and accepts a VITE_JITSI_DOMAIN override', () => {
    expect(DEFAULT_JITSI_DOMAIN).toBe('meet.jit.si')
    expect(resolveJitsiDomain({})).toBe('meet.jit.si')
    expect(resolveJitsiDomain({ VITE_JITSI_DOMAIN: 'jitsi.school.example' })).toBe('jitsi.school.example')
    expect(resolveJitsiDomain({ VITE_JITSI_DEV_DOMAIN: 'legacy.example' })).toBe('legacy.example')
    expect(resolveJitsiDomain({ VITE_JITSI_DOMAIN: 'https://Jitsi.Example.org/path' })).toBe('jitsi.example.org')
    expect(resolveJitsiDomain({ VITE_JITSI_DOMAIN: 'javascript:alert(1)' })).toBe('meet.jit.si')
  })

  it('builds public room config for the default and a custom Jitsi domain', () => {
    const suffix = 'a'.repeat(32)
    const room = publicJitsiConfig(roomId)
    expect(room).toMatchObject({
      provider: 'public',
      domain: 'meet.jit.si',
      externalApiUrl: 'https://meet.jit.si/external_api.js',
      roomName: `tactical-genius-${suffix}`,
      publicMode: true,
      endConferenceSupported: false,
    })
    expect(room.token).toBeUndefined()
    const custom = publicJitsiConfig(roomId, { VITE_JITSI_DOMAIN: 'meet.example.test' })
    expect(custom.domain).toBe('meet.example.test')
    expect(custom.externalApiUrl).toBe('https://meet.example.test/external_api.js')
    expect(jitsiRoomName(roomId)).toBe(`tactical-genius-${suffix}`)
  })

  it('generates matching Rejoin and Open in New Tab URLs for the same room id', () => {
    const suffix = 'a'.repeat(32)
    const config = { domain: 'meet.jit.si', roomName: `tactical-genius-${suffix}` }
    expect(jitsiRoomUrl(config)).toBe(`https://meet.jit.si/tactical-genius-${suffix}`)
    expect(jitsiRejoinUrl(config)).toBe(jitsiRoomUrl(config))
    expect(jitsiRoomUrl({ domain: '8x8.vc', roomName: 'app/tactical-genius-x' })).toBe('https://8x8.vc/app/tactical-genius-x')
  })
})
