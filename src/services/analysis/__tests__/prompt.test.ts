import { describe, expect, it } from 'vitest'
import type { AnalysisPayload } from '@/domain/analysis'
import { buildAnalysisPromptContext, buildTacticalAnalysisMessages, buildTacticalAnalysisSystemPrompt } from '../../../../server/analysisPrompt'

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
    expect(prompt).toContain('Pitch zones are named thirds and channels')
    expect(prompt).not.toContain('Global normalised coordinates')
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
      "goalkeeper's role in build-up",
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

  it('explicitly requires non-empty strings for every transitions field', () => {
    const prompt = buildTacticalAnalysisSystemPrompt('en')
    expect(prompt).toContain('principles_of_play.transitions.attack_to_defense')
    expect(prompt).toContain('principles_of_play.transitions.defense_to_attack')
    expect(prompt).toMatch(/TRANSITIONS RULE:[^\n]*non-empty strings/)
    expect(prompt).toMatch(/Never omit either field and never return "" for it/)
  })

  it('sends the system prompt plus the exact payload JSON for the selected language', () => {
    const payload = { schemaVersion: 1, language: 'ar', matchFormat: '7v7', teams: { home: { players: [] }, away: { players: [] } } } as unknown as AnalysisPayload
    const messages = buildTacticalAnalysisMessages(payload)
    expect(messages).toHaveLength(2)
    expect(messages[0]).toEqual({ role: 'system', content: buildTacticalAnalysisSystemPrompt('ar', buildAnalysisPromptContext(payload)) })
    expect(messages[1]?.role).toBe('user')
    expect(JSON.parse(messages[1]!.content)).toEqual(payload)
  })

  it('adds mode, pitch dimensions, equipment and simulation summary context for Training Drills', () => {
    const prompt = buildTacticalAnalysisSystemPrompt('en', {
      mode: 'training-drill', matchFormat: '11v11', lengthMeters: 105, widthMeters: 68,
      equipmentSummary: {
        total: 4, countsByType: { cone: 2, hurdle: 1, 'mini-goal': 1 },
        zones: { defensiveThird: 0, middleThird: 3, attackingThird: 1, leftChannel: 1, centralChannel: 2, rightChannel: 1 },
      },
      simulationSummary: { frameCount: 60, durationSeconds: 30, ballDistanceMeters: 42.5, passCount: 2, passChain: ['#9 Ali → #10 Omar'] },
    })
    expect(prompt).toContain('Mode: Training Drill.')
    expect(prompt).toContain('Pitch format: 11v11; dimensions: 105 m × 68 m.')
    expect(prompt).toContain('cone ×2, hurdle ×1, mini-goal ×1')
    expect(prompt).toContain('60 frame(s) over 30 seconds; ball travelled 42.5 m; 2 simulated pass(es)')
    expect(prompt).toContain('#9 Ali → #10 Omar')
    expect(prompt).toContain('MODE-SPECIFIC COACHING FOCUS — TRAINING DRILL')
    expect(prompt).toContain('drill objective')
    expect(prompt).toContain('progression and regression')
    expect(prompt).toContain('work-to-rest ratio')
    expect(prompt).toContain('space/equipment optimisation')
    // Existing Upgrade #8 coaching vocabulary remains in place.
    expect(prompt).toContain('Support and Triangles')
    expect(prompt).toContain('Write every human-readable string in clear, professional English')
  })

  it('adds match-tactic coaching focus and forwards context through messages', () => {
    const payload = {
      schemaVersion: 1, language: 'en', matchFormat: '7v7', format: '7-a-side',
      workspace: { pitch: { dimensions: { length: 60, width: 40 } } },
      equipment: [{ id: 'e1', type: 'cone', label: 'Cones', x: 0.5, y: 0.5, rotation: 0, color: '#F59E0B' }],
      facts: [], teams: { home: { name: 'Home', formation: '3-2-1', players: [] }, away: { name: 'Away', formation: '3-2-1', players: [] } },
    } as unknown as AnalysisPayload
    const messages = buildTacticalAnalysisMessages(payload)
    const system = messages[0]!.content
    expect(system).toContain('Pitch format: 7v7; dimensions: 60 m × 40 m.')
    expect(system).toContain('Mode: Training Drill.')
    expect(system).toContain('Equipment summary: 1 item(s) (cone ×1)')
    expect(system).toContain('No simulation frames were supplied. Do not invent simulated sequences or results.')
    expect(system).toContain('MODE-SPECIFIC COACHING FOCUS — TRAINING DRILL')
    const matchPrompt = buildTacticalAnalysisSystemPrompt('en', { mode: 'match-tactic', matchFormat: '11v11', lengthMeters: 105, widthMeters: 68 })
    expect(matchPrompt).toContain('MODE-SPECIFIC COACHING FOCUS — MATCH TACTIC')
    expect(matchPrompt).toContain('build-up structure, pressing triggers, compactness and spacing, offensive and defensive transitions, and key weaknesses')
    expect(matchPrompt).toContain('exact per-player adjustments')
    expect(JSON.parse(messages[1]!.content)).toEqual(payload)
  })
})
