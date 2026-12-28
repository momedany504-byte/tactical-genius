/**
 * Protected binary asset upload endpoint: `POST /api/storage/upload`.
 *
 * Flow: verify the caller's Supabase session (server-side) -> validate the
 * image type/size -> put the object in Cloudflare R2 -> return only the public
 * URL. The browser stores that URL string instead of a Base64 data URL.
 *
 * If R2 is not configured the handler returns 503
 * `{ error: 'storage_not_configured', fallback: 'inline' }`; the client helper
 * then keeps the existing local/inline behaviour.
 */
import { randomUUID } from 'node:crypto'
import { verifyBearerIdentity } from './adminAuth.js'
import { createR2Uploader, readR2Config, r2PublicObjectUrl } from './r2Storage.js'
import type { R2Environment, R2Uploader } from './r2Storage.js'

export interface StorageEnvironment extends R2Environment {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
}

export interface StorageHandlerOptions {
  /** Injectable for tests. Production builds the S3 uploader from env. */
  uploader?: R2Uploader
  fetcher?: typeof fetch
}

export const STORAGE_MAX_BYTES = 4 * 1024 * 1024

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

/** Only these purpose names are accepted; they become the object-key prefix. */
export const STORAGE_ASSET_KINDS = [
  'brand-kit-logo',
  'squad-photo',
  'player-photo',
  'general-image',
] as const
export type StorageAssetKind = (typeof STORAGE_ASSET_KINDS)[number]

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

function storageError(error: string, status: number, extra: Record<string, unknown> = {}): Response {
  return json({ ok: false, error, ...extra }, status)
}

export async function handleStorageUploadRequest(
  request: Request,
  env: StorageEnvironment,
  options: StorageHandlerOptions = {},
): Promise<Response> {
  try {
    if (request.method !== 'POST') return storageError('method_not_allowed', 405)

    const config = readR2Config(env)
    // The injectable uploader exists only for unit tests; production always
    // needs the complete R2 configuration.
    if (!config && !options.uploader) {
      return storageError('storage_not_configured', 503, { fallback: 'inline' })
    }

    const identity = await verifyBearerIdentity(
      request.headers.get('authorization'),
      { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY },
      options.fetcher ?? fetch,
    )
    if (!identity.ok) {
      if (identity.reason === 'not_configured') return storageError('storage_auth_not_configured', 503, { fallback: 'inline' })
      return storageError('sign_in_required', 401)
    }

    const kind = request.headers.get('x-asset-kind')?.trim() ?? ''
    if (!(STORAGE_ASSET_KINDS as readonly string[]).includes(kind)) return storageError('invalid_asset_kind', 400)

    const rawContentType = request.headers.get('content-type') ?? ''
    const contentType = rawContentType.split(';')[0]?.trim().toLowerCase() ?? ''
    const extension = CONTENT_TYPE_EXTENSIONS[contentType]
    if (!extension) return storageError('unsupported_media_type', 415)

    const declaredLength = Number(request.headers.get('content-length') ?? 0)
    if (Number.isFinite(declaredLength) && declaredLength > STORAGE_MAX_BYTES) return storageError('payload_too_large', 413)

    let bytes: Uint8Array
    try {
      bytes = new Uint8Array(await request.arrayBuffer())
    } catch {
      return storageError('invalid_body', 400)
    }
    if (!bytes.byteLength) return storageError('empty_body', 400)
    if (bytes.byteLength > STORAGE_MAX_BYTES) return storageError('payload_too_large', 413)

    const key = `${kind}/${identity.identity.userId}/${randomUUID()}.${extension}`
    const uploader = options.uploader ?? (config ? createR2Uploader(config) : null)
    if (!uploader) return storageError('storage_not_configured', 503, { fallback: 'inline' })

    let uploaded: { url: string }
    try {
      uploaded = await uploader.upload({
        key,
        body: bytes,
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      })
    } catch {
      return storageError('upload_failed', 502)
    }
    const url = config ? r2PublicObjectUrl(config.publicUrl, key) : uploaded.url
    if (!/^https?:\/\//i.test(url)) return storageError('upload_failed', 502)

    return json({ ok: true, url, key, contentType, size: bytes.byteLength }, 201)
  } catch {
    return storageError('server_error', 500)
  }
}
