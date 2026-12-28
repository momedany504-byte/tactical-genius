/**
 * Server-only account entitlement reads and derivation. Paid access is
 * derived from service-role rows in `account_entitlements`; client-provided
 * plan/credit flags are never accepted.
 */
import type { EntitlementContext } from '../src/config/entitlements.js'
import { PRICING } from '../src/config/pricing.js'

export type ServerPlan = 'free' | 'pack' | 'pro'

export interface EntitlementStoreEnvironment {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
}

export interface AccountEntitlementRow {
  user_id: string
  email?: string | null
  plan?: string | null
  pack_credits?: number | null
  monthly_analysis_limit?: number | null
  monthly_analysis_used?: number | null
  subscription_status?: string | null
  subscription_id?: string | null
  customer_id?: string | null
  current_period_start?: string | null
  current_period_end?: string | null
  updated_at?: string | null
  /** 'paddle' (paid) or 'gift' (one-time comp). Absent on pre-gift schemas. */
  source?: string | null
  /** Gift grant expiry. null = lifetime; undefined = column not available. */
  expires_at?: string | null
  gift_invite_id?: string | null
  single_session?: boolean
  active_session_id?: string | null
}

export interface EntitlementSnapshot extends EntitlementContext {
  userId: string | null
  plan: ServerPlan
  pro: boolean
  isAdmin: boolean
  packCredits: number
  monthlyLimit: number
  monthlyUsed: number
  monthlyRemaining: number
  analysesRemaining: number | null
  subscriptionStatus: string | null
  currentPeriodEnd: string | null
  cloudSyncAllowed: boolean
  shareLinksAllowed: boolean
  /** True only when an active gift is being withheld from an older session. */
  giftSessionSuperseded: boolean
}

export interface EntitlementLookup {
  ok: boolean
  row: AccountEntitlementRow | null
}

const PRO_STATUSES = new Set(['active', 'trialing', 'past_due', 'canceled'])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function finiteInteger(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0
}

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function accountEntitlementRow(value: unknown): AccountEntitlementRow | null {
  if (!isRecord(value) || typeof value.user_id !== 'string' || !value.user_id.trim()) return null
  return {
    user_id: value.user_id,
    email: nonEmpty(value.email),
    plan: nonEmpty(value.plan),
    pack_credits: finiteInteger(value.pack_credits),
    monthly_analysis_limit: finiteInteger(value.monthly_analysis_limit),
    monthly_analysis_used: finiteInteger(value.monthly_analysis_used),
    subscription_status: nonEmpty(value.subscription_status),
    subscription_id: nonEmpty(value.subscription_id),
    customer_id: nonEmpty(value.customer_id),
    current_period_start: nonEmpty(value.current_period_start),
    current_period_end: nonEmpty(value.current_period_end),
    updated_at: nonEmpty(value.updated_at),
    source: nonEmpty(value.source),
    expires_at: nonEmpty(value.expires_at),
    gift_invite_id: nonEmpty(value.gift_invite_id),
    single_session: value.single_session === true,
    active_session_id: nonEmpty(value.active_session_id),
  }
}

/**
 * Active Pro access follows billing period state:
 * - active/trialing remains active while the current paid period has not ended;
 * - canceled and past_due retain access only until the paid period ends;
 * - an expired period revokes Pro, Cloud Sync and Share Links immediately.
 * This mirrors `tg_is_active_pro()` in the pending billing migration.
 */
export function isProPeriodActive(row: Pick<AccountEntitlementRow, 'plan' | 'subscription_status' | 'current_period_end'> | null | undefined, now = Date.now()): boolean {
  if (!row || row.plan !== 'pro') return false
  const status = (row.subscription_status ?? '').toLowerCase()
  if (!PRO_STATUSES.has(status)) return false
  const end = row.current_period_end ? Date.parse(row.current_period_end) : Number.NaN
  if (Number.isFinite(end)) return end > now
  return status === 'active' || status === 'trialing'
}

/**
 * A gift grant is active while `expires_at` is in the future. A NULL expiry
 * on a row linked to a gift invite means lifetime access. Rows without a
 * gift invite never qualify, so migrated Paddle rows (whose new expires_at
 * column defaults to NULL) are unaffected.
 */
export function isGiftGrantActive(
  row: Pick<AccountEntitlementRow, 'plan' | 'gift_invite_id' | 'expires_at'> | null | undefined,
  now = Date.now(),
): boolean {
  if (!row || row.plan !== 'pro' || !row.gift_invite_id) return false
  if (row.expires_at === undefined) return false
  if (row.expires_at === null) return true
  const end = Date.parse(row.expires_at)
  return Number.isFinite(end) && end > now
}

/** True when single-session is enabled and this token is not the registered one. */
export function isGiftSessionSuperseded(
  row: Pick<AccountEntitlementRow, 'single_session' | 'active_session_id' | 'gift_invite_id'> | null | undefined,
  sessionId: string | null | undefined,
): boolean {
  if (!row?.single_session || !row.active_session_id || !row.gift_invite_id) return false
  return row.active_session_id !== (sessionId ?? '')
}

