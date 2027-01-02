import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { runNodeApi } from '../server/vercelRequest.js'
import {
  json,
  readJsonWithinLimit,
  serviceHeaders,
  serviceKeyOf,
  supabaseBaseUrl,
} from '../server/giftShared.js'

const BODY_LIMIT = 4_096
const CODE_PATTERN = /^[A-Za-z0-9_-]{20,128}$/

function adminSecret(): string | null {
  return process.env.ADMIN_GIFT_SECRET?.trim() || null
}

function isAdminAuthorized(webRequest: Request): boolean {
  const secret = adminSecret()
  if (!secret) return false
  const provided = webRequest.headers.get('x-admin-secret')
  if (!provided) return false
  const providedBytes = Buffer.from(provided, 'utf8')
  const secretBytes = Buffer.from(secret, 'utf8')
  // Constant-time comparison; reject mismatched lengths without throwing.
  if (providedBytes.length !== secretBytes.length) return false
  return timingSafeEqual(providedBytes, secretBytes)
}

function codeFrom(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  return CODE_PATTERN.test(code) ? code : null
}

function statusOf(row: { used_at?: unknown; revoked_at?: unknown; expires_at?: unknown }): string {
  const now = new Date()
  if (row.revoked_at) return 'revoked'
  if (row.used_at) {
    if (row.expires_at && new Date(String(row.expires_at)) <= now) return 'expired'
    return 'active'
  }
  return 'unused'
}

