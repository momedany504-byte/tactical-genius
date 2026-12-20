import { describe, expect, it } from 'vitest'
import { BRAND } from '@/config/brand'
import { MODULES, PLANNED_MODULES } from '@/config/modules'
import { buildBuildSummary } from '../buildSummary'

describe('build summary', () => {
  const summary = buildBuildSummary()

  it('starts with the brand name, version and phase', () => {
    expect(summary.split('\n')[0]).toBe(
      `${BRAND.name} v${BRAND.version} — ${BRAND.phase}: ${BRAND.phaseLabel}`,
    )
  })

  it('lists the live modules and names every planned module with its phase', () => {
    const liveLine = summary.split('\n')[1]
    expect(liveLine).toBe('Live modules: Dashboard, Tactical Studio, Live Lecture, Sessions, Squads, Formations, Tactical Library, Match Simulator, Tactical Analyst, Performance Analysis, Coach Workspace.')
    for (const module of PLANNED_MODULES) {
      expect(summary).toContain(`${module.label} (${module.targetPhase})`)
    }
    expect(PLANNED_MODULES.length).toBe(MODULES.length - 11)
  })

  it('summarises roadmap counts that add up to nine phases', () => {
    expect(summary).toContain('9 phases — 8 complete, 1 current build, 0 planned')
  })
})
