import { describe, expect, it } from 'vitest'
import { FREE_PLAN, PLAN_DISPLAY_ORDER, PRICING, planFeatureLines } from '../../../config/pricing'
import type { PlanDisplayId } from '../../../config/pricing'
import { pricingCopy } from '../pricingCopy'
import pricingPage from '../PricingPage.tsx?raw'
import pricingCopySource from '../pricingCopy.ts?raw'
import siteFooter from '../../../components/layout/SiteFooter.tsx?raw'
import appShell from '../../../app/shell/AppShell.tsx?raw'

const ARABIC = /[\u0600-\u06FF]/
const LANGUAGES = ['en', 'ar'] as const
const ALL_PLANS: readonly PlanDisplayId[] = ['free', 'pack', 'pro']

function plan(copy: ReturnType<typeof pricingCopy>, id: PlanDisplayId) {
  const found = copy.plans.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`Missing ${id} plan copy`)
  return found
}

describe('standalone /pricing page copy', () => {
  it('renders exactly Free, Pack and Pro in configured order from the pricing config', () => {
    for (const language of LANGUAGES) {
      const copy = pricingCopy(language)
      expect(copy.plans.map((candidate) => candidate.id)).toEqual(PLAN_DISPLAY_ORDER)
      expect(copy.plans.map((candidate) => candidate.id)).toEqual(ALL_PLANS)
      expect(copy.plans).toHaveLength(3)
      expect(copy.plans.some((candidate) => /academy/i.test(`${candidate.id} ${candidate.name}`))).toBe(false)
    }
  })

  it('reads every price and allowance from pricing.ts rather than hard-coded copy', () => {
    for (const language of LANGUAGES) {
      const copy = pricingCopy(language)
      const free = plan(copy, 'free')
      const pack = plan(copy, 'pack')
      const pro = plan(copy, 'pro')

      expect(free.priceLabel).toBe(FREE_PLAN.priceLabel)
      expect(pack.priceLabel).toBe(PRICING.pack.priceLabel)
      expect(pro.priceLabel).toBe(PRICING.pro.priceLabel)
      expect(pack.cadence === 'one-time' || pack.cadence === 'دفعة واحدة').toBe(true)
      expect(pro.featured).toBe(true)
      expect(free.featured).toBe(false)
      expect(pack.featured).toBe(false)
      for (const id of ALL_PLANS) {
        expect(plan(copy, id).features).toEqual(planFeatureLines(id, language))
      }
    }
  })

  it('shows the Free features, Pack credits/Pro outputs and Pro sync, sharing and allowances', () => {
    const english = pricingCopy('en')
    const free = plan(english, 'free')
    const pack = plan(english, 'pack')
    const pro = plan(english, 'pro')

    const freeFeatures = free.features.join('\n')
    expect(freeFeatures).toContain(`${FREE_PLAN.lifetimeAnalyses} lifetime deep AI analyses`)
    expect(freeFeatures).toMatch(/tactical board/i)
    expect(freeFeatures).toMatch(/squad jersey customization/i)
    expect(freeFeatures).toMatch(/local-first/i)
    expect(freeFeatures).toMatch(/JSON export\/import/i)
    expect(free.name).toBe(`${FREE_PLAN.name} / Guest`)

    const packFeatures = pack.features.join('\n')
    expect(packFeatures).toContain(`${PRICING.pack.analyses} AI analysis credits`)
    expect(packFeatures).toMatch(/Pro output/i)
    expect(pack.notIncluded.join('\n')).toMatch(/Cloud Sync/)
    expect(pack.notIncluded.join('\n')).toMatch(/Read-only Share Links/)
    expect(free.notIncluded).toEqual(pack.notIncluded)

    const proFeatures = pro.features.join('\n')
    expect(proFeatures).toContain(`${PRICING.pro.analyses} AI analyses every month`)
    expect(proFeatures).toMatch(/Cloud Sync across devices/)
    expect(proFeatures).toMatch(/Read-only Share Links/)
    expect(proFeatures).toMatch(/Full Pro outputs/)
    expect(proFeatures).toMatch(/AI analyst upgrades/)
    expect(pro.notIncluded).toEqual([])

    expect(english.cloudNote).toMatch(/included only with Pro/i)
    expect(english.footnote).toMatch(/Paid checkout is available/i)
    expect(english.footnote).toMatch(/billed at checkout/i)
  })

  it('ships a complete Arabic copy with the same plan ids and configured limits', () => {
    const arabic = pricingCopy('ar')
    const english = pricingCopy('en')
    expect(arabic.plans.map((candidate) => candidate.id)).toEqual(english.plans.map((candidate) => candidate.id))
    expect(arabic.title).toMatch(ARABIC)
    expect(arabic.subtitle).toMatch(ARABIC)
    expect(arabic.cloudNote).toMatch(ARABIC)
    expect(arabic.footnote).toMatch(ARABIC)
    expect(arabic.refundTitle).toMatch(ARABIC)
    expect(arabic.backToAppLabel).toMatch(ARABIC)
    for (const id of ALL_PLANS) {
      const arabicPlan = plan(arabic, id)
      if (id !== 'pro') expect(arabicPlan.name).toMatch(ARABIC)
      expect(arabicPlan.blurb).toMatch(ARABIC)
      expect(arabicPlan.cta).toMatch(ARABIC)
      expect(arabicPlan.features).toEqual(planFeatureLines(id, 'ar'))
      expect(arabicPlan.priceLabel).toBe(plan(english, id).priceLabel)
    }
    expect(plan(arabic, 'pro').features.join('\n')).toMatch(/مزامنة سحابية/)
    expect(plan(arabic, 'pro').features.join('\n')).toMatch(/روابط مشاركة/)
  })

  it('keeps the plan copy free of Early Access wording, Academy and vendor/payment-processor names', () => {
    const serialized = LANGUAGES.map((language) => JSON.stringify(pricingCopy(language))).join('\n')
    const pageCopy = [serialized, pricingPage, pricingCopySource].join('\n').toLowerCase()
    for (const banned of [
      'academy',
      'early access',
      'no payments are currently collected',
      'when paid checkout opens',
      'upcoming paid',
      'الدخول المبكر',
      'stripe',
      'paddle',
      'paypal',
      'lemon squeezy',
      'gumroad',
      'polar',
      'jitsi',
      'supabase',
      'vercel',
      'gemini',
      'openai',
      'deepseek',
      'groq',
      'openrouter',
      'postgres',
      'indexeddb',
      'localstorage',
      'local storage',
      'realtime',
    ]) {
      expect(pageCopy, `pricing copy leaks "${banned}"`).not.toContain(banned)
    }
  })
})

