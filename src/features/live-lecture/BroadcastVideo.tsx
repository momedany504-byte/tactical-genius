import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/services/localization'

interface BroadcastVideoProps {
  stream: MediaStream
  /** Local previews are muted so the coach never hears their own microphone echo. */
  muted?: boolean
  controls?: boolean
  label: string
  className?: string
}

/**
 * Shared `<video>` surface for the host preview and the viewer's received
 * canvas broadcast. `playsInline` is mandatory for iPadOS Safari; without it a
 * tap on the preview can take over the whole screen instead of staying inline.
 */
export function BroadcastVideo({ stream, muted = false, controls = false, label, className }: BroadcastVideoProps) {
  const { t } = useLanguage()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [needsGesture, setNeedsGesture] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = stream
    setNeedsGesture(false)
    const start = () => {
      const attempt = video.play()
      if (attempt && typeof attempt.catch === 'function') {
        void attempt.then(() => setNeedsGesture(false)).catch(() => { if (!muted) setNeedsGesture(true) })
      }
    }
    start()
    return () => {
      video.pause()
      video.srcObject = null
    }
  }, [stream, muted])

  function unlockAudio() {
    const video = videoRef.current
    if (!video) return
    video.muted = false
    const attempt = video.play()
    if (attempt && typeof attempt.then === 'function') {
      void attempt.then(() => setNeedsGesture(false)).catch(() => setNeedsGesture(true))
    }
  }

  return (
    <div className={className ?? 'relative h-full w-full overflow-hidden bg-black'}>
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted={muted}
        controls={controls}
        aria-label={label}
        className="h-full w-full bg-black object-contain"
      />
      {needsGesture && !muted ? (
        <button
          type="button"
          onClick={unlockAudio}
          className="absolute inset-0 z-10 m-auto flex h-12 w-fit items-center justify-center rounded-2xl border border-white/20 bg-canvas/90 px-4 text-sm font-semibold text-ink shadow-2xl backdrop-blur"
        >
          {t('Tap to join audio')}
        </button>
      ) : null}
    </div>
  )
}
