import type { ProjectEnvelope } from '@/services/persistence/project'
import { validateProject } from '@/services/persistence/validation'
import { validateBundle } from './bundle'
import { getCloudConfig } from './config'
import { readCloudSession, writeCloudSession, type CloudSession } from './session'

export type { CloudSession }
export { readCloudSession, subscribeCloudSession, CLOUD_SESSION_STORAGE_KEY } from './session'

export interface CloudOrganization {
  id: string
  name: string
  role: string
  kind: 'personal' | 'team'
  ownerId: string | null
  created_at: string
}
export interface CloudProjectRecord { project: ProjectEnvelope; revision: number; simulations: unknown[]; legacy?: boolean }
export interface WorkspaceMember { user_id: string; role: string; created_at: string; display_name: string; email: string | null }
export interface WorkspaceInvitation { id: string; email: string; role: 'coach' | 'analyst'; created_at: string; expires_at: string; delivered_at: string | null }

export class CloudClientError extends Error {
  readonly code: 'not-configured' | 'network' | 'unauthorized' | 'conflict' | 'server'
  constructor(message: string, code: CloudClientError['code'] = 'server') { super(message); this.code = code }
}

async function activeSession(): Promise<CloudSession> {
  const session = readCloudSession()
  if (!session) throw new CloudClientError('Sign in to use cloud workspaces.', 'unauthorized')
  if (!session.expires_at || session.expires_at * 1000 > Date.now() + 60_000) return session
  if (!session.refresh_token) { writeCloudSession(null); throw new CloudClientError('Cloud authentication has expired. Sign in again.', 'unauthorized') }
  const refreshed = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) }) as CloudSession
  if (!refreshed?.access_token || !refreshed.user?.id || refreshed.user.id !== session.user.id) {
    if (readCloudSession()?.user.id === session.user.id) writeCloudSession(null)
    throw new CloudClientError('Cloud authentication has expired. Sign in again.', 'unauthorized')
  }
  const current = readCloudSession()
  if (!current || current.user.id !== session.user.id) throw new CloudClientError('The signed-in account changed. Sign in again.', 'unauthorized')
  const next: CloudSession = {
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token ?? session.refresh_token,
    ...(typeof refreshed.expires_at === 'number' ? { expires_at: refreshed.expires_at } : {}),
    user: refreshed.user,
  }
  writeCloudSession(next)
  return next
}

async function request(path: string, init: RequestInit = {}, token?: string): Promise<unknown> {
  const config = getCloudConfig()
  if (!config) throw new CloudClientError('Cloud sync is not configured. Local mode is active.', 'not-configured')
  let response: Response
  try {
    response = await fetch(`${config.url}${path}`, { ...init, headers: { apikey: config.anonKey, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers } })
  } catch { throw new CloudClientError('The cloud service could not be reached. Local work remains available.', 'network') }
  if (response.status === 401 || response.status === 403) throw new CloudClientError('Cloud authentication has expired or does not allow this action. Sign in again.', 'unauthorized')
  if (response.status === 409) throw new CloudClientError('The cloud record conflicts with another change.', 'conflict')
  if (!response.ok) throw new CloudClientError(`The cloud service returned HTTP ${response.status}.`, 'server')
  if (response.status === 204) return null
  try { return await response.json() } catch { return null }
}

function requireAccount(session: CloudSession, expectedUserId: string): void {
  if (!expectedUserId || session.user.id !== expectedUserId) {
    throw new CloudClientError('The signed-in account changed. Reload your workspace and try again.', 'conflict')
  }
}

export async function signIn(email: string, password: string): Promise<CloudSession> {
  const config = getCloudConfig()
  if (!config) throw new CloudClientError('Cloud sync is not configured. Local mode is active.', 'not-configured')
  const value = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) }) as CloudSession
  if (!value?.access_token || !value.user?.id) throw new CloudClientError('The cloud sign-in response was invalid.', 'server')
  writeCloudSession(value); return value
}

