/**
 * Server-only verification of Supabase sessions and the admin allowlist.
 * Client flags, email addresses and VITE_* variables are never trusted here.
 */
export interface AdminAuthEnvironment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  ADMIN_PRIORITY_EMAILS?: string
}

export interface VerifiedIdentity {
  userId: string
  email: string
  /** Supabase Auth `session_id` claim of the verified access token, when present. */
  sessionId: string | null
}

export type IdentityCheck =
  | { ok: true; identity: VerifiedIdentity }
  | { ok: false; reason: 'missing' | 'unauthorized' | 'unavailable' | 'not_configured' }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** Reads the Supabase `session_id` claim from an already-verified access token. */
export function sessionIdFromAccessToken(authorization: string | null): string | null {
  if (!authorization) return null
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim())
  const token = match?.[1]
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 3 || !parts[1]) return null
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return isRecord(payload) && typeof payload.session_id === 'string' && payload.session_id.trim()
      ? payload.session_id.trim()
      : null
  } catch {
    return null
  }
}

/** Verified product owner fallback so the owner keeps admin + Pro sync without an env var. */
export const OWNER_ADMIN_EMAIL = 'momedany504@gmail.com'

/** Owner email plus the comma-separated, case-insensitive env allowlist. */
export function adminPriorityEmails(env: Pick<AdminAuthEnvironment, 'ADMIN_PRIORITY_EMAILS'>): Set<string> {
  return new Set([
    OWNER_ADMIN_EMAIL,
    ...(env.ADMIN_PRIORITY_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  ])
}

/** Verifies a bearer token against Supabase's own `/auth/v1/user` endpoint. */
export async function verifyBearerIdentity(
  authorization: string | null,
  env: AdminAuthEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<IdentityCheck> {
  if (!authorization || !/^Bearer\s+\S+/i.test(authorization)) return { ok: false, reason: 'missing' }
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/$/, '')
  const anonKey = env.SUPABASE_ANON_KEY?.trim()
  if (!baseUrl || !anonKey) return { ok: false, reason: 'not_configured' }
  let response: Response
  try {
    response = await fetcher(`${baseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, authorization },
      cache: 'no-store',
    })
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
  if (!response.ok) return { ok: false, reason: 'unauthorized' }
  let identity: unknown
  try {
    identity = await response.json()
  } catch {
    return { ok: false, reason: 'unauthorized' }
  }
  if (!isRecord(identity) || typeof identity.id !== 'string' || !identity.id.trim()) {
    return { ok: false, reason: 'unauthorized' }
  }
  const email = typeof identity.email === 'string' ? identity.email.trim().toLowerCase() : ''
  return {
    ok: true,
    identity: { userId: identity.id.trim(), email, sessionId: sessionIdFromAccessToken(authorization) },
  }
}

/** Server-verified admin status for a bearer token. Always fails closed. */
export async function isVerifiedAdmin(
  authorization: string | null,
  env: AdminAuthEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const emails = adminPriorityEmails(env)
  if (!emails.size) return false
  const result = await verifyBearerIdentity(authorization, env, fetcher)
  return result.ok && Boolean(result.identity.email) && emails.has(result.identity.email)
}
