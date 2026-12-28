import { create } from 'zustand'
import type { ClubBrandKit, MatchFormatId, Matchweek, MatchweekStatus, TacticalSession } from '@/domain'
import { createMatchweek, isValidBrandKit } from '@/domain'
import { createInitialStudioState, createStudioSession } from './studioState'
import { useStudioStore } from './studioStore'
import { emptyHistory } from './editorHistory'
import { createId, nowIso } from '@/lib/id'
import { IndexedDbAdapter } from '@/services/persistence/indexedDb'
import { migrateProject, normalizeOfficialPitchMarkings, validateMatchweek, validateProject } from '@/services/persistence/validation'
import { reconcileSessions } from '@/services/persistence/reconcile'
import { storageErrorMessage } from '@/services/persistence/project'
import type { ProjectData, ProjectEnvelope } from '@/services/persistence/project'
import { currentLocalScope, projectDatabaseName, subscribeLocalScope, type LocalScope } from '@/services/persistence/scope'
import { initializeCloudSync, localWorkspaceChanged, resumeAccountSync, stopCloudSync } from '@/services/cloud/sync'
import type { WorkspaceBundle } from '@/services/cloud/bundle'
import { readValidSimulationRecords, replaceSimulationRecords } from '@/services/simulation/storage'

interface ProjectState {
  ready: boolean
  status: 'loading' | 'saved' | 'unsaved' | 'saving' | 'error' | 'memory'
  sessions: TacticalSession[]
  error: string | null
  rawBackup: unknown
  savedAt: string | null
  brandKit: ClubBrandKit | null
  matchweeks: Matchweek[]
}
interface ScopeRuntime {
  scope: LocalScope
  adapter: IndexedDbAdapter
  revision: number
  generation: number
  persistedGeneration: number
  storageBlocked: boolean
  ready: boolean
  disposed: boolean
  saving: Promise<boolean> | null
  timer: ReturnType<typeof setTimeout> | null
  load: Promise<void>
}
export const useProjectStore = create<ProjectState>()(() => ({ ready: false, status: 'loading', sessions: [], error: null, rawBackup: null, savedAt: null, brandKit: null, matchweeks: [] }))
let runtime: ScopeRuntime | null = null
let suppress = false
let listening = false
const pendingPreservations = new Set<Promise<void>>()

