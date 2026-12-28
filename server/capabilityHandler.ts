/**
 * Server-verified capability check used by the UI to unlock Pro features,
 * Cloud Sync and Share Links. Paid plans come from `account_entitlements` via
 * the service-role key. Always fails closed.
 */
import { adminPriorityEmails, verifyBearerIdentity } from './adminAuth.js'
import type { AdminAuthEnvironment } from './adminAuth.js'
import { capabilityResponse, deriveEntitlementSnapshot, readAccountEntitlement } from './accountEntitlements.js'

export interface CapabilityEnvironment extends AdminAuthEnvironment {
  SUPABASE_SERVICE_ROLE_KEY?: string
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

export async function handleCapabilityRequest(
  request: Request,
  env: CapabilityEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const authorization = request.headers.get('authorization')
  const identity = await verifyBearerIdentity(authorization, env, fetcher)
  if (!identity.ok) {
    return json(capabilityResponse(deriveEntitlementSnapshot(null)))
  }
  const isAdmin = Boolean(identity.identity.email) && adminPriorityEmails(env).has(identity.identity.email)
  const lookup = await readAccountEntitlement(env, identity.identity.userId, fetcher)
  const snapshot = deriveEntitlementSnapshot(lookup.row, {
    userId: identity.identity.userId,
    isAdmin,
    sessionId: identity.identity.sessionId,
  })
  return json({ ...capabilityResponse(snapshot), entitlementsAvailable: lookup.ok })
}
