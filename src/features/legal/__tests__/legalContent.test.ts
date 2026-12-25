import { describe, expect, it } from 'vitest'
import { LEGAL_DOCUMENTS, LEGAL_LAST_UPDATED } from '../legalContent'
import type { LegalDocument, LegalLanguage } from '../legalContent'

const ARABIC = /[\u0600-\u06FF]/
const LANGUAGES: readonly LegalLanguage[] = ['en', 'ar']

function allText(document: LegalDocument): string[] {
  return document.sections.flatMap((section) => [
    section.title,
    ...section.paragraphs,
    ...(section.bullets ?? []),
    ...(section.closing ?? []),
  ])
}

describe('bilingual legal content', () => {
  it('covers the ten privacy topics and eleven terms topics with stable anchors', () => {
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
    ])
    expect(LEGAL_DOCUMENTS.en.privacy.sections).toHaveLength(10)
    expect(LEGAL_DOCUMENTS.en.terms.sections).toHaveLength(11)
  })

  it('keeps identical section ids and ordering in Arabic so shared links never break', () => {
    for (const id of ['privacy', 'terms'] as const) {
      const english = LEGAL_DOCUMENTS.en[id]
      const arabic = LEGAL_DOCUMENTS.ar[id]
      expect(arabic.sections.map((section) => section.id)).toEqual(english.sections.map((section) => section.id))
      expect(arabic.id).toBe(english.id)
      expect(arabic.lastUpdated).toBe(english.lastUpdated)
    }
  })

  it('has substantial, localised copy in every section and both languages', () => {
    for (const language of LANGUAGES) {
      for (const id of ['privacy', 'terms'] as const) {
        const document = LEGAL_DOCUMENTS[language][id]
        expect(document.title.trim().length).toBeGreaterThan(5)
        expect(document.summary.trim().length).toBeGreaterThan(30)
        for (const section of document.sections) {
          expect(section.title.trim().length, `${language}/${id}/${section.id} title`).toBeGreaterThan(3)
          const body = [...section.paragraphs, ...(section.bullets ?? []), ...(section.closing ?? [])].join(' ')
          expect(body.trim().length, `${language}/${id}/${section.id} body`).toBeGreaterThan(80)
        }
        const text = allText(document).join(' ')
        if (language === 'ar') {
          expect(text).toMatch(ARABIC)
          expect(text).not.toMatch(/Introduction & Scope/)
        } else {
          expect(text).not.toMatch(ARABIC)
          expect(text.length).toBeGreaterThan(3_500)
        }
      }
    }
  })

  it('does not simply duplicate English into the Arabic document', () => {
    for (const id of ['privacy', 'terms'] as const) {
      const english = allText(LEGAL_DOCUMENTS.en[id]).join('\n')
      const arabic = allText(LEGAL_DOCUMENTS.ar[id]).join('\n')
      expect(arabic).not.toBe(english)
      expect(arabic).not.toContain(english.slice(0, 200))
    }
  })

  it('ships one Last Updated date in ISO form on every document', () => {
    expect(LEGAL_LAST_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    for (const language of LANGUAGES) {
      for (const id of ['privacy', 'terms'] as const) {
        expect(LEGAL_DOCUMENTS[language][id].lastUpdated).toBe(LEGAL_LAST_UPDATED)
      }
    }
  })

  it('marks the contact sections so the page can resolve them from socialLinks config', () => {
    const privacyContact = LEGAL_DOCUMENTS.en.privacy.sections.filter((section) => section.contact)
    const termsContact = LEGAL_DOCUMENTS.en.terms.sections.filter((section) => section.contact)
    expect(privacyContact.map((section) => section.id)).toEqual(['contact'])
    expect(termsContact.map((section) => section.id)).toEqual(['changes-and-contact'])
    for (const language of LANGUAGES) {
      expect(LEGAL_DOCUMENTS[language].privacy.sections.at(-1)?.contact).toBe(true)
      expect(LEGAL_DOCUMENTS[language].terms.sections.at(-1)?.contact).toBe(true)
    }
  })

  it('covers the platform-specific commitments the product makes', () => {
    const privacy = LEGAL_DOCUMENTS.en.privacy.sections
    const terms = LEGAL_DOCUMENTS.en.terms.sections
    const find = (sections: typeof privacy, id: string) => sections.find((section) => section.id === id)?.paragraphs
      .concat(sections.find((section) => section.id === id)?.bullets ?? [])
      .concat(sections.find((section) => section.id === id)?.closing ?? [])
      .join(' ') ?? ''

    const collected = find(privacy, 'information-we-collect')
    for (const keyword of ['Supabase Auth', 'Live Lecture', '24-hour', 'Google Analytics 4']) {
      expect(collected, `privacy collection mentions ${keyword}`).toContain(keyword)
    }
    const processors = find(privacy, 'third-party-services')
    for (const processor of ['Supabase', 'Vercel', 'Jitsi', 'Google Analytics 4', 'AI analysis providers']) {
      expect(processors, `privacy processors mention ${processor}`).toContain(processor)
    }
    const caching = find(privacy, 'local-storage-and-caching')
    expect(caching).toContain('never caches `/api/*`')
    expect(caching).toContain('IndexedDB')
    expect(find(privacy, 'live-lectures-and-media')).toContain('does not record')
    expect(find(privacy, 'data-retention-and-security')).toContain('Row Level Security')
    expect(find(privacy, 'children-and-policy-updates')).toContain('under 16')

    const limits = find(terms, 'fair-use-and-limits')
    expect(limits).toContain('3 requests per 24 hours')
    expect(limits).toContain('2 new lectures per 24 hours')
    expect(limits).toContain('one active Live Lecture room')
    expect(limits).toContain('without prior notice')
    expect(find(terms, 'live-lecture-conduct')).toContain('spam')
    expect(find(terms, 'ai-disclaimer')).toContain('not guarantees of match outcomes')
    expect(find(terms, 'third-party-services')).toContain('Jitsi')
    expect(find(terms, 'intellectual-property')).toContain('User Content')
    expect(find(terms, 'availability-and-warranty')).toContain('"as is"')
    expect(find(terms, 'liability-and-indemnification')).toContain('indemnify')
  })
})