export function currentProject(): ProjectEnvelope {
  const state = useStudioStore.getState()
  const sessions = useProjectStore.getState().sessions
  const catalog = sessions.some((s) => s.id === state.session.id) ? sessions.map((s) => s.id === state.session.id ? state.session : s) : [...sessions, state.session]
  const brandKit = useProjectStore.getState().brandKit
  const matchweeks = useProjectStore.getState().matchweeks
  return {
    schemaVersion: 1,
    savedAt: nowIso(),
    data: {
      activeSessionId: state.session.id,
      sessions: catalog,
      squads: state.squads,
      formations: state.customFormations,
      ...(brandKit ? { brandKit: structuredClone(brandKit) } : {}),
      ...(matchweeks.length ? { matchweeks: structuredClone(matchweeks) } : {}),
    },
  }
}
function install(rt: ScopeRuntime, data: ProjectData): void {
  if (runtime !== rt) return
  const session = data.sessions.find((s) => s.id === data.activeSessionId)!
  suppress = true
  try {
    useStudioStore.setState({ ...createInitialStudioState({ quality: useStudioStore.getState().displayQuality, smartBallSnap: useStudioStore.getState().smartBallSnap }), session, squads: data.squads, customFormations: data.formations, history: emptyHistory() })
    useProjectStore.setState({ sessions: data.sessions, brandKit: data.brandKit ? structuredClone(data.brandKit) : null, matchweeks: data.matchweeks ? structuredClone(data.matchweeks) : [] })
  } finally { suppress = false }
}
function markChanged(rt: ScopeRuntime): void {
  rt.generation += 1
  if (runtime !== rt || rt.disposed) return
  useProjectStore.setState({ status: rt.storageBlocked ? 'memory' : 'unsaved' })
  if (rt.timer) clearTimeout(rt.timer)
  if (!rt.storageBlocked) {
    rt.timer = setTimeout(() => { rt.timer = null; if (runtime === rt) void saveProject() }, 700)
  }
}
function onStudioChange(next: ReturnType<typeof useStudioStore.getState>, previous: ReturnType<typeof useStudioStore.getState>): void {
  if (suppress) return
  const rt = runtime
  if (!rt || !rt.ready || rt.disposed) return
  if (next.session === previous.session && next.squads === previous.squads && next.customFormations === previous.customFormations) return
  const project = currentProject().data
  if (next.squads !== previous.squads || next.customFormations !== previous.customFormations) project.sessions = reconcileSessions(project)
  useProjectStore.setState({ sessions: project.sessions })
  markChanged(rt)
}
function cloudAdapterFor(rt: ScopeRuntime) {
  const assertCurrent = () => {
    if (runtime !== rt || rt.disposed) throw new Error('The signed-in account changed. Reload the workspace before syncing.')
  }
  return {
    read: async (): Promise<WorkspaceBundle> => {
      assertCurrent()
      if (rt.storageBlocked || useProjectStore.getState().status === 'error' || useStudioStore.getState().history.group) throw new Error('Finish editing and confirm the device save before syncing. Local recovery data has been kept.')
      if (rt.generation !== rt.persistedGeneration && !await saveProject()) throw new Error('Device storage could not confirm the save. Export a backup before syncing.')
      assertCurrent()
      return { schemaVersion: 1, project: validateProject(normalizeOfficialPitchMarkings(currentProject())), simulations: await readValidSimulationRecords(rt.scope) }
    },
    install: async (bundle: WorkspaceBundle) => {
      assertCurrent()
      if (!await replaceProjectInScope(rt, bundle.project)) throw new Error('The local project save was not confirmed; the previous copy remains in recovery.')
      assertCurrent()
      await replaceSimulationRecords(bundle.simulations, rt.scope)
      assertCurrent()
    },
  }
}
/** The old scope's unsaved work is written to the old scope's database only, never to the new account. */
function preserveScopedWork(previous: ScopeRuntime): void {
  previous.disposed = true
  if (previous.timer) { clearTimeout(previous.timer); previous.timer = null }
  let snapshotProject: ProjectEnvelope | null = null
  if (previous.ready && !previous.storageBlocked && previous.generation !== previous.persistedGeneration && !useStudioStore.getState().history.group) {
    try { snapshotProject = validateProject(currentProject()) } catch { snapshotProject = null }
  }
  if (!snapshotProject && !previous.saving) {
    try { previous.adapter.close?.() } catch { /* Connection already closed. */ }
    return
  }
  const task = (async () => {
    try {
      if (previous.saving) await previous.saving
      if (snapshotProject && previous.ready && !previous.storageBlocked && previous.persistedGeneration !== previous.generation) {
        previous.revision = await previous.adapter.save(snapshotProject, previous.revision)
        previous.persistedGeneration = previous.generation
      }
    } catch {
      // The previous scope's confirmed copy remains in its own database; never retry against the new scope.
    } finally {
      try { previous.adapter.close?.() } catch { /* Connection already closed. */ }
    }
  })()
  pendingPreservations.add(task)
  void task.finally(() => { pendingPreservations.delete(task) })
}
async function loadScope(rt: ScopeRuntime): Promise<void> {
  try {
    const stored = await rt.adapter.load()
    if (runtime !== rt || rt.disposed) return
    if (stored) {
      useProjectStore.setState({ rawBackup: stored.raw })
      const project = migrateProject(stored.raw)
      if (!Number.isSafeInteger(stored.revision) || stored.revision < 1) throw new Error('Stored revision is invalid. Download the raw backup before recovering the project.')
      rt.revision = stored.revision
      install(rt, project.data)
      if (runtime !== rt) return
      useProjectStore.setState({ status: 'saved', savedAt: project.savedAt, rawBackup: null })
    } else {
      useProjectStore.setState({ sessions: [useStudioStore.getState().session], status: 'unsaved', matchweeks: [] })
      markChanged(rt)
    }
  } catch (error) {
    if (runtime !== rt || rt.disposed) return
    rt.storageBlocked = true
    useProjectStore.setState({ status: 'memory', error: storageErrorMessage(error), sessions: [useStudioStore.getState().session], matchweeks: [] })
  }
  if (runtime !== rt || rt.disposed) return
  rt.ready = true
  useProjectStore.setState({ ready: true })
  await initializeCloudSync(cloudAdapterFor(rt), rt.scope.key)
  if (runtime !== rt || rt.disposed) return
  await resumeAccountSync()
}
function switchToScope(scope: LocalScope): void {
  const previous = runtime
  if (previous?.scope.key === scope.key) return
  if (previous) preserveScopedWork(previous)
  // Drop the previous account's cloud snapshot, review copies and timers before rendering the new scope.
  stopCloudSync()
  const rt: ScopeRuntime = {
    scope,
    adapter: new IndexedDbAdapter(projectDatabaseName(scope)),
    revision: 0,
    generation: 0,
    persistedGeneration: 0,
    storageBlocked: false,
    ready: false,
    disposed: false,
    saving: null,
    timer: null,
    load: Promise.resolve(),
  }
  runtime = rt
  // Replace every in-memory project/studio value immediately so the previous account is never rendered again.
  suppress = true
  try {
    useProjectStore.setState({ ready: false, status: 'loading', sessions: [], error: null, rawBackup: null, savedAt: null, brandKit: null, matchweeks: [] })
    useStudioStore.setState({ ...createInitialStudioState({ quality: useStudioStore.getState().displayQuality, smartBallSnap: useStudioStore.getState().smartBallSnap }), history: emptyHistory() })
  } finally { suppress = false }
  rt.load = loadScope(rt)
}
function attachListeners(): void {
  if (listening) return
  listening = true
  useStudioStore.subscribe(onStudioChange)
  subscribeLocalScope(() => {
    if (!runtime) return
    const nextScope = currentLocalScope()
    if (nextScope.key === runtime.scope.key) return
    switchToScope(nextScope)
  })
}
export function initializeProjects(): Promise<void> {
  attachListeners()
  if (!runtime) switchToScope(currentLocalScope())
  else if (runtime.scope.key !== currentLocalScope().key) switchToScope(currentLocalScope())
  return runtime!.load
}
/** Resolves after the active scope's local project (and any preserved previous scope) has settled. */
export async function whenProjectsReady(): Promise<void> {
  for (;;) {
    const rt = runtime
    if (!rt) return
    await rt.load
    await Promise.allSettled([...pendingPreservations])
    if (rt === runtime && pendingPreservations.size === 0) return
  }
}

