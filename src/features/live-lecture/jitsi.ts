export type JitsiProvider = 'jaas' | 'self-hosted' | 'public'
export interface JitsiMeetingConfig {
  provider: JitsiProvider; domain: string; externalApiUrl: string; roomName: string; token?: string
  publicMode: boolean; endConferenceSupported: boolean
}
export interface JitsiEvent { [key: string]: unknown }
export interface JitsiApi {
  on(event: string, listener: (payload?: JitsiEvent) => void): void
  off?(event: string, listener: (payload?: JitsiEvent) => void): void
  executeCommand(command: string, ...args: unknown[]): void
  dispose(): void
  getMyUserId?(): string
}
export interface JitsiExternalApiOptions {
  roomName: string; parentNode: HTMLElement; width: string; height: string; jwt?: string; lang: 'ar' | 'en'; userInfo: { displayName: string }
  configOverwrite: { prejoinConfig: { enabled: false }; startWithAudioMuted: true; startWithVideoMuted: true; toolbarButtons: readonly string[] }
  interfaceConfigOverwrite: Record<string, unknown>
  onload?: () => void
}
export type JitsiExternalApiConstructor = new (domain: string, options: JitsiExternalApiOptions) => JitsiApi

declare global { interface Window { JitsiMeetExternalAPI?: JitsiExternalApiConstructor } }

export const JITSI_VIEWER_ID_KEY = 'tactical_genius_jitsi_viewer_id'
let inMemoryViewerId: string | null = null
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

function newUuid(cryptoApi: Crypto): string {
  if (typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  return [...bytes].map((byte, index) => `${[4, 6, 8, 10].includes(index) ? '-' : ''}${byte.toString(16).padStart(2, '0')}`).join('')
}

/** Stable pseudonymous viewer identifier; it has no authorization meaning. */
export function getOrCreateViewerId(storage?: Pick<Storage, 'getItem' | 'setItem'> | null, cryptoApi: Crypto = crypto): string {
  try {
    const target = storage === undefined ? (typeof window === 'undefined' ? null : window.localStorage) : storage
    const saved = target?.getItem(JITSI_VIEWER_ID_KEY)
    if (saved && uuidPattern.test(saved)) { inMemoryViewerId = saved.toLowerCase(); return inMemoryViewerId }
    const created = newUuid(cryptoApi).toLowerCase()
    inMemoryViewerId = created
    target?.setItem(JITSI_VIEWER_ID_KEY, created)
    return created
  } catch {
    if (!inMemoryViewerId || !uuidPattern.test(inMemoryViewerId)) inMemoryViewerId = newUuid(cryptoApi).toLowerCase()
    return inMemoryViewerId
  }
}

const scripts = new Map<string, Promise<JitsiExternalApiConstructor>>()
export function loadJitsiExternalApi(url: string, doc: Document = document, timeoutMs = 15_000): Promise<JitsiExternalApiConstructor> {
  if (typeof window !== 'undefined' && window.JitsiMeetExternalAPI) return Promise.resolve(window.JitsiMeetExternalAPI)
  const existing = scripts.get(url)
  if (existing) return existing
  const promise = new Promise<JitsiExternalApiConstructor>((resolve, reject) => {
    let script = [...doc.querySelectorAll<HTMLScriptElement>('script[data-tg-jitsi-api]')].find((candidate) => candidate.dataset.tgJitsiApi === url) ?? null
    const created = !script
    if (!script) {
      script = doc.createElement('script')
      script.src = url
      script.async = true
      script.dataset.tgJitsiApi = url
    }
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true; clearTimeout(timer)
      script?.removeEventListener('load', onLoad); script?.removeEventListener('error', onError)
      if (error) { if (created) script?.remove(); scripts.delete(url); reject(error); return }
      const api = typeof window !== 'undefined' ? window.JitsiMeetExternalAPI : undefined
      if (api) resolve(api)
      else { if (created) script?.remove(); scripts.delete(url); reject(new Error('Jitsi API did not initialize.')) }
    }
    const onLoad = () => finish()
    const onError = () => finish(new Error('Jitsi API script failed to load.'))
    const timer = setTimeout(() => finish(new Error('Jitsi API script timed out.')), timeoutMs)
    script.addEventListener('load', onLoad, { once: true }); script.addEventListener('error', onError, { once: true })
    if (created) (doc.head ?? doc.documentElement).append(script)
  })
  scripts.set(url, promise)
  return promise
}

export const JITSI_TOOLBAR_BUTTONS = ['microphone', 'camera', 'desktop', 'raisehand', 'participants-pane', 'tileview', 'chat', 'hangup'] as const
export function createJitsiOptions(input: { roomName: string; parentNode: HTMLElement; token?: string; displayName: string; language: 'ar' | 'en'; onload: () => void }): JitsiExternalApiOptions {
  return {
    roomName: input.roomName, parentNode: input.parentNode, width: '100%', height: '100%', ...(input.token ? { jwt: input.token } : {}), lang: input.language,
    userInfo: { displayName: input.displayName },
    configOverwrite: { prejoinConfig: { enabled: false }, startWithAudioMuted: true, startWithVideoMuted: true, toolbarButtons: JITSI_TOOLBAR_BUTTONS },
    // No cross-origin iframe styling or unsupported branding claims.
    interfaceConfigOverwrite: {}, onload: input.onload,
  }
}

export const JITSI_EVENTS = ['videoConferenceJoined', 'videoConferenceLeft', 'readyToClose', 'videoConferenceFailed', 'errorOccurred', 'connectionInterrupted', 'connectionRestored', 'participantJoined', 'participantLeft', 'participantRoleChanged', 'raiseHandUpdated', 'audioMuteStatusChanged', 'videoMuteStatusChanged', 'screenSharingStatusChanged'] as const
export type JitsiEventName = typeof JITSI_EVENTS[number]
export function bindJitsiEvents(api: JitsiApi, onEvent: (event: JitsiEventName, payload?: JitsiEvent) => void): () => void {
  const handlers = JITSI_EVENTS.map((event) => {
    const listener = (payload?: JitsiEvent) => onEvent(event, payload)
    api.on(event, listener)
    return [event, listener] as const
  })
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    handlers.forEach(([event, listener]) => api.off?.(event, listener))
  }
}

export function safeJitsiError(payload?: JitsiEvent): string {
  const error = payload?.error
  if (error && typeof error === 'object' && 'name' in error && typeof error.name === 'string') {
    if (/permission|denied|device/i.test(error.name)) return 'Jitsi device permission failed.'
  }
  return 'Jitsi meeting could not be started. Check provider configuration and try again.'
}
