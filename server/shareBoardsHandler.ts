/**
 * Server-verified Share Link API.
 *
 * POST `/api/share-boards` requires a valid Supabase session AND a server-read
 * active Pro entitlement (or priority admin). The service-role key writes the
 * validated, already-public snapshot; Free/Pack accounts are rejected here
 * regardless of what the client UI shows. GET is the public read path for the
 * standalone `/share/:id` page and never exposes `created_by`.
 */
import { randomBytes } from 'node:crypto'
import { adminPriorityEmails, verifyBearerIdentity } from './adminAuth.js'
import { deriveEntitlementSnapshot, readAccountEntitlement } from './accountEntitlements.js'
import { isValidSharedBoardPayload, MAX_SHARED_PAYLOAD_CHARS, validateSharedBoardPayload } from '../src/services/share/sharePayload.js'
import type { SharedBoardPayload } from '../src/services/share/sharePayload.js'

export interface ShareEnvironment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  ADMIN_PRIORITY_EMAILS?: string
  APP_ORIGIN?: string
}

const SHARE_ID = /^[A-Za-z0-9_-]{16,128}$/
const SHARE_TTL_DAYS = 30
const BODY_LIMIT = 1_800_000

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extraHeaders,
    },
  })
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function serviceHeaders(serviceKey: string, extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, ...extra }
}

/**
 * Supabase's newer publishable/secret keys are opaque API keys rather than
 * JWTs. They still authenticate through `apikey`; sending one as a Bearer
 * token is rejected by some deployments. Accept both forms for reads.
 */
function readHeaderVariants(key: string): Record<string, string>[] {
  return [
    { apikey: key, authorization: `Bearer ${key}` },
    { apikey: key },
  ]
}

/** Canonical share token parser shared by every read path. */
export function normalizeShareId(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function publicOrigin(request: Request, env: ShareEnvironment): string {
  try {
    if (env.APP_ORIGIN?.trim()) return new URL(env.APP_ORIGIN).origin
  } catch { /* fall through to the request origin */ }
  try { return new URL(request.url).origin } catch { return 'https://vercel.invalid' }
}

async function readBodyWithinLimit(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return new TextDecoder().decode(bytes)
}

type ResolvedCreate =
  | { ok: true; payload: SharedBoardPayload }
  | { ok: false; response: Response }

function parseCreateBody(text: string): ResolvedCreate {
  let body: unknown
  try { body = JSON.parse(text) } catch { return { ok: false, response: json({ error: 'invalid_json' }, 400) } }
  const candidate = isRecord(body) && 'payload' in body ? body.payload : body
  try {
    return { ok: true, payload: validateSharedBoardPayload(candidate) }
  } catch {
    return { ok: false, response: json({ error: 'invalid_share_payload' }, 400) }
  }
}

async function createShare(request: Request, env: ShareEnvironment, fetcher: typeof fetch): Promise<Response> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) return json({ error: 'share_not_configured' }, 503)
  const identity = await verifyBearerIdentity(request.headers.get('authorization'), env, fetcher)
  if (!identity.ok) {
    if (identity.reason === 'unavailable') return json({ error: 'authentication_unavailable' }, 502)
    if (identity.reason === 'not_configured') return json({ error: 'share_not_configured' }, 503)
    return json({ error: 'unauthorized' }, 401)
  }
  const isAdmin = Boolean(identity.identity.email) && adminPriorityEmails(env).has(identity.identity.email)
  let allowed = isAdmin
  if (!allowed) {
    const lookup = await readAccountEntitlement(env, identity.identity.userId, fetcher)
    allowed = deriveEntitlementSnapshot(lookup.row, {
      userId: identity.identity.userId,
      sessionId: identity.identity.sessionId,
    }).shareLinksAllowed
  }
  if (!allowed) return json({ error: 'pro_required' }, 403)

  const rawLength = Number(request.headers.get('content-length') ?? 0)
  if (rawLength > BODY_LIMIT) return json({ error: 'payload_too_large' }, 413)
  const rawBody = await readBodyWithinLimit(request, BODY_LIMIT)
  if (rawBody === null) return json({ error: 'payload_too_large' }, 413)
  const parsed = parseCreateBody(rawBody)
  if (!parsed.ok) return parsed.response
  if (JSON.stringify(parsed.payload).length > MAX_SHARED_PAYLOAD_CHARS) return json({ error: 'payload_too_large' }, 413)

  const id = randomBytes(18).toString('base64url')
  const expiresAt = new Date(Date.now() + SHARE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString()
  let insertResponse: Response
  try {
    insertResponse = await fetcher(`${baseUrl}/rest/v1/shared_boards`, {
      method: 'POST',
      headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', prefer: 'return=minimal' }),
      body: JSON.stringify({ id, payload: parsed.payload, created_by: identity.identity.userId, expires_at: expiresAt }),
      cache: 'no-store',
    })
  } catch { return json({ error: 'share_unavailable' }, 502) }
  if (!insertResponse.ok) return json({ error: 'share_unavailable' }, 502)
  const origin = publicOrigin(request, env)
  return json({ id, url: `${origin}/share/${id}`, expiresAt }, 201)
}

