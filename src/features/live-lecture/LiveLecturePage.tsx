import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, Hand, LockKeyhole, Mic, MicOff, Radio, Video, VideoOff, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { readCloudSession } from '@/services/cloud/client'
import { useLanguage } from '@/services/localization'
import { useStudioStore } from '@/store'
import { StudioPage } from '@/features/studio/StudioPage'
import { LIVE_PARTICIPANT_WARNING_THRESHOLD, createRoomId, sanitizeDisplayName, validRoomId } from './protocol'
import type { BoardSnapshot } from './protocol'
import { RoomSession } from './RoomSession'
import type { Person, LiveStatus } from './RoomSession'
import { LiveBoard } from './LiveBoard'

const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-40'
const nameKey = 'tg:live-name:v1'

export function LiveLecturePage() {
  const { t, language } = useLanguage()
  useDocumentTitle(t('Live Lecture'))
  const [room, setRoom] = useState(() => new URLSearchParams(location.search).get('live') ?? '')
  const [name, setName] = useState(() => { try { return sessionStorage.getItem(nameKey) ?? '' } catch { return '' } })
  const [host, setHost] = useState(() => {
    const id = new URLSearchParams(location.search).get('live') ?? ''
    return validRoomId(id) && readCloudSession()?.user.id === id.split('.')[0]
  })
  const [joined, setJoined] = useState(host)
  const [error, setError] = useState('')
  const [status, setStatus] = useState<LiveStatus>('connecting')
  const [locked, setLocked] = useState(false)
  const [people, setPeople] = useState<Person[]>([])
  const [paused, setPaused] = useState(true)
  const [stripOpen, setStripOpen] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [mediaBusy, setMediaBusy] = useState(false)
  const [audioUnlocked, setAudioUnlocked] = useState(false)
  const [streams, setStreams] = useState<Record<string, MediaStream>>({})
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null)
  const [localId, setLocalId] = useState('')
  const [attempt, setAttempt] = useState(0)
  const runtime = useRef<RoomSession | null>(null)
  const localStream = useRef<MediaStream | null>(null)
  const busy = useRef(false)
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const remoteAudio = useRef(new Map<string, HTMLMediaElement>())
  const threshold = Math.max(2, Math.min(32, Number(import.meta.env.VITE_LIVE_PARTICIPANT_WARNING_THRESHOLD) || LIVE_PARTICIPANT_WARNING_THRESHOLD))

  useEffect(() => {
    if (!joined || !validRoomId(room)) return
    let active = true
    if (host) useStudioStore.getState().beginLiveLecture()
    const session = new RoomSession({ room, host, name: host ? 'Coach' : sanitizeDisplayName(name),
      onPeople: (list) => { if (active) { setPeople(list); setLocalId(session.localId) } },
      onStatus: (value) => { if (active) setStatus(value) },
      onError: (message) => { if (active) setError(message) },
      onLocked: (value) => { if (active) setLocked(value) },
      onBoard: (value) => { if (active) { setSnapshot(value); if (value) setPaused(value.paused) } },
      onStream: (id, stream) => { if (active) setStreams((old) => { const next = { ...old }; if (stream) next[id] = stream; else delete next[id]; return next }) },
      onMute: () => { if (active) setMicOn(false) },
      onEnd: () => { if (active) { setJoined(false); setStatus('ended') } },
    })
    runtime.current = session
    const unsubscribe = host ? useStudioStore.subscribe((next, previous) => {
      if (previous.liveLectureBackup && !next.liveLectureBackup && active) { session.dispose(); setJoined(false) }
    }) : () => undefined
    void session.start()
    return () => {
      active = false; unsubscribe(); session.dispose()
      if (runtime.current === session) runtime.current = null
      if (endTimer.current) clearTimeout(endTimer.current)
      localStream.current?.getTracks().forEach((track) => track.stop()); localStream.current = null
      if (host) useStudioStore.getState().endLiveLecture()
    }
    // Names are fixed for this ephemeral joining session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, host, joined, attempt])

  function startRoom() {
    const session = readCloudSession()
    if (!session) { setError('Sign in to host a live lecture.'); return }
    const id = createRoomId(session.user.id)
    setRoom(id); setHost(true); setJoined(true); setStatus('connecting'); setError(''); setPeople([]); setPaused(true)
    setMicOn(false); setCameraOn(false); setStreams({}); setSnapshot(null); setLocked(false)
    history.replaceState(null, '', `${location.pathname}?live=${id}`)
  }
  function joinRoom() {
    if (!validRoomId(room)) { setError('This live lecture link is invalid.'); return }
    const clean = sanitizeDisplayName(name)
    if (!clean) { setError('Enter a display name to join.'); return }
    setName(clean); try { sessionStorage.setItem(nameKey, clean) } catch { /* memory only */ }
    setHost(false); setJoined(true); setStatus('connecting'); setError(''); setPeople([]); setStreams({}); setSnapshot(null)
    setMicOn(false); setCameraOn(false); setAudioUnlocked(false)
  }
  async function toggleMedia(kind: 'audio' | 'video') {
    const session = runtime.current
    if (!session || busy.current) return
    busy.current = true; setMediaBusy(true)
    try {
      if (!localStream.current) localStream.current = new MediaStream()
      const existing = localStream.current.getTracks().filter((track) => track.kind === kind)
      const enabled = existing.some((track) => track.readyState === 'live' && track.enabled)
      existing.forEach((track) => { track.stop(); localStream.current?.removeTrack(track) })
      if (!enabled) {
        const acquired = await navigator.mediaDevices.getUserMedia({ audio: kind === 'audio' ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true } : false, video: kind === 'video' })
        if (runtime.current !== session) { acquired.getTracks().forEach((track) => track.stop()); return }
        acquired.getTracks().forEach((track) => {
          localStream.current?.addTrack(track)
          track.onended = () => { if (runtime.current === session) { if (kind === 'audio') setMicOn(false); else setCameraOn(false); void session.setMedia(localStream.current) } }
        })
      }
      await session.setMedia(localStream.current)
      if (runtime.current === session) { if (kind === 'audio') setMicOn(!enabled); else setCameraOn(!enabled) }
    } catch { setError(kind === 'audio' ? 'Microphone permission was denied or no microphone is available.' : 'Camera permission was denied or no camera is available.') }
    finally { busy.current = false; setMediaBusy(false) }
  }
  function endOrLeave() {
    if (host && !window.confirm(t('End this lecture for everyone?'))) return
    runtime.current?.end()
    setStatus('ended')
    endTimer.current = setTimeout(() => setJoined(false), 180)
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}?live=${room}`); setError('Viewer link copied.') }
    catch { setError('Could not copy the viewer link. Copy it from the address bar.') }
  }
  function unlockAudio() {
    // Call play on the actual elements synchronously in the user-gesture stack.
    setAudioUnlocked(true)
    remoteAudio.current.forEach((element) => { void element.play().catch(() => setAudioUnlocked(false)) })
  }
  const bindAudio = useCallback((id: string, element: HTMLMediaElement | null) => {
    if (element) remoteAudio.current.set(id, element); else remoteAudio.current.delete(id)
  }, [])
  const audioBlocked = useCallback(() => setAudioUnlocked(false), [])
  const local = people.find((person) => person.key === localId)
  return <main dir={language === 'ar' ? 'rtl' : 'ltr'} className="space-y-5 p-4 sm:p-6">
    <PageHeader eyebrow="WORKSPACE · LIVE" title="Live Lecture" description="Share your tactical board with a live class, with ephemeral audio and no room recording." icon={Radio} meta={joined && status === 'live' ? <span className="rounded-full border border-turf-400/30 px-3 py-1 text-xs font-bold text-turf-200">{t('LIVE · مباشر')}</span> : undefined}/>
    {!joined ? <Card className="mx-auto max-w-xl p-6">
      {status === 'ended' && <p role="status">{t('Lecture ended')}</p>}
      {!validRoomId(room) ? <><h2 className="text-lg font-semibold">{t('Start a live lecture')}</h2><p className="mt-2 text-sm text-ink-muted">{t('Host access requires a signed-in coach account. The viewer URL never grants host controls.')}</p><button className={`${button} mt-5 bg-turf-400 text-ink`} onClick={startRoom}>{t('Create room')}</button></> : <><h2 className="text-lg font-semibold">{t('Join live lecture')}</h2><label className="mt-4 block text-sm">{t('Display name')}<input maxLength={40} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2"/></label><p className="mt-2 text-xs text-ink-muted">{t('Your microphone and camera start off. Your name is stored only in this tab.')}</p><button className={`${button} mt-4 bg-turf-400 text-ink`} onClick={joinRoom}>{t('Join room')}</button>{host && <button className={`${button} ms-2`} onClick={startRoom}>{t('Create room')}</button>}</>}
    </Card> : <>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface/60 p-3 text-sm">
        <span aria-live="polite">{t(status === 'live' ? 'Connected' : status === 'offline' ? 'Reconnecting…' : status === 'ended' ? 'Lecture ended' : 'Connecting…')}</span><span className="text-ink-muted">· {people.length} {t('participants')}</span>
        {status === 'offline' && <button className={button} onClick={() => { setError(''); setStatus('connecting'); setPeople([]); setStreams({}); setSnapshot(null); setMicOn(false); setCameraOn(false); setAttempt((value) => value + 1) }}>{t('Reconnect')}</button>}
        {host && <><button className={button} onClick={() => void copyLink()}><Copy size={15} className="me-2 inline"/>{t('Copy viewer link')}</button><button className={button} onClick={() => runtime.current?.setLocked(!locked)}><LockKeyhole size={15} className="me-2 inline"/>{t(locked ? 'Unlock joining' : 'Lock joining')}</button><button className={button} aria-pressed={!paused} onClick={() => { const next = !paused; setPaused(next); runtime.current?.setPaused(next) }}>{t(paused ? 'Play' : 'Pause')}</button><button className={button} onClick={() => people.filter((person) => person.role === 'viewer').forEach((person) => runtime.current?.moderate(person.key, 'mute'))}>{t('Mute all')}</button></>}
        {!host && <><button className={button} aria-pressed={local?.hand ?? false} onClick={() => runtime.current?.setHand(!local?.hand)}><Hand size={15} className="me-2 inline"/>{t('Raise hand')}</button><button className={button} onClick={() => runtime.current?.requestSnapshot()}>{t('Request fresh snapshot')}</button></>}
        <button className={`${button} ms-auto text-red-200`} onClick={endOrLeave}>{t(host ? 'End lecture' : 'Leave lecture')}</button>
      </div>
      {!host && !snapshot && <p role="status">{t(locked ? 'The coach has paused joining. Try again later.' : status === 'offline' ? 'Host disconnected. Waiting for the coach to reconnect…' : 'Waiting for the host board snapshot')}</p>}
      <p className="text-xs text-ink-muted">{t('Cameras off is recommended as attendance grows. Peer-to-peer audio/video may need an authorized TURN service when networks block direct connections.')}</p>
      {people.length >= threshold && <p role="status" className="text-sm text-amber-300">{t('Performance warning: peer-to-peer media can become unreliable as attendance grows. Keep cameras off; consider a managed SFU for larger classes.')}</p>}
      {host ? <><p className="text-xs text-ink-muted">{t('Live edits are temporary. Your saved workspace is restored when you leave.')}</p><StudioPage embedded simulationFrame={snapshot?.simulationFrame}/></> : snapshot ? <><LiveBoard workspace={snapshot.workspace} simulationFrame={snapshot.simulationFrame}/><p className="text-xs text-ink-muted">{t(paused ? 'Playback paused' : 'Playback playing')}</p></> : <Card className="grid min-h-80 place-items-center p-4">{t('Waiting for the host board snapshot')}</Card>}
      <section className="rounded-2xl border border-line bg-surface/70"><button className="flex w-full items-center justify-between p-3 text-start text-sm font-semibold" aria-expanded={stripOpen} onClick={() => setStripOpen((value) => !value)}>{t('Participants')} ({people.length})<span>{stripOpen ? '−' : '+'}</span></button>
        {stripOpen && <div className="flex gap-3 overflow-x-auto border-t border-line p-3">{people.map((person) => <div key={person.key} className="min-w-32 rounded-xl bg-surface-raised p-3 text-xs"><div className="font-semibold">{person.role === 'host' ? t('Coach') : person.name}</div><div className="mt-2 flex gap-2" aria-label={t('Participant media status')}><span title={t(person.mic ? 'Microphone on' : 'Microphone off')}>{person.mic ? <Mic size={14}/> : <MicOff size={14}/>}</span><span title={t(person.camera ? 'Camera on' : 'Camera off')}>{person.camera ? <Video size={14}/> : <VideoOff size={14}/>}</span>{person.hand && <span title={t('Hand raised')}><Hand size={14} className="text-amber-300"/></span>}</div>{host && person.role === 'viewer' && <div className="mt-2 flex gap-2"><button className="text-amber-200" onClick={() => runtime.current?.moderate(person.key, 'mute')}>{t('Mute')}</button><button className="text-red-200" onClick={() => { if (window.confirm(t('Remove this participant? They may rejoin with a new session.'))) runtime.current?.moderate(person.key, 'kick') }}><X size={13} className="me-1 inline"/>{t('Remove')}</button></div>}{streams[person.key] && person.camera && <RemoteVideo stream={streams[person.key]}/>}</div>)}</div>}
      </section>
      <div className="sr-only" aria-label={t('Remote participant audio')}>{Object.entries(streams).map(([id, stream]) => <RemoteAudio key={id} id={id} stream={stream} bind={bindAudio} onBlocked={audioBlocked}/>)}</div>
      <div className="flex flex-wrap gap-2"><button className={button} disabled={mediaBusy} aria-pressed={micOn} onClick={() => void toggleMedia('audio')}>{micOn ? <MicOff size={16} className="me-2 inline"/> : <Mic size={16} className="me-2 inline"/>}{t(micOn ? 'Turn microphone off' : 'Turn microphone on')}</button><button className={button} disabled={mediaBusy} aria-pressed={cameraOn} onClick={() => void toggleMedia('video')}>{cameraOn ? <VideoOff size={16} className="me-2 inline"/> : <Video size={16} className="me-2 inline"/>}{t(cameraOn ? 'Turn camera off' : 'Turn camera on')}</button>{!audioUnlocked && <button className={button} onClick={unlockAudio}>{t('Tap to join audio')}</button>}</div>
      <p className="text-xs text-ink-muted">{t('Mute controls are application-level requests. A modified client can still change its own device state.')}</p>
      <p className="text-xs text-ink-muted">{t('Removal blocks the current session only. Anyone with the link may rejoin in a new session.')}</p>
    </>}
    {error && <p role="status" className="text-sm text-amber-300">{t(error)}</p>}
  </main>
}

function RemoteAudio({ id, stream, bind, onBlocked }: { id: string; stream: MediaStream; bind: (id: string, element: HTMLMediaElement | null) => void; onBlocked: () => void }) {
  const element = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const audio = element.current
    if (!audio) return
    audio.srcObject = stream; bind(id, audio)
    void audio.play().catch(onBlocked)
    return () => { audio.pause(); audio.srcObject = null; bind(id, null) }
  }, [id, stream, bind, onBlocked])
  return <audio ref={element} autoPlay playsInline/>
}

function RemoteVideo({ stream }: { stream: MediaStream | undefined }) {
  const { t } = useLanguage()
  const element = useRef<HTMLVideoElement>(null)
  useEffect(() => { const video = element.current; if (!video) return; video.srcObject = stream ?? null; return () => { video.srcObject = null } }, [stream])
  return <video ref={element} autoPlay playsInline muted aria-label={t('Participant camera')} className="mt-2 w-28 rounded-lg"/>
}
