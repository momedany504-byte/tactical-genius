import type { AnalysisResult } from '@/domain/analysis'
import type { QueuedAnalysisResult } from '@/domain/analysisQueue'
import { validateQueuedAnalysisResult } from './validation'
import {
  LEGACY_ANALYSIS_HISTORY_KEY,
  analysisHistoryKey,
  analysisHistoryV2Key,
  currentLocalScope,
  type LocalScope,
} from '@/services/persistence/scope'

const HISTORY_LIMIT = 20

const isResult = (value: unknown): value is AnalysisResult => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && (value as { schemaVersion?: unknown }).schemaVersion === 1

function parseList(raw: string | null): AnalysisResult[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(value) ? value.filter(isResult).slice(0, HISTORY_LIMIT) : []
  } catch { return [] }
}

function storageOrNull(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

export function readAnalysisHistory(scope: LocalScope = currentLocalScope()): AnalysisResult[] {
  try {
    return parseList(storageOrNull()?.getItem(analysisHistoryKey(scope)) ?? null)
  } catch { return [] }
}

/** Read the older unscoped history without modifying or deleting it. */
export function readLegacyAnalysisHistory(): AnalysisResult[] {
  try {
    return parseList(storageOrNull()?.getItem(LEGACY_ANALYSIS_HISTORY_KEY) ?? null)
  } catch { return [] }
}

export function replaceAnalysisHistory(results: readonly AnalysisResult[], scope: LocalScope = currentLocalScope()): void {
  try {
    storageOrNull()?.setItem(analysisHistoryKey(scope), JSON.stringify(results.filter(isResult).slice(0, HISTORY_LIMIT)))
  } catch { /* Best effort; the result stays visible in memory. */ }
}

export function saveAnalysisHistory(result: AnalysisResult, scope: LocalScope = currentLocalScope()): void {
  try {
    replaceAnalysisHistory([result, ...readAnalysisHistory(scope).filter((item) => item.analysisId !== result.analysisId)], scope)
  } catch { /* Best effort; the result stays visible in memory. */ }
}

/** Reads only schema-valid queued analysis results for the captured account/guest scope. */
export function readQueuedAnalysisHistory(scope: LocalScope = currentLocalScope()): QueuedAnalysisResult[] {
  try {
    const raw = storageOrNull()?.getItem(analysisHistoryV2Key(scope)) ?? null
    const value: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(value)) return []
    const results: QueuedAnalysisResult[] = []
    for (const item of value) {
      try { results.push(validateQueuedAnalysisResult(item)) } catch { /* Skip malformed records. */ }
      if (results.length >= HISTORY_LIMIT) break
    }
    return results
  } catch { return [] }
}

export function replaceQueuedAnalysisHistory(results: readonly QueuedAnalysisResult[], scope: LocalScope = currentLocalScope()): void {
  try {
    const valid = results.flatMap((item) => { try { return [validateQueuedAnalysisResult(item)] } catch { return [] } }).slice(0, HISTORY_LIMIT)
    storageOrNull()?.setItem(analysisHistoryV2Key(scope), JSON.stringify(valid))
  } catch { /* Best effort; the result stays visible in memory. */ }
}

export function saveQueuedAnalysisHistory(result: QueuedAnalysisResult, scope: LocalScope = currentLocalScope()): void {
  try {
    const valid = validateQueuedAnalysisResult(result)
    replaceQueuedAnalysisHistory([valid, ...readQueuedAnalysisHistory(scope).filter((item) => item.analysisId !== valid.analysisId)], scope)
  } catch { /* Best effort; the result stays visible in memory. */ }
}
