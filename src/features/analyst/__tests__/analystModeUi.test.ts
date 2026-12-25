import { describe, expect, it } from 'vitest'
import analystPage from '../AnalystPage.tsx?raw'

describe('Tactical Analyst analysis mode UI', () => {
  it('shows Match Tactic as the only selectable analysis mode', () => {
    expect(analystPage).toContain('data-analysis-mode="match-tactic"')
    expect(analystPage).toContain('DEFAULT_ANALYSIS_MODE')
    // The removed selector must not come back without a deliberate redesign.
    expect(analystPage).not.toContain('<select')
    expect(analystPage).not.toMatch(/Auto-detect|Training Drill/)
    expect(analystPage).not.toMatch(/value=["'](?:auto|training-drill)["']/)
  })
})
