/**
 * Minimal serverless Early Access registration endpoint.
 *
 * Validates the contact, then persists the plan choice in the dedicated
 * `early_access_requests` table through the service-role key. Rate limiting is
 * persistent (hashed IP per hour, hashed contact per day) rather than an
 * in-memory map. No payment is collected or simulated here.
 *
 * Failure policy: every branch returns structured JSON. Database/schema
 * problems are reported as `setup_required` (not as a generic failure), and a
 * contact that is already registered is an idempotent success.
 */
import { createHash } from 'node:crypto'
import {
  EARLY_ACCESS_CONTACT_MAX,
  isValidEarlyAccessContact,
  normalizeEarlyAccessContact,
} from '../src/config/earlyAccess.js'
import { hashClientIp } from './guestQuota.js'

export interface EarlyAccessEnvironment {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  APP_ORIGIN?: string
}

export const EARLY_ACCESS_BODY_LIMIT = 8_192
export const EARLY_ACCESS_IP_LIMIT = 10
export const EARLY_ACCESS_IP_WINDOW_MS = 60 * 60 * 1000
export const EARLY_ACCESS_CONTACT_LIMIT = 3
export const EARLY_ACCESS_CONTACT_WINDOW_MS = 24 * 60 * 60 * 1000

const FORMATS = new Set(['11-a-side', '7-a-side', '5-a-side'])
const LOCALES = new Set(['en', 'ar'])
const REASONS = new Set(['quota_reached', 'pro_feature'])
const PLANS = new Set(['pack', 'pro'])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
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

function hashContact(contact: string): string {
  return createHash('sha256').update(`early-access-contact:${contact.trim().toLowerCase()}`).digest('hex')
}

function requestIp(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')?.trim()
    || 'unknown'
}

