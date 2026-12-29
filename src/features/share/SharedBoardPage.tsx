import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { DEFAULT_DISPLAY_QUALITY } from '@/config/studio'
import { MATCH_FORMATS, compileSimulationTimeline, sampleCompiledTimeline, timelineDurationSeconds } from '@/domain'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { StudioCanvas } from './StudioCanvasLazy'
import { applyLivePose, createLiveSimulationState } from '@/features/studio/simulation/liveSimulation'
import type { LiveSimulationState } from '@/features/studio/simulation/liveSimulation'
import { fetchSharedBoard } from '@/services/share/shareLinks'
import type { SharedBoardPayload } from '@/services/share/sharePayload'
import { ShareLinkError } from '@/services/share/shareLinks'
import { setLanguage, useLanguage } from '@/services/localization'
import { PlayerBriefView } from '@/features/matchweek/PlayerBriefView'
import { MobileMatchDayBrief } from './MobileMatchDayBrief'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; payload: SharedBoardPayload }
  | { status: 'error'; message: string; notFound: boolean }

const COPY = {
  en: {
    loading: 'Loading shared board…',
    eyebrow: 'Read-only shared board',
    play: 'Play animation',
    pause: 'Pause animation',
    restart: 'Replay',
    static: 'Static board · no keyframes',
    frames: 'keyframes',
    notes: 'Coaching notes',
    noNotes: 'No coaching notes were added to this link.',
    notFound: 'This share link is invalid or has expired.',
    expired: 'This share link has expired.',
    configError: 'Share links are not configured on the server yet. Please contact support.',
    dbError: 'The shared board could not be loaded right now. Please try again in a moment.',
    error: 'The shared board is unavailable right now.',
    retry: 'Try again',
    back: 'Back to Tactical Genius',
    create: 'Create your own board',
    orbitHint: 'Drag to orbit · Scroll or pinch to zoom · Right-drag to pan',
    sharedBy: 'Shared from Tactical Genius',
    language: 'العربية',
  },
  ar: {
    loading: 'جارٍ تحميل اللوحة المشتركة…',
    eyebrow: 'لوحة مشتركة للقراءة فقط',
    play: 'تشغيل الحركة',
    pause: 'إيقاف الحركة مؤقتاً',
    restart: 'إعادة التشغيل',
    static: 'لوحة ثابتة · لا توجد إطارات مفتاحية',
    frames: 'إطارات مفتاحية',
    notes: 'الملاحظات التدريبية',
    noNotes: 'لم تُضف ملاحظات تدريبية إلى هذا الرابط.',
    notFound: 'رابط المشاركة هذا غير صالح أو انتهت صلاحيته.',
    expired: 'انتهت صلاحية رابط المشاركة هذا.',
    configError: 'لم تتم تهيئة روابط المشاركة على الخادم بعد. يُرجى التواصل مع الدعم.',
    dbError: 'تعذّر تحميل اللوحة المشتركة الآن. يُرجى المحاولة مرة أخرى بعد قليل.',
    error: 'اللوحة المشتركة غير متاحة الآن.',
    retry: 'إعادة المحاولة',
    back: 'العودة إلى Tactical Genius',
    create: 'أنشئ لوحتك الخاصة',
    orbitHint: 'اسحب للتدوير · مرّر أو قرّب بإصبعين للتكبير · اسحب بالزر الأيمن للتحريك',
    sharedBy: 'مشاركة من Tactical Genius',
    language: 'English',
  },
} as const

function pitchOnlyFormatName(payload: SharedBoardPayload, language: 'en' | 'ar'): string {
  if (language === 'ar') return payload.format === '5-a-side' ? 'خماسي' : payload.format === '7-a-side' ? 'سباعي' : 'أحد عشر'
  return MATCH_FORMATS[payload.format].name
}

