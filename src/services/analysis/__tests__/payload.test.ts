import { describe, expect, it } from 'vitest'
import { createEmptyWorkspace } from '@/store/studioState'
import { analysisMatchFormat, buildAnalysisPayload, DEFAULT_ANALYSIS_MODE, resolveAnalysisMode, summarizeEquipment, summarizeSimulation } from '../payload'
import type { SimulationEvent, SimulationFrame } from '@/domain/simulation'
import { validateAnalysisRequestPayload } from '../../../../server/analysisHandler'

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
      squads, language: 'ar', includeTeamPrinciples: true,
    })
    expect(payload.matchFormat).toBe('7v7')
    expect(payload.language).toBe('ar')
    expect(payload).not.toHaveProperty('liveBroadcast')
    expect(payload).not.toHaveProperty('vip')
    expect(payload.teams.home).toEqual({
      name: 'Home', formation: 'Unassigned',
      players: [{
        id: 'p-home', slotId: 'slot-home', name: 'Ali Hassan', number: 9, role: 'Pressing Stiker', position: 'ST', slot: 'ST',
        duty: 'attack', x: 0.75, y: 0.4, instructionTags: ['press-aggressively', 'run-in-behind'], note: 'Hold width',
      }],
    })
    // Away team-relative slots are mirrored into global coordinates so both teams share one frame.
    expect(payload.teams.away).toEqual({
      name: 'Away', formation: 'Unassigned',
      players: [{
        id: 'p-away', slotId: 'slot-away', name: 'Omar Saleh', number: 4, role: 'Central Midfielder', position: 'CM', slot: 'CM',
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

  it('defaults new analysis requests to Match Tactic while legacy auto and explicit modes still resolve', () => {
    const empty = createEmptyWorkspace('11-a-side')
    expect(DEFAULT_ANALYSIS_MODE).toBe('match-tactic')
    expect(resolveAnalysisMode(empty.equipment)).toBe('match-tactic')
    // The legacy 'auto' selection still auto-detects for previously saved callers.
    expect(resolveAnalysisMode([{ type: 'cone' }])).toBe('training-drill')
    expect(resolveAnalysisMode([], 'training-drill')).toBe('training-drill')
    expect(resolveAnalysisMode([{ type: 'mannequin' }], 'match-tactic')).toBe('match-tactic')
    const match = buildAnalysisPayload({ ...base, workspace: empty, includeTeamPrinciples: false })
    expect(match.mode).toBe('match-tactic')
    const drillWorkspace = createEmptyWorkspace('7-a-side')
    drillWorkspace.equipment = [{ id: 'eq-mannequin', type: 'mannequin', label: 'Training Mannequins', x: 0.2, y: 0.5, rotation: 0, color: '#38BDF8' }]
    // New requests no longer auto-detect a drill from equipment.
    const defaulted = buildAnalysisPayload({ ...base, format: '7-a-side', workspace: drillWorkspace, includeTeamPrinciples: false })
    expect(defaulted.mode).toBe('match-tactic')
    const legacyAuto = buildAnalysisPayload({ ...base, format: '7-a-side', workspace: drillWorkspace, includeTeamPrinciples: false, mode: 'auto' })
    expect(legacyAuto.mode).toBe('training-drill')
    const historical = buildAnalysisPayload({ ...base, format: '7-a-side', workspace: drillWorkspace, includeTeamPrinciples: false, mode: 'training-drill' })
    expect(historical.mode).toBe('training-drill')
    expect(validateAnalysisRequestPayload(historical)).toBe(true)
  })

  it('summarizes pitch dimensions, equipment type counts and thirds/channels', () => {
    const workspace = createEmptyWorkspace('11-a-side')
    workspace.equipment = [
      { id: 'eq-1', type: 'cone', label: 'Cones', x: 0.1, y: 0.1, rotation: 0, color: '#F59E0B' },
      { id: 'eq-2', type: 'cone', label: 'Cones', x: 0.2, y: 0.9, rotation: 0, color: '#F59E0B' },
      { id: 'eq-3', type: 'mini-goal', label: 'Mini Goals', x: 0.9, y: 0.5, rotation: 0, color: '#F8FAFC' },
    ]
    const payload = buildAnalysisPayload({ ...base, workspace, includeTeamPrinciples: false })
    expect(payload.pitch).toEqual({ format: '11v11', lengthMeters: 105, widthMeters: 68 })
    expect(payload.equipmentSummary).toEqual({
      total: 3,
      countsByType: { cone: 2, 'mini-goal': 1 },
      zones: { defensiveThird: 2, middleThird: 0, attackingThird: 1, leftChannel: 1, centralChannel: 1, rightChannel: 1 },
    })
    expect(summarizeEquipment(undefined)).toMatchObject({ total: 0, countsByType: {}, zones: { defensiveThird: 0 } })
  })

  it('summarizes simulation frames, ball travel and the pass chain for the prompt', () => {
    const frame = (tick: number, x: number): SimulationFrame => ({
      tick, time: tick * 0.5, ball: { x, y: 0 }, possession: 'home', carrierId: null, players: [],
    })
    const frames = [frame(0, 0), frame(1, 3), frame(2, 7)]
    const pass = (tick: number, actorId: string, targetId: string): SimulationEvent => ({
      tick, time: tick * 0.5, kind: 'pass', side: 'home', actorId, targetId, drawingId: null, position: { x: 0, y: 0 },
    })
    const summary = summarizeSimulation({
      frames,
      events: [pass(1, 'p1', 'p2')],
      participants: [{ id: 'p1', name: 'Ali Hassan', shirtNumber: 9 }, { id: 'p2', name: 'Omar Saleh', shirtNumber: 10 }],
      frameDigest: 'a'.repeat(64),
    })
    expect(summary).toEqual({
      frameCount: 3, durationSeconds: 1, ballDistanceMeters: 7, ballStart: { x: 0, y: 0 }, passCount: 1,
      passChain: ['#9 Ali Hassan → #10 Omar Saleh'], frameDigest: 'a'.repeat(64),
    })
    const workspace = createEmptyWorkspace('11-a-side')
    const payload = buildAnalysisPayload({ ...base, workspace, includeTeamPrinciples: false, simulation: { frames, events: [pass(1, 'p1', 'p2')] } })
    expect(payload.simulationSummary).toMatchObject({ frameCount: 3, passChain: ['p1 → p2'] })
    expect(summarizeSimulation({ frames: [] })).toBeUndefined()
  })

  it('builds a complete payload accepted by the server request validator with Match Tactic defaults', () => {
    const workspace = createEmptyWorkspace('11-a-side')
    workspace.equipment = [{ id: 'eq-1', type: 'cone', label: 'Cones', x: 0.4, y: 0.5, rotation: 15, color: '#F59E0B' }]
    const frames: SimulationFrame[] = [{ tick: 0, time: 0, ball: { x: 1, y: 1 }, possession: 'home', carrierId: null, players: [] }]
    const payload = buildAnalysisPayload({
      ...base, workspace, includeTeamPrinciples: true, language: 'ar',
      simulation: { frames, frameDigest: 'a'.repeat(64) },
    })
    expect(payload.mode).toBe('match-tactic')
    expect(validateAnalysisRequestPayload(payload)).toBe(true)
  })
})