function serviceHeaders(serviceKey: string): Record<string, string> {
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}` }
}

async function readCount(response: Response): Promise<number | null> {
  try {
    const body: unknown = await response.json()
    if (!Array.isArray(body)) return null
    return body.length
  } catch { return null }
}

/** PostgREST/Postgres error code from a failed response, or '' when unavailable. */
async function postgrestErrorCode(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    return isRecord(body) && typeof body.code === 'string' ? body.code : ''
  } catch {
    return ''
  }
}

/**
 * Missing table/column/function, RLS/permission denials and invalid server
 * keys all mean the deployment is not configured for Early Access. Returning a
 * distinct code lets the UI tell the owner to run the migration instead of
 * asking visitors to "try again in a moment" forever.
 */
function isSetupProblem(code: string, status: number): boolean {
  return status === 401 || status === 403
    || status === 404
    || code === '42P01' || code === '42703' || code === '42501'
    || code === 'PGRST204' || code === 'PGRST205' || code === 'PGRST301'
}

async function backendFailure(response: Response): Promise<Response> {
  const code = await postgrestErrorCode(response)
  return isSetupProblem(code, response.status)
    ? json({ error: 'setup_required' }, 503)
    : json({ error: 'unavailable' }, 502)
}

export async function handleEarlyAccessRequest(
  request: Request,
  env: EarlyAccessEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  try {
    return await processEarlyAccessRequest(request, env, fetcher)
  } catch {
    return json({ error: 'server_error' }, 500)
  }
}

async function processEarlyAccessRequest(
  request: Request,
  env: EarlyAccessEnvironment,
  fetcher: typeof fetch,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const origin = request.headers.get('origin')
  if (origin) {
    let allowedOrigin: string | null = null
    try { allowedOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : new URL(request.url).origin } catch { allowedOrigin = null }
    if (!allowedOrigin || origin !== allowedOrigin) return json({ error: 'origin_not_allowed' }, 403)
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > EARLY_ACCESS_BODY_LIMIT) return json({ error: 'invalid_request' }, 413)
  let payload: unknown
  try {
    const raw = await readBodyWithinLimit(request, EARLY_ACCESS_BODY_LIMIT)
    if (raw === null) return json({ error: 'invalid_request' }, 413)
    payload = JSON.parse(raw)
  } catch { return json({ error: 'invalid_request' }, 400) }
  if (!isRecord(payload)) return json({ error: 'invalid_request' }, 400)

  const planChoice = payload.planChoice
  const contact = normalizeEarlyAccessContact(payload.contact)
  const locale = payload.locale
  const pitchFormat = payload.pitchFormat
  const triggerReason = payload.triggerReason
  const createdAt = typeof payload.createdAt === 'string' && Number.isFinite(Date.parse(payload.createdAt))
    ? new Date(payload.createdAt).toISOString()
    : new Date().toISOString()

  if (typeof planChoice !== 'string' || !PLANS.has(planChoice)) return json({ error: 'invalid_request' }, 400)
  if (typeof locale !== 'string' || !LOCALES.has(locale)) return json({ error: 'invalid_request' }, 400)
  if (typeof pitchFormat !== 'string' || !FORMATS.has(pitchFormat)) return json({ error: 'invalid_request' }, 400)
  if (typeof triggerReason !== 'string' || !REASONS.has(triggerReason)) return json({ error: 'invalid_request' }, 400)
  if (contact.length > EARLY_ACCESS_CONTACT_MAX || !isValidEarlyAccessContact(contact)) {
    return json({ error: 'invalid_contact' }, 400)
  }

  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) return json({ error: 'not_configured' }, 503)

  const headers = serviceHeaders(serviceKey)
  const now = Date.now()
  const ipHash = hashClientIp(requestIp(request))
  const contactHash = hashContact(contact)
  const ipSince = encodeURIComponent(new Date(now - EARLY_ACCESS_IP_WINDOW_MS).toISOString())
  const contactSince = encodeURIComponent(new Date(now - EARLY_ACCESS_CONTACT_WINDOW_MS).toISOString())

  try {
    // Idempotent duplicate handling: a contact that already reserved a spot
    // gets an honest success instead of a constraint/HTTP error. The lookup is
    // intentionally not windowed (registration is permanent), and happens
    // before rate limiting so a retry is never reported as a failure.
    const existingResponse = await fetcher(
      `${baseUrl}/rest/v1/early_access_requests?select=id&contact_hash=eq.${contactHash}&limit=1`,
      { headers, cache: 'no-store' },
    )
    if (!existingResponse.ok) return backendFailure(existingResponse)
    try {
      const existing: unknown = await existingResponse.json()
      if (!Array.isArray(existing)) return json({ error: 'unavailable' }, 502)
      if (existing.length > 0) return json({ ok: true, alreadyRegistered: true }, 200)
    } catch {
      return json({ error: 'unavailable' }, 502)
    }

    const [ipResponse, contactResponse] = await Promise.all([
      fetcher(`${baseUrl}/rest/v1/early_access_requests?select=id&ip_hash=eq.${ipHash}&created_at=gte.${ipSince}&limit=${EARLY_ACCESS_IP_LIMIT + 1}`, { headers, cache: 'no-store' }),
      fetcher(`${baseUrl}/rest/v1/early_access_requests?select=id&contact_hash=eq.${contactHash}&created_at=gte.${contactSince}&limit=${EARLY_ACCESS_CONTACT_LIMIT + 1}`, { headers, cache: 'no-store' }),
    ])
    if (!ipResponse.ok || !contactResponse.ok) return backendFailure(!ipResponse.ok ? ipResponse : contactResponse)
    const [ipCount, contactCount] = await Promise.all([readCount(ipResponse), readCount(contactResponse)])
    if (ipCount === null || contactCount === null) return json({ error: 'unavailable' }, 502)
    if (ipCount >= EARLY_ACCESS_IP_LIMIT || contactCount >= EARLY_ACCESS_CONTACT_LIMIT) {
      return json({ error: 'rate_limited' }, 429)
    }
  } catch { return json({ error: 'unavailable' }, 502) }

  let insertResponse: Response
  try {
    insertResponse = await fetcher(`${baseUrl}/rest/v1/early_access_requests`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify({
        plan_choice: planChoice,
        contact,
        contact_hash: contactHash,
        ip_hash: ipHash,
        locale,
        pitch_format: pitchFormat,
        trigger_reason: triggerReason,
        client_created_at: createdAt,
      }),
      cache: 'no-store',
    })
  } catch { return json({ error: 'unavailable' }, 502) }

  if (!insertResponse.ok) {
    const code = await postgrestErrorCode(insertResponse)
    // A concurrent duplicate (unique index on contact_hash) is still a
    // confirmed spot, never a generic error.
    if (code === '23505' || insertResponse.status === 409) return json({ ok: true, alreadyRegistered: true }, 200)
    return isSetupProblem(code, insertResponse.status)
      ? json({ error: 'setup_required' }, 503)
      : json({ error: 'unavailable' }, 502)
  }
  return json({ ok: true }, 201)
}
