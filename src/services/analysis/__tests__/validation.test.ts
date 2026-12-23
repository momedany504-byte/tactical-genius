import { describe, expect, it } from 'vitest'
import { makeQueuedResult, makeTacticalOutput } from '@/test/analysisFixture'
import { validateQueuedAnalysisResult } from '../validation'

describe('queued analysis result validation', () => {
  it('accepts a complete schemaVersion 2 result', () => {
    const record = makeQueuedResult()
    expect(validateQueuedAnalysisResult(record)).toEqual(record)
  })

  it('rejects legacy or malformed envelopes', () => {
    expect(() => validateQueuedAnalysisResult(null)).toThrow(/supported schema/)
    expect(() => validateQueuedAnalysisResult({ ...makeQueuedResult(), schemaVersion: 1 })).toThrow(/supported schema/)
    expect(() => validateQueuedAnalysisResult({ ...makeQueuedResult(), analysisId: ' ' })).toThrow(/supported schema/)
    expect(() => validateQueuedAnalysisResult({ ...makeQueuedResult(), provider: '' })).toThrow(/supported schema/)
    expect(() => validateQueuedAnalysisResult({ ...makeQueuedResult(), createdAt: 'not-a-date' })).toThrow(/creation date/)
  })

  it('validates the nested tactical result strictly', () => {
    const broken = makeTacticalOutput()
    broken.strengths = []
    ;(broken.principles_of_play.transitions as { defense_to_attack: string }).defense_to_attack = ''
    expect(() => validateQueuedAnalysisResult({ ...makeQueuedResult(), result: broken })).toThrow(/defense_to_attack/)
  })
})
