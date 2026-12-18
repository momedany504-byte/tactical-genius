import { downloadBlob } from './download'

/** Captures actual WebGL pixels and the currently visible projected labels at their screen positions. */
export async function exportStudioPng(title: string, format: string): Promise<void> {
  const viewport = document.querySelector<HTMLElement>('[data-studio-viewport]')
  const source = viewport?.querySelector('canvas')
  if (!viewport || !source) throw new Error('Open a working 3D viewport before exporting PNG.')
  const bounds = source.getBoundingClientRect()
  const scale = Math.min(2, 2400 / bounds.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bounds.width * scale)
  canvas.height = Math.round(bounds.height * scale) + 64
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot create an export image.')
  source.dispatchEvent(new Event('tg-snapshot'))
  context.drawImage(source, 0, 0, canvas.width, canvas.height - 64)
  context.save()
  context.scale(scale, scale)
  context.beginPath(); context.rect(0, 0, bounds.width, bounds.height); context.clip()
  const occupied: { x: number; y: number; width: number; height: number }[] = []
  for (const host of viewport.querySelectorAll<HTMLElement>('.tg-token-label')) {
    if (getComputedStyle(host).visibility !== 'visible') continue
    const label = host.querySelector<HTMLElement>('[data-player-token],[data-empty-slot],[data-drawing] > span')
    if (!label || !label.innerText.trim()) continue
    const box = label.getBoundingClientRect()
    if (box.right <= bounds.left || box.left >= bounds.right || box.bottom <= bounds.top || box.top >= bounds.bottom) continue
    const style = getComputedStyle(label)
    // Keep partially visible captions readable at narrow export edges.
    const width = Math.min(box.width, bounds.width - 8)
    const x = Math.max(4, Math.min(box.left - bounds.left, bounds.width - width - 4))
    const initialY = Math.max(4, Math.min(box.top - bounds.top, bounds.height - box.height - 4))
    let y = initialY
    const overlaps = (candidate: number) => occupied.some((other) => x < other.x + other.width + 3 && x + width + 3 > other.x && candidate < other.y + other.height + 3 && candidate + box.height + 3 > other.y)
    for (let step = 1; overlaps(y) && step <= Math.ceil(bounds.height / (box.height + 5)) * 2; step += 1) {
      const offset = Math.ceil(step / 2) * (box.height + 5) * (step % 2 ? -1 : 1)
      const candidate = initialY + offset
      if (candidate >= 4 && candidate + box.height <= bounds.height - 4 && !overlaps(candidate)) y = candidate
    }
    occupied.push({ x, y, width, height: box.height })
    if (Math.abs(y - initialY) > 4) {
      context.strokeStyle = style.color
      context.lineWidth = 0.75
      context.beginPath(); context.moveTo(box.left - bounds.left + box.width / 2, box.top - bounds.top + box.height / 2); context.lineTo(x + width / 2, y + box.height / 2); context.stroke()
    }
    context.fillStyle = 'rgba(8,19,15,0.94)'
    context.beginPath(); context.roundRect(x, y, width, box.height, 5); context.fill()
    context.fillStyle = style.color
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    context.textBaseline = 'top'
    const fontSize = Number.parseFloat(style.fontSize)
    const lineHeight = Number.parseFloat(style.lineHeight) || fontSize * 1.3
    const words = label.innerText.trim().split(/\s+/)
    let line = ''
    let offset = 3
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (line && context.measureText(next).width > width - 8) { context.fillText(line, x + 4, y + offset, width - 8); offset += lineHeight; line = word }
      else line = next
    }
    context.fillText(line, x + 4, y + offset, width - 8)
  }
  context.restore()
  context.fillStyle = '#08130f'; context.fillRect(0, canvas.height - 64, canvas.width, 64)
  context.fillStyle = '#e8edea'; context.font = 'bold 16px sans-serif'
  context.fillText(`${title} · ${format}`, 16, canvas.height - 35, canvas.width - 32)
  context.font = '12px sans-serif'; context.fillStyle = '#9aafa3'
  context.fillText(`Tactical Genius · ${new Date().toISOString()}`, 16, canvas.height - 14, canvas.width - 32)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG encoding failed.')), 'image/png'))
  const safeName = title.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'session'
  downloadBlob(blob, `${safeName}-${format}-${Date.now()}.png`)
}
