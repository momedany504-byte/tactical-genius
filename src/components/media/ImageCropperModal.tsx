import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Crop, RotateCw, ZoomIn } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { useLanguage } from '@/services/localization'

export type ImageCropPreset = 'circle' | 'square' | 'card' | 'original'
export type ImageCropFitMode = 'cover' | 'fit'

export interface ImageCropState {
  /** 1 = no extra zoom beyond the selected cover/fit fit. */
  readonly zoom: number
  /** Clockwise degrees (90-degree steps). */
  readonly rotation: number
  /** Pan offset as a fraction of the crop frame, so preview and export match. */
  readonly offsetX: number
  readonly offsetY: number
  readonly mode: ImageCropFitMode
}

export interface ImageCropResult {
  readonly dataUrl: string
  readonly blob: Blob
  readonly width: number
  readonly height: number
}

export interface ImageCropRenderInput {
  readonly preset: ImageCropPreset
  readonly maxDimension?: number
}

export interface ImageCropperModalProps {
  open: boolean
  file: File | null
  /** Slot-specific starting preset (avatars/logos: circle, squad banners: square/card). */
  initialPreset?: ImageCropPreset
  /** Alias used by callers that pass the slot preset directly. */
  preset?: ImageCropPreset
  maxDimension?: number
  title?: string
  onCancel: () => void
  onConfirm: (result: ImageCropResult) => void | Promise<void>
}

export const DEFAULT_CROP_STATE: ImageCropState = {
  zoom: 1,
  rotation: 0,
  offsetX: 0,
  offsetY: 0,
  mode: 'cover',
}

const MIN_ZOOM = 1
const MAX_ZOOM = 3
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))

/** Aspect ratio (width / height) for a crop preset. */
export function cropAspectRatio(
  preset: ImageCropPreset,
  naturalWidth: number,
  naturalHeight: number,
): number {
  if (preset === 'card') return 3 / 4
  if (preset === 'circle' || preset === 'square') return 1
  const width = Number.isFinite(naturalWidth) && naturalWidth > 0 ? naturalWidth : 1
  const height = Number.isFinite(naturalHeight) && naturalHeight > 0 ? naturalHeight : 1
  return width / height
}

function rotatedDimensions(
  width: number,
  height: number,
  rotation: number,
): { width: number; height: number } {
  const normalized = ((rotation % 360) + 360) % 360
  return normalized % 180 === 0 ? { width, height } : { width: height, height: width }
}

/**
 * Pixels per source pixel for the preview/export frame. Cover is the default so
 * the frame is fully filled; fit is available when the whole image must remain
 * visible. Zoom multiplies either fit.
 */
export function cropScaleFor(
  mode: ImageCropFitMode,
  frameWidth: number,
  frameHeight: number,
  imageWidth: number,
  imageHeight: number,
  rotation: number,
  zoom: number,
): number {
  const rotated = rotatedDimensions(imageWidth, imageHeight, rotation)
  if (rotated.width <= 0 || rotated.height <= 0 || frameWidth <= 0 || frameHeight <= 0) return 1
  const fit = mode === 'cover'
    ? Math.max(frameWidth / rotated.width, frameHeight / rotated.height)
    : Math.min(frameWidth / rotated.width, frameHeight / rotated.height)
  return fit * Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom))
}

/** Draws the current crop state into a 2D context (preview or export). */
export function paintCroppedImage(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  imageWidth: number,
  imageHeight: number,
  state: ImageCropState,
  outputWidth: number,
  outputHeight: number,
  preset: ImageCropPreset,
): void {
  context.save()
  context.clearRect(0, 0, outputWidth, outputHeight)
  context.fillStyle = '#0b130f'
  context.fillRect(0, 0, outputWidth, outputHeight)
  const scale = cropScaleFor(
    state.mode,
    outputWidth,
    outputHeight,
    imageWidth,
    imageHeight,
    state.rotation,
    state.zoom,
  )
  context.translate(
    outputWidth / 2 + state.offsetX * outputWidth,
    outputHeight / 2 + state.offsetY * outputHeight,
  )
  context.rotate((state.rotation * Math.PI) / 180)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    (-imageWidth * scale) / 2,
    (-imageHeight * scale) / 2,
    imageWidth * scale,
    imageHeight * scale,
  )
  context.restore()
  if (preset === 'circle') {
    context.save()
    context.globalCompositeOperation = 'destination-in'
    context.beginPath()
    context.arc(outputWidth / 2, outputHeight / 2, Math.min(outputWidth, outputHeight) / 2, 0, Math.PI * 2)
    context.fillStyle = '#ffffff'
    context.fill()
    context.restore()
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality))
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read-failed'))
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.readAsDataURL(blob)
  })
}

