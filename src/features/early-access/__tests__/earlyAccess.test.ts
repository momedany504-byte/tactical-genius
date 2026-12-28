import { describe, expect, it, vi } from 'vitest'
import {
  earlyAccessCopy,
} from '../earlyAccessCopy'
import {
  EARLY_ACCESS_CONTACT_MAX, earlyAccessErrorMessage, isValidEarlyAccessContact, normalizeEarlyAccessContact,
} from '@/config/earlyAccess'
import { planSummary } from '@/config/pricing'
import { handleEarlyAccessRequest } from '../../../../server/earlyAccessHandler'
import type { EarlyAccessEnvironment } from '../../../../server/earlyAccessHandler'

const BASE = 'https://supabase.example.test'

function mockBackend(options: { ipCount?: number; contactCount?: number; insertFails?: boolean; alreadyRegistered?: boolean } = {}) {
  const calls: Array<{ url: string; method: string; body: unknown }> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    let body: unknown = null
    if (typeof init?.body === 'string') body = JSON.parse(init.body)
    calls.push({ url, method, body })
    if (method === 'GET') {
      // The permanent idempotency lookup uses limit=1; the rate-limit reads
      // use larger limits. Only the former reports an existing registration.
      if (url.includes('contact_hash=eq.') && url.includes('limit=1')) {
        return Response.json(options.alreadyRegistered ? [{ id: 'existing' }] : [])
      }
      const count = url.includes('ip_hash=eq.') ? (options.ipCount ?? 0) : (options.contactCount ?? 0)
      return Response.json(Array.from({ length: count }, (_, index) => ({ id: `row-${index}` })))
    }
    if (method === 'POST') return options.insertFails ? new Response('{}', { status: 500 }) : new Response(null, { status: 201 })
    return new Response('unexpected', { status: 500 })
  })
  return { fetcher: fetcher as unknown as typeof fetch, calls }
}

function env(overrides: Partial<EarlyAccessEnvironment> = {}): EarlyAccessEnvironment {
  return { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-secret', ...overrides }
}

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    planChoice: 'pack', contact: '  Coach@Example.com  ', locale: 'en', pitchFormat: '11-a-side',
    triggerReason: 'quota_reached', createdAt: '2026-12-27T10:00:00.000Z', ...overrides,
  }
}

function request(body: unknown = validBody(), init: RequestInit = {}) {
  return new Request('https://app.example.test/api/early-access', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...init,
  })
}

