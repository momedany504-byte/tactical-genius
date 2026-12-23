import { ANALYSIS_CATEGORIES, ANALYSIS_SCHEMA_VERSION, ANALYSIS_SEVERITIES } from '../../domain/analysis.js'
import type { AnalysisPayload, AnalysisResult, TacticalFact } from '../../domain/analysis.js'
import { TACTICAL_ANALYSIS_SCHEMA_VERSION, validateTacticalAnalysisOutput } from '../../domain/analysisQueue.js'
import type { AnalysisQueueRow, QueuedAnalysisResult } from '../../domain/analysisQueue.js'

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isNonBlank = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const evidence = (value: unknown): boolean => isObject(value) && isText(value.kind) && isText(value.id) && isText(value.label)

export function analysisEvidenceIds(payload: AnalysisPayload): Set<string> {
  const ids = new Set<string>([payload.sessionId, ...payload.facts.map((fact) => fact.id), ...payload.facts.flatMap((fact) => fact.evidence.map((item) => item.id))])
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return }
    if (!isObject(value)) return
    for (const [key, item] of Object.entries(value)) {
      if ((key === 'id' || key.endsWith('Id')) && typeof item === 'string' && item.length > 0) ids.add(item)
      visit(item)
    }
  }
  visit(payload.workspace)
  visit(payload.runSummary)
  return ids
}

export function validateAnalysisResult(value: unknown, allowedEvidenceIds?: ReadonlySet<string>, expectedFacts?: TacticalFact[]): AnalysisResult {
  if (!isObject(value) || value.schemaVersion !== ANALYSIS_SCHEMA_VERSION || !isText(value.analysisId) || !isText(value.createdAt) || !isObject(value.provider) || !isText(value.provider.model) || !isText(value.provider.version) || !isText(value.disclaimer) || !Array.isArray(value.facts) || !Array.isArray(value.findings)) throw new Error('The analysis response does not match the supported schema.')
  for (const item of value.facts) {
    if (!isObject(item) || !isText(item.id) || !isText(item.label) || typeof item.value !== 'number' || !['players', 'metres', 'degrees', 'count', 'ratio'].includes(String(item.unit)) || !Array.isArray(item.evidence) || !item.evidence.every(evidence)) throw new Error('The analysis response contains an invalid fact.')
  }
  for (const item of value.findings) {
    if (!isObject(item) || !isText(item.id) || !ANALYSIS_CATEGORIES.includes(item.category as never) || !ANALYSIS_SEVERITIES.includes(item.severity as never) || !isText(item.title) || !isText(item.explanation) || !isText(item.recommendation) || !Array.isArray(item.evidence) || !item.evidence.every(evidence) || !Array.isArray(item.assumptions) || !item.assumptions.every(isText)) throw new Error('The analysis response contains an invalid finding.')
    if (allowedEvidenceIds && item.evidence.some((entry) => !isObject(entry) || !allowedEvidenceIds.has(String(entry.id)))) throw new Error('The analysis response cites evidence that was not supplied in the request.')
  }
  if (expectedFacts && JSON.stringify(value.facts) !== JSON.stringify(expectedFacts)) throw new Error('The analysis response changed the supplied numeric facts.')
  return structuredClone(value as unknown as AnalysisResult)
}

/** Strictly validates a queued schemaVersion 2 result before it is rendered or saved locally. */
export function validateQueuedAnalysisResult(value: unknown): QueuedAnalysisResult {
  if (!isObject(value) || value.schemaVersion !== TACTICAL_ANALYSIS_SCHEMA_VERSION || !isNonBlank(value.analysisId) || !isNonBlank(value.createdAt) || !isNonBlank(value.provider)) {
    throw new Error('The analysis response does not match the supported schema.')
  }
  const createdAt = value.createdAt.trim()
  if (!Number.isFinite(Date.parse(createdAt))) throw new Error('The analysis response has an invalid creation date.')
  return {
    schemaVersion: TACTICAL_ANALYSIS_SCHEMA_VERSION,
    analysisId: value.analysisId.trim(),
    createdAt,
    provider: value.provider.trim(),
    result: validateTacticalAnalysisOutput(value.result),
  }
}

/** Converts a completed analysis_queue row into the validated record rendered and saved by the UI. */
export function buildQueuedAnalysisResult(
  row: Pick<AnalysisQueueRow, 'id' | 'provider_used' | 'created_at' | 'updated_at' | 'result'>,
): QueuedAnalysisResult {
  const rawDate = row.updated_at || row.created_at
  const createdAt = Number.isFinite(Date.parse(rawDate)) ? rawDate : new Date().toISOString()
  return validateQueuedAnalysisResult({
    schemaVersion: TACTICAL_ANALYSIS_SCHEMA_VERSION,
    analysisId: row.id,
    createdAt,
    provider: row.provider_used?.trim() || 'unknown',
    result: row.result,
  })
}

export function validateTacticalFacts(facts: TacticalFact[]): void {
  for (const item of facts) if (!item.id || !item.label || !Number.isFinite(item.value) || !item.evidence.every((entry) => entry.id && entry.label)) throw new Error('Analysis facts must be grounded in identified workspace entities.')
}
