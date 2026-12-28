/**
 * Cloudflare R2 object storage (S3-compatible API).
 *
 * Server-only. Credentials are read from non-VITE_ environment variables and
 * never leave this module. When any required variable is missing the caller
 * falls back to the existing inline/local storage behaviour.
 */
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

export interface R2Environment {
  R2_ACCOUNT_ID?: string
  R2_ACCESS_KEY_ID?: string
  R2_SECRET_ACCESS_KEY?: string
  R2_BUCKET_NAME?: string
  R2_PUBLIC_URL?: string
}

export interface R2Config {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucketName: string
  publicUrl: string
}

export interface R2UploadInput {
  key: string
  body: Uint8Array
  contentType: string
  cacheControl?: string
}

export interface R2Uploader {
  upload(input: R2UploadInput): Promise<{ url: string }>
}

/** Returns null when R2 is not fully configured. Never throws. */
export function readR2Config(env: R2Environment): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID?.trim() ?? ''
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? ''
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? ''
  const bucketName = env.R2_BUCKET_NAME?.trim() ?? ''
  const rawPublicUrl = env.R2_PUBLIC_URL?.trim() ?? ''
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !rawPublicUrl) return null
  try {
    const url = new URL(rawPublicUrl)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl: rawPublicUrl.replace(/\/+$/, '') }
  } catch {
    return null
  }
}

export function r2Configured(env: R2Environment): boolean {
  return readR2Config(env) !== null
}

export function r2Endpoint(accountId: string): string {
  return `https://${accountId.trim()}.r2.cloudflarestorage.com`
}

/** Public URL for an object key, preserving `/` separators. */
export function r2PublicObjectUrl(publicUrl: string, key: string): string {
  const encoded = key.split('/').map((segment) => encodeURIComponent(segment)).join('/')
  return `${publicUrl.replace(/\/+$/, '')}/${encoded}`
}

export function createR2Client(config: R2Config): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: r2Endpoint(config.accountId),
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    forcePathStyle: true,
    // R2 does not need the flexible checksums the newest SDK sends by default.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })
}

export function createR2Uploader(config: R2Config, client: S3Client = createR2Client(config)): R2Uploader {
  return {
    async upload(input) {
      await client.send(new PutObjectCommand({
        Bucket: config.bucketName,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        ...(input.cacheControl ? { CacheControl: input.cacheControl } : {}),
      }))
      return { url: r2PublicObjectUrl(config.publicUrl, input.key) }
    },
  }
}
