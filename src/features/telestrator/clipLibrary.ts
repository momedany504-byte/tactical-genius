import { createId, nowIso } from '@/lib/id'
import { currentLocalScope } from '@/services/persistence/scope'

export interface TelestratorClipReference {
  id: string
  name: string
  kind: 'video' | 'image'
  size: number
  mimeType: string
  recordedAt: string
}

const LIMIT = 20
const KEY_PREFIX = 'tg:telestrator-clip-refs:'

function storageOrNull(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

function key(): string {
  return `${KEY_PREFIX}${currentLocalScope().key}`
}

/** Reads lightweight clip references only; media bytes never leave the Telestrator. */
export function readTelestratorClipReferences(): TelestratorClipReference[] {
  try {
    const raw = storageOrNull()?.getItem(key()) ?? '[]'
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    return value.filter((item): item is TelestratorClipReference => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false
      const clip = item as Partial<TelestratorClipReference>
      return typeof clip.id === 'string' && typeof clip.name === 'string'
        && (clip.kind === 'video' || clip.kind === 'image')
        && typeof clip.recordedAt === 'string'
    }).slice(0, LIMIT)
  } catch { return [] }
}

/** Records a recent local clip reference so Matchweek Hub can link to it. */
export function recordTelestratorClipReference(input: {
  name: string
  kind: 'video' | 'image'
  size: number
  mimeType: string
}): TelestratorClipReference | null {
  try {
    const clip: TelestratorClipReference = {
      id: createId('clip'), name: input.name.slice(0, 200), kind: input.kind,
      size: Number.isFinite(input.size) ? Math.max(0, input.size) : 0,
      mimeType: input.mimeType.slice(0, 100), recordedAt: nowIso(),
    }
    const current = readTelestratorClipReferences().filter((item) => item.name !== clip.name || item.size !== clip.size)
    storageOrNull()?.setItem(key(), JSON.stringify([clip, ...current].slice(0, LIMIT)))
    return clip
  } catch { return null }
}
