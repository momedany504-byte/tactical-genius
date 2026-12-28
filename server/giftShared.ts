/**
 * Shared server-only helpers for the one-time gift invites. No `@/` aliases
 * and only `.js` relative imports so Vercel Node ESM can load every reachable
 * file without `ERR_MODULE_NOT_FOUND`.
 */

export interface GiftEnvironment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  APP_ORIGIN?: string
}

/** The only account allowed to manage gift invites. Never an env allowlist. */
export const GIFT_OWNER_EMAIL = 'momedany504@gmail.com'

/** 32 URL-safe characters are generated; keep a defensive lower bound. */
export const GIFT_CODE_PATTERN = /^[A-Za-z0-9_-]{20,128}$/

export const GIFT_DURATION_DAYS = [30, 365, null] as const
export type GiftDurationDays = (typeof GIFT_DURATION_DAYS)[number]

export type GiftStatus = 'active' | 'used' | 'expired' | 'revoked'

export interface GiftInviteRow {
  id: string
  code: string
  plan: string
  duration_days: number | null
  link_expires_at: string
  target_email: string | null
  created_by_email: string
  used_by_user_id: string | null
  used_by_email: string | null
  used_at: string | null
  revoked_at: string | null
  single_session: boolean
  created_at: string
}

export interface GiftEntitlementRow {
  user_id: string
  email?: string | null
  gift_invite_id: string | null
  plan: string | null
  source: string | null
  expires_at: string | null
  current_period_end: string | null
  subscription_status: string | null
  active_session_id: string | null
  single_session: boolean | null
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

export function serviceHeaders(serviceKey: string, extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, ...extra }
}

export function supabaseBaseUrl(env: GiftEnvironment): string | null {
  const url = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  return url || null
}

export function serviceKeyOf(env: GiftEnvironment): string | null {
  return env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null
}

export async function readJsonWithinLimit(request: Request, limit: number): Promise<unknown | null> {
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > limit) return null
  if (!request.body) return null
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) { await reader.cancel(); return null }
      chunks.push(value)
    }
  } catch {
    return null
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  try { return JSON.parse(new TextDecoder().decode(bytes)) as unknown } catch { return null }
}

/** PostgREST error codes that mean the gift migration has not been applied. */
export function isMissingGiftSchema(code: string): boolean {
  return code === '42P01' || code === '42703' || code === 'PGRST204' || code === 'PGRST205'
    || code === '42883' || code === 'PGRST202'
}

export async function errorCodeOf(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    return isRecord(body) && typeof body.code === 'string' ? body.code : ''
  } catch {
    return ''
  }
}

export function giftInviteStatus(invite: Pick<GiftInviteRow, 'revoked_at' | 'used_at' | 'link_expires_at'>, now = Date.now()): GiftStatus {
  if (invite.revoked_at) return 'revoked'
  if (invite.used_at) return 'used'
  const expires = Date.parse(invite.link_expires_at)
  return !Number.isFinite(expires) || expires <= now ? 'expired' : 'active'
}

export function normalizedEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email && email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

export function publicOrigin(request: Request, env: GiftEnvironment): string {
  const configured = env.APP_ORIGIN?.trim()
  if (configured) {
    try { return new URL(configured).origin } catch { /* use the request origin below */ }
  }
  try { return new URL(request.url).origin } catch { return '' }
}

export function activationUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}/activate-account?gift=${encodeURIComponent(code)}`
}
