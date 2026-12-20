import { useEffect, useRef } from 'react'
import type { JitsiApi, JitsiEvent, JitsiEventName, JitsiMeetingConfig } from './jitsi'
import { bindJitsiEvents, createJitsiOptions, loadJitsiExternalApi } from './jitsi'

export type MeetingState = 'connecting' | 'joined' | 'reconnecting' | 'failed' | 'ended'
type Props = { config: JitsiMeetingConfig; displayName: string; language: 'ar' | 'en'; onApi: (api: JitsiApi | null) => void; onEvent: (event: JitsiEventName, payload?: JitsiEvent) => void; onLoadError: () => void }

/** One IFrame API per active room. Visibility changes are handled by the parent and never unmount this component. */
export function JitsiMeeting({ config, displayName, language, onApi, onEvent, onLoadError }: Props) {
  const parent = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onApi, onEvent, onLoadError })
  useEffect(() => { callbacks.current = { onApi, onEvent, onLoadError } }, [onApi, onEvent, onLoadError])
  useEffect(() => {
    let cancelled = false
    let api: JitsiApi | null = null
    let removeListeners: (() => void) | null = null
    let disposed = false
    const dispose = () => {
      if (disposed) return
      disposed = true
      removeListeners?.(); removeListeners = null
      callbacks.current.onApi(null)
      api?.dispose(); api = null
    }
    void loadJitsiExternalApi(config.externalApiUrl).then((Constructor) => {
      if (cancelled || !parent.current) return
      api = new Constructor(config.domain, createJitsiOptions({ roomName: config.roomName, parentNode: parent.current, token: config.token, displayName, language, onload: () => undefined }))
      removeListeners = bindJitsiEvents(api, (event, payload) => callbacks.current.onEvent(event, payload))
      callbacks.current.onApi(api)
    }).catch(() => { if (!cancelled) callbacks.current.onLoadError() })
    return () => { cancelled = true; dispose() }
  }, [config, displayName, language])
  return <div ref={parent} className="h-full min-h-0 w-full touch-pan-y rounded-2xl bg-black [padding-bottom:env(safe-area-inset-bottom)]" data-testid="jitsi-meeting" />
}
