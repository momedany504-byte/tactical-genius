import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, CreditCard, LoaderCircle, LockKeyhole, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { PRICING, PRICING_PLANS, planFeatureLines } from '@/config/pricing'
import type { PlanId } from '@/config/pricing'
import { cn } from '@/lib/cn'
import { checkCapabilities, getCapabilitiesSnapshot } from '@/services/auth/capabilities'
import { readCloudSession, subscribeCloudSession } from '@/services/cloud/session'
import {
  isPaddleClosedEvent,
  isPaddleCompletionEvent,
  openPaddleCheckout,
  paddleEventName,
} from '@/services/billing/paddle'
import { useLanguage } from '@/services/localization'
import { useEarlyAccessStore } from './earlyAccessState'

type CheckoutState = 'idle' | 'opening' | 'awaiting' | 'polling' | 'success' | 'cancelled' | 'error'

const COPY = {
  en: {
    quotaTitle: 'Choose how to continue',
    quotaBody: 'Your current analysis allowance is complete. Pick a plan to keep analysing.',
    proTitle: 'Unlock this Pro feature',
    proBody: 'Choose the plan that fits your matchday workflow. Active Pro subscribers unlock Cloud Sync, Share Links and every Pro tool.',
    planLegend: 'Choose your plan',
    continue: 'Continue to secure checkout',
    opening: 'Opening checkout…',
    awaiting: 'Complete your purchase in the checkout window.',
    polling: 'Payment received. Activating your plan…',
    successPack: 'You are all set. Your 25 analysis credits are active on this account.',
    successPro: 'You are all set. Pro is active on this account, including Cloud Sync and Share Links.',
    cancelled: 'Checkout was cancelled. No payment was taken. You can try again below.',
    error: 'Checkout could not be opened. Please try again in a moment.',
    timeout: 'Payment received, but your account is still updating. This can take a few moments — reopen this window or refresh shortly.',
    signInTitle: 'Sign in first',
    signInBody: 'Sign in so your purchase is linked to the exact account you use here.',
    signIn: 'Sign in to continue',
    createAccount: 'Create an account',
    secure: 'Secure checkout · overlay stays inside Tactical Genius',
    refund: 'Refund Policy',
    close: 'Close',
    tryAgain: 'Try checkout again',
    selected: 'Selected',
    billingNote: 'One-time Pack credits never expire. Pro renews monthly until cancelled; access continues through the paid period.',
  },
  ar: {
    quotaTitle: 'اختر طريقة المتابعة',
    quotaBody: 'استهلكت رصيد التحليلات الحالي. اختر خطة لمواصلة التحليل.',
    proTitle: 'افتح ميزة Pro هذه',
    proBody: 'اختر الخطة التي تناسب يوم المباراة. يفتح مشتركو Pro النشطون المزامنة السحابية وروابط المشاركة وجميع أدوات Pro.',
    planLegend: 'اختر خطتك',
    continue: 'المتابعة إلى الدفع الآمن',
    opening: 'جارٍ فتح الدفع…',
    awaiting: 'أكمل عملية الشراء في نافذة الدفع.',
    polling: 'تم استلام الدفع. جارٍ تفعيل خطتك…',
    successPack: 'تم كل شيء. أصبحت أرصدة التحليل الـ25 نشطة على هذا الحساب.',
    successPro: 'تم كل شيء. أصبح Pro نشطاً على هذا الحساب، بما يشمل المزامنة السحابية وروابط المشاركة.',
    cancelled: 'تم إلغاء الدفع. لم يُخصم أي مبلغ. يمكنك المحاولة مرة أخرى أدناه.',
    error: 'تعذّر فتح الدفع. يُرجى المحاولة مرة أخرى بعد لحظات.',
    timeout: 'تم استلام الدفع، لكن حسابك لا يزال قيد التحديث. قد يستغرق ذلك لحظات — أعد فتح النافذة أو حدّث الصفحة قريباً.',
    signInTitle: 'سجّل الدخول أولاً',
    signInBody: 'سجّل الدخول حتى يرتبط الشراء بالحساب نفسه الذي تستخدمه هنا.',
    signIn: 'تسجيل الدخول للمتابعة',
    createAccount: 'إنشاء حساب',
    secure: 'دفع آمن · تبقى النافذة داخل Tactical Genius',
    refund: 'سياسة الاسترجاع',
    close: 'إغلاق',
    tryAgain: 'إعادة المحاولة',
    selected: 'محددة',
    billingNote: 'أرصدة الباقة لمرة واحدة ولا تنتهي. يتجدد Pro شهرياً حتى الإلغاء، ويستمر الوصول حتى نهاية الفترة المدفوعة.',
  },
} as const

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function PaddleUpgradeModal() {
  const open = useEarlyAccessStore((state) => state.open)
  const reason = useEarlyAccessStore((state) => state.reason)
  const preferredPlan = useEarlyAccessStore((state) => state.plan)
  const close = useEarlyAccessStore((state) => state.closeEarlyAccess)
  const { language } = useLanguage()
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, readCloudSession)
  const copy = COPY[language]
  const [plan, setPlan] = useState<PlanId>(() => preferredPlan ?? 'pro')
  const [state, setState] = useState<CheckoutState>('idle')
  const [error, setError] = useState('')
  const mounted = useRef(true)
  const finished = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const pollForEntitlement = async (selectedPlan: PlanId, startingCredits: number) => {
    setState('polling')
    for (let attempt = 0; attempt < 25; attempt += 1) {
      await sleep(attempt === 0 ? 600 : 1800)
      if (!mounted.current) return
      try { await checkCapabilities({ force: true }) } catch { /* keep polling */ }
      const snapshot = getCapabilitiesSnapshot()
      const active = selectedPlan === 'pro'
        ? snapshot.pro === true
        : snapshot.packCredits > startingCredits
      if (active) {
        finished.current = true
        setState('success')
        return
      }
    }
    if (mounted.current) {
      setError(copy.timeout)
      setState('error')
    }
  }

  const startCheckout = async () => {
    if (!session?.user.id || state === 'opening' || state === 'polling') return
    finished.current = false
    setError('')
    setState('opening')
    const startingCredits = getCapabilitiesSnapshot().packCredits
    try {
      await openPaddleCheckout({
        plan,
        userId: session.user.id,
        email: session.user.email,
        language,
        onEvent: (event) => {
          if (!mounted.current) return
          if (isPaddleCompletionEvent(event)) {
            if (finished.current) return
            finished.current = true
            void pollForEntitlement(plan, startingCredits)
            return
          }
          const name = paddleEventName(event)
          if (name.includes('failed') || name.includes('error')) {
            setError(copy.error)
            setState('error')
            return
          }
          if (isPaddleClosedEvent(event) && !finished.current) {
            setState('cancelled')
          }
        },
      })
      setState((current) => current === 'opening' ? 'awaiting' : current)
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : copy.error)
      setState('error')
    }
  }

  const successText = plan === 'pro' ? copy.successPro : copy.successPack
  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={reason === 'quota_reached' ? copy.quotaTitle : copy.proTitle}
      description={reason === 'quota_reached' ? copy.quotaBody : copy.proBody}
      footer={<>
        <Link to="/refund" onClick={close} className="me-auto text-[11px] font-medium text-ink-muted underline decoration-line underline-offset-2 hover:text-ink">
          {copy.refund}
        </Link>
        <Button variant="secondary" onClick={close}>{copy.close}</Button>
        {state === 'cancelled' || state === 'error' ? (
          <Button onClick={() => void startCheckout()} disabled={!session?.user.id}>{copy.tryAgain}</Button>
        ) : null}
      </>}
    >
      <div data-billing-checkout-modal="" data-billing-state={state} dir={language === 'ar' ? 'rtl' : 'ltr'} className="grid gap-4">
        {!session?.user.id ? (
          <div className="rounded-2xl border border-turf-400/25 bg-turf-400/[0.06] p-4">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <LockKeyhole className="size-4 text-turf-300" aria-hidden="true" />{copy.signInTitle}
            </p>
            <p className="mt-2 text-[12px] leading-5 text-ink-muted">{copy.signInBody}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to={`/workspace?mode=sign-in&plan=${plan}`} onClick={close} className="inline-flex h-10 items-center rounded-lg bg-turf-400 px-3.5 text-[12px] font-bold text-canvas hover:bg-turf-300">
                {copy.signIn}
              </Link>
              <Link to={`/workspace?mode=sign-up&plan=${plan}`} onClick={close} className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-3.5 text-[12px] font-semibold text-ink-muted hover:text-ink">
                {copy.createAccount}
              </Link>
            </div>
          </div>
        ) : state === 'success' ? (
          <div role="status" className="rounded-2xl border border-turf-400/30 bg-turf-400/[0.07] p-5 text-start">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-ink">
              <CheckCircle2 className="size-5 shrink-0 text-turf-300" aria-hidden="true" />
              {successText}
            </p>
            <p className="mt-2 text-[11px] leading-5 text-ink-subtle">{copy.billingNote}</p>
          </div>
        ) : (
          <>
            <fieldset disabled={state === 'opening' || state === 'awaiting' || state === 'polling'}>
              <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">{copy.planLegend}</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {PRICING_PLANS.map((planConfig) => {
                  const selected = plan === planConfig.id
                  return (
                    <button
                      key={planConfig.id}
                      type="button"
                      data-checkout-plan={planConfig.id}
                      aria-pressed={selected}
                      onClick={() => { setPlan(planConfig.id); setError(''); setState('idle') }}
                      className={cn(
                        'rounded-xl border p-3 text-start transition-colors disabled:opacity-70',
                        selected ? 'border-turf-400/45 bg-turf-400/[0.08]' : 'border-line bg-canvas/40 hover:border-line-strong',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-bold text-ink">{planConfig.name}</span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          {planConfig.priceLabel}{planConfig.id === 'pro' ? (language === 'ar' ? '/شهر' : '/month') : ''}
                        </span>
                      </span>
                      <span className="mt-2 block space-y-1 text-[10.5px] leading-4 text-ink-muted">
                        {planFeatureLines(planConfig.id, language).map((line) => <span key={line} className="block">• {line}</span>)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </fieldset>
            <p className="text-[10.5px] leading-5 text-ink-subtle">{copy.billingNote}</p>
            {state === 'awaiting' ? <p role="status" className="rounded-lg border border-line bg-canvas/50 px-3 py-2 text-[11.5px] text-ink-muted">{copy.awaiting}</p> : null}
            {state === 'polling' ? (
              <p role="status" className="flex items-center gap-2 rounded-lg border border-turf-400/25 bg-turf-400/[0.05] px-3 py-2 text-[11.5px] text-turf-100">
                <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />{copy.polling}
              </p>
            ) : null}
            {state === 'cancelled' ? <p role="status" className="rounded-lg border border-line bg-canvas/50 px-3 py-2 text-[11.5px] text-ink-muted">{copy.cancelled}</p> : null}
            {error ? <p role="alert" className="rounded-lg border border-gold-300/30 bg-gold-300/[0.05] px-3 py-2 text-[11.5px] leading-5 text-gold-100">{error}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void startCheckout()} disabled={state === 'opening' || state === 'awaiting' || state === 'polling'} data-checkout-continue="">
                {state === 'opening' ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : state === 'polling' ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <CreditCard className="size-4" aria-hidden="true" />}
                {state === 'opening' ? copy.opening : state === 'polling' ? copy.polling : copy.continue}
              </Button>
              <span className="inline-flex items-center gap-1.5 text-[10px] leading-4 text-ink-subtle">
                <Sparkles className="size-3.5 shrink-0 text-turf-300" aria-hidden="true" />{PRICING[plan].name}
              </span>
            </div>
          </>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3 text-[10px] leading-4 text-ink-subtle">
          <span className="inline-flex items-center gap-1.5"><LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />{copy.secure}</span>
          <Link to="/refund" onClick={close} className="font-medium text-ink-muted underline decoration-line underline-offset-2 hover:text-ink">{copy.refund}</Link>
        </div>
      </div>
    </Dialog>
  )
}
