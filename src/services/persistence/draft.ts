import type { MatchFormatId, SessionWorkspace } from '@/domain'
import type { LocalScope } from './scope'
import { currentLocalScope } from './scope'
import { useStudioStore } from '@/store/studioStore'

/**
 * Immediate, synchronous localStorage draft of the active workspace (tactics,
 * lineups, drawings, equipment). Durable saves stay in IndexedDB and cloud
 * writes remain on the existing controlled debounce/explicit-sync paths.
 */
export const ACTIVE_DRAFT_KEY_PREFIX = 'tg:active-draft:v1:'

export interface ActiveDraft {
  schemaVersion: 1
  savedAt: string
  scopeKey: string
  sessionId: string
  format: MatchFormatId
  workspace: SessionWorkspace
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

export function activeDraftKey(scope: LocalScope | string): string {
  return `${ACTIVE_DRAFT_KEY_PREFIX}${typeof scope === 'string' ? scope : scope.key}`
}

export function writeActiveDraft(
  scope: LocalScope,
  state: { session: { id: string; activeFormat: MatchFormatId; workspaces: Partial<Record<MatchFormatId, SessionWorkspace>> } },
): boolean {
  const format = state.session.activeFormat
  const workspace = state.session.workspaces[format]
  const store = storage()
  if (!workspace || !store) return false
  const record: ActiveDraft = {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    scopeKey: scope.key,
    sessionId: state.session.id,
    format,
    workspace,
  }
  try {
    store.setItem(activeDraftKey(scope), JSON.stringify(record))
    return true
  } catch {
    // Quota or privacy mode: the workspace remains in memory and IndexedDB saves continue.
    return false
  }
}

export function readActiveDraft(scope: LocalScope | string): ActiveDraft | null {
  const scopeKey = typeof scope === 'string' ? scope : scope.key
  let raw: string | null = null
  try { raw = storage()?.getItem(activeDraftKey(scopeKey)) ?? null } catch { return null }
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const record = value as Partial<ActiveDraft>
    if (record.schemaVersion !== 1 || record.scopeKey !== scopeKey || typeof record.sessionId !== 'string') return null
    if (record.format !== '11-a-side' && record.format !== '7-a-side' && record.format !== '5-a-side') return null
    if (!record.workspace || typeof record.workspace !== 'object' || record.workspace.format !== record.format) return null
    return record as ActiveDraft
  } catch { return null }
}

/**
 * Mirrors every persisted-workspace edit (tactic changes, lineups, drawings and
 * equipment placements) to localStorage synchronously. Returns a cleanup
 * function; repeated calls while active return the existing cleanup.
 */
export function startActiveDraftAutosave(): () => void {
  if (typeof window === 'undefined') return () => undefined
  let active = true
  const flush = () => {
    if (!active) return
    try {
      const state = useStudioStore.getState()
      if (state.liveLectureBackup) return
      writeActiveDraft(currentLocalScope(), state)
    } catch { /* Draft caching is best-effort and must never interrupt editing. */ }
  }
  flush()
  const unsubscribe = useStudioStore.subscribe((state, previous) => {
    if (!active) return
    if (state.session === previous.session && state.liveLectureBackup === previous.liveLectureBackup) return
    flush()
  })
  return () => {
    active = false
    unsubscribe()
  }
}
