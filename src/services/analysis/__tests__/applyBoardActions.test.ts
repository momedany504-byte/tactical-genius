import { describe, expect, it } from 'vitest'
import { formationPointToGlobal } from '@/domain'
import type { AnalysisBoardAction } from '@/domain'
import { makeSquads, makeWorkspace } from '@/test/fixtures'
import { applyBoardActionsToWorkspace } from '../applyBoardActions'
import { createInitialStudioState } from '@/store/studioState'
import { useStudioStore } from '@/store/studioStore'

function fixture() {
  const squads = makeSquads()
  return { squads, workspace: makeWorkspace(squads) }
}

describe('Apply to Board', () => {
  it('applies validated moves, arrows and instructions as one fresh workspace', () => {
    const { workspace } = fixture()
    const slot = workspace.home.lineup[0]!
    const original = structuredClone(workspace)
    const actions: AnalysisBoardAction[] = [
      { type: 'move-player', side: 'home', slot_id: slot.id, x: 0.11, y: 0.89, reason: 'Drop into space' },
      {
        type: 'add-arrow', side: 'home', from: { x: 0.2, y: 0.5 }, to: { x: 0.7, y: 0.25 },
        style: 'run', label: 'Run in behind', reason: 'Attack the channel',
      },
      {
        type: 'update-instruction', side: 'home', slot_id: slot.id, duty: 'attack',
        instruction_tags: ['run-in-behind', 'stay-wide'], note: 'Hold width until the trigger.',
      },
      { type: 'move-player', side: 'away', slot_id: 'missing-slot', x: 0.5, y: 0.5 },
    ]
    const result = applyBoardActionsToWorkspace(workspace, actions)
    expect(result).toMatchObject({ applied: 3, skipped: 1, total: 4 })
    expect(result.workspace).not.toBe(workspace)
    expect(result.workspace.home.lineup[0]).toMatchObject({
      instruction: { duty: 'attack', note: 'Hold width until the trigger.' },
    })
    expect(result.workspace.home.lineup[0]!.instruction.tags).toEqual(['stay-wide', 'run-in-behind'])
    expect(result.workspace.home.lineup[0]).toMatchObject({
      x: expect.any(Number), y: expect.any(Number),
    })
    expect(formationPointToGlobal(result.workspace.home.lineup[0]!, 'home')).not.toEqual(
      formationPointToGlobal(original.home.lineup[0]!, 'home'),
    )
    expect(result.workspace.drawings).toHaveLength(original.drawings.length + 1)
    expect(result.workspace.drawings.at(-1)).toMatchObject({ kind: 'run', label: 'Run in behind' })
    expect(original).toEqual(workspace)
  })

  it('skips invalid, stale and no-op actions without changing the workspace', () => {
    const { workspace } = fixture()
    const slot = workspace.home.lineup[0]!
    const actions = [
      { type: 'move-player', side: 'home', slot_id: 'missing', x: 0.1, y: 0.1 },
      { type: 'move-player', side: 'home', slot_id: slot.id, x: 4, y: 0.1 },
      { type: 'update-instruction', side: 'home', slot_id: slot.id, duty: 'support', note: slot.instruction.note, instruction_tags: slot.instruction.tags },
    ] as unknown as AnalysisBoardAction[]
    const result = applyBoardActionsToWorkspace(workspace, actions)
    expect(result).toMatchObject({ applied: 0, skipped: 3, total: 3 })
    expect(result.workspace).toBe(workspace)
  })

  it('records the whole AI change set as one Undo boundary in the Studio store', () => {
    const { squads, workspace } = fixture()
    const base = createInitialStudioState({ initialFormat: '11-a-side' })
    useStudioStore.setState({ ...base, squads, customFormations: [] })
    useStudioStore.setState({ session: { ...base.session, workspaces: { ...base.session.workspaces, '11-a-side': workspace } } })
    const before = structuredClone(useStudioStore.getState().session.workspaces['11-a-side'])
    const slot = workspace.home.lineup[0]!
    const result = useStudioStore.getState().applyAnalysisBoardActions([
      { type: 'move-player', side: 'home', slot_id: slot.id, x: 0.11, y: 0.89 },
      { type: 'add-arrow', from: { x: 0.2, y: 0.5 }, to: { x: 0.7, y: 0.25 }, style: 'run' },
    ])
    expect(result.applied).toBe(2)
    expect(useStudioStore.getState().session.workspaces['11-a-side']).not.toEqual(before)
    useStudioStore.getState().undo()
    expect(useStudioStore.getState().session.workspaces['11-a-side']).toEqual(before)
  })
})
