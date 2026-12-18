import { Button } from '@/components/ui/Button'
import { saveProject, currentProject, useProjectStore } from '@/store/projectStore'
import { downloadJson } from '@/services/export/download'

export function ProjectStatus() {
  const state = useProjectStore()
  return <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted" data-project-status={state.status}>
    <span role="status">{state.status === 'saved' ? 'Saved locally' : state.status === 'saving' ? 'Saving…' : state.status === 'memory' ? 'Memory only' : state.status === 'error' ? 'Save failed' : 'Unsaved changes'}</span>
    <Button variant="secondary" onClick={() => void saveProject()} disabled={state.status === 'saving' || state.status === 'memory'} data-save-project="">Save now</Button>
    <Button variant="secondary" onClick={() => downloadJson(currentProject(), 'tactical-genius-project.json')} data-export-project="">Export JSON</Button>
    {state.rawBackup ? <Button variant="secondary" onClick={() => downloadJson(state.rawBackup, 'tactical-genius-raw-backup.json')}>Download raw backup</Button> : null}
    {state.error ? <p role="alert" className="w-full text-gold-200">{state.error}</p> : null}
  </div>
}
