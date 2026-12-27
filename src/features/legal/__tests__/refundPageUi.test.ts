import { describe, expect, it } from 'vitest'
import appRoutes from '../../../app/AppRoutes.tsx?raw'
import siteFooter from '../../../components/layout/SiteFooter.tsx?raw'
import appShell from '../../../app/shell/AppShell.tsx?raw'
import legalPage from '../LegalPage.tsx?raw'
import legalContent from '../legalContent.ts?raw'
import pricing from '../../../config/pricing.ts?raw'
import { CONTACT_INFO, getContactLinks } from '../../../config/socialLinks'

describe('standalone Refund & Cancellation Policy page wiring', () => {
  it('registers /refund beside Privacy and Terms using the shared LegalPage layout', () => {
    expect(appRoutes).toContain('<Route path="refund" element={<LegalPage document="refund" />} />')
    expect(appRoutes).toContain('<Route path="privacy" element={<LegalPage document="privacy" />} />')
    expect(appRoutes).toContain('<Route path="terms" element={<LegalPage document="terms" />} />')
    expect(legalPage).toContain("const otherDocuments = (['privacy', 'terms', 'refund'] as const)")
    expect(legalPage).toContain('legalDocument.lastUpdatedLabel ?? formatLastUpdated')
  })

  it('links Refund Policy and Pricing directly in both footers beside Privacy and Terms, and cross-links from Terms', () => {
    for (const source of [siteFooter, appShell]) {
      expect(source).toContain('to="/pricing"')
      expect(source).toContain('to="/privacy"')
      expect(source).toContain('to="/terms"')
      expect(source).toContain('to="/refund"')
      expect(source).toContain("t('Refund Policy')")
      expect(source).toContain("language === 'ar' ? 'الأسعار' : t('Pricing')")
      const pricingLink = source.indexOf('to="/pricing"')
      const privacy = source.indexOf('to="/privacy"')
      const terms = source.indexOf('to="/terms"')
      const refund = source.indexOf('to="/refund"')
      expect(pricingLink).toBeLessThan(privacy)
      expect(privacy).toBeLessThan(terms)
      expect(terms).toBeLessThan(refund)
    }
    expect(legalContent).toContain("id: 'refund-policy'")
    expect(legalContent).toContain('refundLink: true')
    expect(legalPage).toContain('section.refundLink')
    expect(legalPage).toContain('<Link to="/refund"')
  })

  it('reads prices and limits dynamically from pricing.ts and uses live-billing wording', () => {
    expect(pricing).toContain('priceLabel: \'$10\'')
    expect(pricing).toContain('priceLabel: \'$12\'')
    expect(legalContent).toContain('${PRICING.pack.priceLabel}')
    expect(legalContent).toContain('${PRICING.pack.analyses}')
    expect(legalContent).toContain('${PRICING.pro.priceLabel}')
    expect(legalContent).toContain('${PRICING.pro.analyses}')
    expect(legalContent).toContain('Paid checkout is available.')
    expect(legalContent).toContain('أصبح الدفع للباقات المدفوعة متاحاً الآن')
    expect(legalContent).not.toContain('No payments are currently collected on the platform.')
    expect(legalContent).not.toContain('Once paid checkout opens, the available plans will be')
    expect(legalContent).not.toContain('Upcoming Paid Digital Plans')
    expect(legalContent).toContain("lastUpdatedLabel: 'December 2026'")
    expect(legalContent).toContain("lastUpdatedLabel: 'ديسمبر 2026'")
    expect(legalContent.toLowerCase()).not.toContain('academy')
    expect(legalContent).toContain('Early Access → live billing')
  })

  it('renders the configured official support email for refunds instead of the pre-launch placeholder', () => {
    expect(CONTACT_INFO.email).toBe('momedany504@gmail.com')
    expect(CONTACT_INFO.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)
    expect(getContactLinks()).toContainEqual({
      kind: 'email',
      href: 'mailto:momedany504@gmail.com',
      label: 'Email',
    })
    expect(legalPage).toContain('CONTACT_INFO.email')
    expect(legalPage).toContain('mailto:${email}')
    // The mailto branch is checked before the empty-config fallback, so the
    // shipped valid address renders and the placeholder is not shown.
    expect(legalPage.indexOf('mailto:${email}')).toBeLessThan(
      legalPage.indexOf('data-support-email-placeholder=""'),
    )
    expect(legalContent).toContain('refundContact: true')
    // Legal copy itself must not hard-code a support address.
    expect(legalContent).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
  })

  it('keeps refund wording free of vendor, payment-processor, storage and AI-model names', () => {
    for (const leaked of [
      'Supabase', 'Vercel', 'Stripe', 'Paddle', 'Lemon Squeezy', 'Polar', 'Gumroad', 'Gemini', 'Groq',
      'OpenRouter', 'Cerebras', 'Mistral', 'DeepSeek', 'Postgres', 'IndexedDB', 'localStorage', 'Jitsi',
    ]) {
      expect(legalContent.toLowerCase(), `refund/terms copy leaks ${leaked}`).not.toContain(leaked.toLowerCase())
    }
  })
})
