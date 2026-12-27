import { describe, expect, it, vi } from 'vitest'
import {
  PROVIDER_BILLING_COOLDOWN_MS,
  PROVIDER_COOLDOWN_MS,
  handleProcessQueueRequest,
  isWorkerAuthorized,
  processNextAnalysisJob,
} from '../../../../server/analysisWorker'
import type { AnalysisWorkerEnvironment } from '../../../../server/analysisWorker'
import { makeTacticalOutput } from '@/test/analysisFixture'

const BASE = 'https://supabase.example.test'
const WORKER_URL = 'https://app.example.test/api/worker/process-queue'

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const CEREBRAS_URL = 'https://api.cerebras.ai/v1/chat/completions'
const MISTRAL_URL = 'https://api.mistral.ai/v1/chat/completions'
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
const CLOUDFLARE_URL = 'https://api.cloudflare.com/client/v4/accounts/cf-account/ai/v1/chat/completions'

interface RecordedCall {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

type ProviderHandler = (url: string, body: Record<string, unknown>, headers: Record<string, string>) => Response | Promise<Response>

interface BackendOptions {
  pending?: unknown[][]
  claim?: (candidate: Record<string, unknown>, index: number) => unknown[] | null | undefined
  health?: unknown[]
  provider?: ProviderHandler
  failPendingStatus?: number
  failQueuePatchStatus?: number
  failHealthStatus?: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function defaultJobRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'job-1',
    priority: 2,
    status: 'pending',
    attempts: 0,
    payload: { schemaVersion: 1, language: 'en', sessionId: 'session-1' },
    ...overrides,
  }
}

function fullEnv(overrides: Partial<AnalysisWorkerEnvironment> = {}): AnalysisWorkerEnvironment {
  return {
    SUPABASE_URL: BASE,
    SUPABASE_SERVICE_ROLE_KEY: 'service-secret',
    CRON_SECRET: 'cron-secret',
    GEMINI_API_KEY: 'gemini-key',
    GROQ_API_KEY: 'groq-key',
    ...overrides,
  }
}

function chatResponse(output: unknown = makeTacticalOutput()): Response {
  return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] })
}

function createBackend(options: BackendOptions = {}) {
  const calls: RecordedCall[] = []
  const pendingQueue = [...(options.pending ?? [[defaultJobRow()]])]
  let lastCandidate: Record<string, unknown> | null = null
  let claimIndex = 0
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
        if (options.failPendingStatus) return new Response('{}', { status: options.failPendingStatus })
        const rows = pendingQueue.shift() ?? []
        lastCandidate = isRecord(rows[0]) ? rows[0] : null
        return Response.json(rows)
      }
      if (method === 'PATCH' && url.includes('status=eq.pending')) {
        const rows = options.claim
          ? options.claim(lastCandidate ?? {}, claimIndex++)
          : lastCandidate
            ? [{ ...lastCandidate, ...(isRecord(body) ? body : {}) }]
            : []
        return Response.json(rows ?? [])
      }
      if (method === 'PATCH') {
        if (options.failQueuePatchStatus) return new Response('{}', { status: options.failQueuePatchStatus })
        return new Response(null, { status: 204 })
      }
      return new Response('unexpected queue request', { status: 500 })
    }
    if (url.startsWith(`${BASE}/rest/v1/provider_health`)) {
      if (method === 'GET') {
        if (options.failHealthStatus) return new Response('{}', { status: options.failHealthStatus })
        return Response.json(options.health ?? [])
      }
      if (method === 'POST') return new Response(null, { status: 201 })
    }
    if (url.startsWith(`${BASE}/rest/v1/guest_analysis_usage`)) {
      if (method === 'PATCH') return new Response(null, { status: 204 })
      return new Response('unexpected usage request', { status: 500 })
    }
    if (options.provider) return options.provider(url, isRecord(body) ? body : {}, headers)
    return new Response('unexpected external request', { status: 500 })
  })
  return { fetcher, calls }
}

const asFetch = (backend: { fetcher: unknown }): typeof fetch => backend.fetcher as typeof fetch

function callsTo(calls: RecordedCall[], predicate: (call: RecordedCall) => boolean): RecordedCall[] {
  return calls.filter(predicate)
}

