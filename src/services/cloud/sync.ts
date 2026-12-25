import { CloudClientError, ensurePersonalWorkspace, loadCloudProject, migrateProject } from './client'
import { cloudConfigured } from './config'
import { readCloudSession } from './session'
import { decideSync, hasCoachingData, sameBundle, validateBundle } from './bundle'
import type { SyncDecision, WorkspaceBundle } from './bundle'
import { preserveCopy, readJournal, writeJournal } from './journal'
import type { SyncJournal } from './journal'
import { getLocalScopeKey, scopeForUserId } from '@/services/persistence/scope'

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error'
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
function publish(patch: Partial<SyncSnapshot>) { snapshot = { ...snapshot, ...patch }; for (const listener of listeners) listener() }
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
/** Flush edits for the workspace we are leaving before its local cache is replaced by another workspace. */
async function flushLeavingWorkspace(scope: string): Promise<boolean> {
  const userId = readCloudSession()?.user.id
  const workspaceId = snapshot.workspaceId
  const binding = journal.binding
  if (!adapter || !userId || !workspaceId || !binding || binding.userId !== userId || binding.workspaceId !== workspaceId) return true
  if (snapshot.review || journal.pendingInstall) return true
  if (timer) { clearTimeout(timer); timer = null }
  if (running) { try { await running } catch { /* refreshWorkspace publishes its own failure state. */ } }
  if (!adapter || scopeKey !== scope) return false
  let local: WorkspaceBundle
  try { local = await adapter.read() } catch { return true }
  if (sameBundle(local, binding.base)) return true
  await refreshWorkspace()
  if (!adapter || scopeKey !== scope) return false
  const currentBinding = journal.binding
  if (!currentBinding) return false
  try { return sameBundle(await adapter.read(), currentBinding.base) } catch { return false }
}
export async function selectCloudWorkspace(workspaceId: string) {
  if (!adapter || !initialized || !scopeKey) return
  const scope = scopeKey
  if (!await flushLeavingWorkspace(scope)) throw new Error('Your latest changes are still syncing. Stay online and try again before opening another workspace.')
  if (!adapter || !initialized || scopeKey !== scope || !scope) return
  epoch += 1
  if (timer) { clearTimeout(timer); timer = null }
  if (running) { try { await running } catch { /* Previous work settled. */ } }
  if (!adapter || !initialized || scopeKey !== scope || !scope) return
  publish({ workspaceId, review: null, status: 'syncing', message: 'Checking workspace copies…' })
  await refreshWorkspace()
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
export async function refreshWorkspace(): Promise<void> {
  if (running) { rerun = true; return running }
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
    if (JSON.stringify(journal.binding) !== JSON.stringify(persisted.binding)) {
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
    const leavingClean = Boolean(previousBinding && sameBundle(local, previousBinding.base))
    let decision: SyncDecision
    if (cloud?.legacy) {
      // Legacy rows are migrated to the snapshot table on pull; only ask when
      // both sides actually hold different coaching work.
      decision = hasCoachingData(local) && (!remote || !hasCoachingData(remote) || !sameBundle(local, remote)) ? 'conflict' : 'pull'
    } else if (!established && leavingClean) {
      decision = !remote ? 'push' : sameBundle(local, remote) ? 'equal' : 'pull'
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
      if (offline) { schedule(retryDelay); retryDelay = Math.min(60000, retryDelay * 2) }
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
