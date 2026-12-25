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
  | 'daily-limit'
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

export const DAILY_ANALYSIS_LIMIT = 5
export const DAILY_LIMIT_EN_MESSAGE = 'Daily limit reached (3 AI analyses per 24 hours). Please try again after 24 hours or review your saved analyses.'
export const DAILY_LIMIT_AR_MESSAGE = 'وصلت للحد اليومي (3 تحليلات بالذكاء الاصطناعي كل 24 ساعة). يمكنك المحاولة بعد 24 ساعة أو مراجعة تحليلاتك المحفوظة.'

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
    response = await fetch(analysisEndpoint(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify(authorizedPayload),
      cache: 'no-store',
      credentials: 'omit',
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
    const fallback = payload.language === 'ar' ? DAILY_LIMIT_AR_MESSAGE : DAILY_LIMIT_EN_MESSAGE
    throw new AnalysisClientError(message || fallback, 'daily-limit', 429)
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
  const record = body as { job_id?: unknown; remaining_today?: unknown; cached?: unknown; result?: unknown }
  if (record.cached === true && record.result && typeof record.result === 'object' && !Array.isArray(record.result)) {
    try {
      const cachedRecord = buildQueuedAnalysisResult(record.result as Parameters<typeof buildQueuedAnalysisResult>[0])
      return { job_id: cachedRecord.analysisId, remaining_today: null, cached_record: cachedRecord }
    } catch {
      throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
    }
  }
  if (typeof record.job_id !== 'string' || !record.job_id.trim()) throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  const remaining = record.remaining_today
  if (remaining !== null && (typeof remaining !== 'number' || !Number.isFinite(remaining))) {
    throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  }
  return { job_id: record.job_id.trim(), remaining_today: remaining }
}
