import type { WorkspaceBundle } from './bundle'
export interface SyncBinding { userId: string; workspaceId: string; revision: number; base: WorkspaceBundle }
export interface SyncJournal {
  binding: SyncBinding | null
  pendingInstall: { before: WorkspaceBundle; target: WorkspaceBundle } | null
}
export interface RecoveryCopy { id: string; createdAt: string; label: string; bundle: unknown }
const request = <T>(item: IDBRequest<T>) => new Promise<T>((resolve, reject) => { item.onsuccess = () => resolve(item.result); item.onerror = () => reject(item.error) })
function complete(tx: IDBTransaction) { return new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Workspace recovery storage failed.')) }) }
let connection: Promise<IDBDatabase> | null = null
function open() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open('tactical-genius-sync', 1)
    opening.onupgradeneeded = () => { opening.result.createObjectStore('state'); opening.result.createObjectStore('backups', { keyPath: 'id' }) }
    opening.onsuccess = () => { opening.result.onversionchange = () => { opening.result.close(); connection = null }; resolve(opening.result) }
    opening.onerror = () => { connection = null; reject(opening.error) }
    opening.onblocked = () => reject(new Error('Close other tabs to open workspace recovery storage.'))
  })
  return connection
}
export async function readJournal(): Promise<SyncJournal> {
  const db = await open(); const tx = db.transaction('state', 'readonly'); const done = complete(tx)
  const [value] = await Promise.all([request(tx.objectStore('state').get('active')), done])
  return value ?? { binding: null, pendingInstall: null }
}
export async function writeJournal(journal: SyncJournal): Promise<void> {
  const db = await open(); const tx = db.transaction('state', 'readwrite'); const done = complete(tx)
  tx.objectStore('state').put(journal, 'active'); await done
}
export async function preserveCopy(label: string, bundle: unknown): Promise<void> {
  const db = await open(); const tx = db.transaction('backups', 'readwrite'); const done = complete(tx)
  tx.objectStore('backups').add({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), label, bundle } satisfies RecoveryCopy)
  await done
}
export async function recoveryCopies(): Promise<RecoveryCopy[]> {
  const db = await open(); const tx = db.transaction('backups', 'readonly'); const done = complete(tx)
  const [items] = await Promise.all([request(tx.objectStore('backups').getAll()), done]); return items
}