export async function signUp(email: string, password: string): Promise<CloudSession | null> {
  const value = await request('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email, password }) }) as Partial<CloudSession>
  if (value.access_token && value.user?.id) { const session = value as CloudSession; writeCloudSession(session); return session }
  return null
}

export async function signOut(): Promise<void> {
  const session = readCloudSession()
  if (session) await request('/auth/v1/logout', { method: 'POST' }, session.access_token).catch(() => {})
  writeCloudSession(null)
}

function mapOrganization(record: { organization?: unknown; role?: unknown }): CloudOrganization | null {
  const organization = record.organization as Partial<CloudOrganization> | undefined
  if (!organization || typeof organization.id !== 'string' || typeof organization.name !== 'string') return null
  return {
    id: organization.id,
    name: organization.name,
    role: typeof record.role === 'string' ? record.role : 'member',
    kind: organization.kind === 'personal' ? 'personal' : 'team',
    ownerId: typeof organization.ownerId === 'string' ? organization.ownerId : null,
    created_at: typeof organization.created_at === 'string' ? organization.created_at : '',
  }
}

async function organizationsFor(session: CloudSession): Promise<CloudOrganization[]> {
  const query = new URLSearchParams({ select: 'organization:organizations(id,name,created_at,kind,owner_id),role', user_id: `eq.${session.user.id}`, order: 'created_at.asc' })
  const value = await request(`/rest/v1/organization_memberships?${query}`, {}, session.access_token)
  return Array.isArray(value)
    ? value.flatMap((item) => {
        const record = item as { organization?: { id?: unknown; name?: unknown; created_at?: unknown; kind?: unknown; owner_id?: unknown }; role?: unknown }
        const mapped = mapOrganization({ organization: record.organization ? { ...record.organization, ownerId: record.organization.owner_id } : undefined, role: record.role })
        return mapped ? [mapped] : []
      })
    : []
}

export async function listOrganizations(): Promise<CloudOrganization[]> {
  return organizationsFor(await activeSession())
}

export async function listWorkspaceMembers(organizationId: string): Promise<WorkspaceMember[]> {
  const session = await activeSession()
  const value = await request('/rest/v1/rpc/tg_workspace_members', { method: 'POST', body: JSON.stringify({ target_organization: organizationId }) }, session.access_token)
  return Array.isArray(value) ? value as WorkspaceMember[] : []
}

export async function listWorkspaceInvitations(organizationId: string): Promise<WorkspaceInvitation[]> {
  const session = await activeSession()
  const query = new URLSearchParams({ select: 'id,email,role,created_at,expires_at,delivered_at', organization_id: `eq.${organizationId}`, order: 'created_at.asc' })
  const value = await request(`/rest/v1/workspace_invitations?${query}`, {}, session.access_token)
  return Array.isArray(value) ? value as WorkspaceInvitation[] : []
}

async function invitationAction(body: Record<string, unknown>): Promise<{ sent?: boolean; workspaceId?: string; cancelled?: boolean }> {
  const session = await activeSession()
  let response: Response
  try {
    response = await fetch('/api/workspace-invitations', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body),
    })
  } catch { throw new CloudClientError('The invitation service could not be reached. The action was not confirmed; refresh before retrying.', 'network') }
  if (readCloudSession()?.user.id !== session.user.id) throw new CloudClientError('The signed-in account changed. Reload before continuing.', 'conflict')
  const value = await response.json().catch(() => null) as { error?: string; sent?: boolean; workspaceId?: string; cancelled?: boolean } | null
  if (!response.ok) {
    const messages: Record<string, string> = {
      invitation_service_not_configured: 'Invitation email is not configured. Deploy /api/workspace-invitations with server-only SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and APP_ORIGIN (or VERCEL_URL), apply the invitation migration, and configure Supabase Auth SMTP and redirect URLs.',
      not_authorized: 'Only workspace owners and admins can manage invitations.',
      invitation_email_failed: 'Supabase did not confirm sending the invitation. Check Auth SMTP, email templates, rate limits and redirect URLs. No membership was added.',
      email_not_confirmed: 'Confirm the invited email address before accepting the workspace invitation.',
      invitation_unavailable: 'This invitation is invalid, expired, cancelled, already accepted, or for a different confirmed email address.',
      invitation_exists: 'This person is already a member or has a pending invitation. Cancel an existing invitation before sending another.',
    }
    throw new CloudClientError(messages[value?.error ?? ''] ?? (response.status === 404 ? 'The server invitation endpoint is not deployed. See docs/DEPLOYMENT.md for Vercel and Supabase setup.' : 'The invitation request could not be completed. Refresh and check server configuration.'), response.status === 401 || response.status === 403 ? 'unauthorized' : 'server')
  }
  return value ?? {}
}

export async function inviteWorkspaceMember(organizationId: string, email: string, role: 'coach' | 'analyst'): Promise<void> {
  const result = await invitationAction({ action: 'invite', organizationId, email, role })
  if (!result.sent) throw new CloudClientError('The invitation service did not confirm email delivery.', 'server')
}

