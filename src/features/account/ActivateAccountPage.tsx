import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, KeyRound, LoaderCircle, Mail, ShieldCheck } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { checkCapabilities } from '@/services/auth/capabilities'
import {
  claimPendingEntitlement,
  completeInvitationSignIn,
  readCloudSession,
  sendMagicLink,
  signIn,
  signUp,
  subscribeCloudSession,
} from '@/services/cloud/client'
import type { PendingEntitlementClaim } from '@/services/cloud/client'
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
  },
} as const

export function ActivateAccountPage() {
  const { language } = useLanguage()
  const copy = COPY[language]
  const [searchParams] = useSearchParams()
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, readCloudSession)
  const [mode, setMode] = useState<'create' | 'signin'>('create')
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [claim, setClaim] = useState<PendingEntitlementClaim | null>(null)
  const claimAttemptedFor = useRef<string | null>(null)
  const checkingEmailLink = useRef(false)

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
  useEffect(() => {
    const userId = session?.user.id
    if (!userId || claimAttemptedFor.current === userId) return
    claimAttemptedFor.current = userId
    void applyClaim()
    // applyClaim uses copy values only; the user id is the intended trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id])

  const redirectTo = () => {
    const plan = searchParams.get('plan')
    return `${window.location.origin}/activate-account${plan ? `?plan=${encodeURIComponent(plan)}` : ''}`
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
    'mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink outline-none focus:border-turf-400/60 disabled:opacity-50'

  return (
    <div dir={dir} className="min-h-dvh bg-canvas text-ink" data-activate-account-page="">
      <div className="mx-auto flex min-h-dvh w-full max-w-[640px] flex-col justify-center px-5 py-10 sm:px-8">
        <Link to="/" className="mb-5 inline-flex items-center gap-2.5 self-start rounded-lg">
          <BrandMark className="h-9 w-9 shrink-0" />
          <span className="text-[12px] font-bold tracking-[0.2em] text-ink">
            TACTICAL <span className="text-turf-300">GENIUS</span>
          </span>
        </Link>

        <div className="rounded-2xl border border-line bg-surface/60 p-5 sm:p-7">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-turf-300">
            {copy.eyebrow}
          </p>
          <h1 className="mt-2 text-[1.65rem] font-semibold tracking-[-0.035em] text-ink sm:text-[2rem]">
            {copy.title}
          </h1>
          <p className="mt-2 text-[12.5px] leading-6 text-ink-muted">{copy.description}</p>

          {session?.user.id ? (
            <div className="mt-5 rounded-xl border border-turf-400/25 bg-turf-400/[0.05] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
                {copy.nameLabel}
              </p>
              <p className="mt-1 truncate text-[13px] text-ink"><bdi>{session.user.email ?? session.user.id}</bdi></p>
              {claim?.claimed ? (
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
          ) : (
            <>
              <form
                className="mt-5 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void submit()
                }}
              >
                <label className="block text-[12px] font-semibold text-ink-muted">
                  {copy.email}
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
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
                  disabled={busy}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-turf-400 px-4 text-[12.5px] font-bold text-canvas transition-colors hover:bg-turf-300 disabled:opacity-50"
                  data-activate-submit=""
                >
                  {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
                  {busy ? copy.working : mode === 'create' ? copy.create : copy.signInSubmit}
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
              </div>
            </>
          )}

          {message ? (
            <p role="status" aria-live="polite" className="mt-4 rounded-lg border border-turf-400/25 bg-turf-400/[0.06] px-3 py-2.5 text-[11.5px] leading-5 text-turf-100">
              {message}
            </p>
          ) : null}
          {error ? (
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
