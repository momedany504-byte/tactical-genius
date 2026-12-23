import { describe, expect, it } from 'vitest'
import type { AnalysisPayload } from '@/domain/analysis'
import { buildTacticalAnalysisMessages, buildTacticalAnalysisSystemPrompt } from '../../../../server/analysisPrompt'

const CONTRACT_KEYS = [
  'executive_summary',
  'principles_of_play',
  'in_possession',
  'width',
  'depth',
  'support_and_triangles',
  'penetration',
  'gk_build_up_role',
  'out_of_possession',
  'compactness',
  'cover_and_balance',
  'pressing_traps',
  'rest_defense',
  'transitions',
  'attack_to_defense',
  'defense_to_attack',
  'strengths',
  'exploitable_zone',
  'weaknesses_and_gaps',
  'vulnerability_zone',
  'player_by_player_movements',
  'player_label',
  'current_role',
  'off_ball_movement',
  'trigger',
  'exact_adjustment',
  'actionable_tactical_solutions',
  'problem',
  'solution',
  'expected_outcome',
]

describe('shared tactical analysis prompt', () => {
  it('frames the analyst as an elite UEFA Pro / FIFA Performance analyst with strict grounding', () => {
    const prompt = buildTacticalAnalysisSystemPrompt('en')
    expect(prompt).toContain('UEFA Pro')
    expect(prompt).toContain('FIFA Performance Analyst')
    expect(prompt).toContain('Analyse ONLY the supplied tactical setup')
    expect(prompt).toContain('Zero generic football fluff')
    expect(prompt).toContain('Global normalised coordinates')
    expect(prompt).toContain('matchFormat')
    expect(prompt).toContain('11v11')
    expect(prompt).toContain('5v5-futsal')
    expect(prompt).toContain('equipment')
    expect(prompt).toContain('return ONLY one valid JSON object')
  })

  it('names every Principle of Play in the shared vocabulary', () => {
    const prompt = buildTacticalAnalysisSystemPrompt('en')
    for (const principle of [
      'Width',
      'Depth',
      'Support and Triangles',
      'Mobility',
      'Penetration',
      'Numerical Superiority',
      'goalkeeper’s role in build-up',
      'Compactness',
      'Delay',
      'Cover and Balance',
      'Pressing Traps',
      'Rest Defense',
      'Attack-to-defense',
      'Defense-to-attack',
    ]) {
      expect(prompt, principle).toContain(principle)
    }
  })

  it('embeds the exact JSON contract with every required field', () => {
    const prompt = buildTacticalAnalysisSystemPrompt('en')
    const line = prompt.split('\n').find((entry) => entry.startsWith('{"executive_summary"'))
    expect(line).toBeDefined()
    const contract = JSON.parse(line!) as Record<string, unknown>
    expect(Object.keys(contract)).toEqual([
      'executive_summary',
      'principles_of_play',
      'strengths',
      'weaknesses_and_gaps',
      'player_by_player_movements',
      'actionable_tactical_solutions',
    ])
    for (const key of CONTRACT_KEYS) expect(prompt).toContain(`"${key}"`)
    const principles = contract.principles_of_play as Record<string, Record<string, string>>
    expect(Object.keys(principles.in_possession!)).toEqual([
      'width', 'depth', 'support_and_triangles', 'penetration', 'gk_build_up_role',
    ])
    expect(Object.keys(principles.out_of_possession!)).toEqual([
      'compactness', 'cover_and_balance', 'pressing_traps', 'rest_defense',
    ])
    expect(Object.keys(principles.transitions!)).toEqual(['attack_to_defense', 'defense_to_attack'])
  })

  it('requires the response to match the payload language', () => {
    const english = buildTacticalAnalysisSystemPrompt('en')
    expect(english).toContain('The payload language is English ("en")')
    expect(english).toContain('Write every human-readable string in clear, professional English')
    expect(english).not.toContain('natural, complete Arabic')

    const arabic = buildTacticalAnalysisSystemPrompt('ar')
    expect(arabic).toContain('The payload language is Arabic ("ar")')
    expect(arabic).toContain('Write every human-readable string in natural, complete Arabic')
    expect(arabic).not.toContain('Write every human-readable string in clear, professional English')
  })

  it('sends the system prompt plus the exact payload JSON for the selected language', () => {
    const payload = { schemaVersion: 1, language: 'ar', matchFormat: '7v7', teams: { home: { players: [] }, away: { players: [] } } } as unknown as AnalysisPayload
    const messages = buildTacticalAnalysisMessages(payload)
    expect(messages).toHaveLength(2)
    expect(messages[0]).toEqual({ role: 'system', content: buildTacticalAnalysisSystemPrompt('ar') })
    expect(messages[1]?.role).toBe('user')
    expect(JSON.parse(messages[1]!.content)).toEqual(payload)
  })
})
