import { useSyncExternalStore } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { SiteFooter } from '@/components/layout/SiteFooter'
import type { PlanId } from '@/config/pricing'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/cn'
import { setLanguage, useLanguage } from '@/services/localization'
import { readCloudSession, subscribeCloudSession } from '@/services/cloud/session'
import { isCheckoutConfigured } from '@/config/billing'
import { openCheckout } from '@/features/early-access/earlyAccessState'
import { pricingCopy } from './pricingCopy'

export interface PricingPageProps {
  /**
   * Optional hook for the checkout flow. The app route may pass a handler that
   * starts checkout for the paid plan id; when it is omitted, the paid buttons
   * fall back to the existing sign-in route with the plan pre-selected.
   */
  onChoose?: (plan: PlanId) => void
}

/**
 * Route wrapper for the standalone page. With live checkout configured, paid
 * CTAs open the overlay for the signed-in account; visitors are sent to sign
 * in first. Without checkout, PricingPage keeps its existing sign-in links.
 */
export function PricingPageRoute() {
  const navigate = useNavigate()
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, readCloudSession)
  if (!isCheckoutConfigured()) return <PricingPage />
  const onChoose = (plan: PlanId) => {
    if (!session?.user.id) {
      navigate(`/workspace?mode=sign-in&plan=${plan}`)
      return
    }
    openCheckout(plan)
  }
  return <PricingPage onChoose={onChoose} />
}

const CTA_BASE =
  'mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl px-4 text-[12.5px] font-semibold transition-colors duration-200'
const CTA_PRIMARY = 'bg-turf-400 text-canvas hover:bg-turf-300'
const CTA_SECONDARY =
  'border border-line bg-canvas/40 text-ink hover:border-turf-400/40 hover:bg-turf-400/[0.06]'

/**
 * Standalone /pricing page. Like the legal pages it sits outside the app shell
 * and the landing gate, switches language on its own and always links back to
 * the app. No checkout request is made here: paid CTAs call `onChoose` when the
 * route supplies it, or link to sign-in with the plan preselected otherwise.
 */
