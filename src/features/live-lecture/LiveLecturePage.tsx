import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowUpRight, Copy, ExternalLink, LogOut, Maximize2, Mic, MicOff, Minimize2, Radio, SlidersHorizontal, Square } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { readCloudSession } from '@/services/cloud/client'
import { getCloudConfig } from '@/services/cloud/config'
import { useLanguage } from '@/services/localization'
import { trackEvent } from '@/lib/analytics'
import { useStudioStore } from '@/store'
import { StudioPage } from '@/features/studio/StudioPage'
import {
  displayNameFromEmail,
  forgetPersistentRoomId,
  getPersistentRoomId,
  LIVE_NAME_STORAGE_KEY,
  rememberPersistentRoomId,
  roomIdFromInput,
  sanitizeDisplayName,
  validRoomId,
} from './protocol'
import { JitsiMeeting } from './JitsiMeeting'
import type { JitsiMeetingConfig, JitsiApi, JitsiEvent, JitsiEventName } from './jitsi'
import { filmstripOverwriteConfig, getOrCreateViewerId, jitsiRoomUrl, publicJitsiConfig, safeJitsiError } from './jitsi'
import type { RoomSession } from './RoomSession'
import { BroadcastVideo } from './BroadcastVideo'
import {
  TABLET_BROADCAST_FPS,
  captureCanvasBroadcast,
  detectTabletBroadcastFromBrowser,
  isAppleTouchBroadcastDevice,
  releaseScreenWakeLock,
  requestScreenWakeLock,
  selectBroadcastVideoMimeType,
} from './broadcastMedia'
import type { ScreenWakeLockSentinelLike } from './broadcastMedia'

const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-40'
const barButton = 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface-raised/50 px-2 text-[11.5px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-raised disabled:opacity-40'
const ghostButton = 'inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink'

type Status = 'connecting' | 'joined' | 'reconnecting' | 'failed' | 'ended'
type TokenResponse = {
  provider: 'jaas' | 'self-hosted' | 'public'
  domain: string
  externalApiUrl: string
  roomName: string
  token?: string
  endConferenceSupported?: boolean
  remainingToday?: number | null
  limit?: number
  unlimited?: boolean
}
type HostQuota = { remainingToday: number | null; limit: number; unlimited: boolean }
type MeetingRequestResult = { config: JitsiMeetingConfig } & Partial<HostQuota>
type WebkitFullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => void }
type WebkitFullscreenDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }
type LockableOrientation = { lock?: (orientation: 'landscape') => Promise<void>; unlock?: () => void }

/** Best-effort landscape lock for mobile browsers; desktop browsers reject it silently. */
function lockLandscape() {
  try {
    const result = (window.screen?.orientation as LockableOrientation | undefined)?.lock?.('landscape')
    if (result && typeof result.catch === 'function') void result.catch(() => { /* Unsupported by this browser. */ })
  } catch { /* Unsupported browser: the CSS-fixed overlay still fills the viewport. */ }
}

function unlockLandscape() {
  try { (window.screen?.orientation as LockableOrientation | undefined)?.unlock?.() } catch { /* Best effort only. */ }
}

function nativeFullscreenElement(): Element | null {
  const doc = document as WebkitFullscreenDocument
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null
}

function exitNativeFullscreen() {
  const doc = document as WebkitFullscreenDocument
  try {
    if (doc.fullscreenElement) {
      const result = doc.exitFullscreen()
      if (result && typeof result.catch === 'function') void result.catch(() => { /* Ignore: focus mode may use the CSS fallback. */ })
    } else if (doc.webkitFullscreenElement) {
      doc.webkitExitFullscreen?.()
    }
  } catch { /* Ignore: focus mode may be using the CSS fallback. */ }
}

/** Requests native fullscreen on the stage and leaves the CSS-fixed overlay in place on failure. */
function requestStageFullscreen(element: HTMLElement | null) {
  if (!element) return
  const target = element as WebkitFullscreenElement
  try {
    if (typeof target.requestFullscreen === 'function') {
      void target.requestFullscreen().then(() => lockLandscape()).catch(() => { /* CSS-fixed fallback stays active. */ })
    } else if (typeof target.webkitRequestFullscreen === 'function') {
      target.webkitRequestFullscreen()
      lockLandscape()
    }
  } catch { /* CSS-fixed fallback stays active. */ }
}

function inviteLinkFor(roomId: string): string {
  return `${window.location.origin}/live-lecture?live=${encodeURIComponent(roomId)}`
}

const DEFAULT_LIVE_LECTURE_LIMIT = 2
const LIVE_LECTURE_DAILY_LIMIT_KEY = 'Live Lecture daily limit reached (2 new lectures per 24 hours). You can still rejoin an existing room, or start a new lecture after 24 hours.'
const LIVE_LECTURE_ACTIVE_ROOM_KEY = 'You already have an active live lecture. Rejoin your existing room instead.'
const LIVE_LECTURE_ACTIVE_ROOM_REOPENED_KEY = 'You already have an active live lecture. Reopened your existing room.'

/** Server-side room policy rejection mapped to a localized UI error key. */
class LiveLectureRequestError extends Error {
  readonly code: string
  readonly activeRoomId?: string
  constructor(code: string, activeRoomId?: string) {
    super(code)
    this.name = 'LiveLectureRequestError'
    this.code = code
    this.activeRoomId = activeRoomId
  }
}

function liveLectureErrorMessage(reason: unknown): string {
  if (reason instanceof LiveLectureRequestError) {
    switch (reason.code) {
      case 'live_lecture_daily_limit_reached': return LIVE_LECTURE_DAILY_LIMIT_KEY
      case 'live_lecture_active_room_exists': return LIVE_LECTURE_ACTIVE_ROOM_KEY
      case 'live_lecture_store_unavailable': return 'Live Lecture is temporarily unavailable. Please try again.'
      case 'live_lecture_not_configured': return 'Live service is not configured for this deployment.'
      case 'host_auth_required': return 'Sign in with the account that created this room.'
      case 'host_auth_unavailable': return 'Live Lecture sign-in could not be verified. Please try again.'
      case 'jitsi_not_configured': return 'Jitsi is not configured for this deployment.'
      default: return 'Could not authorize the Jitsi meeting.'
    }
  }
  if (reason instanceof Error && reason.message) return reason.message
  return 'Could not authorize the Jitsi meeting.'
}

