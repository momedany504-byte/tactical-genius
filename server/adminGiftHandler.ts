/**
 * Admin-only One-Time Gift link manager: `/api/admin-gift`.
 *
 * Every method verifies the caller's Supabase Auth access token against
 * Supabase's own `/auth/v1/user` endpoint and requires the verified email to
 * be exactly `momedany504@gmail.com` (case-insensitive). Client-side flags are
 * never consulted. Gift tables are service-role only.
 */
import { randomBytes } from 'node:crypto'
import { verifyBearerIdentity } from './adminAuth.js'
import type { VerifiedIdentity } from './adminAuth.js'
import {
  GIFT_CODE_PATTERN,
  GIFT_OWNER_EMAIL,
  activationUrl,
  errorCodeOf,
  giftInviteStatus,
  isMissingGiftSchema,
  isRecord,
  json,
  normalizedEmail,
  publicOrigin,
  readJsonWithinLimit,
  serviceHeaders,
  serviceKeyOf,
  supabaseBaseUrl,
} from './giftShared.js'
import type {
  GiftEntitlementRow,
  GiftEnvironment,
  GiftInviteRow,
  GiftStatus,
} from './giftShared.js'

export const ADMIN_GIFT_BODY_LIMIT = 4_096
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const INVITE_SELECT = 'id,code,plan,duration_days,link_expires_at,target_email,created_by_email,used_by_user_id,used_by_email,used_at,revoked_at,single_session,created_at'
const ENTITLEMENT_SELECT = 'user_id,email,gift_invite_id,plan,source,expires_at,current_period_end,subscription_status,active_session_id,single_session'

const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_PATTERN.test(value)

export interface GiftInviteDto {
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
  status: GiftStatus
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

function inviteDto(
  invite: GiftInviteRow,
  entitlement: GiftEntitlementRow | null,
  origin: string,
  now = Date.now(),
): GiftInviteDto {
  const expires = entitlement?.expires_at ?? null
  const expiresMs = expires ? Date.parse(expires) : Number.NaN
  const lifetime = Boolean(entitlement) && entitlement?.expires_at === null
  const accessActive = Boolean(entitlement && entitlement.plan === 'pro' && (lifetime || (Number.isFinite(expiresMs) && expiresMs > now)))
  return {
    id: invite.id,
    code: invite.code,
    plan: invite.plan,
    durationDays: invite.duration_days,
    linkExpiresAt: invite.link_expires_at,
    targetEmail: invite.target_email,
    createdByEmail: invite.created_by_email,
    usedByUserId: invite.used_by_user_id,
    usedByEmail: invite.used_by_email,
    usedAt: invite.used_at,
    revokedAt: invite.revoked_at,
    singleSession: invite.single_session === true,
    createdAt: invite.created_at,
    status: giftInviteStatus(invite, now),
    activationUrl: activationUrl(origin, invite.code),
    entitlementExpiresAt: entitlement ? entitlement.expires_at : null,
    hasEntitlement: Boolean(entitlement),
    accessActive,
    entitlement: entitlement
      ? {
          plan: entitlement.plan,
          source: entitlement.source,
          subscriptionStatus: entitlement.subscription_status,
          expiresAt: entitlement.expires_at,
          lifetime,
          active: accessActive,
          activeSessionId: entitlement.active_session_id,
          singleSession: entitlement.single_session === true,
        }
      : null,
  }
}

/**
 * Verifies the Supabase session and requires the exact product-owner email.
 * Returns null for every unauthenticated/non-owner/unavailable case so the
 * endpoint can answer with a uniform 403 without leaking which check failed.
 */
async function verifyGiftOwner(
  request: Request,
  env: GiftEnvironment,
  fetcher: typeof fetch,
): Promise<VerifiedIdentity | null> {
  const identity = await verifyBearerIdentity(
    request.headers.get('authorization'),
    { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY },
    fetcher,
  )
  if (!identity.ok) return null
  if (!identity.identity.email || identity.identity.email !== GIFT_OWNER_EMAIL) return null
  return identity.identity
}

async function fetchInvite(
  baseUrl: string,
  serviceKey: string,
  id: string,
  fetcher: typeof fetch,
): Promise<{ ok: true; invite: GiftInviteRow | null } | { ok: false; response: Response }> {
  let response: Response
  try {
    response = await fetcher(
      `${baseUrl}/rest/v1/gift_invites?select=${INVITE_SELECT}&id=eq.${encodeURIComponent(id)}&limit=1`,
      { headers: serviceHeaders(serviceKey), cache: 'no-store' },
    )
  } catch {
    return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
  }
  if (!response.ok) {
    const code = await errorCodeOf(response)
    return {
      ok: false,
      response: isMissingGiftSchema(code)
        ? json({ ok: false, error: 'migration_required' }, 503)
        : json({ ok: false, error: 'gift_store_unavailable' }, 502),
    }
  }
  let rows: unknown
  try { rows = await response.json() } catch { return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) } }
  if (!Array.isArray(rows)) return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
  return { ok: true, invite: (rows[0] as GiftInviteRow | undefined) ?? null }
}