export function PricingPage({ onChoose }: PricingPageProps) {
  const { language, t } = useLanguage()
  const copy = pricingCopy(language)
  useDocumentTitle(copy.title)

  const toggleLanguage = () => {
    const next = language === 'en' ? 'ar' : 'en'
    setLanguage(next)
    trackEvent('language_changed', { language: next })
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a
        href="#pricing-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[110] focus:rounded-lg focus:bg-turf-400 focus:px-4 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-canvas"
      >
        {t('Skip to main content')}
      </a>

      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-8 lg:px-10">
          <Link
            to="/"
            aria-label={t('Tactical Genius home')}
            className="inline-flex min-w-0 items-center gap-2.5 rounded-lg"
          >
            <BrandMark className="h-9 w-9 shrink-0" />
            <span className="hidden min-w-0 truncate text-[12px] font-bold tracking-[0.2em] text-ink sm:block">
              TACTICAL <span className="text-turf-300">GENIUS</span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              to="/"
              aria-label={t('Back to Tactical Genius')}
              title={t('Back to Tactical Genius')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-ink-muted transition-colors hover:bg-white/[0.04] hover:text-ink"
            >
              <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" strokeWidth={1.9} aria-hidden="true" />
              <span className="hidden md:inline">{t('Back to Tactical Genius')}</span>
            </Link>
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={language === 'en' ? 'Switch language to Arabic' : 'Switch language to English'}
              className="inline-flex h-9 items-center rounded-lg border border-line bg-surface/70 px-2.5 text-[12px] font-semibold text-ink-muted transition-colors hover:text-ink"
            >
              {language === 'en' ? 'العربية' : 'English'}
            </button>
          </div>
        </div>
      </header>

      <main
        id="pricing-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl px-5 pb-16 pt-8 outline-none sm:px-8 sm:pt-10 lg:px-10 lg:pb-20"
      >
        <div className="max-w-3xl">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.22em] text-turf-300">
            {copy.eyebrow}
          </p>
          <h1 className="mt-3 text-balance text-[2.15rem] font-semibold leading-[1.05] tracking-[-0.04em] text-ink sm:text-[2.9rem]">
            {copy.title}
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-[14px] leading-7 text-ink-muted">
            {copy.subtitle}
          </p>
        </div>

        <section aria-label={copy.plansAriaLabel} className="mt-8">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:items-stretch">
            {copy.plans.map((plan) => {
              const paidPlanId: PlanId | null = plan.id === 'free' ? null : plan.id
              const ctaClass = cn(CTA_BASE, plan.featured ? CTA_PRIMARY : CTA_SECONDARY)
              return (
                <article
                  key={plan.id}
                  data-plan={plan.id}
                  data-pricing-featured={plan.featured ? 'true' : undefined}
                  className={cn(
                    'flex min-w-0 flex-col rounded-2xl border bg-surface/55 p-5 sm:p-6',
                    plan.featured
                      ? 'border-turf-400/35 shadow-[0_24px_70px_-42px_rgba(63,200,132,0.45)]'
                      : 'border-line',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 text-[1.05rem] font-semibold leading-snug tracking-[-0.02em] text-ink">
                      {plan.name}
                    </h2>
                    <span
                      className={cn(
                        'shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold',
                        plan.featured
                          ? 'border-turf-400/35 bg-turf-400/[0.08] text-turf-200'
                          : 'border-line bg-canvas/40 text-ink-subtle',
                      )}
                    >
                      {plan.badge}
                    </span>
                  </div>

                  <p className="mt-4 flex flex-wrap items-baseline gap-2">
                    <span
                      data-plan-price={plan.id}
                      dir="ltr"
                      className="font-mono text-[2.1rem] font-semibold leading-none tracking-[-0.05em] text-ink tabular-nums"
                    >
                      {plan.priceLabel}
                    </span>
                    <span className="text-[11.5px] font-medium text-ink-subtle">{plan.cadence}</span>
                  </p>

                  <p className="mt-3 text-[12.5px] leading-6 text-ink-muted">{plan.blurb}</p>

                  {paidPlanId && onChoose ? (
                    <button
                      type="button"
                      data-pricing-cta={plan.id}
                      onClick={() => onChoose(paidPlanId)}
                      className={ctaClass}
                    >
                      {plan.cta}
                    </button>
                  ) : (
                    <Link
                      to={paidPlanId ? `/workspace?mode=sign-in&plan=${paidPlanId}` : '/studio'}
                      data-pricing-cta={plan.id}
                      className={ctaClass}
                    >
                      {plan.cta}
                    </Link>
                  )}

                  <ul className="mt-5 space-y-2.5 border-t border-line/70 pt-5">
                    {plan.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex gap-2.5 text-[12.5px] leading-6 text-ink-muted"
                      >
                        <Check
                          className="mt-1 size-3.5 shrink-0 text-turf-300"
                          strokeWidth={2.1}
                          aria-hidden="true"
                        />
                        <span className="min-w-0">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  {plan.notIncluded.length > 0 ? (
                    <div className="mt-4 border-t border-line/70 pt-4">
                      <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">
                        {plan.notIncludedLabel}
                      </p>
                      <ul className="mt-2 space-y-2">
                        {plan.notIncluded.map((item) => (
                          <li
                            key={item}
                            className="flex gap-2.5 text-[12px] leading-5 text-ink-subtle"
                          >
                            <X
                              className="mt-0.5 size-3.5 shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="min-w-0">{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>
        </section>

        <div className="mt-6 grid gap-3 lg:grid-cols-2">
          <p className="rounded-2xl border border-line bg-surface/50 px-4 py-3.5 text-[12px] leading-6 text-ink-muted">
            {copy.cloudNote}
          </p>
          <p className="rounded-2xl border border-line bg-surface/50 px-4 py-3.5 text-[12px] leading-6 text-ink-muted">
            {copy.footnote}
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-turf-400/25 bg-turf-400/[0.05] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">{copy.refundTitle}</p>
            <p className="mt-1 text-[12px] leading-5 text-ink-muted">{copy.refundNote}</p>
          </div>
          <Link
            to="/refund"
            data-pricing-refund-link=""
            className="inline-flex shrink-0 items-center gap-2 text-[12.5px] font-semibold text-turf-200 underline decoration-line underline-offset-2 transition-colors hover:text-turf-100"
          >
            {t('Read the Refund & Cancellation Policy')}
            <ArrowRight className="size-3.5 shrink-0 rtl:rotate-180" strokeWidth={1.9} aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/"
            data-pricing-back-link=""
            className="inline-flex items-center gap-1.5 rounded-lg text-[12px] font-semibold text-ink-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="size-3.5 shrink-0 rtl:rotate-180" strokeWidth={1.9} aria-hidden="true" />
            {copy.backToAppLabel}
          </Link>
        </div>
      </main>

      <SiteFooter variant="legal" />
    </div>
  )
}
