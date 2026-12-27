import { Fragment, useEffect, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { initializeProjects, saveProject, useProjectStore } from '@/store/projectStore'
import { getLocalScopeKey, subscribeLocalScope } from '@/services/persistence/scope'
import { startActiveDraftAutosave } from '@/services/persistence/draft'
import { bindCapabilitySessionWatch } from '@/services/auth/capabilities'

export function PersistenceBoundary({ children }: { children: ReactNode }) {
  const ready = useProjectStore((state) => state.ready)
  const scopeKey = useSyncExternalStore(subscribeLocalScope, getLocalScopeKey, getLocalScopeKey)
  useEffect(() => {
    bindCapabilitySessionWatch()
    void initializeProjects()
    const stopDraftAutosave = startActiveDraftAutosave()
    const onUnload = (event: BeforeUnloadEvent) => {
      if (['unsaved', 'saving', 'error', 'memory'].includes(useProjectStore.getState().status)) { event.preventDefault(); event.returnValue = '' }
    }
    const onHidden = () => { if (document.visibilityState === 'hidden' && useProjectStore.getState().status === 'unsaved') void saveProject() }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      stopDraftAutosave()
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [])
  if (!ready) return <main className="grid min-h-screen place-items-center bg-canvas text-ink" role="status">Opening local projects…</main>
  // Remounting the subtree on a scope switch discards every page's in-memory simulator/analyst/project state.
  return <Fragment key={scopeKey}>{children}</Fragment>
}
