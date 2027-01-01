import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import analyze from '../../../../api/analyze'
import processQueue from '../../../../api/worker/process-queue'
import { makeTacticalOutput } from '@/test/analysisFixture'

const BASE = 'https://supabase.example.test'
const APP_ORIGIN = 'https://app.example.test'
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
const REQUEST_CONTEXT_SYMBOL = Symbol.for('@vercel/request-context')

interface RecordedCall {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

interface CapturedResponse {
  statusCode: number
  headers: Map<string, string | number | readonly string[]>
  body: Buffer
}

function createServerResponse(): { response: ServerResponse; result: Promise<CapturedResponse> } {
  const headers = new Map<string, string | number | readonly string[]>()
  let body = Buffer.alloc(0)
  let resolveResult: (captured: CapturedResponse) => void = () => {}
  const result = new Promise<CapturedResponse>((resolve) => {
    resolveResult = resolve
  })
  const response = {
    statusCode: 200,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name.toLowerCase(), value)
    },
    end(chunk?: unknown) {
      body = chunk === undefined || chunk === null
        ? Buffer.alloc(0)
        : Buffer.from(chunk as Uint8Array | string)
      resolveResult({ statusCode: response.statusCode, headers, body })
    },
  } as unknown as ServerResponse
  return { response, result }
}

function incomingJsonRequest(body: unknown, headers: Record<string, string>): IncomingMessage {
  const encoded = Buffer.from(JSON.stringify(body), 'utf8')
  const request = Readable.from([encoded]) as unknown as IncomingMessage & Readable
  request.method = 'POST'
  request.headers = {
    'content-type': 'application/json',
    'content-length': String(encoded.byteLength),
    ...headers,
  }
  return request
}

function incomingGetRequest(url: string, headers: Record<string, string> = {}): IncomingMessage {
  const request = Readable.from([]) as unknown as IncomingMessage & Readable
  request.method = 'GET'
  request.url = url
  request.headers = headers
  return request
}

function samplePayload(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    sessionName: 'Test session',
    format: '11-a-side',
    matchFormat: '11v11',
    workspace: { id: 'workspace-1' },
    facts: [],
    language: 'en',
    teams: {
      home: {
        name: 'Home',
        formation: '4-3-3',
        players: [
          { id: 'player-1', name: 'Ali Hassan', number: 9, role: 'Pressing Striker', position: 'ST', slot: 'ST', duty: 'attack', x: 0.5, y: 0.5 },
        ],
      },
      away: {
        name: 'Away',
        formation: '4-4-2',
        players: [
          { id: 'player-2', name: 'Omar Saleh', number: 4, role: 'Deep-Lying Playmaker', position: 'CM', slot: 'CM', duty: 'support', x: 0.4, y: 0.5 },
        ],
      },
    },
    equipment: [],
  }
}

function chatResponse(): Response {
  return Response.json({ choices: [{ message: { content: JSON.stringify(makeTacticalOutput()) } }] })
}

function createBackend(options: { provider?: () => Response | Promise<Response> } = {}) {
  const calls: RecordedCall[] = []
  let insertedPayload: unknown = { schemaVersion: 1, language: 'en' }
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = Object.fromEntries(new Headers(init?.headers).entries())
    let body: unknown = null
    if (typeof init?.body === 'string') {
      try { body = JSON.parse(init.body) } catch { body = init.body }
    }
    calls.push({ url, method, headers, body })

    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'user-1', email: 'admin@example.test' })
    if (url.startsWith(`${BASE}/rest/v1/analysis_queue`)) {
      if (method === 'POST') {
        insertedPayload = (body as { payload?: unknown } | null)?.payload ?? insertedPayload
        return Response.json([{ id: 'job-1', ...(body as Record<string, unknown>) }], { status: 201 })
      }
      if (method === 'GET' && url.includes('status=eq.pending') && url.includes('order=')) {
        return Response.json([{ id: 'job-1', priority: 0, status: 'pending', attempts: 0, payload: insertedPayload }])
      }
      if (method === 'GET' && url.includes('status=eq.pending')) {
        return Response.json([])
      }
      if (method === 'PATCH' && url.includes('status=eq.pending')) {
        return Response.json([{ id: 'job-1', priority: 0, status: 'processing', attempts: 1, payload: insertedPayload }])
      }
      if (method === 'PATCH') return new Response(null, { status: 204 })
      if (method === 'GET') return Response.json([])
      return new Response('unexpected queue request', { status: 500 })
    }
    if (url.startsWith(`${BASE}/rest/v1/guest_analysis_usage`)) {
      if (method === 'POST') return Response.json([{ id: 'usage-1' }], { status: 201 })
      return new Response('unexpected usage request', { status: 500 })
    }
    if (url.startsWith(`${BASE}/rest/v1/provider_health`)) {
      if (method === 'GET') return Response.json([])
      if (method === 'POST') return new Response(null, { status: 201 })
    }
    if (url === GEMINI_URL) return options.provider ? options.provider() : chatResponse()
    return new Response(`unexpected request ${method} ${url}`, { status: 500 })
  })
  return { fetcher: fetcher as unknown as typeof fetch, calls }
}

