import type { QueuedAnalysisResult, TacticalAnalysisOutput } from '@/domain/analysisQueue'
import { TACTICAL_ANALYSIS_SCHEMA_VERSION } from '@/domain/analysisQueue'

/** Valid schema-version-2 tactical output shared by domain, worker and history tests. */
export function makeTacticalOutput(overrides: Partial<TacticalAnalysisOutput> = {}): TacticalAnalysisOutput {
  return {
    executive_summary: 'Home 4-3-3 creates a 3v2 central overload while the away 4-4-2 stays compact between the lines.',
    principles_of_play: {
      in_possession: {
        width: 'Wingers hold the touchlines to stretch the away midfield four.',
        depth: 'Striker pins the last line and offers a run behind from the halfway line.',
        support_and_triangles: 'Central midfield forms a triangle with the ball-side full-back and winger.',
        penetration: 'Third-player combinations through the half-spaces break the first midfield line.',
        gk_build_up_role: 'Goalkeeper joins as the spare player to create a 3v2 build-up against two strikers.',
      },
      out_of_possession: {
        compactness: 'Midfield and defence keep less than 12 metres between lines in the middle third.',
        cover_and_balance: 'Weak-side full-back tucks in to cover the centre while the far winger balances.',
        pressing_traps: 'Direct the opponent full-back to the touchline trap triggered by the winger’s press.',
        rest_defense: 'Defenders hold a three-plus-one rest defence before every attacking throw-in.',
      },
      transitions: {
        attack_to_defense: 'Nearest three players counter-press for five seconds after losing possession in the final third.',
        defense_to_attack: 'First pass after winning the ball looks for the striker dropping to receive between lines.',
      },
    },
    strengths: [
      {
        title: 'Central overload in build-up',
        detail: 'The goalkeeper and two centre-backs create a 3v2 against the away strikers.',
        exploitable_zone: 'Defensive third, central corridor between the penalty box and halfway line',
      },
    ],
    weaknesses_and_gaps: [
      {
        title: 'Exposed space behind the left-back',
        detail: 'When the left-back advances, the left centre-back is isolated against the away right winger.',
        vulnerability_zone: 'Home defensive third, left channel outside the penalty area',
      },
    ],
    player_by_player_movements: [
      {
        player_label: '#9 Ali Hassan (ST)',
        current_role: 'Pressing striker',
        off_ball_movement: 'Curve the press toward the away left centre-back to cut the pass to midfield.',
        trigger: 'Goalkeeper passes to the left centre-back',
        exact_adjustment: 'Shift 6 metres toward the left centre-back and deny the return pass inside.',
      },
    ],
    actionable_tactical_solutions: [
      {
        problem: 'Away right winger isolates the home left-back after turnovers.',
        solution: 'Drop the left central midfielder 5 metres toward the left channel when the left-back advances.',
        expected_outcome: 'Restores a 2v1 defensive coverage on the left flank.',
      },
    ],
    ...overrides,
  }
}

export function makeQueuedResult(overrides: Partial<QueuedAnalysisResult> = {}): QueuedAnalysisResult {
  return {
    schemaVersion: TACTICAL_ANALYSIS_SCHEMA_VERSION,
    analysisId: 'job-1',
    createdAt: '2026-12-23T10:00:00.000Z',
    provider: 'gemini',
    result: makeTacticalOutput(),
    ...overrides,
  }
}
