import { create } from 'zustand'
import type { MatchFormatId, TacticalSession } from '@/domain'
import { createInitialStudioState, createStudioSession } from './studioState'
import { useStudioStore } from './studioStore'
import { emptyHistory } from './editorHistory'
import { createId, nowIso } from '@/lib/id'
import { IndexedDbAdapter } from '@/services/persistence/indexedDb'
import { migrateProject, validateProject } from '@/services/persistence/validation'
import { reconcileSessions } from '@/services/persistence/reconcile'
import { storageErrorMessage } from '@/services/persistence/project'
import type { ProjectData, ProjectEnvelope } from '@/services/persistence/project'
import { initializeCloudSync, localWorkspaceChanged } from '@/services/cloud/sync'
import { readValidSimulationRecords, replaceSimulationRecords } from '@/services/simulation/storage'

interface ProjectState {
  ready: boolean
  status: 'loading' | 'saved' | 'unsaved' | 'saving' | 'error' | 'memory'
  sessions: TacticalSession[]
  error: string | null
  rawBackup: unknown
  savedAt: string | null
}
export const useProjectStore = create<ProjectState>()(() => ({ ready: false, status: 'loading', sessions: [], error: null, rawBackup: null, savedAt: null }))
const adapter = new IndexedDbAdapter()
let revision = 0
let generation = 0
let persistedGeneration = 0
let storageBlocked = false
let suppress = false
let initialized: Promise<void> | null = null
let saving: Promise<boolean> | null = null
let timer: ReturnType<typeof setTimeout> | null = null

export function currentProject(): ProjectEnvelope {
  const studio = useStudioStore.getState()
  const sessions = useProjectStore.getState().sessions
  const catalog = sessions.some((s) => s.id === studio.session.id) ? sessions.map((s) => s.id === studio.session.id ? studio.session : s) : [...sessions, studio.session]
  return { schemaVersion: 1, savedAt: nowIso(), data: { activeSessionId: studio.session.id, sessions: catalog, squads: studio.squads, formations: studio.customFormations } }
}
function install(data: ProjectData): void {
  const session = data.sessions.find((s) => s.id === data.activeSessionId)!
  suppress = true
  useStudioStore.setState({ ...createInitialStudioState({ quality: useStudioStore.getState().displayQuality }), session, squads: data.squads, customFormations: data.formations, history: emptyHistory() })
  useProjectStore.setState({ sessions: data.sessions })
  suppress = false
}
function changed(): void {
  generation += 1
  useProjectStore.setState({ status: storageBlocked ? 'memory' : 'unsaved' })
  if (timer) clearTimeout(timer)
  if (!storageBlocked) timer = setTimeout(() => { timer = null; void saveProject() }, 700)
}
export function initializeProjects(): Promise<void> {
  if (initialized) return initialized
  initialized = (async () => {
    try {
      const stored = await adapter.load()
      if (stored) {
        useProjectStore.setState({ rawBackup: stored.raw })
        const project = migrateProject(stored.raw)
        if (!Number.isSafeInteger(stored.revision) || stored.revision < 1) throw new Error('Stored revision is invalid. Download the raw backup before recovering the project.')
        revision = stored.revision
        install(project.data)
        useProjectStore.setState({ status: 'saved', savedAt: project.savedAt, rawBackup: null })
      } else {
        useProjectStore.setState({ sessions: [useStudioStore.getState().session], status: 'unsaved' })
        changed()
      }
    } catch (error) {
      storageBlocked = true
      useProjectStore.setState({ status: 'memory', error: storageErrorMessage(error), sessions: [useStudioStore.getState().session] })
    }
    useProjectStore.setState({ ready: true })
    useStudioStore.subscribe((next, previous) => {
      if (suppress || (next.session === previous.session && next.squads === previous.squads && next.customFormations === previous.customFormations)) return
      const project = currentProject().data
      if (next.squads !== previous.squads || next.customFormations !== previous.customFormations) project.sessions = reconcileSessions(project)
      useProjectStore.setState({ sessions: project.sessions })
      changed()
    })
    await initializeCloudSync({
      read: async () => {
        if (storageBlocked || useProjectStore.getState().status === 'error' || useStudioStore.getState().history.group) throw new Error('Finish editing and confirm the device save before syncing. Local recovery data has been kept.')
        if (generation !== persistedGeneration && !await saveProject()) throw new Error('Device storage could not confirm the save. Export a backup before syncing.')
        return { schemaVersion: 1, project: validateProject(currentProject()), simulations: await readValidSimulationRecords() }
      },
      install: async (bundle) => {
        if (!await replaceProject(bundle.project)) throw new Error('The local project save was not confirmed; the previous copy remains in recovery.')
        await replaceSimulationRecords(bundle.simulations)
      },
    })
  })()
  return initialized
}

