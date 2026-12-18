import { describe, expect, it } from 'vitest'
import { createInitialStudioState } from '@/store/studioState'
import { buildTacticalFacts } from '../facts'
import { validateAnalysisResult } from '../validation'

describe('grounded tactical analysis', () => {
  it('builds facts from an empty real workspace without invented players', () => {
    const state = createInitialStudioState()
    const facts = buildTacticalFacts(state.session.workspaces['11-a-side']!, state.squads)
    expect(facts.find((fact) => fact.id === 'home-players')?.value).toBe(0)
    expect(facts.find((fact) => fact.id === 'away-players')?.value).toBe(0)
    expect(facts.every((fact) => fact.evidence.every((item) => item.id))).toBe(true)
  })

  it('accepts a structured, evidence-linked response', () => {
    const result = validateAnalysisResult({
      schemaVersion: 1,
      analysisId: 'ana_test',
      createdAt: new Date().toISOString(),
      provider: { model: 'test-model', version: 'test-1' },
      disclaimer: 'Decision support only.',
      facts: [{ id: 'fact-1', label: 'Players', value: 2, unit: 'players', evidence: [{ kind: 'workspace', id: '11-a-side', label: 'Workspace' }] }],
      findings: [{ id: 'finding-1', category: 'positioning', severity: 'info', title: 'Review shape', explanation: 'The supplied setup has two assigned players.', recommendation: 'Review the remaining slots.', evidence: [{ kind: 'fact', id: 'fact-1', label: 'Players' }], assumptions: ['This is a setup review.'] }],
    })
    expect(result.findings[0]?.evidence[0]?.id).toBe('fact-1')
  })

  it('rejects malformed or uncontrolled provider output', () => {
    expect(() => validateAnalysisResult({ schemaVersion: 1, findings: [], facts: [] })).toThrow()
    expect(() => validateAnalysisResult({ schemaVersion: 1, analysisId: 'a', createdAt: 'now', provider: { model: 'm', version: '1' }, disclaimer: 'd', facts: [], findings: [{ id: 'f', category: 'made-up', severity: 'info', title: 'x', explanation: 'x', recommendation: 'x', evidence: [], assumptions: [] }] })).toThrow()
  })

  it('rejects evidence IDs that were not present in the request', () => {
    const state = createInitialStudioState()
    const workspace = state.session.workspaces['11-a-side']!
    const facts = buildTacticalFacts(workspace, state.squads)
    expect(() => validateAnalysisResult({
      schemaVersion: 1,
      analysisId: 'ana_unknown_evidence',
      createdAt: new Date().toISOString(),
      provider: { model: 'test-model', version: 'test-1' },
      disclaimer: 'Decision support only.',
      facts,
      findings: [{ id: 'finding-1', category: 'positioning', severity: 'info', title: 'Review shape', explanation: 'Unsupported evidence.', recommendation: 'Review.', evidence: [{ kind: 'player', id: 'player_not_in_workspace', label: 'Invented player' }], assumptions: [] }],
    }, new Set(facts.flatMap((fact) => [fact.id, ...fact.evidence.map((item) => item.id)])), facts)).toThrow(/not supplied/)
  })
})
