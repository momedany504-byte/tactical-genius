import { describe, expect, it } from 'vitest'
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
  it('covers the ten privacy topics, twelve terms topics and six refund topics with stable anchors', () => {
    expect(LEGAL_DOCUMENTS.en.privacy.sections.map((section) => section.id)).toEqual([
      'introduction',
      'information-we-collect',
      'local-storage-and-caching',
      'how-we-use-information',
      'third-party-services',
      'live-lectures-and-media',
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
      'live-lecture-conduct',
      'ai-disclaimer',
      'third-party-services',
      'intellectual-property',
      'availability-and-warranty',
      'liability-and-indemnification',
      'changes-and-contact',
      'refund-policy',
    ])
    expect(LEGAL_DOCUMENTS.en.privacy.sections).toHaveLength(10)
    expect(LEGAL_DOCUMENTS.en.terms.sections).toHaveLength(12)
    expect(LEGAL_DOCUMENTS.en.refund.sections.map((section) => section.id)).toEqual([
      'current-status', 'upcoming-paid-digital-plans', 'failed-analyses-protection',
      'cancellation', 'refund-eligibility', 'request-a-refund',
    ])
    expect(LEGAL_DOCUMENTS.ar.refund.sections.map((section) => section.id)).toEqual(
      LEGAL_DOCUMENTS.en.refund.sections.map((section) => section.id),
    )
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

  it('stays within half of the previous copy length in each language', () => {
    // Previous full-copy character counts: EN privacy 9,359; EN terms 10,102;
    // AR privacy 8,213; AR terms 8,593. The rewritten copy must be at most half.
    const caps: Record<LegalLanguage, Record<LegalDocumentId, number>> = {
      en: { privacy: 4_650, terms: 5_050, refund: 3_500 },
      ar: { privacy: 4_100, terms: 4_400, refund: 3_500 },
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

  it('ships the standalone Refund & Cancellation Policy with honest Early Access and upcoming plan terms', () => {
    for (const language of LANGUAGES) {
      const refund = LEGAL_DOCUMENTS[language].refund
      expect(refund.title).toMatch(language === 'ar' ? /الاسترجاع/ : /Refund/)
      expect(refund.lastUpdatedLabel).toBe(language === 'ar' ? 'ديسمبر 2026' : 'December 2026')
      const text = fullText(refund)
      expect(text).toContain('$10')
      expect(text).toContain('$12')
      expect(text).toContain('25')
      expect(text).toContain('50')
      expect(text).toContain('14')
      expect(text).toContain(language === 'ar' ? 'لا يتم تحصيل' : 'No payments are currently collected')
      expect(text).toContain(language === 'ar' ? 'خلال 14 يوماً' : 'within 14 days')
      expect(text).toContain(language === 'ar' ? '5–10' : '5–10')
      expect(text.toLowerCase()).not.toContain('academy')
      expect(refund.sections.find((section) => section.id === 'request-a-refund')?.refundContact).toBe(true)
      expect(LEGAL_DOCUMENTS[language].terms.sections.find((section) => section.id === 'refund-policy')?.refundLink).toBe(true)
    }
  })

  it('covers the product-level commitments the service makes', () => {
    const privacy = LEGAL_DOCUMENTS.en.privacy
    const terms = LEGAL_DOCUMENTS.en.terms
    const privacyAr = LEGAL_DOCUMENTS.ar.privacy
    const termsAr = LEGAL_DOCUMENTS.ar.terms

    const collected = sectionText(privacy, 'information-we-collect')
    for (const topic of [
      'Account details',
      'Tactical content',
      'Live Lecture data',
      'Usage counters',
      'Optional analytics',
      '3 per 24 hours',
      '2 per 24 hours',
      'never sent',
    ]) {
      expect(collected, `privacy collection mentions ${topic}`).toContain(topic)
    }

    const processors = sectionText(privacy, 'third-party-services')
    for (const processor of [
      'Cloud infrastructure',
      'AI providers',
      'Video providers',
      'Analytics providers',
    ]) {
      expect(processors, `privacy processors mention ${processor}`).toContain(processor)
    }

    const sharing = sectionText(privacy, 'how-we-use-information')
    for (const promise of ['never sell', 'advertising', 'third-party AI models']) {
      expect(sharing, `privacy use section mentions ${promise}`).toContain(promise)
    }

    const device = sectionText(privacy, 'local-storage-and-caching')
    expect(device).toContain('local-first')
    expect(device).toContain('app shell')
    expect(device).toContain('never workspace data')

    expect(sectionText(privacy, 'live-lectures-and-media')).toContain('do not record')
    const security = sectionText(privacy, 'data-retention-and-security')
    expect(security).toContain('deleted or anonymised')
    expect(security).toContain('encrypted in transit')
    expect(sectionText(privacy, 'your-rights')).toContain('withdraw analytics consent')
    expect(sectionText(privacy, 'children-and-policy-updates')).toContain('under 16')
    expect(sectionText(privacy, 'children-and-policy-updates')).toContain('Last updated')
    expect(sectionText(privacy, 'contact')).toContain('through the channels below')

    const limits = sectionText(terms, 'fair-use-and-limits')
    expect(limits).toContain('3 AI analyses per account')
    expect(limits).toContain('2 new Live Lectures per host per 24 hours')
    expect(limits).toContain('one active room at a time')
    expect(sectionText(terms, 'acceptance')).toContain('at least 16')
    expect(sectionText(terms, 'live-lecture-conduct')).toContain('spam')
    const disclaimer = sectionText(terms, 'ai-disclaimer')
    expect(disclaimer).toContain('probabilistic')
    expect(disclaimer).toContain('not professional, medical, legal or financial advice')
    expect(sectionText(terms, 'third-party-services')).toContain('do not imply endorsement')
    expect(sectionText(terms, 'intellectual-property')).toContain('User Content')
    expect(sectionText(terms, 'intellectual-property')).toContain('licensors')
    const warranty = sectionText(terms, 'availability-and-warranty')
    expect(warranty).toContain('"as is"')
    expect(warranty).toContain('"as available"')
    const liability = sectionText(terms, 'liability-and-indemnification')
    expect(liability).toContain('consequential damages')
    expect(liability).toContain('twelve months')
    expect(liability).toContain('one hundred United States dollars')
    expect(liability).toContain('indemnify')
    expect(sectionText(terms, 'changes-and-contact')).toContain('Last updated')

    // Arabic mirrors the same key product promises.
    expect(sectionText(privacyAr, 'information-we-collect')).toContain('محاضرتان')
    expect(sectionText(privacyAr, 'how-we-use-information')).toContain('لا نبيع')
    expect(sectionText(privacyAr, 'live-lectures-and-media')).toContain('لا نسجّل')
    expect(sectionText(privacyAr, 'children-and-policy-updates')).toContain('دون السادسة عشرة')
    expect(sectionText(termsAr, 'fair-use-and-limits')).toContain('3')
    expect(sectionText(termsAr, 'intellectual-property')).toContain('محتوى المستخدم')
    expect(sectionText(termsAr, 'availability-and-warranty')).toContain('كما هي')
    expect(sectionText(termsAr, 'liability-and-indemnification')).toContain('تعويض')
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

    // Only the documented product numbers may appear in the copy.
    const allowedNumbers = new Set(['2', '3', '5', '7', '10', '11', '12', '14', '16', '24', '25', '50'])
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
