/// <reference types="node" />
import { createHmac, createSign, randomUUID } from 'node:crypto'

export interface JitsiEnvironment {
  NODE_ENV?: string; APP_ORIGIN?: string; VERCEL_URL?: string
  SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SUPABASE_SERVICE_ROLE_KEY?: string
  ADMIN_PRIORITY_EMAILS?: string
  JITSI_PROVIDER?: string; JITSI_DOMAIN?: string; JITSI_EXTERNAL_API_URL?: string
  JITSI_JAAS_APP_ID?: string; JITSI_JAAS_KEY_ID?: string; JITSI_JAAS_PRIVATE_KEY?: string
  JITSI_JWT_APP_ID?: string; JITSI_JWT_SECRET?: string; JITSI_JWT_ISSUER?: string; JITSI_JWT_AUDIENCE?: string; JITSI_JWT_SUBJECT?: string; JITSI_JWT_ALGORITHM?: string; JITSI_END_CONFERENCE_SUPPORTED?: string
}
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
type Language = 'en' | 'ar'
type LiveLectureAction = 'start' | 'end' | 'status'
interface LiveLectureRow { roomId: string; createdBy: string; status: 'active' | 'ended' }
interface HostSession { roomId: string; created: boolean; rejoined: boolean }
interface LiveLectureStore { baseUrl: string; headers: Record<string, string>; fetcher: Fetcher }

const roomPattern = /^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([a-f0-9]{32})$/
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const guestUuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
const b64 = (value: string | Buffer) => Buffer.from(value).toString('base64url')
const TOKEN_LIFETIME_SECONDS = 300

/** Rolling daily allowance of newly created Live Lecture rooms per host email. */
export const LIVE_LECTURE_DAILY_LIMIT = 2
export const LIVE_LECTURE_WINDOW_MS = 24 * 60 * 60 * 1000

export const LIVE_LECTURE_DAILY_LIMIT_MESSAGE: Record<Language, string> = {
  en: 'Live Lecture daily limit reached (2 new lectures per 24 hours). You can still rejoin an existing room, or start a new lecture after 24 hours.',
  ar: 'وصلت إلى الحد اليومي للمحاضرات المباشرة (محاضرتان جديدتان كل 24 ساعة). يمكنك إعادة الانضمام إلى غرفة موجودة، أو بدء محاضرة جديدة بعد 24 ساعة.',
}

export const LIVE_LECTURE_ACTIVE_ROOM_MESSAGE: Record<Language, string> = {
  en: 'You already have an active live lecture. Rejoin your existing room instead.',
  ar: 'لديك محاضرة مباشرة نشطة بالفعل. أعد الانضمام إلى غرفتك الحالية بدلاً من ذلك.',
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const adminPriorityEmails = (env: JitsiEnvironment): Set<string> => new Set((env.ADMIN_PRIORITY_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))

function safeScriptUrl(value: string): URL | null {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url : null } catch { return null }
}
function sanitizeName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return Array.from(value).filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127 && char !== '<' && char !== '>').join('').replace(/\s+/g, ' ').trim().slice(0, 40)
}
function signJwt(claims: Record<string, unknown>, algorithm: 'HS256' | 'RS256', key: string, kid?: string): string {
  const header = b64(JSON.stringify({ alg: algorithm, typ: 'JWT', ...(kid ? { kid } : {}) }))
  const payload = b64(JSON.stringify(claims))
  const input = `${header}.${payload}`
  let signature: Buffer
  if (algorithm === 'HS256') signature = createHmac('sha256', key).update(input).digest()
  else { const signer = createSign('RSA-SHA256'); signer.update(input); signer.end(); signature = signer.sign(key) }
  return `${input}.${b64(signature)}`
}

function parseSessionRow(value: unknown): LiveLectureRow | null {
  if (!isRecord(value) || typeof value.room_id !== 'string' || !roomPattern.test(value.room_id) || typeof value.created_by !== 'string' || !uuidPattern.test(value.created_by)) return null
  return { roomId: value.room_id, createdBy: value.created_by, status: value.status === 'active' ? 'active' : 'ended' }
}

async function readRows(response: Response): Promise<unknown[]> {
  const body: unknown = await response.json()
  if (!Array.isArray(body)) throw new Error('Expected an array response from the live lecture store.')
  return body
}

async function findActiveSession(store: LiveLectureStore, hostId: string): Promise<LiveLectureRow | null> {
  const response = await store.fetcher(
    `${store.baseUrl}/rest/v1/live_lecture_sessions?select=room_id,created_by,status&created_by=eq.${encodeURIComponent(hostId)}&status=eq.active&limit=1`,
    { headers: store.headers, cache: 'no-store' },
  )
  if (!response.ok) throw new Error('Live lecture store lookup failed.')
  const rows = await readRows(response)
  return rows.map(parseSessionRow).find((row): row is LiveLectureRow => row !== null) ?? null
}

