import type { WorkspaceBundle } from './bundle'

export interface SyncBinding { userId: string; workspaceId: string; revision: number; base: WorkspaceBundle }
export interface SyncJournal {
  binding: SyncBinding | null
  pendingInstall: { before: WorkspaceBundle; target: WorkspaceBundle } | null
}
export interface RecoveryCopy { id: string; createdAt: string; label: string; bundle: unknown; scopeKey?: string }

const request = <T>(item: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  item.onsuccess = () => resolve(item.result)
  item.onerror = () => reject(item.error)
})
function complete(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Workspace recovery storage failed.'))
  })
}

let connection: Promise<IDBDatabase> | null = null
function open() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Workspace recovery storage is unavailable.')); return }
    const opening = indexedDB.open('tactical-genius-sync', 1)
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains('state')) opening.result.createObjectStore('state')
      if (!opening.result.objectStoreNames.contains('backups')) opening.result.createObjectStore('backups', { keyPath: 'id' })
    }
    opening.onsuccess = () => {
      const db = opening.result
      db.onversionchange = () => { db.close(); connection = null }
      resolve(db)
    }
    opening.onerror = () => { connection = null; reject(opening.error) }
    opening.onblocked = () => reject(new Error('Close other tabs to open workspace recovery storage.'))
  })
  connection.catch(() => { connection = null })
  return connection
}

function stateKey(scopeKey: string): string { return `active:${scopeKey}` }
function accountUserId(scopeKey: string): string | null {
  if (!scopeKey.startsWith('account:')) return null
  try { return decodeURIComponent(scopeKey.slice('account:'.length)) } catch { return null }
}
function normalized(value: unknown): SyncJournal {
  const candidate = value as Partial<SyncJournal> | null
  return {
    binding: candidate?.binding && typeof candidate.binding.userId === 'string' && typeof candidate.binding.workspaceId === 'string' && candidate.binding.base
      ? candidate.binding as SyncBinding
      : null,
    pendingInstall: candidate?.pendingInstall?.before && candidate.pendingInstall.target
      ? candidate.pendingInstall
      : null,
  }
}

/** Journal entries are scoped; an older unscoped binding is readable only by its matching account. */
export async function readJournal(scopeKey: string): Promise<SyncJournal> {
  if (!scopeKey) throw new Error('A local account scope is required to read the sync journal.')
  const db = await open(); const tx = db.transaction('state', 'readonly'); const completeTx = complete(tx)
  const store = tx.objectStore('state')
  const [scoped, legacy] = await Promise.all([request(store.get(stateKey(scopeKey))), request(store.get('active')), completeTx])
  if (scoped) return normalized(scoped)
  const legacyValue = normalized(legacy)
  const legacyUserId = accountUserId(scopeKey)
  if (legacyUserId && !legacyValue.pendingInstall && legacyValue.binding?.userId === legacyUserId) return legacyValue
  return { binding: null, pendingInstall: null }
}

export async function writeJournal(journal: SyncJournal, scopeKey: string): Promise<void> {
  if (!scopeKey) throw new Error('A local account scope is required to write the sync journal.')
  const db = await open(); const tx = db.transaction('state', 'readwrite'); const done = complete(tx)
  tx.objectStore('state').put(journal, stateKey(scopeKey))
  await done
}

export async function preserveCopy(label: string, bundle: unknown, scopeKey: string): Promise<void> {
  if (!scopeKey) throw new Error('A local account scope is required to preserve a recovery copy.')
  const db = await open(); const tx = db.transaction('backups', 'readwrite'); const done = complete(tx)
  tx.objectStore('backups').add({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    label,
    bundle,
    scopeKey,
  } satisfies RecoveryCopy)
  await done
}

export async function recoveryCopies(scopeKey: string): Promise<RecoveryCopy[]> {
  const db = await open(); const tx = db.transaction('backups', 'readonly'); const done = complete(tx)
  const [items] = await Promise.all([request(tx.objectStore('backups').getAll()), done])
  return items.filter((item) => item.scopeKey === scopeKey)
}

/** Reads only the account ID of an older unscoped journal binding; never exposes its stored data to another account. */
export async function readLegacyJournalOwner(): Promise<{ userId: string; workspaceId: string } | null> {
  try {
    const db = await open(); const tx = db.transaction('state', 'readonly'); const done = complete(tx)
    const [legacy] = await Promise.all([request(tx.objectStore('state').get('active')), done])
    const value = normalized(legacy)
    if (value.pendingInstall || !value.binding) return null
    return { userId: value.binding.userId, workspaceId: value.binding.workspaceId }
  } catch {
    return null
  }
}
