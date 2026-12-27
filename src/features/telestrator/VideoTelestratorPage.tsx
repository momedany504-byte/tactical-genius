import { useEffect, useReducer, useRef, useState } from 'react'
import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import {
  ArrowUpRight,
  Circle,
  Clapperboard,
  Download,
  Info,
  Keyboard,
  ListOrdered,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Route,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SquareDashed,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { downloadBlob } from '@/services/export/download'
import { useLanguage } from '@/services/localization'
import { canUndoAnnotations, annotationReducer, EMPTY_ANNOTATION_STATE } from './annotationReducer'
import { createAnnotation, makeAnnotation, normalizePointer } from './annotationGeometry'
import { classifyMediaFile, formatByteSize, MEDIA_ACCEPT, validateMediaFile } from './mediaFile'
import type { MediaKind, MediaValidationError } from './mediaFile'
import { clampMediaTime, formatMediaTime, FRAME_STEP_SECONDS } from './mediaTime'
import { buildRenderPlan, drawRenderPlan, TELESTRATOR_COLORS } from './renderPlan'
import { planSnapshotExport, snapshotFilename } from './snapshotPlan'
import { TELESTRATOR_COPY } from './telestratorCopy'
import type { TelestratorCopy } from './telestratorCopy'
import { TELESTRATOR_TOOLS } from './telestratorTypes'
import type { TelestratorAnnotation, TelestratorTool } from './telestratorTypes'

const DRAFT_ID = 'draft'

const TOOL_ICONS: Readonly<Record<TelestratorTool, LucideIcon>> = {
  arrow: ArrowUpRight,
  circle: Circle,
  pass: Route,
  zone: SquareDashed,
}

interface LoadedMedia {
  readonly url: string
  readonly kind: MediaKind
  readonly name: string
  readonly size: number
  readonly mimeType: string
}

interface MediaDimensions {
  readonly width: number
  readonly height: number
}

interface CanvasSize {
  readonly width: number
  readonly height: number
}

type FileErrorCode = MediaValidationError | 'read'

/**
 * Video Telestrator — a fully client-side frame whiteboard.
 *
 * Media is read through an object URL created for a local file; nothing is
 * uploaded, persisted, or fetched. Annotations are normalized [0,1] shapes
 * rendered by the same plan/draw helpers that produce exported PNG snapshots.
 */
export function VideoTelestratorPage() {
  const { language } = useLanguage()
  const copy = TELESTRATOR_COPY[language]
  useDocumentTitle(copy.documentTitle)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const objectUrlRef = useRef<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const draftRef = useRef<TelestratorAnnotation | null>(null)
  const draftPointerRef = useRef<number | null>(null)
  const annotationIdRef = useRef(0)
  const exportRunRef = useRef(0)
  const durationProbeRef = useRef(false)

  const [media, setMedia] = useState<LoadedMedia | null>(null)
  const [dimensions, setDimensions] = useState<MediaDimensions | null>(null)
  const [mediaReady, setMediaReady] = useState(false)
  const [mediaFailed, setMediaFailed] = useState(false)
  const [fileError, setFileError] = useState<FileErrorCode | null>(null)
  const [playbackFailed, setPlaybackFailed] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  const [exportedFile, setExportedFile] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [annotationState, dispatch] = useReducer(annotationReducer, EMPTY_ANNOTATION_STATE)
  const [activeTool, setActiveTool] = useState<TelestratorTool>('arrow')
  const [draft, setDraft] = useState<TelestratorAnnotation | null>(null)
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({ width: 0, height: 0 })
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)

  const { annotations } = annotationState
  const canUndo = canUndoAnnotations(annotationState)
  const canClear = annotations.length > 0

  // Release the current object URL when the page unmounts and cancel pending exports.
  useEffect(() => () => {
    exportRunRef.current += 1
    const url = objectUrlRef.current
    objectUrlRef.current = null
    if (url) URL.revokeObjectURL(url)
  }, [])

  // Keep the overlay canvas backing store in step with its rendered size. Drawing
  // still uses the same normalized annotations, so a resize is lossless.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !mediaReady) return
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.max(1, Math.round(rect.width * dpr))
      const height = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      setCanvasSize((current) =>
        current.width === width && current.height === height ? current : { width, height },
      )
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    window.addEventListener('resize', resize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [mediaReady, media?.url])

  // Repaint the transparent overlay whenever annotations, the live draft or the
  // backing-store size changes.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !mediaReady) return
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    const visible = draft ? [...annotations, draft] : annotations
    drawRenderPlan(context, buildRenderPlan(visible, canvas.width, canvas.height))
  }, [annotations, draft, canvasSize, mediaReady])

  const openFilePicker = () => fileInputRef.current?.click()

  const handleChosenFile = (file: File) => {
    const validation = validateMediaFile({ name: file.name, type: file.type, size: file.size })
    if (validation) {
      setFileError(validation)
      return
    }
    const kind = classifyMediaFile(file)
    if (!kind) {
      setFileError('unsupported-type')
      return
    }
    let url: string
    try {
      url = URL.createObjectURL(file)
    } catch {
      setFileError('read')
      return
    }
    const previousUrl = objectUrlRef.current
    objectUrlRef.current = url
    if (previousUrl) URL.revokeObjectURL(previousUrl)

    exportRunRef.current += 1
    setFileError(null)
    setMedia({ url, kind, name: file.name, size: file.size, mimeType: file.type })
    setDimensions(null)
    setMediaReady(false)
    setMediaFailed(false)
    setPlaybackFailed(false)
    setExporting(false)
    setExportFailed(false)
    setExportedFile(null)
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setCanvasSize({ width: 0, height: 0 })
    setDraft(null)
    draftRef.current = null
    draftPointerRef.current = null
    annotationIdRef.current = 0
    durationProbeRef.current = false
    dispatch({ type: 'reset' })
  }

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) handleChosenFile(file)
  }

  const handleVideoMetadata = () => {
    const video = videoRef.current
    if (!video) return
    const width = video.videoWidth
    const height = video.videoHeight
    if (width <= 0 || height <= 0) {
      setMediaFailed(true)
      setMediaReady(false)
      return
    }
    setDimensions({ width, height })
    if (Number.isFinite(video.duration) && video.duration > 0) {
      setDuration(video.duration)
      setCurrentTime(Number.isFinite(video.currentTime) ? video.currentTime : 0)
    } else {
      // Some WebM files (for example browser recordings) report Infinity until
      // the browser has scanned the file. A far seek makes it resolve the real
      // duration; handleVideoDurationChange then returns the playhead to 0.
      durationProbeRef.current = true
      setDuration(0)
      setCurrentTime(0)
      try {
        video.currentTime = 1e101
      } catch {
        durationProbeRef.current = false
      }
    }
    setMediaFailed(false)
    setMediaReady(true)
  }

  const handleVideoDurationChange = () => {
    const video = videoRef.current
    if (!video) return
    const nextDuration = video.duration
    if (!Number.isFinite(nextDuration) || nextDuration <= 0) return
    setDuration(nextDuration)
    if (!durationProbeRef.current) return
    durationProbeRef.current = false
    try {
      video.currentTime = 0
    } catch {
      // Leave the playhead where the browser placed it if seeking is blocked.
    }
    setCurrentTime(0)
  }

  const handleVideoTimeUpdate = () => {
    const video = videoRef.current
    if (video) setCurrentTime(Number.isFinite(video.currentTime) ? video.currentTime : 0)
  }

  const handleImageLoad = () => {
    const image = imageRef.current
    if (!image) return
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (width <= 0 || height <= 0) {
      setMediaFailed(true)
      setMediaReady(false)
      return
    }
    setDimensions({ width, height })
    setDuration(0)
    setCurrentTime(0)
    setMediaFailed(false)
    setMediaReady(true)
  }

  const handleMediaError = () => {
    draftRef.current = null
    draftPointerRef.current = null
    durationProbeRef.current = false
    setDraft(null)
    setMediaReady(false)
    setPlaying(false)
    setMediaFailed(true)
  }

  const startPlayback = () => {
    const video = videoRef.current
    if (!video || !media || media.kind !== 'video') return
    setPlaybackFailed(false)
    void video.play().catch(() => setPlaybackFailed(true))
  }

  const togglePlayback = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) startPlayback()
    else video.pause()
  }

  const stepBy = (direction: 1 | -1) => {
    const video = videoRef.current
    if (!video || !media || media.kind !== 'video') return
    if (!video.paused) video.pause()
    const next = clampMediaTime(video.currentTime + direction * FRAME_STEP_SECONDS, duration)
    video.currentTime = next
    setCurrentTime(next)
    setPlaybackFailed(false)
  }

  const handleSeek = (event: ChangeEvent<HTMLInputElement>) => {
    const value = Number(event.currentTarget.value)
    if (!Number.isFinite(value)) return
    const next = clampMediaTime(value, duration)
    const video = videoRef.current
    if (video) video.currentTime = next
    setCurrentTime(next)
  }

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Leave keys used by child controls (for example the seek slider) alone.
    if (event.target !== event.currentTarget) return
    if (!mediaReady || !media || media.kind !== 'video') return
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault()
      togglePlayback()
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      stepBy(-1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      stepBy(1)
    }
  }

  const canvasPointFrom = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    return normalizePointer(clientX, clientY, canvas.getBoundingClientRect())
  }

  const updateDraft = (next: TelestratorAnnotation | null) => {
    draftRef.current = next
    setDraft(next)
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!mediaReady || exporting || mediaFailed) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (draftRef.current) return
    const point = canvasPointFrom(event.clientX, event.clientY)
    if (!point) return
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is best effort; drawing still works while the pointer stays over the canvas.
    }
    draftPointerRef.current = event.pointerId
    updateDraft(makeAnnotation({ id: DRAFT_ID, kind: activeTool, start: point, end: point }))
    // Freeze the clip the moment drawing starts so annotations match the visible frame.
    const video = videoRef.current
    if (video && !video.paused) video.pause()
    setPlaybackFailed(false)
    setExportFailed(false)
    setExportedFile(null)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = draftRef.current
    if (!current || draftPointerRef.current !== event.pointerId) return
    const point = canvasPointFrom(event.clientX, event.clientY)
    if (!point) return
    updateDraft(makeAnnotation({ id: current.id, kind: current.kind, start: current.start, end: point }))
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = draftRef.current
    if (!current || draftPointerRef.current !== event.pointerId) return
    const point = canvasPointFrom(event.clientX, event.clientY)
    draftPointerRef.current = null
    updateDraft(null)
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      // The capture may already have been released by the browser.
    }
    if (!point) return
    const annotation = createAnnotation({
      id: `annotation-${++annotationIdRef.current}`,
      kind: current.kind,
      start: current.start,
      end: point,
    })
    if (!annotation) return
    dispatch({ type: 'add', annotation })
    setExportFailed(false)
    setExportedFile(null)
  }

  const cancelDraft = () => {
    if (!draftRef.current) return
    draftPointerRef.current = null
    updateDraft(null)
  }

  const handleLostPointerCapture = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (draftPointerRef.current === event.pointerId) cancelDraft()
  }

  const handleUndo = () => {
    dispatch({ type: 'undo' })
    setExportFailed(false)
    setExportedFile(null)
  }

  const handleClear = () => {
    dispatch({ type: 'clear' })
    setExportFailed(false)
    setExportedFile(null)
  }

  const handleExport = async () => {
    if (!media || !mediaReady || exporting) return
    const runId = ++exportRunRef.current
    // Freeze on the displayed frame before reading it into the export canvas.
    const video = videoRef.current
    if (media.kind === 'video' && video && !video.paused) video.pause()
    setExporting(true)
    setExportFailed(false)
    setExportedFile(null)
    try {
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve())
      })
      if (runId !== exportRunRef.current) return
      const source = media.kind === 'video' ? videoRef.current : imageRef.current
      if (!source) throw new Error('telestrator-media-unavailable')
      const plan = planSnapshotExport(
        media.kind === 'video'
          ? { width: videoRef.current?.videoWidth ?? 0, height: videoRef.current?.videoHeight ?? 0 }
          : { width: imageRef.current?.naturalWidth ?? 0, height: imageRef.current?.naturalHeight ?? 0 },
      )
      const output = document.createElement('canvas')
      output.width = plan.width
      output.height = plan.height
      const context = output.getContext('2d')
      if (!context) throw new Error('telestrator-canvas-unavailable')
      context.fillStyle = '#070a09'
      context.fillRect(0, 0, plan.width, plan.height)
      context.drawImage(source, 0, 0, plan.width, plan.height)
      // Same plan/draw helper as the on-screen overlay, scaled to native resolution.
      drawRenderPlan(context, buildRenderPlan(annotations, plan.width, plan.height))
      const blob = await new Promise<Blob | null>((resolve) => {
        output.toBlob(resolve, plan.mimeType)
      })
      if (runId !== exportRunRef.current) return
      if (!blob) throw new Error('telestrator-png-unavailable')
      const filename = snapshotFilename(media.name)
      downloadBlob(blob, filename)
      setExportedFile(filename)
    } catch {
      if (runId === exportRunRef.current) setExportFailed(true)
    } finally {
      if (runId === exportRunRef.current) setExporting(false)
    }
  }

  const fileErrorMessage: string | null =
    fileError === 'unsupported-type'
      ? copy.unsupportedType
      : fileError === 'too-large'
        ? copy.tooLarge
        : fileError === 'empty'
          ? copy.emptyFile
          : fileError === 'read'
            ? copy.fileReadError
            : null

  const frameWidth = dimensions?.width ?? 16
  const frameHeight = dimensions?.height ?? 9
  const aspect = frameWidth / frameHeight
  const annotationCountText =
    annotations.length === 0 ? copy.noAnnotations : copy.annotationCount(annotations.length)
  const controlsLocked = exporting || !mediaReady

  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10"
      data-video-telestrator-page=""
    >
      <div className="space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow={copy.eyebrow}
          title={copy.title}
          description={copy.description}
          icon={Clapperboard}
          meta={
            <div className="flex flex-wrap gap-2">
              <Badge tone="turf">{copy.onDeviceBadge}</Badge>
              <Badge tone="neutral">{copy.sessionBadge}</Badge>
            </div>
          }
        />

        <input
          ref={fileInputRef}
          type="file"
          accept={MEDIA_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label={copy.chooseFile}
          onChange={handleFileInputChange}
          data-telestrator-file-input=""
        />

        {fileErrorMessage ? (
          <Card
            role="alert"
            data-telestrator-file-error=""
            className="border-red-400/25 bg-red-400/[0.06] p-3.5 text-[12px] leading-5 text-red-200"
          >
            <div className="flex items-start gap-2.5">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>{fileErrorMessage}</p>
            </div>
          </Card>
        ) : null}

        {!media ? (
          <>
            <Card className="p-2 sm:p-3">
              <EmptyState
                icon={Clapperboard}
                title={copy.emptyTitle}
                description={copy.emptyDescription}
                className="border-line-strong/60"
                action={
                  <Button onClick={openFilePicker} data-telestrator-choose-file="">
                    <Upload className="size-4" aria-hidden="true" />
                    {copy.chooseFile}
                  </Button>
                }
              />
              <p className="mt-3 pb-2 text-center text-[10.5px] text-ink-subtle">{copy.acceptedFormats}</p>
            </Card>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <TelestratorStepsCard copy={copy} />
              <div className="space-y-4">
                <TelestratorNoteCard
                  icon={ShieldCheck}
                  title={copy.privacyTitle}
                  text={copy.privacyText}
                />
                <TelestratorNoteCard icon={Info} title={copy.sessionNoteTitle} text={copy.sessionNote} />
              </div>
            </div>
          </>
        ) : mediaFailed ? (
          <Card role="alert" className="border-red-400/25 p-5 sm:p-6" data-telestrator-error-state="">
            <div className="flex flex-col items-start gap-3 sm:flex-row">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-red-400/25 bg-red-400/[0.06] text-red-200">
                <TriangleAlert className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
                  {copy.loadErrorTitle}
                </h2>
                <p className="mt-1.5 max-w-xl text-[12.5px] leading-5 text-ink-muted">{copy.loadError}</p>
                <p className="mt-2 max-w-full truncate text-[11px] text-ink-subtle" title={media.name}>
                  {media.name}
                </p>
                <div className="mt-4">
                  <Button onClick={openFilePicker}>
                    <Upload className="size-4" aria-hidden="true" />
                    {copy.chooseAnother}
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        ) : (
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <Card className="min-w-0 p-3.5 sm:p-5" data-telestrator-workspace="">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-subtle">
                    {copy.viewerEyebrow}
                  </p>
                  <p
                    className="mt-1 max-w-full truncate text-[13px] font-semibold text-ink"
                    title={media.name}
                  >
                    {media.name}
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-ink-subtle">
                    {media.kind === 'video' ? copy.videoType : copy.imageType}
                    {' · '}
                    <span dir="ltr">
                      {frameWidth}×{frameHeight}
                    </span>
                    {' · '}
                    {formatByteSize(media.size)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={openFilePicker}
                  disabled={exporting}
                  data-telestrator-replace=""
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  {copy.replaceMedia}
                </Button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">
                  {copy.toolsTitle}
                </span>
                <div
                  role="group"
                  aria-label={copy.toolsTitle}
                  className="flex flex-wrap gap-1.5"
                  data-telestrator-tools=""
                >
                  {TELESTRATOR_TOOLS.map((tool) => {
                    const Icon = TOOL_ICONS[tool]
                    const active = activeTool === tool
                    return (
                      <button
                        key={tool}
                        type="button"
                        data-telestrator-tool={tool}
                        aria-pressed={active}
                        disabled={controlsLocked}
                        onClick={() => setActiveTool(tool)}
                        className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[12px] font-semibold transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45 ${
                          active
                            ? 'border-turf-400/50 bg-turf-400/10 text-turf-100'
                            : 'border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink'
                        }`}
                      >
                        <Icon
                          className="size-3.5"
                          strokeWidth={2}
                          style={{ color: TELESTRATOR_COLORS[tool] }}
                          aria-hidden="true"
                        />
                        {copy.tools[tool]}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div
                dir="ltr"
                className="mt-3 flex justify-center overflow-hidden rounded-xl border border-line bg-black p-1.5 sm:p-2"
              >
                <div
                  className="relative max-w-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-turf-300"
                  style={{
                    aspectRatio: `${frameWidth} / ${frameHeight}`,
                    width: `min(100%, calc(62vh * ${aspect.toFixed(6)}))`,
                  }}
                  tabIndex={media.kind === 'video' && mediaReady ? 0 : undefined}
                  role="group"
                  aria-label={copy.stageLabel}
                  onKeyDown={media.kind === 'video' && mediaReady ? handleStageKeyDown : undefined}
                  data-telestrator-stage=""
                >
                  {media.kind === 'video' ? (
                    <video
                      ref={videoRef}
                      key={media.url}
                      src={media.url}
                      className="absolute inset-0 h-full w-full rounded-lg bg-black"
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={handleVideoMetadata}
                      onDurationChange={handleVideoDurationChange}
                      onTimeUpdate={handleVideoTimeUpdate}
                      onSeeked={handleVideoTimeUpdate}
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onEnded={() => setPlaying(false)}
                      onError={handleMediaError}
                      data-telestrator-video=""
                    />
                  ) : (
                    <img
                      ref={imageRef}
                      key={media.url}
                      src={media.url}
                      alt={`${copy.imageAlt}: ${media.name}`}
                      className="absolute inset-0 h-full w-full rounded-lg bg-black object-contain"
                      draggable={false}
                      onLoad={handleImageLoad}
                      onError={handleMediaError}
                      data-telestrator-image=""
                    />
                  )}
                  <canvas
                    ref={canvasRef}
                    role="img"
                    aria-label={copy.canvasLabel}
                    className="absolute inset-0 h-full w-full cursor-crosshair touch-none select-none rounded-lg"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={cancelDraft}
                    onLostPointerCapture={handleLostPointerCapture}
                    onContextMenu={(event) => event.preventDefault()}
                    data-telestrator-canvas=""
                  >
                    {copy.canvasLabel}
                  </canvas>
                  {!mediaReady ? (
                    <div
                      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg bg-canvas/80 p-4 text-center"
                      data-telestrator-loading=""
                    >
                      <LoaderCircle className="size-5 animate-spin text-turf-300" aria-hidden="true" />
                      <p role="status" aria-live="polite" className="text-[12px] font-medium text-ink">
                        {copy.loadingMedia}
                      </p>
                      <p className="max-w-xs truncate text-[10.5px] text-ink-subtle">{media.name}</p>
                    </div>
                  ) : null}
                </div>
              </div>

              {media.kind === 'video' ? (
                <>
                  <div
                    role="group"
                    aria-label={copy.playbackGroup}
                    className="mt-4 flex flex-wrap items-center gap-2"
                  >
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={togglePlayback}
                      disabled={controlsLocked}
                      aria-label={playing ? copy.pause : copy.play}
                      data-telestrator-play=""
                    >
                      {playing ? (
                        <Pause className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="size-3.5" aria-hidden="true" />
                      )}
                      {playing ? copy.pause : copy.play}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => stepBy(-1)}
                      disabled={controlsLocked || currentTime <= 0}
                      aria-label={copy.stepBack}
                      title={copy.stepBack}
                      data-telestrator-step-back=""
                    >
                      <SkipBack className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => stepBy(1)}
                      disabled={controlsLocked || duration <= 0 || currentTime >= duration}
                      aria-label={copy.stepForward}
                      title={copy.stepForward}
                      data-telestrator-step-forward=""
                    >
                      <SkipForward className="size-3.5" aria-hidden="true" />
                    </Button>
                    <span
                      dir="ltr"
                      className="ms-auto inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas/40 px-2.5 py-1.5 font-mono text-[10.5px] text-ink-muted"
                      data-telestrator-time=""
                    >
                      <span className="sr-only">{copy.timeReadout}: </span>
                      <span className="text-ink">{formatMediaTime(currentTime)}</span>
                      <span className="text-ink-subtle">/</span>
                      <span>{formatMediaTime(duration)}</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={duration > 0 ? duration : 0}
                    step={0.01}
                    value={Math.min(currentTime, duration > 0 ? duration : 0)}
                    disabled={controlsLocked || duration <= 0}
                    onChange={handleSeek}
                    aria-label={copy.seek}
                    className="mt-3 h-1.5 w-full cursor-pointer accent-turf-400 disabled:cursor-not-allowed disabled:opacity-40"
                    data-telestrator-seek=""
                  />
                  <p className="mt-2 text-[10.5px] leading-4 text-ink-subtle">{copy.drawingPausesPlayback}</p>
                  {playbackFailed ? (
                    <p
                      role="alert"
                      className="mt-3 rounded-lg border border-red-400/25 bg-red-400/[0.06] p-2.5 text-[11px] leading-5 text-red-200"
                    >
                      {copy.playFailed}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="mt-4 rounded-lg border border-line bg-canvas/40 p-2.5 text-[11px] leading-5 text-ink-muted">
                  {copy.stillHint}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
                <p
                  className="text-[11px] text-ink-muted"
                  aria-live="polite"
                  aria-label={`${copy.annotationsTitle}: ${annotationCountText}`}
                  data-telestrator-count=""
                >
                  {annotationCountText}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleUndo}
                    disabled={!canUndo || controlsLocked}
                    data-telestrator-undo=""
                  >
                    <Undo2 className="size-3.5" aria-hidden="true" />
                    {copy.undo}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleClear}
                    disabled={!canClear || controlsLocked}
                    data-telestrator-clear=""
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    {copy.clear}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      void handleExport()
                    }}
                    disabled={controlsLocked}
                    data-telestrator-export=""
                  >
                    {exporting ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="size-4" aria-hidden="true" />
                    )}
                    {exporting ? copy.exporting : copy.exportSnapshot}
                  </Button>
                </div>
              </div>
              <p className="mt-2 text-[10.5px] leading-4 text-ink-subtle">{copy.exportHint}</p>

              {exportFailed ? (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border border-red-400/25 bg-red-400/[0.06] p-2.5 text-[11px] leading-5 text-red-200"
                  data-telestrator-export-error=""
                >
                  {copy.exportError}
                </p>
              ) : null}
              {exportedFile ? (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-3 rounded-lg border border-turf-400/25 bg-turf-400/[0.07] p-2.5 text-[11px] leading-5 text-turf-100"
                  data-telestrator-export-done=""
                >
                  {copy.snapshotDownloaded(exportedFile)}
                </p>
              ) : null}
            </Card>

            <aside className="space-y-4">
              {media.kind === 'video' ? (
                <TelestratorNoteCard
                  icon={Keyboard}
                  title={copy.shortcutsTitle}
                  text={copy.shortcutsText}
                />
              ) : null}
              <TelestratorStepsCard copy={copy} />
              <TelestratorNoteCard icon={ShieldCheck} title={copy.privacyTitle} text={copy.privacyText} />
              <TelestratorNoteCard icon={Info} title={copy.sessionNoteTitle} text={copy.sessionNote} />
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}

function TelestratorStepsCard({ copy }: { copy: TelestratorCopy }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <ListOrdered className="size-4 text-turf-300" aria-hidden="true" />
        <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">{copy.stepsTitle}</h2>
      </div>
      <ol className="mt-3 space-y-2.5">
        {copy.steps.map((step, index) => (
          <li key={step} className="flex items-start gap-2.5 text-[11.5px] leading-5 text-ink-muted">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md border border-line bg-canvas/60 font-mono text-[10px] text-turf-200"
            >
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function TelestratorNoteCard({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon
  title: string
  text: string
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-turf-300" aria-hidden="true" />
        <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      </div>
      <p className="mt-2 text-[11.5px] leading-5 text-ink-muted">{text}</p>
    </Card>
  )
}
