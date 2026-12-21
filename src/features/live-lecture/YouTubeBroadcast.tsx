import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Copy, Maximize, MessageCircle, Pause, Play, Radio, Users, Volume2, VolumeX } from 'lucide-react'
import { RealtimeClient } from '@supabase/realtime-js'
import type { RealtimeChannel } from '@supabase/realtime-js'
import { PageHeader } from '@/components/ui/PageHeader'
import { readCloudSession } from '@/services/cloud/client'
import { getCloudConfig } from '@/services/cloud/config'
import { useLanguage } from '@/services/localization'
import { broadcastTopic, BROADCAST_CHAT_MAX_LENGTH, canManageBroadcast, hostBroadcastTopic, parseYouTubeUrl, validateBroadcastChatMessage, YOUTUBE_ID_PATTERN } from './broadcast'
import type { BroadcastChatMessage } from './broadcast'
import { getOrCreateViewerId } from './jitsi'

declare global {
  interface Window {
    YT?: { Player: new (element: HTMLElement, options: YouTubePlayerOptions) => YouTubePlayer }
    onYouTubeIframeAPIReady?: () => void
  }
}
interface YouTubePlayerOptions { videoId: string; host?: string; playerVars?: Record<string, number>; events?: { onReady?: (event: { target: YouTubePlayer }) => void; onStateChange?: (event: { data: number }) => void; onAutoplayBlocked?: () => void } }
interface YouTubePlayer { playVideo(): void; pauseVideo(): void; mute(): void; unMute(): void; isMuted(): boolean; getPlayerState(): number; loadVideoById(videoId: string): void; destroy(): void; getIframe(): HTMLIFrameElement }
interface Attendee { key: string; name: string; videoId?: string }
interface Props { roomId: string; host: boolean; displayName: string; lectureRoute: boolean; onLeave: () => void; onEnd: () => void; onCopyLink: () => void; onReturn: () => void; }

const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-40'
const ytScripts = new Map<string, Promise<void>>()
const playerStates = { playing: 1, paused: 2, ended: 0 }

function loadYouTubeApi(): Promise<void> {
  if (typeof window !== 'undefined' && window.YT?.Player) return Promise.resolve()
  const existing = ytScripts.get('youtube')
  if (existing) return existing
  const promise = new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady
    const timer = window.setTimeout(() => { window.onYouTubeIframeAPIReady = previous; ytScripts.delete('youtube'); reject(new Error('YouTube Player API timed out.')) }, 15000)
    window.onYouTubeIframeAPIReady = () => { window.clearTimeout(timer); window.onYouTubeIframeAPIReady = previous; resolve() }
    const script = document.querySelector<HTMLScriptElement>('script[data-tg-youtube-api]') ?? document.createElement('script')
    if (!script.src) { script.src = 'https://www.youtube.com/iframe_api'; script.async = true; script.dataset.tgYoutubeApi = '1'; (document.head ?? document.documentElement).append(script) }
  })
  ytScripts.set('youtube', promise)
  return promise
}

function safeName(value: string): string {
  return value.trim().slice(0, 40)
}

function readPresence(channel: RealtimeChannel): Attendee[] {
  const state = channel.presenceState<Record<string, unknown>>()
  return Object.entries(state).flatMap(([key, entries]) => {
    const first = entries[0]
    return first && typeof first.name === 'string' ? [{ key, name: first.name, ...(typeof first.videoId === 'string' ? { videoId: first.videoId } : {}) }] : []
  })
}