function stubServerEnv(): void {
  vi.stubEnv('SUPABASE_URL', BASE)
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-secret')
  vi.stubEnv('APP_ORIGIN', APP_ORIGIN)
  vi.stubEnv('ADMIN_PRIORITY_EMAILS', 'admin@example.test')
  vi.stubEnv('GUEST_QUOTA_SECRET', 'guest-cookie-secret-for-tests')
  vi.stubEnv('CRON_SECRET', 'cron-secret')
  vi.stubEnv('GEMINI_API_KEY', 'gemini-key')
  for (const key of [
    'GROQ_API_KEY',
    'CEREBRAS_API_KEY',
    'MISTRAL_API_KEY',
    'OPENROUTER_API_KEY',
    'GITHUB_MODELS_TOKEN',
    'CLOUDFLARE_ACCOUNT_ID',
    'CLOUDFLARE_API_TOKEN',
  ]) {
    vi.stubEnv(key, '')
  }
}

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[REQUEST_CONTEXT_SYMBOL]
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Vercel function adapters', () => {
  it('/api/worker/process-queue returns HTTP 200 and updates analysis_queue to completed', async () => {
    stubServerEnv()
    const backend = createBackend()
    vi.stubGlobal('fetch', backend.fetcher)
    const { response, result } = createServerResponse()

    await processQueue(
      { method: 'POST', headers: { authorization: 'Bearer cron-secret' } } as IncomingMessage,
      response,
    )

    const captured = await result
    expect(captured.statusCode).toBe(200)
    expect(JSON.parse(captured.body.toString('utf8'))).toEqual({
      processed: 1,
      job_id: 'job-1',
      status: 'completed',
      provider_used: 'gemini',
    })
    const update = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(update?.body).toMatchObject({ status: 'completed', provider_used: 'gemini' })
  })

  it('/api/worker/process-queue returns HTTP 200 and updates analysis_queue to failed when providers fail', async () => {
    stubServerEnv()
    const backend = createBackend({ provider: () => new Response('provider unavailable', { status: 503 }) })
    vi.stubGlobal('fetch', backend.fetcher)
    const { response, result } = createServerResponse()

    await processQueue(
      { method: 'POST', headers: { authorization: 'Bearer cron-secret' } } as IncomingMessage,
      response,
    )

    const captured = await result
    expect(captured.statusCode).toBe(200)
    const body = JSON.parse(captured.body.toString('utf8')) as { status?: string; processed?: number }
    expect(body).toMatchObject({ processed: 1, status: 'failed' })
    const update = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(update?.body).toMatchObject({ status: 'failed' })
  })

  it('/api/analyze runs one worker pass inline after insert when waitUntil is unavailable', async () => {
    stubServerEnv()
    delete (globalThis as Record<symbol, unknown>)[REQUEST_CONTEXT_SYMBOL]
    const backend = createBackend()
    vi.stubGlobal('fetch', backend.fetcher)
    const { response, result } = createServerResponse()

    await analyze(
      incomingJsonRequest(samplePayload(), {
        authorization: 'Bearer user-token',
        origin: APP_ORIGIN,
      }),
      response,
    )

    const captured = await result
    expect(captured.statusCode).toBe(202)
    expect(JSON.parse(captured.body.toString('utf8'))).toEqual({ job_id: 'job-1', remaining_today: 2, remaining_guest: 2, limit: 3 })

    const insertIndex = backend.calls.findIndex((call) => call.method === 'POST' && call.url === `${BASE}/rest/v1/analysis_queue`)
    const pendingReadIndex = backend.calls.findIndex((call) => call.method === 'GET' && call.url.includes('status=eq.pending'))
    expect(insertIndex).toBeGreaterThan(-1)
    expect(pendingReadIndex).toBeGreaterThan(-1)
    expect(pendingReadIndex).toBeLessThan(insertIndex)
    const update = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(update?.body).toMatchObject({ status: 'completed', provider_used: 'gemini' })
  })

  it('/api/analyze returns 202 before background processing finishes when Vercel waitUntil is available', async () => {
    stubServerEnv()
    let releaseProvider: (response: Response) => void = () => {}
    const providerGate = new Promise<Response>((resolve) => {
      releaseProvider = resolve
    })
    const backend = createBackend({ provider: () => providerGate })
    vi.stubGlobal('fetch', backend.fetcher)
    const tasks: Promise<unknown>[] = []
    const waitUntil = vi.fn((task: Promise<unknown>) => {
      tasks.push(task)
    })
    ;(globalThis as Record<symbol, unknown>)[REQUEST_CONTEXT_SYMBOL] = { get: () => ({ waitUntil }) }
    const { response, result } = createServerResponse()

    await analyze(
      incomingJsonRequest(samplePayload(), {
        authorization: 'Bearer user-token',
        origin: APP_ORIGIN,
      }),
      response,
    )

    const captured = await result
    expect(captured.statusCode).toBe(202)
    expect(JSON.parse(captured.body.toString('utf8'))).toEqual({ job_id: 'job-1', remaining_today: 2, remaining_guest: 2, limit: 3 })
    expect(waitUntil).toHaveBeenCalledTimes(1)
    expect(tasks).toHaveLength(1)
    expect(backend.calls.some((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)).toBe(false)

    releaseProvider(chatResponse())
    await expect(tasks[0]).resolves.toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'gemini' })
    const update = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(update?.body).toMatchObject({ status: 'completed', provider_used: 'gemini' })
  })

  it('/api/analyze GET ?usage=1 returns the guest quota mirror (query string preserved)', async () => {
    stubServerEnv()
    const backend = createBackend()
    vi.stubGlobal('fetch', backend.fetcher)
    const { response, result } = createServerResponse()

    await analyze(incomingGetRequest('/api/analyze?usage=1', { origin: APP_ORIGIN }), response)

    const captured = await result
    expect(captured.statusCode).toBe(200)
    expect(JSON.parse(captured.body.toString('utf8'))).toMatchObject({
      remaining_guest: 3,
      remaining_today: 3,
      limit: 3,
      isAdmin: false,
    })
  })

  it('/api/analyze GET ?job_id= with a malformed id still returns 400 invalid_request', async () => {
    stubServerEnv()
    const backend = createBackend()
    vi.stubGlobal('fetch', backend.fetcher)
    const { response, result } = createServerResponse()

    await analyze(incomingGetRequest('/api/analyze?job_id=not-a-uuid', { origin: APP_ORIGIN }), response)

    const captured = await result
    expect(captured.statusCode).toBe(400)
    expect(JSON.parse(captured.body.toString('utf8'))).toEqual({ error: 'invalid_request' })
  })

  it('/api/analyze GET ?job_id= with a valid uuid gets past the invalid_request check', async () => {
    stubServerEnv()
    const backend = createBackend()
    vi.stubGlobal('fetch', backend.fetcher)
    const { response, result } = createServerResponse()

    await analyze(
      incomingGetRequest(
        '/api/analyze?job_id=11111111-1111-4111-8111-111111111111',
        { origin: APP_ORIGIN },
      ),
      response,
    )

    const captured = await result
    // No guest cookie is set, so this is unauthorized *after* the UUID validation
    // passes — it must never be 400 invalid_request from a dropped query string.
    expect(captured.statusCode).not.toBe(400)
  })
})
