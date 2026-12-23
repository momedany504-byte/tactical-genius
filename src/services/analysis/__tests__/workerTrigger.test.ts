import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AnalysisWorkerEnvironment } from '../../../../server/analysisWorker'
import { triggerImmediateQueueProcessing } from '../../../../server/analysisWorkerTrigger'
import { makeTacticalOutput } from '@/test/analysisFixture'

const BASE = 'https://supabase.example.test'
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
const REQUEST_CONTEXT_SYMBOL = Symbol.for('@vercel/request-context')

interface RecordedCall {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

interface BackendOptions {
  pending?: unknown[][]
  health?: unknown[]
  provider?: (url: string) => Response | Promise<Response>
}

function workerEnv(overrides: Partial<AnalysisWorkerEnvironment> = {}): AnalysisWorkerEnvironment {
  return {
    SUPABASE_URL: BASE,
    SUPABASE_SERVICE_ROLE_KEY: 'service-secret',
    CRON_SECRET: 'cron-secret',
    GEMINI_API_KEY: 'gemini-key',
    ...overrides,
  }
}

function jobRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'job-1',
    priority: 2,
    status: 'pending',
    attempts: 0,
    payload: { schemaVersion: 1, language: 'en', sessionId: 'session-1' },
    ...overrides,
  }
}

function chatResponse(): Response {
  return Response.json({ choices: [{ message: { content: JSON.stringify(makeTacticalOutput()) } }] })
}

function createBackend(options: BackendOptions = {}) {
  const calls: RecordedCall[] = []
  const pendingQueue = [...(options.pending ?? [[jobRow()]])]
  let lastCandidate: Record<string, unknown> | null = null
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = Object.fromEntries(new Headers(init?.headers).entries())
    let body: unknown = null
    if (typeof init?.body === 'string') {
      try { body = JSON.parse(init.body) } catch { body = init.body }
    }
    calls.push({ url, method, headers, body })

    if (url.startsWith(`${BASE}/rest/v1/analysis_queue`)) {
      if (method === 'GET' && url.includes('status=eq.pending')) {
        const rows = pendingQueue.shift() ?? []
        lastCandidate = rows[0] && typeof rows[0] === 'object' ? (rows[0] as Record<string, unknown>) : null
        return Response.json(rows)
      }
      if (method === 'PATCH' && url.includes('status=eq.pending')) {
        return Response.json(lastCandidate ? [{ ...lastCandidate, ...(body as Record<string, unknown>) }] : [])
      }
      if (method === 'PATCH') return new Response(null, { status: 204 })
      return new Response('unexpected queue request', { status: 500 })
    }
    if (url.startsWith(`${BASE}/rest/v1/provider_health`)) {
      if (method === 'GET') return Response.json(options.health ?? [])
      if (method === 'POST') return new Response(null, { status: 201 })
    }
    if (options.provider) return options.provider(url)
    return new Response('unexpected external request', { status: 500 })
  })
  return { fetcher: fetcher as unknown as typeof fetch, calls }
}

function setRequestContext(context: { waitUntil?: (task: Promise<unknown>) => void } | undefined): void {
  const store = globalThis as Record<symbol, unknown>
  if (context === undefined) {
    delete store[REQUEST_CONTEXT_SYMBOL]
    return
  }
  store[REQUEST_CONTEXT_SYMBOL] = { get: () => context }
}

afterEach(() => {
  setRequestContext(undefined)
  vi.restoreAllMocks()
})

