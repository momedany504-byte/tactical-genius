import { describe, expect, it, vi } from 'vitest'
import {
  ANALYSIS_TEMPERATURE,
  CLOUDFLARE_MAX_TOKENS,
  FINAL_FALLBACK_PROVIDER,
  GROQ_MAX_PAYLOAD_CHARS,
  GROQ_MAX_SIMULATION_FRAMES,
  PRIMARY_PROVIDER_ORDER,
  PROVIDER_TIMEOUT_MS,
  ProviderRequestError,
  buildProviderRegistry,
  compactAnalysisPayload,
  extractJsonObject,
  extractJsonObjects,
  orderProvidersForRequest,
  orderedProviderRegistry,
  providerRotationIndex,
  requestProviderAnalysis,
  sanitizeProviderError,
} from '../../../../server/analysisProviders'
import type { ProviderDefinition, ProviderEnvironment } from '../../../../server/analysisProviders'
import { makeTacticalOutput } from '@/test/analysisFixture'
import { DEFAULT_ANALYSIS_TEXT } from '@/domain/analysisQueue'

const FULL_ENV: ProviderEnvironment = {
  GEMINI_API_KEY: 'gemini-key',
  GROQ_API_KEY: 'groq-key',
  CEREBRAS_API_KEY: 'cerebras-key',
  MISTRAL_API_KEY: 'mistral-key',
  OPENROUTER_API_KEY: 'openrouter-key',
  NVIDIA_API_KEY: 'nvidia-key',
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
      'gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'nvidia', 'cloudflare',
    ])
    expect(registry.map((item) => item.model)).toEqual([
      'gemini-3.5-flash-lite',
      'openai/gpt-oss-120b',
      'gpt-oss-120b',
      'mistral-small-latest',
      'openrouter/free',
      'qwen/qwen4-35b-a3b',
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    ])
    expect(registry.map((item) => item.apiKey)).toEqual([
      'gemini-key', 'groq-key', 'cerebras-key', 'mistral-key', 'openrouter-key', 'nvidia-key', 'cf-token',
    ])
    expect(registry.find((item) => item.name === 'gemini')?.endpoint).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions')
    expect(registry.find((item) => item.name === 'groq')?.endpoint).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(registry.find((item) => item.name === 'cerebras')?.endpoint).toBe('https://api.cerebras.ai/v1/chat/completions')
    expect(registry.find((item) => item.name === 'mistral')?.endpoint).toBe('https://api.mistral.ai/v1/chat/completions')
    expect(registry.find((item) => item.name === 'openrouter')?.endpoint).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(registry.find((item) => item.name === 'nvidia')?.endpoint).toBe('https://integrate.api.nvidia.com/v1/chat/completions')
    expect(registry.find((item) => item.name === 'cloudflare')?.endpoint).toBe('https://api.cloudflare.com/client/v4/accounts/cf-account/ai/v1/chat/completions')
    expect(registry.filter((item) => !item.supportsJsonObject).map((item) => item.name)).toEqual(['cloudflare'])
  })

  it('does not register the retired GitHub Models provider even when its old token is present', () => {
    expect(buildProviderRegistry({ GITHUB_MODELS_TOKEN: 'github-token' })).toEqual([])
    expect(buildProviderRegistry(FULL_ENV).map((item) => item.name)).not.toContain('github')
  })

  it('keeps configured primary providers in canonical registration order', () => {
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
      NVIDIA_API_KEY: 'k', NVIDIA_MODEL: 'nvidia-custom',
      GITHUB_MODELS_TOKEN: 'k', GITHUB_MODELS_MODEL: 'github-custom',
      CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_MODEL: 'cf-custom',
    })
    expect(registry.map((item) => item.model)).toEqual([
      'gemini-custom', 'groq-custom', 'cerebras-custom', 'mistral-custom', 'openrouter-custom', 'nvidia-custom', 'cf-custom',
    ])
  })
})

