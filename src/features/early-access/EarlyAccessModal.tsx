import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, LoaderCircle, LockKeyhole, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import {
  EARLY_ACCESS_PLAN_CHOICES,
  earlyAccessErrorMessage,
  isValidEarlyAccessContact,
  normalizeEarlyAccessContact,
} from '@/config/earlyAccess'
import { PRICING } from '@/config/pricing'
import type { PlanId } from '@/config/pricing'
import { useLanguage } from '@/services/localization'
import { selectActiveFormat, useStudioStore } from '@/store'
import { cn } from '@/lib/cn'
import { earlyAccessCopy } from './earlyAccessCopy'
import { useEarlyAccessStore } from './earlyAccessState'
import { PaddleUpgradeModal } from './PaddleUpgradeModal'
import { isCheckoutConfigured } from '@/config/billing'

interface SubmitState {
  busy: boolean
  success: boolean
  alreadyRegistered: boolean
  error: string
}

const IDLE: SubmitState = { busy: false, success: false, alreadyRegistered: false, error: '' }

export function EarlyAccessModal() {
  const open = useEarlyAccessStore((state) => state.open)
  const reason = useEarlyAccessStore((state) => state.reason)
  if (!open) return null
  // Live checkout deployments use the same gateway modal, routed to overlay
  // checkout. The Batch 1 reservation flow remains the no-checkout fallback.
  if (isCheckoutConfigured()) return <PaddleUpgradeModal key={reason ?? 'pro_feature'} />
  // Keying by reason resets the form whenever a different gate opens the modal.
  return <EarlyAccessModalInner key={reason ?? 'pro_feature'} />
}

function EarlyAccessModalInner() {
  const open = useEarlyAccessStore((state) => state.open)
  const reason = useEarlyAccessStore((state) => state.reason)
  const close = useEarlyAccessStore((state) => state.closeEarlyAccess)
  const { language } = useLanguage()
  const format = useStudioStore(selectActiveFormat)
  const copy = earlyAccessCopy(language)
  const [planChoice, setPlanChoice] = useState<PlanId>('pack')
  const [contact, setContact] = useState('')
  const [state, setState] = useState<SubmitState>(IDLE)

  const submit = async () => {
    if (state.busy || !reason) return
    if (!isValidEarlyAccessContact(contact)) {
      setState({ busy: false, success: false, alreadyRegistered: false, error: earlyAccessErrorMessage('invalid_contact', language) })
      return
    }
    setState({ busy: true, success: false, alreadyRegistered: false, error: '' })
    try {
      const response = await fetch('/api/early-access', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({
          planChoice,
          contact: normalizeEarlyAccessContact(contact),
          locale: language,
          pitchFormat: format,
          triggerReason: reason,
          createdAt: new Date().toISOString(),
        }),
      })
      let body: { ok?: unknown; error?: unknown; alreadyRegistered?: unknown } | null = null
      try { body = await response.json() as { ok?: unknown; error?: unknown; alreadyRegistered?: unknown } } catch { body = null }
      if (response.ok && body?.ok === true) {
        setState({ busy: false, success: true, alreadyRegistered: body.alreadyRegistered === true, error: '' })
        return
      }
      const code = typeof body?.error === 'string' ? body.error : 'unavailable'
      setState({ busy: false, success: false, alreadyRegistered: false, error: earlyAccessErrorMessage(code, language) })
    } catch {
      setState({ busy: false, success: false, alreadyRegistered: false, error: earlyAccessErrorMessage('unavailable', language) })
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={reason ? copy.titles[reason] : copy.titles.pro_feature}
      description={copy.body}
    >
      <div data-early-access-modal="" data-early-access-reason={reason ?? undefined} dir={language === 'ar' ? 'rtl' : 'ltr'}>
        {state.success ? (
          <div role="status" className="rounded-2xl border border-turf-400/30 bg-turf-400/[0.07] p-4 text-start">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <CheckCircle2 className="size-4 shrink-0 text-turf-300" aria-hidden="true" />
              <span>{language === 'ar' ? 'تم تأكيد تسجيلك' : 'Early access confirmed'}</span>
            </p>
            <p className="mt-2 text-[12.5px] leading-6 text-ink-muted">{state.alreadyRegistered ? copy.alreadyRegistered : copy.success}</p>
          </div>
        ) : (
          <div className="grid gap-4">
            <fieldset>
              <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{copy.planLegend}</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {EARLY_ACCESS_PLAN_CHOICES.map((id) => {
                  const selected = planChoice === id
                  return (
                    <button
                      key={id}
                      type="button"
                      data-early-access-plan={id}
                      aria-pressed={selected}
                      onClick={() => setPlanChoice(id)}
                      className={cn(
                        'rounded-xl border p-3 text-start text-[11.5px] font-semibold leading-5 transition-colors',
                        selected ? 'border-turf-400/45 bg-turf-400/[0.08] text-turf-100' : 'border-line bg-canvas/40 text-ink-muted hover:text-ink',
                      )}
                    >
                      <span className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-ink">{PRICING[id].name}</span>
                        <span className="font-mono text-[10px] text-ink-subtle">
                          {id === 'pro' ? `${PRICING[id].priceLabel}/${language === 'ar' ? 'شهر' : 'mo'}` : PRICING[id].priceLabel}
                        </span>
                      </span>
                      <span>{copy.planLabels[id]}</span>
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-[10.5px] leading-5 text-ink-subtle">{copy.contactHint}</p>
            </fieldset>
            <label className="grid gap-1.5 text-[11.5px] font-semibold text-ink-muted">
              {copy.contactLabel}
              <input
                type="text"
                inputMode="email"
                autoComplete="email"
                maxLength={200}
                value={contact}
                onChange={(event) => { setContact(event.target.value); if (state.error) setState(IDLE) }}
                placeholder={copy.placeholder}
                aria-label={copy.contactLabel}
                data-early-access-contact=""
                className="h-11 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] font-normal text-ink outline-none focus:border-turf-400/50"
              />
            </label>
            {state.error ? <p role="alert" className="text-[11.5px] leading-5 text-gold-200">{state.error}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => void submit()} disabled={state.busy || !contact.trim()} data-early-access-submit="">
                {state.busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
                {state.busy ? copy.submitting : copy.primaryCta}
              </Button>
            </div>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-[10.5px] text-ink-subtle">
          <span className="inline-flex items-center gap-1.5">
            <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
            {language === 'ar' ? 'لا يتم تحصيل أي مبلغ الآن' : 'No payment is collected today'}
          </span>
          <Link to="/refund" onClick={close} className="font-medium text-ink-muted underline decoration-line underline-offset-2 hover:text-ink">
            {copy.refundLink}
          </Link>
        </div>
      </div>
    </Dialog>
  )
}
