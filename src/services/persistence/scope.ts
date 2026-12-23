import { readCloudSession, subscribeCloudSession } from '@/services/cloud/session'

export type LocalScope =
  | { kind: 'guest'; key: 'guest' }
  | { kind: 'account'; userId: string; key: string }

export const GUEST_SCOPE: LocalScope = { kind: 'guest', key: 'guest' }
export const LEGACY_PROJECT_DATABASE = 'tactical-genius-projects'
export const LEGACY_SIMULATION_DATABASE = 'tactical-genius-simulations'
export const LEGACY_ANALYSIS_HISTORY_KEY = 'tg:analysis-history:v1'

const scopeListeners = new Set<() => void>()
let watchingSession = false
let lastScopeKey = currentLocalScope().key

export function scopeForUserId(userId: string | null | undefined): LocalScope {
  const trimmed = typeof userId === 'string' ? userId.trim() : ''
  if (!trimmed) return GUEST_SCOPE
  return { kind: 'account', userId: trimmed, key: `account:${encodeURIComponent(trimmed)}` }
}

/** Reconstruct the immutable scope captured by a render or async operation. */
export function scopeForKey(key: string): LocalScope {
  if (key === GUEST_SCOPE.key) return GUEST_SCOPE
  if (key.startsWith('account:')) {
    try { return scopeForUserId(decodeURIComponent(key.slice('account:'.length))) } catch { /* Fall through to guest isolation. */ }
  }
  return GUEST_SCOPE
}

export function currentLocalScope(): LocalScope {
  return scopeForUserId(readCloudSession()?.user.id)
}

export function getLocalScopeKey(): string {
  return currentLocalScope().key
}

function notifyScopeListeners(): void {
  for (const listener of [...scopeListeners]) listener()
}

function bindSessionWatch(): void {
  if (watchingSession) return
  watchingSession = true
  subscribeCloudSession(() => {
    const next = currentLocalScope().key
    if (next === lastScopeKey) return
    lastScopeKey = next
    notifyScopeListeners()
  })
}

export function subscribeLocalScope(listener: () => void): () => void {
  bindSessionWatch()
  lastScopeKey = currentLocalScope().key
  scopeListeners.add(listener)
  return () => { scopeListeners.delete(listener) }
}

/** Notify listeners when code explicitly switches scope without changing the session storage shape. */
export function notifyLocalScopeChanged(): void {
  lastScopeKey = currentLocalScope().key
  notifyScopeListeners()
}

export function projectDatabaseName(scope: LocalScope): string {
  return `${LEGACY_PROJECT_DATABASE}:${scope.key}`
}

export function simulationDatabaseName(scope: LocalScope): string {
  return `${LEGACY_SIMULATION_DATABASE}:${scope.key}`
}

export function analysisHistoryKey(scope: LocalScope): string {
  return `${LEGACY_ANALYSIS_HISTORY_KEY}:${scope.key}`
}

/** Version 2 browser history stores validated queued-analysis results separately from legacy history. */
export function analysisHistoryV2Key(scope: LocalScope): string {
  return `tg:analysis-history:v2:${scope.key}`
}
