/**
 * Central launch switches. Keep server-only secrets out of this file: every
 * value here is bundled into the client on purpose.
 */
export type CloudSyncMode = 'off' | 'admin_only' | 'on'

/**
 * `admin_only` keeps cross-device sync available only to accounts whose
 * admin status was verified by the server for the current session.
 */
export const CLOUD_SYNC_MODE: CloudSyncMode = 'admin_only'

/** Successful deep AI analyses included for every free guest — lifetime, not daily. */
export const GUEST_ANALYSIS_LIFETIME_LIMIT = 3
/** Short burst guard for shared club/academy Wi-Fi (all attempts per minute). */
export const GUEST_IP_BURST_LIMIT = 5
export const GUEST_IP_BURST_WINDOW_MS = 60 * 1000
/** Generous 30-day guard on successful guest analyses per hashed IP address. */
export const GUEST_IP_WINDOW_LIMIT = 9
export const GUEST_IP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

/** True when cross-device sync may run for the given server-verified context. */
export function cloudSyncEnabledFor(ctx: { isAdmin?: boolean } | null | undefined): boolean {
  if (CLOUD_SYNC_MODE === 'off') return false
  if (CLOUD_SYNC_MODE === 'on') return true
  return ctx?.isAdmin === true
}