function readHostQuota(body: { remainingToday?: unknown; limit?: unknown; unlimited?: unknown }): HostQuota | null {
  const unlimited = body.unlimited === true
  const remainingToday = typeof body.remainingToday === 'number' ? body.remainingToday : null
  const limit = typeof body.limit === 'number' ? body.limit : DEFAULT_LIVE_LECTURE_LIMIT
  if (!unlimited && remainingToday === null) return null
  return { remainingToday, limit, unlimited }
}

async function requestMeeting(
  roomId: string,
  role: 'host' | 'viewer',
  displayName: string,
  language: 'en' | 'ar',
  signal: AbortSignal,
  viewerId?: string,
): Promise<MeetingRequestResult> {
  const session = role === 'host' ? readCloudSession() : null
  let response: Response
  try {
    response = await fetch('/api/jitsi-token', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', ...(session?.access_token ? { authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ roomId, role, displayName, language, ...(role === 'viewer' && viewerId ? { viewerId } : {}) }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch (error) {
    if (signal.aborted) throw error
    if (import.meta.env.DEV) return { config: publicJitsiConfig(roomId) }
    throw new Error('Could not authorize the Jitsi meeting.')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: unknown; activeRoomId?: unknown }
    if (body.error === 'jitsi_not_configured') return { config: publicJitsiConfig(roomId) }
    throw new LiveLectureRequestError(
      typeof body.error === 'string' ? body.error : 'request_failed',
      typeof body.activeRoomId === 'string' ? body.activeRoomId : undefined,
    )
  }
  let result: TokenResponse
  try {
    result = await response.json() as TokenResponse
  } catch {
    if (import.meta.env.DEV) return { config: publicJitsiConfig(roomId) }
    throw new Error('Could not authorize the Jitsi meeting.')
  }
  const quota = readHostQuota(result) ?? undefined
  if (result.provider === 'public') {
    if (!result.domain || !result.externalApiUrl || !result.roomName) throw new Error('Jitsi returned invalid meeting configuration.')
    return { config: { provider: 'public', domain: result.domain, externalApiUrl: result.externalApiUrl, roomName: result.roomName, publicMode: true, endConferenceSupported: false }, ...(quota ? quota : {}) }
  }
  if (!['jaas', 'self-hosted'].includes(result.provider) || !result.domain || !result.externalApiUrl || !result.roomName || !result.token) {
    throw new Error('Jitsi returned invalid meeting configuration.')
  }
  return {
    config: {
      provider: result.provider,
      domain: result.domain,
      externalApiUrl: result.externalApiUrl,
      roomName: result.roomName,
      token: result.token,
      publicMode: false,
      endConferenceSupported: Boolean(result.endConferenceSupported),
    },
    ...(quota ? quota : {}),
  }
}

async function requestHostQuota(signal: AbortSignal, language: 'en' | 'ar'): Promise<HostQuota | null> {
  const session = readCloudSession()
  if (!session?.access_token) return null
  try {
    const response = await fetch('/api/jitsi-token', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ role: 'host', action: 'status', language }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) return null
    return readHostQuota(await response.json() as { remainingToday?: unknown; limit?: unknown; unlimited?: unknown })
  } catch {
    return null
  }
}

async function notifyHostLectureEnded(roomId: string, displayName: string, language: 'en' | 'ar'): Promise<HostQuota | null> {
  const session = readCloudSession()
  if (!session?.access_token) return null
  try {
    const response = await fetch('/api/jitsi-token', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ roomId, role: 'host', action: 'end', displayName, language }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    })
    if (!response.ok) return null
    return readHostQuota(await response.json() as { remainingToday?: unknown; limit?: unknown; unlimited?: unknown })
  } catch {
    return null
  }
}