describe('queue worker HTTP contract', () => {
  it('authorizes only the shared CRON_SECRET and fails closed when it is not configured', async () => {
    const backend = createBackend()
    const notConfigured = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { authorization: 'Bearer anything' } }),
      fullEnv({ CRON_SECRET: undefined }),
      asFetch(backend),
    )
    expect(notConfigured.status).toBe(503)
    expect(await notConfigured.json()).toEqual({ error: 'worker_not_configured' })

    const missing = await handleProcessQueueRequest(new Request(WORKER_URL, { method: 'POST' }), fullEnv(), asFetch(backend))
    expect(missing.status).toBe(401)
    expect(await missing.json()).toEqual({ error: 'unauthorized' })

    const wrong = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { authorization: 'Bearer wrong-secret' } }),
      fullEnv(),
      asFetch(backend),
    )
    expect(wrong.status).toBe(401)

    const badHeader = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { 'x-cron-secret': 'wrong-secret' } }),
      fullEnv(),
      asFetch(backend),
    )
    expect(badHeader.status).toBe(401)
    expect(backend.calls).toHaveLength(0)

    const wrongMethod = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'PUT', headers: { authorization: 'Bearer cron-secret' } }),
      fullEnv(),
      asFetch(backend),
    )
    expect(wrongMethod.status).toBe(405)
    expect(await wrongMethod.json()).toEqual({ error: 'method_not_allowed' })

    const missingStore = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { authorization: 'Bearer cron-secret' } }),
      { CRON_SECRET: 'cron-secret' },
      asFetch(backend),
    )
    expect(missingStore.status).toBe(503)
    expect(await missingStore.json()).toEqual({ error: 'worker_not_configured' })
  })

  it('accepts both Authorization Bearer and x-cron-secret on GET and POST', async () => {
    const cases: Array<{ method: 'GET' | 'POST'; headers: Record<string, string> }> = [
      { method: 'POST', headers: { authorization: 'Bearer cron-secret' } },
      { method: 'GET', headers: { authorization: 'Bearer cron-secret' } },
      { method: 'GET', headers: { 'x-cron-secret': ' cron-secret ' } },
    ]
    for (const entry of cases) {
      const backend = createBackend({ pending: [[]] })
      const response = await handleProcessQueueRequest(new Request(WORKER_URL, entry), fullEnv(), asFetch(backend))
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toEqual({ processed: 0 })
    }

    const env = fullEnv({ CRON_SECRET: ' expected ' })
    expect(isWorkerAuthorized(new Request(WORKER_URL, { headers: { authorization: 'Bearer expected' } }), env)).toBe(true)
    expect(isWorkerAuthorized(new Request(WORKER_URL, { headers: { 'x-cron-secret': 'expected' } }), env)).toBe(true)
    expect(isWorkerAuthorized(new Request(WORKER_URL, { headers: { 'x-cron-secret': 'other' } }), env)).toBe(false)
    expect(isWorkerAuthorized(new Request(WORKER_URL), { CRON_SECRET: 'expected' })).toBe(false)
    expect(isWorkerAuthorized(new Request(WORKER_URL, { headers: { 'x-cron-secret': 'expected' } }), {})).toBe(false)
  })

  it('returns HTTP 200 and persists completed status with the provider result', async () => {
    const output = makeTacticalOutput()
    const backend = createBackend({ provider: () => chatResponse(output) })
    const response = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { authorization: 'Bearer cron-secret' } }),
      fullEnv(),
      asFetch(backend),
      { rotationSeed: 0 },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'gemini' })
    const queueUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/analysis_queue?') && !call.url.includes('status=eq.pending'))
    expect(queueUpdate).toHaveLength(1)
    expect(queueUpdate[0]?.url).toBe(`${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(queueUpdate[0]?.body).toMatchObject({
      status: 'completed',
      result: output,
      provider_used: 'gemini',
      error_message: null,
    })
    const usageUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/guest_analysis_usage'))
    expect(usageUpdate).toHaveLength(1)
    expect(usageUpdate[0]?.body).toMatchObject({ status: 'completed' })
    expect(usageUpdate[0]?.headers.authorization).toBe('Bearer service-secret')
  })

  it('returns HTTP 200 and persists failed status when every provider fails', async () => {
    const backend = createBackend({
      provider: (url) => {
        if (url === GEMINI_URL) return new Response('gemini failure', { status: 500 })
        if (url === GROQ_URL) return new Response('groq failure', { status: 429 })
        return new Response('unexpected provider', { status: 500 })
      },
    })
    const response = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { authorization: 'Bearer cron-secret' } }),
      fullEnv(),
      asFetch(backend),
    )
    expect(response.status).toBe(200)
    const body = await response.json() as { processed: number; job_id: string; status: string; provider_used: null; error: string }
    expect(body).toMatchObject({ processed: 1, job_id: 'job-1', status: 'failed', provider_used: null })
    expect(body.error).toContain('All analysis providers failed.')
    const queueUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/analysis_queue?') && !call.url.includes('status=eq.pending'))
    expect(queueUpdate).toHaveLength(1)
    expect(queueUpdate[0]?.url).toBe(`${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(queueUpdate[0]?.body).toMatchObject({ status: 'failed', error_message: body.error })
    // Failed provider calls mark the usage row failed (never completed), so the
    // guest's lifetime allowance is not consumed.
    const usageUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/guest_analysis_usage'))
    expect(usageUpdate).toHaveLength(1)
    expect(usageUpdate[0]?.body).toMatchObject({ status: 'failed' })
  })

  it('maps store errors to 502 without leaking secrets', async () => {
    const backend = createBackend({ failPendingStatus: 500 })
    const response = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { 'x-cron-secret': 'cron-secret' } }),
      fullEnv(),
      asFetch(backend),
    )
    expect(response.status).toBe(502)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ error: 'worker_failed', message: 'Queue read failed with HTTP 500.' })
    expect(text).not.toContain('service-secret')
    expect(text).not.toContain('cron-secret')
  })
})

