import { describe, expect, it } from 'vitest'
import { FREE_PLAN, PRICING } from '../../../config/pricing'
import { LEGAL_DOCUMENTS, LEGAL_LAST_UPDATED } from '../legalContent'
import type { LegalDocument, LegalDocumentId, LegalLanguage } from '../legalContent'

const ARABIC = /[\u0600-\u06FF]/
const LANGUAGES: readonly LegalLanguage[] = ['en', 'ar']
const DOCUMENT_IDS: readonly LegalDocumentId[] = ['privacy', 'terms', 'refund']

function allText(document: LegalDocument): string[] {
  return document.sections.flatMap((section) => [
    section.title,
    ...section.paragraphs,
    ...(section.bullets ?? []),
    ...(section.closing ?? []),
  ])
}

function fullText(document: LegalDocument): string {
  return [document.title, document.summary, ...allText(document)].join(' ')
}

function sectionText(document: LegalDocument, id: string): string {
  const section = document.sections.find((candidate) => candidate.id === id)
  if (!section) throw new Error(`Missing section "${id}"`)
  return [
    ...section.paragraphs,
    ...(section.bullets ?? []),
    ...(section.closing ?? []),
  ].join(' ')
}

function allUserFacingCopy(): string {
  return LANGUAGES.flatMap((language) =>
    DOCUMENT_IDS.map((id) => fullText(LEGAL_DOCUMENTS[language][id])),
  ).join('\n')
}

// Vendor names, infrastructure, model providers, identifiers and compliance
// labels must never leak into user-facing legal copy.
const BANNED_TERMS = [
  'supabase',
  'vercel',
  'github',
  'jitsi',
  'gemini',
  'deepseek',
  'openai',
  'groq',
  'openrouter',
  'cerebras',
  'mistral',
  'anthropic',
  'claude',
  'llama',
  'cloudflare',
  'firebase',
  'google analytics',
  'ga4',
  'postgres',
  'indexeddb',
  'localstorage',
  'cache storage',
  'api key',
  'anon key',
  'service worker',
  'websocket',
  'webrtc',
  'row level security',
  'realtime',
  '/api/',
  'iso 27001',
  'soc 2',
  'pci',
  'hipaa',
  'certified',
  // Payment-processor brand names are intentionally not named in legal copy.
  'stripe',
  'paddle',
  'lemon squeezy',
  'polar',
  'gumroad',
] as const

// Extra plain-language guardrails for technical jargon that is only banned from
// the user-facing strings, not from stable URL anchors such as section ids.
const BANNED_JARGON_IN_COPY = [
  'local storage',
  'local-storage',
  'cache',
  'caching',
  'cached',
  'pwa',
  'iframe',
  'vite_',
  'measurement_id',
  'model provider',
  'llm',
  'gpt',
  'serverless',
] as const

