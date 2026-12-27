import {
  BRAND_LOGO_MAX_DIMENSION, BRAND_LOGO_MAX_SOURCE_BYTES, BRAND_LOGO_MIME_TYPES, isBrandLogoDataUrl,
} from '@/domain'

export type BrandLogoError =
  | 'empty'
  | 'svg-not-allowed'
  | 'unsupported-type'
  | 'too-large'
  | 'decode-failed'
  | 'encode-failed'

interface LogoFileMeta {
  name?: string
  type: string
  size: number
}

const ALLOWED = new Set<string>(BRAND_LOGO_MIME_TYPES)
const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp']

/**
 * Validates the uploaded logo metadata before any image decoding. Raw SVG is
 * rejected explicitly (it can contain active content and is never persisted).
 */
export function validateBrandLogoFile(file: LogoFileMeta): BrandLogoError | null {
  const name = (file.name ?? '').trim().toLowerCase()
  if (file.type.toLowerCase() === 'image/svg+xml' || name.endsWith('.svg')) return 'svg-not-allowed'
  if (!file.size) return 'empty'
  if (file.size > BRAND_LOGO_MAX_SOURCE_BYTES) return 'too-large'
  const type = file.type.toLowerCase()
  const allowedByType = ALLOWED.has(type)
  const allowedByExtension = ALLOWED_EXTENSIONS.some((extension) => name.endsWith(extension))
  if (!allowedByType && !(type === '' && allowedByExtension)) return 'unsupported-type'
  return null
}

/** Keeps the original aspect ratio and limits the longest edge to `max`. */
export function brandLogoTargetSize(width: number, height: number, max = BRAND_LOGO_MAX_DIMENSION): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return { width: 0, height: 0 }
  const scale = Math.min(1, max / width, max / height)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

async function decodeImage(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; dispose: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    return { source: bitmap, width: bitmap.width, height: bitmap.height, dispose: () => bitmap.close() }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('Image decode failed.'))
      element.src = url
    })
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, dispose: () => URL.revokeObjectURL(url) }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

/**
 * Browser-only: decode a PNG/JPG/WebP upload, downscale to at most 256×256 on
 * an HTML Canvas (aspect ratio and transparency preserved) and return a
 * compact PNG Data URL. SVG never reaches this function.
 */
export async function downscaleBrandLogoFile(file: File): Promise<string> {
  const problem = validateBrandLogoFile(file)
  if (problem) throw new Error(problem)
  let decoded: Awaited<ReturnType<typeof decodeImage>>
  try {
    decoded = await decodeImage(file)
  } catch {
    throw new Error('decode-failed' satisfies BrandLogoError)
  }
  try {
    const target = brandLogoTargetSize(decoded.width, decoded.height, BRAND_LOGO_MAX_DIMENSION)
    if (!target.width || !target.height) throw new Error('decode-failed' satisfies BrandLogoError)
    const canvas = document.createElement('canvas')
    canvas.width = target.width
    canvas.height = target.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('encode-failed' satisfies BrandLogoError)
    context.clearRect(0, 0, target.width, target.height)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(decoded.source, 0, 0, target.width, target.height)
    const dataUrl = canvas.toDataURL('image/png')
    if (!isBrandLogoDataUrl(dataUrl)) throw new Error('encode-failed' satisfies BrandLogoError)
    return dataUrl
  } finally {
    decoded.dispose()
  }
}
