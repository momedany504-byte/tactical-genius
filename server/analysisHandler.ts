/**
 * Asynchronous queue entry point for POST /api/analyze.
 *
 * Guests do not need an account. They receive a signed HttpOnly device cookie
 * and a lifetime allowance of 3 successful deep analyses, persisted in
 * `guest_analysis_usage` (failed jobs never count). Signed-in non-admins use
 * the same lifetime allowance keyed by their user id. Only a JWT verified by
 * Supabase whose email is in the server-only ADMIN_PRIORITY_EMAILS allowlist
 * bypasses the quota/active-job lock, gets priority 0 and is routed to the
 * strongest healthy provider by the worker.
 *
 * GET `?usage=1` mirrors remaining quota; GET `?job_id=` polls a guest's job.
 */
import { createHash } from 'node:crypto'
import { ANALYSIS_MATCH_FORMATS, ANALYSIS_MODES, ANALYST_MODES } from '../src/domain/analysis.js'
import type { AnalysisEquipmentSummary, AnalysisMode, AnalysisPayload, AnalysisMatchFormat, AnalysisSimulationSummary, TacticalFact } from '../src/domain/analysis.js'
import { EQUIPMENT_TYPES } from '../src/domain/equipment.js'
import type { MatchFormatId } from '../src/domain/format.types.js'
import { validateTacticalAnalysisOutput } from '../src/domain/analysisQueue.js'
import { hashAnalysisPayload } from '../src/services/analysis/fingerprint.js'
import { GUEST_ANALYSIS_LIFETIME_LIMIT, GUEST_IP_BURST_LIMIT, GUEST_IP_BURST_WINDOW_MS, GUEST_IP_WINDOW_LIMIT, GUEST_IP_WINDOW_MS } from '../src/config/features.js'
import { adminPriorityEmails, verifyBearerIdentity } from './adminAuth.js'
import { deriveEntitlementSnapshot, readAccountEntitlement } from './accountEntitlements.js'
import type { EntitlementSnapshot } from './accountEntitlements.js'
import {
  GUEST_COOKIE_NAME,
  guestCookieHeader,
  guestQuotaSecret,
  hashClientIp,
  hashGuestDeviceToken,
  hashUserQuotaKey,
  isSecureDeployment,
  newGuestToken,
  readCookieValue,
  requestClientIp,
  verifyGuestCookieValue,
} from './guestQuota.js'

export interface AnalysisEnvironment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  APP_ORIGIN?: string
  ADMIN_PRIORITY_EMAILS?: string
  GUEST_QUOTA_SECRET?: string
  NODE_ENV?: string
  VERCEL_ENV?: string
}

/** Lifetime allowance for guests and signed-in non-admins. It never resets daily. */
export const GUEST_LIMIT = GUEST_ANALYSIS_LIFETIME_LIMIT
/** A pending usage row older than this no longer blocks a new request. */
const GUEST_ACTIVE_WINDOW_MS = 10 * 60 * 1000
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

export const QUOTA_REACHED_MESSAGE: Record<'en' | 'ar', string> = {
  en: "You've used all analyses in your current plan. Upgrade to Pro or get a 25-analysis Pack to continue.",
  ar: 'استهلكت جميع التحليلات المتاحة في خطتك الحالية. ارتقِ إلى Pro أو احصل على باقة من 25 تحليلاً للمتابعة.',
}

export const GUEST_IP_LIMIT_MESSAGE: Record<'en' | 'ar', string> = {
  en: 'Free guest analyses from this network are unavailable for now. Try again later or use the free shape check.',
  ar: 'التحليلات المجانية للضيوف من هذه الشبكة غير متاحة الآن. حاول لاحقاً أو استخدم التحليل الهندسي المجاني.',
}

export const GUEST_BURST_MESSAGE: Record<'en' | 'ar', string> = {
  en: 'Too many requests for now. Please wait a minute and try again.',
  ar: 'طلبات كثيرة الآن. يُرجى الانتظار دقيقة ثم المحاولة مرة أخرى.',
}

export const ANALYSIS_IN_PROGRESS_MESSAGE: Record<'en' | 'ar', string> = {
  en: 'An analysis is already pending for your account. Please wait for it to finish before requesting another.',
  ar: 'يوجد تحليل قيد الانتظار لحسابك. يُرجى الانتظار حتى يكتمل قبل طلب تحليل آخر.',
}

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

