import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AnalysisPayload } from '@/domain/analysis'
import { makeQueuedResult } from '@/test/analysisFixture'
import { analysisCacheKey, clearAnalysisCache, readCachedAnalysis, saveCachedAnalysis } from '../cache'
import { canonicalJson, hashAnalysisPayload, normalizeFramesForDigest, sha256Canonical } from '../fingerprint'

function makePayload(overrides: Partial<AnalysisPayload> = {}): AnalysisPayload {
  return {
    schemaVersion: 1, sessionId: 'session-1', sessionName: 'Match plan', format: '11-a-side', matchFormat: '11v11',
    workspace: { pitch: { dimensions: { length: 105, width: 68 } }, drawings: [] },
    facts: [], language: 'en', mode: 'match-tactic',
    pitch: { format: '11v11', lengthMeters: 105, widthMeters: 68 },
    teams: {
      home: {
        name: 'Home', formation: '4-3-3',
        players: [
          { id: 'p2', name: 'Omar Saleh', number: 10, role: 'Midfielder', position: 'CM', slot: 'CM', duty: 'support', x: 0.5, y: 0.5 },
          { id: 'p1', name: 'Ali Hassan', number: 9, role: 'Striker', position: 'ST', slot: 'ST', duty: 'attack', x: 0.75, y: 0.4 },
        ],
      },
      away: { name: 'Away', formation: '4-4-2', players: [] },
    },
    equipment: [
      { id: 'eq-b', type: 'hurdle', label: 'Hurdles', x: 0.5, y: 0.2, rotation: 0, color: '#FDE047' },
      { id: 'eq-a', type: 'cone', label: 'Cones', x: 0.3, y: 0.4, rotation: 30, color: '#F59E0B' },
    ],
    ...overrides,
  }
}

describe('analysis payload fingerprint', () => {
  it('produces a stable SHA-256 hex digest independent of player/equipment order', async () => {
    const first = await hashAnalysisPayload(makePayload())
    expect(first).toMatch(/^[a-f0-9]{64}$/)
    const reordered = makePayload()
    reordered.teams.home.players = [...reordered.teams.home.players].reverse()
    reordered.equipment = [...reordered.equipment!].reverse()
    await expect(hashAnalysisPayload(reordered)).resolves.toBe(first)
    await expect(hashAnalysisPayload(makePayload({ sessionId: 'another-session', sessionName: 'Another' }))).resolves.toBe(first)
  })

  it('changes when language, mode, positions, equipment or simulation frames change', async () => {
    const base = await hashAnalysisPayload(makePayload())
    const variants: AnalysisPayload[] = [
      makePayload({ language: 'ar' }),
      makePayload({ mode: 'training-drill' }),
      (() => { const p = makePayload(); p.teams.home.players[0]!.x = 0.51; return p })(),
      (() => { const p = makePayload(); p.equipment = [p.equipment![0]!]; return p })(),
      makePayload({ simulationSummary: { frameCount: 2, durationSeconds: 0.5, ballDistanceMeters: 1, ballStart: { x: 1, y: 2 }, passCount: 0, passChain: [], frameDigest: 'b'.repeat(64) } }),
    ]
    for (const variant of variants) expect(await hashAnalysisPayload(variant)).not.toBe(base)
  })

  it('normalizes frame sequences deterministically and hashes canonical JSON', async () => {
    const frames = [
      { tick: 0, time: 0, ball: { x: 0, y: 0 }, possession: 'home' as const, carrierId: null, players: [{ id: 'b', x: 1.123456, y: 2 }, { id: 'a', x: 3, y: 4 }] },
      { tick: 1, time: 0.5, ball: { x: 3, y: 0 }, possession: 'home' as const, carrierId: 'a', players: [] },
    ]
    const reversedPlayers = structuredClone(frames)
    reversedPlayers[0]!.players.reverse()
    expect(normalizeFramesForDigest(frames)).toEqual(normalizeFramesForDigest(reversedPlayers))
    await expect(sha256Canonical(normalizeFramesForDigest(frames))).resolves.toBe(await sha256Canonical(normalizeFramesForDigest(reversedPlayers)))
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}')
  })
})

describe('local analysis cache', () => {
  const storage = new Map<string, string>()
  const scope = { kind: 'guest' as const, key: 'guest' as const }

  afterEach(() => { vi.unstubAllGlobals(); storage.clear() })
  function installStorage() {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value) },
        removeItem: (key: string) => { storage.delete(key) },
      },
    })
  }

  it('stores and returns a validated completed record by hash, replacing duplicates and clearing on demand', async () => {
    installStorage()
    const hash = await sha256Canonical({ tactic: 'one' })
    const record = makeQueuedResult({ analysisId: 'cached-1' })
    saveCachedAnalysis(scope, hash, record)
    expect(readCachedAnalysis(scope, hash)).toEqual(record)
    expect(storage.get(analysisCacheKey(scope))).toBeTruthy()
    const replacement = makeQueuedResult({ analysisId: 'cached-2' })
    saveCachedAnalysis(scope, hash, replacement)
    expect(readCachedAnalysis(scope, hash)?.analysisId).toBe('cached-2')
    clearAnalysisCache(scope)
    expect(readCachedAnalysis(scope, hash)).toBeNull()
  })

  it('ignores malformed cache entries and invalid hashes', () => {
    installStorage()
    const hash = 'a'.repeat(64)
    storage.set(analysisCacheKey(scope), JSON.stringify([{ hash, savedAt: '', record: { broken: true } }, { hash: 'nope', record: {} }]))
    expect(readCachedAnalysis(scope, hash)).toBeNull()
    saveCachedAnalysis(scope, 'not-a-hash', makeQueuedResult())
    expect(storage.get(analysisCacheKey(scope))).toContain('broken')
  })
})
