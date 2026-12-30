import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { runNodeApi } from '../server/vercelRequest.js'
import {
  errorCodeOf,
  isMissingGiftSchema,
  isRecord,
  json,
  readJsonWithinLimit,
  serviceHeaders,
  serviceKeyOf,
  supabaseBaseUrl,
} from '../server/giftShared.js'

const BODY_LIMIT = 4_096

function codeFrom(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  return /^[A-Za-z0-9_-]{20,128}$/.test(code) ? code : null
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Maps RPC reason codes to HTTP statuses. Unknown reasons never leak internals. */
const REASON_STATUS: Record<string, number> = {
  invalid_request: 400,
  gift_not_found: 404,
  gift_used: 409,
  gift_unavailable: 409,
}

const KNOWN_REASONS = new Set(Object.keys(REASON_STATUS))

function safeReason(value: unknown): string {
  return typeof value === 'string' && KNOWN_REASONS.has(value) ? value : 'gift_redeem_failed'
}

export default async function redeemGift(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  await runNodeApi(request, response, async (webRequest) => {
    if (webRequest.method !== 'POST') {
      return json({ ok: false, error: 'method_not_allowed' }, 405)
    }

    const baseUrl = supabaseBaseUrl({ SUPABASE_URL: process.env.SUPABASE_URL })
    const serviceKey = serviceKeyOf({ SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY })
    if (!baseUrl || !serviceKey) {
      return json({ ok: false, error: 'gift_not_configured' }, 503)
    }

    const payload = await readJsonWithinLimit(webRequest, BODY_LIMIT)
    const code = isRecord(payload) ? codeFrom(payload.code) : null
    if (!code) return json({ ok: false, error: 'invalid_code' }, 400)

    // Single-use VIP token: random, server-generated, SHA-256 hash stored
    // against the gift code. The plain token is returned to the client to
    // store locally and present on /api/analyze.
    const token = randomBytes(32).toString('hex')
    const hashed = tokenHash(token)

    let rpcResponse: Response
    try {
      rpcResponse = await fetch(`${baseUrl}/rest/v1/rpc/tg_redeem_gift_code`, {
        method: 'POST',
        headers: serviceHeaders(serviceKey, {
          'content-type': 'application/json',
          accept: 'application/json',
          prefer: 'return=representation',
        }),
        body: JSON.stringify({ p_code: code, p_token_hash: hashed }),
        cache: 'no-store',
      })
    } catch {
      return json({ ok: false, error: 'gift_unavailable' }, 502)
    }
    if (!rpcResponse.ok) {
      // PostgREST errors (schema not applied, function missing, etc.)
      const errCode = await errorCodeOf(rpcResponse)
      if (isMissingGiftSchema(errCode)) {
        return json({ ok: false, error: 'gift_not_configured' }, 503)
      }
      return json({ ok: false, error: 'gift_unavailable' }, 502)
    }
    let result: unknown
    try { result = await rpcResponse.json() } catch { return json({ ok: false, error: 'gift_redeem_failed' }, 502) }
    if (!isRecord(result) || result.ok !== true) {
      // The RPC answers 200 with { ok:false, reason } for every business
      // outcome (not found, already used, …). Surface the real reason instead
      // of collapsing everything into a generic failure.
      const reason = safeReason(isRecord(result) ? result.reason : null)
      return json({ ok: false, error: reason }, REASON_STATUS[reason] ?? 502)
    }

    return json({ ok: true, token }, 200)
  })
}
