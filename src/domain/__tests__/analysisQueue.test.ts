import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ANALYSIS_TEXT,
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
    expect(() => validateTacticalAnalysisOutput(null)).toThrow(/could not be read/)
    expect(() => validateTacticalAnalysisOutput([])).toThrow(/could not be read/)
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

  it('fills missing or empty Principles of Play fields with safe defaults', () => {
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
        const empty = clone()
        const emptyPrinciples = empty.principles_of_play as Record<string, Record<string, unknown>>
        emptyPrinciples[phase]![key] = ''

        // Transition fields are coach-critical: never normalized to a placeholder.
        if (phase === 'transitions') {
          expect(() => validateTacticalAnalysisOutput(raw)).toThrow(`principles_of_play.${phase}.${key}`)
          expect(() => validateTacticalAnalysisOutput(empty)).toThrow(`principles_of_play.${phase}.${key}`)
          continue
        }

        const missing = validateTacticalAnalysisOutput(raw).principles_of_play as unknown as Record<string, Record<string, unknown>>
        expect(missing[phase]![key], `missing ${phase}.${key}`).toBe(DEFAULT_ANALYSIS_TEXT)
        const blank = validateTacticalAnalysisOutput(empty).principles_of_play as unknown as Record<string, Record<string, unknown>>
        expect(blank[phase]![key], `empty ${phase}.${key}`).toBe(DEFAULT_ANALYSIS_TEXT)
      }
    }

    // A wholly missing phase is also normalized field by field (non-transition fields only).
    for (const phase of ['in_possession', 'out_of_possession']) {
      const raw = clone()
      const principles = raw.principles_of_play as Record<string, unknown>
      delete principles[phase]
      const validated = validateTacticalAnalysisOutput(raw).principles_of_play as unknown as Record<string, Record<string, string>>
      for (const key of expected[phase]!) expect(validated[phase]![key]).toBe(DEFAULT_ANALYSIS_TEXT)
    }
  })

  it('fills missing or empty list-item text fields instead of rejecting the analysis', () => {
    const raw = clone()
    raw.strengths = [{ title: 'Only a title', detail: 'detail', exploitable_zone: '' }]
    const validatedStrength = validateTacticalAnalysisOutput(raw)
    expect(validatedStrength.strengths[0]?.exploitable_zone).toBe(DEFAULT_ANALYSIS_TEXT)
    expect(validatedStrength.strengths[0]?.title).toBe('Only a title')

    const missingField = clone()
    missingField.weaknesses_and_gaps = [{ title: 'Missing detail and zone' }]
    const validatedWeakness = validateTacticalAnalysisOutput(missingField)
    expect(validatedWeakness.weaknesses_and_gaps[0]).toEqual({
      title: 'Missing detail and zone',
      detail: DEFAULT_ANALYSIS_TEXT,
      vulnerability_zone: DEFAULT_ANALYSIS_TEXT,
    })

    const badSolution = clone()
    badSolution.actionable_tactical_solutions = [{ problem: 'p', solution: 's', expected_outcome: 5 }]
    expect(validateTacticalAnalysisOutput(badSolution).actionable_tactical_solutions[0]).toEqual({
      problem: 'p',
      solution: 's',
      expected_outcome: DEFAULT_ANALYSIS_TEXT,
    })
  })

  it('rejects malformed required list containers', () => {
    const notArray = clone()
    notArray.weaknesses_and_gaps = { title: 'x' }
    expect(() => validateTacticalAnalysisOutput(notArray)).toThrow(/array/)

    const nonObjectItem = clone()
    nonObjectItem.strengths = ['not an object']
    expect(() => validateTacticalAnalysisOutput(nonObjectItem)).toThrow(/must be an object/)

    const badMovementContainer = clone()
    badMovementContainer.player_by_player_movements = 'not an array'
    expect(() => validateTacticalAnalysisOutput(badMovementContainer)).toThrow(/player_by_player_movements must be an array/)
  })

  it('filters malformed player_by_player_movements entries while keeping valid ones', () => {
    const raw = clone()
    const valid = {
      player_label: '  #9 Ali Hassan (ST)  ',
      current_role: 'Pressing striker',
      off_ball_movement: 'Curve the press toward the away left centre-back.',
      trigger: 'Goalkeeper passes to the left centre-back',
      exact_adjustment: 'Shift 6 metres toward the left centre-back.',
    }
    raw.player_by_player_movements = [
      1,
      'not an object',
      null,
      ['also', 'not', 'an', 'object'],
      { player_label: '#9', current_role: 'ST', off_ball_movement: 'Run', trigger: 'Pass' },
      { ...valid, exact_adjustment: '   ' },
      { ...valid, trigger: 42 },
      valid,
    ]
    const validated = validateTacticalAnalysisOutput(raw)
    expect(validated.player_by_player_movements).toEqual([
      {
        player_label: '#9 Ali Hassan (ST)',
        current_role: 'Pressing striker',
        off_ball_movement: 'Curve the press toward the away left centre-back.',
        trigger: 'Goalkeeper passes to the left centre-back',
        exact_adjustment: 'Shift 6 metres toward the left centre-back.',
      },
    ])
    expect(validated.executive_summary).toBe(raw.executive_summary)

    // A list containing only malformed entries normalizes to an empty list instead of rejecting the analysis.
    const onlyBad = clone()
    onlyBad.player_by_player_movements = [1, 0, 'bad', null, {}, { player_label: '#9' }]
    expect(validateTacticalAnalysisOutput(onlyBad).player_by_player_movements).toEqual([])

    // The field itself must still be an array.
    const notArray = clone()
    notArray.player_by_player_movements = { player_label: '#9' }
    expect(() => validateTacticalAnalysisOutput(notArray)).toThrow(/player_by_player_movements must be an array/)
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