export async function acceptWorkspaceInvitation(invitationId: string, token: string): Promise<string> {
  const result = await invitationAction({ action: 'accept', invitationId, token })
  if (typeof result.workspaceId !== 'string') throw new CloudClientError('The invitation service did not confirm acceptance.', 'server')
  return result.workspaceId
}

export async function completeInvitationSignIn(): Promise<boolean> {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')
  if (!accessToken || !refreshToken || !['invite', 'magiclink', 'signup'].includes(params.get('type') ?? '')) return false
  const config = getCloudConfig()
  if (!config) return false
  const initialUserId = readCloudSession()?.user.id
  const response = await fetch(`${config.url}/auth/v1/user`, { headers: { apikey: config.anonKey, authorization: `Bearer ${accessToken}` } })
  if (!response.ok) throw new CloudClientError('The invitation sign-in could not be verified.', 'unauthorized')
  const user = await response.json() as { id?: unknown; email?: unknown }
  if (typeof user.id !== 'string' || typeof user.email !== 'string') throw new CloudClientError('The invitation sign-in response was invalid.', 'server')
  if (readCloudSession()?.user.id !== initialUserId && readCloudSession()?.user.id !== user.id) throw new CloudClientError('The signed-in account changed during email verification. Open the invitation again.', 'conflict')
  const expiresIn = Number(params.get('expires_in'))
  writeCloudSession({ access_token: accessToken, refresh_token: refreshToken, ...(Number.isFinite(expiresIn) ? { expires_at: Math.floor(Date.now() / 1000) + expiresIn } : {}), user: { id: user.id, email: user.email } })
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
  return true
}

export async function cancelWorkspaceInvitation(id: string): Promise<void> {
  const result = await invitationAction({ action: 'cancel', invitationId: id })
  if (!result.cancelled) throw new CloudClientError('Cancellation was not confirmed. Refresh pending invitations.', 'server')
}

export async function createOrganization(name: string): Promise<CloudOrganization> {
  const session = await activeSession()
  const value = await request('/rest/v1/organizations', { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify({ name, owner_id: session.user.id, kind: 'team' }) }, session.access_token)
  const record = Array.isArray(value) ? value[0] : value
  if (!record || typeof (record as CloudOrganization).id !== 'string') throw new CloudClientError('The cloud workspace response was invalid.', 'server')
  const row = record as Partial<CloudOrganization> & { owner_id?: unknown }
  return {
    id: row.id as string,
    name: typeof row.name === 'string' ? row.name : name,
    role: 'owner',
    kind: 'team',
    ownerId: typeof row.owner_id === 'string' ? row.owner_id : session.user.id,
    created_at: typeof row.created_at === 'string' ? row.created_at : '',
  }
}

/** Each account gets one personal workspace created by the database trigger/backfill. */
export async function ensurePersonalWorkspace(): Promise<CloudOrganization> {
  const session = await activeSession()
  const query = new URLSearchParams({ select: 'id,name,created_at,kind,owner_id', kind: 'eq.personal', owner_id: `eq.${session.user.id}`, limit: '1' })
  const readPersonal = async () => {
    const value = await request(`/rest/v1/organizations?${query}`, {}, session.access_token)
    const row = Array.isArray(value) ? value[0] as { id?: unknown; name?: unknown; created_at?: unknown; owner_id?: unknown } | undefined : undefined
    return row && typeof row.id === 'string'
      ? { id: row.id, name: typeof row.name === 'string' ? row.name : 'Personal workspace', role: 'owner', kind: 'personal' as const, ownerId: typeof row.owner_id === 'string' ? row.owner_id : session.user.id, created_at: typeof row.created_at === 'string' ? row.created_at : '' }
      : null
  }
  const existing = await readPersonal()
  if (existing) return existing
  try {
    const value = await request('/rest/v1/organizations', { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify({ name: 'Personal workspace', owner_id: session.user.id, kind: 'personal' }) }, session.access_token)
    const row = (Array.isArray(value) ? value[0] : value) as { id?: unknown; name?: unknown; created_at?: unknown; owner_id?: unknown } | null
    if (row && typeof row.id === 'string') return { id: row.id, name: typeof row.name === 'string' ? row.name : 'Personal workspace', role: 'owner', kind: 'personal', ownerId: typeof row.owner_id === 'string' ? row.owner_id : session.user.id, created_at: typeof row.created_at === 'string' ? row.created_at : '' }
  } catch (error) {
    if (!(error instanceof CloudClientError && error.code === 'conflict')) throw error
  }
  const retry = await readPersonal()
  if (retry) return retry
  throw new CloudClientError('Your private workspace could not be created.', 'server')
}