async function fetchEntitlementForInvite(
  baseUrl: string,
  serviceKey: string,
  inviteId: string,
  fetcher: typeof fetch,
): Promise<{ ok: true; entitlement: GiftEntitlementRow | null } | { ok: false; response: Response }> {
  let response: Response
  try {
    response = await fetcher(
      `${baseUrl}/rest/v1/account_entitlements?select=${ENTITLEMENT_SELECT}&gift_invite_id=eq.${encodeURIComponent(inviteId)}&limit=1`,
      { headers: serviceHeaders(serviceKey), cache: 'no-store' },
    )
  } catch {
    return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
  }
  if (!response.ok) {
    const code = await errorCodeOf(response)
    return {
      ok: false,
      response: isMissingGiftSchema(code)
        ? json({ ok: false, error: 'migration_required' }, 503)
        : json({ ok: false, error: 'gift_store_unavailable' }, 502),
    }
  }
  try {
    const rows: unknown = await response.json()
    if (!Array.isArray(rows)) return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
    return { ok: true, entitlement: (rows[0] as GiftEntitlementRow | undefined) ?? null }
  } catch {
    return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
  }
}

export async function handleAdminGiftRequest(
  request: Request,
  env: GiftEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  try {
    if (request.method !== 'GET' && request.method !== 'POST' && request.method !== 'PATCH') {
      return json({ ok: false, error: 'method_not_allowed' }, 405)
    }

    // Strict admin gate on EVERY method: exact verified Supabase email only.
    const owner = await verifyGiftOwner(request, env, fetcher)
    if (!owner) return json({ ok: false, error: 'forbidden' }, 403)

    const baseUrl = supabaseBaseUrl(env)
    const serviceKey = serviceKeyOf(env)
    if (!baseUrl || !serviceKey) return json({ ok: false, error: 'admin_gift_not_configured' }, 503)
    const origin = publicOrigin(request, env)

    if (request.method === 'GET') return listInvites(baseUrl, serviceKey, origin, fetcher)
    if (request.method === 'POST') return createInvite(request, owner, baseUrl, serviceKey, origin, fetcher)
    return revokeInvite(request, baseUrl, serviceKey, origin, fetcher)
  } catch {
    return json({ ok: false, error: 'server_error' }, 500)
  }
}

async function listInvites(
  baseUrl: string,
  serviceKey: string,
  origin: string,
  fetcher: typeof fetch,
): Promise<Response> {
  let inviteResponse: Response
  try {
    inviteResponse = await fetcher(
      `${baseUrl}/rest/v1/gift_invites?select=${INVITE_SELECT}&order=created_at.desc&limit=500`,
      { headers: serviceHeaders(serviceKey), cache: 'no-store' },
    )
  } catch {
    return json({ ok: false, error: 'gift_store_unavailable' }, 502)
  }
  if (!inviteResponse.ok) {
    const code = await errorCodeOf(inviteResponse)
    return isMissingGiftSchema(code)
      ? json({ ok: false, error: 'migration_required' }, 503)
      : json({ ok: false, error: 'gift_store_unavailable' }, 502)
  }
  let invitesBody: unknown
  try { invitesBody = await inviteResponse.json() } catch { return json({ ok: false, error: 'gift_store_unavailable' }, 502) }
  if (!Array.isArray(invitesBody)) return json({ ok: false, error: 'gift_store_unavailable' }, 502)
  const invites = invitesBody as GiftInviteRow[]

  const entitlementResult = await fetchEntitlements(baseUrl, serviceKey, fetcher)
  if (!entitlementResult.ok) return entitlementResult.response
  const byInvite = new Map<string, GiftEntitlementRow>()
  for (const entitlement of entitlementResult.entitlements) {
    if (entitlement.gift_invite_id) byInvite.set(entitlement.gift_invite_id, entitlement)
  }

  const now = Date.now()
  return json({
    ok: true,
    serverTime: new Date(now).toISOString(),
    invites: invites.map((invite) => inviteDto(invite, byInvite.get(invite.id) ?? null, origin, now)),
  })
}

