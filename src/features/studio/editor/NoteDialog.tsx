import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { TextField } from '@/components/ui/TextField'
import type { NormalizedPoint } from '@/domain'
import { useStudioStore } from '@/store'

export function NoteDialog() {
  const point = useStudioStore((state) => state.pendingNote)
  return point ? <NoteForm key={`${point.x},${point.y}`} point={point} /> : null
}
function NoteForm({ point }: { point: NormalizedPoint }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const add = useStudioStore((state) => state.addDrawing)
  const setTool = useStudioStore((state) => state.setEditorTool)
  return <Dialog open onClose={() => setTool('select')} title="Add coaching note" description="Anchor a note at the selected pitch location.">
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!add({ kind: 'note', points: [point], label: text })) setError('Enter a note, or clear a drawing if the workspace has reached 200 drawings.') }}>
      <TextField label="Note text" value={text} onChange={setText} maxLength={240} data-note-text="" />
      {error ? <p role="alert" className="text-[11px] text-red-300">{error}</p> : null}
      <div className="flex gap-2"><Button type="submit" data-save-note="">Add note</Button><Button type="button" variant="secondary" onClick={() => setTool('select')}>Cancel</Button></div>
    </form>
  </Dialog>
}
