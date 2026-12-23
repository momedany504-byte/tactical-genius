import { describe, expect, it } from 'vitest'
import {
  TACTICAL_ANALYSIS_SCHEMA_VERSION,
  isAnalysisJobStatus,
  validateTacticalAnalysisOutput,
} from '../analysisQueue'
import { makeTacticalOutput } from '@/test/analysisFixture'

const clone = (): Record<string, unknown> => JSON.parse(JSON.stringify(makeTacticalOutput())) as Record<string, unknown>

describe('tactical analysis output schema (v2)', () => {
  it('validates a complete output, trims strings and drops unknown fields', () => {
    const input = makeTacticalOutput()
    const withExtras: Record<string, unknown> = { ...clone(), extra: 'ignored', executive_summary: `  ${input.executive_summary}  ` }
    const principles = withExtras.principles_of_play as { in_possession: Record<string, unknown> }
    principles.in_possession.unknown_principle = 'ignored'
    const validated = validateTacticalAnalysisOutput(withExtras)
    expect(validated).toEqual(input)
    expect(validated).not.toHaveProperty('extra')
    expect(validated.principles_of_play.in_possession).not.toHaveProperty('unknown_principle')
    expect(TACTICAL_ANALYSIS_SCHEMA_VERSION).toBe(2)
  })

  it('rejects non-objects and missing or blank required sections', () => {
    expect(() => validateTacticalAnalysisOutput(null)).toThrow(/JSON object/)
    expect(() => validateTacticalAnalysisOutput([])).toThrow(/JSON object/)
    for (const key of [
      'executive_summary',
      'principles_of_play',
      'strengths',
      'weaknesses_and_gaps',
      'player_by_player_movements',
      'actionable_tactical_solutions',
    ]) {
      const missing = clone()
      delete missing[key]
      expect(() => validateTacticalAnalysisOutput(missing), `missing ${key}`).toThrow()
    }
    const blank = clone()
    blank.executive_summary = '   '
    expect(() => validateTacticalAnalysisOutput(blank)).toThrow(/executive_summary/)
  })

  it('requires every Principles of Play field across the three phases', () => {
    const expected: Record<string, string[]> = {
      in_possession: ['width', 'depth', 'support_and_triangles', 'penetration', 'gk_build_up_role'],
      out_of_possession: ['compactness', 'cover_and_balance', 'pressing_traps', 'rest_defense'],
      transitions: ['attack_to_defense', 'defense_to_attack'],
    }
    for (const [phase, keys] of Object.entries(expected)) {
      for (const key of keys) {
        const raw = clone()
        const principles = raw.principles_of_play as Record<string, Record<string, unknown>>
        delete principles[phase]![key]
        expect(() => validateTacticalAnalysisOutput(raw), `missing ${phase}.${key}`).toThrow()
        const empty = clone()
        const emptyPrinciples = empty.principles_of_play as Record<string, Record<string, unknown>>
        emptyPrinciples[phase]![key] = ''
        expect(() => validateTacticalAnalysisOutput(empty), `empty ${phase}.${key}`).toThrow()
      }
    }
  })

  it('rejects lists with missing or empty item fields', () => {
    const raw = clone()
    raw.strengths = [{ title: 'Only a title', detail: 'detail', exploitable_zone: '' }]
    expect(() => validateTacticalAnalysisOutput(raw)).toThrow(/exploitable_zone/)

    const notArray = clone()
    notArray.weaknesses_and_gaps = { title: 'x' }
    expect(() => validateTacticalAnalysisOutput(notArray)).toThrow(/array/)

    const badPlayer = clone()
    badPlayer.player_by_player_movements = [{ player_label: '#9', current_role: 'ST', off_ball_movement: 'Run', trigger: 'Pass' }]
    expect(() => validateTacticalAnalysisOutput(badPlayer)).toThrow(/exact_adjustment/)

    const badSolution = clone()
    badSolution.actionable_tactical_solutions = [{ problem: 'p', solution: 's', expected_outcome: 5 }]
    expect(() => validateTacticalAnalysisOutput(badSolution)).toThrow(/expected_outcome/)
  })

  it('enforces size limits on summaries, fields and lists', () => {
    const hugeSummary = clone()
    hugeSummary.executive_summary = 'a'.repeat(8001)
    expect(() => validateTacticalAnalysisOutput(hugeSummary)).toThrow(/too long/)

    const hugeField = clone()
    ;(hugeField.principles_of_play as { in_possession: { width: string } }).in_possession.width = 'a'.repeat(2001)
    expect(() => validateTacticalAnalysisOutput(hugeField)).toThrow(/too long/)

    const tooMany = clone()
    tooMany.strengths = Array.from({ length: 61 }, () => ({ title: 't', detail: 'd', exploitable_zone: 'z' }))
    expect(() => validateTacticalAnalysisOutput(tooMany)).toThrow(/too many/)
  })

  it('recognises the four persisted queue statuses only', () => {
    for (const status of ['pending', 'processing', 'completed', 'failed']) expect(isAnalysisJobStatus(status)).toBe(true)
    for (const status of ['queued', 'done', '', null, undefined, 1]) expect(isAnalysisJobStatus(status)).toBe(false)
  })
})
