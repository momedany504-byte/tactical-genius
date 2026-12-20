import type { AnalysisPayload, AnalysisResult } from '@/domain/analysis'
import { readCloudSession } from '@/services/cloud/client'
import { getSelectedCloudWorkspace } from '@/services/cloud/sync'
import { analysisEvidenceIds, validateAnalysisResult } from './validation'

export class AnalysisClientError extends Error {
  readonly code: 'not-configured' | 'network' | 'invalid' | 'rate-limit'
  constructor(message: string, code: 'not-configured' | 'network' | 'invalid' | 'rate-limit' = 'network') { super(message); this.code = code }
}

export function analysisEndpoint(): string {
  return import.meta.env.VITE_TG_ANALYSIS_ENDPOINT?.trim() || '/api/analyze'
}

export async function requestAnalysis(payload: AnalysisPayload, signal?: AbortSignal): Promise<AnalysisResult> {
  let response: Response
  const session = readCloudSession()
  const organizationId = getSelectedCloudWorkspace()
  const authorizedPayload: AnalysisPayload = { ...payload, ...(organizationId ? { organizationId } : {}) }
  try {
    response = await fetch(analysisEndpoint(), { method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session.access_token}` } : {}) }, body: JSON.stringify(authorizedPayload), signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AnalysisClientError('Analysis is not available right now. Please try again in a moment.', 'network')
  }
  if (response.status === 404 || response.status === 501 || response.status === 503) throw new AnalysisClientError('Analysis is not available yet. Please check back later.', 'not-configured')
  if (response.status === 429) throw new AnalysisClientError('Too many requests for now. Please wait a moment and try again.', 'rate-limit')
  if (!response.ok) throw new AnalysisClientError('Analysis is not available right now. Please try again in a moment.', 'network')
  try { return validateAnalysisResult(await response.json(), analysisEvidenceIds(authorizedPayload), authorizedPayload.facts) }
  catch (error) { throw new AnalysisClientError(error instanceof Error ? error.message : 'The analysis could not be read. Please try again.', 'invalid') }
}
