import type { AnalysisPayload } from '@/domain/analysis'
import type { QueuedAnalysisResult } from '@/domain/analysisQueue'
import { readCloudSession } from '@/services/cloud/client'
import { getSelectedCloudWorkspace } from '@/services/cloud/sync'
import { currentLocalScope } from '@/services/persistence/scope'
import { readCachedAnalysis } from './cache'
import { hashAnalysisPayload } from './fingerprint'
import { buildQueuedAnalysisResult } from './validation'

export type AnalysisClientErrorCode =
  | 'not-configured'
  | 'network'
  | 'invalid'
  | 'unauthorized'
  | 'quota-reached'
  | 'in-progress'
  | 'rate-limit'

export class AnalysisClientError extends Error {
  readonly code: AnalysisClientErrorCode
  readonly status: number | null
  constructor(message: string, code: AnalysisClientErrorCode = 'network', status: number | null = null) {
    super(message)
    this.code = code
    this.status = status
  }
}

export interface AnalysisJobReceipt {
  job_id: string
  remaining_today: number | null
  /** Lifetime remaining allowance for non-admin callers; `null` for admins and cache hits. */
  remaining_guest?: number | null
  /** Present when an identical completed analysis was served from cache without a new job. */
  cached_record?: QueuedAnalysisResult
}

export function analysisEndpoint(): string {
  return import.meta.env.VITE_TG_ANALYSIS_ENDPOINT?.trim() || '/api/analyze'
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.clone().json()
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const message = (body as { message?: unknown }).message
      if (typeof message === 'string' && message.trim()) return message
    }
  } catch { /* Fall back to the localized client message. */ }
  return ''
}

export const QUOTA_REACHED_EN_MESSAGE = "You've used all analyses in your current plan. Upgrade to Pro or get a 25-analysis Pack to continue."
export const QUOTA_REACHED_AR_MESSAGE = 'استهلكت جميع التحليلات المتاحة في خطتك الحالية. ارتقِ إلى Pro أو احصل على باقة من 25 تحليلاً للمتابعة.'

/**
 * Checks the local completed-analysis cache first and only then enqueues a new
 * job. A cached hit never calls the network or creates a queue row.
 */
export async function enqueueAnalysis(payload: AnalysisPayload, signal?: AbortSignal): Promise<AnalysisJobReceipt> {
  const payloadHash = await hashAnalysisPayload(payload)
  const cached = readCachedAnalysis(currentLocalScope(), payloadHash)
  if (cached) return { job_id: cached.analysisId, remaining_today: null, cached_record: cached }
  const session = readCloudSession()
  const organizationId = getSelectedCloudWorkspace()
  const authorizedPayload: AnalysisPayload = {
    ...payload,
    ...(organizationId ? { organizationId } : {}),
    ...(payload.organizationId ? { organizationId: payload.organizationId } : {}),
  }
  let response: Response
  try {
    let vipToken: string | null = null
    try { vipToken = typeof window !== 'undefined' ? window.localStorage.getItem('tg:vip:token') : null } catch { /* best effort */ }
    response = await fetch(analysisEndpoint(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(session ? { authorization: `Bearer ${session.access_token}` } : {}),
        ...(vipToken ? { 'x-vip-token': vipToken } : {}),
      },
      body: JSON.stringify(authorizedPayload),
      cache: 'no-store',
      // Guests receive a signed HttpOnly device cookie from the analysis response.
      credentials: 'include',
      referrerPolicy: 'no-referrer',
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AnalysisClientError('Analysis is not available right now. Please try again in a moment.', 'network')
  }
  if (response.status === 401) throw new AnalysisClientError('Sign in to request a tactical analysis.', 'unauthorized', 401)
  if (response.status === 404 || response.status === 501 || response.status === 503) {
    throw new AnalysisClientError('Analysis is not available yet. Please check back later.', 'not-configured', response.status)
  }
  if (response.status === 429) {
    const message = await readErrorMessage(response)
    let errorCode = ''
    try {
      const body: unknown = await response.clone().json()
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        const value = (body as { error?: unknown }).error
        if (typeof value === 'string') errorCode = value
      }
    } catch { /* Fall back to a generic rate-limit message. */ }
    if (errorCode === 'quota_reached') throw new AnalysisClientError(message, 'quota-reached', 429)
    const fallback = payload.language === 'ar'
      ? 'طلبات كثيرة الآن. يُرجى الانتظار قليلاً ثم المحاولة مرة أخرى.'
      : 'Too many requests for now. Please wait a moment and try again.'
    throw new AnalysisClientError(message || fallback, 'rate-limit', 429)
  }
  if (response.status === 409) {
    const message = await readErrorMessage(response)
    throw new AnalysisClientError(message || 'An analysis is already pending for your account. Please wait for it to finish.', 'in-progress', 409)
  }
  if (response.status === 400 || response.status === 403 || response.status === 413) {
    throw new AnalysisClientError('The analysis request could not be accepted. Please review your setup and try again.', 'invalid', response.status)
  }
  if (!response.ok) throw new AnalysisClientError('Analysis is not available right now. Please try again in a moment.', 'network', response.status)
  let body: unknown
  try { body = await response.json() } catch { throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  const record = body as { job_id?: unknown; remaining_today?: unknown; remaining_guest?: unknown; cached?: unknown; result?: unknown }
  if (record.cached === true && record.result && typeof record.result === 'object' && !Array.isArray(record.result)) {
    try {
      const cachedRecord = buildQueuedAnalysisResult(record.result as Parameters<typeof buildQueuedAnalysisResult>[0])
      return { job_id: cachedRecord.analysisId, remaining_today: null, cached_record: cachedRecord }
    } catch {
      throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
    }
  }
  if (typeof record.job_id !== 'string' || !record.job_id.trim()) throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  const remainingGuest = record.remaining_guest === undefined ? null : record.remaining_guest
  if (remainingGuest !== null && (typeof remainingGuest !== 'number' || !Number.isFinite(remainingGuest))) {
    throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  }
  const remaining = record.remaining_today
  if (remaining !== null && (typeof remaining !== 'number' || !Number.isFinite(remaining))) {
    throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  }
  return { job_id: record.job_id.trim(), remaining_today: remaining, remaining_guest: remainingGuest }
}
