import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialStudioState } from '@/store/studioState'
import type { SimulationRun, SimulationScenario } from '@/domain/simulation'
import { activeDraftKey, readActiveDraft, writeActiveDraft } from '../draft'
import { cacheSimulationRunDraft, clearSimulationRunDraft, readSimulationRunDraft } from '@/services/simulation/draftRun'

describe('immediate localStorage draft cache', () => {
  const storage = new Map<string, string>()
  const scope = { kind: 'guest' as const, key: 'guest' as const }
  afterEach(() => { vi.unstubAllGlobals(); storage.clear() })

  function installStorage() {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value) },
        removeItem: (key: string) => { storage.delete(key) },
      },
    })
  }

  it('writes the active workspace tactics and equipment to localStorage immediately', () => {
    installStorage()
    const state = createInitialStudioState()
    const workspace = state.session.workspaces[state.session.activeFormat]!
    workspace.home.tactics.notes = 'Press together from the front'
    workspace.equipment = [{ id: 'eq-1', type: 'cone', label: 'Cones', x: 0.4, y: 0.5, rotation: 15, color: '#F59E0B' }]
    expect(writeActiveDraft(scope, state)).toBe(true)
    expect(storage.has(activeDraftKey(scope))).toBe(true)
    const draft = readActiveDraft(scope)
    expect(draft?.format).toBe('11-a-side')
    expect(draft?.workspace.home.tactics.notes).toBe('Press together from the front')
    expect(draft?.workspace.equipment).toEqual(workspace.equipment)
    expect(readActiveDraft({ kind: 'account', key: 'account:someone-else', userId: 'someone-else' })).toBeNull()
  })

  it('keeps saved Simulation Mode keyframes in the active localStorage draft', () => {
    installStorage()
    const state = createInitialStudioState({ initialFormat: '7-a-side' })
    const workspace = state.session.workspaces['7-a-side']!
    workspace.simulation = {
      frames: [{
        id: 'kf-1', duration: 1.5,
        players: { 'home-player-0': [0.4, 0.5] },
        ball: { x: 0.5, y: 0.5 },
        hiddenDrawings: ['zone-1'],
      }],
    }
    expect(writeActiveDraft(scope, state)).toBe(true)
    expect(readActiveDraft(scope)?.workspace.simulation?.frames).toEqual(workspace.simulation.frames)
  })

  it('caches the active simulation frames per scope and format and clears them on request', () => {
    installStorage()
    const scenario = {
      id: 'scenario-1', name: 'Pressing drill', workspace: { format: '7-a-side' },
      participants: [{ id: 'home:slot-1', name: 'Ali Hassan', shirtNumber: 9 }, { id: 'away:slot-1', name: 'Omar Saleh', shirtNumber: 4 }],
      duration: 30,
    } as unknown as SimulationScenario
    const frames = [
      { tick: 0, time: 0, ball: { x: 1, y: 2 }, possession: 'home' as const, carrierId: null, players: [] },
      { tick: 1, time: 0.5, ball: { x: 4, y: 2 }, possession: 'home' as const, carrierId: null, players: [] },
    ]
    const run = { frames, events: [] } as unknown as SimulationRun
    cacheSimulationRunDraft(scope.key, scenario, run)
    const draft = readSimulationRunDraft(scope.key, '7-a-side')
    expect(draft).toMatchObject({ scenarioId: 'scenario-1', format: '7-a-side', frameCount: 2, durationSeconds: 0.5 })
    expect(draft?.frames).toHaveLength(2)
    expect(readSimulationRunDraft(scope.key, '11-a-side')).toBeNull()
    clearSimulationRunDraft(scope.key)
    expect(readSimulationRunDraft(scope.key, '7-a-side')).toBeNull()
  })

  it('keeps the full keyframe timeline duration in the compact simulation draft', () => {
    installStorage()
    const scenario = { id: 'scenario-kf', name: 'Saved keyframes', workspace: { format: '7-a-side' }, participants: [], duration: 30 } as unknown as SimulationScenario
    const run = {
      frames: [
        { tick: 0, time: 0, ball: { x: 1, y: 2 }, possession: 'home' as const, carrierId: null, players: [] },
        { tick: 1, time: 2, ball: { x: 4, y: 2 }, possession: 'home' as const, carrierId: null, players: [] },
      ],
      events: [],
      durationSeconds: 3.5,
    } as unknown as SimulationRun
    cacheSimulationRunDraft(scope.key, scenario, run)
    expect(readSimulationRunDraft(scope.key, '7-a-side')?.durationSeconds).toBe(3.5)
    clearSimulationRunDraft(scope.key)
  })
})
