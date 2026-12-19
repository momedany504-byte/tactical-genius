import { describe, expect, it, vi } from 'vitest'
import { handleWorkspaceInvitationRequest } from '../../../../server/workspaceInvitationsHandler'

const env = { SUPABASE_URL: 'https://supa.test', SUPABASE_ANON_KEY: 'anon', APP_ORIGIN: 'https://app.test' }
const ids = { organization: '11111111-1111-4111-8111-111111111111', invitation: '22222222-2222-4222-8222-222222222222', memberWorkspace: '33333333-3333-4333-8333-333333333333' }
const request = (body: unknown) => new Request('https://app.test/api/workspace-invitations', {
  method: 'POST', headers: { authorization: 'Bearer user-token', 'content-type': 'application/json' }, body: JSON.stringify(body),
})
const identity = (email = 'owner@example.test', confirmed = true) => new Response(JSON.stringify({ id: 'user-owner', email, email_confirmed_at: confirmed ? '2026-01-01T00:00:00Z' : null }), { status: 200 })
const allowed = () => new Response('true', { status: 200 })
const created = () => new Response(JSON.stringify({ id: ids.invitation, workspaceName: 'Northside' }), { status: 200 })
const rpcBody = (call: number, fetcher: ReturnType<typeof vi.fn>) => JSON.parse(String(fetcher.mock.calls[call]?.[1]?.body))
const sha256 = async (value: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map((byte) => byte.toString(16).padStart(2, '0')).join('')

describe('workspace invitation server authorization', () => {
  it('authorizes workspace owners/admins before creating an invite link', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(identity()).mockResolvedValueOnce(new Response('false', { status: 200 }))
    const denied = await handleWorkspaceInvitationRequest(request({ action: 'invite', organizationId: ids.organization, email: 'coach@example.test', role: 'analyst' }), env, fetcher)
    expect(denied.status).toBe(403)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('/rpc/tg_is_team_org')
    expect(fetcher.mock.calls[1]?.[1]?.headers).toMatchObject({ authorization: 'Bearer user-token' })

    const invalidRole = await handleWorkspaceInvitationRequest(request({ action: 'invite', organizationId: ids.organization, email: 'coach@example.test', role: 'viewer' }), env, vi.fn().mockResolvedValue(identity()))
    expect(invalidRole.status).toBe(400)
  })

  it('records exactly the selected role and returns a full one-time invite URL without email delivery', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(identity())
      .mockResolvedValueOnce(allowed())
      .mockResolvedValueOnce(created())
      .mockResolvedValueOnce(new Response('true', { status: 200 }))
    const response = await handleWorkspaceInvitationRequest(request({ action: 'invite', organizationId: ids.organization, email: 'Analyst@Example.test', role: 'analyst' }), env, fetcher)
    expect(response.status).toBe(200)
    const responseBody = await response.json() as { inviteUrl: string }
    expect(rpcBody(2, fetcher)).toMatchObject({ target_organization: ids.organization, invited_email: 'analyst@example.test', invited_role: 'analyst' })
    const tokenHash = rpcBody(2, fetcher).invitation_hash as string
    expect(tokenHash).toMatch(/^[a-f0-9]{64}$/)
    const redirect = new URL(responseBody.inviteUrl)
    expect(redirect.origin).toBe('https://app.test')
    expect(redirect.pathname).toBe('/workspace')
    const [invitationId, token] = redirect.searchParams.get('invite')!.split('.')
    expect(invitationId).toBe(ids.invitation)
    expect(token).toMatch(/^[a-f0-9]{64}$/)
    expect(await sha256(token!)).toBe(tokenHash)
    expect(String(fetcher.mock.calls.map(([url]) => url)).includes('/auth/v1/invite')).toBe(false)
    expect(String(fetcher.mock.calls.map(([url]) => url)).includes('/auth/v1/otp')).toBe(false)
    expect(String(fetcher.mock.calls[3]?.[0])).toContain('/rpc/tg_mark_workspace_invitation_link_ready')
    expect(rpcBody(3, fetcher)).toEqual({ invitation_id: ids.invitation, invitation_hash: tokenHash })
  })

  it('accepts only the signed-in confirmed email, invitation id and one-use secret', async () => {
    const token = 'a'.repeat(64)
    const fetcher = vi.fn().mockResolvedValueOnce(identity('Invitee@Example.test')).mockResolvedValueOnce(new Response(JSON.stringify(ids.memberWorkspace), { status: 200 }))
    const response = await handleWorkspaceInvitationRequest(request({ action: 'accept', invitationId: ids.invitation, token }), env, fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ workspaceId: ids.memberWorkspace })
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('/rpc/tg_accept_workspace_invitation')
    expect(rpcBody(1, fetcher)).toEqual({ invitation_id: ids.invitation, invitation_hash: await sha256(token) })

    const unconfirmed = vi.fn().mockResolvedValueOnce(identity('Invitee@Example.test', false))
    expect((await handleWorkspaceInvitationRequest(request({ action: 'accept', invitationId: ids.invitation, token }), env, unconfirmed)).status).toBe(403)
    expect(unconfirmed).toHaveBeenCalledTimes(1)
  })

  it('restricts cancellation to the authenticated workspace manager RPC', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(identity()).mockResolvedValueOnce(new Response('true', { status: 200 }))
    const response = await handleWorkspaceInvitationRequest(request({ action: 'cancel', invitationId: ids.invitation }), env, fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ cancelled: true })
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('/rpc/tg_cancel_workspace_invitation')
    expect(fetcher.mock.calls[1]?.[1]?.headers).toMatchObject({ authorization: 'Bearer user-token' })
  })
})
