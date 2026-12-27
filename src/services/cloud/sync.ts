import { CloudClientError, ensurePersonalWorkspace, loadCloudProject, migrateProject } from './client'
import { cloudConfigured } from './config'
import { readCloudSession } from './session'
import { decideSync, hasCoachingData, sameBundle, validateBundle } from './bundle'
import type { SyncDecision, WorkspaceBundle } from './bundle'
import { preserveCopy, readJournal, writeJournal } from './journal'
import type { SyncJournal } from './journal'
import { getLocalScopeKey, scopeForUserId } from '@/services/persistence/scope'
import { mergeProjectData } from '@/services/persistence/mergeProject'
import { ensureCloudAccess } from '@/services/auth/capabilities'

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error'
export type WorkspaceSwitchBlockCode = 'conflict' | 'error' | 'offline' | 'timeout' | 'unsynced' | 'unavailable'
/**
 * The switch was stopped before the local cache was replaced. `canDiscardLocal`
 * means the caller may retry with `discardLocalChanges` after the coach
 * explicitly confirms that the unsynced edits on this device can be dropped.
 */
export class WorkspaceSwitchBlockedError extends Error {
  readonly code: WorkspaceSwitchBlockCode
  readonly canDiscardLocal: boolean
  constructor(message: string, code: WorkspaceSwitchBlockCode, canDiscardLocal = false) {
    super(message)
    this.name = 'WorkspaceSwitchBlockedError'
    this.code = code
    this.canDiscardLocal = canDiscardLocal
  }
}
export interface SelectCloudWorkspaceOptions { discardLocalChanges?: boolean }
/** How long a workspace switch waits for an already-running background sync. */
export const WORKSPACE_SWITCH_TIMEOUT_MS = 15_000
const SWITCH_SYNC_ATTEMPTS = 4
interface Review { local: WorkspaceBundle; remote: WorkspaceBundle | null; revision: number; workspaceId: string; userId: string; legacy: boolean }
interface SyncSnapshot { status: CloudSyncStatus; message: string; workspaceId: string | null; review: Review | null; installing: boolean; recoveryPending: boolean }
interface LocalAdapter { read: () => Promise<WorkspaceBundle>; install: (bundle: WorkspaceBundle) => Promise<void> }
let snapshot: SyncSnapshot = { status: 'local', message: 'Saved on this device', workspaceId: null, review: null, installing: false, recoveryPending: false }
const listeners = new Set<() => void>()
let adapter: LocalAdapter | null = null
let journal: SyncJournal = { binding: null, pendingInstall: null }
let initialized = false
let scopeKey: string | null = null
let running: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let retryDelay = 3000
let epoch = 0
let rerun = false
let resuming: Promise<void> | null = null
let switching: Promise<void> | null = null
function publish(patch: Partial<SyncSnapshot>) { snapshot = { ...snapshot, ...patch }; for (const listener of listeners) listener() }
function mergeWorkspaceBundles(local: WorkspaceBundle, remote: WorkspaceBundle): WorkspaceBundle {
  const data = mergeProjectData(remote.project.data, local.project.data, { boardSuffix: ' (Device)' })
  const simulations: unknown[] = [...remote.simulations]
  const seen = new Set(simulations.map((record) => String((record as { id?: unknown }).id ?? '')))
  for (const record of local.simulations) {
    const id = String((record as { id?: unknown }).id ?? '')
    if (!seen.has(id)) { simulations.push(record); seen.add(id) }
  }
  return { schemaVersion: 1, project: { schemaVersion: 1, savedAt: new Date().toISOString(), data }, simulations }
}
function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback
}
function logSyncFailure(error: unknown) {
  if (typeof console === 'undefined') return
  const code = error instanceof CloudClientError ? ` (${error.code})` : ''
  console.error(`[cloud-sync] workspace sync failed${code}: ${errorText(error, 'Unknown error.')}`)
}
/** Wait for an in-flight sync without letting a hung request block a workspace switch forever. */
function settleWithin(run: Promise<void>, deadline: number): Promise<boolean> {
  const remaining = deadline - Date.now()
  if (remaining <= 0) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    const timeout = setTimeout(() => resolve(false), remaining)
    void run.then(
      () => { clearTimeout(timeout); resolve(true) },
      () => { clearTimeout(timeout); resolve(true) },
    )
  })
}
function switchTimeoutError(): WorkspaceSwitchBlockedError {
  return new WorkspaceSwitchBlockedError('The previous workspace sync did not finish in time. Retry sync before opening another workspace.', 'timeout')
}
export const getCloudSyncSnapshot = () => snapshot
export function subscribeCloudSync(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }
export const getSelectedCloudWorkspace = () => snapshot.workspaceId
function isActiveScope(scope: string | null, userId: string): boolean {
  return Boolean(scope) && scopeKey === scope && scopeForUserId(userId).key === scope
}
function stillCurrent(userId: string, workspaceId: string, generation: number) {
  return generation === epoch && isActiveScope(scopeKey, userId) && readCloudSession()?.user.id === userId && snapshot.workspaceId === workspaceId
}
function schedule(delay = 900) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; void refreshWorkspace() }, delay)
}
export function localWorkspaceChanged() {
  if (!initialized || snapshot.installing || !snapshot.workspaceId) return
  if (running) rerun = true
  const online = typeof navigator === 'undefined' || navigator.onLine
  if (!snapshot.review) { publish({ status: online ? 'syncing' : 'offline', message: online ? 'Syncing changes…' : 'Offline · changes are saved on this device' }); schedule() }
}
export function stopCloudSync() {
  epoch += 1
  if (timer) clearTimeout(timer)
  timer = null; rerun = false; resuming = null
  initialized = false
  adapter = null
  scopeKey = null
  journal = { binding: null, pendingInstall: null }
  publish({ status: 'local', message: 'Saved on this device', workspaceId: null, review: null, installing: false, recoveryPending: false })
}
/** Wait for an already-started write without starting queued work after explicit device-only sign-out. */
export async function waitForActiveWorkspaceWrite(): Promise<void> {
  if (running) await running
  if (timer) { clearTimeout(timer); timer = null }
  rerun = false
}
/** Finish any queued cloud write before sign-out; the device copy is saved separately first. */
export async function flushWorkspaceSync(): Promise<'synced' | 'local-only' | 'pending'> {
  if (timer) { clearTimeout(timer); timer = null }
  if (!(await ensureCloudAccess())) {
    await waitForActiveWorkspaceWrite()
    return 'local-only'
  }
  const scope = scopeKey
  const userId = readCloudSession()?.user.id
  if (!snapshot.workspaceId || !cloudConfigured() || !adapter) {
    await waitForActiveWorkspaceWrite()
    return 'local-only'
  }
  if (!userId || !isActiveScope(scope, userId) || (typeof navigator !== 'undefined' && !navigator.onLine)) return 'pending'
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (!isActiveScope(scope, userId) || readCloudSession()?.user.id !== userId) return 'pending'
    if (snapshot.review) return 'pending'
    await refreshWorkspace()
    if (!isActiveScope(scope, userId) || readCloudSession()?.user.id !== userId) return 'pending'
    if (running) await running
    if (snapshot.review || snapshot.status === 'error' || snapshot.status === 'offline') return 'pending'
    if (snapshot.status === 'synced' && !timer && !rerun && !running && journal.binding?.workspaceId === snapshot.workspaceId && journal.binding.userId === userId) {
      try {
        if (sameBundle(await adapter!.read(), journal.binding.base)) return 'synced'
      } catch { return 'pending' }
    }
    if (timer) { clearTimeout(timer); timer = null }
  }
  return 'pending'
}
export async function initializeCloudSync(local: LocalAdapter, key: string = getLocalScopeKey()): Promise<void> {
  const generation = ++epoch
  if (timer) { clearTimeout(timer); timer = null }
  rerun = false
  resuming = null
  const previousRunning = running
  adapter = local
  scopeKey = key
  initialized = false
  journal = { binding: null, pendingInstall: null }
  publish({ status: 'local', message: 'Saved on this device', workspaceId: null, review: null, installing: false, recoveryPending: false })
  if (previousRunning) { try { await previousRunning } catch { /* Previous scope settled. */ } }
  if (generation !== epoch || scopeKey !== key) return
  try {
    const loaded = await readJournal(key)
    if (generation !== epoch || scopeKey !== key) return
    journal = loaded
    initialized = true
    if (journal.pendingInstall) {
      publish({ status: 'error', message: 'A workspace restore was interrupted. Choose the before or target copy to recover.', recoveryPending: true })
      return
    }
    const userId = readCloudSession()?.user.id
    if (userId && scopeForUserId(userId).key === key && journal.binding?.userId === userId) {
      publish({ workspaceId: journal.binding.workspaceId, review: null })
      await refreshWorkspace()
    }
  } catch (error) { if (generation === epoch) publish({ status: 'error', message: error instanceof Error ? error.message : 'Workspace recovery storage is unavailable.' }) }
}
/**
 * Flush edits for the workspace we are leaving before its local cache is
 * replaced by another workspace. A clean cache compared with `sameBundle`
 * (which ignores local-only timestamps) resolves immediately. An in-flight
 * background sync is awaited instead of being reported as a failure. Any
 * terminal sync failure is surfaced with its real reason so the caller can
 * offer Retry or an explicit discard-and-switch.
 */
