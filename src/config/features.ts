/**
 * Central launch switches. Keep server-only secrets out of this file: every
 * value here is bundled into the client on purpose.
 */
import { getPaddlePublicConfig } from './billing.js'

export type CloudSyncMode = 'off' | 'admin_only' | 'on'

/**
 * `admin_only` is the Batch 1 no-checkout fallback. When public checkout
 * settings are present, `on` means the server-verified entitlement gate:
 * active Pro subscribers and admins only, never every signed-in account.
 * Free/Guest users always stay local-first.
 */
export const CLOUD_SYNC_MODE: CloudSyncMode = getPaddlePublicConfig() ? 'on' : 'admin_only'

export function cloudSyncMode(): CloudSyncMode {
  return getPaddlePublicConfig() ? 'on' : 'admin_only'
}

/** Successful deep AI analyses included for every free guest — lifetime, not daily. */
export const GUEST_ANALYSIS_LIFETIME_LIMIT = 3
/** Short burst guard for shared club/academy Wi-Fi (all attempts per minute). */
export const GUEST_IP_BURST_LIMIT = 5
export const GUEST_IP_BURST_WINDOW_MS = 60 * 1000
/** Generous 30-day guard on successful guest analyses per hashed IP address. */
export const GUEST_IP_WINDOW_LIMIT = 9
export const GUEST_IP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

/**
 * True when cross-device sync may run for the given SERVER-VERIFIED context.
 * In live-checkout mode only an active Pro entitlement (or admin) passes;
 * the client never uses this helper with client-authored flags.
 */
export function cloudSyncEnabledFor(ctx: { isAdmin?: boolean; plan?: 'free' | 'pack' | 'pro' | null; pro?: boolean | null } | null | undefined): boolean {
  const mode = cloudSyncMode()
  if (mode === 'off') return false
  if (ctx?.isAdmin === true) return true
  return ctx?.plan === 'pro' && ctx?.pro === true
}
