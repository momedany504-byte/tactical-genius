import { CloudClientError, loadCloudProject, migrateProject, readCloudSession } from './client'
import { cloudConfigured } from './config'
import { decideSync, hasCoachingData, sameBundle, validateBundle } from './bundle'
import type { WorkspaceBundle } from './bundle'
import { preserveCopy, readJournal, writeJournal } from './journal'
import type { SyncJournal } from './journal'

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error'
interface Review { local: WorkspaceBundle; remote: WorkspaceBundle | null; revision: number; workspaceId: string; userId: string; legacy: boolean }
interface SyncSnapshot { status: CloudSyncStatus; message: string; workspaceId: string | null; review: Review | null; installing: boolean; recoveryPending: boolean }
interface LocalAdapter { read: () => Promise<WorkspaceBundle>; install: (bundle: WorkspaceBundle) => Promise<void> }
let snapshot: SyncSnapshot = { status: 'local', message: 'Saved on this device', workspaceId: null, review: null, installing: false, recoveryPending: false }
const listeners = new Set<() => void>()
let adapter: LocalAdapter | null = null
let journal: SyncJournal = { binding: null, pendingInstall: null }
let initialized = false
let running: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let retryDelay = 3000
let epoch = 0
let rerun = false
function publish(patch: Partial<SyncSnapshot>) { snapshot = { ...snapshot, ...patch }; for (const listener of listeners) listener() }
export const getCloudSyncSnapshot = () => snapshot
export function subscribeCloudSync(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }
export const getSelectedCloudWorkspace = () => snapshot.workspaceId
function stillCurrent(userId: string, workspaceId: string, generation: number) {
  return generation === epoch && readCloudSession()?.user.id === userId && snapshot.workspaceId === workspaceId
}
function schedule(delay = 900) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; void refreshWorkspace() }, delay)
}
export function localWorkspaceChanged() {
  if (!initialized || snapshot.installing || !snapshot.workspaceId) return
  if (running) rerun = true
  if (!snapshot.review) { publish({ status: navigator.onLine ? 'syncing' : 'offline', message: navigator.onLine ? 'Syncing changes…' : 'Offline · changes are saved on this device' }); schedule() }
}
export function stopCloudSync() {
  epoch += 1
  if (timer) clearTimeout(timer)
  timer = null; rerun = false
  publish({ status: 'local', message: 'Saved on this device', workspaceId: null, review: null })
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
  if (!snapshot.workspaceId || !cloudConfigured()) {
    await waitForActiveWorkspaceWrite()
    return 'local-only'
  }
  if (!readCloudSession() || !navigator.onLine) return 'pending'
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (snapshot.review) return 'pending'
    await refreshWorkspace()
    if (running) await running
    if (snapshot.review || snapshot.status === 'error' || snapshot.status === 'offline') return 'pending'
    if (snapshot.status === 'synced' && !timer && !rerun && !running && journal.binding?.workspaceId === snapshot.workspaceId) {
      try {
        if (sameBundle(await adapter!.read(), journal.binding.base)) return 'synced'
      } catch { return 'pending' }
    }
    if (timer) { clearTimeout(timer); timer = null }
  }
  return 'pending'
}
export async function initializeCloudSync(local: LocalAdapter) {
  adapter = local
  if (initialized) return
  try {
    journal = await readJournal()
    initialized = true
    if (journal.pendingInstall) {
      publish({ status: 'error', message: 'A workspace restore was interrupted. Choose the before or target copy to recover.', recoveryPending: true })
      return
    }
    const userId = readCloudSession()?.user.id
    if (userId && journal.binding?.userId === userId) {
      publish({ workspaceId: journal.binding.workspaceId })
      await refreshWorkspace()
    }
  } catch (error) { publish({ status: 'error', message: error instanceof Error ? error.message : 'Workspace recovery storage is unavailable.' }) }
}
export async function selectCloudWorkspace(workspaceId: string) {
  if (!adapter) return
  epoch += 1
  if (timer) clearTimeout(timer)
  if (running) await running
  publish({ workspaceId, review: null, status: 'syncing', message: 'Checking workspace copies…' })
  await refreshWorkspace()
}
async function locked(action: () => Promise<void>) {
  if (!navigator.locks) throw new Error('This browser cannot safely coordinate workspace sync. Keep working locally or use a current browser.')
  await navigator.locks.request('tg-workspace-sync', action)
}
async function installBundle(target: WorkspaceBundle, before: WorkspaceBundle, userId: string, workspaceId: string, revision: number) {
  // Journal intent before touching either existing database. A crash cannot erase the recovery copy.
  await preserveCopy('Before loading shared workspace', before)
  journal = { ...journal, pendingInstall: { before, target } }
  await writeJournal(journal)
  publish({ installing: true })
  try {
    const latest = await adapter!.read()
    if (!sameBundle(latest, before)) throw new Error('Local work changed while the shared copy was loading. Review both copies again.')
    await adapter!.install(target)
    journal = { binding: { userId, workspaceId, revision, base: target }, pendingInstall: null }
    await writeJournal(journal)
  } catch (error) {
    publish({ status: 'error', message: 'The copy install was interrupted. Choose the before or target copy in Account and workspace.', recoveryPending: true })
    throw error
  } finally { publish({ installing: false }) }
}
async function remember(bundle: WorkspaceBundle, userId: string, workspaceId: string, revision: number) {
  journal = { binding: { userId, workspaceId, revision, base: bundle }, pendingInstall: null }
  await writeJournal(journal)
}
async function reviewCopies(local: WorkspaceBundle, remote: WorkspaceBundle | null, revision: number, userId: string, workspaceId: string, legacy = false) {
  await preserveCopy('Local copy at sync review', local)
  if (remote) await preserveCopy('Shared copy at sync review', remote)
  publish({ status: 'conflict', message: 'Review the device and shared copies before continuing.', review: { local, remote, revision, userId, workspaceId, legacy } })
}
export async function refreshWorkspace(): Promise<void> {
  if (running) { rerun = true; return running }
  const userId = readCloudSession()?.user.id
  const workspaceId = snapshot.workspaceId
  if (!initialized || !adapter || !cloudConfigured() || !userId || !workspaceId || snapshot.review || journal.pendingInstall) return
  if (!navigator.onLine) { publish({ status: 'offline', message: 'Offline · changes are saved on this device' }); return }
  const generation = epoch
  running = locked(async () => {
    publish({ status: 'syncing', message: 'Syncing changes…' })
    // Another tab may have advanced the journal. Never adopt its revision without its exact base.
    const persisted = await readJournal()
    if (persisted.pendingInstall) throw new Error('A restore needs recovery. Open Account and workspace.')
    if (JSON.stringify(journal.binding) !== JSON.stringify(persisted.binding)) {
      throw new Error('Another tab synced newer work. Export this tab’s work and reload before syncing.')
    }
    const cloud = await loadCloudProject(workspaceId)
    if (!stillCurrent(userId, workspaceId, generation)) return
    const local = await adapter!.read()
    const remote = cloud ? validateBundle({ schemaVersion: 1, project: cloud.project, simulations: cloud.simulations }) : null
    const binding = journal.binding
    const established = binding?.userId === userId && binding.workspaceId === workspaceId
    const decision = cloud?.legacy || (remote && hasCoachingData(remote) && !hasCoachingData(local))
      ? 'conflict'
      : decideSync(local, remote, established ? binding.base : null, established)
    if (!stillCurrent(userId, workspaceId, generation)) return
    if (decision === 'conflict') { await reviewCopies(local, remote, cloud?.revision ?? 0, userId, workspaceId, cloud?.legacy); return }
    if (decision === 'push') {
      await preserveCopy('Shared copy before sync update', binding!.base)
      const revision = await migrateProject(local.project, workspaceId, binding!.revision, local.simulations, userId)
      if (!stillCurrent(userId, workspaceId, generation)) return
      await remember(local, userId, workspaceId, revision)
    } else if (decision === 'pull') {
      await installBundle(remote!, local, userId, workspaceId, cloud!.revision)
    } else await remember(local, userId, workspaceId, cloud!.revision)
    if (!stillCurrent(userId, workspaceId, generation)) return
    const current = await adapter!.read()
    if (!sameBundle(current, journal.binding!.base)) { rerun = true; return }
    retryDelay = 3000
    publish({ status: 'synced', message: 'Synced to your workspace', review: null })
  }).catch(async (error: unknown) => {
    if (!stillCurrent(userId, workspaceId, generation)) return
    if (error instanceof CloudClientError && error.code === 'conflict') {
      try {
        const remote = await loadCloudProject(workspaceId)
        await reviewCopies(await adapter!.read(), remote ? validateBundle({ schemaVersion: 1, project: remote.project, simulations: remote.simulations }) : null, remote?.revision ?? 0, userId, workspaceId, remote?.legacy)
      } catch { publish({ status: 'error', message: 'The shared copy changed. Retry to review both versions.' }) }
    } else {
      const offline = error instanceof CloudClientError && error.code === 'network'
      publish({ status: offline ? 'offline' : 'error', message: error instanceof Error ? error.message : 'Sync failed. Local work is available.' })
      if (offline) { schedule(retryDelay); retryDelay = Math.min(60000, retryDelay * 2) }
    }
  }).finally(() => {
    running = null
    if (rerun && !snapshot.review && snapshot.status !== 'offline' && snapshot.status !== 'error') { rerun = false; schedule() }
  })
  return running
}
export async function resolveWorkspace(choice: 'device' | 'shared') {
  const review = snapshot.review
  if (!review || !adapter || running) return
  const generation = epoch
  running = locked(async () => {
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    const local = await adapter!.read()
    const cloud = await loadCloudProject(review.workspaceId)
    if (!stillCurrent(review.userId, review.workspaceId, generation)) return
    if ((cloud?.revision ?? 0) !== review.revision || Boolean(cloud?.legacy) !== review.legacy) {
      await reviewCopies(local, cloud ? validateBundle({ schemaVersion: 1, project: cloud.project, simulations: cloud.simulations }) : null, cloud?.revision ?? 0, review.userId, review.workspaceId, cloud?.legacy)
      throw new Error('The shared copy changed again. Review the updated copies before choosing.')
    }
    if (!sameBundle(local, review.local)) {
      await reviewCopies(local, review.remote, review.revision, review.userId, review.workspaceId, review.legacy)
      throw new Error('This device changed since the review. Review the updated copies before choosing.')
    }
    await preserveCopy('Device copy before resolution', local)
    if (review.remote) await preserveCopy('Shared copy before resolution', review.remote)
    publish({ status: 'syncing', message: 'Syncing changes…' })
    if (choice === 'device') {
      const revision = await migrateProject(local.project, review.workspaceId, review.legacy ? undefined : review.revision || undefined, local.simulations, review.userId)
      if (!stillCurrent(review.userId, review.workspaceId, generation)) return
      await remember(local, review.userId, review.workspaceId, revision)
    } else if (review.remote) {
      const revision = review.legacy
        ? await migrateProject(review.remote.project, review.workspaceId, undefined, review.remote.simulations, review.userId)
        : review.revision
      if (!stillCurrent(review.userId, review.workspaceId, generation)) return
      await installBundle(review.remote, local, review.userId, review.workspaceId, revision)
    }
    else throw new Error('There is no shared copy to load.')
    publish({ review: null })
    const latest = await adapter!.read()
    if (sameBundle(latest, journal.binding!.base)) publish({ status: 'synced', message: 'Synced to your workspace' })
    else rerun = true
  }).catch((error: unknown) => { publish({ status: 'error', message: error instanceof Error ? error.message : 'Sync failed. Both copies have been kept.' }) })
    .finally(() => { running = null; if (rerun && !snapshot.review) { rerun = false; schedule() } })
  return running
}
/** Recovery/import remains explicit; the complete before/after copies are retained in the journal. */
export async function restoreWorkspaceBackup(raw: unknown) {
  const target = validateBundle(raw)
  if (!adapter || running) throw new Error('Wait for the current sync to finish.')
  stopCloudSync()
  await locked(async () => {
    const before = await adapter!.read()
    await preserveCopy('Before importing workspace backup', before)
    journal = { binding: null, pendingInstall: { before, target } }; await writeJournal(journal)
    publish({ installing: true })
    try { await adapter!.install(target); journal = { binding: null, pendingInstall: null }; await writeJournal(journal); publish({ recoveryPending: false }) }
    catch (error) { publish({ status: 'error', message: 'Backup import was interrupted. Use recovery to select the before or imported copy.', recoveryPending: true }); throw error }
    finally { publish({ installing: false }) }
  })
}
export async function recoverInterruptedInstall(choice: 'before' | 'target') {
  if (!adapter || running || !journal.pendingInstall) throw new Error('There is no interrupted workspace restore to recover.')
  const pending = journal.pendingInstall
  const target = choice === 'before' ? pending.before : pending.target
  await locked(async () => {
    const current = await adapter!.read()
    await preserveCopy('Current copy before interrupted restore recovery', current)
    await adapter!.install(target)
    journal = { binding: null, pendingInstall: null }
    await writeJournal(journal)
    publish({ status: 'local', message: 'Recovery copy restored. Review your account workspace before syncing.', workspaceId: null, review: null, recoveryPending: false })
  })
}
export async function resumeAccountSync() {
  if (!initialized) return
  const userId = readCloudSession()?.user.id
  if (!userId) { stopCloudSync(); return }
  if (journal.binding?.userId === userId) await selectCloudWorkspace(journal.binding.workspaceId)
}

if (typeof window !== 'undefined') {
  window.addEventListener?.('online', () => { void refreshWorkspace() })
  window.addEventListener?.('focus', () => { void refreshWorkspace() })
  window.addEventListener?.('storage', (event) => {
    if (event.key === 'tg:cloud-session:v1') { stopCloudSync(); void resumeAccountSync() }
  })
}
