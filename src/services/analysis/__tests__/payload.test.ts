import { describe, expect, it } from 'vitest'
import { createEmptyWorkspace } from '@/store/studioState'
import { analysisMatchFormat, buildAnalysisPayload } from '../payload'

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
    expect(payload.matchFormat).toBe('11v11')
    expect(payload.equipment).toEqual([])
    expect(payload).not.toHaveProperty('liveBroadcast')
    expect(payload).not.toHaveProperty('vip')
  })

  it('maps every match format and sends explicit global player coordinates plus placed equipment', () => {
    const workspace = createEmptyWorkspace('7-a-side')
    const home = {
      id: 'p-home', teamId: 'squad-home', fullName: 'Ali Hassan', shirtNumber: 9, mainPosition: 'ST' as const,
      secondaryPosition: null, tacticalRole: 'Pressing Stiker', photoUrl: null, attributes: {},
    }
    const away = {
      id: 'p-away', teamId: 'squad-away', fullName: 'Omar Saleh', shirtNumber: 4, mainPosition: 'CM' as const,
      secondaryPosition: null, tacticalRole: '', photoUrl: null, attributes: {},
    }
    workspace.home.squadId = 'squad-home'
    workspace.away.squadId = 'squad-away'
    workspace.home.lineup = [{
      id: 'slot-home', key: 'st', label: 'ST', position: 'ST', x: 0.75, y: 0.4, playerId: 'p-home',
      instruction: { duty: 'attack', tags: ['press-aggressively', 'run-in-behind'], note: '  Hold width  ' },
    }]
    workspace.away.lineup = [{
      id: 'slot-away', key: 'cm', label: 'CM', position: 'CM', x: 0.4, y: 0.6, playerId: 'p-away',
      instruction: { duty: 'support', tags: [], note: '   ' },
    }]
    workspace.equipment = [
      { id: 'eq-1', type: 'cone', label: 'Cones', x: 0.3, y: 0.4, rotation: 30, color: '#F59E0B' },
    ]
    const squads = [
      { id: 'squad-home', name: 'Home Squad', teamPrinciples: 'Play wide', players: [home] },
      { id: 'squad-away', name: 'Away Squad', players: [away] },
    ]
    const payload = buildAnalysisPayload({
      sessionId: 'session-7', sessionName: 'Seven a side', format: '7-a-side', workspace, facts: [],
      squads, language: 'ar', includeTeamPrinciples: true, liveBroadcast: true, vip: true,
    })
    expect(payload.matchFormat).toBe('7v7')
    expect(payload.language).toBe('ar')
    expect(payload.liveBroadcast).toBe(true)
    expect(payload.vip).toBe(true)
    expect(payload.teams.home).toEqual({
      name: 'Home', formation: 'Unassigned',
      players: [{
        id: 'p-home', name: 'Ali Hassan', number: 9, role: 'Pressing Stiker', position: 'ST', slot: 'ST',
        duty: 'attack', x: 0.75, y: 0.4, instructionTags: ['press-aggressively', 'run-in-behind'], note: 'Hold width',
      }],
    })
    // Away team-relative slots are mirrored into global coordinates so both teams share one frame.
    expect(payload.teams.away).toEqual({
      name: 'Away', formation: 'Unassigned',
      players: [{
        id: 'p-away', name: 'Omar Saleh', number: 4, role: 'Central Midfielder', position: 'CM', slot: 'CM',
        duty: 'support', x: 0.6, y: 0.4,
      }],
    })
    expect(payload.equipment).toEqual([
      { id: 'eq-1', type: 'cone', label: 'Cones', x: 0.3, y: 0.4, rotation: 30, color: '#F59E0B' },
    ])
    expect(payload.teamPrinciples).toEqual([{ squadName: 'Home Squad', principles: 'Play wide' }])
    expect(analysisMatchFormat('5-a-side')).toBe('5v5-futsal')
    expect(analysisMatchFormat('11-a-side')).toBe('11v11')
  })
})
