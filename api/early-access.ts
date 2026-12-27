import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handleEarlyAccessRequest } from '../server/earlyAccessHandler.js'

/** Vercel Node adapter for the Early Access registration endpoint. */
export default async function earlyAccess(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  for (const name of ['authorization', 'content-length', 'origin', 'x-forwarded-for', 'x-real-ip'] as const) {
    const value = request.headers[name]
    if (typeof value === 'string') headers.set(name, value)
  }
  const method = request.method ?? 'POST'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const body = hasBody ? Readable.toWeb(request) as ReadableStream<Uint8Array> : undefined
  let url = 'https://vercel.invalid/api/early-access'
  try {
    const configured = process.env.APP_ORIGIN?.trim()
    const origin = request.headers.origin
    const base = configured || (typeof origin === 'string' && origin ? origin : `https://${request.headers.host ?? 'vercel.invalid'}`)
    url = new URL('/api/early-access', base).toString()
  } catch {
    /* Keep the placeholder URL when the request origin cannot be parsed. */
  }
  const webRequest = new Request(url, {
    method,
    headers,
    body,
    ...(body ? { duplex: 'half' as const } : {}),
  })
  const result = await handleEarlyAccessRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    APP_ORIGIN: process.env.APP_ORIGIN,
  })
  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