/** One writer; edits during a transaction are saved in a subsequent transaction, never marked saved early. */
export function saveProject(): Promise<boolean> {
  if (saving) return saving
  if (timer) { clearTimeout(timer); timer = null }
  if (storageBlocked) return Promise.resolve(false)
  saving = (async () => {
    try {
      do {
        if (useStudioStore.getState().history.group) { changed(); return false }
        const target = generation
        const project = validateProject(currentProject())
        useProjectStore.setState({ status: 'saving', error: null })
        revision = await adapter.save(project, revision)
        persistedGeneration = target
        useProjectStore.setState({ savedAt: project.savedAt })
        localWorkspaceChanged()
      } while (persistedGeneration !== generation)
      useProjectStore.setState({ status: 'saved' })
      return true
    } catch (error) {
      if (error instanceof Error && error.name === 'StorageConflictError') storageBlocked = true
      useProjectStore.setState({ status: 'error', error: storageErrorMessage(error) })
      return false
    }
  })().finally(() => { saving = null })
  return saving
}

export function syncCurrentProjectToCloud(): void {
  try { localWorkspaceChanged() } catch { /* Local saves remain independent of cloud sync. */ }
}

export function createProjectSession(name: string, description: string, format: MatchFormatId): boolean {
  if (!name.trim() || name.trim().length > 200 || description.length > 10000) return false
  const current = currentProject().data
  if (current.sessions.length >= 500) return false
  const session = { ...createStudioSession({ initialFormat: format }), name: name.trim(), description }
  install({ ...current, sessions: [...current.sessions, session], activeSessionId: session.id })
  changed()
  return true
}
export function openProjectSession(id: string): void {
  const current = currentProject().data
  if (!current.sessions.some((s) => s.id === id)) return
  install({ ...current, activeSessionId: id })
  changed()
}
export function renameProjectSession(id: string, name: string): boolean {
  if (!name.trim() || name.trim().length > 200) return false
  const current = currentProject().data
  if (!current.sessions.some((s) => s.id === id)) return false
  install({ ...current, sessions: current.sessions.map((s) => s.id === id ? { ...s, name: name.trim(), updatedAt: nowIso() } : s) })
  changed()
  return true
}
export function duplicateProjectSession(id: string): void {
  const current = currentProject().data
  const original = current.sessions.find((s) => s.id === id)
  if (!original || current.sessions.length >= 500) return
  const session = { ...structuredClone(original), id: createId('session'), name: `${original.name.slice(0, 190)} copy`, createdAt: nowIso(), updatedAt: nowIso() }
  install({ ...current, sessions: [...current.sessions, session] })
  changed()
}
export function deleteProjectSession(id: string): void {
  const current = currentProject().data
  let sessions = current.sessions.filter((s) => s.id !== id)
  if (!sessions.length) sessions = [createStudioSession()]
  install({ ...current, sessions, activeSessionId: sessions.some((s) => s.id === current.activeSessionId) ? current.activeSessionId : sessions[0]!.id })
  changed()
}
export async function replaceProject(project: ProjectEnvelope): Promise<boolean> {
  validateProject(project)
  if (saving) await saving
  install(structuredClone(project.data))
  changed()
  return storageBlocked ? false : saveProject()
}
