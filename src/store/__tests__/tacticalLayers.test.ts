import { beforeEach, describe, expect, it } from 'vitest'
import { createInitialStudioState } from '../studioState'
import { useStudioStore } from '../studioStore'
import { validateWorkspaceSnapshot } from '@/services/persistence/validation'

const PRESS = [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, { x: 0.6, y: 0.6 }, { x: 0.4, y: 0.6 }]

describe('non-destructive tactical layers in the Studio store', () => {
  beforeEach(() => {
    useStudioStore.setState(createInitialStudioState())
  })

  it('adds Press Zone and Cover Shadow layers without touching base player positions', () => {
    const initial = useStudioStore.getState()
    const lineupBefore = structuredClone(initial.session.workspaces['11-a-side']!.home.lineup)
    expect(initial.session.workspaces['11-a-side']!.tacticalLayers).toBeUndefined()

    expect(useStudioStore.getState().addTacticalLayer({ kind: 'press_zone', points: PRESS, label: 'Trigger zone' })).toBe(true)
    expect(useStudioStore.getState().addTacticalLayer({
      kind: 'cover_shadow', points: [{ x: 0.5, y: 0.5 }], directionDeg: 45, angleDeg: 70, rangeMeters: 20,
    })).toBe(true)

    const workspace = useStudioStore.getState().session.workspaces['11-a-side']!
    const layers = workspace.tacticalLayers ?? []
    expect(layers).toHaveLength(2)
    expect(layers[0]).toMatchObject({ kind: 'press_zone', label: 'Trigger zone', style: { color: '#F17878' } })
    expect(layers[1]).toMatchObject({ kind: 'cover_shadow', directionDeg: 45, angleDeg: 70, rangeMeters: 20, anchor: { x: 0.5, y: 0.5 } })
    expect(layers.every((layer) => /^#/.test(layer.style.color) && layer.style.opacity < 0.5)).toBe(true)
    expect(workspace.home.lineup).toEqual(lineupBefore)
    expect(workspace.drawings).toEqual([])
  })

  it('updates cover-shadow direction/angle/range and undo/redo the layer array cleanly', () => {
    const store = () => useStudioStore.getState()
    store().addTacticalLayer({ kind: 'cover_shadow', points: [{ x: 0.5, y: 0.5 }], directionDeg: 45, angleDeg: 70, rangeMeters: 20 })
    const id = store().session.workspaces['11-a-side']!.tacticalLayers![0]!.id
    expect(store().updateTacticalLayer(id, { directionDeg: 180, angleDeg: 40, rangeMeters: 30 })).toBe(true)
    expect(store().session.workspaces['11-a-side']!.tacticalLayers![0]).toMatchObject({ directionDeg: 180, angleDeg: 40, rangeMeters: 30 })

    store().undo()
    expect(store().session.workspaces['11-a-side']!.tacticalLayers![0]).toMatchObject({ directionDeg: 45, angleDeg: 70, rangeMeters: 20 })
    store().redo()
    expect(store().session.workspaces['11-a-side']!.tacticalLayers![0]).toMatchObject({ directionDeg: 180, angleDeg: 40, rangeMeters: 30 })

    store().undo()
    store().undo()
    expect(store().session.workspaces['11-a-side']!.tacticalLayers).toBeUndefined()
    store().redo()
    expect(store().session.workspaces['11-a-side']!.tacticalLayers).toHaveLength(1)
  })

  it('toggles visibility without editing session data or polluting undo history', () => {
    useStudioStore.getState().addTacticalLayer({ kind: 'press_zone', points: PRESS })
    const before = useStudioStore.getState()
    const past = before.history.past.length
    before.setShowTacticalLayers(false)
    expect(useStudioStore.getState().showTacticalLayers).toBe(false)
    expect(useStudioStore.getState().session).toBe(before.session)
    expect(useStudioStore.getState().history.past).toHaveLength(past)
    useStudioStore.getState().setShowTacticalLayers(true)
    expect(useStudioStore.getState().showTacticalLayers).toBe(true)
  })

  it('selects and deletes a layer, clears the selection, and rejects malformed layers', () => {
    const store = () => useStudioStore.getState()
    expect(store().addTacticalLayer({ kind: 'press_zone', points: [{ x: 0, y: 0 }, { x: 0.2, y: 0.2 }] })).toBe(false)
    expect(store().addTacticalLayer({ kind: 'cover_shadow', points: [{ x: 0.5, y: 0.5 }], directionDeg: 400, angleDeg: 60, rangeMeters: 10 })).toBe(false)
    expect(store().session.workspaces['11-a-side']!.tacticalLayers).toBeUndefined()

    store().addTacticalLayer({ kind: 'press_zone', points: PRESS })
    const id = store().session.workspaces['11-a-side']!.tacticalLayers![0]!.id
    store().selectLayer(id)
    expect(store().selectedLayerId).toBe(id)
    store().deleteSelectedLayer()
    expect(store().session.workspaces['11-a-side']!.tacticalLayers).toBeUndefined()
    expect(store().selectedLayerId).toBeNull()
  })

  it('serializes and validates the layer array losslessly alongside the standard workspace data', () => {
    useStudioStore.getState().addTacticalLayer({ kind: 'press_zone', points: PRESS })
    useStudioStore.getState().addTacticalLayer({ kind: 'cover_shadow', points: [{ x: 0.5, y: 0.5 }], directionDeg: 120, angleDeg: 55, rangeMeters: 14 })
    const workspace = useStudioStore.getState().session.workspaces['11-a-side']!
    expect(() => validateWorkspaceSnapshot(workspace)).not.toThrow()
    const roundTrip = JSON.parse(JSON.stringify(workspace)) as typeof workspace
    expect(roundTrip.tacticalLayers).toEqual(workspace.tacticalLayers)
    expect(roundTrip.drawings).toEqual(workspace.drawings)
    expect(roundTrip.home.lineup).toEqual(workspace.home.lineup)
  })
})
