import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Gift, KeyRound, LoaderCircle, Mail, ShieldCheck } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { checkCapabilities } from '@/services/auth/capabilities'
import {
  activeSession,
  claimPendingEntitlement,
  completeInvitationSignIn,
  readCloudSession,
  sendMagicLink,
  signIn,
  signUp,
  subscribeCloudSession,
} from '@/services/cloud/client'
import type { PendingEntitlementClaim } from '@/services/cloud/client'
import { GiftApiError, claimGift, validateGiftCode } from '@/services/gift/client'
import type { GiftValidation } from '@/services/gift/client'
import { useLanguage } from '@/services/localization'

const COPY = {
  en: {
    eyebrow: 'Purchase complete · one last step',
    title: 'Activate your account',
    description:
      'Set a password for the email you paid with. Your purchase is already recorded securely against that email and will be attached to this account automatically.',
    email: 'Email you paid with',
    password: 'Create a password',
    create: 'Create account & activate',
    signIn: 'Already have an account? Sign in & activate',
    signInSubmit: 'Sign in & activate',
    createMode: 'New here? Create an account',
    magic: 'Email me a magic sign-in link instead',
    working: 'Working…',
    magicSent: 'Check your inbox for the sign-in link. After opening it you will return here and your purchase is linked automatically.',
    confirmEmail: 'Check your inbox to confirm your email. After confirming you will return here and your purchase is linked automatically.',
    claimed: 'Success — your purchase is now linked to this account.',
    noPending: 'This account is signed in. No unclaimed purchase was found for its email.',
    nameLabel: 'Account',
    passwordHint: 'At least 8 characters.',
    signInGenericError: 'That sign-in did not work. Check the email and password.',
    genericError: 'Something went wrong. Check your connection and try again.',
    privacy: 'Client-side Supabase Auth only. The service-role key never reaches this page.',
    account: 'Go to Account',
    studio: 'Open Studio',
    giftEyebrow: 'One-time gift · Pro access',
    giftTitle: 'Activate your gifted Pro access',
    giftDescription:
      'This is a single-use gift link. Create an account or sign in with the email it was sent to. Access starts once your email is confirmed.',
    giftChecking: 'Checking this gift link…',
    giftValidFor: 'Pro access',
    giftDurationLabel: 'Duration',
    giftMonth: '1 Month',
    giftYear: '1 Year',
    giftLifetime: 'Lifetime',
    giftLockedEmail: 'Locked to',
    giftLinkExpires: 'Link expires',
    giftSingleSession: 'Single active session: signing in on a new device replaces the previous gifted-Pro session.',
    giftCreate: 'Create account & claim gift',
    giftSignIn: 'Sign in & claim gift',
    giftClaimAction: 'Claim gifted Pro access',
    giftClaiming: 'Claiming gift…',
    giftClaimed: 'Gift claimed — Pro is now active on this account.',
    giftAlreadyClaimed: 'This gift is already active on this account.',
    giftConfirmEmail: 'Check your inbox to confirm your email. Then reopen this gift link to claim Pro.',
    giftInvalidTitle: 'This gift link is no longer available',
    giftEmailLabel: 'Email for this gift',
    giftSignInHint: 'Sign in or create an account to claim it.',
  },
  ar: {
    eyebrow: 'اكتمل الشراء · خطوة أخيرة',
    title: 'فعّل حسابك',
    description:
      'أنشئ كلمة مرور للبريد الذي دفعت به. شراؤك مسجّل بأمان على هذا البريد وسيُربط بحسابك تلقائياً.',
    email: 'البريد الذي دفعت به',
    password: 'أنشئ كلمة مرور',
    create: 'إنشاء الحساب والتفعيل',
    signIn: 'لديك حساب؟ سجّل الدخول وفعّل',
    signInSubmit: 'تسجيل الدخول والتفعيل',
    createMode: 'أول مرة؟ أنشئ حساباً',
    magic: 'أرسل لي رابط دخول سحري بدلاً من ذلك',
    working: 'جارٍ التنفيذ…',
    magicSent: 'تفقّد بريدك لرابط تسجيل الدخول. بعد فتحه ستعود هنا ويُربط شراؤك تلقائياً.',
    confirmEmail: 'تفقّد بريدك لتأكيد العنوان. بعد التأكيد ستعود هنا ويُربط شراؤك تلقائياً.',
    claimed: 'تم — أصبح شراؤك مرتبطاً بهذا الحساب.',
    noPending: 'هذا الحساب مسجّل الدخول، ولم نجد شراءً غير مرتبط ببريده.',
    nameLabel: 'الحساب',
    passwordHint: '8 أحرف على الأقل.',
    signInGenericError: 'تعذّر تسجيل الدخول. تحقق من البريد وكلمة المرور.',
    genericError: 'حدث خطأ. تحقق من الاتصال وحاول مرة أخرى.',
    privacy: 'مصادقة Supabase من المتصفح فقط. مفتاح الخدمة لا يصل إلى هذه الصفحة إطلاقاً.',
    account: 'الذهاب إلى الحساب',
    studio: 'فتح الاستوديو',
    giftEyebrow: 'هدية لمرة واحدة · صلاحية Pro',
    giftTitle: 'فعّل صلاحية Pro المهداة',
    giftDescription:
      'هذا رابط هدية يُستخدم مرة واحدة. أنشئ حساباً أو سجّل الدخول بالبريد المُرسل إليه. تبدأ الصلاحية بعد تأكيد بريدك الإلكتروني.',
    giftChecking: 'جارٍ التحقق من رابط الهدية…',
    giftValidFor: 'صلاحية Pro',
    giftDurationLabel: 'المدة',
    giftMonth: 'شهر واحد',
    giftYear: 'سنة واحدة',
    giftLifetime: 'مدى الحياة',
    giftLockedEmail: 'مخصص لـ',
    giftLinkExpires: 'ينتهي الرابط',
    giftSingleSession: 'جلسة نشطة واحدة فقط: تسجيل الدخول من جهاز جديد يستبدل جلسة Pro المهداة السابقة.',
    giftCreate: 'إنشاء الحساب واستلام الهدية',
    giftSignIn: 'تسجيل الدخول واستلام الهدية',
    giftClaimAction: 'استلام صلاحية Pro المهداة',
    giftClaiming: 'جارٍ استلام الهدية…',
    giftClaimed: 'تم استلام الهدية — أصبحت صلاحية Pro نشطة على هذا الحساب.',
    giftAlreadyClaimed: 'هذه الهدية نشطة بالفعل على هذا الحساب.',
    giftConfirmEmail: 'تفقّد بريدك لتأكيد العنوان، ثم أعد فتح رابط الهدية لاستلام Pro.',
    giftInvalidTitle: 'رابط الهدية لم يعد متاحاً',
    giftEmailLabel: 'البريد الخاص بهذه الهدية',
    giftSignInHint: 'سجّل الدخول أو أنشئ حساباً لاستلامها.',
  },
} as const

