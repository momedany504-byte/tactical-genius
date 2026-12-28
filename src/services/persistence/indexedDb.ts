import type { PersistenceAdapter, ProjectEnvelope, StoredProject } from './project'
import { StorageConflictError } from './project'
import { validateProject } from './validation'

const STORES = ['sessions', 'squads', 'formations', 'matchweeks', 'meta'] as const
const request = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'))
})
const completed = (transaction: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve()
  transaction.onabort = () => reject(transaction.error ?? new Error('Local save transaction was cancelled.'))
  transaction.onerror = () => reject(transaction.error ?? new Error('Local storage transaction failed.'))
})

/** All stores participate in one transaction: a session can never be committed without its library. */
export class IndexedDbAdapter implements PersistenceAdapter {
  private connection: Promise<IDBDatabase> | null = null
  private readonly name: string
  /** Account/guest-scoped database name; unscoped legacy storage must never be used as an active store. */
  constructor(name: string) { this.name = name }
  private open(): Promise<IDBDatabase> {
    if (this.connection) return this.connection
    this.connection = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is unavailable. Work in memory; local saving is disabled.')); return }
      let rejected = false
      // Version 2 adds the Matchweeks store without touching existing records.
      const opening = indexedDB.open(this.name, 2)
      opening.onupgradeneeded = () => {
        for (const store of STORES) if (!opening.result.objectStoreNames.contains(store)) opening.result.createObjectStore(store)
      }
      opening.onerror = () => { rejected = true; reject(opening.error ?? new Error('Unable to open local storage.')) }
      opening.onblocked = () => { rejected = true; reject(new Error('Local storage upgrade is blocked by another tab. Close other Tactical Genius tabs and retry.')) }
      opening.onsuccess = () => {
        const db = opening.result
        if (rejected) { db.close(); return }
        db.onversionchange = () => { db.close(); this.connection = null }
        resolve(db)
      }
    })
    this.connection.catch(() => { this.connection = null })
    return this.connection
  }
  async load(): Promise<StoredProject | null> {
    const db = await this.open()
    const tx = db.transaction([...STORES], 'readonly')
    const done = completed(tx)
    const all = await Promise.all([
      request(tx.objectStore('meta').get('project') as IDBRequest<{ schemaVersion: unknown; savedAt: unknown; activeSessionId: unknown; revision: unknown; brandKit?: unknown } | undefined>),
      request(tx.objectStore('sessions').getAll()), request(tx.objectStore('squads').getAll()), request(tx.objectStore('formations').getAll()), request(tx.objectStore('matchweeks').getAll()), done,
    ])
    const [meta, sessions, squads, formations, matchweeks] = all
    if (!meta && !sessions.length && !squads.length && !formations.length && !matchweeks.length) return null
    // Preserve corrupt raw records for recovery instead of dropping them.
    return { revision: typeof meta?.revision === 'number' ? meta.revision : -1,
      raw: { schemaVersion: meta?.schemaVersion, savedAt: meta?.savedAt, data: { activeSessionId: meta?.activeSessionId, sessions, squads, formations, ...(matchweeks.length ? { matchweeks } : {}), ...(meta?.brandKit ? { brandKit: meta.brandKit } : {}) } } }
  }
  async save(project: ProjectEnvelope, expectedRevision: number): Promise<number> {
    validateProject(project)
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Invalid storage revision. Export a backup and reload before saving.')
    const db = await this.open()
    const tx = db.transaction([...STORES], 'readwrite')
    const done = completed(tx)
    // Attach a rejection handler immediately, including when the revision check aborts.
    void done.catch(() => {})
    try {
      const meta = await request(tx.objectStore('meta').get('project') as IDBRequest<{ revision: number } | undefined>)
      if ((meta?.revision ?? 0) !== expectedRevision) throw new StorageConflictError()
      const revision = expectedRevision + 1
      for (const name of ['sessions', 'squads', 'formations', 'matchweeks'] as const) {
        const store = tx.objectStore(name)
        store.clear()
        for (const record of project.data[name] ?? []) store.put(record, record.id)
      }
      tx.objectStore('meta').put({ schemaVersion: project.schemaVersion, savedAt: project.savedAt, activeSessionId: project.data.activeSessionId, revision, ...(project.data.brandKit ? { brandKit: project.data.brandKit } : {}) }, 'project')
      await done
      return revision
    } catch (error) {
      try { tx.abort() } catch { /* A failed request may already have aborted the transaction. */ }
      throw error
    }
  }
  close(): void {
    const connection = this.connection
    this.connection = null
    if (connection) void connection.then((db) => db.close()).catch(() => {})
  }
}
