import type { AnalysisPayload } from '@/domain/analysis'
import { readCloudSession } from '@/services/cloud/client'
import { getSelectedCloudWorkspace } from '@/services/cloud/sync'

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

/** Enqueues analysis and returns immediately; results arrive through Realtime or polling. */
export async function enqueueAnalysis(payload: AnalysisPayload, signal?: AbortSignal): Promise<AnalysisJobReceipt> {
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
    throw new AnalysisClientError(message || 'Daily analysis limit reached. Your limit resets tomorrow (UTC).', 'daily-limit', 429)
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
  const record = body as { job_id?: unknown; remaining_today?: unknown }
  if (typeof record.job_id !== 'string' || !record.job_id.trim()) throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  const remaining = record.remaining_today
  if (remaining !== null && (typeof remaining !== 'number' || !Number.isFinite(remaining))) {
    throw new AnalysisClientError('The analysis response could not be read. Please try again.', 'invalid', response.status)
  }
  return { job_id: record.job_id.trim(), remaining_today: remaining }
}
