import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { TextField } from '@/components/ui/TextField'
import { Select } from '@/components/ui/Select'
import { MATCH_FORMAT_IDS, MATCH_FORMATS } from '@/domain'
import type { MatchFormatId } from '@/domain'
import type { ProjectEnvelope } from '@/services/persistence/project'
import { parseProjectJson } from '@/services/persistence/validation'
import { createProjectSession, deleteProjectSession, duplicateProjectSession, openProjectSession, renameProjectSession, replaceProject, useProjectStore } from '@/store/projectStore'
import { useStudioStore } from '@/store'
import { ProjectStatus } from './ProjectStatus'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useLanguage } from '@/services/localization'

export function SessionsPage() {
  const { language } = useLanguage()
  useDocumentTitle('Sessions')
  const sessions = useProjectStore((s) => s.sessions)
  const active = useStudioStore((s) => s.session.id)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [format, setFormat] = useState<MatchFormatId>('11-a-side')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('updated')
  const [error, setError] = useState('')
  const [remove, setRemove] = useState<string | null>(null)
  const [imported, setImported] = useState<ProjectEnvelope | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const filtered = sessions.filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt))
  return <div className="mx-auto max-w-[1240px] space-y-5 p-4 sm:p-6" data-sessions-page="">
    <h1 className="text-2xl font-semibold text-ink">Sessions</h1>
    <p className="text-sm text-ink-muted">Your sessions and reusable libraries save in this browser. Export JSON for a portable backup.</p>
    <ProjectStatus />
    <Card className="p-4"><form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); if (createProjectSession(name, description, format)) { setName(''); setDescription(''); setError('') } else setError('Enter a name (up to 200 characters). The library supports up to 500 sessions.') }}>
      <TextField label="Session name" value={name} onChange={setName} maxLength={200} data-session-name="" />
      <Select label="Initial format" value={format} onChange={(value) => setFormat(value as MatchFormatId)} options={MATCH_FORMAT_IDS.map((value) => ({ value, label: MATCH_FORMATS[value].name }))} />
      <TextField label="Description" value={description} onChange={setDescription} maxLength={10000} />
      <Button type="submit" data-create-session="">Create session</Button>
    </form></Card>
    <div className="grid gap-3 sm:grid-cols-2"><TextField label="Search sessions" value={query} onChange={setQuery} /><Select label="Sort sessions" value={sort} onChange={setSort} options={[{ value: 'updated', label: 'Recently updated' }, { value: 'name', label: 'Name' }]} /></div>
    <div className="grid gap-3 lg:grid-cols-2">{filtered.map((session) => <Card key={session.id} className="space-y-3 p-4" data-session-card={session.id}>
      <h2 className="font-semibold text-ink"><span data-user-content="">{session.name}</span>{session.id === active ? ' · Active' : ''}</h2>
      <p data-user-content="" className="text-xs text-ink-muted">{session.description}</p>
      <p className="text-[11px] text-ink-subtle">{Object.keys(session.workspaces).map((key) => MATCH_FORMATS[key as MatchFormatId].name).join(' · ')} · Updated {new Date(session.updatedAt).toLocaleString(language === 'ar' ? 'ar' : 'en')}</p>
      <RenameSession id={session.id} name={session.name} />
      <div className="flex flex-wrap gap-2"><Link className="rounded-lg border border-line px-3 py-2 text-xs text-turf-200" to="/studio" onClick={() => openProjectSession(session.id)} data-open-session="">Open Studio</Link><Button variant="secondary" onClick={() => duplicateProjectSession(session.id)} data-duplicate-session="">Duplicate</Button><Button variant="danger" onClick={() => setRemove(session.id)} data-delete-session="">Delete</Button></div>
    </Card>)}</div>
    {!filtered.length ? <p className="text-sm text-ink-muted">No sessions match your search.</p> : null}
    <Button variant="secondary" onClick={() => input.current?.click()}>Import JSON project</Button>
    <input ref={input} aria-label="Import JSON project" type="file" accept="application/json,.json" className="sr-only" onChange={async (event) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      try { if (file.size > 50_000_000) throw new Error('Project exceeds the 50 MB limit.'); setImported(parseProjectJson(await file.text())); setError('') }
      catch (error) { setError(error instanceof Error ? error.message : 'Unable to read project.') }
    }} />
    {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    <ConfirmDialog open={remove !== null} title="Delete session?" description="This removes the session from this browser. Shared squads and formations are retained. Deleting the last session opens a new empty session." confirmLabel="Delete session" confirmDataAttr="confirm-delete-session" onClose={() => setRemove(null)} onConfirm={() => { if (remove) deleteProjectSession(remove); setRemove(null) }} />
    <ConfirmDialog open={imported !== null} title="Replace this browser's project?" description={`Import ${imported?.data.sessions.length ?? 0} sessions and their libraries, replacing the current project. Export a JSON backup first if you want to retain it.`} confirmLabel="Replace project" confirmDataAttr="confirm-import-project" onClose={() => setImported(null)} onConfirm={() => { if (imported) void replaceProject(imported); setImported(null) }} />
  </div>
}
function RenameSession({ id, name }: { id: string; name: string }) {
  const [draft, setDraft] = useState(name)
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); renameProjectSession(id, draft) }}><TextField label="Rename session" value={draft} onChange={setDraft} maxLength={200} /><Button type="submit" variant="secondary" disabled={!draft.trim() || draft.trim() === name}>Rename</Button></form>
}