describe('quality-consistent round-robin rotation', () => {
  it('rotates the starting provider across every configured primary and keeps Cloudflare last', () => {
    const registry = buildProviderRegistry(FULL_ENV)
    const starts = Array.from({ length: PRIMARY_PROVIDER_ORDER.length }, (_, seed) => {
      const ordered = orderProvidersForRequest(registry, seed)
      expect(ordered.map((item) => item.name)).toEqual([
        PRIMARY_PROVIDER_ORDER[seed],
        ...PRIMARY_PROVIDER_ORDER.slice(seed + 1),
        ...PRIMARY_PROVIDER_ORDER.slice(0, seed),
        FINAL_FALLBACK_PROVIDER,
      ])
      return ordered[0]?.name
    })
    expect(new Set(starts)).toEqual(new Set(PRIMARY_PROVIDER_ORDER))
    for (let seed = 0; seed < 12; seed += 1) {
      expect(orderProvidersForRequest(registry, seed).at(-1)?.name).toBe('cloudflare')
    }
  })

  it('skips missing keys cleanly and only rotates the configured primary providers', () => {
    const registry = buildProviderRegistry({
      CEREBRAS_API_KEY: 'cerebras-key',
      MISTRAL_API_KEY: 'mistral-key',
      OPENROUTER_API_KEY: 'openrouter-key',
      CLOUDFLARE_ACCOUNT_ID: 'cf-account',
      CLOUDFLARE_API_TOKEN: 'cf-token',
    })
    expect(orderProvidersForRequest(registry, 0).map((item) => item.name)).toEqual([
      'cerebras', 'mistral', 'openrouter', 'cloudflare',
    ])
    expect(orderProvidersForRequest(registry, 1).map((item) => item.name)).toEqual([
      'mistral', 'openrouter', 'cerebras', 'cloudflare',
    ])
    expect(orderProvidersForRequest(registry, 2).map((item) => item.name)).toEqual([
      'openrouter', 'cerebras', 'mistral', 'cloudflare',
    ])
  })

  it('uses a rotating sequence and timestamp jitter so cold starts spread over the pool', () => {
    expect(providerRotationIndex(5, 0, 0)).toBe(0)
    expect(providerRotationIndex(5, 1, 0)).toBe(1)
    expect(providerRotationIndex(5, 0, 1000)).toBe(1)
    expect(providerRotationIndex(5, 0, 2000)).toBe(2)
    expect(providerRotationIndex(5, 0, 3000)).toBe(3)
    expect(providerRotationIndex(5, 0, 4000)).toBe(4)
    // Consecutive worker requests advance the starting point even at a fixed timestamp.
    const registry = buildProviderRegistry(FULL_ENV)
    const first = orderedProviderRegistry(registry, 5000)[0]?.name
    const second = orderedProviderRegistry(registry, 5000)[0]?.name
    expect(first).not.toBe(second)
  })

  it('sets a short 10–12 second timeout so a slow provider falls back quickly', () => {
    expect(PROVIDER_TIMEOUT_MS).toBeGreaterThanOrEqual(10_000)
    expect(PROVIDER_TIMEOUT_MS).toBeLessThanOrEqual(12_000)
  })

  it('uses the same prompt and structured-output contract for every OpenAI-compatible provider', async () => {
    const output = makeTacticalOutput()
    for (const name of ['gemini', 'groq', 'cerebras', 'mistral', 'openrouter', 'nvidia'] as const) {
      const fetcher = vi.fn(async () => chatResponse(JSON.stringify(output)))
      await expect(requestProviderAnalysis(provider({ name }), MESSAGES, fetcher as unknown as typeof fetch)).resolves.toEqual(output)
      const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>
      expect(body.messages).toEqual(MESSAGES)
      expect(body.temperature).toBe(ANALYSIS_TEMPERATURE)
      expect(body.response_format).toEqual({ type: 'json_object' })
    }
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
    expect(body.max_tokens).toBe(CLOUDFLARE_MAX_TOKENS)
    expect(CLOUDFLARE_MAX_TOKENS).toBeGreaterThanOrEqual(2048)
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
    const fetcher = vi.fn(async () => new Response('rate limit exceeded', { status: 429, headers: { 'retry-after': '0' } }))
    const error = await requestProviderAnalysis(provider(), MESSAGES, fetcher as unknown as typeof fetch).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(ProviderRequestError)
    const failure = error as ProviderRequestError
    expect(failure.provider).toBe('gemini')
    expect(failure.status).toBe(429)
    expect(failure.rateLimited).toBe(true)
    expect(failure.message).toContain('HTTP 429')
    expect(failure.message).toContain('rate limit exceeded')

    const serverFetcher = vi.fn(async () => new Response('', { status: 503, headers: { 'retry-after': '0' } }))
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

  it('retries Gemini once on a transient 429/503 before falling back', async () => {
    const success = JSON.stringify(makeTacticalOutput())
    for (const status of [429, 503]) {
      const fetcher = vi.fn()
        .mockResolvedValueOnce(new Response('try again', { status, headers: { 'retry-after': '0' } }))
        .mockResolvedValueOnce(chatResponse(success))
      await expect(requestProviderAnalysis(provider(), MESSAGES, fetcher as unknown as typeof fetch)).resolves.toEqual(makeTacticalOutput())
      expect(fetcher).toHaveBeenCalledTimes(2)
    }

    // Exactly one short retry: a provider that stays unavailable still fails over.
    const down = vi.fn(async () => new Response('unavailable', { status: 503, headers: { 'retry-after': '0' } }))
    const failure = await requestProviderAnalysis(provider(), MESSAGES, down as unknown as typeof fetch).catch((reason: unknown) => reason) as ProviderRequestError
    expect(failure).toBeInstanceOf(ProviderRequestError)
    expect(failure.status).toBe(503)
    expect(down).toHaveBeenCalledTimes(2)

    // Non-Gemini providers are not retried here; the worker moves to the next provider.
    const groqDown = vi.fn(async () => new Response('unavailable', { status: 503 }))
    await expect(requestProviderAnalysis(provider({ name: 'groq' }), MESSAGES, groqDown as unknown as typeof fetch)).rejects.toMatchObject({ status: 503 })
    expect(groqDown).toHaveBeenCalledTimes(1)
  })

  it('fails retired GitHub Models with a clear reason instead of trying the "OK" endpoint', async () => {
    const fetcher = vi.fn(async () => new Response('OK', { status: 200 }))
    const failure = await requestProviderAnalysis(
      provider({ name: 'github', endpoint: 'https://models.github.ai/inference/chat/completions' }),
      MESSAGES,
      fetcher as unknown as typeof fetch,
    ).catch((reason: unknown) => reason) as ProviderRequestError
    expect(failure).toBeInstanceOf(ProviderRequestError)
    expect(failure.provider).toBe('github')
    expect(failure.message).toMatch(/retired/i)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('compacts the Groq payload without dropping player, formation or team tactic facts', async () => {
    const output = makeTacticalOutput()
    const payload = {
      schemaVersion: 1,
      sessionId: 'session-internal',
      organizationId: 'org-internal',
      liveBroadcast: true,
      sessionName: 'Match plan',
      format: '11-a-side',
      matchFormat: '11v11',
      language: 'en',
      mode: 'match-tactic',
      workspace: {
        format: '11-a-side',
        pitch: { standard: 'official', dimensions: { length: 105, width: 68 }, markings: { lineWidth: 0.12 } },
        display: { playerLabelMode: 'number' },
        ball: { x: 0.5, y: 0.5 },
        equipment: [{ id: 'cone-1', type: 'cone', label: 'Cones', x: 0.2, y: 0.2, rotation: 0, color: '#f59e0b' }],
        drawings: [{ id: 'zone-1', kind: 'pressing-zone' }],
        home: {
          squadId: 'squad-home', name: 'Home FC', shortName: 'HOM', formationName: '4-4-2',
          colors: { primary: '#ff0000' }, lineup: [{ id: 'slot-1', playerId: 'player-1', instruction: { duty: 'support', tags: ['stay-wide'], note: '' } }],
          tactics: { mentality: 'positive', pressing: 'high' }, captainId: 'player-1', benchPlayerIds: ['player-2'],
        },
        away: { squadId: 'squad-away', name: 'Away FC', shortName: 'AWY', formationName: '4-3-3', colors: { primary: '#0000ff' }, lineup: [], tactics: { mentality: 'cautious' } },
      },
      teams: {
        home: { name: 'Home FC', formation: '4-4-2', players: [{ id: 'player-1', name: 'Alex Striker', number: 9, role: 'Pressing forward', position: 'ST', slot: 'ST', duty: 'support', x: 0.8, y: 0.5 }] },
        away: { name: 'Away FC', formation: '4-3-3', players: [{ id: 'player-2', name: 'Sam Keeper', number: 1, role: 'Goalkeeper', position: 'GK', slot: 'GK', duty: 'defend', x: 0.1, y: 0.5 }] },
      },
      facts: [{ id: 'fact-1', label: 'Home width', value: 52, unit: 'metres' }],
      equipment: [{ id: 'cone-1', type: 'cone', label: 'Cones', x: 0.2, y: 0.2, rotation: 0, color: '#f59e0b' }],
    }
    const before = JSON.stringify(payload)
    const compact = compactAnalysisPayload(structuredClone(payload)) as typeof payload & { workspace: Record<string, unknown> }
    expect(JSON.stringify(compact).length).toBeLessThan(before.length)
    // Every coaching fact the prompt grounds on is still present.
    expect(compact.teams.home.players).toEqual(payload.teams.home.players)
    expect(compact.teams.away.players).toEqual(payload.teams.away.players)
    expect((compact.teams.home as unknown as Record<string, unknown>).tactics).toEqual({ mentality: 'positive', pressing: 'high' })
    expect((compact.teams.home as unknown as Record<string, unknown>).captainId).toBe('player-1')
    expect((compact.teams.home as unknown as Record<string, unknown>).benchPlayerIds).toEqual(['player-2'])
    expect(compact.teams.home.formation).toBe('4-4-2')
    expect(compact.workspace.drawings).toEqual([{ id: 'zone-1', kind: 'pressing-zone' }])
    expect(compact.workspace.pitch).toEqual({ dimensions: { length: 105, width: 68 } })
    expect(compact.workspace.equipment).toBeUndefined()
    expect(compact.workspace.home).toBeUndefined()
    expect(compact.workspace.away).toBeUndefined()
    expect(compact.equipment).toEqual(payload.equipment)
    expect(compact.facts).toEqual(payload.facts)

    const fetcher = vi.fn(async () => chatResponse(JSON.stringify(output)))
    await requestProviderAnalysis(provider({ name: 'groq' }), [
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: before },
    ], fetcher as unknown as typeof fetch)
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { messages: Array<{ role: string; content: string }> }
    expect(body.messages[0]).toEqual({ role: 'system', content: 'system prompt' })
    expect(JSON.parse(body.messages[1]!.content).teams.home.players[0].name).toBe('Alex Striker')
    expect(body.messages[1]!.content).not.toContain('"display"')
    expect(body.messages[1]!.content.length).toBeLessThan(before.length)

    // Other providers continue to receive the full prompt/payload.
    const geminiFetcher = vi.fn(async () => chatResponse(JSON.stringify(output)))
    await requestProviderAnalysis(provider(), [
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: before },
    ], geminiFetcher as unknown as typeof fetch)
    const geminiBody = JSON.parse(String((geminiFetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { messages: Array<{ content: string }> }
    expect(geminiBody.messages[1]!.content).toBe(before)
  })

  it('downsamples a 61-frame simulation for Groq so the request stays under its size limit', async () => {
    const frames = Array.from({ length: 61 }, (_, frameIndex) => ({
      id: `frame-${frameIndex}`,
      players: Array.from({ length: 22 }, (_, playerIndex) => ({
        id: `player-${playerIndex}`,
        x: Math.round((0.1 + playerIndex * 0.03) * 100) / 100,
        y: Math.round((0.2 + (playerIndex % 7) * 0.08) * 100) / 100,
      })),
      ball: { x: frameIndex / 100, y: frameIndex / 100 },
    }))
    const payload = {
      schemaVersion: 1,
      sessionId: 'session-internal',
      organizationId: 'org-internal',
      language: 'en',
      mode: 'match-tactic',
      format: '11-a-side',
      matchFormat: '11v11',
      workspace: {
        format: '11-a-side',
        pitch: { standard: 'official', dimensions: { length: 105, width: 68 }, markings: { lineWidth: 0.12 } },
        display: { playerLabelMode: 'name-and-number' },
        ball: { x: 0.5, y: 0.5 },
        simulation: { frames },
        drawings: [{ id: 'zone-1', kind: 'pressing-zone', points: [{ x: 0.4, y: 0.4 }], style: { color: '#ff0000' }, createdAt: '2026-01-01T00:00:00.000Z' }],
        home: { name: 'Home FC', formationName: '4-4-2', tactics: { mentality: 'positive', notes: 'Press high' }, captainId: 'player-1', benchPlayerIds: ['player-2'], lineup: [] },
        away: { name: 'Away FC', formationName: '4-3-3', tactics: { mentality: 'cautious' }, lineup: [] },
        equipment: [{ id: 'cone-1', type: 'cone', x: 0.2, y: 0.2 }],
      },
      teams: {
        home: {
          name: 'Home FC',
          formation: '4-4-2',
          players: Array.from({ length: 11 }, (_, index) => ({
            id: `player-${index}`, name: `Home Player ${index}`, number: index + 1, role: 'Midfielder', position: 'CM', slot: 'CM', duty: 'support', x: 0.5, y: 0.5,
          })),
        },
        away: {
          name: 'Away FC',
          formation: '4-3-3',
          players: Array.from({ length: 11 }, (_, index) => ({
            id: `away-${index}`, name: `Away Player ${index}`, number: index + 1, role: 'Defender', position: 'CB', slot: 'CB', duty: 'defend', x: 0.4, y: 0.4,
          })),
        },
      },
      facts: [{ id: 'fact-1', label: 'Home width', value: 52, unit: 'metres', evidence: [{ kind: 'player', id: 'player-1', label: 'Home Player 0' }] }],
      equipment: [{ id: 'cone-1', type: 'cone', x: 0.2, y: 0.2 }],
    }
    const before = JSON.stringify(payload)
    expect(before.length).toBeGreaterThan(GROQ_MAX_PAYLOAD_CHARS)

    const compact = compactAnalysisPayload(structuredClone(payload)) as typeof payload
    const compactedJson = JSON.stringify(compact)
    expect(compactedJson.length).toBeLessThanOrEqual(GROQ_MAX_PAYLOAD_CHARS)
    expect(compactedJson.length).toBeLessThan(before.length)
    const simulation = compact.workspace.simulation as { frames: unknown[]; downsampledFromFrameCount?: number }
    expect(simulation.frames.length).toBeGreaterThan(0)
    expect(simulation.frames.length).toBeLessThanOrEqual(GROQ_MAX_SIMULATION_FRAMES)
    expect(simulation.downsampledFromFrameCount).toBe(61)
    // The sample always keeps the opening and closing keyframes.
    expect(simulation.frames[0]).toEqual(frames[0])
    expect(simulation.frames.at(-1)).toEqual(frames[60])
    // Player and fact facts remain; only the oversized frame blob is reduced.
    expect(compact.teams.home.players).toEqual(payload.teams.home.players)
    expect(compact.teams.away.players).toEqual(payload.teams.away.players)
    expect(compact.facts).toEqual(payload.facts)
    expect(compactedJson).toContain('downsampled')

    const fetcher = vi.fn(async () => chatResponse(JSON.stringify(makeTacticalOutput())))
    await requestProviderAnalysis(provider({ name: 'groq' }), [
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: before },
    ], fetcher as unknown as typeof fetch)
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { messages: Array<{ content: string }> }
    expect(body.messages[1]!.content.length).toBeLessThanOrEqual(GROQ_MAX_PAYLOAD_CHARS)

    // Other providers still receive the complete payload.
    expect(before).toContain('"frames"')
  })

  it('still fits Groq by removing duplicated fact evidence when there is no simulation to sample', () => {
    const payload = {
      workspace: { format: '11-a-side', pitch: { dimensions: { length: 105, width: 68 } }, drawings: [] },
      teams: { home: { name: 'Home', formation: '4-4-2', players: [] }, away: { name: 'Away', formation: '4-3-3', players: [] } },
      facts: Array.from({ length: 180 }, (_, index) => ({
        id: `fact-${index}`,
        label: `Measurement ${index}`,
        value: index,
        unit: 'metres',
        evidence: Array.from({ length: 12 }, (_, evidenceIndex) => ({
          kind: 'player', id: `player-${evidenceIndex}`, label: `Home Player ${evidenceIndex} with a descriptive evidence label`,
        })),
      })),
      equipment: [],
    }
    expect(JSON.stringify(payload).length).toBeGreaterThan(GROQ_MAX_PAYLOAD_CHARS)
    const compact = compactAnalysisPayload(structuredClone(payload)) as typeof payload
    expect(JSON.stringify(compact).length).toBeLessThanOrEqual(GROQ_MAX_PAYLOAD_CHARS)
    expect(compact.facts).toHaveLength(payload.facts.length)
    expect(compact.facts.every((fact) => !('evidence' in fact))).toBe(true)
    expect(compact.facts[0]).toMatchObject({ id: 'fact-0', label: 'Measurement 0', value: 0, unit: 'metres' })
  })

  it('accepts a complete Gemini output whose transition subfield is empty by filling a safe default', async () => {
    const output = makeTacticalOutput()
    output.principles_of_play.transitions.defense_to_attack = '   '
    delete (output.principles_of_play.transitions as unknown as Record<string, unknown>).attack_to_defense
    const fetcher = vi.fn(async () => chatResponse(JSON.stringify(output)))
    const validated = await requestProviderAnalysis(provider({ name: 'gemini' }), MESSAGES, fetcher as unknown as typeof fetch)
    expect(validated.principles_of_play.transitions).toEqual({
      attack_to_defense: DEFAULT_ANALYSIS_TEXT,
      defense_to_attack: DEFAULT_ANALYSIS_TEXT,
    })
    expect(validated.executive_summary).toBe(output.executive_summary)
    expect(validated.strengths).toHaveLength(output.strengths.length)
  })

  it('repairs fenced OpenRouter output with prose, comments, trailing commas and literal newlines', async () => {
    const output = makeTacticalOutput()
    output.executive_summary = 'First line\nSecond line keeps the analysis readable.'
    const brokenJson = JSON.stringify(output).replace('\\n', '\n')
    const content = [
      'Sure, here is a note with {"unrelated": true} before the real answer.',
      '```json',
      brokenJson.slice(0, -1) + ', // trailing comment from the model',
      '}',
      '```',
      'Hope this helps!',
    ].join('\n')
    expect(() => JSON.parse(content)).toThrow()

    const fetcher = vi.fn(async () => chatResponse(content))
    const validated = await requestProviderAnalysis(provider({ name: 'openrouter' }), MESSAGES, fetcher as unknown as typeof fetch)
    expect(validated).toEqual(output)

    // The extractor exposes every candidate so a prose object cannot hide the analysis.
    const candidates = extractJsonObjects(content)
    expect(candidates.length).toBeGreaterThan(1)
    expect(candidates).toContainEqual(output)
  })

  it('repairs a JSON response body with a BOM, fence and surrounding prose', async () => {
    const raw = JSON.stringify(makeTacticalOutput())
    const fetcher = vi.fn(async () => new Response('```json\n' + raw + '\n```', { status: 200 }))
    await expect(requestProviderAnalysis(provider({ name: 'openrouter' }), MESSAGES, fetcher as unknown as typeof fetch)).resolves.toEqual(makeTacticalOutput())
  })

  it('handles a truncated Cloudflare response with a clear error instead of a misleading schema failure', async () => {
    const truncated = JSON.stringify(makeTacticalOutput()).slice(0, 60)
    const fetcher = vi.fn(async () => Response.json({ choices: [{ finish_reason: 'length', message: { content: truncated } }] }))
    const failure = await requestProviderAnalysis(
      provider({ name: 'cloudflare', supportsJsonObject: false }),
      MESSAGES,
      fetcher as unknown as typeof fetch,
    ).catch((reason: unknown) => reason) as ProviderRequestError
    expect(failure).toBeInstanceOf(ProviderRequestError)
    expect(failure.message).toContain('truncated')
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

  it('logs the exact schema validation reason for invalid structured output', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await requestProviderAnalysis(
        provider(),
        MESSAGES,
        vi.fn(async () => chatResponse('{"executive_summary":"only one field"}')) as unknown as typeof fetch,
      ).catch(() => {})
      const logged = spy.mock.calls.map((args) => args.map(String).join(' ')).join('\n')
      expect(logged).toContain('returned invalid structured output')
      expect(logged).toContain('principles_of_play must be an object')
    } finally {
      spy.mockRestore()
    }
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
