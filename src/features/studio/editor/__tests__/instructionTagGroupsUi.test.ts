import { describe, expect, it } from 'vitest'
import { PLAYER_INSTRUCTION_TAG_GROUPS } from '@/domain'
import instructionPanels from '../InstructionPanels.tsx?raw'

describe('InstructionPanels tag categories', () => {
  it('renders every tag once through the five grouped sections', () => {
    expect(instructionPanels).toContain('PLAYER_INSTRUCTION_TAG_GROUPS.map((group)')
    expect(instructionPanels).toContain('group.tags.map((tag)')
    expect(instructionPanels).toContain('data-instruction-tag-group={group.id}')
    expect(instructionPanels).toContain('t(group.label)')
    // The flat ungrouped grid must not return.
    expect(instructionPanels).not.toContain('PLAYER_INSTRUCTION_TAGS.map')
    const grouped = PLAYER_INSTRUCTION_TAG_GROUPS.flatMap((group) => group.tags)
    expect(grouped).toHaveLength(35)
    expect(new Set(grouped).size).toBe(35)
  })
})
