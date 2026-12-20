import { SIMULATION_ENGINE_VERSION } from '@/domain/simulation'
import type { SimulationRun, SimulationScenario } from '@/domain/simulation'
import { currentLocalScope, simulationDatabaseName, type LocalScope } from '@/services/persistence/scope'
import { parseSimulationScenario, validateSimulationScenario } from './scenario'
import { simulateScenario } from './engine'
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
const connections = new Map<string, Promise<IDBDatabase>>()
const pendingWrites = new Map<string, Set<Promise<unknown>>>()
const failedWrites = new Map<string, Map<string, unknown>>()

function trackWrite<T>(database: string, key: string, operation: Promise<T>): Promise<T> {
  const pending = pendingWrites.get(database) ?? new Set<Promise<unknown>>()
  if (!pendingWrites.has(database)) pendingWrites.set(database, pending)
  const tracked = operation.then((value) => {
    if (key === '*') failedWrites.delete(database)
    else {
      const failures = failedWrites.get(database)
      if (failures) {
        failures.delete(key)
        if (!failures.size) failedWrites.delete(database)
      }
    }
    return value
  }, (error: unknown) => {
    const failures = failedWrites.get(database) ?? new Map<string, unknown>()
    failures.set(key, error)
    failedWrites.set(database, failures)
    throw error
  })
  pending.add(tracked)
  void tracked.finally(() => {
    pending.delete(tracked)
    if (!pending.size) pendingWrites.delete(database)
  }).catch(() => {})
  return tracked
}

/** Wait for simulator saves already started in the active account scope before leaving the account. */
export async function flushSimulationSaves(scope: LocalScope = currentLocalScope()): Promise<void> {
  const database = simulationDatabaseName(scope)
  let pending = pendingWrites.get(database)
  while (pending?.size) {
    await Promise.allSettled([...pending])
    pending = pendingWrites.get(database)
  }
  if (failedWrites.get(database)?.size) {
    throw new Error('We could not confirm that your simulation was saved. Try saving again before you sign out.')
  }
}

function open(database: string): Promise<IDBDatabase> {
  const existing = connections.get(database)
  if (existing) return existing
  const connection = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('This browser cannot save simulations right now. Your scenarios will not be kept after you leave this page.')); return }
    const opening = indexedDB.open(database, 1)
    let rejected = false
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains('scenarios')) opening.result.createObjectStore('scenarios', { keyPath: 'id' })
    }
    opening.onblocked = () => { rejected = true; connections.delete(database); reject(new Error('Your browser is busy with another tab. Close other tabs and try again.')) }
    opening.onsuccess = () => {
      const db = opening.result
      if (rejected) { db.close(); return }
      db.onversionchange = () => { db.close(); if (connections.get(database) === connection) connections.delete(database) }
      resolve(db)
    }
    opening.onerror = () => { rejected = true; connections.delete(database); reject(opening.error ?? new Error('Saved simulations could not be opened.')) }
  })
  connections.set(database, connection)
  connection.catch(() => { if (connections.get(database) === connection) connections.delete(database) })
  return connection
}

/** Read a single scoped database. Used by the explicit legacy import path, never for guest state. */
export async function readRawSimulationsFromDatabase(database: string): Promise<unknown[]> {
  const db = await open(database); const tx = db.transaction('scenarios', 'readonly'); const complete = done(tx)
  const [values] = await Promise.all([request(tx.objectStore('scenarios').getAll()), complete])
  return values
}

export async function readRawSimulations(scope: LocalScope = currentLocalScope()): Promise<unknown[]> {
  const database = simulationDatabaseName(scope)
  return readRawSimulationsFromDatabase(database)
}

export async function readValidSimulationRecords(scope: LocalScope = currentLocalScope()): Promise<unknown[]> {
  const database = simulationDatabaseName(scope)
  // Never turn a damaged local record into a cloud deletion.
  return (await readRawSimulationsFromDatabase(database)).map(parseSavedSimulation)
}

