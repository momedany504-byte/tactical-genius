import { describe, expect, it } from 'vitest'
import {
  MODULES,
  NAV_GROUPS,
  NAV_SECTIONS,
  PLANNED_MODULES,
  getModuleByPath,
  getNavGroup,
  hasCompletePlannedContent,
} from '../modules'

describe('module configuration', () => {
  it('includes the delivered workspaces without Live Lecture, plus Settings, simulator, analyst, performance and coach workspace', () => {
    const live = MODULES.filter((module) => module.status === 'live')
    expect(live.map((module) => module.id)).toEqual(['dashboard', 'studio', 'matchweek', 'sessions', 'squads', 'formations', 'library', 'simulator', 'analyst', 'performance', 'settings', 'workspace', 'telestrator'])
    expect(live[0]?.path).toBe('/')
    expect(live[1]?.path).toBe('/studio')
    expect(live[2]?.path).toBe('/matchweek')
    expect(live[2]?.labelAr).toBe('أسبوع المباراة')
    expect(live[3]?.path).toBe('/sessions')
    expect(live[4]?.path).toBe('/squads')
    expect(live[5]?.path).toBe('/formations')
    expect(live[6]?.path).toBe('/library')
    expect(live[7]?.path).toBe('/simulator')
    expect(live[8]?.path).toBe('/analyst')
    expect(live[9]?.path).toBe('/performance')
    expect(live[10]?.path).toBe('/settings')
    expect(live[11]?.path).toBe('/workspace')
    expect(live[12]?.path).toBe('/telestrator')
    expect(getModuleByPath('/studio')?.status).toBe('live')
    expect(getModuleByPath('/matchweek')?.status).toBe('live')
    expect(getModuleByPath('/live-lecture')).toBeUndefined()
    expect(getModuleByPath('/settings')?.status).toBe('live')
    expect(getModuleByPath('/squads')?.status).toBe('live')
    expect(getModuleByPath('/formations')?.status).toBe('live')
    expect(getModuleByPath('/simulator')?.status).toBe('live')
    expect(getModuleByPath('/analyst')?.status).toBe('live')
    expect(getModuleByPath('/performance')?.status).toBe('live')
    expect(getModuleByPath('/performance-analysis')?.status).toBeUndefined()
    expect(getModuleByPath('/telestrator')?.status).toBe('live')
    expect(getModuleByPath('/workspace')?.status).toBe('live')
  })

  it('uses unique ids, labels and paths across all modules', () => {
    const ids = MODULES.map((module) => module.id)
    const labels = MODULES.map((module) => module.label)
    const paths = MODULES.map((module) => module.path)
    expect(new Set(ids).size).toBe(MODULES.length)
    expect(new Set(labels).size).toBe(MODULES.length)
    expect(new Set(paths).size).toBe(MODULES.length)
  })

  it('assigns every module to a known navigation group and covers all groups', () => {
    const groupIds = new Set(NAV_GROUPS.map((group) => group.id))
    for (const module of MODULES) {
      expect(groupIds.has(module.group)).toBe(true)
    }
    expect(NAV_GROUPS.map((group) => group.id)).toEqual(['workspace', 'intelligence'])
    expect(MODULES.find((module) => module.id === 'workspace')?.group).toBe('workspace')
    expect(NAV_SECTIONS).toHaveLength(NAV_GROUPS.length)
    const sectionTotal = NAV_SECTIONS.reduce((total, section) => total + section.items.length, 0)
    expect(sectionTotal).toBe(MODULES.length)
  })

  it('does not carry planned-phase content on live modules', () => {
    for (const module of MODULES.filter((candidate) => candidate.status === 'live')) {
      for (const field of ['targetPhase', 'phaseBadge', 'notYet', 'highlights', 'foundation']) {
        expect(Object.prototype.hasOwnProperty.call(module, field), `${module.id}.${field}`).toBe(false)
      }
    }
  })

  it('gives every planned module complete, honest status content', () => {
    for (const module of PLANNED_MODULES) {
      expect(hasCompletePlannedContent(module), module.id).toBe(true)
    }
  })

  it('flags planned modules with incomplete status content', () => {
    expect(
      hasCompletePlannedContent({
        status: 'planned',
        targetPhase: 'Phase 2',
        phaseBadge: 'P2',
        notYet: 'Not built yet.',
        highlights: ['Something'],
      }),
    ).toBe(false)
    expect(hasCompletePlannedContent({ status: 'planned' })).toBe(false)
    expect(hasCompletePlannedContent({ status: 'live' })).toBe(true)
  })

  it('resolves module paths with or without a trailing slash', () => {
    expect(getModuleByPath('/')?.id).toBe('dashboard')
    expect(getModuleByPath('/studio')?.id).toBe('studio')
    expect(getModuleByPath('/studio/')?.id).toBe('studio')
    expect(getModuleByPath('/newsroom')).toBeUndefined()
  })

  it('throws for an unknown navigation group', () => {
    // @ts-expect-error -- deliberately invalid at runtime
    expect(() => getNavGroup('unknown')).toThrow(/Unknown navigation group/)
  })
})
