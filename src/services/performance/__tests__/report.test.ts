import { describe, expect, it } from 'vitest'
import { createStudioSession } from '@/store/studioState'
import { buildPerformanceReport } from '../report'

describe('performance coaching report', () => {
  it('exports real project counts and clearly labels empty simulation data', () => {
    const session = createStudioSession()
    const report = buildPerformanceReport({ schemaVersion: 1, savedAt: session.updatedAt, data: { activeSessionId: session.id, sessions: [session], squads: [], formations: [] } }, [])
    expect(report).toContain('No completed saved runs.')
    expect(report).toContain('Local project contains 1 sessions, 0 squads and 0 custom formations.')
    expect(report).toContain('not observed match data or player ratings')
  })
})
