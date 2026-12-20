import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleAnalysisRequest } from '../../../../server/analysisHandler'

describe('analysis provider request', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends the configured Gemini endpoint and OpenAI-compatible JSON request, safely logs provider errors', async () => {
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
    const providerKey = 'provider-test-secret'
    const supabaseToken = 'supabase-user-test-secret'
    const payload = { schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'en', workspace: { id: 'workspace-1' }, facts: [] }
    const providerErrorPrefix = `provider rejected request; key=${providerKey}; auth=Bearer ${supabaseToken}; `
    const providerError = `${providerErrorPrefix}${'x'.repeat(1400)}`
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      String(input).endsWith('/auth/v1/user')
        ? new Response('{}', { status: 200 })
        : String(input).includes('/rpc/tg_can_analyze_workspace')
          ? new Response('true', { status: 200 })
          : String(input).includes('/rpc/tg_consume_analysis_rate_limit')
            ? new Response('true', { status: 200 })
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
    expect(errorBody).toEqual({ error: 'provider_error' })
    expect(JSON.stringify(errorBody)).not.toContain(providerKey)
    expect(JSON.stringify(errorBody)).not.toContain(supabaseToken)

    const [providerUrl, providerInit] = fetchMock.mock.calls[3] ?? []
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

  it('requests complete Arabic analysis when Arabic is selected', async () => {
    const payload = { schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'ar', workspace: { id: 'workspace-1' }, teamPrinciples: [{ squadName: 'First Team', principles: 'Protect the centre' }], facts: [] }
    const arabicResponse = {
      disclaimer: 'يستند هذا التحليل إلى أدلة مساحة العمل المقدمة فقط.',
      findings: [{ id: 'finding-1', category: 'positioning', severity: 'medium', title: 'تباعد بين الخطوط', explanation: 'تظهر المسافة في الإعداد المقدم.', recommendation: 'قرّب خط الوسط من الدفاع.', evidence: [{ kind: 'workspace', id: 'workspace-1', label: 'مساحة العمل' }], assumptions: ['لا تتوفر بيانات أحداث المباراة.'] }],
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input).endsWith('/auth/v1/user')) return new Response('{}', { status: 200 })
      if (String(input).includes('/rpc/tg_can_analyze_workspace')) return new Response('true', { status: 200 })
      if (String(input).includes('/rpc/tg_consume_analysis_rate_limit')) return new Response('true', { status: 200 })
      return new Response(JSON.stringify({ model: 'configured-model', choices: [{ message: { content: JSON.stringify(arabicResponse) } }] }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const response = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze', {
      method: 'POST',
      headers: { authorization: 'Bearer user-token', 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }), {
      AI_PROVIDER_URL: 'https://provider.example.test/chat/completions',
      AI_PROVIDER_API_KEY: 'provider-key',
      AI_PROVIDER_MODEL: 'configured-model',
      SUPABASE_URL: 'https://supabase.example.test',
      SUPABASE_ANON_KEY: 'anon-key',
    })

    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.findings[0].title).toBe('تباعد بين الخطوط')
    const body = JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body)) as { messages: Array<{ role: string; content: string }> }
    expect(body.messages[0]?.content).toContain('entirely in that language')
    expect(body.messages[0]?.content).toContain('natural, complete Arabic')
    expect(body.messages[1]?.content).toBe(JSON.stringify(payload))
  })

  it('denies workspace analysis when the signed-in role lacks analyst access', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/auth/v1/user')
      ? new Response('{}', { status: 200 })
      : new Response('false', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const response = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze', {
      method: 'POST', headers: { authorization: 'Bearer viewer-token', 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'en', workspace: { id: 'workspace-1' }, facts: [] }),
    }), { AI_PROVIDER_URL: 'https://provider.test', AI_PROVIDER_API_KEY: 'key', AI_PROVIDER_MODEL: 'model', SUPABASE_URL: 'https://supabase.example.test', SUPABASE_ANON_KEY: 'anon' })
    expect(response.status).toBe(403)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('rejects an unsupported payload language before authentication', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const response = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze', {
      method: 'POST',
      headers: { authorization: 'Bearer user-token', 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', facts: [], language: 'fr' }),
    }), {
      AI_PROVIDER_URL: 'https://provider.example.test/chat/completions',
      AI_PROVIDER_API_KEY: 'provider-key',
      AI_PROVIDER_MODEL: 'configured-model',
      SUPABASE_URL: 'https://supabase.example.test',
      SUPABASE_ANON_KEY: 'anon-key',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'unsupported_payload' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('validates the payload before reporting missing authentication or configuration', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/auth/v1/user')
      ? new Response('{}', { status: 200 })
      : new Response('true', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const malformed = new Request('https://app.example.test/api/analyze', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 2, language: 'en', sessionId: 'session-1', workspace: {}, facts: [] }),
    })
    const invalid = await handleAnalysisRequest(malformed, {})
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toEqual({ error: 'unsupported_payload' })
    expect(fetchMock).not.toHaveBeenCalled()

    const unauthenticated = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'en', workspace: {}, facts: [] }),
    }), { AI_PROVIDER_URL: 'https://provider.example.test', AI_PROVIDER_API_KEY: 'key', AI_PROVIDER_MODEL: 'model', SUPABASE_URL: 'https://supabase.example.test', SUPABASE_ANON_KEY: 'anon-key' })
    expect(unauthenticated.status).toBe(401)
    expect(await unauthenticated.json()).toEqual({ error: 'authentication_required' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports missing provider configuration as unavailable only after authentication', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/auth/v1/user')
      ? new Response('{}', { status: 200 })
      : new Response('true', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const request = () => new Request('https://app.example.test/api/analyze', {
      method: 'POST',
      headers: { authorization: 'Bearer user-token', 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'en', workspace: {}, facts: [] }),
    })
    const env = { SUPABASE_URL: 'https://supabase.example.test', SUPABASE_ANON_KEY: 'anon-key' }
    const response = await handleAnalysisRequest(request(), env)
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'analysis_not_configured' })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const anonymous = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'en', workspace: {}, facts: [] }),
    }), env)
    expect(anonymous.status).toBe(401)
  })

  it('keeps server metadata and facts and ignores other fields from the provider result', async () => {
    const payload = { schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'ar', workspace: { id: 'workspace-1' }, facts: [] }
    const providerContent = {
      schemaVersion: 999,
      analysisId: 'provider-forged-id',
      createdAt: '1999-01-01T00:00:00.000Z',
      provider: { model: 'forged-model', version: 'forged' },
      facts: [{ id: 'forged-fact', label: 'Forged', value: 1, unit: 'count', evidence: [] }],
      extra: 'not part of the result schema',
      disclaimer: '  تحليل تجريبي يستند إلى مساحة العمل.  ',
      findings: [],
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input).endsWith('/auth/v1/user')) return new Response('{}', { status: 200 })
      if (String(input).includes('/rpc/tg_can_analyze_workspace')) return new Response('true', { status: 200 })
      if (String(input).includes('/rpc/tg_consume_analysis_rate_limit')) return new Response('true', { status: 200 })
      return new Response(JSON.stringify({ model: 'actual-provider-model', choices: [{ message: { content: JSON.stringify(providerContent) } }] }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const response = await handleAnalysisRequest(new Request('https://app.example.test/api/analyze', {
      method: 'POST',
      headers: { authorization: 'Bearer user-token', 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }), {
      AI_PROVIDER_URL: 'https://provider.example.test/chat/completions',
      AI_PROVIDER_API_KEY: 'provider-key',
      AI_PROVIDER_MODEL: 'configured-model',
      SUPABASE_URL: 'https://supabase.example.test',
      SUPABASE_ANON_KEY: 'anon-key',
    })
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result).toMatchObject({
      schemaVersion: 1,
      provider: { model: 'configured-model', version: 'actual-provider-model' },
      disclaimer: 'تحليل تجريبي يستند إلى مساحة العمل.',
      findings: [],
      facts: [],
    })
    expect(result.analysisId).not.toBe('provider-forged-id')
    expect(result.createdAt).not.toBe('1999-01-01T00:00:00.000Z')
    expect(result).not.toHaveProperty('extra')
    const body = JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body)) as { messages: Array<{ role: string; content: string }> }
    expect(body.messages[0]?.content).toContain('"disclaimer":"string","findings"')
    expect(body.messages[0]?.content).not.toContain('"analysisId":"string"')
  })

  it('rejects requests from other origins and stops after the database rate limit', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/user')) return new Response('{}', { status: 200 })
      if (url.includes('/rpc/tg_can_analyze_workspace')) return new Response('true', { status: 200 })
      if (url.includes('/rpc/tg_consume_analysis_rate_limit')) return new Response('false', { status: 200 })
      return new Response('{}', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const env = { AI_PROVIDER_URL: 'https://provider.example.test', AI_PROVIDER_API_KEY: 'provider-key', AI_PROVIDER_MODEL: 'model', SUPABASE_URL: 'https://supabase.example.test', SUPABASE_ANON_KEY: 'anon-key', APP_ORIGIN: 'https://coach.example.test' }
    const request = (origin: string) => new Request('https://coach.example.test/api/analyze', {
      method: 'POST', headers: { authorization: 'Bearer user-token', origin, 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, organizationId: '11111111-1111-4111-8111-111111111111', sessionId: 'session-1', sessionName: 'Test session', format: '11-a-side', language: 'en', workspace: {}, facts: [] }),
    })
    const blockedOrigin = await handleAnalysisRequest(request('https://attacker.example.test'), env)
    expect(blockedOrigin.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
    const limited = await handleAnalysisRequest(request('https://coach.example.test'), env)
    expect(limited.status).toBe(429)
    expect(await limited.json()).toEqual({ error: 'rate_limited' })
  })
})
