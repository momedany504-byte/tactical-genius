import { beforeEach, describe, expect, it } from 'vitest'
import { createInitialStudioState, selectActiveWorkspace } from '../studioState'
import { useStudioStore } from '../studioStore'
import { createDefaultTeamTactics } from '@/domain'

describe('editor actions through the real history boundary', () => {
  beforeEach(() => useStudioStore.setState(createInitialStudioState()))
  const state = () => useStudioStore.getState()
  const workspace = () => selectActiveWorkspace(state())
  const add = () => state().addDrawing({ kind: 'pass', points: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }] })
  it('creates, styles, deletes and restores exact drawing snapshots', () => {
    expect(add()).toBe(true)
    const first = workspace().drawings[0]!
    expect(state().history.past).toHaveLength(1)
    state().updateDrawing(first.id, { style: { ...first.style, dashed: true, color: '#123456' }, label: 'Switch play' })
    const styled = workspace().drawings[0]!
    expect(styled.label).toBe('Switch play')
    state().deleteSelectedDrawing()
    expect(workspace().drawings).toHaveLength(0)
    state().undo()
    expect(workspace().drawings[0]).toBe(styled)
    state().undo()
    expect(workspace().drawings[0]).toBe(first)
    state().redo()
    expect(workspace().drawings[0]).toBe(styled)
  })
  it('rejects invalid commands without adding history entries', () => {
    expect(state().addDrawing({ kind: 'note', points: [{ x: 0.4, y: 0.5 }], label: ' ' })).toBe(false)
    expect(state().history.past).toHaveLength(0)
    expect(add()).toBe(true)
    const drawing = workspace().drawings[0]!
    expect(state().updateDrawing(drawing.id, { style: { ...drawing.style, lineWidthMeters: Infinity }, label: null })).toBe(false)
    expect(state().history.past).toHaveLength(1)
  })
  it('clears only the active format and restores the prior array on undo', () => {
    add()
    const original = workspace().drawings
    state().setActiveFormat('5-a-side')
    add()
    state().clearDrawings()
    expect(workspace().drawings).toHaveLength(0)
    expect(state().session.workspaces['11-a-side']!.drawings).toBe(original)
    state().undo()
    expect(workspace().drawings).toHaveLength(1)
  })
  it('undoes team instructions without affecting the opposite side', () => {
    const before = workspace()
    state().setTeamTactics('home', { ...createDefaultTeamTactics(), pressing: 'high', notes: 'Protect the centre' })
    expect(workspace().home.tactics.pressing).toBe('high')
    expect(workspace().away).toBe(before.away)
    state().undo()
    expect(workspace()).toBe(before)
  })
})
