/**
 * Public gift endpoints:
 *   GET  /api/gift          validate a gift code server-side (load + submission)
 *   POST /api/gift          redeem the code for the verified Supabase user
 *   POST /api/gift/session  register the newest session for single-session gifts
 *
 * Only the service-role key can reach the gift tables (RLS denies everyone
 * else). The caller's identity is always verified from their Supabase Auth
 * bearer token; the email is read from auth.users inside the redemption RPC.
 */
import { verifyBearerIdentity } from './adminAuth.js'
import {
  GIFT_CODE_PATTERN,
  errorCodeOf,
  giftInviteStatus,
  isMissingGiftSchema,
  isRecord,
  json,
  readJsonWithinLimit,
  serviceHeaders,
  serviceKeyOf,
  supabaseBaseUrl,
} from './giftShared.js'
import type { GiftEnvironment, GiftInviteRow } from './giftShared.js'

export const GIFT_BODY_LIMIT = 4_096

const VALIDATE_SELECT = 'id,code,plan,duration_days,link_expires_at,target_email,used_at,revoked_at,single_session,created_at'

function reasonResponse(reason: string): Response {
  const errors: Record<string, { status: number; error: string }> = {
    invalid_request: { status: 400, error: 'invalid_request' },
    invalid_code: { status: 400, error: 'invalid_code' },
    user_not_found: { status: 401, error: 'sign_in_required' },
    email_not_confirmed: { status: 403, error: 'email_not_confirmed' },
    email_mismatch: { status: 403, error: 'email_mismatch' },
    gift_not_found: { status: 404, error: 'gift_not_found' },
    gift_used: { status: 409, error: 'gift_used' },
    gift_revoked: { status: 410, error: 'gift_revoked' },
    gift_expired: { status: 410, error: 'gift_expired' },
    gift_unavailable: { status: 409, error: 'gift_unavailable' },
  }
  const mapped = errors[reason] ?? { status: 409, error: 'gift_unavailable' }
  return json({ ok: false, error: mapped.error, reason }, mapped.status)
}

function codeFrom(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  return GIFT_CODE_PATTERN.test(code) ? code : null
}

/** GET /api/gift?code=... — never returns invite/usage PII beyond the lock. */
export async function handleGiftValidateRequest(
  request: Request,
  env: GiftEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  try {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405)
    const code = codeFrom(new URL(request.url).searchParams.get('code'))
    if (!code) return json({ ok: false, error: 'invalid_code' }, 400)

    const baseUrl = supabaseBaseUrl(env)
    const serviceKey = serviceKeyOf(env)
    if (!baseUrl || !serviceKey) return json({ ok: false, error: 'gift_not_configured' }, 503)

    let response: Response
    try {
      response = await fetcher(
        `${baseUrl}/rest/v1/gift_invites?select=${VALIDATE_SELECT}&code=eq.${encodeURIComponent(code)}&limit=1`,
        { headers: serviceHeaders(serviceKey), cache: 'no-store' },
      )
    } catch {
      return json({ ok: false, error: 'gift_unavailable' }, 502)
    }
    if (!response.ok) {
      const errorCode = await errorCodeOf(response)
      return isMissingGiftSchema(errorCode)
        ? json({ ok: false, error: 'gift_not_configured' }, 503)
        : json({ ok: false, error: 'gift_unavailable' }, 502)
    }
    let rows: unknown
    try { rows = await response.json() } catch { return json({ ok: false, error: 'gift_unavailable' }, 502) }
    if (!Array.isArray(rows)) return json({ ok: false, error: 'gift_unavailable' }, 502)
    const invite = rows[0] as GiftInviteRow | undefined
    if (!invite) return json({ ok: false, error: 'gift_not_found' }, 404)

    const status = giftInviteStatus(invite)
    if (status === 'revoked') return json({ ok: false, error: 'gift_revoked' }, 410)
    if (status === 'used') return json({ ok: false, error: 'gift_used' }, 409)
    if (status === 'expired') return json({ ok: false, error: 'gift_expired' }, 410)

    return json({
      ok: true,
      valid: true,
      plan: 'pro',
      durationDays: invite.duration_days,
      lifetime: invite.duration_days === null,
      linkExpiresAt: invite.link_expires_at,
      targetEmail: invite.target_email,
      singleSession: invite.single_session === true,
    })
  } catch {
    return json({ ok: false, error: 'server_error' }, 500)
  }
}

