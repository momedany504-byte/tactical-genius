export interface CloudSession {
  access_token: string
  refresh_token: string
  expires_at?: number
  user: { id: string; email?: string }
}

export const CLOUD_SESSION_STORAGE_KEY = 'tg:cloud-session:v1'

let cachedRaw: string | null | undefined
let cachedSession: CloudSession | null = null
const listeners = new Set<() => void>()
let storageBound = false

function storageOrNull(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function parseSession(raw: string | null): CloudSession | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const session = value as Partial<CloudSession>
    if (typeof session.access_token !== 'string' || !session.access_token) return null
    if (!session.user || typeof session.user !== 'object' || typeof session.user.id !== 'string' || !session.user.id) return null
    return {
      access_token: session.access_token,
      refresh_token: typeof session.refresh_token === 'string' ? session.refresh_token : '',
      ...(typeof session.expires_at === 'number' ? { expires_at: session.expires_at } : {}),
      user: {
        id: session.user.id,
        ...(typeof session.user.email === 'string' ? { email: session.user.email } : {}),
      },
    }
  } catch {
    return null
  }
}

function notify(): void {
  for (const listener of [...listeners]) listener()
}

function bindStorage(): void {
  if (storageBound || typeof window === 'undefined') return
  storageBound = true
  window.addEventListener?.('storage', (event) => {
    if (event.key === CLOUD_SESSION_STORAGE_KEY || event.key === null) {
      cachedRaw = undefined
      notify()
    }
  })
}

export function readCloudSession(): CloudSession | null {
  const storage = storageOrNull()
  let raw: string | null = null
  try {
    raw = storage?.getItem(CLOUD_SESSION_STORAGE_KEY) ?? null
  } catch {
    raw = null
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cachedSession = parseSession(raw)
  }
  return cachedSession
}

export function writeCloudSession(value: CloudSession | null): void {
  const storage = storageOrNull()
  try {
    if (storage) {
      if (value) storage.setItem(CLOUD_SESSION_STORAGE_KEY, JSON.stringify(value))
      else storage.removeItem(CLOUD_SESSION_STORAGE_KEY)
    }
  } catch {
    // Local mode remains available when browser storage is unavailable.
  }
  cachedRaw = undefined
  notify()
}

export function subscribeCloudSession(listener: () => void): () => void {
  listeners.add(listener)
  bindStorage()
  return () => { listeners.delete(listener) }
}