export function SharedBoardPage() {
  const params = useParams<{ id?: string; shareId?: string }>()
  const id = params.id ?? params.shareId
  const { language } = useLanguage()
  const copy = COPY[language]
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) {
      setState({ status: 'error', message: copy.notFound, notFound: true })
      return
    }
    const controller = new AbortController()
    setState({ status: 'loading' })
    void fetchSharedBoard(id, controller.signal).then(
      (payload) => { if (!controller.signal.aborted) setState({ status: 'ready', payload }) },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof DOMException && error.name === 'AbortError') return
        // Map each server error code to its own message so a config/database
        // failure is never swallowed into the generic "invalid or expired".
        let notFound = false
        let message: string = COPY[language].error
        if (error instanceof ShareLinkError) {
          if (error.code === 'not_found') { notFound = true; message = COPY[language].notFound }
          else if (error.code === 'expired') message = COPY[language].expired
          else if (error.code === 'missing_config') message = COPY[language].configError
          else if (error.code === 'db_error') message = COPY[language].dbError
          else message = error.message || COPY[language].error
        } else if (error instanceof Error && error.message) {
          message = error.message
        }
        setState({ status: 'error', message, notFound })
      },
    )
    return () => controller.abort()
    // `attempt` intentionally re-runs the request from the retry button.
  }, [id, attempt, language])

  useDocumentTitle(state.status === 'ready' ? state.payload.title : language === 'ar' ? 'لوحة مشتركة' : 'Shared board')
  const toggleLanguage = () => setLanguage(language === 'en' ? 'ar' : 'en')
  const dir = language === 'ar' ? 'rtl' : 'ltr'

  return (
    <div dir={dir} data-shared-board-page="" className="min-h-dvh bg-[radial-gradient(ellipse_at_top,#10271c_0%,#07100c_48%,#050a08_100%)] text-ink print:min-h-0 print:bg-white">
      <header className="mx-auto flex w-full max-w-[1180px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8 print:hidden">
        <Link to="/" className="inline-flex items-center gap-2.5 rounded-lg" aria-label={copy.back}>
          <BrandMark className="h-8 w-8" />
          <span className="text-[12px] font-bold tracking-[0.2em] text-ink">TACTICAL <span className="text-turf-300">GENIUS</span></span>
        </Link>
        <div className="flex items-center gap-2">
          <Badge tone="turf" size="sm">{copy.eyebrow}</Badge>
          <button type="button" onClick={toggleLanguage} className="rounded-lg border border-line bg-surface/60 px-2.5 py-1.5 text-[11px] font-semibold text-ink-muted hover:text-ink">
            {copy.language}
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1180px] px-4 pb-8 sm:px-6 lg:px-8 print:max-w-none print:p-0">
        {state.status === 'loading' ? (
          <div role="status" className="grid min-h-[52vh] place-items-center rounded-3xl border border-line/70 bg-surface/40">
            <span className="flex flex-col items-center gap-3 text-[12px] text-ink-muted">
              <span className="size-8 animate-spin rounded-full border-2 border-turf-400/25 border-t-turf-300" aria-hidden="true" />
              {copy.loading}
            </span>
          </div>
        ) : state.status === 'error' ? (
          <section role="alert" className="mx-auto grid min-h-[46vh] max-w-xl place-items-center rounded-3xl border border-line/70 bg-surface/45 p-6 text-center">
            <div>
              <p className="text-[15px] font-semibold text-ink">{state.message}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {!state.notFound ? <Button onClick={() => setAttempt((value) => value + 1)}><RotateCcw className="size-4" aria-hidden="true" />{copy.retry}</Button> : null}
                <Link to="/" className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-3.5 text-[12px] font-semibold text-ink-muted hover:text-ink">{copy.back}</Link>
              </div>
            </div>
          </section>
        ) : (
          <ReadyShare payload={state.payload} />
        )}
      </main>

      <footer className="border-t border-line/60 px-4 py-5 text-center text-[11px] text-ink-subtle print:hidden">
        <span>{copy.sharedBy}</span>
        <span className="mx-2 text-ink-subtle/50" aria-hidden="true">·</span>
        <Link to="/" className="font-semibold text-turf-200 hover:text-turf-100">{copy.create}</Link>
      </footer>
    </div>
  )
}