/** One writer; edits during a transaction are saved in a subsequent transaction, never marked saved early. */
export function saveProject(): Promise<boolean> {
  const rt = runtime
  if (!rt) return Promise.resolve(false)
  if (rt.saving) return rt.saving
  if (rt.timer) { clearTimeout(rt.timer); rt.timer = null }
  if (rt.storageBlocked || !rt.ready || rt.disposed) return Promise.resolve(false)
  const operation = (async () => {
    try {
      do {
        if (rt.disposed || !rt.ready) return false
        if (useStudioStore.getState().history.group) { markChanged(rt); return false }
        const target = rt.generation
        const project = validateProject(currentProject())
        if (runtime === rt) useProjectStore.setState({ status: 'saving', error: null })
        rt.revision = await rt.adapter.save(project, rt.revision)
        rt.persistedGeneration = target
        if (runtime === rt) {
          useProjectStore.setState({ savedAt: project.savedAt })
          localWorkspaceChanged()
        }
      } while (runtime === rt && !rt.disposed && rt.persistedGeneration !== rt.generation)
      if (runtime === rt && !rt.disposed) useProjectStore.setState({ status: 'saved' })
      return true
    } catch (error) {
      if (error instanceof Error && error.name === 'StorageConflictError') rt.storageBlocked = true
      if (runtime === rt && !rt.disposed) useProjectStore.setState({ status: 'error', error: storageErrorMessage(error) })
      return false
    }
  })()
  const tracked = operation.finally(() => { if (rt.saving === tracked) rt.saving = null })
  rt.saving = tracked
  return tracked
}

export function syncCurrentProjectToCloud(): void {
  try { localWorkspaceChanged() } catch { /* Local saves remain independent of cloud sync. */ }
}

