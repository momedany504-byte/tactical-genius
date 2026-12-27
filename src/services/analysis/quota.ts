import { GUEST_ANALYSIS_LIFETIME_LIMIT } from '@/config/features'
import { analysisEndpoint } from './client'

/**
 * Client-side mirror of the server-authoritative lifetime allowance. The
 * server enforces the real limit; this only keeps the compact "X / 3" label
 * fresh and avoids calling the queue once the mirror already says exhausted.
 */
export const GUEST_QUOTA_MIRROR_KEY = 'tg:guest-analysis-usage:v1'

export interface GuestQuotaMirror {
  remaining: number | null
  limit: number
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

export function readGuestQuotaMirror(): GuestQuotaMirror {
  const fallback: GuestQuotaMirror = { remaining: null, limit: GUEST_ANALYSIS_LIFETIME_LIMIT }
  try {
    const raw = storage()?.getItem(GUEST_QUOTA_MIRROR_KEY)
    if (!raw) return fallback
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback
    const remaining = (value as { remaining?: unknown }).remaining
    if (remaining !== null && (typeof remaining !== 'number' || !Number.isFinite(remaining))) return fallback
    return { remaining: remaining === null ? null : Math.max(0, Math.min(GUEST_ANALYSIS_LIFETIME_LIMIT, Math.trunc(remaining))), limit: GUEST_ANALYSIS_LIFETIME_LIMIT }
  } catch {
    return fallback
  }
}

export function writeGuestQuotaMirror(remaining: number | null): void {
  try {
    if (remaining === null) storage()?.removeItem(GUEST_QUOTA_MIRROR_KEY)
    else storage()?.setItem(GUEST_QUOTA_MIRROR_KEY, JSON.stringify({ remaining: Math.max(0, Math.min(GUEST_ANALYSIS_LIFETIME_LIMIT, Math.trunc(remaining))) }))
  } catch { /* The server remains the source of truth when local storage is unavailable. */ }
}

export function guestQuotaUsed(mirror: GuestQuotaMirror): number | null {
  return mirror.remaining === null ? null : Math.max(0, mirror.limit - mirror.remaining)
}

/**
 * Refreshes the mirror from the server (sets the signed device cookie on the
 * first visit). This endpoint never calls an AI provider and never queues a job.
 */
export async function syncGuestQuotaFromServer(options: { isAdmin?: boolean } = {}): Promise<GuestQuotaMirror> {
  if (options.isAdmin) return { remaining: null, limit: GUEST_ANALYSIS_LIFETIME_LIMIT }
  try {
    const response = await fetch(`${analysisEndpoint()}?usage=1`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      credentials: 'include',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) return readGuestQuotaMirror()
    const body: unknown = await response.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) return readGuestQuotaMirror()
    const record = body as { remaining_guest?: unknown; limit?: unknown }
    if (record.remaining_guest === null) return { remaining: null, limit: GUEST_ANALYSIS_LIFETIME_LIMIT }
    if (typeof record.remaining_guest !== 'number' || !Number.isFinite(record.remaining_guest)) return readGuestQuotaMirror()
    const remaining = Math.max(0, Math.min(GUEST_ANALYSIS_LIFETIME_LIMIT, Math.trunc(record.remaining_guest)))
    writeGuestQuotaMirror(remaining)
    return { remaining, limit: GUEST_ANALYSIS_LIFETIME_LIMIT }
  } catch {
    return readGuestQuotaMirror()
  }
}
