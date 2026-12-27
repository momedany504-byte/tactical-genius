/**
 * Lightweight server-verified capability check used by the UI to unlock
 * admin-only sync and Pro previews. Always fails closed.
 */
import { isVerifiedAdmin } from './adminAuth.js'
import type { AdminAuthEnvironment } from './adminAuth.js'

export type CapabilityEnvironment = AdminAuthEnvironment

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
  const isAdmin = await isVerifiedAdmin(request.headers.get('authorization'), env, fetcher)
  return json({ isAdmin })
}