/** Client-side Canvas crop/rotate/zoom export. No network or raw upload. */
export async function renderImageCrop(
  image: CanvasImageSource,
  imageWidth: number,
  imageHeight: number,
  state: ImageCropState,
  options: ImageCropRenderInput,
): Promise<ImageCropResult> {
  const aspect = cropAspectRatio(options.preset, imageWidth, imageHeight)
  const defaultMax = options.preset === 'card' ? 1024 : options.preset === 'original' ? 1600 : 512
  const maxEdge = Math.max(64, Math.round(options.maxDimension ?? defaultMax))
  const width = aspect >= 1 ? maxEdge : Math.max(1, Math.round(maxEdge * aspect))
  const height = aspect >= 1 ? Math.max(1, Math.round(maxEdge / aspect)) : maxEdge
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas-unavailable')
  paintCroppedImage(context, image, imageWidth, imageHeight, state, width, height, options.preset)
  // Circular avatars/logos need alpha; photographic slots use compact WebP.
  const preferred = options.preset === 'circle' ? 'image/png' : 'image/webp'
  const blob = (await canvasToBlob(canvas, preferred, 0.9)) ??
    (await canvasToBlob(canvas, 'image/png'))
  if (!blob) throw new Error('encode-failed')
  const dataUrl = await blobToDataUrl(blob)
  return { dataUrl, blob, width, height }
}

