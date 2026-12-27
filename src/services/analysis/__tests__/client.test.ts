import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalysisPayload } from '@/domain/analysis'
import { AnalysisClientError, analysisEndpoint, enqueueAnalysis, QUOTA_REACHED_EN_MESSAGE } from '../client'
import { hashAnalysisPayload } from '../fingerprint'
import { analysisCacheKey } from '../cache'
import { makeQueuedResult, makeTacticalOutput } from '@/test/analysisFixture'

const SESSION = {
  access_token: 'access-token',
  refresh_token: 'refresh-token',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: 'user-1', email: 'coach@example.test' },
}

const PAYLOAD = {
  schemaVersion: 1,
  language: 'en',
  matchFormat: '11v11',
  sessionId: 'session-1',
  teams: { home: { name: 'Home', formation: '4-3-3', players: [] }, away: { name: 'Away', formation: '4-4-2', players: [] } },
  equipment: [],
} as unknown as AnalysisPayload

describe('analysis queue client', () => {
  const storage = new Map<string, string>()

  beforeEach(() => {
    storage.clear()
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    vi.stubEnv('VITE_TG_ANALYSIS_ENDPOINT', '')
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value) },
        removeItem: (key: string) => { storage.delete(key) },
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('enqueues the payload with the caller token and returns the job receipt', async () => {
    const fetchMock = vi.fn(async () => Response.json({ job_id: ' job-1 ', remaining_today: 9 }, { status: 202 }))
    vi.stubGlobal('fetch', fetchMock)
    const receipt = await enqueueAnalysis(PAYLOAD)
    expect(receipt).toEqual({ job_id: 'job-1', remaining_today: 9, remaining_guest: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/analyze')
    expect(init.method).toBe('POST')
    expect(init.cache).toBe('no-store')
    expect(init.credentials).toBe('include')
    expect(init.referrerPolicy).toBe('no-referrer')
    expect(new Headers(init.headers).get('content-type')).toBe('application/json')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer access-token')
    expect(JSON.parse(String(init.body))).toEqual(PAYLOAD)
    expect(JSON.parse(String(init.body))).not.toHaveProperty('organizationId')
  })

  it('accepts an admin receipt with a null remaining quota and omits auth for guests', async () => {
    storage.delete('tg:cloud-session:v1')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ job_id: 'job-admin', remaining_today: null }, { status: 202 })))
    await expect(enqueueAnalysis(PAYLOAD)).resolves.toEqual({ job_id: 'job-admin', remaining_today: null, remaining_guest: null })
    const init = (vi.mocked(fetch).mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(new Headers(init.headers).has('authorization')).toBe(false)
  })

  it('preserves a payload workspace id and honours a configured endpoint override', async () => {
    vi.stubEnv('VITE_TG_ANALYSIS_ENDPOINT', ' https://analysis.example.test/enqueue ')
    const fetchMock = vi.fn(async () => Response.json({ job_id: 'job-2', remaining_today: 1 }, { status: 202 }))
    vi.stubGlobal('fetch', fetchMock)
    const withWorkspace = { ...PAYLOAD, organizationId: 'org-1' } as AnalysisPayload
    await enqueueAnalysis(withWorkspace)
    expect(analysisEndpoint()).toBe('https://analysis.example.test/enqueue')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://analysis.example.test/enqueue')
    expect((JSON.parse(String(init.body)) as { organizationId?: string }).organizationId).toBe('org-1')
  })

  it('maps auth, quota, in-progress, invalid and configuration responses to distinct errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    await expect(enqueueAnalysis(PAYLOAD)).rejects.toMatchObject({ code: 'unauthorized', status: 401 })

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'quota_reached', message: 'تم استهلاك التحليلات العميقة المجانية.' }, { status: 429 })))
    const limited = await enqueueAnalysis(PAYLOAD).catch((error: unknown) => error as AnalysisClientError)
    expect(limited).toBeInstanceOf(AnalysisClientError)
    expect(limited).toMatchObject({ code: 'quota-reached', status: 429, message: 'تم استهلاك التحليلات العميقة المجانية.' })
    expect(QUOTA_REACHED_EN_MESSAGE).toContain('25')
    expect(QUOTA_REACHED_EN_MESSAGE).toContain('Pro')

    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 429 })))
    await expect(enqueueAnalysis(PAYLOAD)).rejects.toMatchObject({
      code: 'rate-limit', message: 'Too many requests for now. Please wait a moment and try again.',
    })

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'analysis_in_progress', message: 'يوجد تحليل قيد الانتظار.' }, { status: 409 })))
    await expect(enqueueAnalysis(PAYLOAD)).rejects.toMatchObject({ code: 'in-progress', status: 409, message: 'يوجد تحليل قيد الانتظار.' })

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({}, { status: 409 })))
    await expect(enqueueAnalysis(PAYLOAD)).rejects.toMatchObject({
      code: 'in-progress', message: 'An analysis is already pending for your account. Please wait for it to finish.',
    })

    for (const status of [400, 403, 413]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })))
      await expect(enqueueAnalysis(PAYLOAD), `HTTP ${status}`).rejects.toMatchObject({ code: 'invalid', status })
    }
    for (const status of [404, 501, 503]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })))
      await expect(enqueueAnalysis(PAYLOAD), `HTTP ${status}`).rejects.toMatchObject({ code: 'not-configured', status })
    }
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    await expect(enqueueAnalysis(PAYLOAD)).rejects.toMatchObject({ code: 'network', status: 500 })
  })

  it('rejects malformed success receipts and network failures, and lets aborts through', async () => {
    const badBodies: Array<{ body: unknown; status?: number }> = [
      { body: { remaining_today: 1 } },
      { body: { job_id: '   ', remaining_today: 1 } },
      { body: { job_id: 'job-1', remaining_today: 'many' } },
      { body: { job_id: 'job-1', remaining_today: 1, remaining_guest: 'many' } },
      { body: { job_id: 'job-1' } },
      { body: [] },
      { body: 'plain text' },
    ]
    for (const { body, status = 202 } of badBodies) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })))
      await expect(enqueueAnalysis(PAYLOAD), JSON.stringify(body)).rejects.toMatchObject({ code: 'invalid' })
    }

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed') }))
    await expect(enqueueAnalysis(PAYLOAD)).rejects.toMatchObject({ code: 'network', status: null })

    const abort = new DOMException('The operation was aborted.', 'AbortError')
    vi.stubGlobal('fetch', vi.fn(async () => { throw abort }))
    await expect(enqueueAnalysis(PAYLOAD)).rejects.toBe(abort)
  })

  it('returns a locally cached identical analysis without calling fetch', async () => {
    const record = makeQueuedResult({ analysisId: 'cached-job' })
    const hash = await hashAnalysisPayload(PAYLOAD)
    storage.set(analysisCacheKey('account:user-1'), JSON.stringify([{ hash, savedAt: record.createdAt, record }]))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const receipt = await enqueueAnalysis(PAYLOAD)
    expect(receipt.cached_record).toEqual(record)
    expect(receipt.job_id).toBe('cached-job')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('accepts a server-side cache hit without starting a queue job', async () => {
    const row = {
      id: 'cached-job', user_id: 'user-1', status: 'completed', provider_used: 'gemini',
      result: makeTacticalOutput(), created_at: '2026-12-23T10:00:00.000Z', updated_at: '2026-12-23T10:00:05.000Z',
    }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ cached: true, remaining_today: null, result: row }, { status: 200 })))
    const receipt = await enqueueAnalysis(PAYLOAD)
    expect(receipt.cached_record).toMatchObject({ analysisId: 'cached-job', provider: 'gemini' })
    expect(receipt.remaining_today).toBeNull()
  })
})
