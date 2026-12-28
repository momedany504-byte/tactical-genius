import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleGiftSessionRequest } from '../../server/giftHandler.js'
import { runNodeApi } from '../../server/vercelRequest.js'

/** Vercel Node adapter for the single-active-session hint on gifted Pro accounts. */
export default async function giftSession(request: IncomingMessage, response: ServerResponse): Promise<void> {
  await runNodeApi(request, response, (webRequest) => handleGiftSessionRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }))
}