describe('immediate post-enqueue queue processing', () => {
  it('awaits one worker pass inline when no Vercel request context exists', async () => {
    setRequestContext(undefined)
    const backend = createBackend({ provider: (url) => (url === GEMINI_URL ? chatResponse() : new Response('unexpected', { status: 500 })) })
    const logger = { error: vi.fn(), warn: vi.fn() }

    const summary = await triggerImmediateQueueProcessing(workerEnv(), { fetcher: backend.fetcher, logger })

    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'gemini' })
    expect(backend.calls.some((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)).toBe(true)
    const saved = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(saved?.body).toMatchObject({ status: 'completed', provider_used: 'gemini' })
    expect(logger.error).not.toHaveBeenCalled()
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it('schedules the worker pass through @vercel/functions waitUntil when a request context exists', async () => {
    const tasks: Promise<unknown>[] = []
    const waitUntil = vi.fn((task: Promise<unknown>) => {
      tasks.push(task)
    })
    setRequestContext({ waitUntil })
    const backend = createBackend({ provider: (url) => (url === GEMINI_URL ? chatResponse() : new Response('unexpected', { status: 500 })) })
    const logger = { error: vi.fn(), warn: vi.fn() }

    const summary = await triggerImmediateQueueProcessing(workerEnv(), { fetcher: backend.fetcher, logger })

    expect(summary).toBeNull()
    expect(waitUntil).toHaveBeenCalledTimes(1)
    expect(tasks).toHaveLength(1)
    await expect(tasks[0]).resolves.toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'gemini' })
    const saved = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(saved?.body).toMatchObject({ status: 'completed', provider_used: 'gemini' })
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('logs a failed job summary clearly and redacts provider credentials', async () => {
    setRequestContext(undefined)
    const backend = createBackend({
      provider: (url) => {
        if (url === GEMINI_URL) return new Response('provider rejected Bearer gemini-key', { status: 429 })
        return new Response('unexpected', { status: 500 })
      },
    })
    const logger = { error: vi.fn(), warn: vi.fn() }

    const summary = await triggerImmediateQueueProcessing(workerEnv(), { fetcher: backend.fetcher, logger })

    expect(summary?.status).toBe('failed')
    expect(logger.error).toHaveBeenCalledTimes(1)
    const message = String(logger.error.mock.calls[0]?.[0] ?? '')
    expect(message).toContain('[analyze] Immediate queue processing failed for job job-1:')
    expect(message).toContain('All analysis providers failed.')
    expect(message).not.toContain('gemini-key')
    expect(message).toContain('[REDACTED]')
    const saved = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(saved?.body).toMatchObject({ status: 'failed' })
  })

  it('warns clearly when every provider is cooling down and the job is deferred', async () => {
    setRequestContext(undefined)
    const future = new Date(Date.now() + 45_000).toISOString()
    const backend = createBackend({
      health: [{ provider_name: 'gemini', status: 'cooldown', cooldown_until: future }],
      provider: () => new Response('should not be called', { status: 500 }),
    })
    const logger = { error: vi.fn(), warn: vi.fn() }

    const summary = await triggerImmediateQueueProcessing(workerEnv(), { fetcher: backend.fetcher, logger })

    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'deferred', provider_used: null })
    expect(logger.error).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(String(logger.warn.mock.calls[0]?.[0] ?? '')).toContain('deferred job job-1')
    const saved = backend.calls.find((call) => call.method === 'PATCH' && call.url === `${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(saved?.body).toMatchObject({ status: 'pending' })
  })

  it('catches thrown worker errors, logs them without rejecting and returns null', async () => {
    setRequestContext(undefined)
    const logger = { error: vi.fn(), warn: vi.fn() }
    const backend = createBackend()

    const summary = await triggerImmediateQueueProcessing(
      workerEnv({ SUPABASE_SERVICE_ROLE_KEY: undefined }),
      { fetcher: backend.fetcher, logger },
    )

    expect(summary).toBeNull()
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(String(logger.error.mock.calls[0]?.[0] ?? '')).toContain('[analyze] Immediate queue processing threw an error: Queue worker is not configured.')
  })

  it('falls back to awaiting the pass when waitUntil scheduling throws', async () => {
    setRequestContext({
      waitUntil: () => {
        throw new Error('waitUntil unavailable')
      },
    })
    const backend = createBackend({ provider: (url) => (url === GEMINI_URL ? chatResponse() : new Response('unexpected', { status: 500 })) })
    const logger = { error: vi.fn(), warn: vi.fn() }

    const summary = await triggerImmediateQueueProcessing(workerEnv(), { fetcher: backend.fetcher, logger })

    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'gemini' })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(String(logger.error.mock.calls[0]?.[0] ?? '')).toContain('waitUntil could not schedule immediate queue processing: waitUntil unavailable')
  })
})