async function flushLeavingWorkspace(scope: string, deadline: number, discardLocalChanges: boolean): Promise<void> {
  const userId = readCloudSession()?.user.id
  const workspaceId = snapshot.workspaceId
  if (!adapter || !initialized || scopeKey !== scope || !userId || !workspaceId) return
  if (timer) { clearTimeout(timer); timer = null }
  if (journal.pendingInstall) {
    throw new WorkspaceSwitchBlockedError('A workspace restore is interrupted. Recover the saved copy in More before opening another workspace.', 'unavailable')
  }
  if (snapshot.review && !discardLocalChanges) {
    throw new WorkspaceSwitchBlockedError(snapshot.message || 'Review the device and shared copies before continuing.', 'conflict', true)
  }
  // Even an explicit discard must not race a refresh that is about to install
  // another workspace, but it must not wait forever either.
  if (running && !await settleWithin(running, deadline)) {
    const blocked = switchTimeoutError()
    publish({ status: 'error', message: blocked.message })
    throw blocked
  }
  if (!adapter || !initialized || scopeKey !== scope) {
    throw new WorkspaceSwitchBlockedError('The signed-in account or local workspace changed before the switch completed. Try again.', 'unavailable')
  }
  if (discardLocalChanges) return
  for (let attempt = 0; attempt < SWITCH_SYNC_ATTEMPTS; attempt += 1) {
    const binding = journal.binding
    // Only the binding for the workspace we are leaving can prove its edits were synced.
    if (!binding || binding.userId !== userId || binding.workspaceId !== snapshot.workspaceId) return
    let local: WorkspaceBundle
    try { local = await adapter.read() } catch (error) {
      const message = errorText(error, 'The device copy could not be read.')
      publish({ status: 'error', message })
      throw new WorkspaceSwitchBlockedError(`The device copy could not be confirmed before switching. ${message}`, 'error')
    }
    if (sameBundle(local, binding.base)) return
    if (snapshot.review) {
      throw new WorkspaceSwitchBlockedError(snapshot.message || 'Review the device and shared copies before continuing.', 'conflict', true)
    }
    if (timer) { clearTimeout(timer); timer = null }
    await refreshWorkspace()
    if (!adapter || !initialized || scopeKey !== scope) {
      throw new WorkspaceSwitchBlockedError('The signed-in account or local workspace changed before the switch completed. Try again.', 'unavailable')
    }
    if (snapshot.review) {
      throw new WorkspaceSwitchBlockedError(snapshot.message || 'Review the device and shared copies before continuing.', 'conflict', true)
    }
    if (snapshot.status === 'error' || snapshot.status === 'offline') {
      // Keep the real network/auth/RLS/conflict/HTTP reason from the sync
      // instead of replacing it with the old generic "still syncing" lock.
      throw new WorkspaceSwitchBlockedError(`The latest changes could not be synced: ${snapshot.message}`, snapshot.status, true)
    }
    // A sync that succeeded while more local edits arrived leaves a rerun
    // queued; the next iteration waits for it and flushes the new edits too.
  }
  const binding = journal.binding
  try {
    if (binding && sameBundle(await adapter.read(), binding.base)) return
  } catch { /* The blocked error below is clearer than a stale read. */ }
  throw new WorkspaceSwitchBlockedError('Your latest local changes have not finished syncing. Retry sync, or confirm discarding them to open another workspace.', 'unsynced', true)
}
async function openWorkspace(workspaceId: string, options: SelectCloudWorkspaceOptions): Promise<void> {
  if (!adapter || !initialized || !scopeKey) return
  const scope = scopeKey
  const discardLocalChanges = options.discardLocalChanges === true
  if (snapshot.workspaceId === workspaceId) {
    // Already open: only a retry is needed; never "switch" over the same cache.
    await refreshWorkspace()
    if (!adapter || !initialized || scopeKey !== scope) return
    if (snapshot.status === 'error' || snapshot.status === 'offline') {
      throw new WorkspaceSwitchBlockedError(`The workspace could not be synced: ${snapshot.message}`, snapshot.status)
    }
    return
  }
  const deadline = Date.now() + WORKSPACE_SWITCH_TIMEOUT_MS
  await flushLeavingWorkspace(scope, deadline, discardLocalChanges)
  if (!adapter || !initialized || scopeKey !== scope || !scopeKey) return
  epoch += 1
  if (timer) { clearTimeout(timer); timer = null }
  rerun = false
  if (running) {
    if (!await settleWithin(running, deadline)) {
      const blocked = switchTimeoutError()
      publish({ status: 'error', message: blocked.message })
      throw blocked
    }
    if (!adapter || !initialized || scopeKey !== scope) return
  }
  publish({ workspaceId, review: null, status: 'syncing', message: 'Checking workspace copies…' })
  await refreshWorkspace({ discardLeavingLocal: discardLocalChanges })
  if (!adapter || !initialized || scopeKey !== scope) return
  if (snapshot.workspaceId === workspaceId && snapshot.status === 'syncing' && !running && !timer && !snapshot.review && !journal.pendingInstall) {
    // refreshWorkspace returns early when cloud sync is unavailable (for
    // example misconfigured or offline). Never leave "Saving…" spinning.
    publish({ status: 'error', message: 'The workspace sync did not complete. Check your connection and retry sync.' })
  }
}
export async function selectCloudWorkspace(workspaceId: string, options: SelectCloudWorkspaceOptions = {}): Promise<void> {
  // Serialize switches: two rapid Open clicks must never interleave their
  // pre-switch flush, epoch increment and cache install. The latest click
  // starts from the previous switch's settled state.
  const scopeAtRequest = scopeKey
  const previous = switching
  const task = (async () => {
    if (previous) { try { await previous } catch { /* The next switch starts from the previous attempt's settled state. */ } }
    if (scopeAtRequest !== null && scopeKey !== scopeAtRequest) return
    if (!(await ensureCloudAccess())) return
    await openWorkspace(workspaceId, options)
  })()
  switching = task
  // Callers still receive rejections from `task`; this only prevents an
  // unhandled rejection when a superseded switch is not awaited by its caller.
  void task.catch(() => { /* Reported through the returned promise. */ })
  try { await task } finally { if (switching === task) switching = null }
}
async function locked(action: () => Promise<void>) {
  if (typeof navigator === 'undefined' || !navigator.locks) throw new Error('This browser cannot safely coordinate workspace sync. Keep working locally or use a current browser.')
  await navigator.locks.request('tg-workspace-sync', action)
}
async function installBundle(target: WorkspaceBundle, before: WorkspaceBundle, userId: string, workspaceId: string, revision: number, scope: string, generation: number) {
  const currentAdapter = adapter
  if (!currentAdapter || !stillCurrent(userId, workspaceId, generation)) throw new Error('The signed-in account or workspace changed before restoring the shared copy.')
  // Journal intent before touching either existing database. A crash cannot erase the recovery copy.
  await preserveCopy('Before loading shared workspace', before, scope)
  if (!stillCurrent(userId, workspaceId, generation)) throw new Error('The signed-in account or workspace changed before restoring the shared copy.')
  journal = { ...journal, pendingInstall: { before, target } }
  await writeJournal(journal, scope)
  if (!stillCurrent(userId, workspaceId, generation)) throw new Error('The signed-in account or workspace changed before restoring the shared copy.')
  publish({ installing: true })
  try {
    const latest = await currentAdapter.read()
    if (!stillCurrent(userId, workspaceId, generation)) throw new Error('The signed-in account changed while the shared copy was loading.')
    if (!sameBundle(latest, before)) throw new Error('Local work changed while the shared copy was loading. Review both copies again.')
    await currentAdapter.install(target)
    if (!stillCurrent(userId, workspaceId, generation)) throw new Error('The signed-in account changed while the shared copy was loading.')
    journal = { binding: { userId, workspaceId, revision, base: target }, pendingInstall: null }
    await writeJournal(journal, scope)
  } catch (error) {
    if (scopeKey === scope && generation === epoch) publish({ status: 'error', message: 'The copy install was interrupted. Choose the before or target copy in Account and workspace.', recoveryPending: true })
    throw error
  } finally { if (scopeKey === scope && generation === epoch) publish({ installing: false }) }
}
async function remember(bundle: WorkspaceBundle, userId: string, workspaceId: string, revision: number, scope: string) {
  journal = { binding: { userId, workspaceId, revision, base: bundle }, pendingInstall: null }
  await writeJournal(journal, scope)
}
async function reviewCopies(local: WorkspaceBundle, remote: WorkspaceBundle | null, revision: number, userId: string, workspaceId: string, legacy: boolean, scope: string, generation: number) {
  await preserveCopy('Local copy at sync review', local, scope)
  if (remote) await preserveCopy('Shared copy at sync review', remote, scope)
  if (!stillCurrent(userId, workspaceId, generation)) return
  publish({ status: 'conflict', message: 'Review the device and shared copies before continuing.', review: { local, remote, revision, userId, workspaceId, legacy } })
}
function sameBinding(current: SyncJournal['binding'], persisted: SyncJournal['binding']): boolean {
  if (current === persisted) return true
  return Boolean(current && persisted && current.userId === persisted.userId && current.workspaceId === persisted.workspaceId && sameBundle(current.base, persisted.base))
}
export async function refreshWorkspace(options: { discardLeavingLocal?: boolean } = {}): Promise<void> {
  if (running) { rerun = true; return running }
  if (!(await ensureCloudAccess())) {
    if (snapshot.workspaceId) stopCloudSync()
    return
  }
  const userId = readCloudSession()?.user.id
  const workspaceId = snapshot.workspaceId
  const scope = scopeKey
  const currentAdapter = adapter
  if (!initialized || !currentAdapter || !scope || !cloudConfigured() || !userId || !workspaceId || !isActiveScope(scope, userId) || snapshot.review || journal.pendingInstall) return
  if (typeof navigator !== 'undefined' && !navigator.onLine) { publish({ status: 'offline', message: 'Offline · changes are saved on this device' }); return }
  const generation = epoch
  running = locked(async () => {
    if (!stillCurrent(userId, workspaceId, generation)) return
    publish({ status: 'syncing', message: 'Syncing changes…' })
    // Another tab may have advanced the journal. Never adopt its revision without its exact base.
    const persisted = await readJournal(scope)
    if (!stillCurrent(userId, workspaceId, generation)) return
    if (persisted.pendingInstall) throw new Error('A restore needs recovery. Open Account and workspace.')
    // Compare the actual coaching payload, never timestamps or object key
    // order: reading/saving a clean workspace rewrites `savedAt`, and that
    // local-only metadata must not look like another tab's newer work.
    if (!sameBinding(journal.binding, persisted.binding)) {
      throw new Error('Another tab synced newer work. Export this tab’s work and reload before syncing.')
    }
    const cloud = await loadCloudProject(workspaceId, userId)
    if (!stillCurrent(userId, workspaceId, generation)) return
    const local = await currentAdapter.read()
    if (!stillCurrent(userId, workspaceId, generation)) return
    const remote = cloud ? validateBundle({ schemaVersion: 1, project: cloud.project, simulations: cloud.simulations }) : null
    const binding = journal.binding
    const established = binding?.userId === userId && binding.workspaceId === workspaceId
    const previousBinding = binding && binding.userId === userId && binding.workspaceId !== workspaceId ? binding : null
    // A clean cache of the workspace being left may adopt the newly opened
    // workspace without a review: load its cloud copy, or seed it when empty.
    const leavingClean = Boolean(previousBinding && (options.discardLeavingLocal || sameBundle(local, previousBinding.base)))
    let decision: SyncDecision
    let firstSyncMerge: WorkspaceBundle | null = null
    if (!established && leavingClean) {
      // A clean cache of the workspace being left (or a cache the coach
      // explicitly chose to discard) adopts the target workspace without a
      // review: load its cloud copy, or seed it when empty. This also applies
      // to older legacy rows so switching never depends on the row's shape.
      decision = !remote ? 'push' : sameBundle(local, remote) ? 'equal' : 'pull'
    } else if (!established) {
      // First sync from this device: never silently replace either copy when
      // both sides contain real coaching work — union them instead.
      if (!remote || !hasCoachingData(remote)) decision = 'push'
      else if (!hasCoachingData(local)) decision = 'pull'
      else if (sameBundle(local, remote)) decision = 'equal'
      else {
        firstSyncMerge = mergeWorkspaceBundles(local, remote)
        decision = sameBundle(firstSyncMerge, local) ? 'push' : sameBundle(firstSyncMerge, remote) ? 'pull' : 'merge'
      }
    } else if (cloud?.legacy) {
      // Legacy rows are migrated to the snapshot table on pull; only ask when
      // both sides actually hold different coaching work.
      decision = hasCoachingData(local) && (!remote || !hasCoachingData(remote) || !sameBundle(local, remote)) ? 'conflict' : 'pull'
    } else {
      decision = decideSync(local, remote, established ? binding.base : null, established)
    }
    if (!stillCurrent(userId, workspaceId, generation)) return
    if (decision === 'conflict') { await reviewCopies(local, remote, cloud?.revision ?? 0, userId, workspaceId, Boolean(cloud?.legacy), scope, generation); return }
    if (decision === 'push') {
      const previous = established && binding ? binding.base : remote
      if (previous) await preserveCopy('Shared copy before sync update', previous, scope)
      if (!stillCurrent(userId, workspaceId, generation)) return
      const revision = await migrateProject(local.project, workspaceId, cloud?.revision, local.simulations, userId)
      if (!stillCurrent(userId, workspaceId, generation)) return
      await remember(local, userId, workspaceId, revision, scope)
    } else if (decision === 'pull') {
      const revision = cloud!.legacy
        ? await migrateProject(remote!.project, workspaceId, undefined, remote!.simulations, userId)
        : cloud!.revision
      if (!stillCurrent(userId, workspaceId, generation)) return
      await installBundle(remote!, local, userId, workspaceId, revision, scope, generation)
    } else if (decision === 'merge') {
      const merged = firstSyncMerge ?? mergeWorkspaceBundles(local, remote!)
      if (remote) await preserveCopy('Shared copy before first-sync merge', remote, scope)
      if (!stillCurrent(userId, workspaceId, generation)) return
      const revision = await migrateProject(merged.project, workspaceId, cloud?.revision, merged.simulations, userId)
      if (!stillCurrent(userId, workspaceId, generation)) return
      await installBundle(merged, local, userId, workspaceId, revision, scope, generation)
    } else await remember(local, userId, workspaceId, cloud!.revision, scope)
    if (!stillCurrent(userId, workspaceId, generation)) return
    const current = await currentAdapter.read()
    if (!stillCurrent(userId, workspaceId, generation)) return
    if (!sameBundle(current, journal.binding!.base)) { rerun = true; return }
    retryDelay = 3000
    publish({ status: 'synced', message: 'Synced to your workspace', review: null })
  }).catch(async (error: unknown) => {
    if (!stillCurrent(userId, workspaceId, generation)) return
    if (error instanceof CloudClientError && error.code === 'conflict') {
      try {
        const remote = await loadCloudProject(workspaceId, userId)
        if (!stillCurrent(userId, workspaceId, generation)) return
        await reviewCopies(await currentAdapter.read(), remote ? validateBundle({ schemaVersion: 1, project: remote.project, simulations: remote.simulations }) : null, remote?.revision ?? 0, userId, workspaceId, Boolean(remote?.legacy), scope, generation)
      } catch { if (stillCurrent(userId, workspaceId, generation)) publish({ status: 'error', message: 'The shared copy changed. Retry to review both versions.' }) }
    } else {
      const offline = error instanceof CloudClientError && error.code === 'network'
      publish({ status: offline ? 'offline' : 'error', message: error instanceof Error ? error.message : 'Sync failed. Local work is available.' })
      if (offline) { schedule(retryDelay); retryDelay = Math.min(60000, retryDelay * 2) } else logSyncFailure(error)
    }
  }).finally(() => {
    running = null
    if (rerun && scopeKey === scope && !snapshot.review && snapshot.status !== 'offline' && snapshot.status !== 'error') { rerun = false; schedule() }
  })
  return running
}
export async function resolveWorkspace(choice: 'device' | 'shared') {
  const review = snapshot.review
  const scope = scopeKey
  const currentAdapter = adapter
  if (!review || !currentAdapter || !scope || running) return
  const generation = epoch
  running = locked(async () => {
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    const local = await currentAdapter.read()
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    const cloud = await loadCloudProject(review.workspaceId, review.userId)
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    if ((cloud?.revision ?? 0) !== review.revision || Boolean(cloud?.legacy) !== review.legacy) {
      await reviewCopies(local, cloud ? validateBundle({ schemaVersion: 1, project: cloud.project, simulations: cloud.simulations }) : null, cloud?.revision ?? 0, review.userId, review.workspaceId, Boolean(cloud?.legacy), scope, generation)
      throw new Error('The shared copy changed again. Review the updated copies before choosing.')
    }
    if (!sameBundle(local, review.local)) {
      await reviewCopies(local, review.remote, review.revision, review.userId, review.workspaceId, review.legacy, scope, generation)
      throw new Error('This device changed since the review. Review the updated copies before choosing.')
    }
    await preserveCopy('Device copy before resolution', local, scope)
    if (review.remote) await preserveCopy('Shared copy before resolution', review.remote, scope)
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    publish({ status: 'syncing', message: 'Syncing changes…' })
    if (choice === 'device') {
      const revision = await migrateProject(local.project, review.workspaceId, review.legacy ? undefined : review.revision || undefined, local.simulations, review.userId)
      if (!stillCurrent(review.userId, review.workspaceId, generation)) return
      await remember(local, review.userId, review.workspaceId, revision, scope)
    } else if (review.remote) {
      const revision = review.legacy
        ? await migrateProject(review.remote.project, review.workspaceId, undefined, review.remote.simulations, review.userId)
        : review.revision
      if (!stillCurrent(review.userId, review.workspaceId, generation)) return
      await installBundle(review.remote, local, review.userId, review.workspaceId, revision, scope, generation)
    } else throw new Error('There is no shared copy to load.')
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    publish({ review: null })
    const latest = await currentAdapter.read()
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    if (sameBundle(latest, journal.binding!.base)) publish({ status: 'synced', message: 'Synced to your workspace' })
    else rerun = true
  }).catch((error: unknown) => { if (scopeKey === scope && generation === epoch) publish({ status: 'error', message: error instanceof Error ? error.message : 'Sync failed. Both copies have been kept.' }) })
    .finally(() => { running = null; if (rerun && scopeKey === scope && generation === epoch && !snapshot.review) { rerun = false; schedule() } })
  return running
}
/** Recovery/import remains explicit; the complete before/after copies are retained in the journal. */
export async function restoreWorkspaceBackup(raw: unknown) {
  const target = validateBundle(raw)
  const scope = scopeKey
  const currentAdapter = adapter
  if (!currentAdapter || !scope || running) throw new Error('Wait for the current sync to finish.')
  // Cancel any queued refresh while this account's device copy is being replaced.
  epoch += 1
  if (timer) { clearTimeout(timer); timer = null }
  rerun = false
  publish({ status: 'local', message: 'Restoring workspace backup on this device…', review: null, recoveryPending: false })
  await locked(async () => {
    if (scopeKey !== scope) throw new Error('The signed-in account changed while importing the backup.')
    const before = await currentAdapter.read()
    if (scopeKey !== scope) throw new Error('The signed-in account changed while importing the backup.')
    await preserveCopy('Before importing workspace backup', before, scope)
    if (scopeKey !== scope) throw new Error('The signed-in account changed while importing the backup.')
    journal = { binding: null, pendingInstall: { before, target } }
    await writeJournal(journal, scope)
    publish({ installing: true })
    try {
      await currentAdapter.install(target)
      if (scopeKey !== scope) return
      journal = { binding: null, pendingInstall: null }
      await writeJournal(journal, scope)
      publish({ status: 'local', message: 'Workspace backup restored on this device. Review a workspace before syncing.', workspaceId: null, review: null, recoveryPending: false })
    } catch (error) {
      if (scopeKey === scope) publish({ status: 'error', message: 'Backup import was interrupted. Use recovery to select the before or imported copy.', recoveryPending: true })
      throw error
    } finally { if (scopeKey === scope) publish({ installing: false }) }
  })
}
export async function recoverInterruptedInstall(choice: 'before' | 'target') {
  const scope = scopeKey
  const currentAdapter = adapter
  if (!currentAdapter || !scope || running || !journal.pendingInstall) throw new Error('There is no interrupted workspace restore to recover.')
  const pending = journal.pendingInstall
  const target = choice === 'before' ? pending.before : pending.target
  await locked(async () => {
    const current = await currentAdapter.read()
    await preserveCopy('Current copy before interrupted restore recovery', current, scope)
    if (scopeKey !== scope) return
    await currentAdapter.install(target)
    if (scopeKey !== scope) return
    journal = { binding: null, pendingInstall: null }
    await writeJournal(journal, scope)
    publish({ status: 'local', message: 'Recovery copy restored. Review your account workspace before syncing.', workspaceId: null, review: null, recoveryPending: false })
  })
}
/** After an explicit legacy import, drop any stale cloud base so the next sync always asks the coach to compare copies. */
export async function reviewLocalReplacement(): Promise<void> {
  if (!initialized || !scopeKey) return
  if (!(await ensureCloudAccess())) return
  const scope = scopeKey
  const userId = readCloudSession()?.user.id
  if (!userId || !isActiveScope(scope, userId)) return
  await waitForActiveWorkspaceWrite()
  if (!initialized || scopeKey !== scope || readCloudSession()?.user.id !== userId) return
  journal = { binding: null, pendingInstall: journal.pendingInstall }
  await writeJournal(journal, scope)
  if (scopeKey !== scope || readCloudSession()?.user.id !== userId) return
  publish({ review: null, status: 'local', message: 'Saved on this device', workspaceId: snapshot.workspaceId })
  if (journal.pendingInstall) return
  if (!cloudConfigured()) return
  if (snapshot.workspaceId) await refreshWorkspace()
  else await resumeAccountSync()
}
async function performResume(): Promise<void> {
  if (!initialized || !scopeKey) return
  if (!(await ensureCloudAccess())) {
    if (snapshot.workspaceId) stopCloudSync()
    return
  }
  const scope = scopeKey
  const userId = readCloudSession()?.user.id
  if (!userId || !isActiveScope(scope, userId)) {
    if (snapshot.workspaceId) stopCloudSync()
    return
  }
  if (journal.pendingInstall) {
    publish({ status: 'error', message: 'A workspace restore was interrupted. Choose the before or target copy to recover.', recoveryPending: true })
    return
  }
  if (journal.binding?.userId === userId) {
    if (snapshot.workspaceId !== journal.binding.workspaceId) await selectCloudWorkspace(journal.binding.workspaceId)
    return
  }
  if (snapshot.workspaceId) return
  if (!cloudConfigured()) { publish({ status: 'local', message: 'Saved on this device' }); return }
  if (typeof navigator !== 'undefined' && !navigator.onLine) { publish({ status: 'local', message: 'Offline · saved on this device only' }); return }
  try {
    const personal = await ensurePersonalWorkspace()
    if (!initialized || scopeKey !== scope || readCloudSession()?.user.id !== userId || snapshot.workspaceId || journal.binding) return
    await selectCloudWorkspace(personal.id)
  } catch (error) {
    if (scopeKey === scope && readCloudSession()?.user.id === userId) {
      publish({ status: 'local', message: `Saved on this device only. ${error instanceof Error ? error.message : 'Your private workspace could not be checked.'}` })
    }
  }
}
export function resumeAccountSync(): Promise<void> {
  if (resuming) return resuming
  const task = performResume().finally(() => { if (resuming === task) resuming = null })
  resuming = task
  return task
}

if (typeof window !== 'undefined') {
  window.addEventListener?.('online', () => { void refreshWorkspace() })
  window.addEventListener?.('focus', () => { void refreshWorkspace() })
}
