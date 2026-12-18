import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { TextField } from '@/components/ui/TextField'
import { Select } from '@/components/ui/Select'
import { MATCH_FORMATS } from '@/domain'
import { useStudioStore } from '@/store'
import { ProjectStatus } from '@/features/sessions/ProjectStatus'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'

export function LibraryPage() {
  useDocumentTitle('Tactical Library')
  const squads = useStudioStore((s) => s.squads)
  const formations = useStudioStore((s) => s.customFormations)
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [format, setFormat] = useState('all')
  const [remove, setRemove] = useState<{ id: string; type: string } | null>(null)
  const [error, setError] = useState('')
  const items = [
    ...squads.map((s) => ({ id: s.id, name: s.name, type: 'squad', format: s.formatScope, detail: `${s.players.length} players`, link: '/squads' })),
    ...formations.map((f) => ({ id: f.id, name: f.name, type: 'formation', format: f.format, detail: `${f.slots.length} positions`, link: '/formations' })),
  ].filter((item) => (type === 'all' || item.type === type) && (format === 'all' || item.format === 'all' || item.format === format) && item.name.toLowerCase().includes(query.toLowerCase()))
  function duplicate(id: string, type: string) {
    const state = useStudioStore.getState()
    state.beginEditGroup()
    try {
      if (type === 'squad') {
        const squad = state.squads.find((s) => s.id === id)!
        let name = `${squad.name.slice(0, 48)} copy`
        for (let n = 2; state.squads.some((s) => s.name.toLowerCase() === name.toLowerCase()); n += 1) name = `${squad.name.slice(0, 48)} copy ${n}`
        const created = state.createSquad({ ...squad, name })
        if (!created) throw new Error('Unable to duplicate this squad. Check its profile and library limits.')
        for (const player of squad.players) if (!useStudioStore.getState().addPlayer(created, player)) throw new Error('Unable to copy a player; the duplicate was cancelled.')
      } else {
        const formation = state.customFormations.find((f) => f.id === id)!
        let name = `${formation.name.slice(0, 48)} copy`
        for (let n = 2; state.customFormations.some((f) => f.format === formation.format && f.name.toLowerCase() === name.toLowerCase()); n += 1) name = `${formation.name.slice(0, 48)} copy ${n}`
        if (!state.createFormation({ ...formation, name })) throw new Error('Unable to duplicate this formation.')
      }
      useStudioStore.getState().endEditGroup()
      setError('')
    } catch (error) { useStudioStore.getState().cancelEditGroup(); setError(error instanceof Error ? error.message : 'Unable to duplicate item.') }
  }
  return <div className="mx-auto max-w-[1240px] space-y-5 px-5 py-6 sm:px-8" data-library-page="">
    <h1 className="text-2xl font-semibold text-ink">Tactical Library</h1>
    <p className="text-sm text-ink-muted">Reusable squads and custom formations are shared by all your local sessions. Changes to a shared squad update its references in every session.</p>
    <ProjectStatus />
    <div className="grid gap-3 sm:grid-cols-3"><TextField label="Search library" value={query} onChange={setQuery} /><Select label="Item type" value={type} onChange={setType} options={[{ value: 'all', label: 'All items' }, { value: 'squad', label: 'Squads' }, { value: 'formation', label: 'Formations' }]} /><Select label="Library format" value={format} onChange={setFormat} options={[{ value: 'all', label: 'All formats' }, ...Object.values(MATCH_FORMATS).map((f) => ({ value: f.id, label: f.name }))]} /></div>
    <div className="flex gap-4 text-sm text-turf-200"><Link to="/squads">Create or edit squads</Link><Link to="/formations">Create or edit formations</Link></div>
    {!items.length ? <Card className="p-6 text-sm text-ink-muted">No matching library items. Create a squad or custom formation to begin.</Card> : null}
    <div className="grid gap-3 md:grid-cols-2">{items.map((item) => <Card key={item.id} className="space-y-3 p-4" data-library-item={item.id}>
      <h2 className="font-semibold text-ink">{item.name}</h2><p className="text-xs text-ink-muted">{item.type} · {item.detail} · {item.format === 'all' ? 'All formats' : MATCH_FORMATS[item.format].name}</p>
      <LibraryRename key={`${item.id}:${item.name}`} name={item.name} onSave={(name) => {
        const state = useStudioStore.getState()
        const ok = item.type === 'squad' ? state.updateSquad(item.id, { ...squads.find((s) => s.id === item.id)!, name }) : state.updateFormation(item.id, { ...formations.find((f) => f.id === item.id)!, name })
        setError(ok ? '' : 'Use a unique, valid name.')
      }} />
      <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => duplicate(item.id, item.type)} data-duplicate-library="">Duplicate</Button><Button variant="danger" onClick={() => setRemove(item)} data-delete-library="">Delete</Button><Link to={item.link} className="px-3 py-2 text-xs text-turf-200">Edit details</Link></div>
    </Card>)}</div>
    {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    <ConfirmDialog open={remove !== null} title="Delete shared library item?" description="Deleting a squad detaches it from every session. Deleting a custom formation retains saved positions in other sessions but removes its library reference. The active Studio uses its default formation." confirmLabel="Delete item" confirmDataAttr="confirm-delete-library" onClose={() => setRemove(null)} onConfirm={() => { if (remove?.type === 'squad') useStudioStore.getState().deleteSquad(remove.id); else if (remove) useStudioStore.getState().deleteFormation(remove.id); setRemove(null) }} />
  </div>
}
function LibraryRename({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState(name)
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSave(draft) }}><TextField label="Library item name" value={draft} onChange={setDraft} maxLength={80} /><Button type="submit" variant="secondary" disabled={!draft.trim() || draft.trim() === name}>Rename</Button></form>
}
