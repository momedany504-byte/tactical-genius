import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Copy, Radio } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { readCloudSession } from '@/services/cloud/client'
import { useLanguage } from '@/services/localization'
import { useStudioStore } from '@/store'
import { StudioPage } from '@/features/studio/StudioPage'
import { createRoomId, sanitizeDisplayName, validRoomId } from './protocol'
import { JitsiMeeting } from './JitsiMeeting'
import type { JitsiMeetingConfig, JitsiApi, JitsiEvent, JitsiEventName } from './jitsi'
import { getOrCreateViewerId, safeJitsiError } from './jitsi'
import { YouTubeBroadcast } from './YouTubeBroadcast'
import type { BroadcastMode } from './broadcast'

const nameKey = 'tg:live-name:v1'
const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-40'
type Status = 'connecting' | 'joined' | 'reconnecting' | 'failed' | 'ended'
type TokenResponse = { provider: 'jaas' | 'self-hosted'; domain: string; externalApiUrl: string; roomName: string; token: string; endConferenceSupported: boolean }

async function requestMeeting(roomId: string, role: 'host' | 'viewer', displayName: string, signal: AbortSignal, viewerId?: string): Promise<JitsiMeetingConfig> {
  if (import.meta.env.DEV) {
    const domain = import.meta.env.VITE_JITSI_DEV_DOMAIN
    const externalApiUrl = import.meta.env.VITE_JITSI_DEV_EXTERNAL_API_URL
    if (domain === 'meet.jit.si' && externalApiUrl === 'https://meet.jit.si/external_api.js') {
      return { provider: 'public', domain, externalApiUrl, roomName: `tactical-genius-${roomId.split('.')[1]}`, publicMode: true, endConferenceSupported: false }
    }
  }
  const session = role === 'host' ? readCloudSession() : null
  const response = await fetch('/api/jitsi-token', {
    method: 'POST', signal, headers: { 'content-type': 'application/json', ...(session?.access_token ? { authorization: `Bearer ${session.access_token}` } : {}) },
    body: JSON.stringify({ roomId, role, displayName, ...(role === 'viewer' && viewerId ? { viewerId } : {}) }), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(body.error === 'host_auth_required' ? 'Sign in with the account that created this room.' : body.error === 'jitsi_not_configured' ? 'Jitsi is not configured for this deployment.' : 'Could not authorize the Jitsi meeting.')
  }
  const result = await response.json() as TokenResponse
  if (!['jaas', 'self-hosted'].includes(result.provider) || !result.domain || !result.externalApiUrl || !result.roomName || !result.token) throw new Error('Jitsi returned invalid meeting configuration.')
  return { ...result, publicMode: false }
}

export function LiveLecturePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { t, language } = useLanguage()
  useEffect(() => { if (location.pathname === '/live-lecture') document.title = `${t('Live Lecture')} — Tactical Genius` }, [location.pathname, t])
  const initialRoom = new URLSearchParams(location.search).get('live') ?? ''
  const initialMode: BroadcastMode = new URLSearchParams(location.search).get('mode') === 'youtube' ? 'youtube' : 'interactive'
  const initialHost = validRoomId(initialRoom) && readCloudSession()?.user.id === initialRoom.split('.')[0]
  const [room, setRoom] = useState(initialRoom)
  const [broadcastMode, setBroadcastMode] = useState<BroadcastMode>(initialMode)
  const [name, setName] = useState(() => { try { return sessionStorage.getItem(nameKey) ?? '' } catch { return '' } })
  const [host, setHost] = useState(initialHost)
  const [joined, setJoined] = useState(initialHost)
  const [studioVisible, setStudioVisible] = useState(true)
  const [config, setConfig] = useState<JitsiMeetingConfig | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [error, setError] = useState('')
  const [participants, setParticipants] = useState(new Map<string, { name: string; microphoneMuted?: boolean; cameraMuted?: boolean; handRaised?: boolean }>())
  const [api, setApi] = useState<JitsiApi | null>(null)
  const [participantCount, setParticipantCount] = useState(0)
  const [endSupported, setEndSupported] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const lifecycle = useRef(0)
  const hasEndedStudio = useRef(false)
  const lectureRoute = location.pathname === '/live-lecture'

  useEffect(() => () => { abort.current?.abort(); lifecycle.current += 1 }, [])
  useEffect(() => {
    if (broadcastMode === 'youtube' || !joined || !validRoomId(room)) return
    const controller = new AbortController()
    const sequence = ++lifecycle.current
    abort.current?.abort(); abort.current = controller
    if (host) { useStudioStore.getState().beginLiveLecture(); hasEndedStudio.current = false }
    void requestMeeting(room, host ? 'host' : 'viewer', host ? 'Coach' : sanitizeDisplayName(name), controller.signal, host ? undefined : getOrCreateViewerId())
      .then((value) => { if (sequence === lifecycle.current && !controller.signal.aborted) { setEndSupported(value.endConferenceSupported); setConfig(value) } })
      .catch((reason: unknown) => { if (sequence === lifecycle.current && !controller.signal.aborted) { setError(reason instanceof Error ? reason.message : 'Could not authorize the Jitsi meeting.'); setStatus('failed') } })
    return () => {
      controller.abort()
      if (abort.current === controller) abort.current = null
      if (host && !hasEndedStudio.current) { useStudioStore.getState().endLiveLecture(); hasEndedStudio.current = true }
    }
  }, [broadcastMode, joined, room, host, name])

  function startRoom(mode: BroadcastMode = 'interactive') {
    const session = readCloudSession()
    if (!session) { setError('Sign in to host a live lecture.'); return }
    const id = createRoomId(session.user.id)
    history.replaceState(null, '', `${location.pathname}?live=${id}${mode === 'youtube' ? '&mode=youtube' : ''}`)
    setRoom(id); setBroadcastMode(mode); setHost(true); setJoined(true); setConfig(null); setStatus('connecting'); setError(''); setParticipants(new Map()); setParticipantCount(1)
  }
  function joinRoom(mode: BroadcastMode = broadcastMode) {
    if (!validRoomId(room)) { setError('This live lecture link is invalid.'); return }
    const clean = sanitizeDisplayName(name)
    if (!clean) { setError('Enter a display name to join.'); return }
    setName(clean)
    try { sessionStorage.setItem(nameKey, clean) } catch { /* optional, tab-scoped convenience */ }
    history.replaceState(null, '', `${location.pathname}?live=${encodeURIComponent(room)}${mode === 'youtube' ? '&mode=youtube' : ''}`)
    setBroadcastMode(mode); setHost(false); setJoined(true); setConfig(null); setStatus('connecting'); setError(''); setParticipants(new Map()); setParticipantCount(1)
  }
  function leave() {
    if (host && endSupported && !window.confirm(t('End this lecture for everyone?'))) return
    if (host && endSupported) { try { api?.executeCommand('endConference') } catch { /* local cleanup still proceeds */ } }
    else { try { api?.executeCommand('hangup') } catch { /* local cleanup still proceeds */ } }
    setStatus('ended'); setJoined(false); setApi(null); setConfig(null)
    if (host) { useStudioStore.getState().endLiveLecture(); hasEndedStudio.current = true }
  }
  async function copyLink(mode: BroadcastMode = broadcastMode) {
    try { await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?live=${encodeURIComponent(room)}${mode === 'youtube' ? '&mode=youtube' : ''}`); setError('Viewer link copied.') }
    catch { setError('Could not copy the viewer link. Copy it from the address bar.') }
  }
  function leaveBroadcast() {
    setStatus('ended'); setJoined(false); setError('')
  }
  function handleEvent(event: JitsiEventName, payload?: JitsiEvent) {
    if (event === 'videoConferenceJoined') { setStatus('joined'); setError('') }
    else if (event === 'videoConferenceLeft' || event === 'readyToClose') { setStatus('ended'); setJoined(false) }
    else if (event === 'connectionInterrupted') setStatus('reconnecting')
    else if (event === 'connectionRestored') setStatus('joined')
    else if (event === 'videoConferenceFailed' || event === 'errorOccurred') { setStatus('failed'); setError(safeJitsiError(payload)) }
    else if (event === 'participantJoined' && typeof payload?.id === 'string') {
      setParticipants((old) => { const next = new Map(old); next.set(payload.id as string, { name: typeof payload.displayName === 'string' ? payload.displayName : t('Participant') }); setParticipantCount(next.size + 1); return next })
    } else if (event === 'participantLeft' && typeof payload?.id === 'string') {
      setParticipants((old) => { const next = new Map(old); next.delete(payload.id as string); setParticipantCount(Math.max(1, next.size + 1)); return next })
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
    } else if (event === 'participantRoleChanged' || event === 'screenSharingStatusChanged') {
      // Jitsi iframe owns moderation and sharing controls; no claims are inferred from these events.
    }
  }

  if (!joined && !lectureRoute) return null
  const shellClass = lectureRoute
    ? 'relative z-auto min-w-0 bg-canvas pb-[env(safe-area-inset-bottom)] pt-3 touch-pan-y sm:pt-5'
    : 'fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] end-3 z-[120] flex h-[min(78dvh,680px)] min-h-[380px] w-[min(94vw,520px)] flex-col rounded-2xl border border-line bg-canvas p-2 shadow-2xl touch-pan-y sm:end-5 sm:bottom-5 sm:p-3'
  const meetingHeight = lectureRoute ? 'calc(100dvh - 220px)' : 'calc(min(78dvh, 680px) - 156px)'

  if (broadcastMode === 'youtube' && joined && validRoomId(room)) {
    return <YouTubeBroadcast roomId={room} host={host} displayName={host ? 'Coach' : sanitizeDisplayName(name)} lectureRoute={lectureRoute} onLeave={leaveBroadcast} onEnd={leaveBroadcast} onCopyLink={() => void copyLink('youtube')} onReturn={() => navigate(`/live-lecture?live=${encodeURIComponent(room)}&mode=youtube`)} />
  }

  return <section dir={language === 'ar' ? 'rtl' : 'ltr'} className={shellClass} aria-label={t('Live Lecture')}>
    {!lectureRoute && <div className="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm"><strong>{t('Live Lecture')}</strong><div className="flex gap-2"><button className={button} onClick={() => navigate(`/live-lecture?live=${encodeURIComponent(room)}`)}>{t('Return to lecture')}</button><button className={`${button} text-red-200`} onClick={leave}>{t(host && endSupported ? 'End lecture' : 'Leave lecture')}</button></div></div>}
    <main dir={language === 'ar' ? 'rtl' : 'ltr'} className={`space-y-3 touch-pan-y ${lectureRoute ? 'p-1 sm:p-2' : 'min-h-0 flex-1 overflow-y-auto p-1'}`}>
    <PageHeader eyebrow="WORKSPACE · LIVE" title="Live Lecture" description="Share your tactical board with a live class." icon={Radio} meta={joined && status === 'joined' ? <span className="rounded-full border border-turf-400/30 px-3 py-1 text-xs font-bold text-turf-200">{t('LIVE · مباشر')}</span> : undefined}/>
    {!joined ? <Card className="mx-auto max-w-xl p-6">
      {status === 'ended' && <p role="status">{t('Lecture ended')}</p>}
       {!validRoomId(room) ? <><h2 className="text-lg font-semibold">{t('Start a live lecture')}</h2><p className="mt-2 text-sm text-ink-muted">{t('Host access requires a signed-in coach account. The viewer URL never grants host controls.')}</p><div className="mt-5 flex flex-wrap gap-2"><button className={`${button} bg-turf-400 text-ink`} onClick={() => startRoom('interactive')}>{t('Create room')}</button><button className={button} onClick={() => startRoom('youtube')}>{t('Create YouTube broadcast')}</button></div></> : <><h2 className="text-lg font-semibold">{t(broadcastMode === 'youtube' ? 'Join YouTube broadcast' : 'Join live lecture')}</h2><label className="mt-4 block text-sm">{t('Display name')}<input maxLength={40} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2"/></label><p className="mt-2 text-xs text-ink-muted">{t('Your microphone and camera start off. Your name is stored only in this tab.')}</p><div className="mt-4 flex flex-wrap gap-2"><button className={`${button} bg-turf-400 text-ink`} onClick={() => joinRoom(broadcastMode)}>{t(broadcastMode === 'youtube' ? 'Join broadcast' : 'Join room')}</button><button className={button} onClick={() => joinRoom(broadcastMode === 'youtube' ? 'interactive' : 'youtube')}>{t(broadcastMode === 'youtube' ? 'Join interactive lecture' : 'Join YouTube broadcast')}</button>{host && <button className={button} onClick={() => startRoom(broadcastMode)}>{t('Create room')}</button>}</div></>}
    </Card> : <>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface/60 p-3 text-sm"><span aria-live="polite">{t(status === 'joined' ? 'Connected' : status === 'reconnecting' ? 'Reconnecting…' : status === 'ended' ? 'Lecture ended' : status === 'failed' ? 'Connection failed' : 'Connecting…')}</span><span className="text-ink-muted">· {participantCount} {t('participants')}</span>{host && <><button className={button} onClick={() => void copyLink()}><Copy size={15} className="me-2 inline"/>{t('Copy viewer link')}</button><button className={button} aria-pressed={studioVisible} onClick={() => setStudioVisible((value) => !value)}>{t(studioVisible ? 'Hide Tactical Studio' : 'Show Tactical Studio')}</button></>}<button className={`${button} ms-auto text-red-200`} onClick={leave}>{t(host && endSupported ? 'End lecture' : 'Leave lecture')}</button></div>
      {config && <div className="min-h-[420px] w-full touch-pan-y" style={{ height: meetingHeight }}><JitsiMeeting config={config} displayName={host ? 'Coach' : sanitizeDisplayName(name)} language={language} onApi={setApi} onEvent={handleEvent} onLoadError={() => { setStatus('failed'); setError('Jitsi API script failed to load. Check the configured provider and content security policy.') }}/></div>}
      {status !== 'joined' && status !== 'ended' && <p role="status">{t(status === 'failed' ? 'Connection failed' : 'Connecting…')}</p>}
      {config?.publicMode && <p className="text-xs text-amber-300">{t('Public Jitsi is for development only. Do not use it for production or sensitive sessions.')}</p>}
      {host && <p className="text-xs text-ink-muted">{t('Live edits are temporary. Your saved workspace is restored when you leave.')}</p>}
      {host && <div className={studioVisible && lectureRoute ? '' : 'sr-only'} aria-hidden={!studioVisible || !lectureRoute}><StudioPage embedded/></div>}
      <section className="rounded-2xl border border-line bg-surface/70"><p className="p-3 text-sm font-semibold">{t('Participants')} ({participantCount})</p><div className="flex flex-wrap gap-2 border-t border-line p-3">{host && <span className="rounded-lg bg-surface-raised px-3 py-2 text-xs">{t('Coach')}</span>}{[...participants].map(([id, person]) => <span key={id} className="rounded-lg bg-surface-raised px-3 py-2 text-xs"><span>{person.name}</span>{(person.microphoneMuted !== undefined || person.cameraMuted !== undefined || person.handRaised) && <span className="ms-2 text-ink-muted">{person.microphoneMuted ? t('Microphone off') : person.microphoneMuted === false ? t('Microphone on') : ''}{person.cameraMuted ? ` · ${t('Camera off')}` : person.cameraMuted === false ? ` · ${t('Camera on')}` : ''}{person.handRaised ? ` · ${t('Hand raised')}` : ''}</span>}</span>)}</div></section>
    </>}
    {error && <p role="alert" className="text-sm text-amber-300">{t(error)}</p>}
    </main>
  </section>
}
