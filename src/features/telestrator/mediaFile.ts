/** Client-only media validation and sizing helpers for the telestrator. Pure module. */

/** Hard client-side size limit. Larger files are rejected before any object URL is created. */
export const MAX_MEDIA_BYTES = 200 * 1024 * 1024

/** Value for the file input's `accept` attribute. MP4/WebM video and PNG/JPEG/WebP images only. */
export const MEDIA_ACCEPT = 'video/mp4,video/webm,image/png,image/jpeg,image/webp'

export type MediaKind = 'video' | 'image'
export type MediaValidationError = 'unsupported-type' | 'too-large' | 'empty'

export interface MediaFileLike {
  readonly name: string
  readonly type: string
  readonly size: number
}

const VIDEO_MIME_TYPES: ReadonlySet<string> = new Set(['video/mp4', 'video/webm'])
const IMAGE_MIME_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp'])
const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set(['mp4', 'webm'])
const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set(['png', 'jpg', 'jpeg', 'webp'])

function baseMimeType(type: string): string {
  return (type.split(';')[0] ?? '').trim().toLowerCase()
}

/**
 * Classifies an accepted video or image file. MIME type is authoritative; the
 * extension is consulted only when the browser did not supply a usable type.
 */
export function classifyMediaFile(file: Pick<MediaFileLike, 'name' | 'type'>): MediaKind | null {
  const mime = baseMimeType(file.type)
  if (VIDEO_MIME_TYPES.has(mime)) return 'video'
  if (IMAGE_MIME_TYPES.has(mime)) return 'image'
  if (mime === '' || mime === 'application/octet-stream') {
    const extension = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
    if (!extension) return null
    if (VIDEO_EXTENSIONS.has(extension)) return 'video'
    if (IMAGE_EXTENSIONS.has(extension)) return 'image'
  }
  return null
}

/** Returns the local validation error for a chosen file, or null when it is acceptable. */
export function validateMediaFile(
  file: MediaFileLike,
  maxBytes: number = MAX_MEDIA_BYTES,
): MediaValidationError | null {
  if (!classifyMediaFile(file)) return 'unsupported-type'
  if (!Number.isFinite(file.size) || file.size <= 0) return 'empty'
  if (file.size > maxBytes) return 'too-large'
  return null
}

/** Compact human-readable byte size used next to the loaded media name. */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB'] as const
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  const digits = exponent === 0 || value >= 100 ? 0 : 1
  return `${value.toFixed(digits)} ${units[exponent] ?? 'B'}`
}