const GIFT_CODE_PATTERN = /^[A-Za-z0-9_-]{20,128}$/

const GIFT_ERRORS = {
  en: {
    invalid_code: 'This gift link is invalid.',
    gift_not_found: 'This gift link does not exist.',
    gift_used: 'This gift link has already been used.',
    gift_revoked: 'This gift link was revoked by the owner.',
    gift_expired: 'This gift link has expired.',
    email_mismatch: 'This gift is locked to a different email address.',
    email_not_confirmed: 'Confirm your email address first, then reopen this gift link.',
    sign_in_required: 'Sign in with the account that should receive this gift.',
    gift_not_configured: 'Gift activation is not configured yet. Please try again later.',
    gift_unavailable: 'This gift could not be claimed right now. Please try again.',
    network: 'Could not reach the server. Check your connection and try again.',
    server_error: 'Something went wrong on our side. Please try again in a moment.',
  },
  ar: {
    invalid_code: 'رابط الهدية غير صالح.',
    gift_not_found: 'رابط الهدية غير موجود.',
    gift_used: 'تم استخدام رابط الهدية هذا بالفعل.',
    gift_revoked: 'تم إلغاء رابط الهدية هذا من المالك.',
    gift_expired: 'انتهت صلاحية رابط الهدية هذا.',
    email_mismatch: 'هذه الهدية مخصصة لبريد إلكتروني مختلف.',
    email_not_confirmed: 'أكّد بريدك الإلكتروني أولاً، ثم أعد فتح رابط الهدية.',
    sign_in_required: 'سجّل الدخول بالحساب الذي سيستلم هذه الهدية.',
    gift_not_configured: 'تفعيل الهدايا غير مهيأ بعد. يُرجى المحاولة لاحقاً.',
    gift_unavailable: 'تعذّر استلام هذه الهدية الآن. يُرجى المحاولة مرة أخرى.',
    network: 'تعذّر الوصول إلى الخادم. تحقق من الاتصال وحاول مرة أخرى.',
    server_error: 'حدث خطأ من جانبنا. يُرجى المحاولة بعد لحظات.',
  },
} as const

