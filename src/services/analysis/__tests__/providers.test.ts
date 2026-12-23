import { describe, expect, it, vi } from 'vitest'
import {
  ANALYSIS_TEMPERATURE,
  ProviderRequestError,
  buildProviderRegistry,
  extractJsonObject,
  requestProviderAnalysis,
  sanitizeProviderError,
} from '../../../../server/analysisProviders'
import type { ProviderDefinition, ProviderEnvironment } from '../../../../server/analysisProviders'
import { makeTacticalOutput } from '@/test/analysisFixture'

const FULL_ENV: ProviderEnvironment = {
  GEMINI_API_KEY: 'gemini-key',
  GROQ_API_KEY: 'groq-key',
  CEREBRAS_API_KEY: 'cerebras-key',
  MISTRAL_API_KEY: 'mistral-key',
  OPENROUTER_API_KEY: 'openrouter-key',
  GITHUB_MODELS_TOKEN: 'github-token',
  CLOUDFLARE_ACCOUNT_ID: 'cf-account',
  CLOUDFLARE_API_TOKEN: 'cf-token',
}

const MESSAGES = [
  { role: 'system' as const, content: 'system prompt' },
  { role: 'user' as const, content: '{"language":"en"}' },
]

function provider(overrides: Partial<ProviderDefinition> = {}): ProviderDefinition {
  return {
    name: 'gemini',
    endpoint: 'https://provider.example.test/chat/completions',
    apiKey: 'provider-secret-key',
    model: 'test-model',
    supportsJsonObject: true,
    ...overrides,
  }
}

function chatResponse(content: string): Response {
  return Response.json({ choices: [{ message: { content } }] })
}

describe('analysis provider registry', () => {
  it('omits every provider whose credentials are missing', () => {
    expect(buildProviderRegistry({})).toEqual([])
    expect(buildProviderRegistry({ GEMINI_API_KEY: '   ' })).toEqual([])
    expect(buildProviderRegistry({ CLOUDFLARE_ACCOUNT_ID: 'account-only' })).toEqual([])
    expect(buildProviderRegistry({ CLOUDFLARE_API_TOKEN: 'token-only' })).toEqual([])
  })

  it('builds the full failover order with default models and endpoints', () => {
    const registry = buildProviderRegistry(FULL_ENV)
    expect(registry.map((item) => item.name)).toEqual([
      'gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'github', 'cloudflare',
    ])
    expect(registry.map((item) => item.model)).toEqual([
      'gemini-3.5-flash-lite',
      'openai/gpt-oss-120b',
      'llama-3.3-70b',
      'mistral-small-latest',
      'openrouter/free',
      'openai/gpt-4o-mini',
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    ])
    expect(registry.map((item) => item.apiKey)).toEqual([
      'gemini-key', 'groq-key', 'cerebras-key', 'mistral-key', 'openrouter-key', 'github-token', 'cf-token',
    ])
    expect(registry.find((item) => item.name === 'gemini')?.endpoint).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions')
    expect(registry.find((item) => item.name === 'groq')?.endpoint).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(registry.find((item) => item.name === 'cerebras')?.endpoint).toBe('https://api.cerebras.ai/v1/chat/completions')
    expect(registry.find((item) => item.name === 'mistral')?.endpoint).toBe('https://api.mistral.ai/v1/chat/completions')
    expect(registry.find((item) => item.name === 'openrouter')?.endpoint).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(registry.find((item) => item.name === 'github')?.endpoint).toBe('https://models.github.ai/inference/chat/completions')
    expect(registry.find((item) => item.name === 'cloudflare')?.endpoint).toBe('https://api.cloudflare.com/client/v4/accounts/cf-account/ai/v1/chat/completions')
    expect(registry.filter((item) => !item.supportsJsonObject).map((item) => item.name)).toEqual(['cloudflare'])
  })

  it('always tries Gemini before other configured providers', () => {
    expect(buildProviderRegistry({
      GROQ_API_KEY: 'groq-key',
      MISTRAL_API_KEY: 'mistral-key',
      OPENROUTER_API_KEY: 'openrouter-key',
      GEMINI_API_KEY: 'gemini-key',
    }).map((item) => item.name)).toEqual(['gemini', 'groq', 'mistral', 'openrouter'])
    expect(buildProviderRegistry({ GROQ_API_KEY: 'groq-key' }).map((item) => item.name)).toEqual(['groq'])
  })

  it('respects optional per-provider model overrides', () => {
    const registry = buildProviderRegistry({
      GEMINI_API_KEY: 'k', GEMINI_MODEL: ' gemini-custom ',
      GROQ_API_KEY: 'k', GROQ_MODEL: 'groq-custom',
      CEREBRAS_API_KEY: 'k', CEREBRAS_MODEL: 'cerebras-custom',
      MISTRAL_API_KEY: 'k', MISTRAL_MODEL: 'mistral-custom',
      OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'openrouter-custom',
      GITHUB_MODELS_TOKEN: 'k', GITHUB_MODELS_MODEL: 'github-custom',
      CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_MODEL: 'cf-custom',
    })
    expect(registry.map((item) => item.model)).toEqual([
      'gemini-custom', 'groq-custom', 'cerebras-custom', 'mistral-custom', 'openrouter-custom', 'github-custom', 'cf-custom',
    ])
  })
})