export function LiveLecturePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { t, language } = useLanguage()
  useEffect(() => { if (location.pathname === '/live-lecture') document.title = `${t('Live Lecture')} — Tactical Genius` }, [location.pathname, t])
  const initialSession = readCloudSession()
  const initialRoom = new URLSearchParams(location.search).get('live') ?? ''
  const initiallyStoredName = (() => { try { return sessionStorage.getItem(LIVE_NAME_STORAGE_KEY) ?? '' } catch { return '' } })()
  const initialName = initiallyStoredName || displayNameFromEmail(initialSession?.user.email)
  const initialHost = validRoomId(initialRoom) && initialSession?.user.id === initialRoom.split('.')[0]
  const initialJoined = validRoomId(initialRoom) && (initialHost || Boolean(initialName))
  const [room, setRoom] = useState(initialRoom)
  const [roomCode, setRoomCode] = useState('')
  const [name, setName] = useState(initialName)
  const [host, setHost] = useState(initialHost)
  const [joined, setJoined] = useState(initialJoined)
  const [studioVisible, setStudioVisible] = useState(true)
  const [config, setConfig] = useState<JitsiMeetingConfig | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [error, setError] = useState('')
  const [participants, setParticipants] = useState(new Map<string, { name: string; microphoneMuted?: boolean; cameraMuted?: boolean; handRaised?: boolean }>())
  const [api, setApi] = useState<JitsiApi | null>(null)
  const [participantCount, setParticipantCount] = useState(1)
  const [endSupported, setEndSupported] = useState(false)
  const [meetingAttempt, setMeetingAttempt] = useState(0)
  const [focusMode, setFocusMode] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [quota, setQuota] = useState<HostQuota | null>(null)
  const isTablet = useMemo(() => detectTabletBroadcastFromBrowser(), [])
  const [isLandscape, setIsLandscape] = useState(() => typeof window !== 'undefined' && window.innerWidth > window.innerHeight)
  const [broadcastBusy, setBroadcastBusy] = useState(false)
  const [broadcasting, setBroadcasting] = useState(false)
  const [broadcastStream, setBroadcastStream] = useState<MediaStream | null>(null)
  const [broadcastMessage, setBroadcastMessage] = useState('')
  const [micMuted, setMicMuted] = useState(false)
  const [broadcastLinkState, setBroadcastLinkState] = useState<'connecting' | 'live' | 'offline' | 'ended'>('connecting')
  const [remoteBroadcast, setRemoteBroadcast] = useState<MediaStream | null>(null)
  const abort = useRef<AbortController | null>(null)
  const trackedLectureStart = useRef<string | null>(null)
  const lifecycle = useRef(0)
  const leavingRef = useRef(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const apiRef = useRef<JitsiApi | null>(null)
  const broadcastStreamRef = useRef<MediaStream | null>(null)
  const broadcastSessionRef = useRef<RoomSession | null>(null)
  const remoteStreamsRef = useRef(new Map<string, MediaStream>())
  const screenShareCountRef = useRef(0)
  const localScreenShareRef = useRef(false)
  const filmstripHiddenRef = useRef(false)
  const lectureRoute = location.pathname === '/live-lecture'
  const validRoom = validRoomId(room)
  const focusScreen = focusMode && lectureRoute && joined
  const signedIn = Boolean(readCloudSession())
  const compactTabletBroadcast = isTablet && broadcasting && isLandscape

  useEffect(() => () => { abort.current?.abort(); lifecycle.current += 1 }, [])

  // The live board backup belongs to the lecture session, not to individual
  // Jitsi reconnects. Rejoining therefore keeps the coach's live edits.
  const hosting = host && joined && validRoom
  useEffect(() => {
    if (!hosting) return
    useStudioStore.getState().beginLiveLecture()
    return () => { useStudioStore.getState().endLiveLecture() }
  }, [hosting, room])

  // Landscape detection for the compact tablet broadcast layout.
  useEffect(() => {
    if (!isTablet) return
    const update = () => setIsLandscape(window.innerWidth > window.innerHeight)
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [isTablet])

  // Tablet media transport. Desktop/laptop hosts never enter this path; their
  // Jitsi toolbar screen-sharing (getDisplayMedia) stays exactly as it was.
  // Viewers listen in the background so a tablet coach can publish the canvas
  // through the existing private P2P media transport without extra DB calls.
  useEffect(() => {
    if (!joined || !validRoomId(room) || !getCloudConfig()) return
    if (host && !isTablet) return
    let active = true
    let session: RoomSession | null = null
    const remoteStreams = remoteStreamsRef.current
    let coachBroadcasting = false
    const refreshRemote = () => {
      if (!coachBroadcasting) {
        setRemoteBroadcast(null)
        return
      }
      setRemoteBroadcast([...remoteStreams.values()]
        .find((candidate) => candidate.getVideoTracks().some((track) => track.readyState === 'live')) ?? null)
    }
    // Keep the Realtime/P2P stack out of the main bundle: it is only needed
    // once a viewer joins or a tablet coach is hosting.
    void (async () => {
      try {
        const { RoomSession: RoomSessionRuntime } = await import('./RoomSession')
        if (!active) return
        const nextSession = new RoomSessionRuntime({
          room,
          host,
          name: host ? (sanitizeDisplayName(name) || 'Coach') : sanitizeDisplayName(name),
          mediaOnly: true,
          onPeople: (people) => {
            if (!active || host) return
            const coach = people.find((person) => person.role === 'host')
            coachBroadcasting = coach?.camera === true
            refreshRemote()
          },
          onStatus: (status) => { if (active && host) setBroadcastLinkState(status) },
          onError: () => { if (active && host && broadcastStreamRef.current) setBroadcastLinkState('offline') },
          onLocked: () => {},
          onBoard: () => {},
          onMute: () => { if (active) setMicMuted(true) },
          onEnd: () => {},
          onStream: (id, stream) => {
            if (!active || host) return
            if (stream) remoteStreams.set(id, stream)
            else remoteStreams.delete(id)
            refreshRemote()
          },
        })
        session = nextSession
        broadcastSessionRef.current = nextSession
        if (host) {
          const apple = isAppleTouchBroadcastDevice({
            userAgent: navigator.userAgent,
            platform: (navigator as Navigator & { platform?: string }).platform,
            maxTouchPoints: navigator.maxTouchPoints,
          })
          const mime = selectBroadcastVideoMimeType({
            apple,
            ...(typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
              ? { isTypeSupported: (value: string) => MediaRecorder.isTypeSupported(value) }
              : {}),
          })
          nextSession.setVideoMimePreference(mime)
        }
        void nextSession.start()
      } catch {
        // A blocked lazy chunk must not affect the Jitsi meeting itself.
        if (active && host) setBroadcastLinkState('offline')
      }
    })()
    return () => {
      active = false
      session?.dispose()
      if (broadcastSessionRef.current === session) broadcastSessionRef.current = null
      remoteStreams.clear()
      setRemoteBroadcast(null)
      if (host) {
        broadcastStreamRef.current = null
        setBroadcastStream(null)
        setBroadcasting(false)
        setMicMuted(false)
      }
    }
  }, [joined, room, host, isTablet, name])

  // Wake Lock keeps a tablet awake for the whole broadcast; re-acquire it after
  // the browser released it on a temporary tab switch.
  useEffect(() => {
    if (!isTablet || !broadcasting) return
    let disposed = false
    let sentinel: ScreenWakeLockSentinelLike | null = null
    const acquire = async () => {
      if (disposed || document.visibilityState !== 'visible') return
      if (sentinel && sentinel.released !== true) return
      const next = await requestScreenWakeLock()
      if (disposed) { void releaseScreenWakeLock(next); return }
      sentinel = next
    }
    const onVisibility = () => { if (document.visibilityState === 'visible') void acquire() }
    void acquire()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      void releaseScreenWakeLock(sentinel)
      sentinel = null
    }
  }, [isTablet, broadcasting])

  // Stop the pitch from scrolling/zooming the page while the touch coach draws
  // on it during a live broadcast. Desktop hosts never get this style.
  useEffect(() => {
    if (!isTablet || !broadcasting) return
    const canvas = sectionRef.current?.querySelector<HTMLCanvasElement>('[data-studio-viewport] canvas, canvas')
    if (!canvas) return
    const previous = canvas.style.touchAction
    canvas.style.touchAction = 'none'
    return () => { canvas.style.touchAction = previous }
  }, [isTablet, broadcasting, studioVisible, joined])

  useEffect(() => {
    if (host && validRoomId(room)) rememberPersistentRoomId(room.split('.')[0]!, room)
  }, [host, room])

  // Subtle remaining-lectures counter for signed-in hosts on the start card.
  useEffect(() => {
    if (!lectureRoute || joined || !signedIn) return
    const controller = new AbortController()
    void requestHostQuota(controller.signal, language).then((value) => {
      if (value && !controller.signal.aborted) setQuota(value)
    })
    return () => controller.abort()
  }, [lectureRoute, joined, signedIn, language])

  useEffect(() => {
    if (!joined || !validRoomId(room)) return
    const controller = new AbortController()
    const sequence = ++lifecycle.current
    abort.current?.abort()
    abort.current = controller
    const meetingName = host ? (sanitizeDisplayName(name) || 'Coach') : sanitizeDisplayName(name)
    const updateQuota = (value: Partial<HostQuota>) => {
      setQuota({
        remainingToday: value.remainingToday ?? null,
        limit: value.limit ?? DEFAULT_LIVE_LECTURE_LIMIT,
        unlimited: value.unlimited === true,
      })
    }
    void requestMeeting(room, host ? 'host' : 'viewer', meetingName, language, controller.signal, host ? undefined : getOrCreateViewerId())
      .then((value) => {
        if (sequence !== lifecycle.current || controller.signal.aborted) return
        setEndSupported(value.config.endConferenceSupported)
        setConfig(value.config)
        if (host && trackedLectureStart.current !== room) {
          trackedLectureStart.current = room
          trackEvent('live_lecture_started', { surface: 'live_lecture' })
        }
        if (typeof value.limit === 'number' || typeof value.remainingToday === 'number' || value.unlimited) updateQuota(value)
      })
      .catch((reason: unknown) => {
        if (sequence !== lifecycle.current || controller.signal.aborted) return
        if (host && reason instanceof LiveLectureRequestError && reason.code === 'live_lecture_active_room_exists' && typeof reason.activeRoomId === 'string' && validRoomId(reason.activeRoomId) && reason.activeRoomId !== room) {
          // Offer the already-active room instead of creating a second concurrent one.
          const activeRoom = reason.activeRoomId
          leavingRef.current = false
          try { history.replaceState(null, '', `${window.location.pathname}?live=${encodeURIComponent(activeRoom)}`) } catch { /* URL is cosmetic */ }
          rememberPersistentRoomId(activeRoom.split('.')[0]!, activeRoom)
          setRoom(activeRoom)
          setHost(true)
          setJoined(true)
          setConfig(null)
          setStatus('connecting')
          setError(LIVE_LECTURE_ACTIVE_ROOM_REOPENED_KEY)
          setMeetingAttempt((value) => value + 1)
          return
        }
        if (host && reason instanceof LiveLectureRequestError && reason.code === 'live_lecture_daily_limit_reached') {
          setQuota((previous) => ({ limit: previous?.limit ?? DEFAULT_LIVE_LECTURE_LIMIT, remainingToday: 0, unlimited: false }))
          try { history.replaceState(null, '', window.location.pathname) } catch { /* URL is cosmetic */ }
          setRoom('')
          setHost(false)
          setJoined(false)
          setConfig(null)
          setStatus('failed')
          setError(LIVE_LECTURE_DAILY_LIMIT_KEY)
          return
        }
        setError(liveLectureErrorMessage(reason))
        setStatus('failed')
      })
    return () => {
      controller.abort()
      if (abort.current === controller) abort.current = null
    }
  }, [joined, room, host, name, meetingAttempt, language])

  const applyFilmstripVisibility = useCallback((hide: boolean) => {
    const current = apiRef.current
    if (!current || filmstripHiddenRef.current === hide) return
    filmstripHiddenRef.current = hide
    try {
      current.executeCommand('overwriteConfig', filmstripOverwriteConfig(hide))
    } catch { /* An older Jitsi build may ignore this; the focused layout still fills the screen. */ }
  }, [])

  const exitFocusMode = useCallback(() => {
    setFocusMode(false)
    unlockLandscape()
    exitNativeFullscreen()
  }, [])

  // Focus mode: hide page scroll, allow Escape to leave, and follow native fullscreen exits.
  useEffect(() => {
    if (!focusMode) return
    const previousBodyOverflow = document.body.style.overflow
    const previousRootOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    // iOS Safari needs the root locked as well for the CSS-fixed Fullscreen fallback.
    document.documentElement.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') exitFocusMode() }
    const handleFullscreenChange = () => { if (!nativeFullscreenElement()) exitFocusMode() }
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousRootOverflow
      unlockLandscape()
      exitNativeFullscreen()
    }
  }, [focusMode, exitFocusMode])

  // Focus mode and the docked mini-player both hide the filmstrip; so does an active share.
  useEffect(() => {
    if (!api) return
    applyFilmstripVisibility(!lectureRoute || focusScreen || screenShareCountRef.current > 0 || localScreenShareRef.current)
  }, [api, lectureRoute, focusScreen, applyFilmstripVisibility])

  function handleApi(next: JitsiApi | null) {
    apiRef.current = next
    if (!next) {
      filmstripHiddenRef.current = false
      screenShareCountRef.current = 0
      localScreenShareRef.current = false
    }
    setApi(next)
  }

  /** Stops canvas capture and microphone tracks without waiting for P2P cleanup. */
  function releaseTabletBroadcast() {
    const stream = broadcastStreamRef.current
    broadcastStreamRef.current = null
    stream?.getTracks().forEach((track) => track.stop())
    setBroadcastStream(null)
    setBroadcasting(false)
    setMicMuted(false)
    void broadcastSessionRef.current?.setMedia(null).catch(() => undefined)
  }

  async function startTabletBroadcast() {
    if (!isTablet || broadcastBusy || broadcasting) return
    const session = broadcastSessionRef.current
    if (!session) {
      setBroadcastMessage('Tablet broadcast is unavailable until Live Lecture connects.')
      return
    }
    const canvas = sectionRef.current?.querySelector<HTMLCanvasElement>('[data-studio-viewport] canvas, canvas')
    if (!canvas) {
      setBroadcastMessage('The 3D pitch is still loading. Wait a moment and try again.')
      return
    }
    setBroadcastBusy(true)
    setBroadcastMessage('')
    try {
      const capture = await captureCanvasBroadcast({
        canvas,
        fps: TABLET_BROADCAST_FPS,
        requestMicrophone: () => navigator.mediaDevices.getUserMedia({ audio: true }),
      })
      if (broadcastSessionRef.current !== session) {
        capture.stream.getTracks().forEach((track) => track.stop())
        return
      }
      broadcastStreamRef.current = capture.stream
      setBroadcastStream(capture.stream)
      setBroadcasting(true)
      setMicMuted(false)
      await session.setMedia(capture.stream)
      if (capture.microphoneError) {
        setBroadcastMessage('Broadcasting without microphone: permission was denied or no microphone is available.')
      }
    } catch {
      broadcastStreamRef.current?.getTracks().forEach((track) => track.stop())
      broadcastStreamRef.current = null
      setBroadcastStream(null)
      setBroadcasting(false)
      void session.setMedia(null).catch(() => undefined)
      setBroadcastMessage('Could not start the board broadcast. Check microphone permission and try again.')
    } finally {
      setBroadcastBusy(false)
    }
  }

  function toggleBroadcastMicrophone() {
    const stream = broadcastStreamRef.current
    if (!stream) return
    const nextMuted = !micMuted
    stream.getAudioTracks().forEach((track) => { track.enabled = !nextMuted })
    setMicMuted(nextMuted)
  }

  function startRoom() {
    const session = readCloudSession()
    if (!session) { setError('Sign in to host a live lecture.'); return }
    let id: string
    try {
      id = getPersistentRoomId(session.user.id)
    } catch {
      setError('This browser cannot securely keep the host session.')
      return
    }
    const cleanName = sanitizeDisplayName(name) || displayNameFromEmail(session.user.email) || 'Coach'
    setName(cleanName)
    try { sessionStorage.setItem(LIVE_NAME_STORAGE_KEY, cleanName) } catch { /* optional, tab-scoped convenience */ }
    leavingRef.current = false
    history.replaceState(null, '', `${location.pathname}?live=${encodeURIComponent(id)}`)
    setRoom(id)
    setRoomCode('')
    setHost(true)
    setJoined(true)
    setConfig(null)
    setStatus('connecting')
    setError('')
    setParticipants(new Map())
    setParticipantCount(1)
    handleApi(null)
    setMeetingAttempt((value) => value + 1)
  }

  function joinRoom() {
    const candidate = validRoomId(room) ? room : roomIdFromInput(roomCode)
    if (!validRoomId(candidate)) { setError('Enter a valid room code or invite link.'); return }
    const clean = sanitizeDisplayName(name)
    if (!clean) { setError('Enter a display name to join.'); return }
    setName(clean)
    try { sessionStorage.setItem(LIVE_NAME_STORAGE_KEY, clean) } catch { /* optional, tab-scoped convenience */ }
    const session = readCloudSession()
    const isOwner = session?.user.id === candidate.split('.')[0]
    leavingRef.current = false
    history.replaceState(null, '', `${location.pathname}?live=${encodeURIComponent(candidate)}`)
    setRoom(candidate)
    setRoomCode('')
    setHost(isOwner)
    setJoined(true)
    setConfig(null)
    setStatus('connecting')
    setError('')
    setParticipants(new Map())
    setParticipantCount(1)
    handleApi(null)
    setMeetingAttempt((value) => value + 1)
  }

  function rejoinMeeting() {
    if (!validRoomId(room)) return
    // Ignore the old client's close events while its iframe is disposed.
    leavingRef.current = true
    setError('')
    setStatus('connecting')
    setConfig(null)
    handleApi(null)
    setMeetingAttempt((value) => value + 1)
  }

  function leave() {
    if (host && endSupported && !window.confirm(t('End this lecture for everyone?'))) return
    leavingRef.current = true
    exitFocusMode()
    releaseTabletBroadcast()
    if (host && endSupported) {
      forgetPersistentRoomId(room.split('.')[0]!)
      const hostName = sanitizeDisplayName(name) || 'Coach'
      // Ending the room is recorded server-side so the host can start a new one and the quota stays accurate.
      void notifyHostLectureEnded(room, hostName, language).then((value) => { if (value) setQuota(value) })
      try { (apiRef.current ?? api)?.executeCommand('endConference') } catch { /* local cleanup still proceeds */ }
    } else {
      try { (apiRef.current ?? api)?.executeCommand('hangup') } catch { /* local cleanup still proceeds */ }
    }
    setStatus('ended')
    setJoined(false)
    handleApi(null)
    setConfig(null)
    setError('')
    setDetailsOpen(false)
  }

  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(inviteLinkFor(room))
      setError('Invite link copied.')
    } catch {
      setError('Could not copy the invite link. Copy it from the address bar.')
    }
  }

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(room)
      setError('Room code copied.')
    } catch {
      setError('Could not copy the room code.')
    }
  }

  function returnToLecture() {
    setMinimized(false)
    navigate(`/live-lecture?live=${encodeURIComponent(room)}`)
  }

  function enterFocusMode() {
    if (!lectureRoute || !joined || !config) return
    setDetailsOpen(false)
    setFocusMode(true)
    lockLandscape()
    requestStageFullscreen(stageRef.current)
  }

  function handleEvent(event: JitsiEventName, payload?: JitsiEvent) {
    if (event === 'videoConferenceJoined') {
      leavingRef.current = false
      setStatus('joined')
      setError('')
    } else if (event === 'videoConferenceLeft' || event === 'readyToClose') {
      exitFocusMode()
      releaseTabletBroadcast()
      if (leavingRef.current) {
        setStatus('ended')
        setJoined(false)
      } else {
        setStatus('failed')
        setError('The meeting was disconnected. Rejoin to continue.')
      }
    } else if (event === 'connectionInterrupted') setStatus('reconnecting')
    else if (event === 'connectionRestored') setStatus('joined')
    else if (event === 'videoConferenceFailed' || event === 'errorOccurred') {
      setStatus('failed')
      setError(safeJitsiError(payload))
    } else if (event === 'participantJoined' && typeof payload?.id === 'string') {
      setParticipants((old) => {
        const next = new Map(old)
        next.set(payload.id as string, { name: typeof payload.displayName === 'string' ? payload.displayName : t('Participant') })
        setParticipantCount(next.size + 1)
        return next
      })
    } else if (event === 'participantLeft' && typeof payload?.id === 'string') {
      setParticipants((old) => {
        const next = new Map(old)
        next.delete(payload.id as string)
        setParticipantCount(Math.max(1, next.size + 1))
        return next
      })
    } else if (((event === 'audioMuteStatusChanged' || event === 'videoMuteStatusChanged' || event === 'raiseHandUpdated') && typeof payload?.muted === 'boolean') || (event === 'raiseHandUpdated' && typeof payload?.handRaised === 'boolean')) {
      const id = typeof payload?.id === 'string' ? payload.id : 'self'
      setParticipants((old) => {
        const next = new Map(old)
        const previous = next.get(id) ?? { name: id === 'self' ? t('You') : t('Participant') }
        if (event === 'audioMuteStatusChanged' && typeof payload?.muted === 'boolean') next.set(id, { ...previous, microphoneMuted: payload.muted })
        if (event === 'videoMuteStatusChanged' && typeof payload?.muted === 'boolean') next.set(id, { ...previous, cameraMuted: payload.muted })
        if (event === 'raiseHandUpdated' && typeof payload?.handRaised === 'boolean') next.set(id, { ...previous, handRaised: payload.handRaised })
        return next
      })
    } else if (event === 'screenSharingStatusChanged') {
      localScreenShareRef.current = payload?.on === true
      applyFilmstripVisibility(!lectureRoute || focusScreen || screenShareCountRef.current > 0 || localScreenShareRef.current)
    } else if (event === 'contentSharingParticipantsChanged') {
      screenShareCountRef.current = Array.isArray(payload?.data) ? payload.data.length : 0
      applyFilmstripVisibility(!lectureRoute || focusScreen || screenShareCountRef.current > 0 || localScreenShareRef.current)
    }
  }

  // Navigating away or ending the call must never strand the fixed focus overlay.
  // Adjust state during render (the supported React pattern) and let the focus
  // effect cleanup above release native fullscreen, orientation lock and scroll.
  if (focusMode && (!lectureRoute || !joined)) setFocusMode(false)
  if (!joined && !lectureRoute) return null

  const miniMode = joined && !lectureRoute
  const minimizedMini = miniMode && minimized
  const statusLabel = t(status === 'joined' ? 'Connected' : status === 'reconnecting' ? 'Reconnecting…' : status === 'ended' ? 'Lecture ended' : status === 'failed' ? 'Connection failed' : 'Connecting…')
  const statusDotClass = status === 'joined'
    ? 'bg-turf-400 shadow-[0_0_0_3px_rgba(63,200,132,0.16)]'
    : status === 'reconnecting'
      ? 'bg-gold-300'
      : status === 'failed' || status === 'ended'
        ? 'bg-red-400'
        : 'bg-ink-subtle'
  const participantWord = t(participantCount === 1 ? 'participant' : 'participants')
  const leaveLabel = host && endSupported ? t('End lecture') : t('Leave')
  const quotaLabel = signedIn && quota
    ? quota.unlimited
      ? t('Unlimited')
      : quota.remainingToday !== null
        ? t(`${quota.remainingToday}/${quota.limit} remaining today`)
        : ''
    : ''
  const showRejoin = joined && (status === 'failed' || status === 'reconnecting')
  const broadcastControlClass = 'inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-turf-400/40 bg-turf-400/10 px-3 text-xs font-semibold text-turf-100 transition-colors hover:bg-turf-400/20 disabled:opacity-40'
  const shellClass = minimizedMini
    ? 'fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] end-3 z-[120] touch-pan-y sm:bottom-5 sm:end-5'
    : miniMode
      ? 'fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] end-3 z-[120] w-[min(19rem,calc(100vw-1.5rem))] touch-pan-y rounded-2xl border border-line bg-canvas/95 p-1.5 shadow-2xl backdrop-blur-xl sm:bottom-5 sm:end-5'
      : focusScreen
        ? 'relative z-auto min-w-0 bg-canvas touch-pan-y'
        : 'relative z-auto min-w-0 overflow-x-clip bg-canvas pb-[env(safe-area-inset-bottom)] touch-pan-y'
  const mainClass = focusScreen
    ? 'touch-pan-y p-0'
    : lectureRoute
      ? 'mx-auto w-full max-w-[1440px] space-y-2.5 touch-pan-y px-2 pb-4 pt-2 sm:space-y-3 sm:px-4 sm:pt-3 lg:px-6'
      : 'flex min-h-0 flex-1 flex-col touch-pan-y p-0'
  const stageClass = focusScreen
    ? 'fixed inset-0 z-[200] flex h-[100dvh] w-screen min-h-0 flex-col overflow-hidden bg-black'
    : lectureRoute
      ? 'relative h-[calc(100dvh-12rem)] min-h-[300px] w-full touch-pan-y overflow-hidden rounded-2xl border border-line bg-black lg:h-[calc(100dvh-19rem)] lg:min-h-[420px]'
      : 'relative mt-1.5 hidden h-40 w-full shrink-0 touch-pan-y overflow-hidden rounded-xl border border-line bg-black sm:block'

  return <section
    ref={sectionRef}
    dir={language === 'ar' ? 'rtl' : 'ltr'}
    className={shellClass}
    aria-label={t('Live Lecture')}
    data-live-lecture-mode={focusScreen ? 'focus' : miniMode ? (minimized ? 'pill' : 'mini') : 'page'}
    data-tablet-broadcasting={isTablet && broadcasting ? 'true' : undefined}
    data-tablet-compact={compactTabletBroadcast ? 'true' : undefined}
  >
    {miniMode && minimized && (
      <div className="flex items-center gap-2 rounded-full border border-line bg-canvas/95 py-1.5 ps-3 pe-1.5 shadow-2xl backdrop-blur-xl" data-live-pill="">
        <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${statusDotClass}`} />
        <span className="sr-only" role="status" aria-live="polite">{statusLabel}</span>
        <span className="whitespace-nowrap text-[11.5px] font-semibold leading-none text-ink">
          {t('Live')} <span className="text-turf-300" aria-hidden="true">•</span> {participantCount}
        </span>
        <button type="button" onClick={() => setMinimized(false)} aria-label={t('Expand')} className="inline-flex h-6 shrink-0 items-center rounded-full border border-line px-2 text-[11px] font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink">{t('Expand')}</button>
        <button type="button" onClick={returnToLecture} aria-label={t('Return to lecture')} className="inline-flex h-6 shrink-0 items-center rounded-full border border-line px-2 text-[11px] font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink">{t('Return')}</button>
      </div>
    )}

    {miniMode && !minimized && (
      <div className="flex h-9 items-center gap-1.5" data-live-mini-header="">
        <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${statusDotClass}`} />
        <span className="sr-only" role="status" aria-live="polite">{statusLabel}</span>
        <span className="inline-flex shrink-0 items-baseline gap-1 whitespace-nowrap text-[11.5px] leading-none text-ink">
          <strong className="font-semibold">{t('Live')}</strong>
          <span className="text-ink-muted" aria-label={`${participantCount} ${participantWord}`}>· {participantCount}</span>
        </span>
        <span className="ms-auto flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={returnToLecture} aria-label={t('Return to lecture')} title={t('Return to lecture')} className={ghostButton}>
            <ArrowUpRight className="size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span className="hidden text-[11px] font-medium sm:inline">{t('Return to lecture')}</span>
          </button>
          <button type="button" onClick={() => setMinimized(true)} aria-label={t('Minimize')} title={t('Minimize to pill')} className={ghostButton}>
            <Minimize2 className="size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button type="button" onClick={leave} aria-label={t('Leave')} title={leaveLabel} className={`${ghostButton} text-red-200 hover:bg-red-400/10`}>
            <LogOut className="size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span className="text-[11px] font-medium">{t('Leave')}</span>
          </button>
        </span>
      </div>
    )}

    <main dir={language === 'ar' ? 'rtl' : 'ltr'} className={minimizedMini ? 'hidden' : mainClass}>
      {lectureRoute && !focusScreen && (
        <>
          <PageHeader
            className="hidden lg:block"
            eyebrow="WORKSPACE · LIVE"
            title="Live Lecture"
            description="Share your tactical board with a live class."
            icon={Radio}
            meta={joined && status === 'joined' ? <span className="rounded-full border border-turf-400/30 px-3 py-1 text-xs font-bold text-turf-200">{t('LIVE · مباشر')}</span> : undefined}
          />
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface/80 text-turf-300">
              <Radio className="size-4" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h1 className="truncate text-lg font-semibold leading-tight tracking-[-0.02em] text-ink">{t('Live Lecture')}</h1>
            {joined && status === 'joined' && <span className="shrink-0 rounded-full border border-turf-400/30 px-2 py-0.5 text-[10px] font-bold text-turf-200">{t('LIVE · مباشر')}</span>}
          </div>
        </>
      )}

      {!joined ? <Card className="mx-auto max-w-xl p-6">
        {status === 'ended' && <p role="status">{t('Lecture ended')}</p>}
        {!validRoom ? <>
          <h2 className="text-lg font-semibold">{t('Start a live lecture')}</h2>
          <p className="mt-2 text-sm text-ink-muted">{t('Host access requires a signed-in coach account. The viewer URL never grants host controls.')}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className={`${button} bg-turf-400 text-ink`} onClick={startRoom}>{t('Start Lecture')}</button>
          </div>
          {quotaLabel ? <p className="mt-2 text-xs text-ink-subtle" data-live-remaining-today="">{quotaLabel}</p> : null}
          <div className="mt-5 border-t border-line pt-5">
            <h3 className="text-base font-semibold">{t('Join a live lecture')}</h3>
            <label className="mt-4 block text-sm">{t('Room code')}
              <input aria-label={t('Room code')} maxLength={300} value={roomCode} autoComplete="off" onChange={(event) => setRoomCode(event.target.value)} className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2" placeholder={t('Paste a room code or invite link')}/>
            </label>
            <label className="mt-3 block text-sm">{t('Display name')}
              <input maxLength={40} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2"/>
            </label>
            <p className="mt-2 text-xs text-ink-muted">{t('Your microphone and camera start off. Your name is stored only in this tab.')}</p>
            <button className={`${button} mt-4 bg-turf-400 text-ink`} onClick={joinRoom}>{t('Join Lecture')}</button>
          </div>
        </> : <>
          <h2 className="text-lg font-semibold">{t('Join live lecture')}</h2>
          <label className="mt-4 block text-sm">{t('Display name')}
            <input maxLength={40} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2"/>
          </label>
          <p className="mt-2 text-xs text-ink-muted">{t('Your microphone and camera start off. Your name is stored only in this tab.')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={`${button} bg-turf-400 text-ink`} onClick={joinRoom}>{t('Join Lecture')}</button>
            <button className={button} onClick={startRoom}>{t('Start Lecture')}</button>
          </div>
          {quotaLabel ? <p className="mt-2 text-xs text-ink-subtle" data-live-remaining-today="">{quotaLabel}</p> : null}
        </>}
      </Card> : <>
        {lectureRoute && !focusScreen && (
          <div className={`flex min-w-0 items-center gap-1.5 rounded-xl border border-line bg-surface/70 px-2 py-1 sm:gap-2 sm:px-3 ${isTablet ? 'flex-wrap' : ''}`} data-live-action-bar="">
            <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${statusDotClass}`} />
            <span role="status" aria-live="polite" className="min-w-0 truncate text-[11.5px] font-medium text-ink-muted max-sm:sr-only">{statusLabel}</span>
            <span className="shrink-0 whitespace-nowrap text-[11.5px] text-ink-muted">· {participantCount} {participantWord}</span>
            {showRejoin && <button type="button" className={barButton} onClick={rejoinMeeting}>{t('Rejoin')}</button>}
            <span className={isTablet ? 'ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1' : 'ms-auto flex shrink-0 items-center gap-1 sm:gap-1.5'}>
              {host && isTablet && (
                <>
                  <button
                    type="button"
                    data-live-broadcast-control=""
                    className={broadcastControlClass}
                    disabled={broadcastBusy}
                    aria-pressed={broadcasting}
                    aria-label={t(broadcasting ? 'Stop broadcast' : 'Broadcast board')}
                    title={t(broadcasting ? 'Stop broadcast' : 'Broadcast board')}
                    onClick={() => { if (broadcasting) releaseTabletBroadcast(); else void startTabletBroadcast() }}
                  >
                    {broadcasting
                      ? <Square className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                      : <Radio className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />}
                    <span className="hidden sm:inline">{t(broadcasting ? 'Stop broadcast' : 'Broadcast board')}</span>
                  </button>
                  {broadcasting && (
                    <button
                      type="button"
                      data-live-broadcast-control=""
                      className={`${broadcastControlClass} border-line bg-surface-raised/60 text-ink-muted`}
                      aria-pressed={micMuted}
                      aria-label={t(micMuted ? 'Unmute microphone' : 'Mute microphone')}
                      title={t(micMuted ? 'Unmute microphone' : 'Mute microphone')}
                      onClick={toggleBroadcastMicrophone}
                    >
                      {micMuted
                        ? <MicOff className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                        : <Mic className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />}
                      <span className="sr-only sm:not-sr-only">{t(micMuted ? 'Unmute microphone' : 'Mute microphone')}</span>
                    </button>
                  )}
                </>
              )}
              {host && (
                <button
                  type="button"
                  className={barButton}
                  aria-expanded={detailsOpen}
                  aria-controls="live-lecture-details"
                  onClick={() => setDetailsOpen((value) => !value)}
                  title={t('Lecture details')}
                >
                  <SlidersHorizontal className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">{t('Lecture details')}</span>
                </button>
              )}
              <button type="button" className={barButton} onClick={enterFocusMode} disabled={!config} aria-label={t('Focus Screen')}>
                <Maximize2 className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span className="hidden min-[390px]:inline">{t('Focus Screen')}</span>
              </button>
              <button type="button" className={`${barButton} border-red-400/25 text-red-200 hover:border-red-400/50 hover:bg-red-400/10`} onClick={leave}>
                <LogOut className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>{leaveLabel}</span>
              </button>
            </span>
          </div>
        )}

        {lectureRoute && host && isTablet && broadcastMessage && (
          <p role="alert" className="text-xs text-amber-300" data-live-broadcast-message="">{t(broadcastMessage)}</p>
        )}
        {lectureRoute && host && isTablet && broadcasting && broadcastLinkState === 'offline' && (
          <p role="status" className="text-xs text-gold-200" data-live-broadcast-reconnecting="">{t('Broadcast is reconnecting…')}</p>
        )}

        {lectureRoute && host && !focusScreen && detailsOpen && !compactTabletBroadcast && (
          <div id="live-lecture-details" className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface/60 p-2">
            <span className="max-w-full truncate rounded-lg bg-canvas/60 px-2 py-1 font-mono text-[10px] text-ink-muted" title={t('Room code')}>{t('Room code')}: <bdi>{room}</bdi></span>
            <button type="button" className={barButton} onClick={() => void copyInviteLink()}><Copy className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true"/>{t('Copy Invite Link')}</button>
            <button type="button" className={barButton} onClick={() => void copyRoomCode()}><Copy className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true"/>{t('Copy Room Code')}</button>
            <button type="button" className={barButton} aria-pressed={studioVisible} onClick={() => setStudioVisible((value) => !value)}>{t(studioVisible ? 'Hide Tactical Studio' : 'Show Tactical Studio')}</button>
          </div>
        )}

        {lectureRoute && !config && (
          <div className="flex h-[calc(100dvh-12rem)] min-h-[300px] w-full items-center justify-center rounded-2xl border border-line bg-surface/40 text-sm text-ink-muted lg:h-[calc(100dvh-19rem)] lg:min-h-[420px]">
            {t(status === 'failed' ? 'Connection failed' : status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…')}
          </div>
        )}

        {config && (
          <div
            key="live-stage"
            ref={stageRef}
            data-live-stage=""
            data-focus-screen={focusScreen ? 'true' : undefined}
            className={stageClass}
          >
            {!focusScreen && (
              <a
                href={jitsiRoomUrl(config)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('Open in New Tab')}
                title={t('Open in New Tab')}
                data-open-jitsi-new-tab=""
                className="absolute end-2 top-2 z-20 inline-flex size-8 items-center justify-center rounded-lg border border-white/15 bg-canvas/80 text-ink-muted shadow-lg backdrop-blur-sm transition-colors hover:text-ink"
              >
                <ExternalLink className="size-4" strokeWidth={1.9} aria-hidden="true" />
              </a>
            )}
            <JitsiMeeting
              key={`${room}:${meetingAttempt}`}
              config={config}
              displayName={host ? (sanitizeDisplayName(name) || 'Coach') : sanitizeDisplayName(name)}
              language={language}
              onApi={handleApi}
              onEvent={handleEvent}
              onLoadError={() => { setStatus('failed'); setError('Jitsi API script failed to load. Check the configured provider and content security policy.') }}
            />
            {host && isTablet && broadcasting && broadcastStream && (
              <div
                data-live-broadcast-preview=""
                className="absolute bottom-2 start-2 z-20 w-36 overflow-hidden rounded-xl border border-turf-400/40 bg-black/90 shadow-2xl sm:w-44"
              >
                <BroadcastVideo stream={broadcastStream} muted label={t('Broadcast preview')} />
                <p className="truncate border-t border-white/10 px-2 py-1 text-[10px] font-semibold text-turf-100">{t('Broadcast preview')}</p>
              </div>
            )}
            {!host && remoteBroadcast && (
              <div data-live-broadcast-viewer="" className="absolute inset-0 z-10 overflow-hidden bg-black">
                <BroadcastVideo stream={remoteBroadcast} controls label={t('Live board broadcast')} />
              </div>
            )}
            {focusScreen && (
              <button
                type="button"
                onClick={exitFocusMode}
                className="absolute z-30 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-canvas/85 px-3 py-2 text-xs font-semibold text-ink shadow-2xl backdrop-blur-md transition-colors hover:bg-canvas"
                style={{ top: 'max(0.75rem, env(safe-area-inset-top))', insetInlineEnd: 'max(0.75rem, env(safe-area-inset-right))' }}
              >
                <Minimize2 className="size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                {t('Exit Fullscreen')}
              </button>
            )}
          </div>
        )}

        {lectureRoute && (
          <div className={focusScreen ? 'hidden' : 'space-y-2.5 sm:space-y-3'}>
            {status !== 'joined' && status !== 'ended' && <p className="text-xs text-ink-muted" role="status">{t(status === 'failed' ? 'Connection failed' : status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…')}</p>}
            {config?.publicMode && <p className="text-xs text-amber-300">{t('Public Jitsi rooms are open to anyone with the invite link.')}</p>}
            {host && <p className="text-xs text-ink-muted">{t('Live edits are temporary. Your saved workspace is restored when you leave.')}</p>}
            {host && <div className={studioVisible ? '' : 'sr-only'} aria-hidden={!studioVisible}><StudioPage embedded/></div>}
            {!compactTabletBroadcast && <section className="rounded-2xl border border-line bg-surface/70" data-live-participants="">
              <p className="p-3 text-sm font-semibold">{t('Participants')} ({participantCount})</p>
              <div className="flex flex-wrap gap-2 border-t border-line p-3">
                {host && <span className="rounded-lg bg-surface-raised px-3 py-2 text-xs">{t('Coach')}</span>}
                {[...participants].map(([id, person]) => <span key={id} className="rounded-lg bg-surface-raised px-3 py-2 text-xs"><bdi>{person.name}</bdi>{(person.microphoneMuted !== undefined || person.cameraMuted !== undefined || person.handRaised) && <span className="ms-2 text-ink-muted">{person.microphoneMuted ? t('Microphone off') : person.microphoneMuted === false ? t('Microphone on') : ''}{person.cameraMuted ? ` · ${t('Camera off')}` : person.cameraMuted === false ? ` · ${t('Camera on')}` : ''}{person.handRaised ? ` · ${t('Hand raised')}` : ''}</span>}</span>)}
              </div>
            </section>}
          </div>
        )}
      </>}

      {error && <p role="alert" className="text-sm text-amber-300">{t(error)}</p>}
    </main>
  </section>
}
