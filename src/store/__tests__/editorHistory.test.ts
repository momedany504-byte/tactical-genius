import { describe, expect, it } from 'vitest'
import { beginHistoryGroup, endHistoryGroup, cancelHistoryGroup, recordHistory, travelHistory, HISTORY_LIMIT } from '../editorHistory'
import { createInitialStudioState, replaceActiveWorkspace, selectActiveWorkspace } from '../studioState'

describe('editor history', () => {
  const initial = () => createInitialStudioState({ sessionId: 'test', now: '2026-12-18T00:00:00Z' })
  const edit = (state: ReturnType<typeof initial>, note: string) => {
    const workspace = selectActiveWorkspace(state)
    const next = replaceActiveWorkspace(state, { ...workspace, home: { ...workspace.home, tactics: { ...workspace.home.tactics, notes: note } } }, '2026-12-18T01:00:00Z')
    return recordHistory(state, next)
  }
  it('restores exact data and excludes transient selection', () => {
    const before = initial()
    expect(recordHistory(before, { ...before, editorTool: 'pass' }).history.past).toHaveLength(0)
    const after = edit(before, 'High press')
    const undone = travelHistory(after, 'undo')
    expect(undone.session).toBe(before.session)
    expect(travelHistory(undone, 'redo').session).toBe(after.session)
  })
  it('groups a full drag into one entry, and cancellation restores its start', () => {
    const before = initial()
    let state = beginHistoryGroup(before)
    for (let i = 0; i < 20; i += 1) state = edit(state, String(i))
    expect(state.history.past).toHaveLength(0)
    expect(cancelHistoryGroup(state).session).toBe(before.session)
    state = endHistoryGroup(state)
    expect(state.history.past).toHaveLength(1)
    expect(travelHistory(state, 'undo').session).toBe(before.session)
  })
  it('bounds history and clears redo after a new edit', () => {
    let state = initial()
    for (let i = 0; i < 100; i += 1) state = edit(state, String(i))
    expect(state.history.past).toHaveLength(HISTORY_LIMIT)
    state = edit(travelHistory(state, 'undo'), 'new branch')
    expect(state.history.future).toHaveLength(0)
  })
  it('does not consume history for an empty gesture', () => {
    expect(endHistoryGroup(beginHistoryGroup(initial())).history.past).toHaveLength(0)
  })
})
