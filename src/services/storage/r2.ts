/**
 * Client helper for the protected R2 upload endpoint.
 *
 * The browser never sees R2 credentials. It sends the image bytes to
 * `/api/storage/upload` with the current Supabase access token and stores only
 * the public URL returned. If the endpoint reports that R2 is not configured,
 * callers keep the existing local/inline behaviour.
 */
import { readCloudSession } from '@/services/cloud/session'

export type StorageAssetKind = 'brand-kit-logo' | 'squad-photo' | 'player-photo' | 'general-image'

export type StorageUploadResult =
  | { ok: true; url: string }
  | { ok: false; reason: 'not_signed_in' | 'not_configured' | 'upload_failed' }

export const R2_UPLOAD_MAX_BYTES = 4 * 1024 * 1024

/** Once the server says R2 is missing, stop retrying until the page reloads. */
let unavailableUntilReload = false

function isRemoteImageUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 2048 && /^https?:\/\//i.test(value)
}

/** Converts a `data:` URL produced by the canvas helpers back into bytes. */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:([^;,]+);base64,(.*)$/i.exec(dataUrl)
  if (!match?.[1] || !match[2]) return null
  try {
    const binary = atob(match[2])
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return new Blob([bytes], { type: match[1] })
  } catch {
    return null
  }
}

export async function uploadImageAsset(
  blob: Blob,
  kind: StorageAssetKind,
  accessToken?: string | null,
): Promise<StorageUploadResult> {
  const token = accessToken ?? readCloudSession()?.access_token ?? null
  if (!token) return { ok: false, reason: 'not_signed_in' }
  if (unavailableUntilReload) return { ok: false, reason: 'not_configured' }
  if (!blob.size || blob.size > R2_UPLOAD_MAX_BYTES || !blob.type.startsWith('image/')) {
    return { ok: false, reason: 'upload_failed' }
  }
  try {
    const response = await fetch('/api/storage/upload', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': blob.type,
        'x-asset-kind': kind,
      },
      body: blob,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    let body: { ok?: unknown; url?: unknown; error?: unknown } | null = null
    try { body = await response.json() as { ok?: unknown; url?: unknown; error?: unknown } } catch { body = null }
    if (response.ok && body?.ok === true && isRemoteImageUrl(body.url)) {
      unavailableUntilReload = false
      return { ok: true, url: body.url }
    }
    if (response.status === 503 || body?.error === 'storage_not_configured') {
      unavailableUntilReload = true
      return { ok: false, reason: 'not_configured' }
    }
    return { ok: false, reason: 'upload_failed' }
  } catch {
    return { ok: false, reason: 'upload_failed' }
  }
}

export async function uploadImageDataUrl(
  dataUrl: string,
  kind: StorageAssetKind,
  accessToken?: string | null,
): Promise<StorageUploadResult> {
  const blob = dataUrlToBlob(dataUrl)
  if (!blob) return { ok: false, reason: 'upload_failed' }
  return uploadImageAsset(blob, kind, accessToken)
}

/** For tests: reset the per-page "R2 not configured" memo. */
export function resetStorageAvailabilityMemo(): void {
  unavailableUntilReload = false
}
