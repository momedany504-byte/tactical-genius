/**
 * Tablet-only Live Lecture canvas broadcast helpers.
 *
 * Desktop/laptop hosts keep using Jitsi's existing screen-share option. On
 * touch-first devices (iPadOS Safari, Android tablets and phones) getDisplayMedia
 * is missing or restricted, so the board is captured directly from the WebGL
 * canvas and combined with the coach's microphone.
 */

/** Slightly lower than the hidden 30 fps limit on tablets to leave CPU headroom. */
export const TABLET_BROADCAST_FPS = 26
export const MIN_TABLET_BROADCAST_FPS = 24
export const MAX_TABLET_BROADCAST_FPS = 30
/** Desktop capture defaults are untouched; this is only used for explicit non-tablet capture. */
export const DESKTOP_BROADCAST_FPS = 30

export interface TabletBroadcastIdentity {
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
  coarsePointer?: boolean
  /** `false` means the primary pointer has no hover capability. */
  hasHoverPointer?: boolean
  /** Shorter viewport edge; used only to avoid classifying large touch laptops as tablets. */
  viewportShortSide?: number
}

/**
 * Pure device classification shared by the page and unit tests. iPadOS 13+
 * reports a Macintosh UA, so the touch-point check is essential. Windows and
 * ChromeOS touch laptops keep the desktop flow.
 */
export function isTabletBroadcastDevice(input: TabletBroadcastIdentity = {}): boolean {
  const userAgent = (input.userAgent ?? '').toLowerCase()
  const platform = (input.platform ?? '').toLowerCase()
  const multiTouch = (input.maxTouchPoints ?? 0) > 1
  const touchMac = (platform === 'macintel' || userAgent.includes('macintosh')) && multiTouch
  if (/ipad|iphone|ipod/.test(userAgent) || touchMac) return true
  if (userAgent.includes('android')) return true
  const touchFirstSmallScreen = input.coarsePointer === true
    && input.hasHoverPointer === false
    && multiTouch
    && (input.viewportShortSide === undefined || input.viewportShortSide <= 1024)
  const desktopTouchLaptop = /windows|x11|cros|win32/.test(userAgent) || /win32|win64/.test(platform)
  return touchFirstSmallScreen && !desktopTouchLaptop
}

/** Reads the current browser environment, or `false` during SSR/tests without a navigator. */
export function detectTabletBroadcastFromBrowser(): boolean {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  if (!nav) return false
  const userAgent = nav.userAgent ?? ''
  const platform = (nav as Navigator & { platform?: string }).platform ?? ''
  let coarsePointer: boolean | undefined
  let hasHoverPointer: boolean | undefined
  let viewportShortSide: number | undefined
  if (typeof window !== 'undefined') {
    if (typeof window.matchMedia === 'function') {
      coarsePointer = window.matchMedia('(pointer: coarse)').matches
      hasHoverPointer = !window.matchMedia('(hover: none)').matches
    }
    const widths = [window.innerWidth, window.innerHeight].filter((value) => Number.isFinite(value) && value > 0)
    if (widths.length) viewportShortSide = Math.min(...widths)
  }
  return isTabletBroadcastDevice({
    userAgent,
    platform,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    ...(coarsePointer === undefined ? {} : { coarsePointer }),
    ...(hasHoverPointer === undefined ? {} : { hasHoverPointer }),
    ...(viewportShortSide === undefined ? {} : { viewportShortSide }),
  })
}

/** True for iPadOS/iOS Safari, where H.264 in an MP4 container is the safest fallback. */
export function isAppleTouchBroadcastDevice(input: Pick<TabletBroadcastIdentity, 'userAgent' | 'platform' | 'maxTouchPoints'> = {}): boolean {
  const userAgent = (input.userAgent ?? '').toLowerCase()
  const platform = (input.platform ?? '').toLowerCase()
  return /ipad|iphone|ipod/.test(userAgent) || ((platform === 'macintel' || userAgent.includes('macintosh')) && (input.maxTouchPoints ?? 0) > 1)
}

const APPLE_VIDEO_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.4D401E,mp4a.40.2',
  'video/mp4;codecs=h264',
  'video/mp4',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const

const DEFAULT_VIDEO_MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=h264',
  'video/mp4',
] as const

export function broadcastVideoMimeCandidates(appleDevice: boolean): readonly string[] {
  return appleDevice ? APPLE_VIDEO_MIME_CANDIDATES : DEFAULT_VIDEO_MIME_CANDIDATES
}

/**
 * Selects an MP4/H.264 MIME on iPad Safari and WebM on Android/Chrome. When
 * the browser exposes no MediaRecorder probe we still return the platform's
 * first preference so the WebRTC codec preference can be applied safely.
 */
