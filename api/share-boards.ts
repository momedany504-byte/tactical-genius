import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handleShareBoardsRequest } from '../server/shareBoardsHandler.js'

/** Server-verified Share Link creation + public read for /share/:id. */
export const config = { api: { bodyParser: false } }

export default async function shareBoards(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  for (const name of ['authorization', 'content-length', 'origin', 'content-type'] as const) {
    const value = request.headers[name]
    if (typeof value === 'string') headers.set(name, value)
  }
  const method = request.method ?? 'GET'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const body = hasBody ? Readable.toWeb(request) as ReadableStream<Uint8Array> : undefined
  let url = 'https://vercel.invalid/api/share-boards'
  try {
    const configured = process.env.APP_ORIGIN?.trim()
    const origin = request.headers.origin
    const base = configured || (typeof origin === 'string' && origin ? origin : `https://${request.headers.host ?? 'vercel.invalid'}`)
    url = new URL(`/api/share-boards${request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : ''}`, base).toString()
  } catch { /* Keep the placeholder URL. */ }
  const webRequest = new Request(url, {
    method,
    headers,
    body,
    ...(body ? { duplex: 'half' as const } : {}),
  })
  const result = await handleShareBoardsRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ADMIN_PRIORITY_EMAILS: process.env.ADMIN_PRIORITY_EMAILS,
    APP_ORIGIN: process.env.APP_ORIGIN,
  })
  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
