import { Button } from '@/components/ui/Button'
import { saveProject, useProjectStore } from '@/store/projectStore'
import { useLanguage } from '@/services/localization'

export function ProjectStatus() {
  const { t } = useLanguage()
  const state = useProjectStore()
  return <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted" data-project-status={state.status}>
    <span role="status">{t(state.status === 'saved' ? 'Saved locally' : state.status === 'saving' ? 'Saving…' : state.status === 'memory' ? 'Memory only' : state.status === 'error' ? 'Save failed' : 'Unsaved changes')}</span>
    <Button variant="secondary" onClick={() => void saveProject()} disabled={state.status === 'saving' || state.status === 'memory'} data-save-project="">{t('Save now')}</Button>
    {state.error ? <p role="alert" className="w-full text-gold-200">{t(state.error)}</p> : null}
  </div>
}
