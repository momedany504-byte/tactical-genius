/**
 * Client-side helpers for the gift endpoints. These only talk to same-origin
 * API routes; no service-role or R2 credentials exist in the browser.
 */
export type GiftLinkStatus = 'active' | 'used' | 'expired' | 'revoked'

export interface AdminGiftInvite {
  id: string
  code: string
  plan: string
  durationDays: number | null
  linkExpiresAt: string
  targetEmail: string | null
  createdByEmail: string
  usedByUserId: string | null
  usedByEmail: string | null
  usedAt: string | null
  revokedAt: string | null
  singleSession: boolean
  createdAt: string
  status: GiftLinkStatus
  activationUrl: string
  entitlementExpiresAt: string | null
  hasEntitlement: boolean
  accessActive: boolean
  entitlement: null | {
    plan: string | null
    source: string | null
    subscriptionStatus: string | null
    expiresAt: string | null
    lifetime: boolean
    active: boolean
    activeSessionId: string | null
    singleSession: boolean
  }
}

export interface GiftValidation {
  valid: true
  plan: 'pro'
  durationDays: number | null
  lifetime: boolean
  linkExpiresAt: string
  targetEmail: string | null
  singleSession: boolean
}

export interface GiftClaim {
  redeemed: true
  alreadyClaimed: boolean
  plan: 'pro'
  source: string
  durationDays: number | null
  expiresAt: string | null
  lifetime: boolean
}

export class GiftApiError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, status: number) {
    super(code)
    this.name = 'GiftApiError'
    this.code = code
    this.status = status
  }
}

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await response.json()
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch {
    return null
  }
}

async function requestJson(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    throw new GiftApiError('network', 0)
  }
  const body = await readJson(response)
  if (!response.ok || body?.ok !== true) {
    const code = typeof body?.error === 'string' ? body.error : 'server_error'
    throw new GiftApiError(code, response.status)
  }
  return body
}

/** Validates a gift code on page load and before submission. */
export async function validateGiftCode(code: string): Promise<GiftValidation> {
  const body = await requestJson(`/api/gift?code=${encodeURIComponent(code)}`, { method: 'GET' })
  return {
    valid: true,
    plan: 'pro',
    durationDays: typeof body.durationDays === 'number' ? body.durationDays : null,
    lifetime: body.lifetime === true,
    linkExpiresAt: typeof body.linkExpiresAt === 'string' ? body.linkExpiresAt : '',
    targetEmail: typeof body.targetEmail === 'string' ? body.targetEmail : null,
    singleSession: body.singleSession === true,
  }
}

/** Redeems the gift for the signed-in Supabase user. The server re-validates atomically. */
export async function claimGift(code: string, accessToken: string): Promise<GiftClaim> {
  const body = await requestJson('/api/gift', {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  return {
    redeemed: true,
    alreadyClaimed: body.alreadyClaimed === true,
    plan: 'pro',
    source: typeof body.source === 'string' ? body.source : 'gift',
    durationDays: typeof body.durationDays === 'number' ? body.durationDays : null,
    expiresAt: typeof body.expiresAt === 'string' ? body.expiresAt : null,
    lifetime: body.lifetime === true || body.expiresAt === null,
  }
}

/**
 * Best-effort single-session registration after a successful sign-in. Called
 * from the auth service on every new session; non-gift accounts are a no-op
 * server-side, so this never blocks or breaks ordinary sign-in.
 */
export async function registerGiftSession(accessToken: string): Promise<void> {
  try {
    await fetch('/api/gift/session', {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    // Optional hook: never block sign-in or cloud sync when unavailable.
  }
}

export async function listAdminGiftInvites(accessToken: string): Promise<AdminGiftInvite[]> {
  const body = await requestJson('/api/admin-gift', {
    method: 'GET',
    headers: { authorization: `Bearer ${accessToken}` },
  })
  return Array.isArray(body.invites) ? body.invites as AdminGiftInvite[] : []
}

export async function createAdminGiftInvite(
  accessToken: string,
  input: { duration_days: 30 | 365 | null; target_email?: string; link_ttl_hours?: number; single_session?: boolean },
): Promise<AdminGiftInvite> {
  const body = await requestJson('/api/admin-gift', {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!body.invite || typeof body.invite !== 'object') throw new GiftApiError('invite_create_failed', 502)
  return body.invite as AdminGiftInvite
}

export async function revokeAdminGiftInvite(accessToken: string, id: string): Promise<AdminGiftInvite> {
  const body = await requestJson('/api/admin-gift', {
    method: 'PATCH',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  })
  if (!body.invite || typeof body.invite !== 'object') throw new GiftApiError('invite_revoke_failed', 502)
  return body.invite as AdminGiftInvite
}
