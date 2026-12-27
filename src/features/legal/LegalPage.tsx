import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, CalendarDays, ChevronDown, Hash, ListTree, Mail, MessageCircle } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { CONTACT_INFO, getContactLinks } from '@/config/socialLinks'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { trackEvent } from '@/lib/analytics'
import { setLanguage, useLanguage } from '@/services/localization'
import { LEGAL_DOCUMENTS } from './legalContent'
import type { LegalDocument, LegalDocumentId } from './legalContent'

const TOC_LINK_CLASS =
  'group flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[12px] leading-5 text-ink-muted transition-colors duration-200 hover:bg-white/[0.035] hover:text-ink'

function formatLastUpdated(isoDate: string, language: 'en' | 'ar'): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return isoDate
  try {
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(date)
  } catch {
    return isoDate
  }
}

function TableOfContentsLinks({ document }: { document: LegalDocument }) {
  return (
    <ol className="space-y-0.5">
      {document.sections.map((section, index) => (
        <li key={section.id}>
          <a href={`#${section.id}`} className={TOC_LINK_CLASS}>
            <span className="mt-px shrink-0 font-mono text-[10px] tabular-nums text-ink-subtle">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span className="min-w-0">{section.title}</span>
          </a>
        </li>
      ))}
    </ol>
  )
}

function ContactChannels() {
  const { t } = useLanguage()
  const contacts = getContactLinks()

  if (contacts.length === 0) {
    return (
      <p className="mt-4 rounded-xl border border-line bg-surface/50 px-4 py-3 text-[12px] leading-5 text-ink-muted">
        {t('Contact details are not published yet.')}
      </p>
    )
  }

  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {contacts.map((contact) => (
        <li key={contact.kind}>
          <a
            href={contact.href}
            {...(contact.kind === 'whatsapp'
              ? { target: '_blank', rel: 'noopener noreferrer' }
              : {})}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/60 px-3.5 py-2 text-[12.5px] font-semibold text-turf-200 transition-colors duration-200 hover:border-turf-400/40 hover:bg-turf-400/[0.06]"
          >
            {contact.kind === 'email' ? (
              <Mail className="size-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <MessageCircle className="size-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            )}
            {t(contact.kind === 'email' ? 'Email us' : 'Message us on WhatsApp')}
          </a>
        </li>
      ))}
    </ul>
  )
}

function RefundContactLine() {
  const { t } = useLanguage()
  const email = CONTACT_INFO.email.trim()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return (
      <p className="mt-4 rounded-xl border border-line bg-surface/50 px-4 py-3 text-[12px] leading-5 text-ink-muted">
        {t('Refund requests:')}{' '}
        <a href={`mailto:${email}`} className="font-semibold text-turf-200 hover:text-turf-100"><bdi>{email}</bdi></a>
      </p>
    )
  }
  return (
    <p data-support-email-placeholder="" className="mt-4 rounded-xl border border-gold-300/30 bg-gold-300/[0.05] px-4 py-3 text-[12px] leading-5 text-gold-100">
      {t('[Support email placeholder — add the official support email before launch]')}
    </p>
  )
}

/**
 * Standalone enterprise legal page (/privacy or /terms). It lives outside the
 * workspace shell and the landing gate: any visitor can open it directly, it
 * has its own language switch and it always offers a clean way back to the
 * Tactical Genius home route.
 */
