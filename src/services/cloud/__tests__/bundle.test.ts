import { describe, expect, it } from 'vitest'
import { createInitialStudioState, activateFormat } from '@/store/studioState'
import { createPitchConfiguration } from '@/domain'
import { validateBundle } from '../bundle'

describe('cloud sync bundle pitch normalization', () => {
  it('syncs sessions with legacy or altered official 7-a-side markings using canonical values', () => {
    let state = createInitialStudioState({ sessionId: 'session-sync', now: '2026-12-20T00:00:00.000Z' })
    state = activateFormat(state, '7-a-side')
    const project = {
      schemaVersion: 1 as const,
      savedAt: '2026-12-20T00:00:00.000Z',
      data: { activeSessionId: state.session.id, sessions: [state.session], squads: [], formations: [] },
    }
    const sevenAside = project.data.sessions[0]!.workspaces['7-a-side']!
    sevenAside.pitch.markings.penaltyArea = { kind: 'box', depth: 10.97, width: 18.29 }
    sevenAside.pitch.markings.goal.width = 4.88

    const bundle = validateBundle({ schemaVersion: 1, project, simulations: [] })

    expect(bundle.project.data.sessions[0]!.workspaces['7-a-side']!.pitch.markings).toEqual(
      createPitchConfiguration('7-a-side', { standard: 'official' }).markings,
    )
  })
})
