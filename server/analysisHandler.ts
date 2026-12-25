/**
 * Asynchronous queue entry point for POST /api/analyze.
 *
 * The browser never receives provider keys. This handler verifies the Supabase
 * user, serves fingerprint-matched completed analyses, and enforces a rolling
 * 24-hour per-email quota of 3 AI requests plus the active-job lock (unless the authenticated
 * email is listed in ADMIN_PRIORITY_EMAILS), inserts one pending job with the
 * service-role key and returns immediately. A separate worker processes jobs.
 */
import { ANALYSIS_MATCH_FORMATS, ANALYSIS_MODES } from '../src/domain/analysis.js'
import type { AnalysisEquipmentSummary, AnalysisMode, AnalysisPayload, AnalysisMatchFormat, AnalysisSimulationSummary, TacticalFact } from '../src/domain/analysis.js'
import { EQUIPMENT_TYPES } from '../src/domain/equipment.js'
import type { MatchFormatId } from '../src/domain/format.types.js'
import { validateTacticalAnalysisOutput } from '../src/domain/analysisQueue.js'
import { hashAnalysisPayload } from '../src/services/analysis/fingerprint.js'

export interface AnalysisEnvironment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  APP_ORIGIN?: string
  ADMIN_PRIORITY_EMAILS?: string
}

/** Rolling-window daily allowance for one user email (admins in ADMIN_PRIORITY_EMAILS are unlimited). */
export const DAILY_LIMIT = 3
export const DAILY_WINDOW_MS = 24 * 60 * 60 * 1000
const BODY_LIMIT = 1_500_000
const UUID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const HEX_COLOUR = /^#[0-9a-f]{6}$/i
const FORMAT_TO_MATCH_FORMAT: Record<MatchFormatId, AnalysisMatchFormat> = {
  '11-a-side': '11v11',
  '7-a-side': '7v7',
  '5-a-side': '5v5-futsal',
}
const DUTIES = ['defend', 'support', 'attack'] as const
/** Mirrors PLAYER_INSTRUCTION_TAGS (35 tags) so every tag reaches the analyst prompt. */
const MAX_INSTRUCTION_TAGS = 35
const FACT_UNITS = ['players', 'metres', 'degrees', 'count', 'ratio'] as const
const EVIDENCE_KINDS = ['player', 'slot', 'drawing', 'fact', 'workspace'] as const

export const DAILY_LIMIT_MESSAGE: Record<'en' | 'ar', string> = {
  en: 'Daily limit reached (3 AI analyses per 24 hours). Please try again after 24 hours or review your saved analyses.',
  ar: 'وصلت للحد اليومي (3 تحليلات بالذكاء الاصطناعي كل 24 ساعة). يمكنك المحاولة بعد 24 ساعة أو مراجعة تحليلاتك المحفوظة.',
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
    if (!Array.isArray(value.instructionTags) || value.instructionTags.length > MAX_INSTRUCTION_TAGS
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

function validPitchSummary(value: unknown, matchFormat: unknown): boolean {
  if (!isRecord(value)) return false
  if (value.format !== matchFormat || !ANALYSIS_MATCH_FORMATS.includes(value.format as AnalysisMatchFormat)) return false
  for (const key of ['lengthMeters', 'widthMeters'] as const) {
    const dimension = value[key]
    if (typeof dimension !== 'number' || !Number.isFinite(dimension) || dimension <= 0 || dimension > 500) return false
  }
  return true
}

function validEquipmentSummary(value: unknown): value is AnalysisEquipmentSummary {
  if (!isRecord(value) || !Number.isInteger(value.total) || (value.total as number) < 0 || (value.total as number) > 120) return false
  if (!isRecord(value.countsByType)) return false
  for (const [type, count] of Object.entries(value.countsByType)) {
    if (!EQUIPMENT_TYPES.includes(type as (typeof EQUIPMENT_TYPES)[number])) return false
    if (!Number.isInteger(count) || (count as number) < 0 || (count as number) > 120) return false
  }
  if (!isRecord(value.zones)) return false
  for (const key of ['defensiveThird', 'middleThird', 'attackingThird', 'leftChannel', 'centralChannel', 'rightChannel'] as const) {
    const count = value.zones[key]
    if (!Number.isInteger(count) || (count as number) < 0 || (count as number) > 120) return false
  }
  return true
}

function validSimulationSummary(value: unknown): value is AnalysisSimulationSummary {
  if (!isRecord(value)) return false
  const frameCount = value.frameCount
  const durationSeconds = value.durationSeconds
  const ballDistanceMeters = value.ballDistanceMeters
  const passCount = value.passCount
  if (!Number.isInteger(frameCount) || (frameCount as number) < 0 || (frameCount as number) > 200_000) return false
  if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) || durationSeconds < 0 || durationSeconds > 86_400) return false
  if (typeof ballDistanceMeters !== 'number' || !Number.isFinite(ballDistanceMeters) || ballDistanceMeters < 0 || ballDistanceMeters > 10_000_000) return false
  if (!Number.isInteger(passCount) || (passCount as number) < 0 || (passCount as number) > 200_000) return false
  if (!Array.isArray(value.passChain) || value.passChain.length > 80 || !value.passChain.every((entry) => typeof entry === 'string' && entry.length <= 200)) return false
  if (value.frameDigest !== undefined && (typeof value.frameDigest !== 'string' || !/^[a-f0-9]{64}$/i.test(value.frameDigest))) return false
  if (value.ballStart !== undefined) {
    if (!isRecord(value.ballStart) || typeof value.ballStart.x !== 'number' || !Number.isFinite(value.ballStart.x) || typeof value.ballStart.y !== 'number' || !Number.isFinite(value.ballStart.y)) return false
  }
  return true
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
  if (value.mode !== undefined && !ANALYSIS_MODES.includes(value.mode as AnalysisMode)) return false
  if (value.pitch !== undefined && !validPitchSummary(value.pitch, value.matchFormat)) return false
  if (value.equipmentSummary !== undefined && !validEquipmentSummary(value.equipmentSummary)) return false
  if (value.simulationSummary !== undefined && !validSimulationSummary(value.simulationSummary)) return false
  return true
}