function validKeyframes(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > 60) return false
  return value.every((frame) => {
    if (!isRecord(frame) || !textWithin(frame.id, 200)) return false
    if (typeof frame.duration !== 'number' || !Number.isFinite(frame.duration) || frame.duration < 0.5 || frame.duration > 5) return false
    if (frame.hold !== undefined && (typeof frame.hold !== 'number' || !Number.isFinite(frame.hold) || frame.hold < 0 || frame.hold > 5)) return false
    if (!isRecord(frame.ball) || !unitNumber(frame.ball.x) || !unitNumber(frame.ball.y)) return false
    if (frame.ball.attachedPlayerId !== undefined && !textWithin(frame.ball.attachedPlayerId, 200)) return false
    if (!isRecord(frame.players)) return false
    const entries = Object.entries(frame.players)
    if (entries.length > 22) return false
    return entries.every(([id, point]) => textWithin(id, 200) && Array.isArray(point)
      && point.length === 2 && unitNumber(point[0]) && unitNumber(point[1]))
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
  if (value.mode !== undefined && !ANALYSIS_MODES.includes(value.mode as AnalysisMode)) return false
  if (value.analystMode !== undefined && !ANALYST_MODES.includes(value.analystMode as (typeof ANALYST_MODES)[number])) return false
  if (value.includeBoardActions !== undefined && typeof value.includeBoardActions !== 'boolean') return false
  if (value.pitch !== undefined && !validPitchSummary(value.pitch, value.matchFormat)) return false
  if (value.equipmentSummary !== undefined && !validEquipmentSummary(value.equipmentSummary)) return false
  if (value.simulationSummary !== undefined && !validSimulationSummary(value.simulationSummary)) return false
  if (value.keyframes !== undefined && !validKeyframes(value.keyframes)) return false
  return true
}

/**
 * Verifies a VIP token against gift_codes.redeemed_token_hash. Only codes
 * that have been redeemed (used_at is not null) count; the stored hash is
 * compared against the SHA-256 of the presented token.
 */
async function verifyVipToken(
  token: string,
  env: AnalysisEnvironment,
  fetcher: typeof fetch,
): Promise<boolean> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey || !token) return false
  const hashed = createHash('sha256').update(token).digest('hex')
  const nowIso = new Date().toISOString()
  let response: Response
  try {
    response = await fetcher(
      `${baseUrl}/rest/v1/gift_codes?select=id&redeemed_token_hash=eq.${encodeURIComponent(hashed)}&used_at=not.is.null&revoked_at=is.null&or=(expires_at.is.null,expires_at.gt.${encodeURIComponent(nowIso)})&limit=1`,
      { headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` }, cache: 'no-store' },
    )
  } catch {
    return false
  }
  if (!response.ok) return false
  let rows: unknown[]
  try { rows = await response.json() } catch { return false }
  return Array.isArray(rows) && rows.length > 0
}

async function readRows(response: Response): Promise<unknown[]> {
  const body: unknown = await response.json()
  if (!Array.isArray(body)) throw new Error('Expected an array response from the queue store.')
  return body
}

interface QuotaIdentity {
  deviceHash: string
  ipHash: string
  guest: boolean
  setCookie: string | null
}

function cookieHeaders(setCookie: string | null): Record<string, string> {
  return setCookie ? { 'set-cookie': setCookie } : {}
}

function serviceHeaders(serviceKey: string): Record<string, string> {
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}` }
}

async function fetchUsageRows(
  fetcher: typeof fetch,
  baseUrl: string,
  serviceKey: string,
  query: string,
  tableName = 'analysis_queue',
): Promise<unknown[] | null> {
  try {
    const response = await fetcher(`${baseUrl}/rest/v1/${tableName}?${query}`, {
      headers: serviceHeaders(serviceKey),
      cache: 'no-store',
    })
    if (!response.ok) {
      console.error(`[analyze] ${tableName} query failed with HTTP ${response.status}: ${response.statusText}`, {
        tableName,
        query: query.slice(0, 300),
      })
      return null
    }
    return await readRows(response)
  } catch (error) {
    console.error(`[analyze] ${tableName} query failed: ${error instanceof Error ? error.message : error}`, {
      tableName,
      query: query.slice(0, 300),
    })
    return null
  }
}

/**
 * GET reads: `?usage=1` mirrors the lifetime allowance; `?job_id=` returns a
 * job row to the guest who owns the signed device cookie (or the signed-in
 * user who owns the bearer session).
 */
async function handleAnalysisRead(
  request: Request,
  env: AnalysisEnvironment,
  fetcher: typeof fetch,
): Promise<Response> {
  const url = new URL(request.url)
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) return json({ error: 'analysis_not_configured' }, 503)

  const authorization = request.headers.get('authorization')
  let userId: string | null = null
  let isAdmin = false
  let entitlement: EntitlementSnapshot | null = null
  if (authorization) {
    const check = await verifyBearerIdentity(authorization, env, fetcher)
    if (!check.ok) {
      if (check.reason === 'unavailable') return json({ error: 'authentication_unavailable' }, 502)
      if (check.reason === 'not_configured') return json({ error: 'analysis_not_configured' }, 503)
      return json({ error: 'unauthorized' }, 401)
    }
    userId = check.identity.userId
    isAdmin = Boolean(check.identity.email) && adminPriorityEmails(env).has(check.identity.email)
    if (userId && !isAdmin) {
      const lookup = await readAccountEntitlement(env, userId, fetcher)
      entitlement = deriveEntitlementSnapshot(lookup.row, {
        userId,
        isAdmin: false,
        sessionId: check.identity.sessionId,
      })
    }
  }

  if (url.searchParams.get('usage') !== '1') {
    const jobId = url.searchParams.get('job_id') ?? ''
    if (!UUID_PATTERN.test(jobId)) return json({ error: 'invalid_request' }, 400)
    let ownership: string
    if (userId) {
      ownership = `user_id=eq.${encodeURIComponent(userId)}`
    } else {
      const secret = guestQuotaSecret(env)
      const token = verifyGuestCookieValue(readCookieValue(request.headers.get('cookie'), GUEST_COOKIE_NAME), secret)
      if (!token) return json({ error: 'unauthorized' }, 401)
      ownership = `guest_device_hash=eq.${hashGuestDeviceToken(token)}`
    }
    let response: Response
    try {
      response = await fetcher(
        `${baseUrl}/rest/v1/analysis_queue?select=id,user_id,status,priority,attempts,provider_used,result,error_message,created_at,updated_at&id=eq.${jobId}&${ownership}&limit=1`,
        { headers: serviceHeaders(serviceKey), cache: 'no-store' },
      )
    } catch (error) {
      console.error(`[analyze] Queue read failed: ${error instanceof Error ? error.message : error}`, { jobId, userId, serviceKey })
      return json({ error: 'queue_unavailable' }, 502)
    }
    if (!response.ok) {
      console.error(`[analyze] Queue read failed with HTTP ${response.status}: ${response.statusText}`, { jobId, userId, serviceKey })
      return json({ error: 'queue_unavailable' }, 502)
    }
    let rows: unknown[]
    try {
      rows = await readRows(response)
    } catch (error) {
      console.error(`[analyze] Failed to read queue rows: ${error instanceof Error ? error.message : error}`, { jobId, userId, serviceKey })
      return json({ error: 'queue_unavailable' }, 502)
    }
    const row = rows[0]
    if (!isRecord(row)) {
      // Distinguish between "row doesn't exist" and "row exists but ownership
      // doesn't match" for debugging guest polling 404s.
      let rowExists = false
      try {
        const existsRes = await fetcher(
          `${baseUrl}/rest/v1/analysis_queue?select=id&id=eq.${encodeURIComponent(jobId)}&limit=1`,
          { headers: serviceHeaders(serviceKey), cache: 'no-store' },
        )
        if (existsRes.ok) {
          const existsBody = await existsRes.json()
          rowExists = Array.isArray(existsBody) && existsBody.length > 0
        }
      } catch {
        /* Best-effort diagnostic only. */
      }
      const rowObj = typeof row === 'object' && row !== null ? row : null
      const rowGuestHash = rowObj ? (rowObj as { guest_device_hash?: unknown }).guest_device_hash : undefined
      const rowUserId = rowObj ? (rowObj as { user_id?: unknown }).user_id : undefined
      console.error(`[analyze] Job row not matched: job_id=${jobId}, userId=${userId ?? 'guest'}, rowUserId=${rowUserId ?? 'none'}, ownership=${ownership}, rowGuestHash=${rowGuestHash ?? 'none'}, rowExists=${rowExists}`)
      return json({ error: 'not_found' }, 404)
    }
    return json({ row })
  }

  if (isAdmin) return json({ remaining_guest: null, remaining_today: null, limit: GUEST_LIMIT, isAdmin: true })

  // Paid quota mirrors: Pro uses its monthly allowance; Pack uses purchased
  // credits. Both are read from the service-role entitlement row. Exhausted
  // paid accounts must not silently fall through to the free lifetime counter.
  if (entitlement && (entitlement.pro || entitlement.packCredits > 0)) {
    const remaining = entitlement.analysesRemaining ?? 0
    const limit = entitlement.pro ? entitlement.monthlyLimit : null
    return json({
      remaining_guest: null,
      remaining_today: remaining,
      remaining_credit: remaining,
      limit,
      isAdmin: false,
      plan: entitlement.plan,
      pack_credits: entitlement.packCredits,
      analyses: {
        source: entitlement.pro ? 'pro' : 'pack',
        remaining,
        limit,
        monthlyLimit: entitlement.pro ? entitlement.monthlyLimit : null,
        monthlyUsed: entitlement.monthlyUsed,
      },
    })
  }

  let deviceHash: string
  let setCookie: string | null = null
  if (userId) {
    deviceHash = hashUserQuotaKey(userId)
  } else {
    const secret = guestQuotaSecret(env)
    if (!secret) return json({ error: 'analysis_not_configured' }, 503)
    const existing = verifyGuestCookieValue(readCookieValue(request.headers.get('cookie'), GUEST_COOKIE_NAME), secret)
    const token = existing ?? newGuestToken()
    if (!existing) setCookie = guestCookieHeader(token, secret, isSecureDeployment(env, request.url))
    deviceHash = hashGuestDeviceToken(token)
  }
  const rows = await fetchUsageRows(
    fetcher,
    baseUrl,
    serviceKey,
    `select=id&guest_device_hash=eq.${encodeURIComponent(deviceHash)}&status=eq.completed&limit=${GUEST_LIMIT + 1}`,
  )
  if (!rows) {
    console.error(`[analyze] No completed analysis rows found for device_hash=${deviceHash}`, { userId, serviceKey })
    return json({ error: 'queue_unavailable' }, 502, cookieHeaders(setCookie))
  }
  const remaining = Math.max(0, GUEST_LIMIT - rows.length)
  return json({ remaining_guest: remaining, remaining_today: remaining, limit: GUEST_LIMIT, isAdmin: false }, 200, cookieHeaders(setCookie))
}

