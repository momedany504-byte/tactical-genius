import type { ProjectEnvelope } from '@/services/persistence/project'
import { validateProject } from '@/services/persistence/validation'
import { getCloudConfig } from './config'

export interface CloudSession { access_token: string; refresh_token: string; expires_at?: number; user: { id: string; email?: string } }
export interface CloudOrganization { id: string; name: string; role: string; created_at: string }
export interface CloudProjectRecord { project: ProjectEnvelope; revision: number }

export class CloudClientError extends Error {
  readonly code: 'not-configured' | 'network' | 'unauthorized' | 'conflict' | 'server'
  constructor(message: string, code: CloudClientError['code'] = 'server') { super(message); this.code = code }
}

function sessionKey(): string { return 'tg:cloud-session:v1' }
export function readCloudSession(): CloudSession | null {
  try { const value: unknown = JSON.parse(window.localStorage.getItem(sessionKey()) ?? 'null'); return value && typeof value === 'object' && typeof (value as CloudSession).access_token === 'string' ? value as CloudSession : null } catch { return null }
}
function writeCloudSession(value: CloudSession | null): void {
  try { if (value) window.localStorage.setItem(sessionKey(), JSON.stringify(value)); else window.localStorage.removeItem(sessionKey()) } catch { /* Local mode remains available. */ }
}

async function activeSession(): Promise<CloudSession> {
  const session = readCloudSession()
  if (!session) throw new CloudClientError('Sign in to use cloud workspaces.', 'unauthorized')
  if (!session.expires_at || session.expires_at * 1000 > Date.now() + 60_000) return session
  if (!session.refresh_token) { writeCloudSession(null); throw new CloudClientError('Cloud authentication has expired. Sign in again.', 'unauthorized') }
  const refreshed = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) }) as CloudSession
  if (!refreshed?.access_token || !refreshed.user?.id) { writeCloudSession(null); throw new CloudClientError('Cloud authentication has expired. Sign in again.', 'unauthorized') }
  writeCloudSession(refreshed)
  return refreshed
}

async function request(path: string, init: RequestInit = {}, token?: string): Promise<unknown> {
  const config = getCloudConfig()
  if (!config) throw new CloudClientError('Cloud sync is not configured. Local mode is active.', 'not-configured')
  let response: Response
  try {
    response = await fetch(`${config.url}${path}`, { ...init, headers: { apikey: config.anonKey, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers } })
  } catch { throw new CloudClientError('The cloud service could not be reached. Local work remains available.', 'network') }
  if (response.status === 401 || response.status === 403) throw new CloudClientError('Cloud authentication has expired. Sign in again.', 'unauthorized')
  if (response.status === 409) throw new CloudClientError('The cloud record conflicts with another change.', 'conflict')
  if (!response.ok) throw new CloudClientError(`The cloud service returned HTTP ${response.status}.`, 'server')
  if (response.status === 204) return null
  try { return await response.json() } catch { return null }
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

export async function signOut(): Promise<void> { const session = readCloudSession(); if (session) await request('/auth/v1/logout', { method: 'POST' }, session.access_token).catch(() => {}); writeCloudSession(null) }

export async function listOrganizations(): Promise<CloudOrganization[]> {
  const session = await activeSession()
  const value = await request('/rest/v1/organization_memberships?select=organization:organizations(id,name,created_at),role&order=created_at.asc', {}, session.access_token)
  return Array.isArray(value) ? value.flatMap((item) => { const record = item as { organization?: CloudOrganization; role?: string }; return record.organization ? [{ ...record.organization, role: record.role ?? 'member' }] : [] }) : []
}

export async function createOrganization(name: string): Promise<CloudOrganization> {
  const session = await activeSession()
  const value = await request('/rest/v1/organizations', { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify({ name, owner_id: session.user.id }) }, session.access_token)
  const record = Array.isArray(value) ? value[0] : value
  if (!record || typeof (record as CloudOrganization).id !== 'string') throw new CloudClientError('The cloud workspace response was invalid.', 'server')
  return { ...(record as CloudOrganization), role: 'owner' }
}

export async function migrateProject(project: ProjectEnvelope, organizationId: string, expectedRevision?: number): Promise<void> {
  const validated = validateProject(project)
  const session = await activeSession()
  const query = new URLSearchParams({ organization_id: `eq.${organizationId}`, owner_id: `eq.${session.user.id}` })
  if (expectedRevision !== undefined) {
    query.set('revision', `eq.${expectedRevision}`)
    const updated = await request(`/rest/v1/projects?${query}`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify({ schema_version: validated.schemaVersion, payload: validated.data, local_saved_at: validated.savedAt, revision: expectedRevision + 1, updated_at: new Date().toISOString() }) }, session.access_token)
    if (!Array.isArray(updated) || updated.length !== 1) throw new CloudClientError('The cloud project changed since it was reviewed. Reload it and resolve the conflict before migrating again.', 'conflict')
    return
  }
  const inserted = await request('/rest/v1/projects?on_conflict=organization_id,owner_id', { method: 'POST', headers: { prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ organization_id: organizationId, owner_id: session.user.id, schema_version: validated.schemaVersion, payload: validated.data, local_saved_at: validated.savedAt }) }, session.access_token)
  if (!Array.isArray(inserted) || inserted.length !== 1) throw new CloudClientError('A cloud project already exists. Review it and confirm before replacing it.', 'conflict')
}

export async function loadCloudProject(organizationId: string): Promise<CloudProjectRecord | null> {
  const session = await activeSession()
  const query = new URLSearchParams({ select: 'schema_version,payload,local_saved_at,revision', organization_id: `eq.${organizationId}`, owner_id: `eq.${session.user.id}`, limit: '1' })
  const value = await request(`/rest/v1/projects?${query}`, {}, session.access_token)
  if (!Array.isArray(value) || value.length === 0) return null
  const row = value[0] as { schema_version?: unknown; payload?: unknown; local_saved_at?: unknown; revision?: unknown }
  if (row.schema_version !== 1 || !row.payload || typeof row.payload !== 'object' || typeof row.local_saved_at !== 'string' || !Number.isSafeInteger(row.revision) || (row.revision as number) < 1) throw new CloudClientError('The cloud project uses an unsupported or invalid schema.', 'server')
  return { project: { schemaVersion: 1, savedAt: row.local_saved_at, data: row.payload as ProjectEnvelope['data'] }, revision: row.revision as number }
}
