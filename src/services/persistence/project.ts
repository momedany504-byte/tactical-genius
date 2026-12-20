import type { Formation, Squad, TacticalSession } from '@/domain'

export const PROJECT_SCHEMA_VERSION = 1 as const
export interface ProjectData {
  activeSessionId: string
  sessions: TacticalSession[]
  squads: Squad[]
  formations: Formation[]
}
export interface PersistedEnvelope<T> {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION
  savedAt: string
  data: T
}
export type ProjectEnvelope = PersistedEnvelope<ProjectData>
export interface StoredProject {
  revision: number
  /** Deliberately unknown: stored data crosses the same validation boundary as imports. */
  raw: unknown
}
export interface PersistenceAdapter {
  load(): Promise<StoredProject | null>
  save(project: ProjectEnvelope, expectedRevision: number): Promise<number>
  close(): void
}
export class StorageConflictError extends Error {
  constructor() { super('Another tab saved newer work. Export your current work, then reload before saving again.'); this.name = 'StorageConflictError' }
}
export function storageErrorMessage(error: unknown): string {
  if (error instanceof Error && error.name === 'QuotaExceededError') return 'Browser storage is full. Free up some space or download a backup, then try saving again.'
  return error instanceof Error ? error.message : 'Your work could not be saved on this device. Download a backup before leaving this page.'
}