export function LegalPage({ document: documentId }: { document: LegalDocumentId }) {
  const { language, t } = useLanguage()
  const location = useLocation()
  const legalDocument = LEGAL_DOCUMENTS[language][documentId]
  const otherDocuments = (['privacy', 'terms', 'refund'] as const).filter((id) => id !== documentId)
  useDocumentTitle(legalDocument.title)

  // Direct loads and in-page jumps should land on the referenced section; a
  // plain document navigation starts at the top of the new legal document.
  useEffect(() => {
    if (location.hash.length > 1) {
      const target = window.document.getElementById(decodeURIComponent(location.hash.slice(1)))
      if (target) {
        target.scrollIntoView({ block: 'start' })
        return
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [documentId, location.hash])

  const toggleLanguage = () => {
    const next = language === 'en' ? 'ar' : 'en'
    setLanguage(next)
    trackEvent('language_changed', { language: next })
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a
        href="#legal-content"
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
        id="legal-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl px-5 pb-16 pt-8 outline-none sm:px-8 sm:pt-10 lg:px-10 lg:pb-20"
      >
        <div className="max-w-3xl">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.22em] text-turf-300">
            {t('Legal')}
          </p>
          <h1 className="mt-3 text-balance text-[2.15rem] font-semibold leading-[1.05] tracking-[-0.04em] text-ink sm:text-[2.9rem]">
            {legalDocument.title}
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-[14px] leading-7 text-ink-muted">
            {legalDocument.summary}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] text-ink-subtle">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/60 px-3 py-1.5">
              <CalendarDays className="size-3.5 shrink-0 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
              <span>{t('Last updated')}</span>
              <time dateTime={legalDocument.lastUpdated} className="font-medium text-ink-muted">
                {legalDocument.lastUpdatedLabel ?? formatLastUpdated(legalDocument.lastUpdated, language)}
              </time>
            </span>
            {otherDocuments.map((otherId) => (
              <span key={otherId} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/60 px-3 py-1.5">
                <span>{t('Also available')}</span>
                <Link to={`/${otherId}`} className="font-semibold text-turf-200 hover:text-turf-100">
                  {LEGAL_DOCUMENTS[language][otherId].title}
                </Link>
              </span>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
          <article className="min-w-0">
            <details className="group mb-8 rounded-2xl border border-line bg-surface/60 lg:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[12.5px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-2">
                  <ListTree className="size-4 shrink-0 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
                  {t('Quick Jump')}
                </span>
                <ChevronDown
                  className="size-4 shrink-0 text-ink-subtle transition-transform group-open:rotate-180"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </summary>
              <nav aria-label={t('Table of contents')} className="border-t border-line px-2 py-2.5">
                <TableOfContentsLinks document={legalDocument} />
              </nav>
            </details>

            {legalDocument.sections.map((section, index) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-heading`}
                className="scroll-mt-24 border-t border-line/60 py-7 first:border-t-0 first:pt-0"
              >
                <div className="group flex items-baseline gap-2.5">
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-mono text-[11px] font-semibold tabular-nums tracking-[0.1em] text-turf-300"
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h2
                    id={`${section.id}-heading`}
                    className="min-w-0 flex-1 text-balance text-[1.22rem] font-semibold leading-snug tracking-[-0.02em] text-ink sm:text-[1.4rem]"
                  >
                    {section.title}
                  </h2>
                  <a
                    href={`#${section.id}`}
                    aria-label={`${t('Link to section')}: ${section.title}`}
                    title={t('Link to section')}
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-ink-subtle opacity-0 transition-all duration-200 hover:bg-white/[0.04] hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Hash className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                  </a>
                </div>

                {section.paragraphs.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="mt-3 text-[13.5px] leading-7 text-ink-muted sm:text-[14px] sm:leading-7"
                  >
                    {paragraph}
                  </p>
                ))}

                {section.bullets ? (
                  <ul className="mt-4 space-y-2.5">
                    {section.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex gap-2.5 text-[13.5px] leading-7 text-ink-muted sm:text-[14px]"
                      >
                        <span className="mt-[11px] size-1.5 shrink-0 rounded-full bg-turf-400/70" aria-hidden="true" />
                        <span className="min-w-0">{bullet}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {section.closing?.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="mt-3 text-[13.5px] leading-7 text-ink-muted sm:text-[14px] sm:leading-7"
                  >
                    {paragraph}
                  </p>
                ))}

                {section.refundLink ? (
                  <p className="mt-3 text-[13.5px] leading-7 text-ink-muted">
                    <Link to="/refund" className="font-semibold text-turf-200 underline decoration-line underline-offset-2 hover:text-turf-100">
                      {t('Read the Refund & Cancellation Policy')}
                    </Link>
                  </p>
                ) : null}
                {section.refundContact ? <RefundContactLine /> : null}

                {section.contact ? <ContactChannels /> : null}
              </section>
            ))}
          </article>

          <aside className="hidden lg:block">
            <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-2xl border border-line bg-surface/55 p-4">
              <p className="flex items-center gap-2 px-2 pb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-subtle">
                <ListTree className="size-3.5 shrink-0 text-turf-300" strokeWidth={1.8} aria-hidden="true" />
                {t('Quick Jump')}
              </p>
              <nav aria-label={t('Table of contents')}>
                <TableOfContentsLinks document={legalDocument} />
              </nav>
              <div className="mt-3 border-t border-line px-2 pt-3">
                <Link to="/" className="text-[11.5px] font-medium text-ink-muted hover:text-ink">
                  {t('Back to Tactical Genius')}
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <SiteFooter variant="legal" />
    </div>
  )
}
