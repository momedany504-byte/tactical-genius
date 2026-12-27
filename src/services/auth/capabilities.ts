import { useSyncExternalStore } from 'react'
import { CLOUD_SYNC_MODE } from '@/config/features'
import { getCloudConfig } from '@/services/cloud/config'
import { readCloudSession, subscribeCloudSession } from '@/services/cloud/session'

export type CapabilityStatus = 'idle' | 'checking' | 'verified' | 'error'

export interface CapabilitySnapshot {
  status: CapabilityStatus
  userId: string | null
  token: string | null
  isAdmin: boolean
}

let snapshot: CapabilitySnapshot = { status: 'idle', userId: null, token: null, isAdmin: false }
let inFlight: { token: string; promise: Promise<boolean> } | null = null
let watching = false
const listeners = new Set<() => void>()

function publish(next: CapabilitySnapshot): void {
  snapshot = next
  for (const listener of [...listeners]) listener()
}

export function getCapabilitiesSnapshot(): CapabilitySnapshot {
  return snapshot
}

export function subscribeCapabilities(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function resetCapabilities(): void {
  inFlight = null
  publish({ status: 'idle', userId: null, token: null, isAdmin: false })
}

/**
 * Asks our own server to verify the current sign-in session. Never derives
 * admin status from an email, a client flag or a VITE_* variable.
 */
export async function checkCapabilities(options: { force?: boolean } = {}): Promise<boolean> {
  const session = readCloudSession()
  if (!session) {
    publish({ status: 'verified', userId: null, token: null, isAdmin: false })
    return false
  }
  if (!options.force && snapshot.token === session.access_token && snapshot.status !== 'idle' && snapshot.status !== 'error') {
    if (snapshot.status === 'verified') return snapshot.isAdmin
  }
  if (!getCloudConfig()) {
    publish({ status: 'verified', userId: session.user.id, token: session.access_token, isAdmin: false })
    return false
  }
  if (inFlight?.token === session.access_token) return inFlight.promise
  const token = session.access_token
  publish({ status: 'checking', userId: session.user.id, token, isAdmin: false })
  const promise = (async () => {
    try {
      const response = await fetch('/api/capabilities', {
        method: 'GET',
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      let isAdmin = false
      if (response.ok) {
        const body: unknown = await response.json()
        if (body && typeof body === 'object' && !Array.isArray(body) && (body as { isAdmin?: unknown }).isAdmin === true) {
          isAdmin = true
        }
      }
      const current = readCloudSession()
      if (!current || current.access_token !== token) return false
      publish({ status: response.ok ? 'verified' : 'error', userId: session.user.id, token, isAdmin: response.ok && isAdmin })
      return response.ok && isAdmin
    } catch {
      const current = readCloudSession()
      if (current?.access_token === token) publish({ status: 'error', userId: session.user.id, token, isAdmin: false })
      return false
    } finally {
      if (inFlight?.token === token) inFlight = null
    }
  })()
  inFlight = { token, promise }
  return promise
}

/**
 * Gate for Cloud Sync. In `admin_only` mode only a currently signed-in,
 * server-verified admin may proceed; guests never trigger a network request.
 */
export async function ensureAdminAccess(): Promise<boolean> {
  if (CLOUD_SYNC_MODE !== 'admin_only') return true
  const session = readCloudSession()
  if (!session || !getCloudConfig()) return false
  return checkCapabilities()
}

/** Resets on sign-out and verifies on every new sign-in token. */
export function bindCapabilitySessionWatch(): void {
  if (watching || typeof window === 'undefined') return
  watching = true
  const sync = () => {
    const session = readCloudSession()
    if (!session) {
      if (snapshot.status !== 'idle' || snapshot.token !== null) resetCapabilities()
      return
    }
    if (snapshot.token !== session.access_token || snapshot.status === 'idle') void checkCapabilities({ force: true })
  }
  subscribeCloudSession(sync)
  sync()
}

export function useCapabilities(): CapabilitySnapshot {
  return useSyncExternalStore(subscribeCapabilities, getCapabilitiesSnapshot, getCapabilitiesSnapshot)
}

export function useIsAdmin(): boolean {
  return useCapabilities().isAdmin
}
