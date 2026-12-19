import { describe, expect, it } from 'vitest'
import { createEmptyWorkspace } from '@/store/studioState'
import { buildAnalysisPayload } from '../payload'

describe('analysis request context', () => {
  const workspace = createEmptyWorkspace('11-a-side')
  workspace.home.squadId = 'squad-home'
  const base = {
    sessionId: 'session-1',
    sessionName: 'Match plan',
    format: '11-a-side' as const,
    workspace,
    facts: [],
    squads: [
      { id: 'squad-home', name: 'First Team', teamPrinciples: 'Protect the centre' },
      { id: 'squad-away', name: 'Other Team', teamPrinciples: 'Press high' },
    ],
    language: 'en' as const,
  }

  it('includes principles from linked squads by default when enabled', () => {
    const payload = buildAnalysisPayload({ ...base, includeTeamPrinciples: true })
    expect(payload.teamPrinciples).toEqual([{ squadName: 'First Team', principles: 'Protect the centre' }])
  })

  it('keeps analysis available without principles and sends the selected response language', () => {
    const payload = buildAnalysisPayload({ ...base, includeTeamPrinciples: false, language: 'ar' })
    expect(payload).not.toHaveProperty('teamPrinciples')
    expect(payload.language).toBe('ar')
  })
})