export function ImageCropperModal({
  open,
  file,
  initialPreset,
  preset: presetProp,
  maxDimension,
  title,
  onCancel,
  onConfirm,
}: ImageCropperModalProps) {
  const { language } = useLanguage()
  const ar = language === 'ar'
  const startingPreset = initialPreset ?? presetProp ?? 'square'
  const [preset, setPreset] = useState<ImageCropPreset>(startingPreset)
  const [state, setState] = useState<ImageCropState>(DEFAULT_CROP_STATE)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [natural, setNatural] = useState({ width: 0, height: 0 })
  const [loadError, setLoadError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const frameRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const gestureRef = useRef<{
    distance: number
    midX: number
    midY: number
    zoom: number
    offsetX: number
    offsetY: number
  } | null>(null)

  // Reset the interaction when a new upload opens the modal.
  useEffect(() => {
    if (!open) return
    setPreset(startingPreset)
    setState(DEFAULT_CROP_STATE)
    setLoadError(false)
    pointersRef.current.clear()
    gestureRef.current = null
  }, [file, open, startingPreset])

  useEffect(() => {
    if (!open || !file) {
      setImage(null)
      return
    }
    let active = true
    const url = URL.createObjectURL(file)
    const next = new Image()
    next.onload = () => {
      if (!active) return
      if (!next.naturalWidth || !next.naturalHeight) {
        setLoadError(true)
        return
      }
      setNatural({ width: next.naturalWidth, height: next.naturalHeight })
      setImage(next)
      setLoadError(false)
    }
    next.onerror = () => {
      if (active) setLoadError(true)
    }
    next.src = url
    return () => {
      active = false
      next.onload = null
      next.onerror = null
      URL.revokeObjectURL(url)
    }
  }, [file, open])

  const aspect = useMemo(
    () => cropAspectRatio(preset, natural.width, natural.height),
    [preset, natural.width, natural.height],
  )

  useEffect(() => {
    if (!open || !image) return
    const frame = frameRef.current
    if (!frame) return
    const observer = new ResizeObserver(() => setTick((value) => value + 1))
    observer.observe(frame)
    return () => observer.disconnect()
  }, [open, image])

  // Paint the preview at device resolution so it matches the exported crop.
  useEffect(() => {
    if (!open || !image || !canvasRef.current) return
    const canvas = canvasRef.current
    const frame = canvas.parentElement
    if (!frame) return
    const rect = frame.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(rect.width * dpr))
    const height = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return
    paintCroppedImage(context, image, natural.width, natural.height, state, width, height, preset)
  }, [open, image, natural, state, preset, aspect, tick])

  if (!open || !file) return null

  const labels = ar
    ? {
        title: 'اقتصاص الصورة وضبطها',
        description: 'اسحب لتحريك الصورة، استخدم إصبعين للتكبير، أو استخدم المنزلق. الوضع الافتراضي يملأ الإطار بالكامل.',
        circle: 'دائرة', square: 'مربع (1:1)', card: 'بطاقة (3:4)', original: 'الأصلية',
        cover: 'ملء / قص', fit: 'احتواء', zoom: 'تكبير', rotate: 'تدوير', reset: 'إعادة ضبط',
        cancel: 'إلغاء', apply: 'تطبيق واقتصاص', preparing: 'جارٍ التجهيز…',
        loadError: 'تعذّر فتح الصورة. اختر صورة PNG أو JPEG أو WebP أخرى.',
        hint: 'اسحب • قرّب بإصبعين • تدوير 90°',
      }
    : {
        title: 'Crop & adjust image',
        description: 'Drag to reposition, pinch to zoom, or use the slider. Cover fills the whole frame; Fit keeps the whole image visible.',
        circle: 'Circle', square: 'Square (1:1)', card: 'Card (3:4)', original: 'Original',
        cover: 'Fill / Cover', fit: 'Fit', zoom: 'Zoom', rotate: 'Rotate', reset: 'Reset',
        cancel: 'Cancel', apply: 'Apply crop', preparing: 'Preparing…',
        loadError: 'That image could not be opened. Choose another PNG, JPEG or WebP image.',
        hint: 'Drag • pinch to zoom • rotate 90°',
      }

  const setZoom = (zoom: number) => setState((current) => ({ ...current, zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM) }))
  const rotate = () => setState((current) => ({ ...current, rotation: (current.rotation + 90) % 360, offsetX: 0, offsetY: 0 }))
  const reset = () => setState(DEFAULT_CROP_STATE)

  const pointerPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => ({ x: event.clientX, y: event.clientY })
  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!image) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pointersRef.current.set(event.pointerId, pointerPoint(event))
    if (pointersRef.current.size === 2) {
      const [first, second] = [...pointersRef.current.values()] as [{ x: number; y: number }, { x: number; y: number }]
      gestureRef.current = {
        distance: Math.hypot(second.x - first.x, second.y - first.y) || 1,
        midX: (first.x + second.x) / 2,
        midY: (first.y + second.y) / 2,
        zoom: state.zoom,
        offsetX: state.offsetX,
        offsetY: state.offsetY,
      }
    }
  }
  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const previous = pointersRef.current.get(event.pointerId)
    if (!previous) return
    const next = pointerPoint(event)
    pointersRef.current.set(event.pointerId, next)
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    if (pointersRef.current.size === 1) {
      setState((current) => ({
        ...current,
        offsetX: clamp(current.offsetX + (next.x - previous.x) / rect.width, -1.5, 1.5),
        offsetY: clamp(current.offsetY + (next.y - previous.y) / rect.height, -1.5, 1.5),
      }))
      return
    }
    const pins = [...pointersRef.current.values()]
    const gesture = gestureRef.current
    if (pins.length < 2 || !gesture) return
    const [first, second] = pins as [{ x: number; y: number }, { x: number; y: number }]
    const distance = Math.hypot(second.x - first.x, second.y - first.y) || 1
    const midX = (first.x + second.x) / 2
    const midY = (first.y + second.y) / 2
    setState((current) => ({
      ...current,
      zoom: clamp((gesture.zoom * distance) / gesture.distance, MIN_ZOOM, MAX_ZOOM),
      offsetX: clamp(gesture.offsetX + (midX - gesture.midX) / rect.width, -1.5, 1.5),
      offsetY: clamp(gesture.offsetY + (midY - gesture.midY) / rect.height, -1.5, 1.5),
    }))
  }
  const endPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(event.pointerId)
    if (pointersRef.current.size < 2) gestureRef.current = null
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Pointer capture may already be gone.
    }
  }

  const confirm = async () => {
    if (!image || busy) return
    setBusy(true)
    try {
      const result = await renderImageCrop(image, natural.width, natural.height, state, {
        preset,
        ...(maxDimension ? { maxDimension } : {}),
      })
      await onConfirm(result)
    } finally {
      setBusy(false)
    }
  }

  const presetButton = (id: ImageCropPreset, label: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={preset === id}
      onClick={() => {
        setPreset(id)
        setState((current) => ({ ...current, offsetX: 0, offsetY: 0 }))
      }}
      className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
        preset === id
          ? 'border-turf-400/55 bg-turf-400/10 text-turf-100'
          : 'border-line bg-canvas/40 text-ink-muted hover:border-line-strong hover:text-ink'
      }`}
      data-crop-preset={id}
    >
      {label}
    </button>
  )

  return (
    <Dialog
      open
      onClose={onCancel}
      size="lg"
      title={title ?? labels.title}
      description={labels.description}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {labels.cancel}
          </Button>
          <Button variant="primary" onClick={() => void confirm()} disabled={!image || busy} data-crop-apply="">
            <Crop className="size-4" aria-hidden="true" />
            {busy ? labels.preparing : labels.apply}
          </Button>
        </>
      }
    >
      <div dir={ar ? 'rtl' : 'ltr'} className="grid gap-4" data-image-cropper="">
        {loadError ? (
          <p role="alert" className="rounded-lg border border-red-400/25 bg-red-400/[0.06] p-3 text-[12px] text-red-200">
            {labels.loadError}
          </p>
        ) : null}
        <div className="mx-auto w-full" style={{ maxWidth: preset === 'card' ? 320 : preset === 'original' ? 520 : 420 }}>
          <div
            ref={frameRef}
            className="relative w-full overflow-hidden rounded-2xl border border-line bg-black"
            style={{ aspectRatio: `${aspect}` }}
          >
            {image ? (
              <>
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
                  style={{ touchAction: 'none' }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={endPointer}
                  onPointerCancel={endPointer}
                  onContextMenu={(event) => event.preventDefault()}
                  aria-label={labels.title}
                  data-crop-area=""
                />
                {preset === 'circle' ? (
                  <span className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-white/40" aria-hidden="true" />
                ) : null}
              </>
            ) : (
              <span className="absolute inset-0 grid place-items-center text-[11px] text-ink-subtle">{labels.preparing}</span>
            )}
          </div>
          <p className="mt-1.5 text-center text-[10px] text-ink-subtle">{labels.hint}</p>
        </div>

        <div role="group" aria-label={labels.title} className="flex flex-wrap justify-center gap-1.5">
          {presetButton('circle', labels.circle)}
          {presetButton('square', labels.square)}
          {presetButton('card', labels.card)}
          {presetButton('original', labels.original)}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-line bg-canvas/40 p-0.5" role="group">
            {(['cover', 'fit'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={state.mode === mode}
                onClick={() => setState((current) => ({ ...current, mode, offsetX: 0, offsetY: 0 }))}
                className={`h-8 rounded-md px-2.5 text-[11px] font-semibold ${
                  state.mode === mode ? 'bg-turf-400/15 text-turf-100' : 'text-ink-muted hover:text-ink'
                }`}
                data-crop-mode={mode}
              >
                {mode === 'cover' ? labels.cover : labels.fit}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={rotate} data-crop-rotate="">
              <RotateCw className="size-3.5" aria-hidden="true" />
              {labels.rotate}
            </Button>
            <Button size="sm" variant="ghost" onClick={reset}>
              {labels.reset}
            </Button>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-[11px] font-semibold text-ink-muted">
          <ZoomIn className="size-4 shrink-0 text-turf-300" aria-hidden="true" />
          <span className="sr-only">{labels.zoom}</span>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={state.zoom}
            onChange={(event) => setZoom(Number(event.currentTarget.value))}
            aria-label={labels.zoom}
            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-turf-400"
            data-crop-zoom=""
          />
          <span className="w-10 text-right font-mono text-[10.5px] text-ink-subtle">{state.zoom.toFixed(2)}×</span>
        </label>
      </div>
    </Dialog>
  )
}
