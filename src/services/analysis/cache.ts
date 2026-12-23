import type { QueuedAnalysisResult } from '@/domain/analysisQueue'
import type { LocalScope } from '@/services/persistence/scope'
import { validateQueuedAnalysisResult } from './validation'

/** Local completed-analysis cache keyed by the SHA-256 payload fingerprint. */
export const ANALYSIS_CACHE_KEY_PREFIX = 'tg:analysis-cache:v1:'
const MAX_CACHE_ENTRIES = 40

export interface CachedAnalysisEntry {
  hash: string
  savedAt: string
  record: QueuedAnalysisResult
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

function scopeKey(scope: LocalScope | string): string {
  return typeof scope === 'string' ? scope : scope.key
}

export function analysisCacheKey(scope: LocalScope | string): string {
  return `${ANALYSIS_CACHE_KEY_PREFIX}${scopeKey(scope)}`
}

function readEntries(scope: LocalScope | string): CachedAnalysisEntry[] {
  let raw: string | null = null
  try { raw = storage()?.getItem(analysisCacheKey(scope)) ?? null } catch { return [] }
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const entries: CachedAnalysisEntry[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const candidate = item as { hash?: unknown; savedAt?: unknown; record?: unknown }
      if (typeof candidate.hash !== 'string' || !/^[a-f0-9]{64}$/i.test(candidate.hash)) continue
      try {
        const record = validateQueuedAnalysisResult(candidate.record)
        entries.push({ hash: candidate.hash.toLowerCase(), savedAt: typeof candidate.savedAt === 'string' ? candidate.savedAt : record.createdAt, record })
      } catch { /* Skip malformed cache entries. */ }
      if (entries.length >= MAX_CACHE_ENTRIES) break
    }
    return entries
  } catch { return [] }
}

function writeEntries(scope: LocalScope | string, entries: readonly CachedAnalysisEntry[]): boolean {
  const store = storage()
  if (!store) return false
  try {
    store.setItem(analysisCacheKey(scope), JSON.stringify(entries.slice(0, MAX_CACHE_ENTRIES)))
    return true
  } catch { return false }
}

export function readCachedAnalysis(scope: LocalScope | string, hash: string): QueuedAnalysisResult | null {
  const normalized = hash.trim().toLowerCase()
  if (!normalized) return null
  return readEntries(scope).find((entry) => entry.hash === normalized)?.record ?? null
}

export function saveCachedAnalysis(scope: LocalScope | string, hash: string, record: QueuedAnalysisResult): void {
  const normalized = hash.trim().toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(normalized)) return
  let valid: QueuedAnalysisResult
  try { valid = validateQueuedAnalysisResult(record) } catch { return }
  const entries = readEntries(scope).filter((entry) => entry.hash !== normalized && entry.record.analysisId !== valid.analysisId)
  const next = [{ hash: normalized, savedAt: new Date().toISOString(), record: valid }, ...entries]
  if (!writeEntries(scope, next)) {
    // Quota pressure: drop the oldest half and retry once.
    writeEntries(scope, next.slice(0, Math.max(1, Math.floor(MAX_CACHE_ENTRIES / 2))))
  }
}

export function clearAnalysisCache(scope: LocalScope | string): void {
  try { storage()?.removeItem(analysisCacheKey(scope)) } catch { /* Best-effort cache. */ }
}
