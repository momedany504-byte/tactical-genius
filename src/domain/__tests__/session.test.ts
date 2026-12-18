import { describe, expect, it } from 'vitest'
import type { MatchFormatId } from '../format'
import { createPitchConfiguration } from '../pitch'
import {
  DEFAULT_SCENE_DISPLAY,
  SESSION_SCHEMA_VERSION,
  getActiveWorkspace,
  getWorkspace,
  toSessionSummary,
} from '../session'
import type { SessionWorkspace, TacticalSession, TeamSetup } from '../session'
import { DEFAULT_AWAY_COLORS, DEFAULT_HOME_COLORS } from '../squad'
import { createDefaultPlayerInstruction, createDefaultTeamTactics } from '../tactics'

function makeTeam(name: string, colors: TeamSetup['colors']): TeamSetup {
  return {
    squadId: null,
    name,
    shortName: name.slice(0, 3).toUpperCase(),
    colors,
    formationId: null,
    formationName: 'Unassigned',
    lineup: [],
    benchPlayerIds: [],
    captainId: null,
    tactics: createDefaultTeamTactics(),
  }
}

function makeWorkspace(format: MatchFormatId): SessionWorkspace {
  return {
    format,
    pitch: createPitchConfiguration(format),
    home: makeTeam('Home', DEFAULT_HOME_COLORS),
    away: makeTeam('Away', DEFAULT_AWAY_COLORS),
    drawings: [],
    display: { ...DEFAULT_SCENE_DISPLAY },
  }
}

function makeSession(): TacticalSession {
  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    id: 'ses_test',
    name: 'Build-up study',
    description: 'Test session',
    activeFormat: '11-a-side',
    workspaces: {
      '11-a-side': makeWorkspace('11-a-side'),
      '5-a-side': makeWorkspace('5-a-side'),
    },
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
  }
}

describe('session workspaces', () => {
  it('resolves the active workspace from the active format', () => {
    const session = makeSession()
    expect(getActiveWorkspace(session).format).toBe('11-a-side')
    expect(getActiveWorkspace(session).pitch.dimensions).toEqual({ length: 105, width: 68 })
  })

  it('keeps one workspace per format so switching format preserves the previous setup', () => {
    const session = makeSession()
    const elevenBefore = getActiveWorkspace(session)
    elevenBefore.drawings.push({
      id: 'drw_1',
      kind: 'pass',
      points: [
        { x: 0.2, y: 0.3 },
        { x: 0.5, y: 0.5 },
      ],
      style: { color: '#F2C14E', lineWidthMeters: 0.25, dashed: false, opacity: 1 },
      label: null,
      team: 'home',
      createdAt: '2026-12-17T00:00:00.000Z',
    })

    session.activeFormat = '5-a-side'
    expect(getActiveWorkspace(session).format).toBe('5-a-side')
    expect(getActiveWorkspace(session).pitch.dimensions).toEqual({ length: 40, width: 20 })
    expect(getActiveWorkspace(session).drawings).toHaveLength(0)

    // The 11-a-side workspace and its drawings are untouched.
    const elevenAfter = getWorkspace(session, '11-a-side')
    expect(elevenAfter).toBe(elevenBefore)
    expect(elevenAfter?.drawings).toHaveLength(1)
  })

  it('returns null for formats without a workspace', () => {
    const session = makeSession()
    expect(getWorkspace(session, '7-a-side')).toBeNull()
  })

  it('throws for corrupt sessions whose active workspace is missing', () => {
    const session = makeSession()
    session.activeFormat = '7-a-side'
    expect(() => getActiveWorkspace(session)).toThrow(/missing its active "7-a-side" workspace/)
  })

  it('builds session summaries with available formats', () => {
    const summary = toSessionSummary(makeSession())
    expect(summary).toMatchObject({
      id: 'ses_test',
      name: 'Build-up study',
      activeFormat: '11-a-side',
      availableFormats: ['11-a-side', '5-a-side'],
    })
  })

  it('provides independent default instructions and tactics objects', () => {
    const a = createDefaultTeamTactics()
    const b = createDefaultTeamTactics()
    a.pressing = 'high'
    expect(b.pressing).toBe('mid')

    const first = createDefaultPlayerInstruction()
    const second = createDefaultPlayerInstruction()
    first.tags.push('overlap')
    expect(second.tags).toEqual([])
  })
})
