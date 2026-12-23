import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ResultView } from '@/features/analyst/AnalystPage'
import { parseAnalysisQueueRow } from '../realtime'
import { buildQueuedAnalysisResult } from '../validation'
import { makeQueuedResult, makeTacticalOutput } from '@/test/analysisFixture'

// Mirrors the production row reported from Supabase: a completed Groq job with
// error_message NULL and the schema-version-2 payload in the jsonb `result`.
const COMPLETED_ROW = {
  id: 'e6c21f6a-e95a-49ff-870a-05401e95a1c3',
  user_id: 'user-1',
  payload: { schemaVersion: 1, language: 'en' },
  priority: 2,
  status: 'completed',
  provider_used: 'groq',
  attempts: 1,
  error_message: null,
  result: makeTacticalOutput(),
  created_at: '2026-12-23T10:00:00.000Z',
  updated_at: '2026-12-23T10:00:07.123456+00:00',
}

describe('completed analysis queue result', () => {
  it('parses a completed queue row and builds the validated render record', () => {
    const row = parseAnalysisQueueRow(COMPLETED_ROW)
    expect(row).not.toBeNull()
    expect(row).toMatchObject({
      id: COMPLETED_ROW.id,
      status: 'completed',
      provider_used: 'groq',
      error_message: null,
      result: COMPLETED_ROW.result,
    })

    const record = buildQueuedAnalysisResult(row!)
    expect(record.analysisId).toBe(COMPLETED_ROW.id)
    expect(record.provider).toBe('groq')
    expect(record.createdAt).toBe(COMPLETED_ROW.updated_at)
    expect(record.result).toEqual(COMPLETED_ROW.result)

    // The stored row's JSON result survives a JSON round-trip (PostgREST jsonb).
    const roundTripped = parseAnalysisQueueRow(JSON.parse(JSON.stringify(COMPLETED_ROW)))
    expect(buildQueuedAnalysisResult(roundTripped!).result).toEqual(COMPLETED_ROW.result)
  })

  it('falls back to an unknown provider and valid timestamp when row metadata is sparse', () => {
    const row = parseAnalysisQueueRow({ ...COMPLETED_ROW, provider_used: null, updated_at: '' })
    const record = buildQueuedAnalysisResult(row!)
    expect(record.provider).toBe('unknown')
    expect(Number.isFinite(Date.parse(record.createdAt))).toBe(true)
  })

  it('rejects a completed row whose stored result is missing or malformed', () => {
    const missing = parseAnalysisQueueRow({ ...COMPLETED_ROW, result: null })
    expect(() => buildQueuedAnalysisResult(missing!)).toThrow()
    const malformed = parseAnalysisQueueRow({ ...COMPLETED_ROW, result: { executive_summary: 'Only a summary' } })
    expect(() => buildQueuedAnalysisResult(malformed!)).toThrow()
  })

  it('renders every completed result section, a white-label analyst badge and RTL direction', () => {
    const record = buildQueuedAnalysisResult(parseAnalysisQueueRow(COMPLETED_ROW)!)
    const html = renderToStaticMarkup(createElement(ResultView, { record, language: 'en' }))
    expect(html).toContain('data-analysis-result')
    expect(html).toContain('dir="ltr"')
    expect(html).toContain('AI analyst')
    expect(html.toLowerCase()).not.toContain('groq')
    for (const section of [
      'Executive Summary',
      'Principles of Play',
      'In Possession',
      'Out of Possession',
      'Transitions',
      'Strengths and Gaps',
      'Player-by-Player Movements',
      'Actionable Tactical Solutions',
    ]) {
      expect(html, section).toContain(section)
    }
    expect(html).toContain(record.result.executive_summary)
    expect(html).toContain('Central overload in build-up')
    expect(html).toContain('Exposed space behind the left-back')
    expect(html).toContain('#9 Ali Hassan (ST)')
    expect(html).toContain(record.result.player_by_player_movements[0]!.exact_adjustment)
    expect(html).toContain(record.result.actionable_tactical_solutions[0]!.solution)

    const arabic = renderToStaticMarkup(createElement(ResultView, { record, language: 'ar' }))
    expect(arabic).toContain('dir="rtl"')
  })

  it('never renders raw provider names and keeps mixed Arabic/English player labels isolated in bdi', () => {
    const mixedLabel = '#78 محمد صلاح (GK)'
    const record = makeQueuedResult({
      provider: 'openrouter',
      result: makeTacticalOutput({
        player_by_player_movements: [{
          player_label: mixedLabel,
          current_role: 'حارس مرمى (GK)',
          off_ball_movement: 'Stand tall and scan the far post.',
          trigger: 'Opponent switches play',
          exact_adjustment: 'Shift two metres toward the near post.',
        }],
      }),
    })
    const html = renderToStaticMarkup(createElement(ResultView, { record, language: 'en' }))
    expect(html).toContain(`<bdi>${mixedLabel}</bdi>`)
    expect(html).toContain('<bdi>حارس مرمى (GK)</bdi>')
    expect(html).toContain('AI analyst')
    for (const providerName of ['gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'github', 'cloudflare']) {
      expect(html.toLowerCase(), providerName).not.toContain(providerName)
    }
  })
})
