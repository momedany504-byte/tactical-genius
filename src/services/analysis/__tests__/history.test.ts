import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeQueuedResult } from '@/test/analysisFixture'
import {
  GUEST_SCOPE,
  LEGACY_ANALYSIS_HISTORY_KEY,
  analysisHistoryV2Key,
  scopeForUserId,
} from '@/services/persistence/scope'
import {
  readLegacyAnalysisHistory,
  readQueuedAnalysisHistory,
  replaceQueuedAnalysisHistory,
  saveQueuedAnalysisHistory,
} from '../history'

function installStorage(): Map<string, string> {
  const data = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value) },
      removeItem: (key: string) => { data.delete(key) },
      clear: () => { data.clear() },
    },
  })
  return data
}

describe('queued analysis history (v2)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('saves validated results newest-first under the scope key and deduplicates by analysis id', () => {
    const data = installStorage()
    const account = scopeForUserId('user-1')
    const first = makeQueuedResult({ analysisId: 'job-1' })
    const second = makeQueuedResult({ analysisId: 'job-2', provider: 'groq' })
    const updatedFirst = makeQueuedResult({ analysisId: 'job-1', provider: 'mistral' })

    saveQueuedAnalysisHistory(first, account)
    saveQueuedAnalysisHistory(second, account)
    saveQueuedAnalysisHistory(updatedFirst, account)

    const saved = readQueuedAnalysisHistory(account)
    expect(saved.map((item) => item.analysisId)).toEqual(['job-1', 'job-2'])
    expect(saved[0]?.provider).toBe('mistral')
    expect(saved[1]?.provider).toBe('groq')
    expect(data.has(analysisHistoryV2Key(account))).toBe(true)
    expect(data.has(analysisHistoryV2Key(GUEST_SCOPE))).toBe(false)
    expect(readQueuedAnalysisHistory(GUEST_SCOPE)).toEqual([])
  })

  it('skips malformed stored records and keeps legacy schemaVersion 1 history untouched', () => {
    const data = installStorage()
    const account = scopeForUserId('user-1')
    const valid = makeQueuedResult({ analysisId: 'job-valid' })
    const legacy = { schemaVersion: 1, analysisId: 'legacy', createdAt: '2026-12-23T10:00:00.000Z', provider: { model: 'm' } }
    data.set(analysisHistoryV2Key(account), JSON.stringify([
      legacy,
      'nonsense',
      { ...valid, schemaVersion: 3 },
      { ...valid, analysisId: 'job-broken', result: { executive_summary: 'only summary' } },
      valid,
    ]))
    expect(readQueuedAnalysisHistory(account)).toEqual([valid])

    data.set(LEGACY_ANALYSIS_HISTORY_KEY, JSON.stringify([legacy]))
    expect(readLegacyAnalysisHistory()).toEqual([legacy])
    expect(data.get(LEGACY_ANALYSIS_HISTORY_KEY)).toContain('legacy')
  })

  it('survives corrupt JSON, non-array storage and unavailable storage', () => {
    const data = installStorage()
    data.set(analysisHistoryV2Key(GUEST_SCOPE), '{broken')
    expect(readQueuedAnalysisHistory(GUEST_SCOPE)).toEqual([])
    data.set(analysisHistoryV2Key(GUEST_SCOPE), JSON.stringify({ not: 'an array' }))
    expect(readQueuedAnalysisHistory(GUEST_SCOPE)).toEqual([])

    replaceQueuedAnalysisHistory([] as never, GUEST_SCOPE)
    expect(readQueuedAnalysisHistory(GUEST_SCOPE)).toEqual([])

    vi.stubGlobal('window', undefined)
    expect(readQueuedAnalysisHistory(GUEST_SCOPE)).toEqual([])
    expect(() => saveQueuedAnalysisHistory(makeQueuedResult(), GUEST_SCOPE)).not.toThrow()
  })

  it('drops invalid entries on bulk replace and caps the list at 20 results', () => {
    installStorage()
    const valid = makeQueuedResult()
    replaceQueuedAnalysisHistory([valid, { nonsense: true } as never], GUEST_SCOPE)
    expect(readQueuedAnalysisHistory(GUEST_SCOPE)).toEqual([valid])

    const many = Array.from({ length: 25 }, (_, index) => makeQueuedResult({ analysisId: `job-${index}` }))
    replaceQueuedAnalysisHistory(many, GUEST_SCOPE)
    const stored = readQueuedAnalysisHistory(GUEST_SCOPE)
    expect(stored).toHaveLength(20)
    expect(stored[0]?.analysisId).toBe('job-0')
    expect(stored[19]?.analysisId).toBe('job-19')
  })

  it('does not persist an invalid result passed to saveQueuedAnalysisHistory', () => {
    const data = installStorage()
    const bad = { ...makeQueuedResult(), result: { executive_summary: '' } } as never
    expect(() => saveQueuedAnalysisHistory(bad, GUEST_SCOPE)).not.toThrow()
    expect(data.has(analysisHistoryV2Key(GUEST_SCOPE))).toBe(false)
  })
})