describe('queue worker job processing', () => {
  it('reports processed 0 when the queue is empty', async () => {
    const backend = createBackend({ pending: [[]] })
    const summary = await processNextAnalysisJob(fullEnv(), asFetch(backend), undefined, { rotationSeed: 0 })
    expect(summary).toEqual({ processed: 0 })
    expect(backend.calls).toHaveLength(1)
    expect(backend.calls[0]).toMatchObject({
      method: 'GET',
      url: `${BASE}/rest/v1/analysis_queue?select=*&status=eq.pending&order=priority.asc,created_at.asc&limit=1`,
    })
    expect(backend.calls[0]?.headers).toMatchObject({ apikey: 'service-secret', authorization: 'Bearer service-secret' })
  })

  it('retries the claim when another worker wins the race and falls back to the next pending job', async () => {
    const backend = createBackend({
      pending: [
        [defaultJobRow({ id: 'job-raced', attempts: 1 })],
        [defaultJobRow({ id: 'job-raced-2', attempts: 0 })],
        [defaultJobRow({ id: 'job-won', attempts: 2 })],
      ],
      claim: (_candidate, index) => index === 2
        ? [{ ...defaultJobRow({ id: 'job-won', attempts: 2 }), status: 'processing', attempts: 3 }]
        : [],
      provider: () => chatResponse(),
    })
    const summary = await processNextAnalysisJob(fullEnv(), asFetch(backend), undefined, { rotationSeed: 0 })
    expect(summary).toEqual({ processed: 1, job_id: 'job-won', status: 'completed', provider_used: 'gemini' })
    expect(callsTo(backend.calls, (call) => call.method === 'GET' && call.url.includes('status=eq.pending'))).toHaveLength(3)
    const claims = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('status=eq.pending'))
    expect(claims).toHaveLength(3)
    expect(claims[2]?.url).toBe(`${BASE}/rest/v1/analysis_queue?id=eq.job-won&status=eq.pending`)
    expect(claims[2]?.body).toMatchObject({ status: 'processing', attempts: 3 })
    expect(claims[2]?.headers.prefer).toBe('return=representation')
  })

  it('claims with priority/created ordering, fills the prompt, fails over on 429 and saves the validated result', async () => {
    const output = makeTacticalOutput()
    const backend = createBackend({
      provider: (url) => {
        if (url === GEMINI_URL) return new Response('rate limited Bearer gemini-key for gemini-key', { status: 429, headers: { 'retry-after': '0' } })
        if (url === GROQ_URL) return chatResponse(output)
        return new Response('unexpected provider', { status: 500 })
      },
    })
    const startedAt = Date.now()
    const summary = await processNextAnalysisJob(fullEnv(), asFetch(backend), undefined, { rotationSeed: 0 })
    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'groq' })

    const claim = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('status=eq.pending'))[0]
    expect(claim).toBeDefined()
    expect(claim?.headers.prefer).toBe('return=representation')
    expect(claim?.body).toMatchObject({ status: 'processing', attempts: 1 })

    // Health data are read before any provider call.
    const healthRead = backend.calls.findIndex((call) => call.method === 'GET' && call.url.includes('/rest/v1/provider_health'))
    expect(healthRead).toBeGreaterThan(-1)
    expect(backend.calls[healthRead]?.url).toBe(`${BASE}/rest/v1/provider_health?select=provider_name,status,cooldown_until`)

    const providerCalls = callsTo(backend.calls, (call) => call.url.startsWith('https://generativelanguage') || call.url.startsWith('https://api.groq.com'))
    // Gemini gets one short retry on a transient 429 before the worker cools it down.
    expect(providerCalls.map((call) => call.url)).toEqual([GEMINI_URL, GEMINI_URL, GROQ_URL])
    expect(providerCalls[0]?.headers.authorization).toBe('Bearer gemini-key')
    expect(providerCalls[2]?.headers.authorization).toBe('Bearer groq-key')
    const geminiBody = providerCalls[0]?.body as {
      model: string
      temperature: number
      stream: boolean
      response_format: { type: string }
      messages: Array<{ role: string; content: string }>
    }
    expect(geminiBody.model).toBe('gemini-3.5-flash-lite')
    expect(geminiBody.temperature).toBe(0.2)
    expect(geminiBody.stream).toBe(false)
    expect(geminiBody.response_format).toEqual({ type: 'json_object' })
    expect(geminiBody.messages[0]?.role).toBe('system')
    expect(geminiBody.messages[0]?.content).toContain('UEFA Pro')
    expect(JSON.parse(geminiBody.messages[1]!.content)).toMatchObject({ language: 'en', sessionId: 'session-1' })

    const healthWrites = callsTo(backend.calls, (call) => call.method === 'POST' && call.url.includes('/rest/v1/provider_health'))
    expect(healthWrites).toHaveLength(2)
    for (const write of healthWrites) {
      expect(write.url).toBe(`${BASE}/rest/v1/provider_health?on_conflict=provider_name`)
      expect(write.headers.prefer).toBe('resolution=merge-duplicates,return=minimal')
    }
    const geminiHealth = healthWrites[0]?.body as { provider_name: string; status: string; cooldown_until: string; last_error: string }
    expect(geminiHealth.provider_name).toBe('gemini')
    expect(geminiHealth.status).toBe('cooldown')
    expect(geminiHealth.last_error).toContain('HTTP 429')
    expect(geminiHealth.last_error).not.toContain('gemini-key')
    expect(geminiHealth.last_error).toContain('[REDACTED]')
    const cooldownMs = Date.parse(geminiHealth.cooldown_until) - startedAt
    expect(cooldownMs).toBeGreaterThanOrEqual(PROVIDER_COOLDOWN_MS - 2000)
    expect(cooldownMs).toBeLessThanOrEqual(PROVIDER_COOLDOWN_MS + 5000)
    expect(healthWrites[1]?.body).toMatchObject({ provider_name: 'groq', status: 'active', cooldown_until: null, last_error: null })

    const queueUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/analysis_queue?') && !call.url.includes('status=eq.pending'))
    expect(queueUpdate).toHaveLength(1)
    expect(queueUpdate[0]?.url).toBe(`${BASE}/rest/v1/analysis_queue?id=eq.job-1`)
    expect(queueUpdate[0]?.headers.prefer).toBe('return=minimal')
    expect(queueUpdate[0]?.body).toMatchObject({
      status: 'completed',
      result: output,
      provider_used: 'groq',
      error_message: null,
      updated_at: expect.any(String),
    })
  })

  it('skips providers whose cooldown has not expired and resumes them after expiry', async () => {
    const future = new Date(Date.now() + 30_000).toISOString()
    const cooling = createBackend({
      health: [
        { provider_name: 'gemini', status: 'cooldown', cooldown_until: future },
        { provider_name: 'groq', status: 'active', cooldown_until: null },
      ],
      provider: (url) => (url === GROQ_URL ? chatResponse() : new Response('should not be called', { status: 500 })),
    })
    const skipped = await processNextAnalysisJob(fullEnv(), asFetch(cooling))
    expect(skipped).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'groq' })
    expect(callsTo(cooling.calls, (call) => call.url === GEMINI_URL)).toHaveLength(0)
    expect(callsTo(cooling.calls, (call) => call.url === GROQ_URL)).toHaveLength(1)

    const past = new Date(Date.now() - 1000).toISOString()
    const recovered = createBackend({
      health: [
        { provider_name: 'gemini', status: 'cooldown', cooldown_until: past },
        { provider_name: 'groq', status: 'active', cooldown_until: null },
      ],
      provider: (url) => (url === GEMINI_URL ? chatResponse() : new Response('should not be called', { status: 500 })),
    })
    const resumed = await processNextAnalysisJob(fullEnv(), asFetch(recovered), undefined, { rotationSeed: 0 })
    expect(resumed).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'gemini' })
    expect(callsTo(recovered.calls, (call) => call.url === GEMINI_URL)).toHaveLength(1)
    expect(callsTo(recovered.calls, (call) => call.url === GROQ_URL)).toHaveLength(0)
  })

  it('falls back through rotated primaries and tries Cloudflare strictly last', async () => {
    const env = fullEnv({
      CEREBRAS_API_KEY: 'cerebras-key',
      MISTRAL_API_KEY: 'mistral-key',
      OPENROUTER_API_KEY: 'openrouter-key',
      CLOUDFLARE_ACCOUNT_ID: 'cf-account',
      CLOUDFLARE_API_TOKEN: 'cf-token',
    })
    const backend = createBackend({
      provider: (url) => (url === CLOUDFLARE_URL ? chatResponse() : new Response('provider down', { status: 500 })),
    })
    const summary = await processNextAnalysisJob(env, asFetch(backend), undefined, { rotationSeed: 0 })
    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'cloudflare' })
    expect(callsTo(backend.calls, (call) => [GEMINI_URL, GROQ_URL, CEREBRAS_URL, MISTRAL_URL, OPENROUTER_URL, CLOUDFLARE_URL].includes(call.url)).map((call) => call.url))
      .toEqual([GEMINI_URL, GROQ_URL, CEREBRAS_URL, MISTRAL_URL, OPENROUTER_URL, CLOUDFLARE_URL])
  })

  it('fails the job after every provider fails, cooling providers down and redacting secrets', async () => {
    const backend = createBackend({
      provider: (url) => {
        if (url === GEMINI_URL) return new Response('gemini failure Bearer gemini-key', { status: 500 })
        if (url === GROQ_URL) return new Response(`groq failure Bearer groq-key ${'x'.repeat(1500)}`, { status: 429 })
        return new Response('unexpected provider', { status: 500 })
      },
    })
    const env = fullEnv({ CEREBRAS_API_KEY: undefined, MISTRAL_API_KEY: undefined, OPENROUTER_API_KEY: undefined, GITHUB_MODELS_TOKEN: undefined, CLOUDFLARE_ACCOUNT_ID: undefined, CLOUDFLARE_API_TOKEN: undefined })
    const summary = await processNextAnalysisJob(env, asFetch(backend))
    expect(summary.processed).toBe(1)
    expect(summary.job_id).toBe('job-1')
    expect(summary.status).toBe('failed')
    expect(summary.provider_used).toBeNull()
    expect(summary.error).toContain('All analysis providers failed.')
    expect(summary.error).toContain('gemini:')
    expect(summary.error).toContain('groq:')
    expect(summary.error).not.toContain('gemini-key')
    expect(summary.error).not.toContain('groq-key')
    expect(summary.error).not.toContain('service-secret')
    expect(summary.error).not.toContain('cron-secret')
    expect(summary.error!.length).toBeLessThanOrEqual(1000)

    const healthWrites = callsTo(backend.calls, (call) => call.method === 'POST' && call.url.includes('/rest/v1/provider_health'))
    expect(healthWrites).toHaveLength(2)
    expect(healthWrites.every((call) => (call.body as { status?: string }).status === 'cooldown')).toBe(true)

    const queueUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/analysis_queue?') && !call.url.includes('status=eq.pending'))
    expect(queueUpdate).toHaveLength(1)
    expect(queueUpdate[0]?.body).toMatchObject({ status: 'failed', error_message: summary.error })
  })

  it('puts HTTP 402 billing failures on a long cooldown and skips that provider on later jobs', async () => {
    const env = fullEnv({
      GEMINI_API_KEY: undefined,
      GROQ_API_KEY: undefined,
      CEREBRAS_API_KEY: undefined,
      MISTRAL_API_KEY: 'mistral-key',
      OPENROUTER_API_KEY: 'openrouter-key',
    })
    const startedAt = Date.now()
    const first = createBackend({
      provider: (url) => {
        if (url === MISTRAL_URL) return Response.json({ message: 'billing_no_api_budget_configured' }, { status: 402 })
        if (url === OPENROUTER_URL) return chatResponse()
        return new Response('unexpected provider', { status: 500 })
      },
    })
    const summary = await processNextAnalysisJob(env, asFetch(first), undefined, { rotationSeed: 0 })
    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'openrouter' })
    expect(callsTo(first.calls, (call) => call.url === MISTRAL_URL || call.url === OPENROUTER_URL).map((call) => call.url))
      .toEqual([MISTRAL_URL, OPENROUTER_URL])

    const healthWrites = callsTo(first.calls, (call) => call.method === 'POST' && call.url.includes('/rest/v1/provider_health'))
    const mistralHealth = healthWrites.find((call) => (call.body as { provider_name?: string }).provider_name === 'mistral')?.body as
      | { status: string; cooldown_until: string; last_error: string }
      | undefined
    expect(mistralHealth?.status).toBe('cooldown')
    expect(mistralHealth?.last_error).toContain('HTTP 402')
    expect(mistralHealth?.last_error).toContain('billing_no_api_budget_configured')
    const cooldownMs = Date.parse(mistralHealth?.cooldown_until ?? '') - startedAt
    expect(cooldownMs).toBeGreaterThanOrEqual(PROVIDER_BILLING_COOLDOWN_MS - 2000)
    expect(cooldownMs).toBeLessThanOrEqual(PROVIDER_BILLING_COOLDOWN_MS + 5000)
    expect(cooldownMs).toBeGreaterThan(PROVIDER_COOLDOWN_MS * 10)

    const later = createBackend({
      health: [
        {
          provider_name: 'mistral',
          status: 'cooldown',
          cooldown_until: new Date(Date.now() + PROVIDER_BILLING_COOLDOWN_MS).toISOString(),
        },
      ],
      provider: (url) => {
        if (url === MISTRAL_URL) return new Response('should not be called', { status: 500 })
        if (url === OPENROUTER_URL) return chatResponse()
        return new Response('unexpected provider', { status: 500 })
      },
    })
    const second = await processNextAnalysisJob(env, asFetch(later), undefined, { rotationSeed: 0 })
    expect(second).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'openrouter' })
    expect(callsTo(later.calls, (call) => call.url === MISTRAL_URL)).toHaveLength(0)
    expect(callsTo(later.calls, (call) => call.url === OPENROUTER_URL)).toHaveLength(1)
    const laterHealthWrites = callsTo(later.calls, (call) => call.method === 'POST' && call.url.includes('/rest/v1/provider_health'))
    expect(laterHealthWrites.map((call) => (call.body as { provider_name?: string }).provider_name)).toEqual(['openrouter'])
  })

  it('defers the job back to pending when every configured provider is cooling down', async () => {
    const future = new Date(Date.now() + 45_000).toISOString()
    const backend = createBackend({
      health: [
        { provider_name: 'gemini', status: 'cooldown', cooldown_until: future },
        { provider_name: 'groq', status: 'cooldown', cooldown_until: future },
      ],
      provider: () => new Response('should not be called', { status: 500 }),
    })
    const env = fullEnv({ CEREBRAS_API_KEY: undefined, MISTRAL_API_KEY: undefined, OPENROUTER_API_KEY: undefined, GITHUB_MODELS_TOKEN: undefined, CLOUDFLARE_ACCOUNT_ID: undefined, CLOUDFLARE_API_TOKEN: undefined })
    const summary = await processNextAnalysisJob(env, asFetch(backend))
    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'deferred', provider_used: null })
    expect(callsTo(backend.calls, (call) => call.method === 'POST' && call.url.includes('/rest/v1/provider_health'))).toHaveLength(0)
    expect(callsTo(backend.calls, (call) => call.url === GEMINI_URL || call.url === GROQ_URL)).toHaveLength(0)
    const queueUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/analysis_queue?') && !call.url.includes('status=eq.pending'))
    expect(queueUpdate).toHaveLength(1)
    expect(queueUpdate[0]?.body).toMatchObject({ status: 'pending', error_message: null })
  })

  it('fails the job explicitly when no providers are configured', async () => {
    const backend = createBackend()
    const env: AnalysisWorkerEnvironment = { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-secret', CRON_SECRET: 'cron-secret' }
    const summary = await processNextAnalysisJob(env, asFetch(backend))
    expect(summary).toEqual({
      processed: 1, job_id: 'job-1', status: 'failed', provider_used: null, error: 'No analysis providers are configured.',
    })
    expect(callsTo(backend.calls, (call) => call.method === 'POST' && call.url.includes('/rest/v1/provider_health'))).toHaveLength(0)
    const queueUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/analysis_queue?') && !call.url.includes('status=eq.pending'))
    expect(queueUpdate[0]?.body).toMatchObject({ status: 'failed', error_message: 'No analysis providers are configured.' })
  })

  it('marks a claimed row with an invalid payload as failed instead of looping', async () => {
    const backend = createBackend({
      pending: [[defaultJobRow({ id: 'job-bad', payload: { language: 'fr' } })]],
      provider: () => chatResponse(),
    })
    const summary = await processNextAnalysisJob(fullEnv(), asFetch(backend), undefined, { rotationSeed: 0 })
    expect(summary).toEqual({
      processed: 1, job_id: 'job-bad', status: 'failed', provider_used: null, error: 'The queued analysis payload is invalid.',
    })
    expect(callsTo(backend.calls, (call) => call.method === 'GET' && call.url.includes('/rest/v1/provider_health'))).toHaveLength(0)
    const queueUpdate = callsTo(backend.calls, (call) => call.method === 'PATCH' && call.url.includes('/rest/v1/analysis_queue?') && !call.url.includes('status=eq.pending'))
    expect(queueUpdate).toHaveLength(1)
    expect(queueUpdate[0]?.url).toBe(`${BASE}/rest/v1/analysis_queue?id=eq.job-bad`)
    expect(queueUpdate[0]?.body).toMatchObject({ status: 'failed', error_message: 'The queued analysis payload is invalid.' })
  })

  it('fails open when provider health cannot be read and still processes the job', async () => {
    const backend = createBackend({ failHealthStatus: 503, provider: () => chatResponse() })
    const summary = await processNextAnalysisJob(fullEnv(), asFetch(backend), undefined, { rotationSeed: 0 })
    expect(summary).toEqual({ processed: 1, job_id: 'job-1', status: 'completed', provider_used: 'gemini' })
  })

  it('reports a 502 when saving a completed result fails', async () => {
    const backend = createBackend({ provider: () => chatResponse(), failQueuePatchStatus: 500 })
    const response = await handleProcessQueueRequest(
      new Request(WORKER_URL, { method: 'POST', headers: { authorization: 'Bearer cron-secret' } }),
      fullEnv(),
      asFetch(backend),
    )
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'worker_failed', message: 'Queue update failed with HTTP 500.' })
  })

  it('routes admin-priority jobs to the strongest healthy provider instead of the round-robin slot', async () => {
    const adminBackend = createBackend({
      pending: [[defaultJobRow({ priority: 0 })]],
      provider: () => chatResponse(),
    })
    const adminSummary = await processNextAnalysisJob(fullEnv(), asFetch(adminBackend), undefined, { rotationSeed: 1 })
    expect(adminSummary).toMatchObject({ status: 'completed', provider_used: 'gemini' })

    // Non-admin jobs keep the existing rotation: seed 1 starts from Groq.
    const regularBackend = createBackend({ provider: () => chatResponse() })
    const regularSummary = await processNextAnalysisJob(fullEnv(), asFetch(regularBackend), undefined, { rotationSeed: 1 })
    expect(regularSummary).toMatchObject({ status: 'completed', provider_used: 'groq' })

    // A cooling-down strongest provider is skipped for the next healthy one.
    const coolingBackend = createBackend({
      pending: [[defaultJobRow({ priority: 0 })]],
      health: [{ provider_name: 'gemini', status: 'cooldown', cooldown_until: new Date(Date.now() + 30_000).toISOString() }],
      provider: () => chatResponse(),
    })
    const coolingSummary = await processNextAnalysisJob(fullEnv(), asFetch(coolingBackend), undefined, { rotationSeed: 1 })
    expect(coolingSummary).toMatchObject({ status: 'completed', provider_used: 'groq' })
  })
})
