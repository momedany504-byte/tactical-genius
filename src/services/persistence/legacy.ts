import type { AnalysisResult } from '@/domain/analysis'
import { readAnalysisHistory, readLegacyAnalysisHistory, replaceAnalysisHistory } from '@/services/analysis/history'
import { readCloudSession } from '@/services/cloud/session'
import { preserveCopy, readLegacyJournalOwner } from '@/services/cloud/journal'
import { reviewLocalReplacement } from '@/services/cloud/sync'
import { parseSavedSimulation, readRawSimulations, replaceSimulationRecords } from '@/services/simulation/storage'
import { currentProject, replaceProject, saveProject, whenProjectsReady } from '@/store/projectStore'
import {
  LEGACY_PROJECT_DATABASE,
  LEGACY_SIMULATION_DATABASE,
  currentLocalScope,
  getLocalScopeKey,
  type LocalScope,
} from './scope'
import { migrateProject, validateProject } from './validation'
import type { ProjectEnvelope } from './project'

export interface LegacyLocalData {
  project: ProjectEnvelope | null
  projectRaw: unknown | null
  projectRevision: number | null
  projectError: string | null
  /** Validated records ready to import. */
  simulations: unknown[]
  /** Complete original records, including damaged ones, for backup/recovery downloads. */
  simulationsRaw: unknown[]
  invalidSimulationCount: number
  analysisHistory: AnalysisResult[]
}
export interface LegacyImportResult {
  sessions: number
  squads: number
  formations: number
  simulations: number
  analyses: number
}

const LEGACY_DECISION_KEY = 'tg:legacy-local-decision:v1'
interface LegacyDecision { userId: string; choice: 'imported' | 'dismissed' }

function legacyStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}
function readLegacyDecision(): LegacyDecision | null {
  try {
    const parsed = JSON.parse(legacyStorage()?.getItem(LEGACY_DECISION_KEY) ?? 'null') as Partial<LegacyDecision> | null
    return parsed && typeof parsed.userId === 'string' && (parsed.choice === 'imported' || parsed.choice === 'dismissed')
      ? { userId: parsed.userId, choice: parsed.choice }
      : null
  } catch { return null }
}
function writeLegacyDecision(decision: LegacyDecision): void {
  try { legacyStorage()?.setItem(LEGACY_DECISION_KEY, JSON.stringify(decision)) } catch { /* The one-time prompt is best effort; data stays hidden without a decision. */ }
}

async function openExistingDatabase(name: string): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null
  if (typeof indexedDB.databases === 'function') {
    try {
      const databases = await indexedDB.databases()
      if (!databases.some((database) => database.name === name)) return null
    } catch { /* Fall through to a versionless open. */ }
  }
  return new Promise((resolve, reject) => {
    let created = false
    const opening = indexedDB.open(name)
    opening.onupgradeneeded = () => { if (opening.result.version === 1) created = true }
    opening.onerror = () => reject(opening.error ?? new Error('Unable to inspect older local data.'))
    opening.onblocked = () => reject(new Error('Older local data is open in another tab. Close other tabs and retry.'))
    opening.onsuccess = () => {
      const db = opening.result
      if (created) {
        db.close()
        try { indexedDB.deleteDatabase(name) } catch { /* Empty database created only for probing. */ }
        resolve(null)
        return
      }
      resolve(db)
    }
  })
}
function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Older local data could not be read.'))
  })
}
function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('Older local data could not be read.'))
  })
}

async function readLegacyProject(): Promise<{ revision: number; raw: unknown } | null> {
  const db = await openExistingDatabase(LEGACY_PROJECT_DATABASE)
  if (!db) return null
  try {
    const stores = ['meta', 'sessions', 'squads', 'formations']
    if (!stores.every((store) => db.objectStoreNames.contains(store))) return null
    const transaction = db.transaction(stores, 'readonly')
    const done = transactionDone(transaction)
    type Meta = { schemaVersion?: unknown; savedAt?: unknown; activeSessionId?: unknown; revision?: unknown }
    const [meta, sessions, squads, formations] = await Promise.all([
      requestResult(transaction.objectStore('meta').get('project') as IDBRequest<Meta | undefined>),
      requestResult(transaction.objectStore('sessions').getAll()),
      requestResult(transaction.objectStore('squads').getAll()),
      requestResult(transaction.objectStore('formations').getAll()),
      done,
    ]) as [Meta | undefined, unknown[], unknown[], unknown[], void]
    if (!meta && !sessions.length && !squads.length && !formations.length) return null
    return {
      revision: typeof meta?.revision === 'number' ? meta.revision : -1,
      raw: {
        schemaVersion: meta?.schemaVersion,
        savedAt: meta?.savedAt,
        data: { activeSessionId: meta?.activeSessionId, sessions, squads, formations },
      },
    }
  } finally { db.close() }
}

async function readLegacySimulations(): Promise<unknown[]> {
  const db = await openExistingDatabase(LEGACY_SIMULATION_DATABASE)
  if (!db) return []
  try {
    if (!db.objectStoreNames.contains('scenarios')) return []
    const transaction = db.transaction('scenarios', 'readonly')
    const done = transactionDone(transaction)
    const [records] = await Promise.all([requestResult(transaction.objectStore('scenarios').getAll()), done])
    return records
  } finally { db.close() }
}

