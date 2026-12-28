import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleAdminGiftRequest } from '../server/adminGiftHandler.js'
import { runNodeApi } from '../server/vercelRequest.js'

/** Vercel Node adapter for the admin-only one-time gift link manager. */
export default async function adminGift(request: IncomingMessage, response: ServerResponse): Promise<void> {
  await runNodeApi(request, response, (webRequest) => handleAdminGiftRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    APP_ORIGIN: process.env.APP_ORIGIN,
  }))
}
