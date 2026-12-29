import { readCloudSession } from '@/services/cloud/session'
import { validateSharedBoardPayload } from './sharePayload'
import type { SharedBoardPayload } from './sharePayload'

export class ShareLinkError extends Error {
  readonly code: 'unauthorized' | 'missing_config' | 'db_error' | 'not_found' | 'expired' | 'network' | 'invalid' | 'unavailable'
  readonly status: number | null
  constructor(code: ShareLinkError['code'], message: string, status: number | null = null) {
    super(message)
    this.name = 'ShareLinkError'
    this.code = code
    this.status = status
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.clone().json()
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const error = (body as { error?: unknown }).error
      if (typeof error === 'string') return error
    }
  } catch { /* ignore */ }
  return ''
}

/** Creates a read-only link. The server re-checks the user's active Pro entitlement. */
export async function createShareLink(payload: SharedBoardPayload): Promise<{ id: string; url: string; expiresAt: string | null }> {
  const session = readCloudSession()
  if (!session?.access_token) throw new ShareLinkError('unauthorized', 'Sign in to create a share link.', 401)
  let response: Response
  try {
    response = await fetch('/api/share-boards', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ payload }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    throw new ShareLinkError('network', 'The share link could not be created. Check your connection and try again.')
  }
  if (!response.ok) {
    const code = await readError(response)
    if (response.status === 401) throw new ShareLinkError('unauthorized', 'Your session expired. Sign in again.', 401)
    if (code === 'missing_config') throw new ShareLinkError('missing_config', 'Share links are not configured on the server yet.', 503)
    if (response.status === 400 || response.status === 413) throw new ShareLinkError('invalid', 'This board snapshot cannot be shared. Try reducing the snapshot or notes.', response.status)
    throw new ShareLinkError('db_error', 'Share links are unavailable right now. Please try again.', response.status)
  }
  let body: unknown
  try { body = await response.json() } catch { throw new ShareLinkError('invalid', 'The share link response could not be read.', response.status) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ShareLinkError('invalid', 'The share link response could not be read.', response.status)
  const record = body as { id?: unknown; url?: unknown; expiresAt?: unknown }
  if (typeof record.id !== 'string' || !record.id || typeof record.url !== 'string' || !record.url) {
    throw new ShareLinkError('invalid', 'The share link response could not be read.', response.status)
  }
  return {
    id: record.id,
    url: record.url,
    expiresAt: typeof record.expiresAt === 'string' ? record.expiresAt : null,
  }
}

export async function fetchSharedBoard(id: string, signal?: AbortSignal): Promise<SharedBoardPayload> {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(id)) throw new ShareLinkError('not_found', 'This share link is invalid or has expired.', 404)
  let response: Response
  try {
    response = await fetch(`/api/share-boards?id=${encodeURIComponent(id)}`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ShareLinkError('network', 'The shared board could not be loaded. Check your connection and try again.')
  }
  // Distinct error codes so the page never swallows a config/database failure
  // into the generic "invalid or expired" message.
  const serverCode = await readError(response)
  if (response.status === 410 || serverCode === 'expired') throw new ShareLinkError('expired', 'This share link has expired.', 410)
  if (response.status === 404 || serverCode === 'not_found') throw new ShareLinkError('not_found', 'This share link is invalid or has expired.', 404)
  if (serverCode === 'missing_config') throw new ShareLinkError('missing_config', 'Share links are not configured on the server yet.', 503)
  if (!response.ok) throw new ShareLinkError('db_error', 'The shared board is unavailable right now. Please try again.', response.status)
  let body: unknown
  try { body = await response.json() } catch { throw new ShareLinkError('invalid', 'The shared board could not be read.', response.status) }
  const payload = body && typeof body === 'object' && !Array.isArray(body) ? (body as { payload?: unknown }).payload : null
  try {
    return validateSharedBoardPayload(payload)
  } catch {
    throw new ShareLinkError('invalid', 'The shared board could not be read.', response.status)
  }
}