describe('Early Access fixed copy and contact validation', () => {
  it('uses the exact fixed EN/AR titles, CTAs, body and success messages with pricing from config', () => {
    const en = earlyAccessCopy('en')
    const ar = earlyAccessCopy('ar')
    expect(en.titles).toEqual({
      quota_reached: "You've used your 3 free deep analyses",
      pro_feature: 'Pro Feature — In Final Release Prep',
    })
    expect(ar.titles).toEqual({
      quota_reached: 'خلّصت تحليلاتك العميقة المجانية',
      pro_feature: 'ميزة Pro — قيد التجهيز النهائي',
    })
    expect(en.body).toBe('The core board and standard exports stay free forever. Pro is currently in final preparation before release with print-ready PDF match reports, the full Match Pack, and advanced coaching tools. Choose your preferred plan to reserve founding-member early access:')
    expect(ar.body).toBe('الاستوديو وكل أدوات التصميم الأساسية متاحين مجاناً دايماً. باقة Pro حالياً في مرحلة التجهيز النهائية قبل الفتح الرسمي بتقارير PDF جاهزة للّاعبين وحزمة يوم الماتش وأدوات التحليل المتقدمة — اختر الباقة المناسبة لك لتأكيد مكانك في الدخول المبكر بسعر الأعضاء الأوائل:')
    expect(en.primaryCta).toBe('Join Early Access')
    expect(ar.primaryCta).toBe('احجز مكانك في Early Access')
    expect('secondaryCta' in en).toBe(false)
    expect(JSON.stringify({ en, ar })).not.toMatch(/shape check|التحليل الهندسي/)
    expect(en.placeholder).toBe('Email or WhatsApp (e.g. +44... / +971...)')
    expect(ar.placeholder).toBe('إيميلك أو رقم واتساب (مثال: +971...)')
    expect(en.success).toBe("Your early access spot is confirmed. Pro features are in final preparation, and you'll receive your activation link directly at founding pricing as soon as access opens.")
    expect(ar.success).toBe('تم تأكيد تسجيلك في الدخول المبكر. المميزات الاحترافية في مرحلة التجهيز النهائية، وبمجرد فتحها هيوصلك رابط التفعيل مباشرة بسعر الأعضاء الأوائل.')
    expect(en.planLabels.pack).toBe(planSummary('pack', 'en'))
    expect(en.planLabels.pro).toBe(planSummary('pro', 'en'))
    expect(ar.planLabels.pack).toBe(planSummary('pack', 'ar'))
    expect(ar.planLabels.pro).toBe(planSummary('pro', 'ar'))
    expect(en.planLabels.pack).toContain('$10')
    expect(en.planLabels.pack).toContain('25')
    expect(en.planLabels.pro).toContain('$12')
    expect(en.planLabels.pro).toContain('50')
    expect(en.refundLink).toBe('Refund Policy')
    expect(ar.refundLink).toBe('سياسة الاسترجاع')
    const copy = JSON.stringify({ en, ar })
    expect(copy.toLowerCase()).not.toMatch(/academy|stripe|paddle|lemon squeezy|gumroad|checkout|payment processor/)
    for (const text of [en.titles.quota_reached, en.titles.pro_feature, en.body, en.success, ar.titles.quota_reached, ar.titles.pro_feature, ar.body, ar.success]) {
      expect(text).not.toMatch(/[?؟]/)
    }
  })

  it('validates emails and WhatsApp numbers without throwing', () => {
    expect(isValidEarlyAccessContact('coach@example.com')).toBe(true)
    expect(isValidEarlyAccessContact('+971 50 123 4567')).toBe(true)
    expect(isValidEarlyAccessContact('+44 (0)7700 900123')).toBe(true)
    expect(isValidEarlyAccessContact('')).toBe(false)
    expect(isValidEarlyAccessContact('not-a-contact')).toBe(false)
    expect(isValidEarlyAccessContact('user@')).toBe(false)
    expect(isValidEarlyAccessContact('123')).toBe(false)
    expect(isValidEarlyAccessContact('+1234567890123456')).toBe(false)
    expect(isValidEarlyAccessContact('x'.repeat(EARLY_ACCESS_CONTACT_MAX + 1))).toBe(false)
    expect(normalizeEarlyAccessContact('  +971   50  ')).toBe('+971 50')
    expect(earlyAccessErrorMessage('invalid_contact', 'en')).toContain('valid email')
    expect(earlyAccessErrorMessage('invalid_contact', 'ar')).toMatch(/بريداً|واتساب/)
    expect(earlyAccessErrorMessage('rate_limited', 'en')).toContain('wait')
    expect(earlyAccessErrorMessage('whatever', 'ar')).toBeTruthy()
  })
})