export async function handleAnalysisRequest(request: Request, env: AnalysisEnvironment, fetcher: typeof fetch = fetch): Promise<Response> {
  if (request.method === 'GET') return handleAnalysisRead(request, env, fetcher)
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const origin = request.headers.get('origin')
  let allowedOrigin: string
  try { allowedOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : new URL(request.url).origin }
  catch {
    console.error(`[analyze] Origin parsing failed: APP_ORIGIN=${env.APP_ORIGIN}, url=${request.url}`, {
      env: { APP_ORIGIN: env.APP_ORIGIN },
    })
    return json({ error: 'origin_not_allowed' }, 403)
  }
  if (origin && origin !== allowedOrigin) {
    console.error(`[analyze] Origin not allowed: origin=${origin}, allowedOrigin=${allowedOrigin}`, { origin, allowedOrigin })
    return json({ error: 'origin_not_allowed' }, 403)
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > BODY_LIMIT) return json({ error: 'payload_too_large' }, 413)
  let payload: AnalysisPayload
  try {
    const body = await readBodyWithinLimit(request, BODY_LIMIT)
    if (body === null) return json({ error: 'payload_too_large' }, 413)
    payload = JSON.parse(body) as AnalysisPayload
  } catch { return json({ error: 'invalid_json' }, 400) }
  if (!validateAnalysisRequestPayload(payload)) return json({ error: 'unsupported_payload' }, 400)

  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const anonKey = env.SUPABASE_ANON_KEY?.trim()
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey) return json({ error: 'analysis_not_configured' }, 503)

  // No Supabase Auth session is required: guests use a signed device cookie,
  // and gift-code VIP tokens bypass all AI rate limits.
  let userId: string | null = null
  let email = ''
  let isAdmin = false

  // Preserve workspace authorization for workspace-scoped requests; platform
  // admins bypass it. Guests have no server-side workspace membership and no
  // bearer token to forward, so any org-scoped request is denied.
  if (payload.organizationId && !isAdmin) {
    // Post-auth mode: guests have no auth session. Ignore organizationId and
    // serve as a normal guest/VIP request instead of rejecting with 403.
    if (!userId) {
      console.error(`[analyze] Ignoring organizationId for post-auth guest request`, {
        organizationId: payload.organizationId,
        serviceKey,
      })
      delete payload.organizationId
    } else {
      if (!anonKey) {
        console.error(`[analyze] Workspace access denied: no anonKey for org-scoped request`, {
          userId,
          organizationId: payload.organizationId,
        })
        return json({ error: 'workspace_access_denied' }, 403)
      }
      let accessResponse: Response
      try {
        accessResponse = await fetcher(`${baseUrl}/rest/v1/rpc/tg_can_analyze_workspace`, {
          method: 'POST',
          headers: { apikey: anonKey, 'content-type': 'application/json' },
          body: JSON.stringify({ target_organization: payload.organizationId }),
        })
      } catch { return json({ error: 'authorization_unavailable' }, 502) }
      if (!accessResponse.ok) {
        console.error(`[analyze] Workspace RPC failed: HTTP ${accessResponse.status} for org ${payload.organizationId}`, {
          organizationId: payload.organizationId,
          status: accessResponse.status,
          serviceKey,
        })
        return json({ error: 'workspace_access_denied' }, accessResponse.status >= 500 ? 502 : 403)
      }
      let allowed: unknown
      try { allowed = await accessResponse.json() } catch {
        console.error(`[analyze] Workspace RPC response parse failed for org ${payload.organizationId}`, {
          organizationId: payload.organizationId,
          serviceKey,
        })
        return json({ error: 'workspace_access_denied' }, 403)
      }
      if (allowed !== true) {
        console.error(`[analyze] Workspace access denied: org ${payload.organizationId} not authorized for user ${userId}`, {
          organizationId: payload.organizationId,
          userId,
          serviceKey,
        })
        return json({ error: 'workspace_access_denied' }, 403)
      }
    }
  }

  const serviceAuth = serviceHeaders(serviceKey)
  const now = new Date()
  const payloadHash = await hashAnalysisPayload(payload)

  // Completed analyses for an identical normalized tactical payload are served
  // directly: no new queue row, no provider call and no quota consumption.
  let cachedRows: unknown[]
  try {
    const cacheResponse = await fetcher(
      `${baseUrl}/rest/v1/analysis_queue?select=id,user_id,status,provider_used,result,created_at,updated_at&payload_hash=eq.${payloadHash}&status=eq.completed&result=not.is.null&order=updated_at.desc&limit=1`,
      { headers: serviceAuth, cache: 'no-store' },
    )
    if (!cacheResponse.ok) {
    console.error(`[analyze] Cache lookup failed with HTTP ${cacheResponse.status}: ${cacheResponse.statusText}`, { payloadHash, serviceKey })
    return json({ error: 'queue_unavailable' }, 502)
  }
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

  // VIP token (from a redeemed gift code) bypasses all AI rate limits.
  let vipValid = false
  if (!isAdmin) {
    const vipToken = request.headers.get('x-vip-token')
    if (vipToken) {
      vipValid = await verifyVipToken(vipToken, env, fetcher)
    }
  }

  let priority = 2
  let remainingGuest: number | null = null
  let quotaIdentity: QuotaIdentity | null = null
  let quotaSource: 'pro' | 'pack' | null = null

  // Always compute the guest device hash so it is stored on the queue row and
  // can be used for polling, regardless of VIP status.
  const ipHash = hashClientIp(requestClientIp(request))
  let deviceHash: string
  let setCookie: string | null = null
  let guest = false
  if (userId) {
    deviceHash = hashUserQuotaKey(userId)
  } else {
    const secret = guestQuotaSecret(env)
    if (!secret) return json({ error: 'analysis_not_configured' }, 503)
    const existing = verifyGuestCookieValue(readCookieValue(request.headers.get('cookie'), GUEST_COOKIE_NAME), secret)
    const token = existing ?? newGuestToken()
    if (!existing) setCookie = guestCookieHeader(token, secret, isSecureDeployment(env, request.url))
    deviceHash = hashGuestDeviceToken(token)
    guest = true
  }
  quotaIdentity = { deviceHash, ipHash, guest, setCookie }

  if (vipValid) {
    priority = 0
  } else {
    const baseQuery = 'select=id'
    const device = encodeURIComponent(deviceHash)
    const completedQuery = `${baseQuery}&guest_device_hash=eq.${device}&status=eq.completed&limit=${GUEST_LIMIT + 1}`
    const activeSince = encodeURIComponent(new Date(now.getTime() - GUEST_ACTIVE_WINDOW_MS).toISOString())
    const activeQuery = `${baseQuery}&guest_device_hash=eq.${device}&status=eq.pending&created_at=gte.${activeSince}&limit=1`
    const ip = encodeURIComponent(ipHash)
    const ipWindowSince = encodeURIComponent(new Date(now.getTime() - GUEST_IP_WINDOW_MS).toISOString())
    const ipWindowQuery = `${baseQuery}&guest_ip_hash=eq.${ip}&status=eq.completed&updated_at=gte.${ipWindowSince}&limit=${GUEST_IP_WINDOW_LIMIT + 1}`
    const burstSince = encodeURIComponent(new Date(now.getTime() - GUEST_IP_BURST_WINDOW_MS).toISOString())
    const burstQuery = `${baseQuery}&guest_ip_hash=eq.${ip}&updated_at=gte.${burstSince}&limit=${GUEST_IP_BURST_LIMIT + 1}`

    const queries = [completedQuery, activeQuery]
    if (guest) queries.push(ipWindowQuery, burstQuery)
    const results = await Promise.all(queries.map((query) => fetchUsageRows(fetcher, baseUrl, serviceKey, query)))
    if (results.some((rows) => rows === null)) {
    console.error(`[analyze] One or more quota queries returned null`, {
      serviceKey,
      completedQuery: completedQuery.slice(0, 200),
      activeQuery: activeQuery.slice(0, 200),
      ipWindowQuery: ipWindowQuery.slice(0, 200),
      burstQuery: burstQuery.slice(0, 200),
    })
    return json({ error: 'queue_unavailable' }, 502, cookieHeaders(setCookie))
  }
    const completed = results[0]!.length
    const active = results[1]!.length
    const ipWindow = guest ? results[2]!.length : 0
    const burst = guest ? results[3]!.length : 0

    if (completed >= GUEST_LIMIT) {
      return json({ error: 'quota_reached', message: QUOTA_REACHED_MESSAGE[payload.language], limit: GUEST_LIMIT, remaining_guest: 0 }, 429, cookieHeaders(setCookie))
    }
    if (active > 0) return json({ error: 'analysis_in_progress', message: ANALYSIS_IN_PROGRESS_MESSAGE[payload.language] }, 409, cookieHeaders(setCookie))
    if (guest && ipWindow >= GUEST_IP_WINDOW_LIMIT) {
      return json({ error: 'guest_ip_limit_reached', message: GUEST_IP_LIMIT_MESSAGE[payload.language] }, 429, cookieHeaders(setCookie))
    }
    if (guest && burst >= GUEST_IP_BURST_LIMIT) {
      return json({ error: 'rate_limited', message: GUEST_BURST_MESSAGE[payload.language] }, 429, cookieHeaders(setCookie))
    }
    remainingGuest = Math.max(0, GUEST_LIMIT - (completed + 1))
  }

  const responseHeaders = cookieHeaders(quotaIdentity?.setCookie ?? null)
  let insertResponse: Response
  try {
    insertResponse = await fetcher(`${baseUrl}/rest/v1/analysis_queue`, {
      method: 'POST',
      headers: { ...serviceAuth, 'content-type': 'application/json', prefer: 'return=representation' },
      body: JSON.stringify({
        user_id: userId,
        user_email: email || null,
        payload_hash: payloadHash,
        payload,
        priority,
        status: 'pending',
        ...(quotaSource ? { quota_source: quotaSource } : {}),
        ...(quotaIdentity?.guest ? { guest_device_hash: quotaIdentity.deviceHash, guest_ip_hash: quotaIdentity.ipHash } : {}),
      }),
      cache: 'no-store',
    })
  } catch (error) {
    console.error(`[analyze] Failed to create analysis queue: ${error instanceof Error ? error.message : error}`, {
      user_id: userId,
      payload_hash: payloadHash,
      serviceKey,
      env: {
        SUPABASE_URL: env.SUPABASE_URL,
        SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      }
    })
    return json({ error: 'queue_unavailable' }, 502, responseHeaders)
  }
  if (!insertResponse.ok) {
    console.error(`[analyze] InsertResponse not OK: ${insertResponse.status} ${insertResponse.statusText}`, {
      user_id: userId,
      payload_hash: payloadHash,
      serviceKey,
      env: {
        SUPABASE_URL: env.SUPABASE_URL,
        SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      }
    })
    return json({ error: 'queue_unavailable' }, 502, responseHeaders)
  }
  let inserted: unknown
  try { inserted = await insertResponse.json() } catch (error) {
    console.error(`[analyze] Failed to parse insertResponse JSON: ${error instanceof Error ? error.message : error}`, {
      user_id: userId,
      payload_hash: payloadHash,
      serviceKey,
      env: {
        SUPABASE_URL: env.SUPABASE_URL,
        SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      }
    })
    return json({ error: 'queue_unavailable' }, 502, responseHeaders)
  }
  const row = Array.isArray(inserted) ? inserted[0] : inserted
  if (!isRecord(row) || !textWithin(row.id, 200)) {
    console.error(`[analyze] Invalid insert response row: ${JSON.stringify(row)}`, {
      user_id: userId,
      user_email: email,
      payload_hash: payloadHash,
      serviceKey,
      env: {
        SUPABASE_URL: env.SUPABASE_URL,
        SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      }
    })
    return json({ error: 'queue_unavailable' }, 502, responseHeaders)
  }

  if (quotaIdentity) {
    let usageResponse: Response
    try {
      usageResponse = await fetcher(`${baseUrl}/rest/v1/guest_analysis_usage`, {
        method: 'POST',
        headers: { ...serviceAuth, 'content-type': 'application/json', prefer: 'return=minimal' },
        body: JSON.stringify({ job_id: row.id, device_hash: quotaIdentity.deviceHash, ip_hash: quotaIdentity.ipHash, status: 'pending' }),
        cache: 'no-store',
      })
    } catch (error) {
      console.error(`[analyze] Failed to record guest analysis usage: ${error instanceof Error ? error.message : error}`, {
        job_id: row.id,
        device_hash: quotaIdentity.deviceHash,
        ip_hash: quotaIdentity.ipHash,
        serviceKey,
        env: {
          SUPABASE_URL: env.SUPABASE_URL,
          SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
          SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
        }
      })
      await fetcher(`${baseUrl}/rest/v1/analysis_queue?id=eq.${encodeURIComponent(row.id)}`, { method: 'DELETE', headers: serviceAuth }).catch(() => undefined)
      return json({ error: 'queue_unavailable' }, 502, responseHeaders)
    }
    if (!usageResponse.ok) {
      // Never leave an uncounted job behind if its persistent quota entry could not be created.
      await fetcher(`${baseUrl}/rest/v1/analysis_queue?id=eq.${encodeURIComponent(row.id)}`, { method: 'DELETE', headers: serviceAuth }).catch(() => undefined)
      if (usageResponse.status === 409) return json({ error: 'analysis_in_progress', message: ANALYSIS_IN_PROGRESS_MESSAGE[payload.language] }, 409, responseHeaders)
      console.error(`[analyze] UsageResponse not OK: ${usageResponse.status} ${usageResponse.statusText}`, {
        job_id: row.id,
        device_hash: quotaIdentity.deviceHash,
        ip_hash: quotaIdentity.ipHash,
        serviceKey,
        env: {
          SUPABASE_URL: env.SUPABASE_URL,
          SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
          SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
        }
      })
      return json({ error: 'queue_unavailable' }, 502, responseHeaders)
    }
  }

  return json({
    job_id: row.id,
    remaining_today: remainingGuest,
    remaining_guest: remainingGuest,
    limit: GUEST_LIMIT,
  }, 202, responseHeaders)
}