export async function migrateProject(project: ProjectEnvelope, organizationId: string, expectedRevision: number | undefined, simulations: unknown[], expectedUserId: string): Promise<number> {
  if (!organizationId) throw new CloudClientError('A workspace is required to sync.', 'server')
  const validated = validateProject(project)
  const validSimulations = validateBundle({ schemaVersion: 1, project: validated, simulations }).simulations
  const session = await activeSession()
  requireAccount(session, expectedUserId)
  const query = new URLSearchParams({ organization_id: `eq.${organizationId}` })
  if (expectedRevision !== undefined) {
    query.set('revision', `eq.${expectedRevision}`)
    const updated = await request(`/rest/v1/workspace_snapshots?${query}`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify({ schema_version: validated.schemaVersion, payload: validated.data, simulation_records: validSimulations, local_saved_at: validated.savedAt, revision: expectedRevision + 1, updated_at: new Date().toISOString() }) }, session.access_token)
    if (!Array.isArray(updated) || updated.length !== 1) throw new CloudClientError('The cloud project changed since it was reviewed. Reload it and resolve the conflict before migrating again.', 'conflict')
    return expectedRevision + 1
  }
  const inserted = await request('/rest/v1/workspace_snapshots?on_conflict=organization_id', { method: 'POST', headers: { prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ organization_id: organizationId, owner_id: session.user.id, schema_version: validated.schemaVersion, payload: validated.data, simulation_records: validSimulations, local_saved_at: validated.savedAt }) }, session.access_token)
  if (!Array.isArray(inserted) || inserted.length !== 1) throw new CloudClientError('A cloud project already exists. Review it and confirm before replacing it.', 'conflict')
  const row = inserted[0] as { revision?: unknown }
  return Number.isSafeInteger(row.revision) ? row.revision as number : 1
}

export async function loadCloudProject(organizationId: string, expectedUserId: string): Promise<CloudProjectRecord | null> {
  if (!organizationId) throw new CloudClientError('A workspace is required to load cloud work.', 'server')
  const session = await activeSession()
  requireAccount(session, expectedUserId)
  const query = new URLSearchParams({ select: 'schema_version,payload,simulation_records,local_saved_at,revision', organization_id: `eq.${organizationId}`, limit: '1' })
  const value = await request(`/rest/v1/workspace_snapshots?${query}`, {}, session.access_token)
  if (!Array.isArray(value)) throw new CloudClientError('The workspace response was invalid.', 'server')
  if (value.length === 0) {
    const legacyQuery = new URLSearchParams({ select: 'schema_version,payload,local_saved_at,revision', organization_id: `eq.${organizationId}`, owner_id: `eq.${session.user.id}`, limit: '1' })
    const legacy = await request(`/rest/v1/projects?${legacyQuery}`, {}, session.access_token)
    if (!Array.isArray(legacy) || legacy.length === 0) return null
    const old = legacy[0] as { schema_version?: unknown; payload?: unknown; local_saved_at?: unknown; revision?: unknown }
    if (old.schema_version !== 1 || !old.payload || typeof old.payload !== 'object' || typeof old.local_saved_at !== 'string' || !Number.isSafeInteger(old.revision) || (old.revision as number) < 1) throw new CloudClientError('The previous cloud project uses an unsupported or invalid schema.', 'server')
    return { project: { schemaVersion: 1, savedAt: old.local_saved_at, data: old.payload as ProjectEnvelope['data'] }, revision: old.revision as number, simulations: [], legacy: true }
  }
  const row = value[0] as { schema_version?: unknown; payload?: unknown; simulation_records?: unknown; local_saved_at?: unknown; revision?: unknown }
  if (row.schema_version !== 1 || !row.payload || typeof row.payload !== 'object' || typeof row.local_saved_at !== 'string' || !Number.isSafeInteger(row.revision) || (row.revision as number) < 1) throw new CloudClientError('The cloud project uses an unsupported or invalid schema.', 'server')
  if (row.simulation_records !== undefined && !Array.isArray(row.simulation_records)) throw new CloudClientError('The simulator library is invalid.', 'server')
  return { project: { schemaVersion: 1, savedAt: row.local_saved_at, data: row.payload as ProjectEnvelope['data'] }, revision: row.revision as number, simulations: (row.simulation_records as unknown[] | undefined) ?? [] }
}