describe('POST /api/early-access registration', () => {
  it('persists every required field and the hashed rate-limit keys, returning { ok: true } only after insert', async () => {
    const backend = mockBackend()
    const response = await handleEarlyAccessRequest(request(), env(), backend.fetcher)
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ ok: true })
    const insert = backend.calls.find((call) => call.method === 'POST')
    expect(insert).toBeDefined()
    expect(insert!.body).toMatchObject({
      plan_choice: 'pack', contact: 'Coach@Example.com', locale: 'en', pitch_format: '11-a-side',
      trigger_reason: 'quota_reached', client_created_at: '2026-12-27T10:00:00.000Z',
    })
    expect((insert!.body as { ip_hash?: string }).ip_hash).toMatch(/^[a-f0-9]{64}$/)
    expect((insert!.body as { contact_hash?: string }).contact_hash).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(insert!.body)).not.toContain('service-secret')
    expect(backend.calls.filter((call) => call.method === 'GET')).toHaveLength(3)
  })

  it('treats an already-registered contact as an idempotent success without inserting again', async () => {
    const backend = mockBackend({ alreadyRegistered: true })
    const response = await handleEarlyAccessRequest(request(), env(), backend.fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, alreadyRegistered: true })
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
    // Only the permanent duplicate lookup is needed.
    expect(backend.calls).toHaveLength(1)
  })

  it('treats a concurrent unique-constraint conflict as already registered', async () => {
    const conflictFetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if ((init?.method ?? 'GET') === 'GET') return Response.json([])
      if (url.includes('/rest/v1/early_access_requests')) {
        return Response.json({ code: '23505', message: 'duplicate key value violates unique constraint' }, { status: 409 })
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch
    const response = await handleEarlyAccessRequest(request(), env(), conflictFetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, alreadyRegistered: true })
  })

  it('reports a missing table or column as a setup problem, never as a vague retryable outage', async () => {
    const missingTableFetcher = vi.fn(async () =>
      Response.json({ code: '42P01', message: 'relation "public.early_access_requests" does not exist' }, { status: 404 }),
    ) as unknown as typeof fetch
    const missing = await handleEarlyAccessRequest(request(), env(), missingTableFetcher)
    expect(missing.status).toBe(503)
    expect(await missing.json()).toEqual({ error: 'setup_required' })

    const missingColumnFetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return Response.json([])
      return Response.json({ code: 'PGRST204', message: "Could not find the 'contact_hash' column" }, { status: 400 })
    }) as unknown as typeof fetch
    const missingColumn = await handleEarlyAccessRequest(request(), env(), missingColumnFetcher)
    expect(missingColumn.status).toBe(503)
    expect(await missingColumn.json()).toEqual({ error: 'setup_required' })
  })

  it('rejects invalid contacts and invalid request fields without inserting or faking success', async () => {
    for (const body of [validBody({ contact: 'nope' }), validBody({ contact: '' }), validBody({ contact: 'x'.repeat(500) })]) {
      const backend = mockBackend()
      const response = await handleEarlyAccessRequest(request(body), env(), backend.fetcher)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'invalid_contact' })
      expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
    }
    for (const body of [
      validBody({ planChoice: 'academy' }), validBody({ planChoice: 'pro', locale: 'fr' }),
      validBody({ pitchFormat: '9-a-side' }), validBody({ triggerReason: 'newsletter' }), [],
    ]) {
      const backend = mockBackend()
      const response = await handleEarlyAccessRequest(request(body), env(), backend.fetcher)
      expect(response.status).toBe(400)
      expect(backend.calls.some((call) => call.method === 'POST')).toBe(false)
    }
    const malformed = await handleEarlyAccessRequest(
      new Request('https://app.example.test/api/early-access', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' }),
      env(), mockBackend().fetcher,
    )
    expect(malformed.status).toBe(400)
  })

  it('enforces persistent per-IP/hour and per-contact/day rate limits', async () => {
    const ipLimited = mockBackend({ ipCount: 10 })
    const ipResponse = await handleEarlyAccessRequest(request(), env(), ipLimited.fetcher)
    expect(ipResponse.status).toBe(429)
    expect(await ipResponse.json()).toEqual({ error: 'rate_limited' })
    expect(ipLimited.calls.some((call) => call.method === 'POST')).toBe(false)

    const contactLimited = mockBackend({ contactCount: 3 })
    const contactResponse = await handleEarlyAccessRequest(request(), env(), contactLimited.fetcher)
    expect(contactResponse.status).toBe(429)
    expect(contactLimited.calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('fails closed without configuration and never claims success when persistence fails', async () => {
    const unconfigured = mockBackend()
    const missing = await handleEarlyAccessRequest(request(), env({ SUPABASE_SERVICE_ROLE_KEY: undefined }), unconfigured.fetcher)
    expect(missing.status).toBe(503)
    expect(await missing.json()).toEqual({ error: 'not_configured' })
    expect(unconfigured.calls).toHaveLength(0)

    const failing = mockBackend({ insertFails: true })
    const failed = await handleEarlyAccessRequest(request(), env(), failing.fetcher)
    expect(failed.status).toBe(502)
    expect(await failed.json()).toEqual({ error: 'unavailable' })

    const wrongMethod = await handleEarlyAccessRequest(
      new Request('https://app.example.test/api/early-access'), env(), mockBackend().fetcher,
    )
    expect(wrongMethod.status).toBe(405)
  })
})