/** Replace the library only after the caller has reviewed and confirmed a copy choice. */
export function replaceSimulationRecords(rawRecords: unknown[], scope: LocalScope = currentLocalScope()): Promise<void> {
  if (!Array.isArray(rawRecords) || rawRecords.length > 100) throw new Error('The shared simulation library could not be restored. It may be full or contain items this version cannot read.')
  const records = rawRecords.map(parseSavedSimulation)
  if (new Set(records.map((record) => record.id)).size !== records.length) throw new Error('The shared simulation library lists the same saved simulation more than once.')
  const database = simulationDatabaseName(scope)
  return trackWrite(database, '*', (async () => {
    const db = await open(database); const tx = db.transaction('scenarios', 'readwrite'); const complete = done(tx)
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
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('This saved scenario cannot be read. It may have been damaged.')
  const value = raw as SavedRecord
  if (value.schemaVersion !== 1 || Object.keys(value).some((key) => !['id', 'schemaVersion', 'scenario', 'engineVersion'].includes(key)) || ![null, SIMULATION_ENGINE_VERSION].includes(value.engineVersion)) throw new Error('This saved simulation was created by a different version and cannot be opened here. Its original data is still kept.')
  const scenario = parseSimulationScenario(value.scenario)
  if (value.id !== scenario.id) throw new Error('This saved scenario does not match its own details and cannot be opened.')
  return { ...value, scenario }
}

export async function listSimulationScenarios(scope: LocalScope = currentLocalScope()): Promise<Array<{ scenario: SimulationScenario; hasRun: boolean }>> {
  const database = simulationDatabaseName(scope)
  return (await readRawSimulationsFromDatabase(database)).flatMap((raw) => {
    try { const record = parseSavedSimulation(raw); return [{ scenario: record.scenario, hasRun: record.engineVersion !== null }] }
    catch { return [] }
  }).sort((a, b) => b.scenario.createdAt.localeCompare(a.scenario.createdAt))
}

export async function getCorruptSimulationBackups(scope: LocalScope = currentLocalScope()): Promise<unknown[]> {
  const database = simulationDatabaseName(scope)
  return (await readRawSimulationsFromDatabase(database)).filter((raw) => {
    try { parseSavedSimulation(raw); return false } catch { return true }
  })
}

export async function loadSimulation(id: string, scope: LocalScope = currentLocalScope()): Promise<SavedSimulation> {
  const database = simulationDatabaseName(scope)
  const db = await open(database); const tx = db.transaction('scenarios', 'readonly'); const complete = done(tx)
  const [raw] = await Promise.all([request(tx.objectStore('scenarios').get(id)), complete])
  const record = parseSavedSimulation(raw)
  // Store the complete inputs and engine version; regenerate identical frames on demand.
  return { scenario: record.scenario, run: record.engineVersion ? simulateScenario(record.scenario) : null }
}

export function saveSimulation(scenario: SimulationScenario, run: SimulationRun | null, scope: LocalScope = currentLocalScope()): Promise<void> {
  validateSimulationScenario(scenario)
  if (run && (run.scenarioId !== scenario.id || run.engineVersion !== SIMULATION_ENGINE_VERSION)) throw new Error('This saved run does not belong to the scenario you are saving.')
  const database = simulationDatabaseName(scope)
  return trackWrite(database, scenario.id, (async () => {
    const db = await open(database); const tx = db.transaction('scenarios', 'readwrite'); const complete = done(tx)
    void complete.catch(() => {})
    try {
      const store = tx.objectStore('scenarios')
      const existing = await request(store.get(scenario.id))
      if (existing && JSON.stringify(parseSavedSimulation(existing).scenario) !== JSON.stringify(scenario)) throw new Error('This saved snapshot has changed in another tab. Save it as a new scenario.')
      if (!existing && await request(store.count()) >= 100) throw new Error('You can keep up to 100 saved scenarios. Remove an older scenario before saving another.')
      store.put({ id: scenario.id, schemaVersion: 1, scenario: structuredClone(scenario), engineVersion: run ? SIMULATION_ENGINE_VERSION : existing?.engineVersion ?? null } satisfies SavedRecord)
      await complete
    } catch (error) { try { tx.abort() } catch { /* Already aborted. */ } throw error }
  })())
}

export function deleteSimulationScenario(id: string, scope: LocalScope = currentLocalScope()): Promise<void> {
  const database = simulationDatabaseName(scope)
  return trackWrite(database, id, (async () => {
    const db = await open(database); const tx = db.transaction('scenarios', 'readwrite'); const complete = done(tx)
    tx.objectStore('scenarios').delete(id); await complete
  })())
}
