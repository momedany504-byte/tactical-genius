interface Environment { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SUPABASE_JWT_SECRET?: string; APP_ORIGIN?: string; VERCEL_URL?: string; LIVE_TURN_CREDENTIAL_URL?: string; LIVE_TURN_API_TOKEN?: string; LIVE_STUN_URLS?: string }
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const roomId = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-f0-9]{32}$/
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const encode = (value: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')

async function signJwt(claims: Record<string, unknown>, secret: string): Promise<string> {
  const header = encode({ alg: 'HS256', typ: 'JWT' })
  const payload = encode(claims)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${payload}`))
  const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${header}.${payload}.${encodedSignature}`
}

async function previousSession(token: unknown, secret: string, room: string, role: string): Promise<{ sessionId: string; startedAt: number } | null> {
  if (typeof token !== 'string' || token.length > 4096) return null
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const decode = (part: string) => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const header = JSON.parse(new TextDecoder().decode(decode(parts[0]!))) as { alg?: unknown }
    if (header.alg !== 'HS256') return null
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    if (!await crypto.subtle.verify('HMAC', key, decode(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))) return null
    const claims = JSON.parse(new TextDecoder().decode(decode(parts[1]!))) as Record<string, unknown>
    if (claims.purpose !== 'live_lecture' || claims.room_id !== room || claims.room_role !== role
      || typeof claims.exp !== 'number' || claims.exp <= Date.now() / 1000
      || typeof claims.session_id !== 'string' || !uuid.test(claims.session_id)
      || typeof claims.started_at !== 'number') return null
    return { sessionId: claims.session_id, startedAt: claims.started_at }
  } catch { return null }
}

export async function handleLiveCapabilityRequest(request: Request, env: Environment, fetcher: Fetcher = fetch): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const origin = request.headers.get('origin')
  if (origin) {
    try { if (origin !== new URL(env.APP_ORIGIN || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : request.url)).origin) return json({ error: 'origin_not_allowed' }, 403) }
    catch { return json({ error: 'origin_not_allowed' }, 403) }
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_JWT_SECRET) return json({ error: 'live_service_not_configured' }, 503)
  let body: Record<string, unknown>
  try {
    if (Number(request.headers.get('content-length')) > 8192) return json({ error: 'request_too_large' }, 413)
    const reader = request.body?.getReader()
    if (!reader) return json({ error: 'invalid_request' }, 400)
    const decoder = new TextDecoder()
    let text = '', length = 0
    try {
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        length += chunk.value.byteLength
        if (length > 8192) { await reader.cancel(); return json({ error: 'request_too_large' }, 413) }
        text += decoder.decode(chunk.value, { stream: true })
      }
    } finally { reader.releaseLock() }
    const parsed: unknown = JSON.parse(text + decoder.decode())
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'invalid_request' }, 400)
    body = parsed as Record<string, unknown>
  } catch { return json({ error: 'invalid_request' }, 400) }
  if (typeof body.roomId !== 'string' || !roomId.test(body.roomId) || !['host', 'viewer'].includes(String(body.role))) return json({ error: 'invalid_request' }, 400)
  const role = body.role as 'host' | 'viewer'
  const prior = body.previousToken === undefined ? null : await previousSession(body.previousToken, env.SUPABASE_JWT_SECRET, body.roomId, role)
  if (body.previousToken !== undefined && !prior) return json({ error: 'invalid_previous_capability' }, 401)
  const sessionId = prior?.sessionId ?? crypto.randomUUID()
  const startedAt = prior?.startedAt ?? Date.now()
  let hostUserId: string | undefined
  if (role === 'host') {
    const authorization = request.headers.get('authorization')
    if (!authorization?.startsWith('Bearer ')) return json({ error: 'host_authentication_required' }, 401)
    let identity: Response
    try { identity = await fetcher(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization }, signal: AbortSignal.timeout(10_000), redirect: 'error', referrerPolicy: 'no-referrer' }) }
    catch { return json({ error: 'host_authentication_unavailable' }, 503) }
    if (!identity.ok) return json({ error: 'host_authentication_required' }, 401)
    let user: { id?: unknown }
    try { user = await identity.json() as { id?: unknown } } catch { return json({ error: 'host_authentication_required' }, 401) }
    if (typeof user.id !== 'string' || !uuid.test(user.id) || body.roomId.split('.')[0] !== user.id) return json({ error: 'host_authentication_required' }, 401)
    hostUserId = user.id
  }
  const now = Math.floor(Date.now() / 1000)
  const token = await signJwt({ iss: 'supabase', aud: 'authenticated', role: 'tg_live_lecture', sub: sessionId, host_user_id: hostUserId, iat: now, exp: now + 600, room_id: body.roomId, room_role: role, purpose: 'live_lecture', session_id: sessionId, started_at: startedAt }, env.SUPABASE_JWT_SECRET)
  let iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = []
  const stunUrls = (env.LIVE_STUN_URLS ?? '').split(',').map((url) => url.trim()).filter((url) => /^stuns?:[^\s@/]+$/i.test(url)).slice(0, 4)
  if (stunUrls.length) iceServers.push({ urls: stunUrls })
  if (env.LIVE_TURN_CREDENTIAL_URL && env.LIVE_TURN_API_TOKEN) {
    try {
      if (new URL(env.LIVE_TURN_CREDENTIAL_URL).protocol !== 'https:') throw new Error('HTTPS is required')
      const turnResponse = await fetcher(env.LIVE_TURN_CREDENTIAL_URL, { method: 'POST', headers: { authorization: `Bearer ${env.LIVE_TURN_API_TOKEN}` }, signal: AbortSignal.timeout(8000), redirect: 'error', referrerPolicy: 'no-referrer' })
      if (turnResponse.ok) {
        const turn = await turnResponse.json() as { iceServers?: unknown }
        if (Array.isArray(turn.iceServers)) iceServers.push(...turn.iceServers.filter((server): server is { urls: string | string[]; username?: string; credential?: string } => {
          if (!server || typeof server !== 'object' || !('urls' in server)) return false
          const entry = server as { urls?: unknown; username?: unknown; credential?: unknown }
          const urls = typeof entry.urls === 'string' ? [entry.urls] : entry.urls
          return Array.isArray(urls) && urls.length > 0 && urls.length <= 8 && urls.every((url) => typeof url === 'string' && /^(stun|stuns|turn|turns):[^\s@]+$/i.test(url)) && (entry.username === undefined || (typeof entry.username === 'string' && entry.username.length <= 512)) && (entry.credential === undefined || (typeof entry.credential === 'string' && entry.credential.length <= 1024))
        }).slice(0, 4))
      }
    } catch { /* Direct/local ICE remains available; never expose provider errors. */ }
  }
  return json({ token, expiresAt: now + 600, sessionId, startedAt, iceServers })
}