/** Reads the older unscoped stores without changing or deleting them. Call only from an authenticated account context. */
export async function readLegacyLocalData(): Promise<LegacyLocalData | null> {
  const legacyProject = await readLegacyProject()
  const simulationsRaw = await readLegacySimulations()
  const analysisHistory = readLegacyAnalysisHistory()
  if (!legacyProject && !simulationsRaw.length && !analysisHistory.length) return null
  let project: ProjectEnvelope | null = null
  let projectError: string | null = null
  if (legacyProject) {
    try { project = migrateProject(legacyProject.raw) }
    catch (error) { projectError = error instanceof Error ? error.message : 'Older local project data could not be validated.' }
  }
  const simulations: unknown[] = []
  let invalidSimulationCount = 0
  for (const raw of simulationsRaw) {
    try { simulations.push(parseSavedSimulation(raw)) }
    catch { invalidSimulationCount += 1 }
  }
  return {
    project,
    projectRaw: legacyProject?.raw ?? null,
    projectRevision: legacyProject?.revision ?? null,
    projectError,
    simulations,
    simulationsRaw,
    invalidSimulationCount,
    analysisHistory,
  }
}

/**
 * Older unscoped data stays hidden from signed-out visitors, from another account when
 * its legacy journal belongs to a prior account, and after this browser's one-time decision.
 */
export async function detectLegacyLocalDataForCurrentAccount(): Promise<LegacyLocalData | null> {
  const userId = readCloudSession()?.user.id
  if (!userId) return null
  if (readLegacyDecision()) return null
  const owner = await readLegacyJournalOwner()
  if (owner && owner.userId !== userId) return null
  return readLegacyLocalData()
}

function requireCurrentAccount(scope: LocalScope): string {
  const user = readCloudSession()?.user
  if (!user || scope.kind !== 'account' || scope.userId !== user.id || getLocalScopeKey() !== scope.key) {
    throw new Error('Sign in to the same account before changing older local data.')
  }
  return user.id
}

export function dismissLegacyLocalData(scope: LocalScope = currentLocalScope()): void {
  const userId = requireCurrentAccount(scope)
  writeLegacyDecision({ userId, choice: 'dismissed' })
}

export function mergeAnalysisHistory(current: readonly AnalysisResult[], older: readonly AnalysisResult[]): AnalysisResult[] {
  const seen = new Set<string>()
  const merged: AnalysisResult[] = []
  for (const item of [...current, ...older]) {
    if (seen.has(item.analysisId)) continue
    seen.add(item.analysisId)
    merged.push(item)
  }
  return merged.slice(0, 20)
}

/** Explicit, backed-up import of older unscoped local data into the signed-in account scope. */
export async function importLegacyLocalData(scope: LocalScope = currentLocalScope()): Promise<LegacyImportResult> {
  const userId = requireCurrentAccount(scope)
  if (readLegacyDecision()) throw new Error('Older local data was already reviewed on this browser. The original copy has been kept untouched.')
  const owner = await readLegacyJournalOwner()
  if (owner && owner.userId !== userId) throw new Error('Older local data belongs to a different account on this browser.')
  await whenProjectsReady()
  requireCurrentAccount(scope)
  const legacy = await readLegacyLocalData()
  if (!legacy) throw new Error('No older local data was found on this browser.')
  const hasProject = legacy.project !== null
  const hasSimulations = legacy.simulationsRaw.length > 0
  const validSimulations = legacy.simulations.length > 0
  if (!hasProject && !hasSimulations && !legacy.analysisHistory.length) {
    throw new Error(legacy.projectError ?? 'No valid older local project, simulator or analysis records could be imported. Download the raw backup and retry recovery.')
  }
  if (legacy.project) validateProject(legacy.project)
  if (!await saveProject()) throw new Error('The current account copy could not be confirmed. Export a backup and retry the import.')
  requireCurrentAccount(scope)
  const currentProjectSnapshot = validateProject(currentProject())
  const currentSimulationsRaw = await readRawSimulations(scope)
  requireCurrentAccount(scope)
  // Keep the current account copy, the imported copy and the untouched raw legacy source recoverable.
  await preserveCopy('Account copy before importing older local data', { schemaVersion: 1, project: currentProjectSnapshot, simulations: currentSimulationsRaw }, scope.key)
  await preserveCopy('Older local data raw source', { legacyProject: legacy.projectRaw, legacySimulations: legacy.simulationsRaw, legacyAnalysisHistory: legacy.analysisHistory }, scope.key)
  await preserveCopy('Older local data prepared for import', { schemaVersion: 1, project: legacy.project, simulations: legacy.simulations, analysisHistory: legacy.analysisHistory }, scope.key)
  requireCurrentAccount(scope)
  if (legacy.project && !await replaceProject(legacy.project)) throw new Error('The imported project could not be saved. Both copies remain in recovery storage.')
  // Never clear this account's simulator library when there are no valid records to import.
  if (validSimulations) await replaceSimulationRecords(legacy.simulations, scope)
  const existingAnalyses = readAnalysisHistory(scope)
  const analyses = mergeAnalysisHistory(existingAnalyses, legacy.analysisHistory)
  replaceAnalysisHistory(analyses, scope)
  const existingAnalysisIds = new Set(existingAnalyses.map((item) => item.analysisId))
  const importedAnalyses = legacy.analysisHistory.filter((item) => !existingAnalysisIds.has(item.analysisId)).length
  writeLegacyDecision({ userId, choice: 'imported' })
  // Drop any stale cloud base and force a copy comparison so imported data is never silently pushed over cloud work.
  await reviewLocalReplacement()
  return {
    sessions: legacy.project?.data.sessions.length ?? 0,
    squads: legacy.project?.data.squads.length ?? 0,
    formations: legacy.project?.data.formations.length ?? 0,
    simulations: validSimulations ? legacy.simulations.length : 0,
    analyses: importedAnalyses,
  }
}
