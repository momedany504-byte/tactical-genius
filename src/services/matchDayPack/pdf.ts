/**
 * Dependency-free single-page PDF writer for Match Day Pack exports.
 *
 * The rendered canvas is embedded as one JPEG XObject, mirroring the Studio
 * Drill Card approach: no PDF library, no network request and one printable
 * A4 page. The byte-level builder is exported separately so it can be tested
 * in Node without a DOM or a canvas implementation.
 */

export const A4_PAGE_WIDTH = 595.28
export const A4_PAGE_HEIGHT = 841.89

export interface PdfImagePageInput {
  jpeg: Uint8Array
  pixelWidth: number
  pixelHeight: number
  pageWidth?: number
  pageHeight?: number
}

function asciiBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0)
  const output = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function positiveInteger(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? Math.round(value) : fallback
}

/**
 * Builds the complete PDF byte stream (header, objects, xref, trailer).
 * Xref offsets are byte offsets, so binary JPEG data is measured in bytes, not
 * UTF-16 code units.
 */
export function buildSinglePageImagePdfBytes(input: PdfImagePageInput): Uint8Array {
  const { jpeg } = input
  if (!(jpeg instanceof Uint8Array) || jpeg.length === 0) {
    throw new Error('A JPEG image is required to build the PDF.')
  }
  const width = positiveInteger(input.pixelWidth, 1)
  const height = positiveInteger(input.pixelHeight, 1)
  const pageWidth = Number.isFinite(input.pageWidth) && (input.pageWidth ?? 0) > 0
    ? (input.pageWidth as number)
    : A4_PAGE_WIDTH
  const pageHeight = Number.isFinite(input.pageHeight) && (input.pageHeight ?? 0) > 0
    ? (input.pageHeight as number)
    : A4_PAGE_HEIGHT
  const content = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`
  const contentBytes = asciiBytes(content)
  const objects = [
    asciiBytes('<< /Type /Catalog /Pages 2 0 R >>'),
    asciiBytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    asciiBytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`),
    concatBytes([
      asciiBytes(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      asciiBytes('\nendstream'),
    ]),
    concatBytes([
      asciiBytes(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      asciiBytes('endstream'),
    ]),
  ]
  const parts: Uint8Array[] = [asciiBytes('%PDF-1.4\n%TG-MDPDF\n')]
  const offsets: number[] = [0]
  let length = parts[0]!.length
  objects.forEach((object, index) => {
    offsets.push(length)
    const chunk = concatBytes([
      asciiBytes(`${index + 1} 0 obj\n`),
      object,
      asciiBytes('\nendobj\n'),
    ])
    parts.push(chunk)
    length += chunk.length
  })
  const xrefOffset = length
  const xref = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  ].join('')
  parts.push(asciiBytes(xref))
  return concatBytes(parts)
}

export function buildSinglePageImagePdf(input: PdfImagePageInput): Blob {
  const bytes = buildSinglePageImagePdfBytes(input)
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/** Decodes the base64 payload of a `data:image/jpeg;base64,...` URL. */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) throw new Error('Invalid data URL.')
  const binary = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.95): Uint8Array {
  const dataUrl = canvas.toDataURL('image/jpeg', Math.min(1, Math.max(0.1, quality)))
  if (!dataUrl.startsWith('data:image/jpeg')) throw new Error('The canvas could not be encoded as JPEG.')
  return dataUrlToBytes(dataUrl)
}

/** Wraps a print-ready canvas in a single-page A4 PDF. */
export function buildCanvasPdf(canvas: HTMLCanvasElement, quality = 0.95): Blob {
  const jpeg = canvasToJpegBytes(canvas, quality)
  return buildSinglePageImagePdf({
    jpeg,
    pixelWidth: canvas.width,
    pixelHeight: canvas.height,
  })
}
