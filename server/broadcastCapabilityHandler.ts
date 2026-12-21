interface Environment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SUPABASE_JWT_SECRET?: string
  APP_ORIGIN?: string
  VERCEL_URL?: string
}

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const lectureId = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-f0-9]{32}$/i
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

const encode = (value: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
  .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')

async function signJwt(claims: Record<string, unknown>, secret: string): Promise<string> {
  const header = encode({ alg: 'HS256', typ: 'JWT' })
  const payload = encode(claims)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${payload}`))
  const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${header}.${payload}.${encodedSignature}`
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    if (Number(request.headers.get('content-length')) > 8192 || !request.body) return null
    const reader = request.body.getReader()
    const decoder = new TextDecoder()
    let text = ''
    let length = 0
    try {
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        length += chunk.value.byteLength
        if (length > 8192) { await reader.cancel(); return null }
        text += decoder.decode(chunk.value, { stream: true })
      }
    } finally { reader.releaseLock() }
    const value: unknown = JSON.parse(text + decoder.decode())
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch { return null }
}

export async function handleBroadcastCapabilityRequest(request: Request, env: Environment, fetcher: Fetcher = fetch): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      const expected = new URL(env.APP_ORIGIN || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : request.url)).origin
      if (origin !== expected) return json({ error: 'origin_not_allowed' }, 403)
    } catch { return json({ error: 'origin_not_allowed' }, 403) }
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_JWT_SECRET) return json({ error: 'broadcast_service_not_configured' }, 503)
  const body = await readBody(request)
  if (!body || typeof body.lectureId !== 'string' || !lectureId.test(body.lectureId) || !['host', 'viewer'].includes(String(body.role))) {
    return json({ error: 'invalid_request' }, 400)
  }
  const role = body.role as 'host' | 'viewer'
  let hostUserId: string | undefined
  if (role === 'host') {
    const authorization = request.headers.get('authorization')
    if (!authorization?.startsWith('Bearer ')) return json({ error: 'host_authentication_required' }, 401)
    let identity: Response
    try {
      identity = await fetcher(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
        headers: { apikey: env.SUPABASE_ANON_KEY, authorization },
        signal: AbortSignal.timeout(10_000), redirect: 'error', referrerPolicy: 'no-referrer',
      })
    } catch { return json({ error: 'host_authentication_unavailable' }, 503) }
    if (!identity.ok) return json({ error: 'host_authentication_required' }, 401)
    let user: { id?: unknown }
    try { user = await identity.json() as { id?: unknown } } catch { return json({ error: 'host_authentication_required' }, 401) }
    const ownerId = body.lectureId.split('.')[0]
    if (typeof user.id !== 'string' || !uuid.test(user.id) || user.id.toLowerCase() !== ownerId?.toLowerCase()) {
      return json({ error: 'host_authentication_required' }, 401)
    }
    hostUserId = user.id.toLowerCase()
  }
  const now = Math.floor(Date.now() / 1000)
  const token = await signJwt({
    iss: 'supabase', aud: 'authenticated', role: 'tg_live_lecture', sub: crypto.randomUUID(),
    ...(hostUserId ? { host_user_id: hostUserId } : {}),
    iat: now, exp: now + 600, room_id: body.lectureId, room_role: role, purpose: 'youtube_broadcast',
  }, env.SUPABASE_JWT_SECRET)
  return json({ token, expiresAt: now + 600 })
}
