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
  configOverwrite: JitsiConfigOverwrite
  interfaceConfigOverwrite: Record<string, unknown>
  onload?: () => void
}
export type JitsiExternalApiConstructor = new (domain: string, options: JitsiExternalApiOptions) => JitsiApi

export interface JitsiFilmstripConfig {
  disabled?: boolean
  disableStageFilmstrip?: boolean
  disableTopPanel?: boolean
}

export interface JitsiConfigOverwrite {
  prejoinConfig: { enabled: boolean }
  startWithAudioMuted: boolean
  startWithVideoMuted: boolean
  toolbarButtons: readonly string[]
  enableAutomaticReconnect: boolean
  disableDeepLinking: boolean
  enableWelcomePage: boolean
  hideConferenceSubject: boolean
  hideConferenceTimer: boolean
  hideParticipantsStats: boolean
  disableInviteFunctions: boolean
  /** Keep the stage layout by default instead of tile view. */
  disableTileView: boolean
  tileView: { disabled: boolean }
  filmstrip: JitsiFilmstripConfig
}

export interface JitsiClientEnvironment {
  VITE_JITSI_DOMAIN?: string
  VITE_JITSI_DEV_DOMAIN?: string
  JITSI_DOMAIN?: string
}

export const DEFAULT_JITSI_DOMAIN = 'meet.jit.si'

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
      else { if (created) script?.remove(); scripts.delete(url); reject(new Error('The video room could not be started. Please try again.')) }
    }
    const onLoad = () => finish()
    const onError = () => finish(new Error('The video room could not load. Please check your connection and try again.'))
    const timer = setTimeout(() => finish(new Error('The video room could not load. Please check your connection and try again.')), timeoutMs)
    script.addEventListener('load', onLoad, { once: true }); script.addEventListener('error', onError, { once: true })
    if (created) (doc.head ?? doc.documentElement).append(script)
  })
  scripts.set(url, promise)
  return promise
}

export const JITSI_TOOLBAR_BUTTONS = ['microphone', 'camera', 'desktop', 'participants-pane', 'hangup'] as const

/** Accepts a host or a full URL in an env value while keeping only a safe hostname. */
export function normalizeJitsiDomain(value: string | undefined): string | null {
  if (typeof value !== 'string') return null
  let candidate = value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase()
  if (!candidate) return null
  candidate = candidate.replace(/:\d+$/, '')
  if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(candidate) || candidate.includes('..')) return null
  return candidate
}

/** Client domain override: VITE_JITSI_DOMAIN, then legacy env names, then meet.jit.si. */
export function resolveJitsiDomain(env?: JitsiClientEnvironment): string {
  const source = env ?? (import.meta.env as unknown as JitsiClientEnvironment)
  return normalizeJitsiDomain(source.VITE_JITSI_DOMAIN)
    ?? normalizeJitsiDomain(source.JITSI_DOMAIN)
    ?? normalizeJitsiDomain(source.VITE_JITSI_DEV_DOMAIN)
    ?? DEFAULT_JITSI_DOMAIN
}

export function jitsiRoomName(roomId: string): string {
  return `tactical-genius-${roomId.split('.')[1] ?? roomId}`
}

/** Default public Jitsi meeting configuration used when no managed provider is configured. */
export function publicJitsiConfig(roomId: string, env?: JitsiClientEnvironment): JitsiMeetingConfig {
  const domain = resolveJitsiDomain(env)
  return {
    provider: 'public',
    domain,
    externalApiUrl: `https://${domain}/external_api.js`,
    roomName: jitsiRoomName(roomId),
    publicMode: true,
    endConferenceSupported: false,
  }
}

/** Direct browser URL for the corner "Open in New Tab" fallback and Rejoin links. */
export function jitsiRoomUrl(config: Pick<JitsiMeetingConfig, 'domain' | 'roomName'>): string {
  const domain = normalizeJitsiDomain(config.domain) ?? DEFAULT_JITSI_DOMAIN
  const roomPath = config.roomName.split('/').filter(Boolean).map((part) => encodeURIComponent(part)).join('/')
  return `https://${domain}/${roomPath}`
}

export const jitsiRejoinUrl = jitsiRoomUrl

/**
 * Filmstrip defaults shared with the runtime "hide filmstrip" command: the stage
 * layout keeps one large tile, and no extra stage filmstrip/top panel competes
 * with a screen share.
 */
export const JITSI_FILMSTRIP_CONFIG: JitsiFilmstripConfig = { disabled: false, disableStageFilmstrip: true, disableTopPanel: true }

/** Partial config for Jitsi's `overwriteConfig` command, used for Focus/mini filmstrip suppression. */
export function filmstripOverwriteConfig(hidden: boolean): { filmstrip: JitsiConfigOverwrite['filmstrip'] } {
  return { filmstrip: { ...JITSI_FILMSTRIP_CONFIG, disabled: hidden } }
}

export function createJitsiOptions(input: { roomName: string; parentNode: HTMLElement; token?: string; displayName: string; language: 'ar' | 'en'; onload: () => void }): JitsiExternalApiOptions {
  return {
    roomName: input.roomName, parentNode: input.parentNode, width: '100%', height: '100%', ...(input.token ? { jwt: input.token } : {}), lang: input.language,
    userInfo: { displayName: input.displayName },
    configOverwrite: {
      prejoinConfig: { enabled: false },
      startWithAudioMuted: true,
      startWithVideoMuted: true,
      toolbarButtons: JITSI_TOOLBAR_BUTTONS,
      enableAutomaticReconnect: true,
      disableDeepLinking: true,
      enableWelcomePage: false,
      hideConferenceSubject: true,
      hideConferenceTimer: true,
      hideParticipantsStats: true,
      disableInviteFunctions: true,
      // Viewers default to the stage/focus layout: tile view never auto-enables and
      // the filmstrip leaves no empty stage strip when a screen share is active.
      disableTileView: true,
      tileView: { disabled: true },
      filmstrip: JITSI_FILMSTRIP_CONFIG,
    },
    interfaceConfigOverwrite: {
      SHOW_JITSI_WATERMARK: false,
      SHOW_WATERMARK_FOR_GUESTS: false,
      SHOW_BRAND_WATERMARK: false,
      DISABLE_JOIN_LEAVE_NOTIFICATIONS: true,
      HIDE_INVITE_MORE_HEADER: true,
      TOOLBAR_ALWAYS_VISIBLE: false,
      MOBILE_APP_PROMO: false,
      SHOW_CHROME_EXTENSION_BANNER: false,
      filmStripOnly: false,
      AUTO_PIN_LATEST_SCREEN_SHARE: 'remote-only',
      DEFAULT_BACKGROUND: '#000000',
    },
    onload: input.onload,
  }
}

export const JITSI_EVENTS = ['videoConferenceJoined', 'videoConferenceLeft', 'readyToClose', 'videoConferenceFailed', 'errorOccurred', 'connectionInterrupted', 'connectionRestored', 'participantJoined', 'participantLeft', 'participantRoleChanged', 'raiseHandUpdated', 'audioMuteStatusChanged', 'videoMuteStatusChanged', 'screenSharingStatusChanged', 'contentSharingParticipantsChanged', 'filmstripDisplayChanged', 'tileViewChanged'] as const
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
    if (/permission|denied|device/i.test(error.name)) return 'Camera or microphone permission was denied.'
  }
  return 'The video room could not be started. Please try again.'
}