export default async function adminGiftCodes(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  await runNodeApi(request, response, async (webRequest) => {
    if (webRequest.method !== 'GET' && webRequest.method !== 'POST' && webRequest.method !== 'PATCH') {
      return json({ ok: false, error: 'method_not_allowed' }, 405)
    }

    if (!isAdminAuthorized(webRequest)) {
      const secret = adminSecret()
      if (!secret) return json({ ok: false, error: 'admin_not_configured' }, 503)
      return json({ ok: false, error: 'unauthorized' }, 401)
    }

    const baseUrl = supabaseBaseUrl({ SUPABASE_URL: process.env.SUPABASE_URL })
    const serviceKey = serviceKeyOf({ SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY })
    if (!baseUrl || !serviceKey) return json({ ok: false, error: 'admin_not_configured' }, 503)

    // -------- GET: list all codes --------
    if (webRequest.method === 'GET') {
      let res: Response
      try {
        res = await fetch(
          `${baseUrl}/rest/v1/gift_codes?select=code,label,duration_days,used_at,expires_at,revoked_at,created_at&order=created_at.desc`,
          { headers: serviceHeaders(serviceKey), cache: 'no-store' },
        )
      } catch {
        return json({ ok: false, error: 'admin_unavailable' }, 502)
      }
      if (!res.ok) return json({ ok: false, error: 'admin_unavailable' }, 502)
      let body: unknown
      try { body = await res.json() } catch { body = [] }
      if (!Array.isArray(body)) body = []
      const codes = (body as Array<{ code: string; label?: string | null; duration_days?: number | null; used_at?: string | null; expires_at?: string | null; revoked_at?: string | null; created_at: string }>).map((row) => ({
        ...row,
        status: statusOf(row),
      }))
      return json({ ok: true, codes })
    }

    // -------- POST: create a new code --------
    if (webRequest.method === 'POST') {
      const payload = await readJsonWithinLimit(webRequest, BODY_LIMIT)
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return json({ ok: false, error: 'invalid_request' }, 400)
      }
      const record = payload as { label?: string; duration_days?: unknown }
      const label = typeof record.label === 'string' ? record.label.trim() : ''
      const durationDays = record.duration_days
      if (!(durationDays === null || durationDays === undefined || typeof durationDays === 'number')) {
        return json({ ok: false, error: 'invalid_duration' }, 400)
      }
      if (typeof durationDays === 'number' && (!Number.isFinite(durationDays) || durationDays <= 0 || !Number.isInteger(durationDays))) {
        return json({ ok: false, error: 'invalid_duration' }, 400)
      }

      let code: string | null = null
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = randomBytes(24).toString('base64url')
        if (!CODE_PATTERN.test(candidate)) continue
        code = candidate
        break
      }
      if (!code) return json({ ok: false, error: 'admin_unavailable' }, 500)

      let res: Response
      try {
        res = await fetch(`${baseUrl}/rest/v1/gift_codes`, {
          method: 'POST',
          headers: serviceHeaders(serviceKey, {
            'content-type': 'application/json',
            prefer: 'return=representation',
          }),
          body: JSON.stringify({
            code,
            tier: 'unlimited_ai',
            label: label || null,
            duration_days: durationDays === null || durationDays === undefined ? null : durationDays,
          }),
          cache: 'no-store',
        })
      } catch {
        return json({ ok: false, error: 'admin_unavailable' }, 502)
      }
      if (!res.ok) return json({ ok: false, error: 'admin_unavailable' }, 502)
      let inserted: unknown
      try { inserted = await res.json() } catch { inserted = null }
      const row = Array.isArray(inserted) ? inserted[0] : inserted
      if (!row || typeof row !== 'object' || Array.isArray(row) || typeof (row as { code?: unknown }).code !== 'string') {
        return json({ ok: false, error: 'admin_unavailable' }, 502)
      }
      const codeRow = row as { code: string; label?: string | null; duration_days?: number | null }
      return json({
        ok: true,
        code: codeRow.code,
        label: codeRow.label ?? null,
        duration_days: codeRow.duration_days ?? null,
        status: 'unused',
      }, 201)
    }

    // -------- PATCH: revoke a code --------
    const payload = await readJsonWithinLimit(webRequest, BODY_LIMIT)
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return json({ ok: false, error: 'invalid_request' }, 400)
    }
    const record = payload as { code?: unknown }
    const code = codeFrom(record.code)
    if (!code) return json({ ok: false, error: 'invalid_code' }, 400)

    let res: Response
    try {
      res = await fetch(
        `${baseUrl}/rest/v1/gift_codes?code=eq.${encodeURIComponent(code)}&revoked_at=is.null`,
        {
          method: 'PATCH',
          headers: serviceHeaders(serviceKey, {
            'content-type': 'application/json',
            prefer: 'return=representation',
          }),
          body: JSON.stringify({ revoked_at: new Date().toISOString() }),
          cache: 'no-store',
        },
      )
    } catch {
      return json({ ok: false, error: 'admin_unavailable' }, 502)
    }
    if (!res.ok) return json({ ok: false, error: 'admin_unavailable' }, 502)
    let body: unknown
    try { body = await res.json() } catch { body = [] }
    const rows = Array.isArray(body) ? body : []
    if (rows.length === 0) {
      // Check if the code exists at all.
      let checkRes: Response
      try {
        checkRes = await fetch(
          `${baseUrl}/rest/v1/gift_codes?select=code,revoked_at&code=eq.${encodeURIComponent(code)}`,
          { headers: serviceHeaders(serviceKey), cache: 'no-store' },
        )
      } catch {
        return json({ ok: false, error: 'admin_unavailable' }, 502)
      }
      if (!checkRes.ok) return json({ ok: false, error: 'admin_unavailable' }, 502)
      let checkBody: unknown
      try { checkBody = await checkRes.json() } catch { checkBody = [] }
      if (!Array.isArray(checkBody) || checkBody.length === 0) {
        return json({ ok: false, error: 'gift_not_found' }, 404)
      }
      const existing = checkBody[0] as { revoked_at?: string | null }
      if (existing.revoked_at) {
        return json({ ok: false, error: 'gift_revoked' }, 409)
      }
      return json({ ok: false, error: 'gift_unavailable' }, 409)
    }
    return json({ ok: true, code, action: 'revoked' })
  })
}
