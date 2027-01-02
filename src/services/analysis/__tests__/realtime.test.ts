import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeTacticalOutput } from '@/test/analysisFixture'

interface MockChannel {
  name: string
  config: unknown
  handlers: Array<{ event: string; filter: unknown; callback: (payload: unknown) => void }>
  statusCallback: ((status: string) => void) | null
  removed: boolean
  on: (event: string, filter: unknown, callback: (payload: unknown) => void) => MockChannel
  subscribe: (callback: (status: string) => void) => MockChannel
}

interface MockClient {
  url: string
  params: unknown
  accessToken: (() => Promise<string | null>) | null
  authTokens: string[]
  channels: MockChannel[]
  disconnected: boolean
}

const mockState = vi.hoisted(() => ({
  clients: [] as MockClient[],
  failAuth: false,
}))

vi.mock('@supabase/realtime-js', () => {
  class RealtimeClient {
    url: string
    params: unknown
    accessToken: (() => Promise<string | null>) | null
    authTokens: string[] = []
    channels: MockChannel[] = []
    disconnected = false

    constructor(url: string, options: { params?: unknown; accessToken?: () => Promise<string | null> } = {}) {
      this.url = url
      this.params = options.params
      this.accessToken = options.accessToken ?? null
      mockState.clients.push(this)
    }

    async setAuth(token: string): Promise<void> {
      this.authTokens.push(token)
      if (mockState.failAuth) throw new Error('auth failed')
    }

    channel(name: string, config?: unknown): MockChannel {
      const channel: MockChannel = {
        name, config, handlers: [], statusCallback: null, removed: false,
        on: (event, filter, callback) => {
          channel.handlers.push({ event, filter, callback })
          return channel
        },
        subscribe: (callback) => {
          channel.statusCallback = callback
          return channel
        },
      }
      this.channels.push(channel)
      return channel
    }

    async removeChannel(channel: MockChannel): Promise<'ok'> {
      channel.removed = true
      return 'ok'
    }

    async disconnect(): Promise<'ok'> {
      this.disconnected = true
      return 'ok'
    }
  }
  return { RealtimeClient }
})

import {
  ANALYSIS_JOB_POLL_INTERVAL_MS,
  canUseAnalysisRealtime,
  fetchAnalysisJob,
  fetchAnalysisJobRow,
  parseAnalysisQueueRow,
  subscribeToAnalysisJob,
  watchAnalysisJob,
} from '../realtime'

const SESSION = {
  access_token: 'access-token',
  refresh_token: 'refresh-token',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: 'user-1', email: 'coach@example.test' },
}

const ROW = {
  id: 'job-1',
  user_id: 'user-1',
  payload: { schemaVersion: 1, language: 'en' },
  priority: 1,
  status: 'completed',
  provider_used: 'groq',
  attempts: 1,
  error_message: null,
  result: makeTacticalOutput(),
  created_at: '2026-12-23T10:00:00.000Z',
  updated_at: '2026-12-23T10:00:05.000Z',
}

const flush = async (): Promise<void> => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

