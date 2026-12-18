import type { EditorTool } from '@/domain/drawing'

export const EDITOR_TOOLS: readonly { id: EditorTool; label: string; key: string; hint: string }[] = [
  { id: 'select', label: 'Select', key: 'V', hint: 'Select a drawing or player. Drag a player to move; drag empty pitch to orbit.' },
  { id: 'pass', label: 'Passing line', key: 'P', hint: 'Drag from start to end, or click two points. Esc cancels.' },
  { id: 'movement', label: 'Movement arrow', key: 'M', hint: 'Drag from start to end, or click two points. Esc cancels.' },
  { id: 'run', label: 'Running path', key: 'R', hint: 'Click points. Enter or double-click finishes; Esc cancels.' },
  { id: 'defensive-line', label: 'Defensive line', key: 'D', hint: 'Drag from start to end, or click two points. Esc cancels.' },
  { id: 'pressing-zone', label: 'Pressing zone', key: 'Z', hint: 'Click at least three corners. Click the first corner, Enter or double-click to finish.' },
  { id: 'tactical-area', label: 'Tactical area', key: 'A', hint: 'Click at least three corners. Click the first corner, Enter or double-click to finish.' },
  { id: 'freehand', label: 'Freehand annotation', key: 'F', hint: 'Hold and drag to draw. Release to finish; Esc cancels.' },
  { id: 'note', label: 'Text note', key: 'N', hint: 'Click a pitch location, then enter your coaching note.' },
]
