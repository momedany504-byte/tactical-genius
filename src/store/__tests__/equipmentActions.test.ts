import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_EQUIPMENT, validEquipment } from '@/domain'
import { createInitialStudioState, selectActiveWorkspace } from '../studioState'
import { useStudioStore } from '../studioStore'

describe('training equipment store actions', () => {
  beforeEach(() => useStudioStore.setState(createInitialStudioState()))
  const state = () => useStudioStore.getState()
  const workspace = () => selectActiveWorkspace(state())

  it('adds equipment with defaults, clamps the point, selects it and supports undo/redo', () => {
    const before = workspace()
    const id = state().addEquipment('cone', { x: 1.6, y: -0.4 })
    expect(id).toBeTruthy()
    const item = workspace().equipment?.[0]
    expect(item).toEqual({
      id, type: 'cone', label: 'Cones', x: 1, y: 0, rotation: 0, color: '#F59E0B',
    })
    expect(state().selectedEquipmentId).toBe(id)
    expect(state().selectedDrawingId).toBeNull()
    expect(state().selectedSlot).toBeNull()
    expect(state().editorTool).toBe('select')
    expect(workspace().equipment).toHaveLength(1)

    expect(state().addEquipment('not-real' as never)).toBeNull()
    expect(workspace().equipment).toHaveLength(1)

    state().undo()
    expect(workspace()).toEqual(before)
    expect(workspace()).not.toHaveProperty('equipment')
    state().redo()
    expect(workspace().equipment?.[0]).toEqual(item)
  })

  it('places equipment in the middle when no point is supplied', () => {
    const id = state().addEquipment('mini-goal')
    expect(workspace().equipment?.[0]).toMatchObject({ id, x: 0.5, y: 0.5, label: 'Mini Goals', type: 'mini-goal' })
  })

  it('moves, rotates and recolours equipment with validation and normalization', () => {
    const id = state().addEquipment('hurdle', { x: 0.5, y: 0.5 })!
    expect(state().moveEquipment(id, { x: 0.2, y: 0.8 })).toBe(true)
    expect(workspace().equipment?.[0]).toMatchObject({ x: 0.2, y: 0.8 })
    expect(state().moveEquipment(id, { x: 0.2, y: 0.8 })).toBe(false)
    expect(state().moveEquipment(id, { x: Number.NaN, y: 0.5 })).toBe(false)
    expect(state().moveEquipment('missing', { x: 0.3, y: 0.3 })).toBe(false)
    expect(state().moveEquipment(id, { x: 5, y: -2 })).toBe(true)
    expect(workspace().equipment?.[0]).toMatchObject({ x: 1, y: 0 })

    expect(state().rotateEquipment(id, 450)).toBe(true)
    expect(workspace().equipment?.[0]?.rotation).toBe(90)
    expect(state().rotateEquipment(id, 90)).toBe(false)
    expect(state().rotateEquipment(id, 360)).toBe(true)
    expect(workspace().equipment?.[0]?.rotation).toBe(0)
    expect(state().rotateEquipment(id, -90)).toBe(true)
    expect(workspace().equipment?.[0]?.rotation).toBe(270)
    expect(state().rotateEquipment(id, Number.NaN)).toBe(false)
    expect(state().rotateEquipment('missing', 45)).toBe(false)

    expect(state().setEquipmentColor(id, '#38BDF8')).toBe(true)
    expect(workspace().equipment?.[0]?.color).toBe('#38BDF8')
    expect(state().setEquipmentColor(id, '#38BDF8')).toBe(false)
    expect(state().setEquipmentColor(id, '#GGGGGG')).toBe(false)
    expect(state().setEquipmentColor('missing', '#38BDF8')).toBe(false)
    expect(workspace().equipment?.[0]?.color).toBe('#38BDF8')

    state().undo()
    expect(workspace().equipment?.[0]?.color).toBe('#FDE047')
    state().undo()
    expect(workspace().equipment?.[0]?.rotation).toBe(0)
    state().undo()
    expect(workspace().equipment?.[0]?.rotation).toBe(90)
  })

  it('keeps edit groups as single undo steps for drag and rotate gestures', () => {
    const id = state().addEquipment('mannequin', { x: 0.5, y: 0.5 })!
    state().beginEditGroup()
    state().moveEquipment(id, { x: 0.4, y: 0.5 })
    state().moveEquipment(id, { x: 0.3, y: 0.5 })
    state().rotateEquipment(id, 45)
    state().endEditGroup()
    expect(workspace().equipment?.[0]).toMatchObject({ x: 0.3, y: 0.5, rotation: 45 })
    state().undo()
    expect(workspace().equipment?.[0]).toMatchObject({ x: 0.5, y: 0.5, rotation: 0 })

    state().beginEditGroup()
    state().moveEquipment(id, { x: 0.1, y: 0.1 })
    state().cancelEditGroup()
    expect(workspace().equipment?.[0]).toMatchObject({ x: 0.5, y: 0.5 })
  })

  it('selects, deletes and clears equipment while clearing empty equipment from the workspace', () => {
    const first = state().addEquipment('cone', { x: 0.2, y: 0.2 })!
    const second = state().addEquipment('rebounder', { x: 0.7, y: 0.5 })!
    expect(workspace().equipment).toHaveLength(2)
    expect(state().selectedEquipmentId).toBe(second)

    state().selectDrawing('drawing-x')
    state().selectEquipment(first)
    expect(state().selectedEquipmentId).toBe(first)
    expect(state().selectedDrawingId).toBeNull()
    expect(state().editorTool).toBe('select')

    state().selectEquipment('missing')
    expect(state().selectedEquipmentId).toBe(first)

    state().deleteEquipment()
    expect(workspace().equipment?.map((item) => item.id)).toEqual([second])
    expect(state().selectedEquipmentId).toBeNull()

    state().deleteEquipment(second)
    expect(workspace().equipment).toBeUndefined()
    expect(workspace()).not.toHaveProperty('equipment')

    state().undo()
    expect(workspace().equipment?.map((item) => item.id)).toEqual([second])
    state().undo()
    expect(workspace().equipment?.map((item) => item.id)).toEqual([first, second])
  })

  it('clears every placed item in one undoable step', () => {
    const ids = [state().addEquipment('cone'), state().addEquipment('hurdle'), state().addEquipment('mini-goal')]
    expect(ids.every(Boolean)).toBe(true)
    const before = workspace().equipment
    state().clearEquipment()
    expect(workspace().equipment).toBeUndefined()
    expect(state().selectedEquipmentId).toBeNull()
    state().clearEquipment()
    state().undo()
    expect(workspace().equipment).toEqual(before)
  })

  it('refuses to add more than the workspace equipment limit with a localized message key', () => {
    for (let index = 0; index < MAX_EQUIPMENT; index += 1) {
      const id = state().addEquipment('cone', { x: 0.5, y: 0.5 })
      expect(id).toBeTruthy()
    }
    expect(workspace().equipment).toHaveLength(MAX_EQUIPMENT)
    expect(state().addEquipment('cone')).toBeNull()
    expect(workspace().equipment).toHaveLength(MAX_EQUIPMENT)
    expect(state().editorMessage).toBe('This workspace has reached the training equipment limit. Delete an item before adding another.')
  })

  it('places, drags, configures and deletes realistic linked training equipment without losing its config', () => {
    const wallId = state().addEquipment('mannequin', { x: 0.4, y: 0.5 }, { count: 4, linked: true })!
    const ladderId = state().addEquipment('agility-ladder', { x: 0.6, y: 0.4 }, { rungs: 12 })!
    const gateId = state().addEquipment('slalom-pole', { x: 0.3, y: 0.2 }, { paired: true })!
    expect(validEquipment(workspace().equipment)).toBe(true)
    expect(workspace().equipment?.find((item) => item.id === wallId)?.config).toEqual({ count: 4, linked: true })
    expect(workspace().equipment?.find((item) => item.id === ladderId)?.config).toEqual({ rungs: 12 })
    expect(workspace().equipment?.find((item) => item.id === gateId)?.config).toEqual({ paired: true })

    state().moveEquipment(wallId, { x: 0.2, y: 0.7 })
    state().rotateEquipment(wallId, 45)
    expect(workspace().equipment?.find((item) => item.id === wallId)).toMatchObject({
      x: 0.2, y: 0.7, rotation: 45, config: { count: 4, linked: true },
    })
    expect(state().setEquipmentConfig(ladderId, { rungs: 99 })).toBe(true)
    expect(workspace().equipment?.find((item) => item.id === ladderId)?.config).toEqual({ rungs: 16 })
    expect(state().setEquipmentConfig(gateId, { count: 5 })).toBe(false)
    expect(workspace().equipment?.find((item) => item.id === gateId)?.config).toEqual({ paired: true })

    state().deleteEquipment(wallId)
    expect(workspace().equipment?.some((item) => item.id === wallId)).toBe(false)
    expect(workspace().equipment?.find((item) => item.id === ladderId)?.config?.rungs).toBe(16)
  })
})
