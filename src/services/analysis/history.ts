import type { AnalysisResult } from '@/domain/analysis'
import { LEGACY_ANALYSIS_HISTORY_KEY, analysisHistoryKey, currentLocalScope, type LocalScope } from '@/services/persistence/scope'

const isResult = (value: unknown): value is AnalysisResult => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && (value as { schemaVersion?: unknown }).schemaVersion === 1

function parseList(raw: string | null): AnalysisResult[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(value) ? value.filter(isResult).slice(0, 20) : []
  } catch { return [] }
}

export function readAnalysisHistory(scope: LocalScope = currentLocalScope()): AnalysisResult[] {
  try {
    return parseList(window.localStorage.getItem(analysisHistoryKey(scope)))
  } catch { return [] }
}

/** Read the older unscoped history without modifying or deleting it. */
export function readLegacyAnalysisHistory(): AnalysisResult[] {
  try {
    return parseList(window.localStorage.getItem(LEGACY_ANALYSIS_HISTORY_KEY))
  } catch { return [] }
}

export function replaceAnalysisHistory(results: readonly AnalysisResult[], scope: LocalScope = currentLocalScope()): void {
  try {
    window.localStorage.setItem(analysisHistoryKey(scope), JSON.stringify(results.filter(isResult).slice(0, 20)))
  } catch { /* Best effort; the result stays visible in memory. */ }
}

export function saveAnalysisHistory(result: AnalysisResult, scope: LocalScope = currentLocalScope()): void {
  try {
    replaceAnalysisHistory([result, ...readAnalysisHistory(scope).filter((item) => item.analysisId !== result.analysisId)], scope)
  } catch { /* Best effort; the result stays visible in memory. */ }
}
