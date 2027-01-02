import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handleAnalysisRequest } from '../server/analysisHandler.js'
import { readAnalysisWorkerEnvironment } from '../server/analysisWorkerEnvironment.js'
import { triggerImmediateQueueProcessing } from '../server/analysisWorkerTrigger.js'

export const config = { api: { bodyParser: false } }

function requestOrigin(request: IncomingMessage): string {
  const configured = process.env.APP_ORIGIN?.trim()
  if (configured) return configured
  const origin = request.headers.origin
  if (typeof origin === 'string' && origin) return origin
  return `https://${request.headers.host ?? 'vercel.invalid'}`
}

/** Vercel Node function adapter; all provider and Supabase credentials remain server-side. */
export default async function analyze(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  const authorization = request.headers.authorization
  const contentLength = request.headers['content-length']
  const cookie = request.headers.cookie
  const origin = request.headers.origin
  const vipToken = request.headers['x-vip-token']
  if (typeof authorization === 'string') headers.set('authorization', authorization)
  if (typeof contentLength === 'string') headers.set('content-length', contentLength)
  if (typeof cookie === 'string') headers.set('cookie', cookie)
  if (typeof origin === 'string') headers.set('origin', origin)
  if (typeof vipToken === 'string') headers.set('x-vip-token', vipToken)

  const method = request.method ?? 'GET'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const body = hasBody ? Readable.toWeb(request) as ReadableStream<Uint8Array> : undefined
  let url = 'https://vercel.invalid/api/analyze'
  try {
    // Preserve the original request query string (?usage=1, ?job_id=...) so the
    // analysis handler can distinguish quota reads from job polls. Without it,
    // both GET ?usage=1 and GET ?job_id= fall into the invalid_request branch.
    const requestUrl = request.url ?? ''
    const queryIndex = requestUrl.indexOf('?')
    const path = queryIndex >= 0 ? `/api/analyze${requestUrl.slice(queryIndex)}` : '/api/analyze'
    url = new URL(path, requestOrigin(request)).toString()
  } catch {
    /* Keep the placeholder URL when the request origin cannot be parsed. */
  }
  const webRequest = new Request(url, {
    method,
    headers,
    body,
    ...(body ? { duplex: 'half' as const } : {}),
  })

  const result = await handleAnalysisRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    APP_ORIGIN: process.env.APP_ORIGIN,
    ADMIN_PRIORITY_EMAILS: process.env.ADMIN_PRIORITY_EMAILS,
    GUEST_QUOTA_SECRET: process.env.GUEST_QUOTA_SECRET,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
  })

  // The job row now exists. Process it immediately instead of waiting for a cron
  // trigger: on Vercel `waitUntil` keeps this function alive after the 202 is
  // sent; runtimes without post-response scheduling await the same pass below.
  if (result.status === 202) {
    let jobId: string | undefined
    try {
      const receipt: unknown = await result.clone().json()
      if (receipt && typeof receipt === 'object' && !Array.isArray(receipt)) {
        const value = (receipt as { job_id?: unknown }).job_id
        if (typeof value === 'string' && value.trim()) jobId = value.trim()
      }
    } catch {
      /* Missing receipt id: the worker falls back to the pending queue order. */
    }
    await triggerImmediateQueueProcessing(readAnalysisWorkerEnvironment(process.env), { jobId })
  }

  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
