import { describe, expect, it } from 'vitest'
import landingPage from '../LandingPage.tsx?raw'

describe('landing hero language polish', () => {
  it('renders only the active language headline instead of an opposite-language subtitle', () => {
    // The headline is a bilingual pair, but only HERO_COPY[language] is rendered.
    expect(landingPage).toContain('const copy = HERO_COPY[language]')
    expect(landingPage).toContain('{copy.headline}')
    expect(landingPage).toContain("en: { headline: 'See the game before it happens.', cta: 'Open Studio' }")
    expect(landingPage).toContain("ar: { headline: 'شاهد اللعبة قبل أن تحدث.', cta: 'ابدأ الآن' }")
    expect(landingPage).not.toContain('alternateLanguage')
    expect(landingPage).not.toContain('alternate.headline')
    expect(landingPage).not.toContain('HERO_COPY[alternate')
  })
})
