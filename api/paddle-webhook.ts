import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handlePaddleWebhookRequest } from '../server/paddleWebhook.js'

/** Paddle requires the exact raw request bytes for HMAC signature verification. */
export const config = { api: { bodyParser: false } }

export default async function paddleWebhook(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  for (const name of ['content-type', 'content-length', 'paddle-signature'] as const) {
    const value = request.headers[name]
    if (typeof value === 'string') headers.set(name, value)
  }
  const method = request.method ?? 'POST'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const body = hasBody ? Readable.toWeb(request) as ReadableStream<Uint8Array> : undefined
  const webRequest = new Request('https://vercel.invalid/api/paddle-webhook', {
    method,
    headers,
    body,
    ...(body ? { duplex: 'half' as const } : {}),
  })
  const result = await handlePaddleWebhookRequest(webRequest, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    PADDLE_WEBHOOK_SECRET: process.env.PADDLE_WEBHOOK_SECRET,
    PADDLE_PACK_PRICE_ID: process.env.PADDLE_PACK_PRICE_ID,
    PADDLE_PRO_PRICE_ID: process.env.PADDLE_PRO_PRICE_ID,
  })
  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await result.arrayBuffer()))
}