function giftErrorText(code: string, language: 'en' | 'ar'): string {
  const table = GIFT_ERRORS[language]
  return (table as Record<string, string>)[code] ?? table.gift_unavailable
}

function giftDurationText(
  days: number | null,
  copy: { giftMonth: string; giftYear: string; giftLifetime: string },
): string {
  if (days === 30) return copy.giftMonth
  if (days === 365) return copy.giftYear
  return copy.giftLifetime
}

export function ActivateAccountPage() {
  const { language } = useLanguage()
  const copy = COPY[language]
  const [searchParams] = useSearchParams()
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, readCloudSession)
  const giftMode = searchParams.has('gift')
  const giftCode = (searchParams.get('gift') ?? '').trim()
  const [mode, setMode] = useState<'create' | 'signin'>('create')
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [claim, setClaim] = useState<PendingEntitlementClaim | null>(null)
  const claimAttemptedFor = useRef<string | null>(null)
  const checkingEmailLink = useRef(false)

  // Gift link validation state (validated server-side on load and submission).
  const [giftState, setGiftState] = useState<'idle' | 'checking' | 'valid' | 'invalid'>(giftMode ? 'checking' : 'idle')
  const [gift, setGift] = useState<GiftValidation | null>(null)
  const [giftError, setGiftError] = useState('')
  const [giftClaimed, setGiftClaimed] = useState(false)
  const [giftClaiming, setGiftClaiming] = useState(false)

  useEffect(() => {
    if (!giftMode) return
    if (!GIFT_CODE_PATTERN.test(giftCode)) {
      setGiftState('invalid')
      setGiftError(giftErrorText('invalid_code', language))
      return
    }
    let current = true
    setGiftState('checking')
    setGiftError('')
    void validateGiftCode(giftCode)
      .then((result) => {
        if (!current) return
        setGift(result)
        setGiftState('valid')
        if (result.targetEmail) setEmail((value) => value.trim() ? value : result.targetEmail ?? '')
      })
      .catch((caught: unknown) => {
        if (!current) return
        setGiftState('invalid')
        setGiftError(giftErrorText(caught instanceof GiftApiError ? caught.code : 'gift_unavailable', language))
      })
    return () => { current = false }
  }, [giftMode, giftCode, language])

  const applyClaim = async () => {
    try {
      const result = await claimPendingEntitlement()
      setClaim(result)
      setMessage(result.claimed ? copy.claimed : copy.noPending)
      if (result.claimed) {
        try { await checkCapabilities({ force: true }) } catch { /* Retry on the next page load. */ }
      }
    } catch {
      setMessage('')
      setError(copy.genericError)
    }
  }

  const claimGiftAccess = async () => {
    if (!giftMode || !giftCode || giftClaiming) return
    setGiftClaiming(true)
    setError('')
    try {
      const active = await activeSession()
      const result = await claimGift(giftCode, active.access_token)
      setGiftClaimed(true)
      setMessage(result.alreadyClaimed ? copy.giftAlreadyClaimed : copy.giftClaimed)
      try { await checkCapabilities({ force: true }) } catch { /* Retry on the next page load. */ }
    } catch (caught) {
      setMessage('')
      setError(giftErrorText(caught instanceof GiftApiError ? caught.code : 'gift_unavailable', language))
    } finally {
      setGiftClaiming(false)
    }
  }

  // Supabase email links (magic link / signup confirmation) return with tokens
  // in the hash. Exchange them, remove the hash, then claim the paid row.
  useEffect(() => {
    if (checkingEmailLink.current || session?.user.id) return
    if (!window.location.hash.includes('access_token=')) return
    checkingEmailLink.current = true
    void (async () => {
      try {
        const signedIn = await completeInvitationSignIn()
        if (!signedIn) setError(copy.genericError)
      } catch {
        setError(copy.genericError)
      } finally {
        checkingEmailLink.current = false
      }
    })()
  }, [session?.user.id, copy.genericError])

  // Any authenticated visit claims the email-keyed purchase once per user id.
  // In gift mode the atomic server claim re-validates the code every time, so
  // a used link is still safely resolved as "already claimed by this account".
  useEffect(() => {
    const userId = session?.user.id
    if (!userId || claimAttemptedFor.current === userId) return
    if (giftMode) {
      if (giftState === 'checking') return
      claimAttemptedFor.current = userId
      void claimGiftAccess()
      return
    }
    claimAttemptedFor.current = userId
    void applyClaim()
    // applyClaim / claimGiftAccess use copy values only; the user id is the intended trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, giftMode, giftState])

  const redirectTo = () => {
    const params = new URLSearchParams()
    const plan = searchParams.get('plan')
    if (plan) params.set('plan', plan)
    if (giftMode) params.set('gift', giftCode)
    const query = params.toString()
    return `${window.location.origin}/activate-account${query ? `?${query}` : ''}`
  }

  const submit = async () => {
    if (busy) return
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail.includes('@') || password.length < 8) {
      setError(copy.passwordHint)
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (giftMode) {
        if (giftState !== 'valid' || !gift) {
          setError(giftError || giftErrorText('gift_unavailable', language))
          return
        }
        if (gift.targetEmail && gift.targetEmail.toLowerCase() !== cleanEmail) {
          setError(giftErrorText('email_mismatch', language))
          return
        }
        // Re-validate the code immediately before creating the account; the
        // redemption RPC still performs the final atomic check.
        try {
          const fresh = await validateGiftCode(giftCode)
          setGift(fresh)
          if (fresh.targetEmail && fresh.targetEmail.toLowerCase() !== cleanEmail) {
            setError(giftErrorText('email_mismatch', language))
            return
          }
        } catch (caught) {
          const code = caught instanceof GiftApiError ? caught.code : 'gift_unavailable'
          setGiftState('invalid')
          setGiftError(giftErrorText(code, language))
          setError(giftErrorText(code, language))
          return
        }
        if (mode === 'create') {
          const next = await signUp(cleanEmail, password, redirectTo())
          if (next?.user.id) {
            claimAttemptedFor.current = next.user.id
            await claimGiftAccess()
          }
          else setMessage(copy.giftConfirmEmail)
        } else {
          const signed = await signIn(cleanEmail, password)
          claimAttemptedFor.current = signed.user.id
          await claimGiftAccess()
        }
        return
      }
      if (mode === 'create') {
        const next = await signUp(cleanEmail, password, redirectTo())
        if (next?.user.id) {
          await applyClaim()
        } else {
          setMessage(copy.confirmEmail)
        }
      } else {
        await signIn(cleanEmail, password)
        await applyClaim()
      }
    } catch (caught) {
      setError(mode === 'signin' ? copy.signInGenericError : caught instanceof Error && caught.message ? caught.message : copy.genericError)
    } finally {
      setBusy(false)
    }
  }

  const sendLink = async () => {
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail.includes('@')) {
      setError(copy.passwordHint)
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await sendMagicLink(cleanEmail, redirectTo())
      setMessage(copy.magicSent)
    } catch {
      setError(copy.genericError)
    } finally {
      setBusy(false)
    }
  }

  const dir = language === 'ar' ? 'rtl' : 'ltr'
  const inputClass =
    'mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink outline-none focus:border-turf-400/60 disabled:opacity-50 disabled:text-ink-muted'
  const eyebrow = giftMode ? copy.giftEyebrow : copy.eyebrow
  const title = giftMode ? copy.giftTitle : copy.title
  const description = giftMode ? copy.giftDescription : copy.description
  const giftFormAllowed = !giftMode || giftState === 'valid'
  const giftExpiryLabel = gift?.linkExpiresAt
    ? new Date(gift.linkExpiresAt).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    : ''

  return (
    <div dir={dir} className="min-h-dvh bg-canvas text-ink" data-activate-account-page="" data-activate-gift-mode={giftMode ? 'true' : undefined}>
      <div className="mx-auto flex min-h-dvh w-full max-w-[640px] flex-col justify-center px-5 py-10 sm:px-8">
        <Link to="/" className="mb-5 inline-flex items-center gap-2.5 self-start rounded-lg">
          <BrandMark className="h-9 w-9 shrink-0" />
          <span className="text-[12px] font-bold tracking-[0.2em] text-ink">
            TACTICAL <span className="text-turf-300">GENIUS</span>
          </span>
        </Link>

        <div className="rounded-2xl border border-line bg-surface/60 p-5 sm:p-7">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-turf-300">
            {eyebrow}
          </p>
          <h1 className="mt-2 text-[1.65rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2rem]">
            {title}
          </h1>
          <p className="mt-2 text-[12.5px] leading-6 text-ink-muted">{description}</p>

          {giftMode && giftState === 'checking' ? (
            <p role="status" className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-canvas/40 px-3 py-3 text-[12px] text-ink-muted" data-gift-checking="">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {copy.giftChecking}
            </p>
          ) : null}

          {giftMode && giftState === 'valid' && gift ? (
            <div className="mt-4 rounded-xl border border-turf-400/25 bg-turf-400/[0.05] p-3.5" data-gift-valid="">
              <p className="flex items-center gap-2 text-[12.5px] font-semibold text-turf-100">
                <Gift className="size-4 shrink-0" aria-hidden="true" />
                {copy.giftValidFor}
                <span className="text-ink-muted">· {giftDurationText(gift.durationDays, copy)}</span>
              </p>
              <dl className="mt-2 grid gap-1 text-[10.5px] leading-4 text-ink-muted">
                {gift.targetEmail ? (
                  <div className="flex flex-wrap gap-1.5">
                    <dt className="font-semibold text-ink-subtle">{copy.giftLockedEmail}:</dt>
                    <dd><bdi>{gift.targetEmail}</bdi></dd>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-1.5">
                  <dt className="font-semibold text-ink-subtle">{copy.giftLinkExpires}:</dt>
                  <dd>{giftExpiryLabel}</dd>
                </div>
              </dl>
              {gift.singleSession ? <p className="mt-2 text-[10px] leading-4 text-ink-subtle">{copy.giftSingleSession}</p> : null}
            </div>
          ) : null}

          {giftMode && giftState === 'invalid' && !giftClaimed ? (
            <div role="alert" className="mt-4 rounded-xl border border-gold-300/30 bg-gold-300/[0.05] p-3.5" data-gift-invalid="">
              <p className="text-[12px] font-semibold text-gold-100">{copy.giftInvalidTitle}</p>
              <p className="mt-1 text-[11px] leading-5 text-ink-muted">{giftError || error}</p>
              <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">{copy.giftSignInHint}</p>
            </div>
          ) : null}

          {session?.user.id ? (
            <div className="mt-5 rounded-xl border border-turf-400/25 bg-turf-400/[0.05] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
                {copy.nameLabel}
              </p>
              <p className="mt-1 truncate text-[13px] text-ink"><bdi>{session.user.email ?? session.user.id}</bdi></p>
              {giftMode ? (
                !giftClaimed && giftState === 'valid' ? (
                  <button
                    type="button"
                    disabled={giftClaiming || busy}
                    onClick={() => void claimGiftAccess()}
                    className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-turf-400/35 bg-turf-400/10 px-3 text-[12px] font-semibold text-turf-100 disabled:opacity-50"
                    data-gift-claim=""
                  >
                    {giftClaiming ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
                    {giftClaiming ? copy.giftClaiming : copy.giftClaimAction}
                  </button>
                ) : null
              ) : claim?.claimed ? (
                <p role="status" className="mt-3 flex items-start gap-2 text-[12px] leading-5 text-turf-100">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {copy.claimed}
                </p>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void applyClaim()}
                  className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-turf-400/35 bg-turf-400/10 px-3 text-[12px] font-semibold text-turf-100 disabled:opacity-50"
                >
                  {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
                  {copy.signInSubmit}
                </button>
              )}
            </div>
          ) : giftFormAllowed ? (
            <>
              <form
                className="mt-5 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void submit()
                }}
              >
                <label className="block text-[12px] font-semibold text-ink-muted">
                  {giftMode ? copy.giftEmailLabel : copy.email}
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    readOnly={Boolean(giftMode && gift?.targetEmail)}
                    onChange={(event) => setEmail(event.currentTarget.value)}
                    className={inputClass}
                    data-activate-email=""
                  />
                </label>
                <label className="block text-[12px] font-semibold text-ink-muted">
                  {copy.password}
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(event) => setPassword(event.currentTarget.value)}
                    className={inputClass}
                    data-activate-password=""
                  />
                </label>
                <p className="text-[10.5px] text-ink-subtle">{copy.passwordHint}</p>
                <button
                  type="submit"
                  disabled={busy || (giftMode && (giftState !== 'valid' || giftClaiming))}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-turf-400 px-4 text-[12.5px] font-bold text-canvas transition-colors hover:bg-turf-300 disabled:opacity-50"
                  data-activate-submit=""
                >
                  {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
                  {busy ? copy.working : giftMode
                    ? mode === 'create' ? copy.giftCreate : copy.giftSignIn
                    : mode === 'create' ? copy.create : copy.signInSubmit}
                </button>
              </form>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode((current) => (current === 'create' ? 'signin' : 'create'))
                    setError('')
                  }}
                  className="text-[11px] font-semibold text-turf-200 underline decoration-line underline-offset-2"
                  data-activate-mode-toggle=""
                >
                  {mode === 'create' ? copy.signIn : copy.createMode}
                </button>
                {giftMode ? null : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void sendLink()}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted underline decoration-line underline-offset-2 hover:text-ink disabled:opacity-50"
                    data-activate-magic-link=""
                  >
                    <Mail className="size-3.5" aria-hidden="true" />
                    {copy.magic}
                  </button>
                )}
              </div>
            </>
          ) : null}

          {message ? (
            <p role="status" aria-live="polite" className="mt-4 rounded-lg border border-turf-400/25 bg-turf-400/[0.06] px-3 py-2.5 text-[11.5px] leading-5 text-turf-100">
              {message}
            </p>
          ) : null}
          {error && !(giftMode && giftState === 'invalid' && !giftClaimed) ? (
            <p role="alert" className="mt-3 rounded-lg border border-gold-300/30 bg-gold-300/[0.05] px-3 py-2.5 text-[11.5px] leading-5 text-gold-100">
              {error}
            </p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line/70 pt-4">
            <Link to="/studio" className="text-[11.5px] font-semibold text-turf-200 underline decoration-line underline-offset-2">
              {copy.studio}
            </Link>
            <Link to="/workspace" className="text-[11.5px] font-semibold text-ink-muted underline decoration-line underline-offset-2 hover:text-ink">
              {copy.account}
            </Link>
          </div>
          <p className="mt-3 flex items-start gap-2 text-[10.5px] leading-5 text-ink-subtle">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {copy.privacy}
          </p>
        </div>
      </div>
    </div>
  )
}
