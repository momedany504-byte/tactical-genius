/**
 * Asynchronous queue entry point for POST /api/analyze.
 *
 * The browser never receives provider keys. This handler verifies the Supabase
 * user, enforces the UTC-day quota and active-job lock (unless the authenticated
 * email is listed in ADMIN_PRIORITY_EMAILS), inserts one pending job with the
 * service-role key and returns immediately. A separate worker processes jobs.
 */
import { ANALYSIS_MATCH_FORMATS } from '../src/domain/analysis.js'
import type { AnalysisPayload, AnalysisMatchFormat, TacticalFact } from '../src/domain/analysis.js'
import { EQUIPMENT_TYPES } from '../src/domain/equipment.js'
import type { MatchFormatId } from '../src/domain/format.types.js'

export interface AnalysisEnvironment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  APP_ORIGIN?: string
  ADMIN_PRIORITY_EMAILS?: string
}

const DAILY_LIMIT = 10
const BODY_LIMIT = 1_500_000
const UUID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const HEX_COLOUR = /^#[0-9a-f]{6}$/i
const FORMAT_TO_MATCH_FORMAT: Record<MatchFormatId, AnalysisMatchFormat> = {
  '11-a-side': '11v11',
  '7-a-side': '7v7',
  '5-a-side': '5v5-futsal',
}
const DUTIES = ['defend', 'support', 'attack'] as const
const FACT_UNITS = ['players', 'metres', 'degrees', 'count', 'ratio'] as const
const EVIDENCE_KINDS = ['player', 'slot', 'drawing', 'fact', 'workspace'] as const

export const DAILY_LIMIT_MESSAGE: Record<'en' | 'ar', string> = {
  en: 'Daily analysis limit reached. You have used all 10 analyses for today; your limit resets tomorrow (UTC).',
  ar: 'تم بلوغ الحد اليومي للتحليلات. استخدمت جميع التحليلات العشرة لهذا اليوم، ويُعاد ضبط الحد غداً (بتوقيت UTC).',
}

export const ANALYSIS_IN_PROGRESS_MESSAGE: Record<'en' | 'ar', string> = {
  en: 'An analysis is already pending for your account. Please wait for it to finish before requesting another.',
  ar: 'يوجد تحليل قيد الانتظار لحسابك. يُرجى الانتظار حتى يكتمل قبل طلب تحليل آخر.',
}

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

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

function textWithin(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim().length > 0
}

function optionalText(value: unknown, max: number): boolean {
  return value === undefined || (typeof value === 'string' && value.length <= max)
}

function unitNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

function validPlayer(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (!textWithin(value.id, 200) || !textWithin(value.name, 200) || !textWithin(value.role, 200)
    || !textWithin(value.position, 20) || !textWithin(value.slot, 60)) return false
  if (typeof value.number !== 'number' || !Number.isInteger(value.number) || value.number < 0 || value.number > 99) return false
  if (!DUTIES.includes(value.duty as (typeof DUTIES)[number])) return false
  if (!unitNumber(value.x) || !unitNumber(value.y)) return false
  if (value.instructionTags !== undefined) {
    if (!Array.isArray(value.instructionTags) || value.instructionTags.length > 16
      || !value.instructionTags.every((tag) => textWithin(tag, 80))) return false
  }
  return optionalText(value.note, 2000)
}

function validTeam(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (typeof value.name !== 'string' || value.name.length > 200 || typeof value.formation !== 'string' || value.formation.length > 200) return false
  return Array.isArray(value.players) && value.players.length <= 11 && value.players.every(validPlayer)
}

function validEquipment(value: unknown): boolean {
  if (!isRecord(value)) return false
  return textWithin(value.id, 200)
    && EQUIPMENT_TYPES.includes(value.type as (typeof EQUIPMENT_TYPES)[number])
    && textWithin(value.label, 80)
    && unitNumber(value.x) && unitNumber(value.y)
    && typeof value.rotation === 'number' && Number.isFinite(value.rotation) && value.rotation >= 0 && value.rotation <= 360
    && typeof value.color === 'string' && HEX_COLOUR.test(value.color)
}

