/// <reference types="node" />
import { createHmac, createSign, randomUUID } from 'node:crypto'

export interface JitsiEnvironment {
  NODE_ENV?: string; APP_ORIGIN?: string; VERCEL_URL?: string
  SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string
  JITSI_PROVIDER?: string; JITSI_DOMAIN?: string; JITSI_EXTERNAL_API_URL?: string
  JITSI_JAAS_APP_ID?: string; JITSI_JAAS_KEY_ID?: string; JITSI_JAAS_PRIVATE_KEY?: string
  JITSI_JWT_APP_ID?: string; JITSI_JWT_SECRET?: string; JITSI_JWT_ISSUER?: string; JITSI_JWT_AUDIENCE?: string; JITSI_JWT_SUBJECT?: string; JITSI_JWT_ALGORITHM?: string; JITSI_END_CONFERENCE_SUPPORTED?: string
}
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
const roomPattern = /^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([a-f0-9]{32})$/
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const guestUuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
const b64 = (value: string | Buffer) => Buffer.from(value).toString('base64url')
const TOKEN_LIFETIME_SECONDS = 300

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
  if (Object.keys(body).some((key) => !['roomId', 'role', 'displayName', 'viewerId'].includes(key)) || typeof body.roomId !== 'string' || !roomPattern.test(body.roomId) || !['host', 'viewer'].includes(String(body.role))) return json({ error: 'invalid_request' }, 400)
  const match = roomPattern.exec(body.roomId)!
  const role = body.role as 'host' | 'viewer'
  const name = sanitizeName(body.displayName)
  if (!name || Array.from(name).length > 40) return json({ error: 'invalid_request' }, 400)

  const provider = env.JITSI_PROVIDER?.toLowerCase()
  const domain = env.JITSI_DOMAIN?.trim()
  const script = env.JITSI_EXTERNAL_API_URL?.trim()
  const apiUrl = script ? safeScriptUrl(script) : null
  const expectedApiHost = provider === 'jaas' ? '8x8.vc' : domain?.toLowerCase()
  if (!domain || !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(domain) || !script || !apiUrl || apiUrl.hostname.toLowerCase() !== expectedApiHost || provider === 'public' || !['jaas', 'self-hosted'].includes(provider ?? '')) return json({ error: 'jitsi_not_configured' }, 503)

  let verifiedHostId: string | null = null
  if (role === 'host') {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: 'jitsi_not_configured' }, 503)
    const authorization = request.headers.get('authorization')
    if (!authorization || !/^Bearer [^\s]+$/.test(authorization)) return json({ error: 'host_auth_required' }, 401)
    try {
      const response = await fetcher(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization }, redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000) })
      if (!response.ok) return json({ error: 'host_auth_required' }, 401)
      const user = await response.json() as { id?: unknown }
      if (typeof user.id !== 'string' || !uuidPattern.test(user.id) || user.id !== match[1]) return json({ error: 'host_auth_required' }, 401)
      verifiedHostId = user.id
    } catch { return json({ error: 'host_auth_unavailable' }, 503) }
  }

  const now = Math.floor(Date.now() / 1000)
  const jitsiRoom = `tactical-genius-${match[2]}`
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
  return json({ provider, domain, externalApiUrl: script, roomName: provider === 'jaas' ? `${env.JITSI_JAAS_APP_ID}/${jitsiRoom}` : jitsiRoom, token, expiresAt: now + TOKEN_LIFETIME_SECONDS, publicMode: false, endConferenceSupported: env.JITSI_END_CONFERENCE_SUPPORTED === 'true' })
}