describe('provider HTTP adapter', () => {
  it('calls OpenAI-compatible endpoints with temperature 0.2, JSON mode and the shared messages', async () => {
    const fetcher = vi.fn(async () => chatResponse(JSON.stringify(makeTacticalOutput())))
    const output = await requestProviderAnalysis(provider(), MESSAGES, fetcher as unknown as typeof fetch)
    expect(output).toEqual(makeTacticalOutput())
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://provider.example.test/chat/completions')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer provider-secret-key')
    expect(new Headers(init.headers).get('content-type')).toBe('application/json')
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(body).toEqual({
      model: 'test-model',
      messages: MESSAGES,
      temperature: 0.2,
      stream: false,
      response_format: { type: 'json_object' },
    })
    expect(ANALYSIS_TEMPERATURE).toBe(0.2)
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('omits response_format for Cloudflare and accepts fenced JSON output', async () => {
    const fetcher = vi.fn(async () => chatResponse('```json\n' + JSON.stringify(makeTacticalOutput()) + '\n```'))
    const output = await requestProviderAnalysis(
      provider({ name: 'cloudflare', supportsJsonObject: false }),
      MESSAGES,
      fetcher as unknown as typeof fetch,
    )
    expect(output.executive_summary).toBe(makeTacticalOutput().executive_summary)
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>
    expect(body).not.toHaveProperty('response_format')
    expect(body.temperature).toBe(0.2)
  })

  it('reads array content blocks and Cloudflare-style result.response payloads', async () => {
    const fenced = 'Here is the analysis:\n' + JSON.stringify(makeTacticalOutput())
    const arrayFetcher = vi.fn(async () => Response.json({
      choices: [{ message: { content: [{ type: 'text', text: fenced }] } }],
    }))
    await expect(requestProviderAnalysis(provider(), MESSAGES, arrayFetcher as unknown as typeof fetch)).resolves.toEqual(makeTacticalOutput())

    const cloudflareFetcher = vi.fn(async () => Response.json({ result: { response: JSON.stringify(makeTacticalOutput()) } }))
    await expect(requestProviderAnalysis(provider({ name: 'cloudflare' }), MESSAGES, cloudflareFetcher as unknown as typeof fetch)).resolves.toEqual(makeTacticalOutput())
  })

  it('surfaces HTTP failures with status and rate-limit flags', async () => {
    const fetcher = vi.fn(async () => new Response('rate limit exceeded', { status: 429 }))
    const error = await requestProviderAnalysis(provider(), MESSAGES, fetcher as unknown as typeof fetch).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(ProviderRequestError)
    const failure = error as ProviderRequestError
    expect(failure.provider).toBe('gemini')
    expect(failure.status).toBe(429)
    expect(failure.rateLimited).toBe(true)
    expect(failure.message).toContain('HTTP 429')
    expect(failure.message).toContain('rate limit exceeded')

    const serverFetcher = vi.fn(async () => new Response('', { status: 503 }))
    const serverError = await requestProviderAnalysis(provider(), MESSAGES, serverFetcher as unknown as typeof fetch).catch((reason: unknown) => reason)
    expect((serverError as ProviderRequestError).status).toBe(503)
    expect((serverError as ProviderRequestError).rateLimited).toBe(false)

    const billingFetcher = vi.fn(async () => Response.json({ error: 'billing_no_api_budget_configured' }, { status: 402 }))
    const billingError = await requestProviderAnalysis(provider({ name: 'mistral' }), MESSAGES, billingFetcher as unknown as typeof fetch)
      .catch((reason: unknown) => reason) as ProviderRequestError
    expect(billingError).toBeInstanceOf(ProviderRequestError)
    expect(billingError.provider).toBe('mistral')
    expect(billingError.status).toBe(402)
    expect(billingError.rateLimited).toBe(false)
    expect(billingError.message).toContain('HTTP 402')
    expect(billingError.message).toContain('billing_no_api_budget_configured')
  })

  it('rejects invalid provider output, missing content, non-JSON responses and network failures', async () => {
    const invalid = await requestProviderAnalysis(
      provider(),
      MESSAGES,
      vi.fn(async () => chatResponse('{"executive_summary":"only one field"}')) as unknown as typeof fetch,
    ).catch((reason: unknown) => reason) as ProviderRequestError
    expect(invalid.message).toContain('Invalid analysis output')

    const empty = await requestProviderAnalysis(
      provider(),
      MESSAGES,
      vi.fn(async () => Response.json({ choices: [] })) as unknown as typeof fetch,
    ).catch((reason: unknown) => reason) as ProviderRequestError
    expect(empty.message).toContain('did not include any message content')

    const nonJson = await requestProviderAnalysis(
      provider(),
      MESSAGES,
      vi.fn(async () => new Response('<html>oops</html>', { status: 200 })) as unknown as typeof fetch,
    ).catch((reason: unknown) => reason) as ProviderRequestError
    expect(nonJson.message).toContain('non-JSON response')

    const offline = await requestProviderAnalysis(
      provider(),
      MESSAGES,
      vi.fn(async () => { throw new TypeError('socket closed') }) as unknown as typeof fetch,
    ).catch((reason: unknown) => reason) as ProviderRequestError
    expect(offline.message).toBe('Provider request failed before a response was received.')

    const timeout = await requestProviderAnalysis(
      provider(),
      MESSAGES,
      vi.fn(async () => { const error = new Error('timed out'); error.name = 'TimeoutError'; throw error }) as unknown as typeof fetch,
    ).catch((reason: unknown) => reason) as ProviderRequestError
    expect(timeout.message).toBe('Provider request timed out.')
  })
})

describe('provider output extraction and error sanitization', () => {
  it('extracts the JSON object from raw, fenced or prose-wrapped messages', () => {
    const output = makeTacticalOutput()
    const raw = JSON.stringify(output)
    expect(extractJsonObject(raw)).toEqual(output)
    expect(extractJsonObject('```json\n' + raw + '\n```')).toEqual(output)
    expect(extractJsonObject('Analysis follows:\n' + raw + '\nEnd of analysis.')).toEqual(output)
    expect(() => extractJsonObject('no json here')).toThrow(/did not contain a JSON object/)
  })

  it('redacts bearer tokens and credentials and truncates diagnostics', () => {
    const cleaned = sanitizeProviderError(
      'HTTP 401: invalid   Bearer abc.def-123\n key=sk-supersecret and alternative sk-supersecret too',
      ['sk-supersecret'],
    )
    expect(cleaned).toBe('HTTP 401: invalid Bearer [REDACTED] key=[REDACTED] and alternative [REDACTED] too')
    expect(sanitizeProviderError('x'.repeat(1000))).toHaveLength(400)
    expect(sanitizeProviderError('short key=abc', ['abc'])).toBe('short key=abc')
  })
})
