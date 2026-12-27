import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleCapabilityRequest } from '../server/capabilityHandler.js'

/** Vercel Node adapter for the server-verified `{ isAdmin }` capability check. */
export default async function capabilities(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  const authorization = request.headers.authorization
  if (typeof authorization === 'string') headers.set('authorization', authorization)
  const origin = request.headers.origin
  if (typeof origin === 'string') headers.set('origin', origin)

  let url = 'https://vercel.invalid/api/capabilities'
  try {
    const configured = process.env.APP_ORIGIN?.trim()
    const base = configured || (typeof origin === 'string' && origin ? origin : `https://${request.headers.host ?? 'vercel.invalid'}`)
    url = new URL('/api/capabilities', base).toString()
  } catch {
    /* Keep the placeholder URL when the request origin cannot be parsed. */
  }
  const webRequest = new Request(url, { method: request.method ?? 'GET', headers })
  const result = await handleCapabilityRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ADMIN_PRIORITY_EMAILS: process.env.ADMIN_PRIORITY_EMAILS,
  })
  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
