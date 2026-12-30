import { Link } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight,
  Box,
  BrainCircuit,
  Clapperboard,
  LayoutGrid,
  MonitorPlay,
  PenTool,
  ShieldCheck,
} from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { InstallAppButton } from '@/components/pwa/InstallAppButton'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { BRAND } from '@/config/brand'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { isNativeApp } from '@/lib/api'
import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/cn'
import { setLanguage, useLanguage } from '@/services/localization'

/**
 * The hero headline and primary CTA are intentionally bilingual pairs instead
 * of catalog keys: only the active language's pair is rendered, so the hero
 * shows a single language at a time. Do not add these exact strings to the
 * localization catalog — `LocalizedContent` would translate them.
 */
const HERO_COPY = {
  en: { headline: 'See the game before it happens.', cta: 'Open Studio' },
  ar: { headline: 'شاهد اللعبة قبل أن تحدث.', cta: 'ابدأ الآن' },
} as const

interface Feature {
  icon: LucideIcon
  title: string
  description: string
}

const FEATURES: readonly Feature[] = [
  {
    icon: Box,
    title: '3D Tactical Studio',
    description:
      'Build 11v11, 7v7 and futsal plans on a live, format-accurate 3D pitch — drag players, draw movements and save every detail.',
  },
  {
    icon: Clapperboard,
    title: 'Keyframe Simulation & Video Export',
    description:
      'Rehearse every movement frame by frame and export a 30-second clip to share with your squad.',
  },
  {
    icon: BrainCircuit,
    title: 'AI Tactical Analyst',
    description:
      'Get evidence-linked coaching insights from your real setup — never fabricated match data.',
  },
]

interface QuickStep {
  icon: LucideIcon
  title: string
  description: string
}

const QUICK_STEPS: readonly QuickStep[] = [
  {
    icon: LayoutGrid,
    title: 'Choose your pitch',
    description: '11v11, 7v7 or 5v5 Futsal — every format with its own true dimensions.',
  },
  {
    icon: PenTool,
    title: 'Build your idea',
    description: 'Set the lineup, draw movements, or run an AI analysis on your setup.',
  },
  {
    icon: MonitorPlay,
    title: 'Present it',
    description: 'Export a 30-second video of the simulation or a clean pitch image to share with your squad.',
  },
]

