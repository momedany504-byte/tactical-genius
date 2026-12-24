import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Copy, ExternalLink, Radio } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { readCloudSession } from '@/services/cloud/client'
import { useLanguage } from '@/services/localization'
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
import { getOrCreateViewerId, jitsiRoomUrl, publicJitsiConfig, safeJitsiError } from './jitsi'

const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-40'
type Status = 'connecting' | 'joined' | 'reconnecting' | 'failed' | 'ended'
type TokenResponse = {
  provider: 'jaas' | 'self-hosted' | 'public'
  domain: string
  externalApiUrl: string
  roomName: string
  token?: string
  endConferenceSupported?: boolean
}

function inviteLinkFor(roomId: string): string {
  return `${window.location.origin}/live-lecture?live=${encodeURIComponent(roomId)}`
}

async function requestMeeting(roomId: string, role: 'host' | 'viewer', displayName: string, signal: AbortSignal, viewerId?: string): Promise<JitsiMeetingConfig> {
  const session = role === 'host' ? readCloudSession() : null
  let response: Response
  try {
    response = await fetch('/api/jitsi-token', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', ...(session?.access_token ? { authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ roomId, role, displayName, ...(role === 'viewer' && viewerId ? { viewerId } : {}) }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch (error) {
    if (signal.aborted) throw error
    if (import.meta.env.DEV) return publicJitsiConfig(roomId)
    throw new Error('Could not authorize the Jitsi meeting.')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string }
    if (body.error === 'jitsi_not_configured') return publicJitsiConfig(roomId)
    throw new Error(body.error === 'host_auth_required' ? 'Sign in with the account that created this room.' : 'Could not authorize the Jitsi meeting.')
  }
  let result: TokenResponse
  try {
    result = await response.json() as TokenResponse
  } catch {
    if (import.meta.env.DEV) return publicJitsiConfig(roomId)
    throw new Error('Could not authorize the Jitsi meeting.')
  }
  if (result.provider === 'public') {
    if (!result.domain || !result.externalApiUrl || !result.roomName) throw new Error('Jitsi returned invalid meeting configuration.')
    return { provider: 'public', domain: result.domain, externalApiUrl: result.externalApiUrl, roomName: result.roomName, publicMode: true, endConferenceSupported: false }
  }
  if (!['jaas', 'self-hosted'].includes(result.provider) || !result.domain || !result.externalApiUrl || !result.roomName || !result.token) {
    throw new Error('Jitsi returned invalid meeting configuration.')
  }
  return {
    provider: result.provider,
    domain: result.domain,
    externalApiUrl: result.externalApiUrl,
    roomName: result.roomName,
    token: result.token,
    publicMode: false,
    endConferenceSupported: Boolean(result.endConferenceSupported),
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
  const abort = useRef<AbortController | null>(null)
  const lifecycle = useRef(0)
  const leavingRef = useRef(false)
  const lectureRoute = location.pathname === '/live-lecture'
  const validRoom = validRoomId(room)

  useEffect(() => () => { abort.current?.abort(); lifecycle.current += 1 }, [])

  // The live board backup belongs to the lecture session, not to individual
  // Jitsi reconnects. Rejoining therefore keeps the coach's live edits.
  const hosting = host && joined && validRoom
  useEffect(() => {
    if (!hosting) return
    useStudioStore.getState().beginLiveLecture()
    return () => { useStudioStore.getState().endLiveLecture() }
  }, [hosting, room])

  useEffect(() => {
    if (host && validRoomId(room)) rememberPersistentRoomId(room.split('.')[0]!, room)
  }, [host, room])

  useEffect(() => {
    if (!joined || !validRoomId(room)) return
    const controller = new AbortController()
    const sequence = ++lifecycle.current
    abort.current?.abort()
    abort.current = controller
    const meetingName = host ? (sanitizeDisplayName(name) || 'Coach') : sanitizeDisplayName(name)
    void requestMeeting(room, host ? 'host' : 'viewer', meetingName, controller.signal, host ? undefined : getOrCreateViewerId())
      .then((value) => {
        if (sequence === lifecycle.current && !controller.signal.aborted) {
          setEndSupported(value.endConferenceSupported)
          setConfig(value)
        }
      })
      .catch((reason: unknown) => {
        if (sequence === lifecycle.current && !controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Could not authorize the Jitsi meeting.')
          setStatus('failed')
        }
      })
    return () => {
      controller.abort()
      if (abort.current === controller) abort.current = null
    }
  }, [joined, room, host, name, meetingAttempt])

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
    setMeetingAttempt((value) => value + 1)
  }

  function rejoinMeeting() {
    if (!validRoomId(room)) return
    // Ignore the old client's close events while its iframe is disposed.
    leavingRef.current = true
    setError('')
    setStatus('connecting')
    setConfig(null)
    setApi(null)
    setMeetingAttempt((value) => value + 1)
  }

  function leave() {
    if (host && endSupported && !window.confirm(t('End this lecture for everyone?'))) return
    leavingRef.current = true
    if (host && endSupported) {
      forgetPersistentRoomId(room.split('.')[0]!)
      try { api?.executeCommand('endConference') } catch { /* local cleanup still proceeds */ }
    } else {
      try { api?.executeCommand('hangup') } catch { /* local cleanup still proceeds */ }
    }
    setStatus('ended')
    setJoined(false)
    setApi(null)
    setConfig(null)
    setError('')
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

  function handleEvent(event: JitsiEventName, payload?: JitsiEvent) {
    if (event === 'videoConferenceJoined') {
      leavingRef.current = false
      setStatus('joined')
      setError('')
    } else if (event === 'videoConferenceLeft' || event === 'readyToClose') {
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
    }
  }

  if (!joined && !lectureRoute) return null
  const shellClass = lectureRoute
    ? 'relative z-auto min-w-0 bg-canvas pb-[env(safe-area-inset-bottom)] pt-3 touch-pan-y sm:pt-5'
    : 'fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] end-3 z-[120] flex h-[min(78dvh,680px)] min-h-[380px] w-[min(94vw,520px)] flex-col rounded-2xl border border-line bg-canvas p-2 shadow-2xl touch-pan-y sm:end-5 sm:bottom-5 sm:p-3'
  const meetingHeight = lectureRoute ? 'calc(100dvh - 220px)' : 'calc(min(78dvh, 680px) - 156px)'
  const showRejoin = joined && (status === 'failed' || status === 'reconnecting')

  return <section dir={language === 'ar' ? 'rtl' : 'ltr'} className={shellClass} aria-label={t('Live Lecture')}>
    {!lectureRoute && <div className="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm"><strong>{t('Live Lecture')}</strong><div className="flex gap-2"><button className={button} onClick={() => navigate(`/live-lecture?live=${encodeURIComponent(room)}`)}>{t('Return to lecture')}</button><button className={`${button} text-red-200`} onClick={leave}>{t(host && endSupported ? 'End lecture' : 'Leave lecture')}</button></div></div>}
    <main dir={language === 'ar' ? 'rtl' : 'ltr'} className={`space-y-3 touch-pan-y ${lectureRoute ? 'p-1 sm:p-2' : 'min-h-0 flex-1 overflow-y-auto p-1'}`}>
      {lectureRoute && <PageHeader eyebrow="WORKSPACE · LIVE" title="Live Lecture" description="Share your tactical board with a live class." icon={Radio} meta={joined && status === 'joined' ? <span className="rounded-full border border-turf-400/30 px-3 py-1 text-xs font-bold text-turf-200">{t('LIVE · مباشر')}</span> : undefined}/>}
      {!joined ? <Card className="mx-auto max-w-xl p-6">
        {status === 'ended' && <p role="status">{t('Lecture ended')}</p>}
        {!validRoom ? <>
          <h2 className="text-lg font-semibold">{t('Start a live lecture')}</h2>
          <p className="mt-2 text-sm text-ink-muted">{t('Host access requires a signed-in coach account. The viewer URL never grants host controls.')}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className={`${button} bg-turf-400 text-ink`} onClick={startRoom}>{t('Start Lecture')}</button>
          </div>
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
        </>}
      </Card> : <>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface/60 p-3 text-sm">
          <span aria-live="polite">{t(status === 'joined' ? 'Connected' : status === 'reconnecting' ? 'Reconnecting…' : status === 'ended' ? 'Lecture ended' : status === 'failed' ? 'Connection failed' : 'Connecting…')}</span>
          <span className="text-ink-muted">· {participantCount} {t('participants')}</span>
          {host && <span className="max-w-full truncate rounded-lg bg-canvas/50 px-2 py-1 font-mono text-[10px] text-ink-muted" title={t('Room code')}>{t('Room code')}: <bdi>{room}</bdi></span>}
          {host && <button className={button} onClick={() => void copyInviteLink()}><Copy size={15} className="me-2 inline"/>{t('Copy Invite Link')}</button>}
          {host && <button className={button} onClick={() => void copyRoomCode()}><Copy size={15} className="me-2 inline"/>{t('Copy Room Code')}</button>}
          {host && <button className={button} aria-pressed={studioVisible} onClick={() => setStudioVisible((value) => !value)}>{t(studioVisible ? 'Hide Tactical Studio' : 'Show Tactical Studio')}</button>}
          {showRejoin && <button className={`${button} border-turf-400/40 bg-turf-400/10 text-turf-100`} onClick={rejoinMeeting}>{t('Rejoin')}</button>}
          <button className={`${button} ms-auto text-red-200`} onClick={leave}>{t(host && endSupported ? 'End lecture' : 'Leave lecture')}</button>
        </div>
        {config && <div className="relative min-h-[420px] w-full touch-pan-y" style={{ height: meetingHeight }}>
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
          <JitsiMeeting
            key={`${room}:${meetingAttempt}`}
            config={config}
            displayName={host ? (sanitizeDisplayName(name) || 'Coach') : sanitizeDisplayName(name)}
            language={language}
            onApi={setApi}
            onEvent={handleEvent}
            onLoadError={() => { setStatus('failed'); setError('Jitsi API script failed to load. Check the configured provider and content security policy.') }}
          />
        </div>}
        {status !== 'joined' && status !== 'ended' && <p role="status">{t(status === 'failed' ? 'Connection failed' : status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…')}</p>}
        {config?.publicMode && <p className="text-xs text-amber-300">{t('Public Jitsi rooms are open to anyone with the invite link.')}</p>}
        {host && <p className="text-xs text-ink-muted">{t('Live edits are temporary. Your saved workspace is restored when you leave.')}</p>}
        {host && <div className={studioVisible && lectureRoute ? '' : 'sr-only'} aria-hidden={!studioVisible || !lectureRoute}><StudioPage embedded/></div>}
        <section className="rounded-2xl border border-line bg-surface/70">
          <p className="p-3 text-sm font-semibold">{t('Participants')} ({participantCount})</p>
          <div className="flex flex-wrap gap-2 border-t border-line p-3">
            {host && <span className="rounded-lg bg-surface-raised px-3 py-2 text-xs">{t('Coach')}</span>}
            {[...participants].map(([id, person]) => <span key={id} className="rounded-lg bg-surface-raised px-3 py-2 text-xs"><bdi>{person.name}</bdi>{(person.microphoneMuted !== undefined || person.cameraMuted !== undefined || person.handRaised) && <span className="ms-2 text-ink-muted">{person.microphoneMuted ? t('Microphone off') : person.microphoneMuted === false ? t('Microphone on') : ''}{person.cameraMuted ? ` · ${t('Camera off')}` : person.cameraMuted === false ? ` · ${t('Camera on')}` : ''}{person.handRaised ? ` · ${t('Hand raised')}` : ''}</span>}</span>)}
          </div>
        </section>
      </>}
      {error && <p role="alert" className="text-sm text-amber-300">{t(error)}</p>}
    </main>
  </section>
}
