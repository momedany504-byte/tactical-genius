/**
 * One entitlement gate for every Pro surface. The context must always come
 * from the server-verified capability check in `services/auth/capabilities`.
 * Client-only flags and VITE_* checkout values never grant entitlements.
 *
 * Active Pro subscribers unlock everything. Pay-As-You-Go holders with any
 * remaining purchased credit unlock the Pro output suite and analyst upgrades,
 * but Cloud Sync and read-only Share Links stay subscription-only (admins
 * retain full access).
 */
export const PRO_FEATURE_IDS = [
  'brand_kit',
  'pressing_tools',
  'match_pack_pdf',
  'before_after_card',
  'player_card_916',
  'whatsapp_brief',
  'counter_tactic',
  'transition_audit',
  'apply_to_board',
  'drill_generator',
  'cloud_sync',
  'share_link',
  'video_telestrator',
] as const

export type ProFeatureId = (typeof PRO_FEATURE_IDS)[number]

/** Features that require an active Pro subscription (or admin), even for pack holders. */
export const SUBSCRIPTION_ONLY_FEATURES: readonly ProFeatureId[] = ['cloud_sync', 'share_link']

export interface EntitlementContext {
  /** Server-verified owner/admin status. */
  isAdmin?: boolean | null
  /** Server-derived effective plan. Expiry/status is already resolved server-side. */
  plan?: 'free' | 'pack' | 'pro' | null
  /** Server-derived active subscription flag (false when expired/canceled past period end). */
  pro?: boolean | null
  /** Server-verified remaining purchased Pack credits. */
  packCredits?: number | null
  subscriptionStatus?: string | null
  currentPeriodEnd?: string | null
}

export function isAdminContext(ctx?: EntitlementContext | null): boolean {
  return ctx?.isAdmin === true
}

/** True for a server-verified active Pro subscriber or admin. */
export function hasActiveProEntitlement(ctx?: EntitlementContext | null): boolean {
  if (isAdminContext(ctx)) return true
  return ctx?.plan === 'pro' && ctx?.pro === true
}

/** True for active Pro/admin or a qualifying Pay-As-You-Go holder with credits. */
export function hasProOutputAccess(ctx?: EntitlementContext | null): boolean {
  if (hasActiveProEntitlement(ctx)) return true
  const credits = ctx?.packCredits
  return typeof credits === 'number' && Number.isFinite(credits) && credits > 0
}

/**
 * Fail-closed feature gate. Unknown feature IDs never pass. `ctx` must only
 * contain values parsed from `/api/capabilities`, never client-local guesses.
 */
export function canUseProFeature(feature: ProFeatureId, ctx?: EntitlementContext | null): boolean {
  if (!(PRO_FEATURE_IDS as readonly string[]).includes(feature)) return false
  if (isAdminContext(ctx)) return true
  if (hasActiveProEntitlement(ctx)) return true
  if ((SUBSCRIPTION_ONLY_FEATURES as readonly string[]).includes(feature)) return false
  return hasProOutputAccess(ctx)
}