export function YouTubeBroadcast({ roomId, host, displayName, lectureRoute, onLeave, onEnd, onCopyLink, onReturn }: Props) {
  const { t, language } = useLanguage()
  const session = readCloudSession()
  const cloudConfig = getCloudConfig()
  const cloudUrl = cloudConfig?.url ?? ''
  const cloudAnonKey = cloudConfig?.anonKey ?? ''
  const localUserId = host && session?.user.id ? session.user.id : getOrCreateViewerId()
  const hostAuthorized = canManageBroadcast(roomId, host ? session?.user.id : undefined)
  const authorizationError = host && !hostAuthorized ? 'Only the signed-in room owner can manage this broadcast.' : ''
  const configurationError = !cloudConfig ? 'Live broadcast needs Supabase to be configured.' : ''
  const [videoInput, setVideoInput] = useState('')
  const [videoId, setVideoId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [attendees, setAttendees] = useState<Attendee[]>([])
  const [messages, setMessages] = useState<BroadcastChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'error'>('connecting')
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState<'chat' | 'participants'>('chat')
  const [pipMinimized, setPipMinimized] = useState(false)
  const [compactChatOpen, setCompactChatOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const lectureRouteRef = useRef(lectureRoute)
  useEffect(() => { lectureRouteRef.current = lectureRoute }, [lectureRoute])
  const playerMount = useRef<HTMLDivElement>(null)
  const player = useRef<YouTubePlayer | null>(null)
  const channel = useRef<RealtimeChannel | null>(null)
  const hostChannel = useRef<RealtimeChannel | null>(null)
  const client = useRef<RealtimeClient | null>(null)
  const lastSent = useRef(0)
  const seenMessages = useRef(new Set<string>())

  useEffect(() => {
    if (authorizationError || !cloudUrl || !cloudAnonKey) return
    let cancelled = false
    const controller = new AbortController()
    void (async () => {
      try {
        const auth = readCloudSession()
        const response = await fetch('/api/broadcast-capability', { method: 'POST', headers: { 'content-type': 'application/json', ...(auth?.access_token ? { authorization: `Bearer ${auth.access_token}` } : {}) }, body: JSON.stringify({ lectureId: roomId, role: host ? 'host' : 'viewer' }), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal })
        if (!response.ok) throw new Error('Live broadcast authorization failed.')
        const capability = await response.json() as { token?: unknown }
        if (typeof capability.token !== 'string') throw new Error('Live broadcast authorization was invalid.')
        if (cancelled) return
        const realtime = new RealtimeClient(`${cloudUrl.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: cloudAnonKey }, accessToken: async () => capability.token as string })
        await realtime.setAuth(capability.token)
        client.current = realtime
        const base = realtime.channel(broadcastTopic(roomId), { config: { private: true, broadcast: { ack: true }, presence: { key: localUserId } } })
        const hostUpdates = realtime.channel(hostBroadcastTopic(roomId), { config: { private: true, broadcast: { ack: true } } })
        channel.current = base; hostChannel.current = hostUpdates
        base.on('presence', { event: 'sync' }, () => {
          const next = readPresence(base)
          setAttendees(next)
          if (!host) {
            const hostPresence = next.find((attendee) => attendee.videoId)
            if (hostPresence?.videoId && YOUTUBE_ID_PATTERN.test(hostPresence.videoId)) setVideoId(hostPresence.videoId)
          }
        })
        hostUpdates.on('broadcast', { event: 'broadcast:update' }, ({ payload }) => {
          if (host || typeof payload?.videoId !== 'string' || !YOUTUBE_ID_PATTERN.test(payload.videoId)) return
          setVideoId(payload.videoId); setVideoInput(`https://youtu.be/${payload.videoId}`)
        })
        hostUpdates.on('broadcast', { event: 'broadcast:end' }, () => { if (!host) onEnd() })
        hostUpdates.on('broadcast', { event: 'chat' }, ({ payload }) => {
          if (typeof payload?.id !== 'string' || typeof payload.text !== 'string' || typeof payload.name !== 'string') return
          const text = validateBroadcastChatMessage(payload.text)
          if (!text || seenMessages.current.has(payload.id)) return
          seenMessages.current.add(payload.id)
          setMessages((old) => [...old, { id: payload.id, text, name: safeName(payload.name), senderId: roomId.split('.')[0]!, sentAt: Number(payload.sentAt) || Date.now(), verifiedCoach: true }].slice(-100))
          if (!lectureRouteRef.current) setUnreadCount((count) => count + 1)
        })
        base.on('broadcast', { event: 'chat' }, ({ payload }) => {
          if (typeof payload?.id !== 'string' || typeof payload.text !== 'string' || typeof payload.name !== 'string') return
          const text = validateBroadcastChatMessage(payload.text)
          if (!text || seenMessages.current.has(payload.id)) return
          seenMessages.current.add(payload.id)
          setMessages((old) => [...old, { id: payload.id, text, name: safeName(payload.name), senderId: typeof payload.senderId === 'string' ? payload.senderId : '', sentAt: Number(payload.sentAt) || Date.now(), verifiedCoach: false }].slice(-100))
          if (!lectureRouteRef.current) setUnreadCount((count) => count + 1)
        })
        const statuses = await Promise.all([subscribe(base), subscribe(hostUpdates)])
        if (cancelled || statuses.some((value) => !value)) return
        await base.track({ name: safeName(displayName), role: host ? 'host' : 'viewer', videoId: host ? videoId : null })
        setAttendees(readPresence(base)); setConnection('connected')
        if (host && videoId) await hostUpdates.send({ type: 'broadcast', event: 'broadcast:update', payload: { videoId } })
      } catch (reason) {
        if (!cancelled) { setConnection('error'); setError(reason instanceof Error ? reason.message : 'Live broadcast connection failed.') }
      }
    })()
    return () => { cancelled = true; controller.abort(); void channel.current?.untrack(); if (client.current) { if (channel.current) void client.current.removeChannel(channel.current); if (hostChannel.current) void client.current.removeChannel(hostChannel.current); client.current.disconnect() } channel.current = null; hostChannel.current = null; client.current = null }
    function subscribe(next: RealtimeChannel): Promise<boolean> { return new Promise((resolve) => next.subscribe((status) => { if (status === 'SUBSCRIBED') resolve(true); else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) resolve(false) })) }
  // The channel is intentionally created once for the active lecture.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorizationError, cloudAnonKey, cloudUrl, host, localUserId, roomId])

  useEffect(() => {
    if (!host || !channel.current || connection !== 'connected') return
    void channel.current.track({ name: safeName(displayName), role: 'host', videoId })
  }, [displayName, host, videoId, connection])

  useEffect(() => {
    if (!videoId || !playerMount.current) return
    let disposed = false
    void loadYouTubeApi().then(() => {
      if (disposed || !playerMount.current || !window.YT?.Player) return
      if (player.current) { player.current.loadVideoById(videoId); return }
      player.current = new window.YT.Player(playerMount.current, { host: 'https://www.youtube-nocookie.com', videoId, playerVars: { controls: 0, rel: 0, modestbranding: 1, playsinline: 1, enablejsapi: 1 }, events: {
        onReady: ({ target }) => { const iframe = target.getIframe(); iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen'); iframe.allowFullscreen = true; iframe.referrerPolicy = 'strict-origin-when-cross-origin'; target.mute(); setMuted(true); try { target.playVideo() } catch { setAutoplayBlocked(true) } },
        onStateChange: ({ data }) => { setPlaying(data === playerStates.playing); if (data === playerStates.ended) setPlaying(false) },
        onAutoplayBlocked: () => setAutoplayBlocked(true),
      } })
    }).catch(() => setError('YouTube could not be loaded. Check your connection and try again.'))
    return () => { disposed = true }
  }, [videoId])

  useEffect(() => () => {
    player.current?.destroy()
    player.current = null
  }, [])

  function publishVideo() {
    if (!hostAuthorized) { setError('Only the signed-in room owner can manage this broadcast.'); return }
    const parsed = parseYouTubeUrl(videoInput)
    if (!parsed) { setError('Enter a valid YouTube watch, youtu.be, live, or embed URL.'); return }
    setVideoId(parsed.id); setError(''); void hostChannel.current?.send({ type: 'broadcast', event: 'broadcast:update', payload: { videoId: parsed.id } })
  }
  async function sendChat() {
    const text = validateBroadcastChatMessage(chatInput)
    if (!text) { setError(`Chat messages must be 1–${BROADCAST_CHAT_MAX_LENGTH} characters.`); return }
    if (Date.now() - lastSent.current < 1000) { setError('Please wait before sending another message.'); return }
    lastSent.current = Date.now(); setChatInput(''); setError('')
    const message = { id: crypto.randomUUID(), text, name: safeName(displayName), senderId: localUserId, sentAt: Date.now() }
    seenMessages.current.add(message.id)
    setMessages((old) => [...old, { ...message, verifiedCoach: hostAuthorized }].slice(-100))
    await (hostAuthorized ? hostChannel.current : channel.current)?.send({ type: 'broadcast', event: 'chat', payload: message })
  }
  function togglePlay() { if (!player.current) return; if (playing) player.current.pauseVideo(); else { player.current.playVideo(); setAutoplayBlocked(false) } }
  function toggleMute() { if (!player.current) return; if (muted) { player.current.unMute(); setMuted(false); setAutoplayBlocked(false) } else { player.current.mute(); setMuted(true) } }
  function fullscreen() { const iframe = player.current?.getIframe(); if (iframe?.requestFullscreen) void iframe.requestFullscreen() }
  function endBroadcast() { if (!hostAuthorized || !window.confirm(t('End this lecture for everyone?'))) return; void hostChannel.current?.send({ type: 'broadcast', event: 'broadcast:end', payload: {} }); onEnd() }

  const compact = !lectureRoute
  const playerAspect = 'aspect-video'
  const compactUnread = Math.min(unreadCount, 99)
  const compactMessages = messages.slice(-4)
  const fullBroadcast = <>
    <PageHeader eyebrow="WORKSPACE · LIVE" title={t('YouTube Broadcast Mode')} description={t('Watch the coach broadcast with live chat and presence.')} icon={Radio} meta={connection === 'connected' ? <span className="rounded-full border border-turf-400/30 px-3 py-1 text-xs font-bold text-turf-200">{t('LIVE · مباشر')}</span> : undefined}/>
    {hostAuthorized && <div className="rounded-2xl border border-line bg-surface/70 p-3"><label className="block text-sm font-semibold">{t('Unlisted YouTube Live URL')}<input value={videoInput} onChange={(event) => setVideoInput(event.target.value)} placeholder="https://youtube.com/watch?v=..." className="mt-2 w-full rounded-xl border border-line bg-canvas px-3 py-2" inputMode="url"/></label><button className={`${button} mt-3 bg-turf-400 text-ink`} onClick={publishVideo}>{t('Publish broadcast')}</button></div>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(280px,1fr)]">
      <div className="min-w-0"><div className={`${collapsed ? 'hidden ' : ''}relative w-full overflow-visible rounded-2xl bg-black ${playerAspect}`}><div ref={playerMount} className="absolute inset-0 h-full w-full"/><div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10"><button className="rounded-lg bg-black/60 p-2 text-white" onClick={togglePlay} aria-label={playing ? t('Pause broadcast') : t('Play broadcast')}>{playing ? <Pause size={16}/> : <Play size={16}/>}</button><button className="rounded-lg bg-black/60 p-2 text-white" onClick={toggleMute} aria-label={muted ? t('Unmute broadcast') : t('Mute broadcast')}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}</button><button className="ms-auto rounded-lg bg-black/60 p-2 text-white" onClick={fullscreen} aria-label={t('Fullscreen')}><Maximize size={16}/></button></div>{autoplayBlocked && <button className="absolute inset-0 m-auto h-fit w-fit rounded-xl bg-turf-400 px-4 py-3 font-semibold text-ink" onClick={() => { toggleMute(); player.current?.playVideo(); setAutoplayBlocked(false) }}>{t('Tap to play and unmute')}</button>}{!videoId && <div className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-ink-muted">{t('The coach has not published the broadcast yet.')}</div>}</div>{hostAuthorized && <button className={`${button} mt-2`} onClick={() => setCollapsed((value) => !value)}>{t(collapsed ? 'Show video preview' : 'Hide video preview')}</button>}</div>
      <aside className="min-w-0 rounded-2xl border border-line bg-surface/70"><div className="flex gap-2 border-b border-line p-2"><button className={`${button} flex-1 lg:hidden`} aria-pressed={activeTab === 'chat'} onClick={() => setActiveTab('chat')}><MessageCircle size={15} className="me-1 inline"/>{t('Live Chat')}</button><button className={`${button} flex-1 lg:hidden`} aria-pressed={activeTab === 'participants'} onClick={() => setActiveTab('participants')}><Users size={15} className="me-1 inline"/>{t('Participants')} ({attendees.length})</button></div><div className={`${activeTab === 'chat' ? '' : 'hidden'} p-3 lg:block`}><h2 className="text-sm font-semibold">{t('Live Chat')}</h2><div className="mt-2 max-h-64 space-y-2 overflow-y-auto" aria-live="polite">{messages.map((message) => <p key={message.id} className="text-sm"><span className="font-semibold">{message.verifiedCoach ? <><span className="me-1 rounded bg-turf-400 px-1.5 py-0.5 text-[10px] text-ink">{t('Coach')}</span>{message.name}</> : message.name}:</span> <span>{message.text}</span></p>)}</div><div className="mt-3 flex gap-2"><input value={chatInput} maxLength={BROADCAST_CHAT_MAX_LENGTH} onChange={(event) => setChatInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void sendChat() }} placeholder={t('Write a message…')} className="min-w-0 flex-1 rounded-lg border border-line bg-canvas px-2 py-2 text-sm"/><button className={button} onClick={() => void sendChat()}>{t('Send')}</button></div></div><div className={`${activeTab === 'participants' ? '' : 'hidden'} p-3 lg:block`}><h2 className="text-sm font-semibold">{t('Participants')} ({attendees.length})</h2><ul className="mt-2 space-y-1 text-sm">{attendees.map((attendee) => <li key={attendee.key}>{attendee.name}</li>)}</ul></div></aside>
    </div>
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted"><span>{connection === 'connected' ? t('Realtime connected') : connection === 'connecting' ? t('Connecting to live chat…') : t('Live chat connection failed')}</span><span>· {attendees.length} {t('viewers')}</span><button className={button} onClick={onCopyLink}><Copy size={15} className="me-1 inline"/>{t('Copy viewer link')}</button><button className={`${button} ms-auto text-red-200`} onClick={hostAuthorized ? endBroadcast : onLeave}>{t(hostAuthorized ? 'End lecture' : 'Leave lecture')}</button></div>
    {(error || authorizationError || configurationError) && <p role="alert" className="text-sm text-amber-300">{t(error || authorizationError || configurationError)}</p>}
  </>
  return <section dir={language === 'ar' ? 'rtl' : 'ltr'} className={compact ? 'fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[120] flex justify-start pointer-events-none sm:inset-x-auto sm:start-3 sm:bottom-[calc(1rem+env(safe-area-inset-bottom))]' : 'min-w-0 space-y-4 px-2 pb-[env(safe-area-inset-bottom)] pt-3 sm:px-4 sm:pt-5'} aria-label={t('YouTube Broadcast Mode')}>
    {compact && !pipMinimized && <div className="relative max-w-full pointer-events-auto">
      {compactChatOpen && <div className="absolute bottom-full start-0 mb-2 w-[min(90vw,320px)] rounded-xl border border-line bg-canvas p-2 text-xs shadow-xl" role="status"><div className="max-h-32 space-y-1 overflow-y-auto">{compactMessages.length ? compactMessages.map((message) => <p key={message.id} className="truncate"><strong>{message.verifiedCoach ? `${t('Coach')} · ` : ''}{message.name}:</strong> {message.text}</p>) : <p className="text-ink-muted">{t('No chat messages yet.')}</p>}</div><button className="mt-2 text-turf-300 underline" onClick={() => { setCompactChatOpen(false); onReturn() }}>{t('Open live chat')}</button></div>}
      <div className="flex max-w-[calc(100vw-1.5rem)] items-center gap-1 overflow-x-auto rounded-full border border-line bg-canvas/95 px-2 py-1.5 text-xs shadow-lg backdrop-blur sm:gap-2 sm:px-3">
        <span className="flex shrink-0 items-center gap-1 font-bold text-red-200"><span className="h-2 w-2 animate-pulse rounded-full bg-red-400" aria-hidden="true"/>LIVE</span>
        <span className="shrink-0 text-ink-muted">· {attendees.length} {t('viewers')}</span>
        <button className="relative shrink-0 rounded-full p-1.5 text-ink-muted hover:bg-surface-raised" onClick={() => { setCompactChatOpen((open) => !open); setUnreadCount(0) }} aria-label={t(compactChatOpen ? 'Close live chat' : 'Open live chat')} aria-pressed={compactChatOpen}><MessageCircle size={15}/>{compactUnread > 0 && <span className="absolute -end-1 -top-1 min-w-4 rounded-full bg-turf-400 px-1 text-center text-[10px] font-bold text-ink">{compactUnread}</span>}</button>
        <button className="shrink-0 rounded-full border border-line px-2 py-1 font-semibold hover:bg-surface-raised" onClick={() => { setCompactChatOpen(false); onReturn() }}>{t('Return to lecture')}</button>
        <button className="shrink-0 rounded-full border border-red-300/30 px-2 py-1 text-red-200 hover:bg-red-950/30" onClick={hostAuthorized ? endBroadcast : onLeave}>{t(hostAuthorized ? 'End lecture' : 'Leave lecture')}</button>
        <button className="shrink-0 rounded-full p-1.5 text-ink-muted hover:bg-surface-raised" onClick={() => setPipMinimized(true)} aria-label={t('Minimize broadcast')} title={t('Minimize broadcast')}><ChevronDown size={15}/></button>
      </div>
    </div>}
    {compact && pipMinimized && <button className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border border-line bg-canvas/95 shadow-lg backdrop-blur" onClick={() => setPipMinimized(false)} aria-label={t('Restore broadcast')} title={t('Restore broadcast')}><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-400" aria-hidden="true"/></button>}
    <div aria-hidden={compact} className={compact ? 'pointer-events-none absolute h-px w-px overflow-hidden opacity-0' : ''}>{fullBroadcast}</div>
  </section>
}
