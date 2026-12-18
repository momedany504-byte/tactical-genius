import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { useProjectStore, openProjectSession } from '@/store/projectStore'

export function SessionLibraryCard() {
  const sessions = useProjectStore((s) => s.sessions)
  return <Card className="p-5 sm:p-6" data-session-library="">
    <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold text-ink">Your tactical sessions</h2><Link className="text-xs text-turf-200" to="/sessions">Manage sessions</Link></div>
    <p className="mt-2 text-xs text-ink-muted">Local sessions autosave in this browser. Export JSON to keep a backup.</p>
    <ul className="mt-4 grid gap-2">{[...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4).map((s) => <li key={s.id}><Link to="/studio" onClick={() => openProjectSession(s.id)} className="flex justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs text-ink"><span className="truncate">{s.name}</span><span className="shrink-0 text-ink-subtle">{Object.keys(s.workspaces).length} formats</span></Link></li>)}</ul>
  </Card>
}