export function selectBroadcastVideoMimeType(options: {
  apple?: boolean
  isTypeSupported?: (mimeType: string) => boolean
} = {}): string | null {
  const candidates = broadcastVideoMimeCandidates(options.apple === true)
  if (typeof options.isTypeSupported === 'function') {
    for (const candidate of candidates) {
      try {
        if (options.isTypeSupported(candidate)) return candidate
      } catch {
        /* Try the next container/codec combination. */
      }
    }
    return null
  }
  return candidates[0] ?? null
}

export type BroadcastVideoCodecFamily = 'h264' | 'vp9' | 'vp8' | 'av1' | null

/** Maps a MIME string (or an RTCRtpCodecCapability mimeType) to a WebRTC codec family. */
export function broadcastCodecFamily(mimeType: string): BroadcastVideoCodecFamily {
  const normalized = mimeType.toLowerCase()
  if (normalized.includes('av01') || normalized.includes('av1')) return 'av1'
  if (normalized.includes('vp09') || normalized.includes('vp9')) return 'vp9'
  if (normalized.includes('vp8')) return 'vp8'
  if (normalized.includes('avc1') || normalized.includes('h264')) return 'h264'
  if (normalized.includes('mp4')) return 'h264'
  if (normalized.includes('webm')) return 'vp8'
  return null
}

/** Tablet broadcasts use 24–30 fps; desktop screen sharing is left at its original settings. */
export function captureFpsForDevice(tablet: boolean): number {
  return tablet ? TABLET_BROADCAST_FPS : DESKTOP_BROADCAST_FPS
}

export interface CanvasCaptureSource {
  captureStream?: (frameRate?: number) => MediaStream
}

export interface CanvasBroadcastCapture {
  stream: MediaStream
  audioTrack: MediaStreamTrack | null
  /** Non-null when the board can stream but microphone permission/device failed. */
  microphoneError: unknown
}

function defaultMicrophoneRequest(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
    return Promise.reject(new Error('Microphone capture is not supported by this browser.'))
  }
  return navigator.mediaDevices.getUserMedia({ audio: true })
}

/**
 * Captures the Three.js canvas directly and combines it with microphone audio.
 * Call this from the click handler: `captureStream` runs synchronously and
 * `getUserMedia` is invoked before the first await so the gesture is preserved.
 * A denied microphone degrades to video-only instead of failing the broadcast.
 */
export async function captureCanvasBroadcast(options: {
  canvas: CanvasCaptureSource
  fps?: number
  withMicrophone?: boolean
  requestMicrophone?: () => Promise<MediaStream>
}): Promise<CanvasBroadcastCapture> {
  const captureStream = options.canvas.captureStream
  if (typeof captureStream !== 'function') {
    throw new Error('This browser cannot capture the 3D canvas for broadcast.')
  }
  const stream = captureStream.call(options.canvas, options.fps ?? TABLET_BROADCAST_FPS)
  const videoTrack = stream.getVideoTracks?.()[0]
  if (!videoTrack) {
    stream.getTracks?.().forEach((track) => track.stop())
    throw new Error('The 3D canvas did not produce a video track.')
  }
  if (options.withMicrophone === false) return { stream, audioTrack: null, microphoneError: null }

  const requestMicrophone = options.requestMicrophone ?? defaultMicrophoneRequest
  try {
    const microphone = await requestMicrophone()
    const audioTrack = microphone.getAudioTracks()[0]
    if (!audioTrack) {
      microphone.getTracks?.().forEach((track) => track.stop())
      return { stream, audioTrack: null, microphoneError: new Error('No microphone audio track was available.') }
    }
    const existingAudio = stream.getAudioTracks?.()[0]
    if (existingAudio) audioTrack.stop()
    else stream.addTrack(audioTrack)
    return { stream, audioTrack: existingAudio ?? audioTrack, microphoneError: null }
  } catch (microphoneError) {
    return { stream, audioTrack: null, microphoneError }
  }
}

export interface ScreenWakeLockSentinelLike {
  readonly released?: boolean
  release?: () => Promise<void>
}

export interface ScreenWakeLockTarget {
  wakeLock?: {
    request?: (type: 'screen') => Promise<ScreenWakeLockSentinelLike>
  }
}

/** Best-effort Screen Wake Lock; unsupported browsers simply return null. */
export async function requestScreenWakeLock(target?: ScreenWakeLockTarget | null): Promise<ScreenWakeLockSentinelLike | null> {
  try {
    const wakeLock = target === undefined
      ? (typeof navigator === 'undefined' ? undefined : (navigator as unknown as ScreenWakeLockTarget).wakeLock)
      : target?.wakeLock
    if (!wakeLock || typeof wakeLock.request !== 'function') return null
    return await wakeLock.request('screen')
  } catch {
    return null
  }
}

export async function releaseScreenWakeLock(sentinel: ScreenWakeLockSentinelLike | null | undefined): Promise<void> {
  try {
    await sentinel?.release?.()
  } catch {
    /* The browser may already have released it when the tab was hidden. */
  }
}
