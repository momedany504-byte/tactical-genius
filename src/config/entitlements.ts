/**
 * One entitlement gate for every Pro surface. Batch 1 ships with a
 * server-verified admin preview only; paid packs/subscriptions can later be
 * plugged into this same helper without touching UI call sites.
 */
export const PRO_FEATURE_IDS = [
  'brand_kit',
  'set_pieces_pro',
  'pressing_tools',
  'match_pack_pdf',
  'before_after_card',
  'player_card_916',
  'counter_tactic',
  'transition_audit',
  'apply_to_board',
  'drill_generator',
  'whatsapp_brief',
] as const

export type ProFeatureId = (typeof PRO_FEATURE_IDS)[number]

export interface EntitlementContext {
  /** Must come from the server capability check, never from a client flag or VITE_* value. */
  isAdmin?: boolean | null
  /** Reserved for a future server-issued paid entitlement. */
  plan?: 'pack' | 'pro' | null
}

/**
 * Batch 1: only a server-verified admin unlocks Pro controls. Any other
 * context (guest, signed-in non-admin, missing/unknown feature) fails closed.
 */
export function canUseProFeature(feature: ProFeatureId, ctx?: EntitlementContext | null): boolean {
  if (!PRO_FEATURE_IDS.includes(feature)) return false
  return ctx?.isAdmin === true
}
