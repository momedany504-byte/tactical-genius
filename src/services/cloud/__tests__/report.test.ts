import { describe, expect, it } from 'vitest'
import { createStudioSession } from '@/store/studioState'
import { buildProjectReport } from '../report'

describe('coaching report export', () => {
  it('uses actual project counts and escapes user-authored session names', () => {
    const session = { ...createStudioSession(), name: '<img src=x onerror=alert(1)>' }
    const report = buildProjectReport({
      schemaVersion: 1,
      savedAt: '2026-12-18T00:00:00.000Z',
      data: { activeSessionId: session.id, sessions: [session], squads: [], formations: [] },
    })
    expect(report).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(report).not.toContain('<img src=x')
    expect(report).toContain('1 session(s) · 0 squad(s) · 0 custom formation(s)')
    expect(report).toContain('11-a-side')
  })
})
