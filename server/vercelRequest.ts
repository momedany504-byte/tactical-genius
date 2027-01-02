/**
 * Small, dependency-free bridge between Vercel's Node.js function signature
 * (IncomingMessage / ServerResponse) and the Web Request / Response objects
 * used by every handler in `server/`.
 *
 * Vercel may pre-parse the body and expose it as `request.body` before the
 * function runs. Reading only the stream in that situation produces an empty
 * body (a frequent cause of "invalid JSON" failures on Vercel), so the body is
 * taken from `request.body` when present and from the stream otherwise.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'

interface NodeRequestWithBody extends IncomingMessage {
  body?: unknown
}

const FORWARDED_HEADERS = new Set([
  'authorization',
  'content-type',
  'cookie',
  'origin',
  'x-admin-secret',
  'x-asset-kind',
  'x-file-name',
  'x-forwarded-for',
  'x-real-ip',
])

export type NodeBodyRead = { ok: true; body: Buffer | null } | { ok: false; tooLarge: true }

function bodyFromPreset(value: unknown, limit: number): NodeBodyRead {
  let buffer: Buffer
  if (typeof value === 'string') buffer = Buffer.from(value, 'utf8')
  else if (Buffer.isBuffer(value)) buffer = value
  else if (value instanceof Uint8Array) buffer = Buffer.from(value)
  else {
    try { buffer = Buffer.from(JSON.stringify(value), 'utf8') } catch { return { ok: true, body: null } }
  }
  return buffer.byteLength > limit ? { ok: false, tooLarge: true } : { ok: true, body: buffer }
}

export async function readNodeRequestBody(
  request: NodeRequestWithBody,
  limit = 4_500_000,
): Promise<NodeBodyRead> {
  if (request.method === 'GET' || request.method === 'HEAD') return { ok: true, body: null }
  if (request.body !== undefined && request.body !== null) return bodyFromPreset(request.body, limit)

  return new Promise<NodeBodyRead>((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    let tooLarge = false
    let settled = false
    const finish = (result: NodeBodyRead) => {
      if (settled) return
      settled = true
      request.off('data', onData)
      request.off('end', onEnd)
      request.off('error', onError)
      request.off('aborted', onAborted)
      resolve(result)
    }
    const onData = (chunk: Buffer | string) => {
      if (tooLarge) return
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += buffer.byteLength
      if (size > limit) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(buffer)
    }
    const onEnd = () => finish(tooLarge
      ? { ok: false, tooLarge: true }
      : { ok: true, body: chunks.length ? Buffer.concat(chunks, size) : null })
    // A body already consumed by the platform yields no readable stream.
    // Treat it as empty; the handler returns a clear 400.
    const onError = () => finish({ ok: true, body: null })
    const onAborted = () => finish({ ok: true, body: null })
    request.on('data', onData)
    request.on('end', onEnd)
    request.on('error', onError)
    request.on('aborted', onAborted)
    if (request.readableEnded) onEnd()
    else request.resume()
  })
}

function requestOrigin(request: IncomingMessage, configuredOrigin?: string): string {
  const configured = configuredOrigin?.trim()
  if (configured) {
    try { return new URL(configured).origin } catch { /* fall through to request headers */ }
  }
  const origin = request.headers.origin
  if (typeof origin === 'string' && origin) {
    try { return new URL(origin).origin } catch { /* fall through */ }
  }
  const host = request.headers.host
  return host ? `https://${host}` : 'http://localhost'
}

/**
 * Builds a Web Request for a server handler. Only the headers the handlers
 * actually inspect are forwarded; hop-by-hop and platform-internal headers
 * (and content-length, which would be stale after re-serialising a parsed
 * body) are deliberately dropped.
 */
export async function toWebRequest(
  request: NodeRequestWithBody,
  pathname: string,
  options: { origin?: string; bodyLimit?: number } = {},
): Promise<Request | Response> {
  const method = (request.method ?? 'GET').toUpperCase()
  const body = await readNodeRequestBody(request, options.bodyLimit)
  if (!body.ok) {
    return new Response(JSON.stringify({ error: 'payload_too_large' }), {
      status: 413,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    if (!FORWARDED_HEADERS.has(name) || value === undefined) continue
    if (Array.isArray(value)) headers.set(name, value.join(', '))
    else headers.set(name, value)
  }
  const url = new URL(pathname, requestOrigin(request, options.origin)).toString()
  return new Request(url, {
    method,
    headers,
    ...(body.body && method !== 'GET' && method !== 'HEAD' ? { body: new Uint8Array(body.body) } : {}),
  })
}

export async function sendWebResponse(response: ServerResponse, result: Response): Promise<void> {
  response.statusCode = result.status
  result.headers.forEach((value, name) => {
    if (name.toLowerCase() === 'set-cookie') return
    response.setHeader(name, value)
  })
  response.end(Buffer.from(await result.arrayBuffer()))
}

export function nodeErrorResponse(response: ServerResponse, status = 500, error = 'server_error'): void {
  if (response.headersSent) {
    try { response.end() } catch { /* The response was already closed. */ }
    return
  }
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify({ ok: false, error }))
}

/** Standard `try/catch` wrapper so a thrown handler still returns JSON. */
export async function runNodeApi(
  request: NodeRequestWithBody,
  response: ServerResponse,
  handler: (webRequest: Request) => Promise<Response>,
): Promise<void> {
  try {
    const nodeUrl = new URL(request.url ?? '/', 'https://vercel.invalid')
    const webRequest = await toWebRequest(request, `${nodeUrl.pathname}${nodeUrl.search}`, {
      origin: process.env.APP_ORIGIN,
    })
    if (webRequest instanceof Response) {
      await sendWebResponse(response, webRequest)
      return
    }
    await sendWebResponse(response, await handler(webRequest))
  } catch (error) {
    console.error('[api] unhandled server error', error instanceof Error ? error.message : error)
    nodeErrorResponse(response)
  }
}