async function fetchEntitlements(
  baseUrl: string,
  serviceKey: string,
  fetcher: typeof fetch,
): Promise<{ ok: true; entitlements: GiftEntitlementRow[] } | { ok: false; response: Response }> {
  let response: Response
  try {
    response = await fetcher(
      `${baseUrl}/rest/v1/account_entitlements?select=${ENTITLEMENT_SELECT}&gift_invite_id=not.is.null&limit=1000`,
      { headers: serviceHeaders(serviceKey), cache: 'no-store' },
    )
  } catch {
    return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
  }
  if (!response.ok) {
    const code = await errorCodeOf(response)
    return {
      ok: false,
      response: isMissingGiftSchema(code)
        ? json({ ok: false, error: 'migration_required' }, 503)
        : json({ ok: false, error: 'gift_store_unavailable' }, 502),
    }
  }
  try {
    const body: unknown = await response.json()
    if (!Array.isArray(body)) return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
    return { ok: true, entitlements: body as GiftEntitlementRow[] }
  } catch {
    return { ok: false, response: json({ ok: false, error: 'gift_store_unavailable' }, 502) }
  }
}

async function createInvite(
  request: Request,
  owner: VerifiedIdentity,
  baseUrl: string,
  serviceKey: string,
  origin: string,
  fetcher: typeof fetch,
): Promise<Response> {
  const payload = await readJsonWithinLimit(request, ADMIN_GIFT_BODY_LIMIT)
  if (!isRecord(payload)) return json({ ok: false, error: 'invalid_request' }, 400)

  const duration = payload.duration_days
  if (!(duration === null || duration === 30 || duration === 365)) {
    return json({ ok: false, error: 'invalid_duration' }, 400)
  }
  const ttlRaw = payload.link_ttl_hours
  const ttl = ttlRaw === undefined || ttlRaw === null ? 24 : ttlRaw
  if (typeof ttl !== 'number' || !Number.isFinite(ttl) || ttl <= 0 || ttl > 720) {
    return json({ ok: false, error: 'invalid_link_ttl' }, 400)
  }
  let targetEmail: string | null = null
  if (payload.target_email !== undefined && payload.target_email !== null && payload.target_email !== '') {
    targetEmail = normalizedEmail(payload.target_email)
    if (!targetEmail) return json({ ok: false, error: 'invalid_target_email' }, 400)
  }
  if (payload.single_session !== undefined && typeof payload.single_session !== 'boolean') {
    return json({ ok: false, error: 'invalid_request' }, 400)
  }
  const singleSession = payload.single_session !== false

  const now = Date.now()
  const linkExpiresAt = new Date(now + ttl * 60 * 60 * 1000).toISOString()

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = randomBytes(24).toString('base64url')
    if (!GIFT_CODE_PATTERN.test(code)) continue
    let response: Response
    try {
      response = await fetcher(`${baseUrl}/rest/v1/gift_invites`, {
        method: 'POST',
        headers: serviceHeaders(serviceKey, {
          'content-type': 'application/json',
          prefer: 'return=representation',
        }),
        body: JSON.stringify({
          code,
          plan: 'pro',
          duration_days: duration,
          link_expires_at: linkExpiresAt,
          target_email: targetEmail,
          created_by_email: owner.email,
          single_session: singleSession,
        }),
        cache: 'no-store',
      })
    } catch {
      return json({ ok: false, error: 'gift_store_unavailable' }, 502)
    }
    if (!response.ok) {
      const errorCode = await errorCodeOf(response)
      if (errorCode === '23505') continue
      return isMissingGiftSchema(errorCode)
        ? json({ ok: false, error: 'migration_required' }, 503)
        : json({ ok: false, error: 'invite_create_failed' }, 502)
    }
    let rows: unknown
    try { rows = await response.json() } catch { return json({ ok: false, error: 'invite_create_failed' }, 502) }
    if (!Array.isArray(rows) || !rows[0]) return json({ ok: false, error: 'invite_create_failed' }, 502)
    const invite = rows[0] as GiftInviteRow
    const dto = inviteDto(invite, null, origin)
    return json({ ok: true, invite: dto, url: dto.activationUrl, activationUrl: dto.activationUrl }, 201)
  }
  return json({ ok: false, error: 'invite_create_failed' }, 500)
}

