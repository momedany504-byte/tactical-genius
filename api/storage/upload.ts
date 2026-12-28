import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleStorageUploadRequest } from '../../server/storageHandler.js'
import { runNodeApi } from '../../server/vercelRequest.js'

/** Vercel Node adapter for the protected Cloudflare R2 image upload endpoint. */
export default async function storageUpload(request: IncomingMessage, response: ServerResponse): Promise<void> {
  await runNodeApi(request, response, (webRequest) => handleStorageUploadRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
  }))
}
