import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleEarlyAccessRequest } from '../server/earlyAccessHandler.js'
import { runNodeApi } from '../server/vercelRequest.js'

/**
 * Vercel Node adapter for the Early Access registration endpoint.
 *
 * `runNodeApi` also handles bodies that Vercel has pre-parsed onto
 * `request.body`; the previous stream-only adapter silently lost those bodies
 * and produced confusing 400 responses in production.
 */
export default async function earlyAccess(request: IncomingMessage, response: ServerResponse): Promise<void> {
  await runNodeApi(request, response, (webRequest) => handleEarlyAccessRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    APP_ORIGIN: process.env.APP_ORIGIN,
  }))
}