function ReadyShare({ payload }: { payload: SharedBoardPayload }) {
  if (payload.playerBrief) {
    const shareUrl = typeof window !== 'undefined' ? window.location.href.split('#')[0] : null
    return <div className="mx-auto max-w-3xl py-2">
      <MobileMatchDayBrief payload={payload} />
      <PlayerBriefView brief={payload.playerBrief} branding={payload.playerBrief.branding} shareUrl={shareUrl} />
    </div>
  }
  const mobileBrief = typeof window === 'undefined'
    ? false
    : window.location.pathname.startsWith('/brief/')
      || window.matchMedia('(max-width: 767px)').matches
      || new URLSearchParams(window.location.search).has('player')
  if (mobileBrief) {
    return <div className="py-2"><MobileMatchDayBrief payload={payload} /></div>
  }
  return <ReadyBoardShare payload={payload} />
}

function ReadyBoardShare({ payload }: { payload: SharedBoardPayload }) {
  const { language } = useLanguage()
  const copy = COPY[language]
  const workspace = payload.workspace
  const frames = workspace.simulation?.frames ?? []
  const homeSquad = payload.squads.find((squad) => squad.id === workspace.home.squadId) ?? null
  const awaySquad = payload.squads.find((squad) => squad.id === workspace.away.squadId) ?? null
  const compiled = useMemo(
    () => frames.length ? compileSimulationTimeline(frames, workspace, workspace.pitch.dimensions) : null,
    [frames, workspace],
  )
  const live = useRef<LiveSimulationState>(createLiveSimulationState())
  const timeRef = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [frameIndex, setFrameIndex] = useState(0)
  const [hasPlayed, setHasPlayed] = useState(false)

  const publishAt = (seconds: number) => {
    if (!compiled) {
      applyLivePose(live.current, false, null, null)
      return
    }
    const sample = sampleCompiledTimeline(compiled, seconds)
    applyLivePose(live.current, true, sample?.pose ?? null, compiled.dimensions)
  }

  useEffect(() => {
    timeRef.current = 0
    setFrameIndex(0)
    setPlaying(false)
    publishAt(0)
    // The compiled timeline changes only when the loaded snapshot changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled])

  useEffect(() => {
    if (!compiled) return
    publishAt(timeRef.current)
    if (!playing) return
    let raf = 0
    let last: number | null = null
    const tick = (now: number) => {
      const delta = last === null ? 0 : Math.min(0.25, Math.max(0, (now - last) / 1000))
      last = now
      const next = timeRef.current + delta
      if (next >= compiled.totalDurationSeconds) {
        timeRef.current = compiled.totalDurationSeconds
        publishAt(timeRef.current)
        const sample = sampleCompiledTimeline(compiled, timeRef.current)
        if (sample) setFrameIndex(sample.frameIndex)
        setPlaying(false)
        return
      }
      timeRef.current = next
      publishAt(next)
      const sample = sampleCompiledTimeline(compiled, next)
      if (sample) setFrameIndex((current) => sample.frameIndex === current ? current : sample.frameIndex)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // publishAt reads the memoized compiled timeline and stable refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, compiled])

  const togglePlayback = () => {
    if (!compiled) return
    if (playing) { setPlaying(false); return }
    if (timeRef.current >= compiled.totalDurationSeconds - 0.001) {
      timeRef.current = 0
      setFrameIndex(0)
      publishAt(0)
    }
    setHasPlayed(true)
    setPlaying(true)
  }

  const replay = () => {
    if (!compiled) return
    timeRef.current = 0
    setFrameIndex(0)
    publishAt(0)
    setHasPlayed(true)
    setPlaying(true)
  }

  const totalDuration = timelineDurationSeconds(frames)
  const hiddenDrawings = frames[frameIndex]?.hiddenDrawings ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-turf-300">{copy.eyebrow}</p>
          <h1 className="mt-1 break-words text-[22px] font-bold tracking-[-0.03em] text-ink sm:text-[28px]"><bdi>{payload.title}</bdi></h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-subtle">
            <Badge size="sm" tone="neutral">{pitchOnlyFormatName(payload, language)}</Badge>
            <span>{new Date(payload.createdAt).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
          </div>
        </div>
        {frames.length > 0 ? (
          <span className="rounded-lg border border-line bg-surface/50 px-3 py-1.5 font-mono text-[10px] text-ink-muted">
            {frames.length} {copy.frames} · {totalDuration.toFixed(1)}s
          </span>
        ) : <span className="text-[10.5px] text-ink-subtle">{copy.static}</span>}
      </div>

      <section aria-label={copy.eyebrow} className="overflow-hidden rounded-2xl border border-line bg-[#07100c] shadow-panel">
        <div className="relative h-[clamp(360px,58vh,640px)] w-full">
          <StudioCanvas
            format={payload.format}
            pitch={workspace.pitch}
            preset="broadcast"
            resetNonce={0}
            quality={DEFAULT_DISPLAY_QUALITY}
            homeTeam={workspace.home}
            awayTeam={workspace.away}
            homeSquad={homeSquad}
            awaySquad={awaySquad}
            labelMode={workspace.display.playerLabelMode}
            selectedSlot={null}
            onSelectSlot={() => undefined}
            onMoveSlot={() => undefined}
            onClearSlotSelection={() => undefined}
            ball={workspace.ball ?? null}
            equipmentOverride={workspace.equipment}
            hiddenDrawingIds={hiddenDrawings}
            drawingsOverride={workspace.drawings}
            tacticalLayersOverride={workspace.tacticalLayers ?? []}
            locked
            drawingsInteractive={false}
            liveSimulation={live}
          />
          <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 rounded-lg border border-white/10 bg-canvas/70 px-2.5 py-1.5 text-[10px] font-medium text-ink-muted backdrop-blur-sm sm:block">
            {copy.orbitHint}
          </p>
        </div>
        {frames.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 bg-surface/55 px-3.5 py-3">
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={togglePlayback} data-share-playback-toggle="" aria-pressed={playing}>
                {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
                {playing ? copy.pause : hasPlayed ? copy.restart : copy.play}
              </Button>
              <Button size="sm" variant="secondary" onClick={replay} data-share-replay=""><RotateCcw className="size-3.5" aria-hidden="true" />{copy.restart}</Button>
            </div>
            <div className="flex min-w-[160px] flex-1 items-center gap-2 sm:max-w-sm">
              <span className="font-mono text-[10px] text-ink-subtle">{timeRef.current.toFixed(1)}s</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas/80">
                <div className="h-full rounded-full bg-turf-400 transition-[width] duration-100" style={{ width: `${totalDuration > 0 ? Math.min(100, (timeRef.current / totalDuration) * 100) : 0}%` }} />
              </div>
              <span className="font-mono text-[10px] text-ink-subtle">{totalDuration.toFixed(1)}s</span>
            </div>
          </div>
        ) : null}
      </section>

      {(payload.notes || payload.description) ? (
        <section className="rounded-2xl border border-line/80 bg-surface/50 p-4 sm:p-5">
          <h2 className="text-[13px] font-semibold text-ink">{copy.notes}</h2>
          {payload.notes ? <p className="mt-2 whitespace-pre-line text-[12.5px] leading-6 text-ink-muted"><bdi>{payload.notes}</bdi></p> : null}
          {payload.description ? <p className="mt-2 whitespace-pre-line text-[11.5px] leading-5 text-ink-subtle"><bdi>{payload.description}</bdi></p> : null}
        </section>
      ) : (
        <p className="rounded-2xl border border-line/70 bg-surface/35 px-4 py-3 text-[11px] text-ink-subtle">{copy.noNotes}</p>
      )}
    </div>
  )
}
