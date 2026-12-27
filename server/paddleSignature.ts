/**
 * Paddle Billing webhook signature verification.
 *
 * `Paddle-Signature` is a semicolon-separated header:
 *   ts=<unix-seconds>;h1=<hex HMAC-SHA256>
 * The signed payload is the exact bytes `${ts}:${rawBody}`. This module never
 * uses a JSON-re-serialized body; the caller must pass the raw request text.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'

export interface ParsedPaddleSignature {
  timestamp: number
  signatures: string[]
}

export function parsePaddleSignature(header: string | null | undefined): ParsedPaddleSignature | null {
  if (!header) return null
  let timestamp: number | null = null
  const signatures: string[] = []
  for (const rawPart of header.split(';')) {
    const part = rawPart.trim()
    if (!part) continue
    const separator = part.indexOf('=')
    if (separator <= 0) continue
    const key = part.slice(0, separator).trim()
    const value = part.slice(separator + 1).trim()
    if (key === 'ts' && /^\d{1,16}$/.test(value)) {
      timestamp = Number(value)
    } else if (key === 'h1' && /^[0-9a-f]{64}$/i.test(value)) {
      signatures.push(value.toLowerCase())
    }
  }
  if (timestamp === null || !Number.isFinite(timestamp) || signatures.length === 0) return null
  return { timestamp, signatures }
}

export interface VerifyPaddleSignatureOptions {
  rawBody: string
  header: string | null | undefined
  secret: string | null | undefined
  /** Optional replay window. Disabled by default; idempotency handles replays. */
  toleranceSeconds?: number
  now?: number
}

export function verifyPaddleSignature(options: VerifyPaddleSignatureOptions): boolean {
  const secret = options.secret?.trim()
  if (!secret) return false
  const parsed = parsePaddleSignature(options.header)
  if (!parsed) return false
  if (typeof options.toleranceSeconds === 'number' && options.toleranceSeconds > 0) {
    const now = options.now ?? Date.now()
    if (Math.abs(now - parsed.timestamp * 1000) > options.toleranceSeconds * 1000) return false
  }
  const expected = createHmac('sha256', secret).update(`${parsed.timestamp}:${options.rawBody}`).digest()
  return parsed.signatures.some((signature) => {
    const candidate = Buffer.from(signature, 'hex')
    return candidate.length === expected.length && timingSafeEqual(candidate, expected)
  })
}