/** POST /api/gift — authenticated, atomic redemption through a service-role RPC. */
export async function handleGiftClaimRequest(
  request: Request,
  env: GiftEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  try {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)
    const baseUrl = supabaseBaseUrl(env)
    const serviceKey = serviceKeyOf(env)
    if (!baseUrl || !serviceKey || !env.SUPABASE_ANON_KEY?.trim()) {
      return json({ ok: false, error: 'gift_not_configured' }, 503)
    }

    const payload = await readJsonWithinLimit(request, GIFT_BODY_LIMIT)
    const code = isRecord(payload) ? codeFrom(payload.code) : null
    if (!code) return json({ ok: false, error: 'invalid_code' }, 400)

    const identity = await verifyBearerIdentity(
      request.headers.get('authorization'),
      { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY },
      fetcher,
    )
    if (!identity.ok) {
      if (identity.reason === 'not_configured') return json({ ok: false, error: 'gift_not_configured' }, 503)
      if (identity.reason === 'unavailable') return json({ ok: false, error: 'authentication_unavailable' }, 502)
      return json({ ok: false, error: 'sign_in_required' }, 401)
    }

    let response: Response
    try {
      response = await fetcher(`${baseUrl}/rest/v1/rpc/tg_redeem_gift_invite`, {
        method: 'POST',
        headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', accept: 'application/json' }),
        body: JSON.stringify({
          p_code: code,
          p_user_id: identity.identity.userId,
          p_session_id: identity.identity.sessionId,
        }),
        cache: 'no-store',
      })
    } catch {
      return json({ ok: false, error: 'gift_unavailable' }, 502)
    }
    if (!response.ok) {
      const errorCode = await errorCodeOf(response)
      return isMissingGiftSchema(errorCode)
        ? json({ ok: false, error: 'gift_not_configured' }, 503)
        : json({ ok: false, error: 'gift_claim_failed' }, 502)
    }
    let result: unknown
    try { result = await response.json() } catch { return json({ ok: false, error: 'gift_claim_failed' }, 502) }
    if (!isRecord(result)) return json({ ok: false, error: 'gift_claim_failed' }, 502)
    if (result.ok !== true) return reasonResponse(typeof result.reason === 'string' ? result.reason : 'gift_unavailable')

    return json({
      ok: true,
      redeemed: true,
      alreadyClaimed: result.already_claimed === true,
      plan: 'pro',
      source: typeof result.source === 'string' ? result.source : 'gift',
      durationDays: typeof result.duration_days === 'number' || result.duration_days === null ? result.duration_days : null,
      expiresAt: typeof result.expires_at === 'string' ? result.expires_at : null,
      lifetime: result.lifetime === true || result.expires_at === null,
    }, 200)
  } catch {
    return json({ ok: false, error: 'server_error' }, 500)
  }
}

/**
 * POST /api/gift/session — moves the single-session marker to the newest
 * verified Supabase session for an active gift entitlement. Older tokens are
 * then rejected by /api/capabilities, /api/analyze, share creation and RLS.
 */
export async function handleGiftSessionRequest(
  request: Request,
  env: GiftEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  try {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)
    const baseUrl = supabaseBaseUrl(env)
    const serviceKey = serviceKeyOf(env)
    if (!baseUrl || !serviceKey || !env.SUPABASE_ANON_KEY?.trim()) {
      return json({ ok: false, error: 'gift_not_configured' }, 503)
    }
    const identity = await verifyBearerIdentity(
      request.headers.get('authorization'),
      { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY },
      fetcher,
    )
    if (!identity.ok) {
      if (identity.reason === 'not_configured') return json({ ok: false, error: 'gift_not_configured' }, 503)
      if (identity.reason === 'unavailable') return json({ ok: false, error: 'authentication_unavailable' }, 502)
      return json({ ok: false, error: 'sign_in_required' }, 401)
    }
    const sessionId = identity.identity.sessionId
    if (!sessionId) return json({ ok: false, error: 'session_claim_missing' }, 400)

    let response: Response
    try {
      response = await fetcher(`${baseUrl}/rest/v1/rpc/tg_register_gift_session`, {
        method: 'POST',
        headers: serviceHeaders(serviceKey, { 'content-type': 'application/json', accept: 'application/json' }),
        body: JSON.stringify({ p_user_id: identity.identity.userId, p_session_id: sessionId }),
        cache: 'no-store',
      })
    } catch {
      return json({ ok: false, error: 'gift_unavailable' }, 502)
    }
    if (!response.ok) {
      const errorCode = await errorCodeOf(response)
      return isMissingGiftSchema(errorCode)
        ? json({ ok: false, error: 'gift_not_configured' }, 503)
        : json({ ok: false, error: 'gift_unavailable' }, 502)
    }
    let result: unknown
    try { result = await response.json() } catch { return json({ ok: false, error: 'gift_unavailable' }, 502) }
    if (!isRecord(result) || result.ok !== true) return json({ ok: false, error: 'gift_unavailable' }, 502)
    return json({
      ok: true,
      registered: result.registered === true,
      ...(typeof result.reason === 'string' ? { reason: result.reason } : {}),
      ...(result.previous_session_replaced === true ? { previousSessionReplaced: true } : {}),
    })
  } catch {
    return json({ ok: false, error: 'server_error' }, 500)
  }
}
