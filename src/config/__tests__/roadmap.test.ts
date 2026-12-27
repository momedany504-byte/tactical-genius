import { describe, expect, it } from 'vitest'
import {
  ROADMAP_PHASES,
  ROADMAP_STATUS_FILTER_OPTIONS,
  filterRoadmapPhases,
} from '../roadmap'

describe('delivery roadmap', () => {
  it('covers phases 0 through 8 in order with Phase 8 as the current build', () => {
    expect(ROADMAP_PHASES.map((phase) => phase.phase)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    const current = ROADMAP_PHASES.filter((phase) => phase.status === 'current')
    expect(current).toHaveLength(1)
    expect(current[0]?.phase).toBe(8)
  })

  it('marks only delivered phases complete through Phase 7', () => {
    expect(ROADMAP_PHASES.filter((phase) => phase.status === 'complete').map((phase) => phase.phase)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ])
    expect(ROADMAP_PHASES.filter((phase) => phase.status === 'planned').map((phase) => phase.phase)).toEqual([])
  })

  it('returns all phases when the filter is empty', () => {
    expect(filterRoadmapPhases(ROADMAP_PHASES, { query: '', status: 'all' })).toHaveLength(
      ROADMAP_PHASES.length,
    )
  })

  it('filters by status', () => {
    const planned = filterRoadmapPhases(ROADMAP_PHASES, { query: '', status: 'planned' })
    expect(planned.every((phase) => phase.status === 'planned')).toBe(true)
    expect(planned).toHaveLength(0)
    expect(filterRoadmapPhases(ROADMAP_PHASES, { query: '', status: 'complete' })).toHaveLength(8)
    expect(filterRoadmapPhases(ROADMAP_PHASES, { query: '', status: 'current' })).toHaveLength(1)
  })

  it('matches keywords case-insensitively across code, title, scope and status', () => {
    expect(filterRoadmapPhases(ROADMAP_PHASES, { query: '  FUTSAL ', status: 'all' }).map((p) => p.code)).toEqual([
      'P3',
    ])
    expect(
      filterRoadmapPhases(ROADMAP_PHASES, { query: 'camera presets', status: 'all' }).map((p) => p.code),
    ).toEqual(['P2'])
    expect(filterRoadmapPhases(ROADMAP_PHASES, { query: 'P6', status: 'all' }).map((p) => p.code)).toEqual(['P6'])
    expect(filterRoadmapPhases(ROADMAP_PHASES, { query: 'cloud sync', status: 'all' }).map((p) => p.code)).toEqual([
      'P8',
    ])
  })

  it('combines keyword and status filters', () => {
    expect(filterRoadmapPhases(ROADMAP_PHASES, { query: 'drawing', status: 'current' })).toHaveLength(0)
    expect(
      filterRoadmapPhases(ROADMAP_PHASES, { query: 'drawing', status: 'complete' }).map((p) => p.code),
    ).toEqual(['P4'])
  })

  it('exposes a matching option for every status filter value', () => {
    const values = ROADMAP_STATUS_FILTER_OPTIONS.map((option) => option.value)
    expect(values).toEqual(['all', 'complete', 'current', 'planned'])
  })
})