describe('analysis queue realtime transport', () => {
  const storage = new Map<string, string>()

  beforeEach(() => {
    storage.clear()
    mockState.clients.length = 0
    mockState.failAuth = false
    vi.stubEnv('VITE_SUPABASE_URL', 'https://supabase.example.test')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key')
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
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('parses transport rows and rejects rows without an id or known status', () => {
    expect(parseAnalysisQueueRow(ROW)).toEqual(ROW)
    expect(parseAnalysisQueueRow({ ...ROW, status: 'pending', result: null, provider_used: null })).toMatchObject({ status: 'pending', result: null, provider_used: null })
    expect(parseAnalysisQueueRow({ id: 'job-min', status: 'pending' })).toEqual({
      id: 'job-min', user_id: '', priority: 0, status: 'pending', provider_used: null, attempts: 0,
      error_message: null, result: null, created_at: '', updated_at: '',
    })
    for (const invalid of [
      null, 'row', [], { ...ROW, id: '' }, { ...ROW, status: 'queued' }, { ...ROW, status: undefined },
    ]) {
      expect(parseAnalysisQueueRow(invalid)).toBeNull()
    }
    expect(parseAnalysisQueueRow({ ...ROW, payload: 'text', result: ['not', 'object'] })).toMatchObject({
      id: 'job-1', status: 'completed',
    })
    expect(parseAnalysisQueueRow({ ...ROW, payload: 'text', result: ['not', 'object'] })).not.toHaveProperty('payload')
    expect(parseAnalysisQueueRow({ ...ROW, payload: 'text', result: ['not', 'object'] })?.result).toBeNull()
  })

  it('reports Realtime availability only when both config and a signed-in session exist', () => {
    expect(canUseAnalysisRealtime()).toBe(false)
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    expect(canUseAnalysisRealtime()).toBe(true)
    vi.stubEnv('VITE_SUPABASE_URL', '')
    expect(canUseAnalysisRealtime()).toBe(false)
  })

  it('fetches one job row with the caller token as a polling fallback', async () => {
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    const fetchMock = vi.fn(async () => Response.json([ROW]))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchAnalysisJobRow('job/1')).resolves.toEqual(ROW)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://supabase.example.test/rest/v1/analysis_queue?id=eq.job%2F1&select=*')
    expect(init.headers).toEqual({ apikey: 'anon-key', authorization: 'Bearer access-token' })
    expect(init.cache).toBe('no-store')

    vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
    await expect(fetchAnalysisJobRow('missing')).resolves.toBeNull()

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ not: 'array' })))
    await expect(fetchAnalysisJobRow('odd')).resolves.toBeNull()

    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
    await expect(fetchAnalysisJobRow('broken')).rejects.toThrow(/could not be read/)

    vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ ...ROW, id: 'job-other' }])))
    await expect(fetchAnalysisJobRow('job-other')).resolves.toMatchObject({ id: 'job-other' })
  })

  it('polls the signed guest endpoint with credentials when no session exists', async () => {
    const fetchMock = vi.fn(async () => Response.json({ row: ROW }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchAnalysisJobRow('job/1')).resolves.toEqual(ROW)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/analyze?job_id=job%2F1')
    expect(init.credentials).toBe('include')
    expect(new Headers(init.headers).has('authorization')).toBe(false)
    expect(new Headers(init.headers).get('accept')).toBe('application/json')

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    await expect(fetchAnalysisJobRow('missing')).rejects.toThrow(/Analysis job not found/)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ not: 'row' })))
    await expect(fetchAnalysisJobRow('odd')).resolves.toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
    await expect(fetchAnalysisJobRow('broken')).rejects.toThrow(/could not be read/)
  })

  it('falls back cleanly when a live subscription cannot be opened', () => {
    const onError = vi.fn()
    const cleanup = subscribeToAnalysisJob('job-1', { onRow: vi.fn(), onError })
    expect(onError).toHaveBeenCalledWith('Live analysis updates are unavailable; checking for the completed result instead.')
    expect(() => cleanup()).not.toThrow()
    expect(mockState.clients).toHaveLength(0)
  })

  it('subscribes to one job row with the user token and forwards parsed updates', async () => {
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    const onRow = vi.fn()
    const onError = vi.fn()
    const onSubscribed = vi.fn()
    const cleanup = subscribeToAnalysisJob('job-1', { onRow, onError, onSubscribed })
    await flush()
    expect(mockState.clients).toHaveLength(1)
    const client = mockState.clients[0]!
    expect(client.url).toBe('wss://supabase.example.test/realtime/v1')
    expect(client.params).toEqual({ apikey: 'anon-key' })
    expect(client.authTokens).toEqual(['access-token'])
    expect(client.channels).toHaveLength(1)
    const channel = client.channels[0]!
    expect(channel.name).toBe('analysis-job:job-1')
    expect(channel.handlers).toEqual([{
      event: 'postgres_changes',
      filter: { event: '*', schema: 'public', table: 'analysis_queue', filter: 'id=eq.job-1' },
      callback: expect.any(Function),
    }])

    channel.statusCallback?.('SUBSCRIBED')
    expect(onSubscribed).toHaveBeenCalledTimes(1)

    channel.handlers[0]!.callback({ new: { ...ROW, status: 'processing', result: null } })
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'job-1', status: 'processing', result: null }))
    channel.handlers[0]!.callback({ new: ROW })
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'job-1', status: 'completed' }))
    channel.handlers[0]!.callback({ new: { ...ROW, status: 'unknown' } })
    channel.handlers[0]!.callback(null)
    expect(onRow).toHaveBeenCalledTimes(2)

    channel.statusCallback?.('CHANNEL_ERROR')
    expect(onError).toHaveBeenCalledWith('Live analysis updates were interrupted; checking for the completed result instead.')

    cleanup()
    expect(channel.removed).toBe(true)
    await flush()
    expect(client.disconnected).toBe(true)
    expect(client.channels).toHaveLength(1)
  })

  it('refreshes an expiring session before polling so job reads use the new bearer token', async () => {
    storage.set('tg:cloud-session:v1', JSON.stringify({ ...SESSION, access_token: 'old-token', expires_at: 1 }))
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/v1/token?grant_type=refresh_token')) {
        return Response.json({
          access_token: 'fresh-token',
          refresh_token: 'fresh-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: 'user-1', email: 'coach@example.test' },
        })
      }
      return Response.json([ROW])
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchAnalysisJob('job-1')).resolves.toEqual(ROW)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [authUrl, authInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(authUrl).toBe('https://supabase.example.test/auth/v1/token?grant_type=refresh_token')
    expect(String(authInit.body)).toContain('refresh-token')
    const [jobUrl, jobInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(jobUrl).toBe('https://supabase.example.test/rest/v1/analysis_queue?id=eq.job-1&select=*')
    expect((jobInit.headers as Record<string, string>).authorization).toBe('Bearer fresh-token')
  })

  it('polls immediately and every 2.5 s after Realtime subscribes, then stops and unsubscribes on completion', async () => {
    vi.useFakeTimers()
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    const rows = [
      { ...ROW, status: 'pending', result: null, provider_used: null },
      { ...ROW, status: 'processing', result: null, provider_used: null },
      ROW,
    ]
    const fetchMock = vi.fn(async () => Response.json([rows.shift() ?? ROW]))
    vi.stubGlobal('fetch', fetchMock)
    const onRow = vi.fn()
    const onSubscribed = vi.fn()
    const stop = watchAnalysisJob('job-1', { onRow, onSubscribed })

    expect(ANALYSIS_JOB_POLL_INTERVAL_MS).toBe(2500)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'job-1', status: 'pending' }))

    const client = mockState.clients[0]!
    const channel = client.channels[0]!
    channel.statusCallback?.('SUBSCRIBED')
    await vi.advanceTimersByTimeAsync(0)
    expect(onSubscribed).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'processing' }))
    expect(channel.removed).toBe(false)

    await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'completed', provider_used: 'groq' }))
    expect(channel.removed).toBe(true)
    await flush()
    expect(client.disconnected).toBe(true)

    await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS * 4)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(onRow).toHaveBeenCalledTimes(3)
    stop()
  })

  it('stops polling immediately when a Realtime update reports completion', async () => {
    vi.useFakeTimers()
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    const fetchMock = vi.fn(async () => Response.json([{ ...ROW, status: 'pending', result: null, provider_used: null }]))
    vi.stubGlobal('fetch', fetchMock)
    const onRow = vi.fn()
    const stop = watchAnalysisJob('job-1', { onRow })
    await vi.advanceTimersByTimeAsync(0)
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const client = mockState.clients[0]!
    const channel = client.channels[0]!
    expect(channel.removed).toBe(false)

    channel.handlers[0]!.callback({ new: ROW })
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'completed', provider_used: 'groq' }))
    expect(channel.removed).toBe(true)
    await flush()
    expect(client.disconnected).toBe(true)

    await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS * 3)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onRow).toHaveBeenCalledTimes(2)
    stop()
  })

  it('stops polling and unsubscribes when a poll returns failed, and keeps polling through transient errors until cleanup', async () => {
    vi.useFakeTimers()
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    const outcomes: Array<() => Promise<Response>> = [
      async () => { throw new Error('offline') },
      async () => Response.json([{ ...ROW, status: 'pending', result: null, provider_used: null }]),
      async () => Response.json([{ ...ROW, status: 'failed', result: null, provider_used: null, error_message: 'Worker failed.' }]),
    ]
    const fetchMock = vi.fn(async () => (outcomes.shift()!)())
    vi.stubGlobal('fetch', fetchMock)
    const onRow = vi.fn()
    const onPollError = vi.fn()
    watchAnalysisJob('job-1', { onRow, onPollError })

    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onPollError).toHaveBeenCalledTimes(1)
    expect(onRow).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'pending' }))

    await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(onRow).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'failed' }))
    const client = mockState.clients[0]!
    expect(client.channels[0]?.removed).toBe(true)

    await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS * 3)
    expect(fetchMock).toHaveBeenCalledTimes(3)

    // A fresh watch stops polling and unsubscribes on caller cleanup (unmount).
    const secondFetch = vi.fn(async () => Response.json([{ ...ROW, status: 'pending', result: null, provider_used: null }]))
    vi.stubGlobal('fetch', secondFetch)
    const secondOnRow = vi.fn()
    const stop = watchAnalysisJob('job-2', { onRow: secondOnRow })
    await vi.advanceTimersByTimeAsync(0)
    expect(secondFetch).toHaveBeenCalledTimes(1)
    const secondClient = mockState.clients[mockState.clients.length - 1]!
    const secondChannel = secondClient.channels[0]!
    stop()
    expect(secondChannel.removed).toBe(true)
    await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS * 3)
    expect(secondFetch).toHaveBeenCalledTimes(1)
    expect(secondOnRow).toHaveBeenCalledTimes(1)
  })

  it('offers the polling fallback when Realtime authentication fails and drops late events after cleanup', async () => {
    storage.set('tg:cloud-session:v1', JSON.stringify(SESSION))
    mockState.failAuth = true
    const onError = vi.fn()
    const onRow = vi.fn()
    const cleanup = subscribeToAnalysisJob('job-2', { onRow, onError })
    await flush()
    expect(onError).toHaveBeenCalledWith('Live analysis updates are unavailable; checking for the completed result instead.')
    expect(mockState.clients[0]?.channels).toHaveLength(0)
    cleanup()
    await flush()
    expect(mockState.clients[0]?.disconnected).toBe(true)

    mockState.failAuth = false
    const lateOnRow = vi.fn()
    const cleanupLate = subscribeToAnalysisJob('job-3', { onRow: lateOnRow })
    await flush()
    const channel = mockState.clients[1]!.channels[0]!
    cleanupLate()
    channel.handlers[0]!.callback({ new: ROW })
    expect(lateOnRow).not.toHaveBeenCalled()
  })
})
