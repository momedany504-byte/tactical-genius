import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { MATCH_FORMATS } from '@/domain'
import { useStudioStore } from '@/store'
import { cn } from '@/lib/cn'
import { EDITOR_TOOLS } from './editorTools'
import { ProjectStatus } from '@/features/sessions/ProjectStatus'
import { PngExportButton } from '@/features/sessions/PngExportButton'

export function EditorToolbar() {
  const tool = useStudioStore((state) => state.editorTool)
  const message = useStudioStore((state) => state.editorMessage)
  const format = useStudioStore((state) => state.session.activeFormat)
  const count = useStudioStore((state) => state.session.workspaces[state.session.activeFormat]!.drawings.length)
  const selectedDrawing = useStudioStore((state) => state.selectedDrawingId)
  const selectedPlayer = useStudioStore((state) => state.selectedSlot)
  const history = useStudioStore((state) => state.history)
  const setTool = useStudioStore((state) => state.setEditorTool)
  const undo = useStudioStore((state) => state.undo)
  const redo = useStudioStore((state) => state.redo)
  const clear = useStudioStore((state) => state.clearDrawings)
  const [confirmClear, setConfirmClear] = useState(false)
  return <Card className="p-3.5" data-editor-toolbar="">
    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
      <span>{MATCH_FORMATS[format].name} · <span data-drawing-count={count}>{count} drawings</span> · {selectedDrawing ? 'Drawing selected' : selectedPlayer ? 'Player selected' : 'No selection'}</span>
      <ProjectStatus />
      <PngExportButton />
    </div>
    <div role="toolbar" aria-label="Tactical drawing tools" className="mt-3 flex flex-wrap gap-1.5">
      {EDITOR_TOOLS.map((item) => <button key={item.id} type="button" data-editor-tool={item.id}
        aria-pressed={tool === item.id} aria-keyshortcuts={item.key} title={item.hint}
        onClick={() => setTool(item.id)} className={cn('min-h-9 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors',
          tool === item.id ? 'border-turf-400/40 bg-turf-400/10 text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink')}>
        {item.label} <kbd className="ml-1.5 font-mono text-[9px] opacity-60">{item.key}</kbd>
      </button>)}
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button variant="secondary" onClick={undo} disabled={!history.past.length && !history.group} data-editor-undo="">Undo</Button>
      <Button variant="secondary" onClick={redo} disabled={!history.future.length} data-editor-redo="">Redo</Button>
      <Button variant="secondary" onClick={() => setConfirmClear(true)} disabled={!count} data-clear-drawings="">Clear drawings</Button>
      <span className="text-[10px] text-ink-subtle">Ctrl/Cmd+Z · Shift+Z or Ctrl+Y</span>
    </div>
    <p role="status" className="mt-2.5 text-[11.5px] leading-5 text-ink-muted">{message ?? EDITOR_TOOLS.find((item) => item.id === tool)?.hint}</p>
    <p className="mt-1 text-[10.5px] text-ink-subtle">Up to 200 drawings; zones support 64 corners. Export JSON to keep a portable backup.</p>
    <ConfirmDialog open={confirmClear} title="Clear all drawings?" description={`Remove all ${count} drawings from this ${MATCH_FORMATS[format].name} workspace. You can undo this action.`}
      confirmLabel="Clear drawings" confirmDataAttr="confirm-clear-drawings"
      onClose={() => setConfirmClear(false)} onConfirm={() => { clear(); setConfirmClear(false) }} />
  </Card>
}