describe('/pricing page wiring', () => {
  it('reads prices through copy data and exposes stable plan hooks for future checkout wiring', () => {
    expect(pricingCopySource).toContain('FREE_PLAN')
    expect(pricingCopySource).toContain('PRICING.pack.priceLabel')
    expect(pricingCopySource).toContain('PRICING.pro.priceLabel')
    expect(pricingCopySource).toContain('planFeatureLines')
    expect(pricingCopySource).toContain('PLAN_DISPLAY_ORDER')
    expect(pricingCopySource).not.toMatch(/\$10|\$12/)
    expect(pricingCopySource).not.toMatch(/\b25\b|\b50\b/)

    expect(pricingPage).toContain('pricingCopy(language)')
    expect(pricingPage).toContain('plan.priceLabel')
    expect(pricingPage).toContain('plan.features')
    expect(pricingPage).not.toMatch(/\$10|\$12/)
    expect(pricingPage).not.toMatch(/25 AI|50 AI/)
    expect(pricingPage).toContain('onChoose?: (plan: PlanId) => void')
    expect(pricingPage).toContain('data-plan={plan.id}')
    expect(pricingPage).toContain('data-pricing-cta={plan.id}')
    expect(pricingPage).toContain('onClick={() => onChoose(paidPlanId)}')
    expect(pricingPage).toContain('/workspace?mode=sign-in&plan=${paidPlanId}')
    expect(pricingPage).toContain(": '/studio'")
  })

  it('uses the standalone legal shell, title hook, footer and links to refund and back to the app', () => {
    expect(pricingPage).toContain('useDocumentTitle(copy.title)')
    expect(pricingPage).toContain('<SiteFooter variant="legal" />')
    expect(pricingPage).toContain('to="/refund"')
    expect(pricingPage).toContain('data-pricing-refund-link=""')
    expect(pricingPage).toContain('t(\'Read the Refund & Cancellation Policy\')')
    expect(pricingPage).toContain('data-pricing-back-link=""')
    expect(pricingPage).toContain('to="/"')
    expect(pricingPage).toContain('copy.backToAppLabel')
    expect(pricingPage).toContain('setLanguage(next)')
    expect(pricingPage).toContain('rtl:rotate-180')
  })

  it('links /pricing only from the two footers next to the existing legal links', () => {
    for (const source of [siteFooter, appShell]) {
      expect(source).toContain('to="/pricing"')
      const pricingLink = source.indexOf('to="/pricing"')
      expect(pricingLink).toBeLessThan(source.indexOf('to="/privacy"'))
      expect(pricingLink).toBeLessThan(source.indexOf('to="/terms"'))
      expect(pricingLink).toBeLessThan(source.indexOf('to="/refund"'))
      expect(source).toContain("language === 'ar' ? 'الأسعار' : t('Pricing')")
    }
  })
})
