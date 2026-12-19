import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleAnalysisRequest } from '../../../../server/analysisHandler'

describe('analysis provider request', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends the configured Gemini endpoint and OpenAI-compatible JSON request, safely logs provider errors', async () => {
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
    const providerKey = 'provider-test-secret'
    const supabaseToken = 'supabase-user-test-secret'
    const payload = { schemaVersion: 1, facts: [] }
    const providerErrorPrefix = `provider rejected request; key=${providerKey}; auth=Bearer ${supabaseToken}; `
    const providerError = `${providerErrorPrefix}${'x'.repeat(1400)}`
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      String(input).endsWith('/auth/v1/user')
        ? new Response('{}', { status: 200 })
        : new Response(providerError, { status: 400 }),
    )
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', fetchMock)

    const result = await handleAnalysisRequest(
      new Request('https://app.example.test/api/analyze', {
        method: 'POST',
        headers: { authorization: `Bearer ${supabaseToken}`, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
      {
        AI_PROVIDER_URL: endpoint,
        AI_PROVIDER_API_KEY: providerKey,
        AI_PROVIDER_MODEL: 'gemini-2.5-flash',
        SUPABASE_URL: 'https://supabase.example.test',
        SUPABASE_ANON_KEY: 'supabase-anon-test-secret',
      },
    )

    expect(result.status).toBe(502)
    const errorBody = await result.json()
    expect(errorBody).toMatchObject({ error: 'provider_error', status: 400 })
    expect(errorBody.detail).toContain('provider rejected request; key=[REDACTED]; auth=[REDACTED]')
    expect(errorBody.detail).toHaveLength(1200)
    expect(JSON.stringify(errorBody)).not.toContain(providerKey)
    expect(JSON.stringify(errorBody)).not.toContain(supabaseToken)

    const [providerUrl, providerInit] = fetchMock.mock.calls[1] ?? []
    expect(providerUrl).toBe(endpoint)
    expect(providerInit?.method).toBe('POST')
    const body = JSON.parse(String(providerInit?.body)) as {
      model: string
      temperature: number
      response_format: { type: string }
      messages: Array<{ role: string; content: string }>
    }
    expect(body).toMatchObject({
      model: 'gemini-2.5-flash',
      temperature: 0,
      response_format: { type: 'json_object' },
    })
    expect(body.messages.map(({ role }) => role)).toEqual(['system', 'user'])
    expect(body.messages[1]?.content).toBe(JSON.stringify(payload))

    expect(log).toHaveBeenCalledWith('Analysis provider returned an error response', expect.objectContaining({
      status: 400,
      responseText: expect.stringContaining('provider rejected request; key=[REDACTED]; auth=[REDACTED]'),
    }))
    const serializedLog = JSON.stringify(log.mock.calls)
    expect(serializedLog).not.toContain(providerKey)
    expect(serializedLog).not.toContain(supabaseToken)
    expect(serializedLog).not.toContain('Bearer ')
  })
})
