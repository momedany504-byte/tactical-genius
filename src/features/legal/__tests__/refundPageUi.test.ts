import { describe, expect, it } from 'vitest'
import appRoutes from '../../../app/AppRoutes.tsx?raw'
import siteFooter from '../../../components/layout/SiteFooter.tsx?raw'
import appShell from '../../../app/shell/AppShell.tsx?raw'
import legalPage from '../LegalPage.tsx?raw'
import legalContent from '../legalContent.ts?raw'
import pricing from '../../../config/pricing.ts?raw'

describe('standalone Refund & Cancellation Policy page wiring', () => {
  it('registers /refund beside Privacy and Terms using the shared LegalPage layout', () => {
    expect(appRoutes).toContain('<Route path="refund" element={<LegalPage document="refund" />} />')
    expect(appRoutes).toContain('<Route path="privacy" element={<LegalPage document="privacy" />} />')
    expect(appRoutes).toContain('<Route path="terms" element={<LegalPage document="terms" />} />')
    expect(legalPage).toContain("const otherDocuments = (['privacy', 'terms', 'refund'] as const)")
    expect(legalPage).toContain('legalDocument.lastUpdatedLabel ?? formatLastUpdated')
  })

  it('links Refund Policy directly in both app footers right beside Privacy and Terms, and cross-links from Terms', () => {
    for (const source of [siteFooter, appShell]) {
      expect(source).toContain('to="/privacy"')
      expect(source).toContain('to="/terms"')
      expect(source).toContain('to="/refund"')
      expect(source).toContain("t('Refund Policy')")
      const privacy = source.indexOf('to="/privacy"')
      const terms = source.indexOf('to="/terms"')
      const refund = source.indexOf('to="/refund"')
      expect(privacy).toBeLessThan(terms)
      expect(terms).toBeLessThan(refund)
    }
    expect(legalContent).toContain("id: 'refund-policy'")
    expect(legalContent).toContain('refundLink: true')
    expect(legalPage).toContain('section.refundLink')
    expect(legalPage).toContain('<Link to="/refund"')
  })

  it('reads prices and limits dynamically from pricing.ts and shows no payment is collected now', () => {
    expect(pricing).toContain('priceLabel: \'$10\'')
    expect(pricing).toContain('priceLabel: \'$12\'')
    expect(legalContent).toContain('${PRICING.pack.priceLabel}')
    expect(legalContent).toContain('${PRICING.pack.analyses}')
    expect(legalContent).toContain('${PRICING.pro.priceLabel}')
    expect(legalContent).toContain('${PRICING.pro.analyses}')
    expect(legalContent).toContain('No payments are currently collected on the platform.')
    expect(legalContent).toContain('لا يتم تحصيل أي مدفوعات على المنصة حالياً.')
    expect(legalContent).toContain("lastUpdatedLabel: 'December 2026'")
    expect(legalContent).toContain("lastUpdatedLabel: 'ديسمبر 2026'")
    expect(legalContent.toLowerCase()).not.toContain('academy')
  })

  it('uses the existing official support email when configured and otherwise shows a visible pre-launch placeholder (never a fake address)', () => {
    expect(legalPage).toContain('CONTACT_INFO.email')
    expect(legalPage).toContain('mailto:${email}')
    expect(legalPage).toContain('data-support-email-placeholder=""')
    expect(legalPage).toContain('[Support email placeholder — add the official support email before launch]')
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