/** Resolves the effective entitlement from the server row + verified admin flag. */
export function deriveEntitlementSnapshot(
  rowInput: AccountEntitlementRow | null | undefined,
  options: { userId?: string | null; isAdmin?: boolean; now?: number; sessionId?: string | null } = {},
): EntitlementSnapshot {
  const row = rowInput ?? null
  const isAdmin = options.isAdmin === true
  const giftGrantActive = isGiftGrantActive(row, options.now)
  const giftSessionSuperseded = giftGrantActive && isGiftSessionSuperseded(row, options.sessionId)
  const gift = giftGrantActive && !giftSessionSuperseded
  const pro = isAdmin || gift || isProPeriodActive(row, options.now)
  const packCredits = finiteInteger(row?.pack_credits)
  const plan: ServerPlan = pro ? 'pro' : packCredits > 0 ? 'pack' : 'free'
  const monthlyLimit = pro
    ? Math.max(finiteInteger(row?.monthly_analysis_limit) || PRICING.pro.analyses, PRICING.pro.analyses)
    : finiteInteger(row?.monthly_analysis_limit)
  const monthlyUsed = finiteInteger(row?.monthly_analysis_used)
  const monthlyRemaining = Math.max(0, monthlyLimit - monthlyUsed)
  const analysesRemaining = isAdmin ? null : pro ? monthlyRemaining : packCredits
  return {
    userId: options.userId ?? row?.user_id ?? null,
    isAdmin,
    plan,
    pro,
    packCredits,
    monthlyLimit,
    monthlyUsed,
    monthlyRemaining,
    analysesRemaining,
    subscriptionStatus: row?.subscription_status ?? null,
    currentPeriodEnd: row?.source === 'gift' || row?.subscription_status === 'gift'
      ? row?.expires_at ?? null
      : row?.current_period_end ?? row?.expires_at ?? null,
    cloudSyncAllowed: isAdmin || pro,
    shareLinksAllowed: isAdmin || pro,
    giftSessionSuperseded,
  }
}

function serviceHeaders(serviceKey: string): Record<string, string> {
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}` }
}

/**
 * Reads one user's entitlement row. `ok:false` means the store was
 * unreachable/misconfigured, which callers treat as no paid access (fail
 * closed) — never as permission.
 */
export async function readAccountEntitlement(
  env: EntitlementStoreEnvironment,
  userId: string,
  fetcher: typeof fetch = fetch,
): Promise<EntitlementLookup> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!baseUrl || !serviceKey || !userId.trim()) return { ok: false, row: null }
  const legacySelect = 'user_id,email,plan,pack_credits,monthly_analysis_limit,monthly_analysis_used,subscription_status,subscription_id,customer_id,current_period_start,current_period_end,updated_at'
  const giftSelect = `${legacySelect},source,expires_at,gift_invite_id,single_session,active_session_id`
  const read = async (select: string): Promise<Response | null> => {
    try {
      return await fetcher(
        `${baseUrl}/rest/v1/account_entitlements?select=${select}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
        { headers: serviceHeaders(serviceKey), cache: 'no-store' },
      )
    } catch {
      return null
    }
  }
  try {
    let response = await read(giftSelect)
    if (response && !response.ok && response.status === 400) {
      // The gift migration has not been applied yet: keep paid entitlements
      // working with the pre-gift column set instead of failing closed.
      response = await read(legacySelect)
    }
    if (!response?.ok) return { ok: false, row: null }
    const body: unknown = await response.json()
    if (!Array.isArray(body)) return { ok: false, row: null }
    return { ok: true, row: accountEntitlementRow(body[0]) }
  } catch {
    return { ok: false, row: null }
  }
}

/** Shape returned by `/api/capabilities`: never includes secrets or PII. */
export function capabilityResponse(snapshot: EntitlementSnapshot): Record<string, unknown> {
  return {
    isAdmin: snapshot.isAdmin,
    plan: snapshot.plan,
    pro: snapshot.pro,
    packCredits: snapshot.packCredits,
    subscriptionStatus: snapshot.subscriptionStatus,
    currentPeriodEnd: snapshot.currentPeriodEnd,
    cloudSyncAllowed: snapshot.cloudSyncAllowed,
    shareLinksAllowed: snapshot.shareLinksAllowed,
    ...(snapshot.giftSessionSuperseded ? { giftSessionSuperseded: true } : {}),
    analyses: {
      source: snapshot.isAdmin ? 'admin' : snapshot.pro ? 'pro' : snapshot.packCredits > 0 ? 'pack' : 'free',
      limit: snapshot.isAdmin ? null : snapshot.pro ? snapshot.monthlyLimit : snapshot.packCredits > 0 ? null : null,
      remaining: snapshot.analysesRemaining,
      monthlyLimit: snapshot.isAdmin ? null : snapshot.monthlyLimit,
      monthlyUsed: snapshot.monthlyUsed,
    },
  }
}
