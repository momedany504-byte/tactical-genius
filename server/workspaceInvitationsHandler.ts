interface Environment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  APP_ORIGIN?: string
  VERCEL_URL?: string
}
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})
const hashToken = async (token: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function handle(request: Request, env: Environment, fetcher: Fetcher): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const requestOrigin = request.headers.get('origin')
  if (requestOrigin) {
    try {
      const expectedOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : new URL(request.url).origin
      if (requestOrigin !== expectedOrigin) return json({ error: 'origin_not_allowed' }, 403)
    } catch { return json({ error: 'origin_not_allowed' }, 403) }
  }
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: 'authentication_required' }, 401)
  if (Number(request.headers.get('content-length')) > 8192) return json({ error: 'request_too_large' }, 413)
  let body: Record<string, unknown>
  try {
    // Bound streamed input as well as Content-Length (which is untrusted).
    const reader = request.body?.getReader()
    if (!reader) return json({ error: 'invalid_request' }, 400)
    let bytes = 0
    const chunks: Uint8Array[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > 8192) { await reader.cancel(); return json({ error: 'request_too_large' }, 413) }
      chunks.push(value)
    }
    const bodyBytes = new Uint8Array(bytes)
    let offset = 0
    for (const chunk of chunks) { bodyBytes.set(chunk, offset); offset += chunk.byteLength }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bodyBytes))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'invalid_request' }, 400)
    body = parsed as Record<string, unknown>
  } catch { return json({ error: 'invalid_request' }, 400) }
  const base = env.SUPABASE_URL.replace(/\/$/, '')
  const userHeaders = { apikey: env.SUPABASE_ANON_KEY, authorization, 'content-type': 'application/json' }
  const rpc = (name: string, args: unknown) => fetcher(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: userHeaders,
    body: JSON.stringify(args), signal: AbortSignal.timeout(15000),
  })
  const identityResponse = await fetcher(`${base}/auth/v1/user`, { headers: userHeaders, signal: AbortSignal.timeout(15000) })
  if (!identityResponse.ok) return json({ error: 'authentication_required' }, 401)
  const identity = await identityResponse.json() as { id?: unknown; email?: unknown; email_confirmed_at?: unknown }
  if (typeof identity.id !== 'string' || typeof identity.email !== 'string') return json({ error: 'authentication_required' }, 401)

  if (body.action === 'accept') {
    if (typeof body.invitationId !== 'string' || !uuid.test(body.invitationId) || typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) return json({ error: 'invalid_request' }, 400)
    if (!identity.email_confirmed_at) return json({ error: 'email_not_confirmed' }, 403)
    // Atomic, authenticated DB transaction checks the current confirmed email,
    // token hash, invited email, expiry and cancellation before creating membership.
    const result = await rpc('tg_accept_workspace_invitation', { invitation_id: body.invitationId, invitation_hash: await hashToken(body.token) })
    if (!result.ok) return json({ error: 'invitation_unavailable' }, result.status >= 500 ? 502 : 403)
    const workspaceId: unknown = await result.json()
    if (typeof workspaceId !== 'string' || !uuid.test(workspaceId)) return json({ error: 'membership_activation_failed' }, 502)
    return json({ workspaceId })
  }
  if (body.action === 'cancel') {
    if (typeof body.invitationId !== 'string' || !uuid.test(body.invitationId)) return json({ error: 'invalid_request' }, 400)
    const result = await rpc('tg_cancel_workspace_invitation', { invitation_id: body.invitationId })
    if (!result.ok) return json({ error: 'not_authorized' }, result.status >= 500 ? 502 : 403)
    if (await result.json() !== true) return json({ error: 'invitation_unavailable' }, 409)
    return json({ cancelled: true })
  }
  if (body.action !== 'invite' || typeof body.organizationId !== 'string' || !uuid.test(body.organizationId)
      || typeof body.email !== 'string' || !['coach', 'analyst'].includes(String(body.role))) return json({ error: 'invalid_request' }, 400)
  const email = body.email.trim().toLowerCase()
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email === identity.email.toLowerCase()) return json({ error: 'invalid_invitation_email' }, 400)
  // Check manager access before creating a shareable invitation.
  const permission = await rpc('tg_is_team_org', { target_organization: body.organizationId })
  if (!permission.ok || await permission.json() !== true) return json({ error: 'not_authorized' }, 403)
  let origin: URL
  try { origin = new URL(env.APP_ORIGIN || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : '')) }
  catch { return json({ error: 'invitation_service_not_configured' }, 503) }
  if (origin.protocol !== 'https:') return json({ error: 'invitation_service_not_configured' }, 503)

  const tokenBytes = crypto.getRandomValues(new Uint8Array(32))
  const token = [...tokenBytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const tokenHash = await hashToken(token)
  // This RPC repeats authorization inside the transaction, and never exposes
  // the token hash to other clients. Duplicate outstanding invites are rejected.
  const created = await rpc('tg_create_workspace_invitation', {
    target_organization: body.organizationId, invited_email: email, invited_role: body.role, invitation_hash: tokenHash,
  })
  if (!created.ok) {
    if (created.status === 409) return json({ error: 'invitation_exists' }, 409)
    return json({ error: 'invitation_create_failed' }, created.status === 401 || created.status === 403 ? 403 : 502)
  }
  const invitation = await created.json() as { id?: unknown; workspaceName?: unknown }
  if (typeof invitation.id !== 'string' || !uuid.test(invitation.id)) return json({ error: 'invitation_create_failed' }, 502)
  const redirect = new URL('/workspace', origin)
  redirect.search = new URLSearchParams({ invite: `${invitation.id}.${token}` }).toString()
  const ready = await rpc('tg_mark_workspace_invitation_link_ready', { invitation_id: invitation.id, invitation_hash: tokenHash })
  if (!ready.ok || await ready.json() !== true) {
    await rpc('tg_cancel_workspace_invitation', { invitation_id: invitation.id }).catch(() => undefined)
    return json({ error: 'invitation_link_failed' }, 502)
  }
  return json({ inviteUrl: redirect.href })
}

export async function handleWorkspaceInvitationRequest(request: Request, env: Environment, fetcher: Fetcher = fetch): Promise<Response> {
  try { return await handle(request, env, fetcher) }
  catch { return json({ error: 'invitation_service_unavailable' }, 502) }
}