function validFacts(value: unknown): value is TacticalFact[] {
  if (!Array.isArray(value) || value.length > 500) return false
  return value.every((fact) => {
    if (!isRecord(fact) || !textWithin(fact.id, 200) || !textWithin(fact.label, 240)) return false
    if (typeof fact.value !== 'number' || !Number.isFinite(fact.value)) return false
    if (!FACT_UNITS.includes(fact.unit as (typeof FACT_UNITS)[number])) return false
    if (fact.side !== undefined && fact.side !== 'home' && fact.side !== 'away') return false
    return Array.isArray(fact.evidence) && fact.evidence.length <= 100 && fact.evidence.every((item) => isRecord(item)
      && textWithin(item.id, 200) && textWithin(item.label, 240)
      && EVIDENCE_KINDS.includes(item.kind as (typeof EVIDENCE_KINDS)[number])
      && (item.side === undefined || item.side === 'home' || item.side === 'away'))
  })
}

/** Validates the complete analysis request before any authentication or database work. */
export function validateAnalysisRequestPayload(value: unknown): value is AnalysisPayload {
  if (!isRecord(value) || value.schemaVersion !== 1) return false
  if (value.language !== 'en' && value.language !== 'ar') return false
  if (!textWithin(value.sessionId, 200) || typeof value.sessionName !== 'string' || value.sessionName.length > 200) return false
  if (!(value.format === '11-a-side' || value.format === '7-a-side' || value.format === '5-a-side')) return false
  if (!ANALYSIS_MATCH_FORMATS.includes(value.matchFormat as AnalysisMatchFormat)) return false
  if (FORMAT_TO_MATCH_FORMAT[value.format] !== value.matchFormat) return false
  if (!isRecord(value.workspace) || !validFacts(value.facts)) return false
  if (value.organizationId !== undefined && (typeof value.organizationId !== 'string' || !UUID_PATTERN.test(value.organizationId))) return false
  if (value.teamPrinciples !== undefined) {
    if (!Array.isArray(value.teamPrinciples) || value.teamPrinciples.length > 2
      || !value.teamPrinciples.every((item) => isRecord(item) && typeof item.squadName === 'string' && item.squadName.length <= 200 && typeof item.principles === 'string' && item.principles.length <= 1000)) return false
  }
  if (!isRecord(value.teams) || !validTeam(value.teams.home) || !validTeam(value.teams.away)) return false
  if (!Array.isArray(value.equipment) || value.equipment.length > 120 || !value.equipment.every(validEquipment)) return false
  if (value.liveBroadcast !== undefined && typeof value.liveBroadcast !== 'boolean') return false
  if (value.vip !== undefined && typeof value.vip !== 'boolean') return false
  return true
}

function adminPriorityEmails(env: AnalysisEnvironment): Set<string> {
  return new Set((env.ADMIN_PRIORITY_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))
}

function utcDayStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
}

async function readRows(response: Response): Promise<unknown[]> {
  const body: unknown = await response.json()
  if (!Array.isArray(body)) throw new Error('Expected an array response from the queue store.')
  return body
}

