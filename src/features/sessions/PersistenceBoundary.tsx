import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { initializeProjects, saveProject, useProjectStore } from '@/store/projectStore'

export function PersistenceBoundary({ children }: { children: ReactNode }) {
  const ready = useProjectStore((state) => state.ready)
  useEffect(() => {
    void initializeProjects()
    const onUnload = (event: BeforeUnloadEvent) => {
      if (['unsaved', 'saving', 'error', 'memory'].includes(useProjectStore.getState().status)) { event.preventDefault(); event.returnValue = '' }
    }
    const onHidden = () => { if (document.visibilityState === 'hidden' && useProjectStore.getState().status === 'unsaved') void saveProject() }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('visibilitychange', onHidden)
    return () => { window.removeEventListener('beforeunload', onUnload); document.removeEventListener('visibilitychange', onHidden) }
  }, [])
  if (!ready) return <main className="grid min-h-screen place-items-center bg-canvas text-ink" role="status">Opening local projects…</main>
  return children
}
