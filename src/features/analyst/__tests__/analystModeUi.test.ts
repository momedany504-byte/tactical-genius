import { describe, expect, it } from 'vitest'
import analystPage from '../AnalystPage.tsx?raw'

describe('Tactical Analyst analysis workflow UI', () => {
  it('keeps the fixed match-tactic default and exposes the Pro analyst workflows without a legacy mode select', () => {
    expect(analystPage).toContain('data-analysis-mode="analyst-workflow"')
    expect(analystPage).toContain('Counter-Tactic')
    expect(analystPage).toContain('Transition Audit')
    expect(analystPage).toContain('Drill Generator')
    expect(analystPage).toContain('DEFAULT_ANALYSIS_MODE')
    // The removed selector must not come back without a deliberate redesign.
    expect(analystPage).not.toContain('<select')
    expect(analystPage).not.toMatch(/Auto-detect|Training Drill/)
    expect(analystPage).not.toMatch(/value=["'](?:auto|training-drill)["']/)
  })
})