function HeroTacticalBoard({ className }: { className?: string }) {
  const { t } = useLanguage()
  return (
    <div className={cn('relative', className)} aria-hidden="false">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-10 rounded-[3.5rem] bg-[radial-gradient(ellipse_at_center,rgba(63,200,132,0.17),transparent_66%)]"
      />
      <div className="relative overflow-hidden rounded-[1.9rem] border border-line bg-surface/70 p-2.5 shadow-panel backdrop-blur-sm sm:p-3.5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-turf-300/60 to-transparent"
        />
        <svg
          viewBox="0 0 560 430"
          role="img"
          aria-label={t('Tactical board preview')}
          className="block h-auto w-full rounded-[1.35rem]"
        >
          <defs>
            <linearGradient id="tg-landing-pitch" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1a4a32" />
              <stop offset="1" stopColor="#0b2018" />
            </linearGradient>
            <radialGradient id="tg-landing-glow" cx="50%" cy="45%" r="60%">
              <stop offset="0" stopColor="#3fc884" stopOpacity="0.3" />
              <stop offset="1" stopColor="#3fc884" stopOpacity="0" />
            </radialGradient>
            <clipPath id="tg-landing-clip">
              <rect x="36" y="34" width="488" height="362" rx="22" />
            </clipPath>
            <marker
              id="tg-landing-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#a9eac8" />
            </marker>
            <filter id="tg-landing-soft" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="8" />
            </filter>
          </defs>

          <rect width="560" height="430" rx="26" fill="#0a1410" />
          <rect x="36" y="34" width="488" height="362" rx="22" fill="url(#tg-landing-pitch)" />
          <g clipPath="url(#tg-landing-clip)">
            {Array.from({ length: 8 }, (_, index) => (
              <rect
                key={index}
                x={36 + index * 61}
                y="34"
                width="61"
                height="362"
                fill={index % 2 === 0 ? '#2a8a55' : '#1f7447'}
                opacity={index % 2 === 0 ? 0.16 : 0.3}
              />
            ))}
            <rect x="36" y="34" width="488" height="362" fill="url(#tg-landing-glow)" />
          </g>

          <g fill="none" stroke="#d9f7e7" strokeOpacity="0.52" strokeWidth="2">
            <rect x="36" y="34" width="488" height="362" rx="22" />
            <path d="M280 34v362" />
            <circle cx="280" cy="215" r="52" />
            <circle cx="280" cy="215" r="3" fill="#d9f7e7" />
            <path d="M36 128h82v174H36" />
            <path d="M524 128h-82v174h82" />
            <path d="M36 168h30v94H36" />
            <path d="M524 168h-30v94h30" />
            <path d="M118 186a74 74 0 0 1 0 58" />
            <path d="M442 186a74 74 0 0 0 0 58" />
          </g>

          <g
            fill="none"
            stroke="#a9eac8"
            strokeOpacity="0.66"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="7 7"
            markerEnd="url(#tg-landing-arrow)"
          >
            <path d="M154 248 C 198 190, 244 178, 286 196" />
            <path d="M354 268 C 398 252, 424 224, 442 184" />
            <path d="M190 152 C 232 122, 292 114, 322 142" />
          </g>

          <g filter="url(#tg-landing-soft)" opacity="0.8">
            <circle cx="152" cy="250" r="26" fill="#3fc884" opacity="0.3" />
            <circle cx="438" cy="148" r="22" fill="#e8c468" opacity="0.22" />
          </g>

          <g fill="#08130f" stroke="#effaf4" strokeWidth="2.4">
            <circle cx="152" cy="250" r="12" />
            <circle cx="190" cy="150" r="12" />
            <circle cx="248" cy="296" r="12" />
            <circle cx="322" cy="142" r="12" />
            <circle cx="238" cy="198" r="12" />
          </g>
          <g fill="#3fc884">
            <circle cx="152" cy="250" r="5.6" />
            <circle cx="190" cy="150" r="5.6" />
            <circle cx="248" cy="296" r="5.6" />
            <circle cx="322" cy="142" r="5.6" />
            <circle cx="238" cy="198" r="5.6" />
          </g>

          <g fill="#08130f" stroke="#f3d68f" strokeWidth="2.4">
            <circle cx="438" cy="148" r="12" />
            <circle cx="426" cy="246" r="12" />
            <circle cx="356" cy="286" r="12" />
            <circle cx="462" cy="196" r="12" />
          </g>
          <g fill="#e8c468">
            <circle cx="438" cy="148" r="5.6" />
            <circle cx="426" cy="246" r="5.6" />
            <circle cx="356" cy="286" r="5.6" />
            <circle cx="462" cy="196" r="5.6" />
          </g>

          <circle cx="286" cy="196" r="5.5" fill="#fffdf7" stroke="#0a1410" strokeWidth="1.6" />
          <circle cx="284.4" cy="194.4" r="1.6" fill="#0a1410" opacity="0.5" />
        </svg>

        <div className="flex items-center justify-between px-2 pb-0.5 pt-2.5">
          <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.2em] text-ink-subtle">
            11v11 · 7v7 · FUTSAL
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-turf-300">
            <span className="size-1.5 rounded-full bg-turf-300" aria-hidden="true" />
            v{BRAND.version}
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * Brand-first identity landing page for anonymous, non-installed visitors.
 * The RootGate in AppRoutes handles the smart bypass: signed-in users,
 * standalone PWA windows, deep/invite links and the legal routes never pass
 * through this page.
 */
export function LandingPage() {
  const { t, language } = useLanguage()
  useDocumentTitle()

  const copy = HERO_COPY[language]

  const toggleLanguage = () => {
    const next = language === 'en' ? 'ar' : 'en'
    setLanguage(next)
    trackEvent('language_changed', { language: next })
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[110] focus:rounded-lg focus:bg-turf-400 focus:px-4 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-canvas"
      >
        {t('Skip to main content')}
      </a>

      <header className="sticky top-0 z-40 border-b border-line/60 bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:gap-3 sm:px-8 lg:px-10">
          <Link
            to="/"
            aria-label={t('Tactical Genius home')}
            className="inline-flex min-w-0 items-center gap-2 rounded-lg sm:gap-2.5"
          >
            <BrandMark className="h-9 w-9 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-bold tracking-[0.16em] text-ink sm:text-[13px] sm:tracking-[0.2em]">
                TACTICAL <span className="text-turf-300">GENIUS</span>
              </span>
              <span className="mt-0.5 hidden truncate text-[8.5px] font-medium uppercase tracking-[0.22em] text-ink-subtle sm:block">
                {t('Football Intelligence Platform')}
              </span>
            </span>
          </Link>

          <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
            <a
              href="#features"
              className="hidden rounded-lg px-2.5 py-2 text-[12px] font-medium text-ink-muted transition-colors hover:text-ink md:inline-flex"
            >
              {t('Features')}
            </a>
            <a
              href="#how-it-works"
              className="hidden rounded-lg px-2.5 py-2 text-[12px] font-medium text-ink-muted transition-colors hover:text-ink md:inline-flex"
            >
              {t('How it works')}
            </a>
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={language === 'en' ? 'Switch language to Arabic' : 'Switch language to English'}
              className="inline-flex h-9 items-center rounded-lg border border-line bg-surface/70 px-2.5 text-[11.5px] font-semibold text-ink-muted transition-colors hover:text-ink"
            >
              {language === 'en' ? 'العربية' : 'English'}
            </button>
          </nav>
        </div>
      </header>

      <main id="landing-main" tabIndex={-1} className="outline-none">
        <section
          aria-labelledby="landing-hero-heading"
          data-landing-hero=""
          className="relative overflow-hidden"
        >
          <div className="tg-hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="tg-grid-overlay pointer-events-none absolute inset-0" aria-hidden="true" />

          <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-5 pb-14 pt-12 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:items-center lg:gap-12 lg:px-10 lg:pb-24 lg:pt-20">
            <div className="tg-rise">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-turf-400/25 bg-turf-400/[0.07] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-turf-200 sm:text-[10.5px]">
                  <span className="relative flex size-1.5" aria-hidden="true">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-turf-300 opacity-60 motion-reduce:animate-none" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-turf-300" />
                  </span>
                  {t('Football Intelligence Platform')}
                </span>
                <span className="rounded-full border border-line bg-surface/60 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-subtle">
                  v{BRAND.version}
                </span>
              </div>

              <h1
                id="landing-hero-heading"
                className="mt-6 max-w-[15ch] text-balance text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.045em] text-ink sm:text-6xl lg:text-[4.05rem]"
              >
                {copy.headline}
              </h1>

              <p className="mt-5 max-w-xl text-pretty text-[14px] leading-7 text-ink-muted sm:text-[15px]">
                {t('Turn your tactical idea into a living 3D plan. Build it, rehearse it frame by frame, and share it from one coaching workspace.')}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                <Link
                  to="/studio"
                  data-landing-open-studio=""
                  onClick={() => trackEvent('open_studio', { source: 'landing_hero' })}
                  className={getButtonClassName({
                    variant: 'primary',
                    size: 'lg',
                    className: 'min-w-[9.5rem] shadow-[0_18px_44px_-18px_rgba(63,200,132,0.65)]',
                  })}
                >
                  {copy.cta}
                  <ArrowRight className="size-4 shrink-0 rtl:rotate-180" strokeWidth={2} aria-hidden="true" />
                </Link>
                <InstallAppButton source="landing_hero" />
              </div>

              {!isNativeApp() ? (
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <p className="mt-0.5 shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">
                    Download app
                  </p>
                  <a
                    href="https://github.com/momedany504-byte/tactical-genius/releases/latest/download/tactical-genius-android.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={getButtonClassName({
                      variant: 'secondary',
                      size: 'sm',
                      className: 'min-w-[9rem]',
                    })}
                    onClick={() => trackEvent('download_app_click', { source: 'landing_hero', platform: 'web' })}
                  >
                    {t('Download Android APK')}
                  </a>
                  <a
                    href="https://github.com/momedany504-byte/tactical-genius/releases/latest/download/tactical-genius-windows-setup.exe"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={getButtonClassName({
                      variant: 'secondary',
                      size: 'sm',
                      className: 'min-w-[9rem]',
                    })}
                    onClick={() => trackEvent('download_app_click', { source: 'landing_hero', platform: 'web' })}
                  >
                    {t('Download Windows Installer')}
                  </a>
                </div>
              ) : null}

              <p className="mt-5 flex items-start gap-2 text-[11.5px] leading-5 text-ink-subtle">
                <ShieldCheck className="mt-px size-4 shrink-0 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
                {t('Local-first. Your work stays on your device until you choose to sync.')}
              </p>
            </div>

            <HeroTacticalBoard className="tg-rise tg-rise-2" />
          </div>
        </section>

        <section
          id="features"
          aria-labelledby="landing-features-heading"
          className="scroll-mt-20 border-t border-line/50"
        >
          <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-16 lg:px-10 lg:py-20">
            <div className="max-w-2xl">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.24em] text-turf-300">
                {t('The coaching workspace')}
              </p>
              <h2
                id="landing-features-heading"
                className="mt-3 text-balance text-[1.9rem] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[2.5rem]"
              >
                {t('Everything you need to coach the idea.')}
              </h2>
              <p className="mt-4 text-[13.5px] leading-6 text-ink-muted sm:text-[14.5px]">
                {t('Three connected tools take a plan from the drawing board to the dressing room — without leaving the browser.')}
              </p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {FEATURES.map((feature, index) => {
                const Icon = feature.icon
                return (
                  <article
                    key={feature.title}
                    data-landing-feature={feature.title}
                    className="group relative overflow-hidden rounded-2xl border border-line bg-surface/65 p-5 transition-colors duration-300 hover:border-turf-400/30 hover:bg-surface-raised/80"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-turf-400/[0.07] blur-2xl transition-opacity duration-300 group-hover:opacity-100 sm:opacity-70"
                    />
                    <div className="relative flex items-start justify-between gap-3">
                      <span className="inline-flex size-10 items-center justify-center rounded-xl border border-turf-400/25 bg-turf-400/[0.08] text-turf-300">
                        <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <span className="font-mono text-[10px] tabular-nums tracking-[0.12em] text-ink-subtle/70">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <h3 className="relative mt-5 text-[14.5px] font-semibold leading-snug tracking-[-0.01em] text-ink">
                      {t(feature.title)}
                    </h3>
                    <p className="relative mt-2 text-[12.5px] leading-6 text-ink-muted">
                      {t(feature.description)}
                    </p>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="landing-how-it-works-heading"
          className="scroll-mt-20 border-t border-line/50"
        >
          <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-16 lg:px-10">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
              <div>
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.24em] text-turf-300">
                  {t('Quick Start')}
                </p>
                <h2
                  id="landing-how-it-works-heading"
                  className="mt-3 text-balance text-[1.9rem] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[2.35rem]"
                >
                  {t('How it works')}
                </h2>
              </div>
              <p className="max-w-sm text-[12.5px] leading-5 text-ink-muted">
                {t('From blank pitch to dressing-room clarity in three steps.')}
              </p>
            </div>

            <ol data-landing-steps="" className="mt-8 grid gap-4 md:grid-cols-3">
              {QUICK_STEPS.map((step, index) => {
                const Icon = step.icon
                return (
                  <li
                    key={step.title}
                    className="relative rounded-2xl border border-line bg-surface/60 p-5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[11px] font-semibold tabular-nums tracking-[0.16em] text-turf-300">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="h-px flex-1 bg-line" aria-hidden="true" />
                      <Icon className="size-4 shrink-0 text-ink-subtle" strokeWidth={1.8} aria-hidden="true" />
                    </div>
                    <h3 className="mt-5 text-[15px] font-semibold tracking-[-0.01em] text-ink">
                      {t(step.title)}
                    </h3>
                    <p className="mt-2 text-[12.5px] leading-6 text-ink-muted">
                      {t(step.description)}
                    </p>
                  </li>
                )
              })}
            </ol>
          </div>
        </section>
      </main>

      <SiteFooter variant="landing" />
    </div>
  )
}
