import { Link } from 'react-router-dom'
import { Share2 } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { SocialIcon } from '@/components/brand/SocialIcon'
import { useToast } from '@/components/ui/toast/toastContext'
import { BRAND } from '@/config/brand'
import { getActiveSocialLinks, getPrimaryContactLink } from '@/config/socialLinks'
import { trackEvent } from '@/lib/analytics'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { useLanguage } from '@/services/localization'

interface SiteFooterProps {
  /** `landing` adds the brand lockup; legal pages use the compact legal-only variant. */
  variant?: 'landing' | 'legal'
  className?: string
}

const LINK_CLASS =
  'rounded-md text-[12px] font-medium text-ink-muted transition-colors duration-200 hover:text-ink'
const ICON_LINK_CLASS =
  'inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface/60 text-ink-muted transition-colors duration-200 hover:border-turf-400/40 hover:bg-turf-400/10 hover:text-turf-200'
const SHARE_CLASS =
  'inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface/60 px-4 text-[12px] font-semibold text-ink-muted transition-colors duration-200 hover:border-turf-400/40 hover:bg-turf-400/[0.06] hover:text-ink'

/**
 * Shared clean brand footer for the landing and legal pages: localised inline
 * social icons (configured from one file, empty platforms stay hidden), the
 * Share App action with `navigator.share` + clipboard fallback, legal links,
 * contact link and the `<bdi>`-protected copyright line.
 */
export function SiteFooter({ variant = 'landing', className }: SiteFooterProps) {
  const { t, language } = useLanguage()
  const { notify } = useToast()
  const socials = getActiveSocialLinks()
  const contact = getPrimaryContactLink()

  const shareApp = async () => {
    trackEvent('share_app', { surface: 'footer' })
    const url = `${window.location.origin}/`
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: BRAND.name, url })
        return
      } catch (error) {
        // The user dismissed the native sheet — no toast, no clipboard overwrite.
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    const copied = await copyText(url)
    notify({
      message: t(copied ? 'Link copied' : 'Could not copy the link.'),
      tone: copied ? 'success' : 'error',
    })
  }

  return (
    <footer
      data-site-footer={variant}
      className={cn('border-t border-line/70 bg-canvas', className)}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-5 py-9 text-center sm:px-8 sm:py-11 lg:px-10">
        {variant === 'landing' ? (
          <Link
            to="/"
            aria-label={t('Tactical Genius home')}
            className="group inline-flex items-center gap-3 rounded-xl"
          >
            <BrandMark className="size-9 shrink-0" />
            <span className="min-w-0 text-start">
              <span className="block truncate text-[13px] font-bold tracking-[0.2em] text-ink">
                TACTICAL <span className="text-turf-300">GENIUS</span>
              </span>
              <span className="mt-0.5 block truncate text-[9px] font-medium uppercase tracking-[0.22em] text-ink-subtle">
                {t('Football Intelligence Platform')}
              </span>
            </span>
          </Link>
        ) : null}

        <div className="flex flex-wrap items-center justify-center gap-2">
          {socials.length > 0 ? (
            <ul
              aria-label={t('Tactical Genius on social media')}
              className="flex max-w-full flex-wrap items-center justify-center gap-2"
            >
              {socials.map((link) => (
                <li key={link.platform}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={link.ariaLabel[language]}
                    title={link.name}
                    data-social-link={link.platform}
                    className={ICON_LINK_CLASS}
                    onClick={() => trackEvent('social_click', { platform: link.platform })}
                  >
                    <SocialIcon platform={link.platform} />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          <button type="button" onClick={() => void shareApp()} className={SHARE_CLASS}>
            <Share2 className="size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>{t('Share App')}</span>
          </button>
        </div>

        <nav
          aria-label={t('Footer')}
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2"
        >
          <Link to="/pricing" className={LINK_CLASS}>
            {language === 'ar' ? 'الأسعار' : t('Pricing')}
          </Link>
          <Link to="/privacy" className={LINK_CLASS}>
            {t('Privacy Policy')}
          </Link>
          <Link to="/terms" className={LINK_CLASS}>
            {t('Terms of Service')}
          </Link>
          <Link to="/refund" className={LINK_CLASS}>
            {t('Refund Policy')}
          </Link>
          {contact ? (
            <a
              href={contact.href}
              {...(contact.kind === 'whatsapp' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className={LINK_CLASS}
            >
              {t('Contact Us')}
            </a>
          ) : null}
        </nav>

        <p className="text-[11px] leading-5 text-ink-subtle">
          © 2026 <bdi>Tactical Genius</bdi>
          <span className="mx-2 text-ink-subtle/50" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em]">v{BRAND.version}</span>
        </p>
      </div>
    </footer>
  )
}