async function readShare(request: Request, env: ShareEnvironment, fetcher: typeof fetch): Promise<Response> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  const anonKey = env.SUPABASE_ANON_KEY?.trim()
  // The public GET path does not depend on a service role: the migration
  // grants anon SELECT through the unexpired-row RLS policy. Requiring the
  // service key here only added another way for a valid token to fail.
  if (!baseUrl || (!serviceKey && !anonKey)) return json({ error: 'share_not_configured' }, 503)
  const id = normalizeShareId(new URL(request.url).searchParams.get('id'))
  if (!SHARE_ID.test(id)) return json({ error: 'invalid_share_id' }, 400)
  // POST needs the service role so it can bypass RLS after server-side Pro
  // verification. GET is deliberately public: the shared_board_select_public
  // policy already limits anon reads to unexpired rows. Trying the service role
  // first keeps private/pre-migration setups working, then falls back to the
  // public client so a missing/mis-scoped server secret cannot turn an existing
  // public share into a false `not_found`.
  const keys = [...new Set([serviceKey, anonKey].filter((key): key is string => Boolean(key)))]
  if (!keys.length) return json({ error: 'share_not_configured' }, 503)
  const endpoint = `${baseUrl}/rest/v1/shared_boards?select=id,payload,created_at,expires_at&id=eq.${encodeURIComponent(id)}&limit=1`
  let row: Record<string, unknown> | null = null
  let lastUnavailable = false
  let sawReadableResponse = false
  for (const key of keys) {
    for (const headers of readHeaderVariants(key)) {
      let response: Response
      try {
        response = await fetcher(endpoint, { headers, cache: 'no-store' })
      } catch {
        lastUnavailable = true
        continue
      }
      if (!response.ok) {
        lastUnavailable = true
        continue
      }
      let body: unknown
      try {
        body = await response.json()
      } catch {
        lastUnavailable = true
        continue
      }
      const candidate = Array.isArray(body) ? body[0] : null
      sawReadableResponse = true
      if (isRecord(candidate)) {
        row = candidate
        break
      }
      // A successful empty array means this client cannot see a matching row;
      // try the other configured client/header form before answering 404.
    }
    if (row) break
  }
  if (!isRecord(row)) return lastUnavailable && !sawReadableResponse
    ? json({ error: 'share_unavailable' }, 502)
    : json({ error: 'not_found' }, 404)
  const expiresAt = typeof row.expires_at === 'string' ? Date.parse(row.expires_at) : Number.NaN
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) return json({ error: 'not_found' }, 404)
  if (!isValidSharedBoardPayload(row.payload)) return json({ error: 'not_found' }, 404)
  return json({ id: row.id, payload: row.payload, createdAt: row.created_at ?? null, expiresAt: row.expires_at ?? null })
}

export async function handleShareBoardsRequest(
  request: Request,
  env: ShareEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method === 'GET') return readShare(request, env, fetcher)
  if (request.method === 'POST') return createShare(request, env, fetcher)
  return json({ error: 'method_not_allowed' }, 405)
}
