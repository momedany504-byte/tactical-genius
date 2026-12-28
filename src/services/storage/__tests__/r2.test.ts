import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleStorageUploadRequest } from '../../../../server/storageHandler'
import { readR2Config, r2PublicObjectUrl } from '../../../../server/r2Storage'
import type { R2Uploader } from '../../../../server/r2Storage'
import { createMemoryStorage, installBrowserStubs } from '@/test/browserEnv'
import { writeCloudSession } from '@/services/cloud/session'
import { dataUrlToBlob, resetStorageAvailabilityMemo, uploadImageAsset } from '../r2'

const R2_ENV = {
  SUPABASE_URL: 'https://supabase.example.test',
  SUPABASE_ANON_KEY: 'anon-key',
  R2_ACCOUNT_ID: 'account-id',
  R2_ACCESS_KEY_ID: 'access-key-id',
  R2_SECRET_ACCESS_KEY: 'r2-super-secret',
  R2_BUCKET_NAME: 'tactical-genius-media',
  R2_PUBLIC_URL: 'https://media.example.test/',
}

function authFetcher(user: { id: string; email?: string } | null = { id: 'user-1', email: 'coach@example.test' }) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/auth/v1/user')) return user ? Response.json(user) : new Response('{}', { status: 401 })
    return new Response('unexpected', { status: 500 })
  })
}

function uploadRequest(bytes: Uint8Array = new Uint8Array([1, 2, 3]), headers: Record<string, string> = {}) {
  return new Request('https://app.example.test/api/storage/upload', {
    method: 'POST',
    headers: {
      authorization: 'Bearer access-token',
      'content-type': 'image/png',
      'x-asset-kind': 'brand-kit-logo',
      ...headers,
    },
    body: bytes as unknown as BodyInit,
  })
}

function uploader() {
  const upload = vi.fn<R2Uploader['upload']>(async ({ key }) => ({ url: `https://media.example.test/${key}` }))
  return { uploader: { upload }, upload }
}

describe('Cloudflare R2 configuration', () => {
  it('requires every server-only variable and never accepts an invalid public URL', () => {
    expect(readR2Config(R2_ENV)).toMatchObject({ bucketName: 'tactical-genius-media', publicUrl: 'https://media.example.test' })
    for (const key of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_PUBLIC_URL'] as const) {
      expect(readR2Config({ ...R2_ENV, [key]: '' }), key).toBeNull()
      expect(readR2Config({ ...R2_ENV, [key]: undefined }), key).toBeNull()
    }
    expect(readR2Config({ ...R2_ENV, R2_PUBLIC_URL: 'not a url' })).toBeNull()
    expect(readR2Config({ ...R2_ENV, R2_PUBLIC_URL: 'ftp://media.example.test' })).toBeNull()
    // Only the server process's non-VITE names exist; no client prefix leaks in.
    expect(Object.keys(R2_ENV).filter((name) => name.startsWith('VITE_'))).toEqual([])
  })

  it('builds an encoded public object URL without losing path separators', () => {
    expect(r2PublicObjectUrl('https://media.example.test/', 'brand-kit-logo/user 1/logo.png'))
      .toBe('https://media.example.test/brand-kit-logo/user%201/logo.png')
  })
})