async function countRecentSessions(store: LiveLectureStore, hostId: string, hostEmail: string, windowStart: string): Promise<number> {
  const filter = hostEmail ? `host_email=eq.${encodeURIComponent(hostEmail)}` : `created_by=eq.${encodeURIComponent(hostId)}`
  const response = await store.fetcher(
    `${store.baseUrl}/rest/v1/live_lecture_sessions?select=id&${filter}&created_at=gte.${encodeURIComponent(windowStart)}&limit=${LIVE_LECTURE_DAILY_LIMIT + 1}`,
    { headers: store.headers, cache: 'no-store' },
  )
  if (!response.ok) throw new Error('Live lecture store count failed.')
  return (await readRows(response)).length
}

const remainingAfter = (count: number | null, created = 0): number | null =>
  count === null ? null : Math.max(0, LIVE_LECTURE_DAILY_LIMIT - (count + created))

export async function handleJitsiTokenRequest(request: Request, env: JitsiEnvironment, fetcher: Fetcher = fetch): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'invalid_request' }, 405)
  const origin = request.headers.get('origin')
  if (!origin) return json({ error: 'invalid_request' }, 403)
  {
    try {
      const expected = env.APP_ORIGIN || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : new URL(request.url).origin)
      if (origin !== new URL(expected).origin) return json({ error: 'invalid_request' }, 403)
    } catch { return json({ error: 'invalid_request' }, 403) }
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'invalid_request' }, 415)
  let body: Record<string, unknown>
  try {
    if (Number(request.headers.get('content-length')) > 4096 || !request.body) return json({ error: 'invalid_request' }, 413)
    const reader = request.body.getReader(), decoder = new TextDecoder()
    let text = '', size = 0
    try {
      for (;;) {
        const part = await reader.read()
        if (part.done) break
        size += part.value.byteLength
        if (size > 4096) { await reader.cancel(); return json({ error: 'invalid_request' }, 413) }
        text += decoder.decode(part.value, { stream: true })
      }
    } finally { reader.releaseLock() }
    const value: unknown = JSON.parse(text + decoder.decode())
    if (!value || typeof value !== 'object' || Array.isArray(value)) return json({ error: 'invalid_request' }, 400)
    body = value as Record<string, unknown>
  } catch { return json({ error: 'invalid_request' }, 400) }

  if (Object.keys(body).some((key) => !['roomId', 'role', 'displayName', 'viewerId', 'action', 'language'].includes(key))) return json({ error: 'invalid_request' }, 400)
  if (!['host', 'viewer'].includes(String(body.role))) return json({ error: 'invalid_request' }, 400)
  const rawAction = body.action ?? 'start'
  if (rawAction !== 'start' && rawAction !== 'end' && rawAction !== 'status') return json({ error: 'invalid_request' }, 400)
  const action = rawAction as LiveLectureAction
  const role = body.role as 'host' | 'viewer'
  if (action !== 'start' && role !== 'host') return json({ error: 'invalid_request' }, 400)
  if (body.language !== undefined && body.language !== 'en' && body.language !== 'ar') return json({ error: 'invalid_request' }, 400)
  const language: Language = body.language === 'ar' ? 'ar' : 'en'

  const match = action === 'status' ? null : typeof body.roomId === 'string' ? roomPattern.exec(body.roomId) : null
  if (action !== 'status' && !match) return json({ error: 'invalid_request' }, 400)
  if (action === 'status' && body.roomId !== undefined && (typeof body.roomId !== 'string' || !roomPattern.test(body.roomId))) return json({ error: 'invalid_request' }, 400)
  const name = action === 'status' ? '' : sanitizeName(body.displayName)
  if (action === 'start' && (!name || Array.from(name).length > 40)) return json({ error: 'invalid_request' }, 400)

  const provider = env.JITSI_PROVIDER?.toLowerCase()
  const domain = env.JITSI_DOMAIN?.trim()
  const script = env.JITSI_EXTERNAL_API_URL?.trim()
  const apiUrl = script ? safeScriptUrl(script) : null
  const expectedApiHost = provider === 'jaas' ? '8x8.vc' : domain?.toLowerCase()
  if (!domain || !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(domain) || !script || !apiUrl || apiUrl.hostname.toLowerCase() !== expectedApiHost || provider === 'public' || !['jaas', 'self-hosted'].includes(provider ?? '')) return json({ error: 'jitsi_not_configured' }, 503)

  let verifiedHostId: string | null = null
  let hostEmail = ''
  if (role === 'host') {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: 'jitsi_not_configured' }, 503)
    const authorization = request.headers.get('authorization')
    if (!authorization || !/^Bearer [^\s]+$/.test(authorization)) return json({ error: 'host_auth_required' }, 401)
    try {
      const response = await fetcher(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization }, redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000) })
      if (!response.ok) return json({ error: 'host_auth_required' }, 401)
      const user = await response.json() as { id?: unknown; email?: unknown }
      if (typeof user.id !== 'string' || !uuidPattern.test(user.id) || (match && user.id !== match[1])) return json({ error: 'host_auth_required' }, 401)
      verifiedHostId = user.id
      hostEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : ''
    } catch { return json({ error: 'host_auth_unavailable' }, 503) }
  }

  const nowMs = Date.now()
  const now = Math.floor(nowMs / 1000)
  let hostSession: HostSession | null = null
  let hostRemaining: number | null = null
  let hostUnlimited = false

  if (role === 'host') {
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
    if (!serviceKey) return json({ error: 'live_lecture_not_configured' }, 503)
    const hostId = verifiedHostId!
    const isAdmin = Boolean(hostEmail && adminPriorityEmails(env).has(hostEmail))
    hostUnlimited = isAdmin
    const store: LiveLectureStore = {
      baseUrl: env.SUPABASE_URL!.replace(/\/$/, ''),
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
      fetcher,
    }
    const windowStart = new Date(nowMs - LIVE_LECTURE_WINDOW_MS).toISOString()
    const nowIso = new Date(nowMs).toISOString()
    try {
      if (action === 'status') {
        const [active, recent] = await Promise.all([
          findActiveSession(store, hostId),
          isAdmin ? Promise.resolve(null) : countRecentSessions(store, hostId, hostEmail, windowStart),
        ])
        return json({ limit: LIVE_LECTURE_DAILY_LIMIT, remainingToday: remainingAfter(recent), unlimited: isAdmin, activeRoomId: active?.roomId ?? null })
      }

      if (action === 'end') {
        const roomId = body.roomId as string
        const response = await fetcher(
          `${store.baseUrl}/rest/v1/live_lecture_sessions?room_id=eq.${encodeURIComponent(roomId)}&created_by=eq.${encodeURIComponent(hostId)}&status=eq.active`,
          {
            method: 'PATCH',
            headers: { ...store.headers, 'content-type': 'application/json', prefer: 'return=representation' },
            body: JSON.stringify({ status: 'ended', ended_at: nowIso, updated_at: nowIso }),
          },
        )
        if (!response.ok) throw new Error('Live lecture store end failed.')
        const recent = isAdmin ? null : await countRecentSessions(store, hostId, hostEmail, windowStart)
        return json({ ended: true, limit: LIVE_LECTURE_DAILY_LIMIT, remainingToday: remainingAfter(recent), unlimited: isAdmin })
      }

      const roomId = body.roomId as string
      const existingResponse = await fetcher(
        `${store.baseUrl}/rest/v1/live_lecture_sessions?select=room_id,created_by,status&room_id=eq.${encodeURIComponent(roomId)}&limit=1`,
        { headers: store.headers, cache: 'no-store' },
      )
      if (!existingResponse.ok) throw new Error('Live lecture store lookup failed.')
      const existingRows = await readRows(existingResponse)
      const existing = existingRows.map(parseSessionRow).find((row): row is LiveLectureRow => row !== null) ?? null
      if (existing && existing.createdBy !== hostId) return json({ error: 'host_auth_required' }, 401)

      if (existing) {
        // Rejoining an existing room_id never consumes a daily creation credit.
        if (existing.status !== 'active') {
          const active = await findActiveSession(store, hostId)
          if (active && active.roomId !== roomId) {
            const recent = isAdmin ? null : await countRecentSessions(store, hostId, hostEmail, windowStart)
            return json({
              error: 'live_lecture_active_room_exists',
              message: LIVE_LECTURE_ACTIVE_ROOM_MESSAGE[language],
              activeRoomId: active.roomId,
              remainingToday: remainingAfter(recent),
              limit: LIVE_LECTURE_DAILY_LIMIT,
            }, 409)
          }
          const reactivate = await fetcher(
            `${store.baseUrl}/rest/v1/live_lecture_sessions?room_id=eq.${encodeURIComponent(roomId)}&created_by=eq.${encodeURIComponent(hostId)}`,
            {
              method: 'PATCH',
              headers: { ...store.headers, 'content-type': 'application/json', prefer: 'return=representation' },
              body: JSON.stringify({ status: 'active', ended_at: null, updated_at: nowIso }),
            },
          )
          if (!reactivate.ok) throw new Error('Live lecture store reactivate failed.')
        }
        const recent = isAdmin ? null : await countRecentSessions(store, hostId, hostEmail, windowStart)
        hostRemaining = remainingAfter(recent)
        hostSession = { roomId, created: false, rejoined: true }
      } else {
        const [active, recent] = await Promise.all([
          findActiveSession(store, hostId),
          isAdmin ? Promise.resolve(null) : countRecentSessions(store, hostId, hostEmail, windowStart),
        ])
        if (active) {
          return json({
            error: 'live_lecture_active_room_exists',
            message: LIVE_LECTURE_ACTIVE_ROOM_MESSAGE[language],
            activeRoomId: active.roomId,
            remainingToday: remainingAfter(recent),
            limit: LIVE_LECTURE_DAILY_LIMIT,
          }, 409)
        }
        if (recent !== null && recent >= LIVE_LECTURE_DAILY_LIMIT) {
          return json({
            error: 'live_lecture_daily_limit_reached',
            message: LIVE_LECTURE_DAILY_LIMIT_MESSAGE[language],
            remainingToday: 0,
            limit: LIVE_LECTURE_DAILY_LIMIT,
          }, 429)
        }
        const insertResponse = await fetcher(`${store.baseUrl}/rest/v1/live_lecture_sessions`, {
          method: 'POST',
          headers: { ...store.headers, 'content-type': 'application/json', prefer: 'return=representation' },
          body: JSON.stringify({ room_id: roomId, created_by: hostId, host_email: hostEmail || null, status: 'active' }),
        })
        if (!insertResponse.ok) {
          if (insertResponse.status === 409) {
            const activeAfterConflict = await findActiveSession(store, hostId)
            if (activeAfterConflict) {
              return json({
                error: 'live_lecture_active_room_exists',
                message: LIVE_LECTURE_ACTIVE_ROOM_MESSAGE[language],
                activeRoomId: activeAfterConflict.roomId,
                remainingToday: remainingAfter(recent),
                limit: LIVE_LECTURE_DAILY_LIMIT,
              }, 409)
            }
          }
          throw new Error('Live lecture store insert failed.')
        }
        hostRemaining = remainingAfter(recent, 1)
        hostSession = { roomId, created: true, rejoined: false }
      }
    } catch {
      return json({ error: 'live_lecture_store_unavailable' }, 502)
    }
  }

  const jitsiRoom = `tactical-genius-${match![2]}`
  const participantId = role === 'host'
    ? verifiedHostId!
    : typeof body.viewerId === 'string' && guestUuidPattern.test(body.viewerId) ? body.viewerId.toLowerCase() : randomUUID()
  const moderator = role === 'host'
  const context = { user: { id: participantId, name, moderator }, features: { livestreaming: false, recording: false, transcription: false, 'outbound-call': false } }
  let token: string
  try {
    if (provider === 'jaas') {
      if (!env.JITSI_JAAS_APP_ID || !env.JITSI_JAAS_KEY_ID || !env.JITSI_JAAS_PRIVATE_KEY) return json({ error: 'jitsi_not_configured' }, 503)
      token = signJwt({ iss: 'chat', aud: 'jitsi', sub: env.JITSI_JAAS_APP_ID, room: jitsiRoom, iat: now, nbf: now - 5, exp: now + TOKEN_LIFETIME_SECONDS, context }, 'RS256', env.JITSI_JAAS_PRIVATE_KEY, env.JITSI_JAAS_KEY_ID)
    } else {
      const algorithm = env.JITSI_JWT_ALGORITHM || 'HS256'
      if (!env.JITSI_JWT_APP_ID || !env.JITSI_JWT_SECRET || !env.JITSI_JWT_ISSUER || !env.JITSI_JWT_AUDIENCE || !env.JITSI_JWT_SUBJECT || !['HS256', 'RS256'].includes(algorithm)) return json({ error: 'jitsi_not_configured' }, 503)
      token = signJwt({ iss: env.JITSI_JWT_ISSUER, aud: env.JITSI_JWT_AUDIENCE, sub: env.JITSI_JWT_SUBJECT, room: jitsiRoom, iat: now, nbf: now - 5, exp: now + TOKEN_LIFETIME_SECONDS, context }, algorithm as 'HS256' | 'RS256', env.JITSI_JWT_SECRET)
    }
  } catch { return json({ error: 'jitsi_not_configured' }, 503) }
  return json({
    provider,
    domain,
    externalApiUrl: script,
    roomName: provider === 'jaas' ? `${env.JITSI_JAAS_APP_ID}/${jitsiRoom}` : jitsiRoom,
    token,
    expiresAt: now + TOKEN_LIFETIME_SECONDS,
    publicMode: false,
    endConferenceSupported: env.JITSI_END_CONFERENCE_SUPPORTED === 'true',
    remainingToday: role === 'host' ? hostRemaining : null,
    ...(role === 'host' ? { limit: LIVE_LECTURE_DAILY_LIMIT, unlimited: hostUnlimited, session: hostSession } : {}),
  })
}