export async function handleAnalysisRequest(request: Request, env: AnalysisEnvironment, fetcher: typeof fetch = fetch): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const origin = request.headers.get('origin')
  let allowedOrigin: string
  try { allowedOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : new URL(request.url).origin }
  catch { return json({ error: 'origin_not_allowed' }, 403) }
  if (origin && origin !== allowedOrigin) return json({ error: 'origin_not_allowed' }, 403)

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > BODY_LIMIT) return json({ error: 'payload_too_large' }, 413)
  let payload: unknown
  try {
    const body = await readBodyWithinLimit(request, BODY_LIMIT)
    if (body === null) return json({ error: 'payload_too_large' }, 413)
    payload = JSON.parse(body)
  } catch { return json({ error: 'invalid_json' }, 400) }
  if (!validateAnalysisRequestPayload(payload)) return json({ error: 'unsupported_payload' }, 400)

  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ') || authorization.length <= 'Bearer '.length) return json({ error: 'authentication_required' }, 401)
  const baseUrl = env.SUPABASE_URL?.replace(/\/$/, '')
  const anonKey = env.SUPABASE_ANON_KEY
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
  if (!baseUrl || !anonKey) return json({ error: 'analysis_not_configured' }, 503)

  let identityResponse: Response
  try {
    identityResponse = await fetcher(`${baseUrl}/auth/v1/user`, { headers: { apikey: anonKey, authorization } })
  } catch { return json({ error: 'authentication_unavailable' }, 502) }
  if (!identityResponse.ok) return json({ error: 'unauthorized' }, 401)
  let identity: unknown
  try { identity = await identityResponse.json() } catch { return json({ error: 'unauthorized' }, 401) }
  if (!isRecord(identity) || !textWithin(identity.id, 200)) return json({ error: 'unauthorized' }, 401)
  const userId = identity.id
  const email = typeof identity.email === 'string' ? identity.email.trim().toLowerCase() : ''
  const isAdmin = Boolean(email && adminPriorityEmails(env).has(email))

  if (!serviceKey) return json({ error: 'analysis_not_configured' }, 503)

  // Preserve workspace authorization for workspace-scoped requests; platform admins bypass it.
  if (payload.organizationId && !isAdmin) {
    let accessResponse: Response
    try {
      accessResponse = await fetcher(`${baseUrl}/rest/v1/rpc/tg_can_analyze_workspace`, {
        method: 'POST',
        headers: { apikey: anonKey, authorization, 'content-type': 'application/json' },
        body: JSON.stringify({ target_organization: payload.organizationId }),
      })
    } catch { return json({ error: 'authorization_unavailable' }, 502) }
    if (!accessResponse.ok) return json({ error: 'workspace_access_denied' }, accessResponse.status >= 500 ? 502 : 403)
    let allowed: unknown
    try { allowed = await accessResponse.json() } catch { return json({ error: 'workspace_access_denied' }, 403) }
    if (allowed !== true) return json({ error: 'workspace_access_denied' }, 403)
  }

  const serviceHeaders = { apikey: serviceKey, authorization: `Bearer ${serviceKey}` }
  const now = new Date()
  let todayCount = 0
  let priority: number
  let remainingToday: number | null

  if (isAdmin) {
    priority = 0
    remainingToday = null
  } else {
    const encodedUser = encodeURIComponent(userId)
    const dayStart = encodeURIComponent(utcDayStart(now))
    let todayRows: unknown[]
    let activeRows: unknown[]
    try {
      const [todayResponse, activeResponse] = await Promise.all([
        fetcher(`${baseUrl}/rest/v1/analysis_queue?select=id&user_id=eq.${encodedUser}&created_at=gte.${dayStart}&status=neq.failed`, { headers: serviceHeaders }),
        fetcher(`${baseUrl}/rest/v1/analysis_queue?select=id&user_id=eq.${encodedUser}&status=in.(pending,processing)&limit=1`, { headers: serviceHeaders }),
      ])
      if (!todayResponse.ok || !activeResponse.ok) return json({ error: 'queue_unavailable' }, 502)
      ;[todayRows, activeRows] = await Promise.all([readRows(todayResponse), readRows(activeResponse)])
    } catch { return json({ error: 'queue_unavailable' }, 502) }

    todayCount = todayRows.length
    if (todayCount >= DAILY_LIMIT) return json({ error: 'daily_limit_reached', message: DAILY_LIMIT_MESSAGE[payload.language] }, 429)
    if (activeRows.length > 0) return json({ error: 'analysis_in_progress', message: ANALYSIS_IN_PROGRESS_MESSAGE[payload.language] }, 409)
    const livePriority = payload.liveBroadcast === true || payload.vip === true
    priority = livePriority ? 1 : todayCount === 0 ? 2 : 3
    remainingToday = Math.max(0, DAILY_LIMIT - (todayCount + 1))
  }

  let insertResponse: Response
  try {
    insertResponse = await fetcher(`${baseUrl}/rest/v1/analysis_queue`, {
      method: 'POST',
      headers: { ...serviceHeaders, 'content-type': 'application/json', prefer: 'return=representation' },
      body: JSON.stringify({ user_id: userId, payload, priority, status: 'pending' }),
    })
  } catch { return json({ error: 'queue_unavailable' }, 502) }
  if (!insertResponse.ok) return json({ error: 'queue_unavailable' }, 502)
  let inserted: unknown
  try { inserted = await insertResponse.json() } catch { return json({ error: 'queue_unavailable' }, 502) }
  const row = Array.isArray(inserted) ? inserted[0] : inserted
  if (!isRecord(row) || !textWithin(row.id, 200)) return json({ error: 'queue_unavailable' }, 502)
  return json({ job_id: row.id, remaining_today: remainingToday }, 202)
}
