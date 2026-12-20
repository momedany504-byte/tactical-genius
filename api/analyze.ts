import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handleAnalysisRequest } from '../server/analysisHandler.js'

export const config = { api: { bodyParser: false } }

/** Vercel Node function adapter; all provider and Supabase credentials remain server-side. */
export default async function analyze(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  const authorization = request.headers.authorization
  const contentLength = request.headers['content-length']
  if (typeof authorization === 'string') headers.set('authorization', authorization)
  if (typeof contentLength === 'string') headers.set('content-length', contentLength)

  const method = request.method ?? 'GET'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const body = hasBody ? Readable.toWeb(request) as ReadableStream<Uint8Array> : undefined
  const webRequest = new Request('https://vercel.invalid/api/analyze', {
    method,
    headers,
    body,
    ...(body ? { duplex: 'half' as const } : {}),
  })

  const result = await handleAnalysisRequest(webRequest, {
    AI_PROVIDER_URL: process.env.AI_PROVIDER_URL,
    AI_PROVIDER_API_KEY: process.env.AI_PROVIDER_API_KEY,
    AI_PROVIDER_MODEL: process.env.AI_PROVIDER_MODEL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    APP_ORIGIN: process.env.APP_ORIGIN,
  })

  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