async function revokeInvite(
  request: Request,
  baseUrl: string,
  serviceKey: string,
  origin: string,
  fetcher: typeof fetch,
): Promise<Response> {
  const payload = await readJsonWithinLimit(request, ADMIN_GIFT_BODY_LIMIT)
  if (!isRecord(payload) || !isUuid(payload.id)) return json({ ok: false, error: 'invalid_invite_id' }, 400)
  const id = payload.id
  const nowIso = new Date().toISOString()

  const loaded = await fetchInvite(baseUrl, serviceKey, id, fetcher)
  if (!loaded.ok) return loaded.response
  if (!loaded.invite) return json({ ok: false, error: 'invite_not_found' }, 404)
  let invite = loaded.invite

  if (!invite.used_at) {
    if (invite.revoked_at) {
      const current = await fetchEntitlementForInvite(baseUrl, serviceKey, id, fetcher)
      if (!current.ok) return current.response
      return json({ ok: true, action: 'revoked_invite', alreadyRevoked: true, invite: inviteDto(invite, current.entitlement, origin) })
    }
    // Conditional update: if the recipient redeems at the same instant, only
    // one of (redeem / revoke) wins; this update then affects zero rows.
    let response: Response
    try {
      response = await fetcher(
        `${baseUrl}/rest/v1/gift_invites?id=eq.${encodeURIComponent(id)}&used_at=is.null&revoked_at=is.null`,
        {
          method: 'PATCH',
          headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', prefer: 'return=representation' }),
          body: JSON.stringify({ revoked_at: nowIso }),
          cache: 'no-store',
        },
      )
    } catch {
      return json({ ok: false, error: 'gift_store_unavailable' }, 502)
    }
    if (!response.ok) {
      const errorCode = await errorCodeOf(response)
      return isMissingGiftSchema(errorCode)
        ? json({ ok: false, error: 'migration_required' }, 503)
        : json({ ok: false, error: 'invite_revoke_failed' }, 502)
    }
    let rows: unknown
    try { rows = await response.json() } catch { return json({ ok: false, error: 'invite_revoke_failed' }, 502) }
    if (Array.isArray(rows) && rows[0]) {
      const updated = rows[0] as GiftInviteRow
      return json({ ok: true, action: 'revoked_invite', invite: inviteDto(updated, null, origin) })
    }
    // The invite changed underneath us (most likely just redeemed). Re-read.
    const reread = await fetchInvite(baseUrl, serviceKey, id, fetcher)
    if (!reread.ok) return reread.response
    if (!reread.invite) return json({ ok: false, error: 'invite_not_found' }, 404)
    invite = reread.invite
    if (!invite.used_at) {
      const current = await fetchEntitlementForInvite(baseUrl, serviceKey, id, fetcher)
      if (!current.ok) return current.response
      return json({ ok: true, action: 'revoked_invite', invite: inviteDto(invite, current.entitlement, origin) })
    }
  }

  // Used invite: revoke the gift-funded Pro access immediately by expiring
  // its entitlement. An active Paddle subscription (if any) still follows its
  // own paid period, so a paid customer is never cancelled by this action.
  let invitePatch: Response
  let entitlementPatch: Response
  try {
    ;[invitePatch, entitlementPatch] = await Promise.all([
      fetcher(`${baseUrl}/rest/v1/gift_invites?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', prefer: 'return=minimal' }),
        body: JSON.stringify({ revoked_at: invite.revoked_at ?? nowIso }),
        cache: 'no-store',
      }),
      fetcher(`${baseUrl}/rest/v1/account_entitlements?gift_invite_id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', prefer: 'return=representation' }),
        body: JSON.stringify({ expires_at: nowIso, updated_at: nowIso }),
        cache: 'no-store',
      }),
    ])
  } catch {
    return json({ ok: false, error: 'gift_store_unavailable' }, 502)
  }
  if (!invitePatch.ok) {
    const errorCode = await errorCodeOf(invitePatch)
    return isMissingGiftSchema(errorCode)
      ? json({ ok: false, error: 'migration_required' }, 503)
      : json({ ok: false, error: 'access_revoke_failed' }, 502)
  }
  if (!entitlementPatch.ok) {
    const errorCode = await errorCodeOf(entitlementPatch)
    return isMissingGiftSchema(errorCode)
      ? json({ ok: false, error: 'migration_required' }, 503)
      : json({ ok: false, error: 'access_revoke_failed' }, 502)
  }
  let patchedEntitlements: unknown = null
  try { patchedEntitlements = await entitlementPatch.json() } catch { /* empty body is acceptable */ }
  const entitlement = Array.isArray(patchedEntitlements)
    ? (patchedEntitlements[0] as GiftEntitlementRow | undefined) ?? null
    : null

  const finalInvite = await fetchInvite(baseUrl, serviceKey, id, fetcher)
  if (!finalInvite.ok) return finalInvite.response
  let finalEntitlement = entitlement
  if (!finalEntitlement) {
    const current = await fetchEntitlementForInvite(baseUrl, serviceKey, id, fetcher)
    if (!current.ok) return current.response
    finalEntitlement = current.entitlement
  }
  return json({
    ok: true,
    action: 'revoked_access',
    invite: inviteDto(finalInvite.invite ?? invite, finalEntitlement, origin),
  })
}