function adminPriorityEmails(env: AnalysisEnvironment): Set<string> {
  return new Set((env.ADMIN_PRIORITY_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))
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
  const payloadHash = await hashAnalysisPayload(payload)

  // Completed analyses for an identical normalized tactical payload are served
  // directly: no new queue row, no provider call and no quota consumption.
  let cachedRows: unknown[]
  try {
    const cacheResponse = await fetcher(
      `${baseUrl}/rest/v1/analysis_queue?select=id,user_id,status,provider_used,result,created_at,updated_at&payload_hash=eq.${payloadHash}&status=eq.completed&result=not.is.null&order=updated_at.desc&limit=1`,
      { headers: serviceHeaders, cache: 'no-store' },
    )
    if (!cacheResponse.ok) return json({ error: 'queue_unavailable' }, 502)
    cachedRows = await readRows(cacheResponse)
  } catch { return json({ error: 'queue_unavailable' }, 502) }
  const cached = cachedRows[0]
  if (isRecord(cached) && textWithin(cached.id, 200)) {
    try {
      const validatedResult = validateTacticalAnalysisOutput(cached.result)
      return json({
        cached: true,
        remaining_today: null,
        result: {
          id: cached.id,
          user_id: typeof cached.user_id === 'string' ? cached.user_id : '',
          status: 'completed',
          provider_used: typeof cached.provider_used === 'string' ? cached.provider_used : null,
          result: validatedResult,
          created_at: typeof cached.created_at === 'string' ? cached.created_at : '',
          updated_at: typeof cached.updated_at === 'string' ? cached.updated_at : '',
        },
      })
    } catch { /* A malformed cached row is ignored and a fresh job is enqueued. */ }
  }

  let todayCount = 0
  let priority: number
  let remainingToday: number | null

  if (isAdmin) {
    priority = 0
    remainingToday = null
  } else {
    const encodedUser = encodeURIComponent(userId)
    const windowStart = encodeURIComponent(new Date(now.getTime() - DAILY_WINDOW_MS).toISOString())
    // Per-email rolling 24h count; legacy rows without an email fall back to user_id.
    const emailFilter = email ? `user_email=eq.${encodeURIComponent(email)}` : `user_id=eq.${encodedUser}`
    let todayRows: unknown[]
    let activeRows: unknown[]
    try {
      const [todayResponse, activeResponse] = await Promise.all([
        fetcher(`${baseUrl}/rest/v1/analysis_queue?select=id&${emailFilter}&created_at=gte.${windowStart}&limit=${DAILY_LIMIT + 1}`, { headers: serviceHeaders, cache: 'no-store' }),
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
      body: JSON.stringify({ user_id: userId, user_email: email || null, payload_hash: payloadHash, payload, priority, status: 'pending' }),
    })
  } catch { return json({ error: 'queue_unavailable' }, 502) }
  if (!insertResponse.ok) return json({ error: 'queue_unavailable' }, 502)
  let inserted: unknown
  try { inserted = await insertResponse.json() } catch { return json({ error: 'queue_unavailable' }, 502) }
  const row = Array.isArray(inserted) ? inserted[0] : inserted
  if (!isRecord(row) || !textWithin(row.id, 200)) return json({ error: 'queue_unavailable' }, 502)
  return json({ job_id: row.id, remaining_today: remainingToday }, 202)
}
