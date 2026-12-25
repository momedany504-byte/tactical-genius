import { describe, expect, it, vi } from 'vitest'
import {
  DESKTOP_BROADCAST_FPS,
  TABLET_BROADCAST_FPS,
  broadcastCodecFamily,
  captureCanvasBroadcast,
  captureFpsForDevice,
  isAppleTouchBroadcastDevice,
  isTabletBroadcastDevice,
  releaseScreenWakeLock,
  requestScreenWakeLock,
  selectBroadcastVideoMimeType,
} from '../broadcastMedia'

const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const MAC_SAFARI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID_TABLET_UA = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const ANDROID_PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function fakeTrack(kind: 'video' | 'audio') {
  return { kind, readyState: 'live', enabled: true, stop: vi.fn() }
}

function fakeStream(tracks: ReturnType<typeof fakeTrack>[]) {
  return {
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((track) => track.kind === 'video'),
    getAudioTracks: () => tracks.filter((track) => track.kind === 'audio'),
    addTrack: vi.fn((track: ReturnType<typeof fakeTrack>) => { tracks.push(track) }),
  }
}

describe('tablet broadcast detection', () => {
  it('recognises iPadOS Safari, iPad desktop-mode and Android tablets/phones', () => {
    expect(isTabletBroadcastDevice({ userAgent: IPAD_UA, platform: 'iPad', maxTouchPoints: 5 })).toBe(true)
    expect(isTabletBroadcastDevice({ userAgent: MAC_SAFARI_UA, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
    expect(isTabletBroadcastDevice({ userAgent: ANDROID_TABLET_UA, platform: 'Linux armv8l', maxTouchPoints: 10 })).toBe(true)
    expect(isTabletBroadcastDevice({ userAgent: ANDROID_PHONE_UA, platform: 'Linux armv8l', maxTouchPoints: 5 })).toBe(true)
    expect(isAppleTouchBroadcastDevice({ userAgent: MAC_SAFARI_UA, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
    expect(isAppleTouchBroadcastDevice({ userAgent: ANDROID_TABLET_UA, maxTouchPoints: 10 })).toBe(false)
  })

  it('never switches desktop or touchscreen laptops to the tablet flow', () => {
    expect(isTabletBroadcastDevice({ userAgent: WINDOWS_UA, platform: 'Win32', maxTouchPoints: 0, coarsePointer: false, hasHoverPointer: true })).toBe(false)
    expect(isTabletBroadcastDevice({ userAgent: MAC_SAFARI_UA, platform: 'MacIntel', maxTouchPoints: 0, coarsePointer: false, hasHoverPointer: true })).toBe(false)
    // A touch-screen Windows laptop can report coarse-ish pointers but keeps the desktop getDisplayMedia path.
    expect(isTabletBroadcastDevice({ userAgent: WINDOWS_UA, platform: 'Win32', maxTouchPoints: 10, coarsePointer: true, hasHoverPointer: false, viewportShortSide: 768 })).toBe(false)
  })
})

describe('tablet broadcast codec fallback', () => {
  it('prefers MP4/H.264 on iPad Safari and WebM on Chrome/Android', () => {
    expect(selectBroadcastVideoMimeType({ apple: true })).toContain('video/mp4')
    expect(selectBroadcastVideoMimeType({ apple: false })).toContain('video/webm')
    expect(selectBroadcastVideoMimeType({ apple: true, isTypeSupported: (mime) => mime === 'video/mp4' })).toBe('video/mp4')
    expect(selectBroadcastVideoMimeType({ apple: true, isTypeSupported: (mime) => mime === 'video/webm' })).toBe('video/webm')
    expect(selectBroadcastVideoMimeType({ apple: false, isTypeSupported: (mime) => mime === 'video/webm;codecs=vp9,opus' }))
      .toBe('video/webm;codecs=vp9,opus')
    // No supported container: caller falls back to the browser's default WebRTC negotiation.
    expect(selectBroadcastVideoMimeType({ apple: true, isTypeSupported: () => false })).toBeNull()
    expect(broadcastCodecFamily('video/mp4;codecs=avc1.42E01E,mp4a.40.2')).toBe('h264')
    expect(broadcastCodecFamily('video/VP9')).toBe('vp9')
    expect(broadcastCodecFamily('video/webm')).toBe('vp8')
    expect(broadcastCodecFamily('application/octet-stream')).toBeNull()
  })

  it('keeps tablet capture at 24–30 fps and leaves the desktop default at 30 fps', () => {
    expect(TABLET_BROADCAST_FPS).toBeGreaterThanOrEqual(24)
    expect(TABLET_BROADCAST_FPS).toBeLessThanOrEqual(30)
    expect(captureFpsForDevice(true)).toBe(TABLET_BROADCAST_FPS)
    expect(captureFpsForDevice(false)).toBe(DESKTOP_BROADCAST_FPS)
  })
})

describe('canvas capture and microphone fallback', () => {
  it('captures the canvas and adds the microphone audio track', async () => {
    const videoTrack = fakeTrack('video')
    const audioTrack = fakeTrack('audio')
    const stream = fakeStream([videoTrack])
    const microphone = fakeStream([audioTrack])
    const captureStream = vi.fn(() => stream)
    const result = await captureCanvasBroadcast({
      canvas: { captureStream } as unknown as HTMLCanvasElement,
      fps: TABLET_BROADCAST_FPS,
      requestMicrophone: async () => microphone as unknown as MediaStream,
    })
    expect(captureStream).toHaveBeenCalledWith(TABLET_BROADCAST_FPS)
    expect(stream.addTrack).toHaveBeenCalledWith(audioTrack)
    expect(result.stream).toBe(stream)
    expect(result.audioTrack).toBe(audioTrack)
    expect(result.microphoneError).toBeNull()
  })

  it('degrades to a video-only stream when microphone permission is denied', async () => {
    const videoTrack = fakeTrack('video')
    const stream = fakeStream([videoTrack])
    const result = await captureCanvasBroadcast({
      canvas: { captureStream: () => stream } as unknown as HTMLCanvasElement,
      requestMicrophone: async () => { throw new Error('Permission denied') },
    })
    expect(result.stream).toBe(stream)
    expect(result.audioTrack).toBeNull()
    expect(result.microphoneError).toBeInstanceOf(Error)
    expect(videoTrack.stop).not.toHaveBeenCalled()
  })

  it('rejects browsers without captureStream or without a video track', async () => {
    await expect(captureCanvasBroadcast({ canvas: {} as HTMLCanvasElement })).rejects.toThrow(/cannot capture/i)
    const empty = fakeStream([])
    await expect(captureCanvasBroadcast({ canvas: { captureStream: () => empty } as unknown as HTMLCanvasElement }))
      .rejects.toThrow(/did not produce/i)
  })
})

describe('screen wake lock helper', () => {
  it('requests a screen wake lock, tolerates unsupported browsers and releases it', async () => {
    const release = vi.fn(async () => undefined)
    const sentinel = { released: false, release }
    const target = { wakeLock: { request: vi.fn(async () => sentinel) } }
    await expect(requestScreenWakeLock(target)).resolves.toBe(sentinel)
    expect(target.wakeLock.request).toHaveBeenCalledWith('screen')
    await releaseScreenWakeLock(sentinel)
    expect(release).toHaveBeenCalledOnce()
    await expect(requestScreenWakeLock({})).resolves.toBeNull()
    await expect(requestScreenWakeLock({ wakeLock: { request: async () => { throw new Error('denied') } } })).resolves.toBeNull()
  })
})