export function createProjectSession(name: string, description: string, format: MatchFormatId): boolean {
  const rt = runtime
  if (!rt || !rt.ready || rt.disposed) return false
  if (!name.trim() || name.trim().length > 200 || description.length > 10000) return false
  const current = currentProject().data
  if (current.sessions.length >= 500) return false
  const session = { ...createStudioSession({ initialFormat: format }), name: name.trim(), description }
  install(rt, { ...current, sessions: [...current.sessions, session], activeSessionId: session.id })
  markChanged(rt)
  return true
}
export function openProjectSession(id: string): void {
  const rt = runtime
  if (!rt || !rt.ready) return
  const current = currentProject().data
  if (!current.sessions.some((s) => s.id === id)) return
  install(rt, { ...current, activeSessionId: id })
  markChanged(rt)
}
export function renameProjectSession(id: string, name: string): boolean {
  const rt = runtime
  if (!rt || !rt.ready) return false
  if (!name.trim() || name.trim().length > 200) return false
  const current = currentProject().data
  if (!current.sessions.some((s) => s.id === id)) return false
  install(rt, { ...current, sessions: current.sessions.map((s) => s.id === id ? { ...s, name: name.trim(), updatedAt: nowIso() } : s) })
  markChanged(rt)
  return true
}
export function duplicateProjectSession(id: string): void {
  const rt = runtime
  if (!rt || !rt.ready) return
  const current = currentProject().data
  const original = current.sessions.find((s) => s.id === id)
  if (!original || current.sessions.length >= 500) return
  const session = { ...structuredClone(original), id: createId('session'), name: `${original.name.slice(0, 190)} copy`, createdAt: nowIso(), updatedAt: nowIso() }
  install(rt, { ...current, sessions: [...current.sessions, session] })
  markChanged(rt)
}
export function deleteProjectSession(id: string): void {
  const rt = runtime
  if (!rt || !rt.ready) return
  const current = currentProject().data
  let sessions = current.sessions.filter((s) => s.id !== id)
  if (!sessions.length) sessions = [createStudioSession()]
  install(rt, { ...current, sessions, activeSessionId: sessions.some((s) => s.id === current.activeSessionId) ? current.activeSessionId : sessions[0]!.id })
  markChanged(rt)
}
async function replaceProjectInScope(rt: ScopeRuntime, project: ProjectEnvelope): Promise<boolean> {
  validateProject(project)
  if (runtime !== rt) return false
  if (rt.saving) await rt.saving
  if (runtime !== rt || rt.disposed) return false
  install(rt, structuredClone(project.data))
  markChanged(rt)
  return saveProject()
}
export async function replaceProject(project: ProjectEnvelope): Promise<boolean> {
  const rt = runtime
  if (!rt) return false
  return replaceProjectInScope(rt, project)
}

/**
 * Local-first Club Brand Kit. No account or cloud session is required; the
 * kit is saved inside the same project payload (and therefore inside project
 * file exports and admin Cloud Sync workspace snapshots).
 */
export function saveBrandKit(kit: ClubBrandKit | null): boolean {
  const rt = runtime
  if (!rt || !rt.ready || rt.disposed || rt.storageBlocked) return false
  if (kit !== null && !isValidBrandKit(kit)) return false
  useProjectStore.setState({ brandKit: kit ? structuredClone(kit) : null })
  markChanged(rt)
  return true
}

/** Creates a Matchweek inside the same local/cloud project envelope as sessions. */
export function createProjectMatchweek(input: {
  opponent: string
  matchDate?: string
  format: MatchFormatId
  status?: MatchweekStatus
}): string | null {
  const rt = runtime
  if (!rt || !rt.ready || rt.disposed) return null
  if (!input.opponent.trim() || input.opponent.trim().length > 120) return null
  const current = useProjectStore.getState().matchweeks
  if (current.length >= 100) return null
  const week = createMatchweek(input, { id: createId('matchweek'), now: nowIso() })
  useProjectStore.setState({ matchweeks: [...current, week] })
  markChanged(rt)
  return week.id
}

/** Saves an edited Matchweek (timeline links, checklist, roles and focus notes). */
export function saveProjectMatchweek(week: Matchweek): boolean {
  const rt = runtime
  if (!rt || !rt.ready || rt.disposed) return false
  const current = useProjectStore.getState().matchweeks
  if (!current.some((item) => item.id === week.id)) return false
  let clean: Matchweek
  try { clean = validateMatchweek(week) } catch { return false }
  clean.opponent = clean.opponent.trim().slice(0, 120)
  if (!clean.opponent) return false
  clean.updatedAt = nowIso()
  useProjectStore.setState({ matchweeks: current.map((item) => item.id === clean.id ? clean : item) })
  markChanged(rt)
  return true
}

export function deleteProjectMatchweek(id: string): boolean {
  const rt = runtime
  if (!rt || !rt.ready || rt.disposed) return false
  const current = useProjectStore.getState().matchweeks
  if (!current.some((item) => item.id === id)) return false
  useProjectStore.setState({ matchweeks: current.filter((item) => item.id !== id) })
  markChanged(rt)
  return true
}
