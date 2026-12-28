import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleGiftClaimRequest, handleGiftValidateRequest } from '../server/giftHandler.js'
import { runNodeApi } from '../server/vercelRequest.js'

/** Vercel Node adapter for public gift validation (GET) and claim (POST). */
export default async function gift(request: IncomingMessage, response: ServerResponse): Promise<void> {
  await runNodeApi(request, response, (webRequest) => {
    if (webRequest.method === 'POST') {
      return handleGiftClaimRequest(webRequest, {
        SUPABASE_URL: process.env.SUPABASE_URL,
        SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      })
    }
    return handleGiftValidateRequest(webRequest, {
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    })
  })
}
