import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handleBroadcastCapabilityRequest } from '../server/broadcastCapabilityHandler.js'

export const config = { api: { bodyParser: false } }

export default async function broadcastCapability(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = new Headers()
  for (const name of ['authorization', 'origin', 'content-type', 'content-length']) {
    const value = request.headers[name]
    if (typeof value === 'string') headers.set(name, value)
  }
  const method = request.method ?? 'GET'
  const stream = method !== 'GET' && method !== 'HEAD' ? Readable.toWeb(request) as ReadableStream<Uint8Array> : undefined
  const result = await handleBroadcastCapabilityRequest(new Request(`https://${request.headers.host ?? 'vercel.invalid'}/api/broadcast-capability`, {
    method,
    headers,
    ...(stream ? { body: stream, duplex: 'half' as const } : {}),
  }), process.env)
  response.statusCode = result.status
  result.headers.forEach((value, key) => response.setHeader(key, value))
  response.end(await result.text())
}
