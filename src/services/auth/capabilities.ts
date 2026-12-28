import { useSyncExternalStore } from 'react'
import { cloudSyncMode } from '@/config/features'
import { hasActiveProEntitlement } from '@/config/entitlements'
import type { EntitlementContext } from '@/config/entitlements'
import { getCloudConfig } from '@/services/cloud/config'
import { readCloudSession, subscribeCloudSession, writeCloudSession } from '@/services/cloud/session'

export type CapabilityStatus = 'idle' | 'checking' | 'verified' | 'error'
export type AnalysesSource = 'free' | 'pack' | 'pro' | 'admin' | null

export interface CapabilitySnapshot extends EntitlementContext {
  status: CapabilityStatus
  userId: string | null
  token: string | null
  isAdmin: boolean
  plan: 'free' | 'pack' | 'pro'
  pro: boolean
  packCredits: number
  subscriptionStatus: string | null
  currentPeriodEnd: string | null
  cloudSyncAllowed: boolean
  shareLinksAllowed: boolean
  /** Server says a newer sign-in replaced this gift session. */
  giftSessionSuperseded: boolean
  analysesSource: AnalysesSource
  remainingAnalyses: number | null
  analysesLimit: number | null
  monthlyLimit: number
  monthlyUsed: number
}

const EMPTY: CapabilitySnapshot = {
  status: 'idle', userId: null, token: null, isAdmin: false, plan: 'free', pro: false,
  packCredits: 0, subscriptionStatus: null, currentPeriodEnd: null, cloudSyncAllowed: false,
  shareLinksAllowed: false, giftSessionSuperseded: false, analysesSource: null, remainingAnalyses: null, analysesLimit: null,
  monthlyLimit: 0, monthlyUsed: 0,
}

let snapshot: CapabilitySnapshot = EMPTY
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
  publish({ ...EMPTY })
}

function count(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback
}

function nullableCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** Strictly parses this app's `/api/capabilities` response; unknown fields never grant access. */
export function capabilitySnapshotFromResponse(
  body: unknown,
  base: Pick<CapabilitySnapshot, 'status' | 'userId' | 'token'>,
): CapabilitySnapshot {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ...EMPTY, ...base }
  }
  const record = body as Record<string, unknown>
  const isAdmin = record.isAdmin === true
  const rawPlan = record.plan
  const plan = isAdmin ? 'pro' : rawPlan === 'pro' || rawPlan === 'pack' || rawPlan === 'free' ? rawPlan : 'free'
  const pro = isAdmin || (record.pro === true && plan === 'pro')
  const packCredits = count(record.packCredits)
  const analyses = record.analyses && typeof record.analyses === 'object' && !Array.isArray(record.analyses)
    ? record.analyses as Record<string, unknown>
    : {}
  const rawSource = analyses.source
  const analysesSource: AnalysesSource = rawSource === 'free' || rawSource === 'pack' || rawSource === 'pro' || rawSource === 'admin'
    ? rawSource : null
  return {
    ...base,
    isAdmin,
    plan,
    pro,
    packCredits,
    subscriptionStatus: text(record.subscriptionStatus),
    currentPeriodEnd: text(record.currentPeriodEnd),
    // Paid feature flags are accepted only when the server's effective plan
    // supports them. A forged JSON response with plan=free can never unlock them.
    cloudSyncAllowed: isAdmin || (pro && record.cloudSyncAllowed === true),
    shareLinksAllowed: isAdmin || (pro && record.shareLinksAllowed === true),
    giftSessionSuperseded: isAdmin ? false : record.giftSessionSuperseded === true,
    analysesSource,
    remainingAnalyses: nullableCount(analyses.remaining),
    analysesLimit: nullableCount(analyses.limit),
    monthlyLimit: count(analyses.monthlyLimit),
    monthlyUsed: count(analyses.monthlyUsed),
  }
}

/**
 * Asks our own server to verify the current sign-in session and paid
 * entitlement. Never derives Pro status from an email, local storage, a
 * client flag or a VITE_* variable. Returns true for admins and active Pro.
 */
export async function checkCapabilities(options: { force?: boolean } = {}): Promise<boolean> {
  const session = readCloudSession()
  if (!session) {
    publish({ ...EMPTY, status: 'verified' })
    return false
  }
  if (!options.force && snapshot.token === session.access_token && snapshot.status === 'verified') {
    return hasActiveProEntitlement(snapshot)
  }
  if (!getCloudConfig()) {
    publish({ ...EMPTY, status: 'verified', userId: session.user.id, token: session.access_token })
    return false
  }
  if (inFlight?.token === session.access_token) return inFlight.promise
  const token = session.access_token
  publish({ ...EMPTY, status: 'checking', userId: session.user.id, token })
  const promise = (async () => {
    try {
      const response = await fetch('/api/capabilities', {
        method: 'GET',
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      let body: unknown = null
      if (response.ok) {
        try { body = await response.json() } catch { body = null }
      }
      const current = readCloudSession()
      if (!current || current.access_token !== token) return false
      const next = capabilitySnapshotFromResponse(body, {
        status: response.ok ? 'verified' : 'error',
        userId: session.user.id,
        token,
      })
      if (next.giftSessionSuperseded) {
        // Another device signed in and replaced this gift's single active
        // session. Drop the stale local session so it cannot keep acting as Pro.
        writeCloudSession(null)
        publish({ ...EMPTY, status: 'verified' })
        return false
      }
      publish(next)
      return response.ok && hasActiveProEntitlement(next)
    } catch {
      const current = readCloudSession()
      if (current?.access_token === token) publish({ ...EMPTY, status: 'error', userId: session.user.id, token })
      return false
    } finally {
      if (inFlight?.token === token) inFlight = null
    }
  })()
  inFlight = { token, promise }
  return promise
}

/**
 * Server-and-mode gate for Cloud Sync. Batch 1's no-checkout fallback keeps
 * admin-only access. In live checkout mode only a server-verified active Pro
 * subscriber or admin may proceed; guests/free users stay local-first.
 */
export async function ensureCloudAccess(): Promise<boolean> {
  const mode = cloudSyncMode()
  if (mode === 'off') return false
  const session = readCloudSession()
  if (!session || !getCloudConfig()) return false
  if (!(await checkCapabilities())) return false
  return snapshot.isAdmin === true || snapshot.cloudSyncAllowed === true
}

/** Backwards-compatible name used by older Batch 1 imports/tests. */
export const ensureAdminAccess = ensureCloudAccess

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

/** Alias with an entitlement-oriented name for new Batch 2 call sites. */
export const useEntitlements = useCapabilities

export function useIsAdmin(): boolean {
  return useCapabilities().isAdmin
}
