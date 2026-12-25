import { describe, expect, it } from 'vitest'
import { makeQueuedResult, makeTacticalOutput } from '@/test/analysisFixture'
import { DEFAULT_ANALYSIS_TEXT } from '@/domain/analysisQueue'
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

  it('normalizes a blank subordinate transition field in the nested tactical result', () => {
    const broken = makeTacticalOutput()
    broken.strengths = []
    ;(broken.principles_of_play.transitions as { defense_to_attack: string }).defense_to_attack = ''
    const validated = validateQueuedAnalysisResult({ ...makeQueuedResult(), result: broken })
    expect(validated.result.principles_of_play.transitions.defense_to_attack).toBe(DEFAULT_ANALYSIS_TEXT)
    expect(validated.result.strengths).toEqual([])
  })

  it('still rejects a nested result missing a required top-level section', () => {
    const broken = makeTacticalOutput()
    delete (broken as unknown as Record<string, unknown>).principles_of_play
    expect(() => validateQueuedAnalysisResult({ ...makeQueuedResult(), result: broken })).toThrow(/principles_of_play/)
  })
})
