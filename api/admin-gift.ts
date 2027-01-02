import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleAdminGiftRequest } from '../server/adminGiftHandler.js'
import { handleAdminGiftCodesRequest } from '../server/adminGiftCodesHandler.js'
import { runNodeApi } from '../server/vercelRequest.js'

/** Vercel Node adapter for the admin-only gift endpoints.
 *
 * Routes /api/admin-gift (invites) and /api/admin-gift-codes (codes) through a
 * single Serverless Function to stay within the Hobby plan limit of 12
 * functions. Vercel rewrites /api/admin-gift-codes to /api/admin-gift?__section=codes
 * in vercel.json.
 */
export default async function adminGift(request: IncomingMessage, response: ServerResponse): Promise<void> {
  await runNodeApi(request, response, (webRequest) => {
    const section = new URL(webRequest.url).searchParams.get('__section')
    if (section === 'codes') {
      return handleAdminGiftCodesRequest(webRequest, {
        SUPABASE_URL: process.env.SUPABASE_URL,
        SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        APP_ORIGIN: process.env.APP_ORIGIN,
      })
    }
    return handleAdminGiftRequest(webRequest, {
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      APP_ORIGIN: process.env.APP_ORIGIN,
    })
  })
}