describe('bilingual legal content', () => {
  it('covers the nine privacy topics, twelve terms topics and six refund topics with stable anchors', () => {
    expect(LEGAL_DOCUMENTS.en.privacy.sections.map((section) => section.id)).toEqual([
      'introduction',
      'information-we-collect',
      'local-storage-and-caching',
      'how-we-use-information',
      'third-party-services',
      'data-retention-and-security',
      'your-rights',
      'children-and-policy-updates',
      'contact',
    ])
    expect(LEGAL_DOCUMENTS.en.terms.sections.map((section) => section.id)).toEqual([
      'acceptance',
      'service-description',
      'accounts-and-security',
      'fair-use-and-limits',
      'acceptable-use',
      'ai-disclaimer',
      'third-party-services',
      'intellectual-property',
      'availability-and-warranty',
      'liability-and-indemnification',
      'changes-and-contact',
      'refund-policy',
    ])
    expect(LEGAL_DOCUMENTS.en.privacy.sections).toHaveLength(9)
    expect(LEGAL_DOCUMENTS.en.terms.sections).toHaveLength(12)
    expect(LEGAL_DOCUMENTS.en.refund.sections.map((section) => section.id)).toEqual([
      'paid-plans', 'what-your-plan-includes', 'failed-analyses-protection',
      'cancellation', 'refund-eligibility', 'request-a-refund',
    ])
    expect(LEGAL_DOCUMENTS.ar.refund.sections.map((section) => section.id)).toEqual(
      LEGAL_DOCUMENTS.en.refund.sections.map((section) => section.id),
    )
  })

  it('drops the live-lecture section and the retired conduct section while keeping privacy numbering and data intact', () => {
    for (const language of LANGUAGES) {
      const privacy = LEGAL_DOCUMENTS[language].privacy
      const privacyIds = privacy.sections.map((section) => section.id)
      expect(privacyIds).not.toContain('live-lectures-and-media')
      expect(privacyIds).toHaveLength(9)
      expect(new Set(privacyIds).size).toBe(privacyIds.length)
      expect(privacyIds.at(-1)).toBe('contact')
      for (const section of privacy.sections) {
        expect(section.paragraphs.length, `${language}/${section.id} paragraphs`).toBeGreaterThan(0)
        expect(section.title.trim().length, `${language}/${section.id} title`).toBeGreaterThan(3)
      }
      const termsIds = LEGAL_DOCUMENTS[language].terms.sections.map((section) => section.id)
      expect(termsIds).not.toContain('live-lecture-conduct')
      expect(termsIds).toContain('acceptable-use')
      expect(new Set(termsIds).size).toBe(termsIds.length)
      expect(termsIds.at(-1)).toBe('refund-policy')
    }
    expect(LEGAL_DOCUMENTS.en.terms.sections.find((section) => section.id === 'acceptable-use')?.title).toBe('Acceptable Use')
    expect(LEGAL_DOCUMENTS.ar.terms.sections.find((section) => section.id === 'acceptable-use')?.title).toBe('الاستخدام المقبول')
  })

  it('keeps identical section ids and ordering in Arabic so shared links never break', () => {
    for (const id of DOCUMENT_IDS) {
      const english = LEGAL_DOCUMENTS.en[id]
      const arabic = LEGAL_DOCUMENTS.ar[id]
      expect(arabic.sections.map((section) => section.id)).toEqual(
        english.sections.map((section) => section.id),
      )
      expect(arabic.id).toBe(english.id)
      expect(arabic.lastUpdated).toBe(english.lastUpdated)
    }
  })

  it('has concise, localised copy in every section and both languages', () => {
    for (const language of LANGUAGES) {
      for (const id of DOCUMENT_IDS) {
        const document = LEGAL_DOCUMENTS[language][id]
        expect(document.title.trim().length).toBeGreaterThan(5)
        expect(document.summary.trim().length).toBeGreaterThan(30)
        for (const section of document.sections) {
          expect(
            section.title.trim().length,
            `${language}/${id}/${section.id} title`,
          ).toBeGreaterThan(3)
          const body = [
            ...section.paragraphs,
            ...(section.bullets ?? []),
            ...(section.closing ?? []),
          ].join(' ')
          expect(body.trim().length, `${language}/${id}/${section.id} body`).toBeGreaterThan(80)
        }
      }
    }
    expect(fullText(LEGAL_DOCUMENTS.en.privacy)).not.toMatch(ARABIC)
    expect(fullText(LEGAL_DOCUMENTS.en.terms)).not.toMatch(ARABIC)
    for (const id of DOCUMENT_IDS) {
      for (const text of allText(LEGAL_DOCUMENTS.ar[id])) {
        expect(text).toMatch(ARABIC)
      }
    }
  })

  it('does not simply duplicate English into the Arabic document', () => {
    for (const id of DOCUMENT_IDS) {
      const english = allText(LEGAL_DOCUMENTS.en[id]).join('\n')
      const arabic = allText(LEGAL_DOCUMENTS.ar[id]).join('\n')
      expect(arabic).not.toBe(english)
      expect(arabic).not.toContain(english.slice(0, 200))
    }
  })

  it('stays concise in each language while covering the live paid plans', () => {
    // Caps include the live-billing and Pro-only Cloud Sync / Share Links
    // disclosures added after the Early Access legal copy.
    const caps: Record<LegalLanguage, Record<LegalDocumentId, number>> = {
      en: { privacy: 5_200, terms: 5_600, refund: 3_500 },
      ar: { privacy: 4_700, terms: 5_000, refund: 3_500 },
    }
    for (const language of LANGUAGES) {
      for (const id of DOCUMENT_IDS) {
        const length = fullText(LEGAL_DOCUMENTS[language][id]).length
        expect(length, `${language}/${id} length`).toBeLessThanOrEqual(caps[language][id])
      }
    }
  })

  it('ships one Last Updated date in ISO form on every document', () => {
    expect(LEGAL_LAST_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(Date.parse(LEGAL_LAST_UPDATED))).toBe(false)
    for (const language of LANGUAGES) {
      for (const id of DOCUMENT_IDS) {
        expect(LEGAL_DOCUMENTS[language][id].lastUpdated).toBe(LEGAL_LAST_UPDATED)
      }
    }
  })

  it('marks the contact sections so the page can resolve them from socialLinks config', () => {
    for (const language of LANGUAGES) {
      const privacyContact = LEGAL_DOCUMENTS[language].privacy.sections.filter(
        (section) => section.contact,
      )
      const termsContact = LEGAL_DOCUMENTS[language].terms.sections.filter(
        (section) => section.contact,
      )
      expect(privacyContact.map((section) => section.id)).toEqual(['contact'])
      expect(termsContact.map((section) => section.id)).toEqual(['changes-and-contact'])
      expect(LEGAL_DOCUMENTS[language].privacy.sections.at(-1)?.contact).toBe(true)
      expect(LEGAL_DOCUMENTS[language].terms.sections.some((section) => section.contact)).toBe(true)
    }
  })

  it('ships the standalone Refund & Cancellation Policy with live-billing and current plan terms', () => {
    for (const language of LANGUAGES) {
      const refund = LEGAL_DOCUMENTS[language].refund
      expect(refund.title).toMatch(language === 'ar' ? /الاسترجاع/ : /Refund/)
      expect(refund.lastUpdatedLabel).toBe(language === 'ar' ? 'ديسمبر 2026' : 'December 2026')
      const text = fullText(refund)
      const paidPlans = sectionText(refund, 'paid-plans')
      const included = sectionText(refund, 'what-your-plan-includes')
      expect(text).toContain(PRICING.pack.priceLabel)
      expect(text).toContain(PRICING.pro.priceLabel)
      expect(text).toContain(String(PRICING.pack.analyses))
      expect(text).toContain(String(PRICING.pro.analyses))
      expect(text).toContain(String(FREE_PLAN.lifetimeAnalyses))
      expect(text).toContain('14')
      expect(text).toContain(language === 'ar' ? 'خلال 14 يوماً' : 'within 14 days')
      expect(text).toContain('5–10')
      expect(text.toLowerCase()).not.toContain('academy')
      // Live-billing wording replaced the Early Access / upcoming-checkout copy.
      expect(paidPlans).toMatch(language === 'ar' ? /أصبح الدفع للباقات المدفوعة متاحاً/ : /Paid checkout is available/)
      expect(paidPlans).toMatch(language === 'ar' ? /عند الدفع/ : /billed at checkout/)
      expect(paidPlans).toMatch(language === 'ar' ? /JSON/ : /JSON export\/import/)
      expect(included).toContain('Pro')
      expect(included).toMatch(language === 'ar' ? /لا تشمل المزامنة السحابية أو روابط المشاركة/ : /not Cloud Sync or Share Links/)
      expect(sectionText(refund, 'cancellation')).toMatch(
        language === 'ar' ? /حتى نهاية الفترة المدفوعة الحالية/ : /until the end of the current paid period/,
      )
      for (const stale of [
        'early access',
        'no payments are currently collected',
        'when paid checkout opens',
        'upcoming paid',
        'الدخول المبكر',
        'لا يتم تحصيل',
        'عند فتح الدفع',
        'الباقات الرقمية المدفوعة القادمة',
      ]) {
        expect(text.toLowerCase(), `${language} refund still says "${stale}"`).not.toContain(stale.toLowerCase())
      }
      expect(refund.sections.find((section) => section.id === 'request-a-refund')?.refundContact).toBe(true)
      expect(LEGAL_DOCUMENTS[language].terms.sections.find((section) => section.id === 'refund-policy')?.refundLink).toBe(true)
    }
  })

  it('covers the current local-first and paid-plan commitments the service makes', () => {
    const privacy = LEGAL_DOCUMENTS.en.privacy
    const terms = LEGAL_DOCUMENTS.en.terms
    const privacyAr = LEGAL_DOCUMENTS.ar.privacy
    const termsAr = LEGAL_DOCUMENTS.ar.terms

    const collected = sectionText(privacy, 'information-we-collect')
    for (const topic of [
      'Account details',
      'Tactical content',
      'Purchase and billing data',
      'Share data',
      'Usage counters',
      'Optional analytics',
      'never sent',
    ]) {
      expect(collected, `privacy collection mentions ${topic}`).toContain(topic)
    }
    expect(collected).toContain(`${FREE_PLAN.lifetimeAnalyses} lifetime analyses on Free/Guest`)
    expect(collected).toContain(`${PRICING.pack.analyses} one-time credits on the Pack`)
    expect(collected).toContain(`${PRICING.pro.analyses} per month on Pro`)
    expect(collected).toContain('payment processor')
    expect(collected).not.toMatch(/lecture|video|room/i)

    const processors = sectionText(privacy, 'third-party-services')
    for (const processor of [
      'Cloud infrastructure',
      'Payment and billing providers',
      'AI providers',
      'Analytics providers',
    ]) {
      expect(processors, `privacy processors mention ${processor}`).toContain(processor)
    }
    expect(processors).not.toMatch(/lecture|video|room/i)

    const sharing = sectionText(privacy, 'how-we-use-information')
    for (const promise of ['never sell', 'advertising', 'third-party AI models']) {
      expect(sharing, `privacy use section mentions ${promise}`).toContain(promise)
    }

    const device = sectionText(privacy, 'local-storage-and-caching')
    expect(device).toContain('local-first')
    expect(device).toContain('JSON export/import')
    expect(device).toContain('Cloud Sync is available only on the Pro subscription (and owner/admin access)')
    expect(device).toContain(`Free, Guest and ${PRICING.pack.name} users stay local-first`)
    expect(device).toContain('read-only Share Links')
    expect(device).toContain('app shell')
    expect(device).toContain('never workspace data')

    const security = sectionText(privacy, 'data-retention-and-security')
    expect(security).toContain('deleted or anonymised')
    expect(security).toContain('encrypted in transit')
    expect(security).toContain('Purchase and entitlement details')
    expect(security).not.toMatch(/lecture|video|room/i)
    expect(sectionText(privacy, 'your-rights')).toContain('withdraw analytics consent')
    expect(sectionText(privacy, 'children-and-policy-updates')).toContain('under 16')
    expect(sectionText(privacy, 'children-and-policy-updates')).toContain('Last updated')
    expect(sectionText(privacy, 'contact')).toContain('through the channels below')

    const limits = sectionText(terms, 'fair-use-and-limits')
    expect(limits).toContain(`${FREE_PLAN.lifetimeAnalyses} lifetime deep AI analyses`)
    expect(limits).toContain(`${PRICING.pack.analyses} AI analysis credits`)
    expect(limits).toContain(`${PRICING.pro.analyses} AI analyses per month`)
    expect(limits).toContain('Cloud Sync and read-only Share Links are available only on Pro')
    expect(limits).toContain('Failed, timed-out or interrupted analyses never deduct')
    expect(limits).not.toMatch(/per 24|lecture|video|room/i)
    expect(sectionText(terms, 'service-description')).toContain('local-first storage with JSON export/import')
    expect(sectionText(terms, 'service-description')).not.toMatch(/lecture|video/i)
    expect(sectionText(terms, 'accounts-and-security')).toContain('Share Links are read-only')
    expect(sectionText(terms, 'acceptance')).toContain('at least 16')
    const acceptableUse = sectionText(terms, 'acceptable-use')
    expect(acceptableUse).toContain('spam')
    expect(acceptableUse).toContain("without lawful consent")
    expect(acceptableUse).not.toMatch(/lecture|video|host/i)
    const disclaimer = sectionText(terms, 'ai-disclaimer')
    expect(disclaimer).toContain('probabilistic')
    expect(disclaimer).toContain('not professional, medical, legal or financial advice')
    expect(sectionText(terms, 'third-party-services')).toContain('do not imply endorsement')
    expect(sectionText(terms, 'third-party-services')).not.toMatch(/lecture|video/i)
    expect(sectionText(terms, 'intellectual-property')).toContain('User Content')
    expect(sectionText(terms, 'intellectual-property')).toContain('licensors')
    expect(sectionText(terms, 'intellectual-property')).not.toMatch(/video/i)
    const warranty = sectionText(terms, 'availability-and-warranty')
    expect(warranty).toContain('"as is"')
    expect(warranty).toContain('"as available"')
    const liability = sectionText(terms, 'liability-and-indemnification')
    expect(liability).toContain('consequential damages')
    expect(liability).toContain('twelve months')
    expect(liability).toContain('one hundred United States dollars')
    expect(liability).toContain('indemnify')
    expect(sectionText(terms, 'changes-and-contact')).toContain('Last updated')
    expect(sectionText(terms, 'refund-policy')).toContain('billing, cancellations and refunds')

    // Arabic mirrors the same key product promises.
    expect(sectionText(privacyAr, 'information-we-collect')).toContain('بيانات الشراء والفوترة')
    expect(sectionText(privacyAr, 'information-we-collect')).toContain('لقطة')
    expect(sectionText(privacyAr, 'local-storage-and-caching')).toContain('المزامنة السحابية متاحة فقط في اشتراك Pro')
    expect(sectionText(privacyAr, 'local-storage-and-caching')).toContain('تصدير/استيراد JSON')
    expect(sectionText(privacyAr, 'how-we-use-information')).toContain('لا نبيع')
    expect(sectionText(privacyAr, 'data-retention-and-security')).toContain('روابط مشاركة للقراءة فقط')
    expect(sectionText(privacyAr, 'children-and-policy-updates')).toContain('دون السادسة عشرة')
    expect(sectionText(termsAr, 'fair-use-and-limits')).toContain(String(PRICING.pro.analyses))
    expect(sectionText(termsAr, 'fair-use-and-limits')).toContain('المزامنة السحابية')
    expect(sectionText(termsAr, 'acceptable-use')).toContain('رسائل مزعجة')
    expect(sectionText(termsAr, 'acceptable-use')).not.toMatch(/محاضرات|فيديو/)
    expect(sectionText(termsAr, 'intellectual-property')).toContain('محتوى المستخدم')
    expect(sectionText(termsAr, 'availability-and-warranty')).toContain('كما هي')
    expect(sectionText(termsAr, 'liability-and-indemnification')).toContain('تعويض')
  })

  it('removes Live Lecture, video, room, recording, host-limit and rolling 24-hour AI wording from both languages', () => {
    const copy = allUserFacingCopy()
    const serialized = JSON.stringify(LEGAL_DOCUMENTS)
    const retiredPatterns = [
      /\blive[-\s]?lectures?\b/i,
      /\blecture\b/i,
      /\bvideo\b/i,
      /\bvideo\s+(?:service|providers?)\b/i,
      /\broom(?:\s+links?|s)?\b/i,
      /\brecord(?:ing|s|ed)?\b/i,
      /\b3\s+per\s+24(?:\s*(?:h|hours?))?\b/i,
      /\b3\s+per\s+24\s*hours?\b/i,
      /\bhost\s+limits?\b/i,
      /\b24\s*hours?\b/i,
      /محاضرات?/,
      /فيديو/,
      /غرف(?:ة|تين)?/,
      /تسجيل/,
      /\b3\s+كل\s+24/,
      /24\s+ساعة/,
      /المضيف/,
    ]
    for (const pattern of retiredPatterns) {
      expect(copy, `legal copy still matches ${pattern}`).not.toMatch(pattern)
      expect(serialized, `legal data still matches ${pattern}`).not.toMatch(pattern)
    }
    for (const language of LANGUAGES) {
      for (const id of ['privacy', 'terms'] as const) {
        const anchors = LEGAL_DOCUMENTS[language][id].sections.map((section) => section.id)
        expect(anchors.join(' ')).not.toMatch(/live[- ]?lecture|lecture|video|room/i)
      }
    }
  })

  it('never leaks vendor names, infrastructure, identifiers or compliance claims', () => {
    const copy = allUserFacingCopy()
    const serialized = JSON.stringify(LEGAL_DOCUMENTS)
    const lowerCopy = copy.toLowerCase()
    const lowerSerialized = serialized.toLowerCase()

    for (const term of BANNED_TERMS) {
      expect(lowerCopy, `user-facing copy leaks "${term}"`).not.toContain(term)
      expect(lowerSerialized, `serialized legal data leaks "${term}"`).not.toContain(term)
    }

    const measurementPatterns = [
      /\bG-[A-Z0-9]{6,}\b/i,
      /\bGTM-[A-Z0-9]{4,}\b/i,
      /\bUA-\d+-\d+\b/,
      /\bVITE_[A-Z0-9_]+\b/,
    ]
    for (const pattern of measurementPatterns) {
      expect(copy, `copy leaks measurement id ${pattern}`).not.toMatch(pattern)
      expect(serialized, `data leaks measurement id ${pattern}`).not.toMatch(pattern)
    }

    for (const term of BANNED_JARGON_IN_COPY) {
      expect(lowerCopy, `user-facing copy leaks jargon "${term}"`).not.toContain(term)
    }
    expect(copy).not.toMatch(/\bapi\b/i)
    expect(copy).not.toMatch(/\bai api\b/i)
  })

  it('contains no placeholders, hard-coded contact details or stray numbers', () => {
    const copy = allUserFacingCopy()
    const lowerCopy = copy.toLowerCase()

    for (const placeholder of ['todo', 'lorem', '[insert', 'example.com', 'placeholder']) {
      expect(lowerCopy, `copy contains placeholder "${placeholder}"`).not.toContain(placeholder)
    }
    expect(copy).not.toContain('mailto:')
    expect(copy).not.toMatch(/wa\.me/i)
    expect(copy).not.toMatch(/https?:\/\//i)
    expect(copy).not.toMatch(/\bwww\./i)
    expect(copy).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
    // Long digit runs would indicate a phone number, ID or hard-coded year.
    expect(copy).not.toMatch(/\d{3,}/)

    // Only the configured plan numbers and documented product numbers may appear.
    const allowedNumbers = new Set([
      String(FREE_PLAN.lifetimeAnalyses),
      String(PRICING.pack.priceUsd),
      String(PRICING.pack.analyses),
      String(PRICING.pro.priceUsd),
      String(PRICING.pro.analyses),
      '5', '7', '11', '14', '16',
    ])
    for (const match of copy.matchAll(/\d+/g)) {
      expect(allowedNumbers.has(match[0]), `unexpected number "${match[0]}"`).toBe(true)
    }
  })

  it('keeps the contact sections free of hard-coded channels', () => {
    for (const language of LANGUAGES) {
      for (const [id, sectionId] of [
        ['privacy', 'contact'],
        ['terms', 'changes-and-contact'],
      ] as const) {
        const text = sectionText(LEGAL_DOCUMENTS[language][id], sectionId)
        expect(text).not.toMatch(/https?:\/\/|www\.|mailto:|wa\.me/i)
        expect(text).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
        expect(text).not.toMatch(/\d/)
        if (language === 'en') {
          expect(text.toLowerCase()).toContain('below')
        }
      }
    }
  })
})
