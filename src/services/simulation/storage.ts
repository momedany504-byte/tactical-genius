import { SIMULATION_ENGINE_VERSION } from '@/domain/simulation'
import type { SimulationRun, SimulationScenario } from '@/domain/simulation'
import { parseSimulationScenario, validateSimulationScenario } from './scenario'
import { simulateScenario } from './engine'

const DATABASE = 'tactical-genius-simulations'
export interface SavedSimulation { scenario: SimulationScenario; run: SimulationRun | null }
interface SavedRecord { id: string; schemaVersion: 1; scenario: SimulationScenario; engineVersion: typeof SIMULATION_ENGINE_VERSION | null }
const request = <T>(item: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  item.onsuccess = () => resolve(item.result)
  item.onerror = () => reject(item.error ?? new Error('Simulation storage request failed.'))
})
const done = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve()
  tx.onabort = () => reject(tx.error ?? new Error('Simulation save was cancelled.'))
  tx.onerror = () => reject(tx.error ?? new Error('Simulation storage failed.'))
})
let connection: Promise<IDBDatabase> | null = null
const pendingWrites = new Set<Promise<unknown>>()
const failedWrites = new Map<string, unknown>()
function trackWrite<T>(key: string, operation: Promise<T>): Promise<T> {
  const tracked = operation.then((value) => {
    if (key === '*') failedWrites.clear()
    else failedWrites.delete(key)
    return value
  }, (error: unknown) => {
    failedWrites.set(key, error)
    throw error
  })
  pendingWrites.add(tracked)
  void tracked.finally(() => pendingWrites.delete(tracked)).catch(() => {})
  return tracked
}
/** Wait for simulator saves already started in this page before leaving the account. */
export async function flushSimulationSaves(): Promise<void> {
  while (pendingWrites.size) await Promise.all([...pendingWrites])
  if (failedWrites.size) throw new Error('A simulator save could not be confirmed. Export a scenario backup and retry the save before signing out.')
}
function open(): Promise<IDBDatabase> {
  if (connection) return connection
  connection = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is unavailable. Export scenario backups before leaving.')); return }
    const opening = indexedDB.open(DATABASE, 1)
    let rejected = false
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains('scenarios')) opening.result.createObjectStore('scenarios', { keyPath: 'id' })
    }
    opening.onblocked = () => { rejected = true; reject(new Error('Simulation storage is blocked. Close other tabs and retry.')) }
    opening.onsuccess = () => {
      if (rejected) { opening.result.close(); return }
      opening.result.onversionchange = () => { opening.result.close(); connection = null }
      resolve(opening.result)
    }
    opening.onerror = () => reject(opening.error ?? new Error('Unable to open simulation storage.'))
  })
  connection.catch(() => { connection = null })
  return connection
}

export async function readRawSimulations(): Promise<unknown[]> {
  const db = await open(); const tx = db.transaction('scenarios', 'readonly'); const complete = done(tx)
  const [values] = await Promise.all([request(tx.objectStore('scenarios').getAll()), complete])
  return values
}
export async function readValidSimulationRecords(): Promise<unknown[]> {
  // Never turn a damaged local record into a cloud deletion.
  return (await readRawSimulations()).map(parseSavedSimulation)
}
/** Replace the library only after the caller has reviewed and confirmed a copy choice. */
export function replaceSimulationRecords(rawRecords: unknown[]): Promise<void> {
  if (!Array.isArray(rawRecords) || rawRecords.length > 100) throw new Error('The shared simulation library is invalid or exceeds 100 records.')
  const records = rawRecords.map(parseSavedSimulation)
  if (new Set(records.map((record) => record.id)).size !== records.length) throw new Error('The shared simulation library contains duplicate scenario IDs.')
  return trackWrite('*', (async () => {
    const db = await open(); const tx = db.transaction('scenarios', 'readwrite'); const complete = done(tx)
    void complete.catch(() => {})
    try {
      const store = tx.objectStore('scenarios')
      store.clear()
      for (const record of records) store.put(record)
      await complete
    } catch (error) { try { tx.abort() } catch { /* Transaction already failed. */ } throw error }
  })())
}
export function parseSavedSimulation(raw: unknown): SavedRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Saved scenario is damaged. Export the raw backup before recovering.')
  const value = raw as SavedRecord
  if (value.schemaVersion !== 1 || Object.keys(value).some((key) => !['id', 'schemaVersion', 'scenario', 'engineVersion'].includes(key)) || ![null, SIMULATION_ENGINE_VERSION].includes(value.engineVersion)) throw new Error('Unsupported saved simulation version. Raw data has been preserved.')
  const scenario = parseSimulationScenario(value.scenario)
  if (value.id !== scenario.id) throw new Error('Saved scenario identifiers do not match.')
  return { ...value, scenario }
}
export async function listSimulationScenarios(): Promise<Array<{ scenario: SimulationScenario; hasRun: boolean }>> {
  return (await readRawSimulations()).flatMap((raw) => {
    try { const record = parseSavedSimulation(raw); return [{ scenario: record.scenario, hasRun: record.engineVersion !== null }] }
    catch { return [] }
  }).sort((a, b) => b.scenario.createdAt.localeCompare(a.scenario.createdAt))
}
export async function getCorruptSimulationBackups(): Promise<unknown[]> {
  return (await readRawSimulations()).filter((raw) => {
    try { parseSavedSimulation(raw); return false } catch { return true }
  })
}
export async function loadSimulation(id: string): Promise<SavedSimulation> {
  const db = await open(); const tx = db.transaction('scenarios', 'readonly'); const complete = done(tx)
  const [raw] = await Promise.all([request(tx.objectStore('scenarios').get(id)), complete])
  const record = parseSavedSimulation(raw)
  // Store the complete inputs and engine version; regenerate identical frames on demand.
  return { scenario: record.scenario, run: record.engineVersion ? simulateScenario(record.scenario) : null }
}
export function saveSimulation(scenario: SimulationScenario, run: SimulationRun | null): Promise<void> {
  validateSimulationScenario(scenario)
  if (run && (run.scenarioId !== scenario.id || run.engineVersion !== SIMULATION_ENGINE_VERSION)) throw new Error('Run and scenario do not match.')
  return trackWrite(scenario.id, (async () => {
    const db = await open(); const tx = db.transaction('scenarios', 'readwrite'); const complete = done(tx)
    void complete.catch(() => {})
    try {
      const store = tx.objectStore('scenarios')
      const existing = await request(store.get(scenario.id))
      if (existing && JSON.stringify(parseSavedSimulation(existing).scenario) !== JSON.stringify(scenario)) throw new Error('This saved snapshot has changed in another tab. Save it as a new scenario.')
      if (!existing && await request(store.count()) >= 100) throw new Error('The simulation library is limited to 100 scenarios. Export and remove an older scenario first.')
      store.put({ id: scenario.id, schemaVersion: 1, scenario: structuredClone(scenario), engineVersion: run ? SIMULATION_ENGINE_VERSION : existing?.engineVersion ?? null } satisfies SavedRecord)
      await complete
    } catch (error) { try { tx.abort() } catch { /* Already aborted. */ } throw error }
  })())
}
export function deleteSimulationScenario(id: string): Promise<void> {
  return trackWrite(id, (async () => {
    const db = await open(); const tx = db.transaction('scenarios', 'readwrite'); const complete = done(tx)
    tx.objectStore('scenarios').delete(id); await complete
  })())
}