describe('POST /api/storage/upload', () => {
  it('fails open for the caller (503 + inline fallback) when R2 is not configured, before any auth call', async () => {
    const fetcher = authFetcher()
    const response = await handleStorageUploadRequest(uploadRequest(), {
      SUPABASE_URL: R2_ENV.SUPABASE_URL,
      SUPABASE_ANON_KEY: R2_ENV.SUPABASE_ANON_KEY,
    }, { fetcher: fetcher as unknown as typeof fetch })
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ ok: false, error: 'storage_not_configured', fallback: 'inline' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('requires a verified Supabase session and never trusts a client user id', async () => {
    const { uploader: mock, upload } = uploader()
    const anonymous = await handleStorageUploadRequest(
      new Request('https://app.example.test/api/storage/upload', { method: 'POST', headers: { 'content-type': 'image/png' }, body: new Uint8Array([1]) }),
      R2_ENV, { uploader: mock, fetcher: authFetcher() as unknown as typeof fetch },
    )
    expect(anonymous.status).toBe(401)
    expect(upload).not.toHaveBeenCalled()

    const rejected = await handleStorageUploadRequest(
      uploadRequest(), R2_ENV, { uploader: mock, fetcher: authFetcher(null) as unknown as typeof fetch },
    )
    expect(rejected.status).toBe(401)
    expect(upload).not.toHaveBeenCalled()
  })

  it('uploads only image bytes to a server-generated key and returns just the public URL', async () => {
    const { uploader: mock, upload } = uploader()
    const fetcher = authFetcher({ id: 'user-1', email: 'coach@example.test' })
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3])
    const response = await handleStorageUploadRequest(uploadRequest(bytes), R2_ENV, {
      uploader: mock, fetcher: fetcher as unknown as typeof fetch,
    })
    expect(response.status).toBe(201)
    const body = await response.json() as { ok: boolean; url: string; key: string; contentType: string; size: number }
    expect(body).toMatchObject({ ok: true, contentType: 'image/png', size: bytes.byteLength })
    expect(body.key).toMatch(/^brand-kit-logo\/user-1\/[0-9a-f-]{36}\.png$/)
    expect(body.url).toBe(`https://media.example.test/${body.key}`)
    expect(JSON.stringify(body)).not.toContain('r2-super-secret')
    expect(upload).toHaveBeenCalledTimes(1)
    const input = upload.mock.calls[0]![0]
    expect(input.key).toBe(body.key)
    expect(input.contentType).toBe('image/png')
    expect(input.cacheControl).toContain('immutable')
    expect(Array.from(input.body)).toEqual(Array.from(bytes))
    // The storage key comes from the verified identity, not a client header.
    expect(body.key).toContain('/user-1/')
  })

  it('rejects unknown asset kinds, non-image media types, empty bodies and upload failures with JSON errors', async () => {
    const { uploader: mock } = uploader()
    const fetcher = authFetcher() as unknown as typeof fetch
    const badKind = await handleStorageUploadRequest(uploadRequest(new Uint8Array([1]), { 'x-asset-kind': '../../etc' }), R2_ENV, { uploader: mock, fetcher })
    expect(badKind.status).toBe(400)
    expect(await badKind.json()).toMatchObject({ error: 'invalid_asset_kind' })

    const badType = await handleStorageUploadRequest(uploadRequest(new Uint8Array([1]), { 'content-type': 'image/svg+xml' }), R2_ENV, { uploader: mock, fetcher })
    expect(badType.status).toBe(415)
    expect(await badType.json()).toMatchObject({ error: 'unsupported_media_type' })

    const empty = await handleStorageUploadRequest(uploadRequest(new Uint8Array()), R2_ENV, { uploader: mock, fetcher })
    expect(empty.status).toBe(400)

    const failing: R2Uploader = { upload: vi.fn(async () => { throw new Error('R2 down') }) }
    const failed = await handleStorageUploadRequest(uploadRequest(), R2_ENV, { uploader: failing, fetcher })
    expect(failed.status).toBe(502)
    expect(await failed.json()).toMatchObject({ ok: false, error: 'upload_failed' })

    const wrongMethod = await handleStorageUploadRequest(
      new Request('https://app.example.test/api/storage/upload'), R2_ENV, { uploader: mock, fetcher },
    )
    expect(wrongMethod.status).toBe(405)
  })
})

describe('client upload helper', () => {
  let memory: ReturnType<typeof createMemoryStorage>

  beforeEach(() => {
    memory = createMemoryStorage()
    installBrowserStubs(memory.storage)
    resetStorageAvailabilityMemo()
    writeCloudSession({
      access_token: 'session-token', refresh_token: 'refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-1' },
    })
  })
  afterEach(() => {
    clearMemorySession()
    vi.unstubAllGlobals()
  })

  function clearMemorySession() {
    memory.storage.removeItem('tg:cloud-session:v1')
  }

  it('converts a canvas data URL back into typed bytes', () => {
    const blob = dataUrlToBlob('data:image/png;base64,AQID')
    expect(blob?.type).toBe('image/png')
    expect(blob?.size).toBe(3)
    expect(dataUrlToBlob('not a data url')).toBeNull()
  })

  it('sends only the bearer token and bytes, accepts the public URL, and falls back quietly on 503', async () => {
    const okFetch = vi.fn(async () => Response.json({ ok: true, url: 'https://media.example.test/logo.png' }, { status: 201 }))
    vi.stubGlobal('fetch', okFetch)
    await expect(uploadImageAsset(new Blob([new Uint8Array([1, 2])], { type: 'image/png' }), 'brand-kit-logo'))
      .resolves.toEqual({ ok: true, url: 'https://media.example.test/logo.png' })
    const [url, init] = okFetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/storage/upload')
    expect(init.headers).toMatchObject({ authorization: 'Bearer session-token', 'x-asset-kind': 'brand-kit-logo', 'content-type': 'image/png' })
    expect(JSON.stringify(init)).not.toContain('R2_SECRET')

    resetStorageAvailabilityMemo()
    const unavailableFetch = vi.fn(async () => Response.json({ ok: false, error: 'storage_not_configured', fallback: 'inline' }, { status: 503 }))
    vi.stubGlobal('fetch', unavailableFetch)
    await expect(uploadImageAsset(new Blob([new Uint8Array([1])], { type: 'image/png' }), 'squad-photo'))
      .resolves.toEqual({ ok: false, reason: 'not_configured' })
    // A missing bucket is remembered until reload so every image action does
    // not keep hitting the endpoint.
    await expect(uploadImageAsset(new Blob([new Uint8Array([1])], { type: 'image/png' }), 'player-photo'))
      .resolves.toEqual({ ok: false, reason: 'not_configured' })
    expect(unavailableFetch).toHaveBeenCalledTimes(1)
  })

  it('returns not_signed_in without a network call, so local-only users keep the inline fallback', async () => {
    clearMemorySession()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(uploadImageAsset(new Blob([new Uint8Array([1])], { type: 'image/png' }), 'squad-photo'))
      .resolves.toEqual({ ok: false, reason: 'not_signed_in' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
