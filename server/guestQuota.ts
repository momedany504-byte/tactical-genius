/**
 * Signed, persistent guest identity for the lifetime free-analysis allowance.
 * The HttpOnly cookie carries a random device token; the database only stores
 * its SHA-256 hash. Secrets stay on the server.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { GUEST_ANALYSIS_LIFETIME_LIMIT } from '../src/config/features.js'

export const GUEST_COOKIE_NAME = 'tg_guest_device'
export const GUEST_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60
export const GUEST_LIMIT = GUEST_ANALYSIS_LIFETIME_LIMIT

export interface GuestCookieEnvironment {
  GUEST_QUOTA_SECRET?: string
  NODE_ENV?: string
  VERCEL_ENV?: string
}

export function guestQuotaSecret(env: Pick<GuestCookieEnvironment, 'GUEST_QUOTA_SECRET'>): string {
  return env.GUEST_QUOTA_SECRET?.trim() ?? ''
}

function signature(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('hex')
}

/** Cookie value format: `<random-token>.<hmac-sha256-hex>`. */
export function signGuestCookieValue(token: string, secret: string): string {
  return `${token}.${signature(token, secret)}`
}

export function verifyGuestCookieValue(value: string | null | undefined, secret: string): string | null {
  if (!value || !secret) return null
  const separator = value.lastIndexOf('.')
  if (separator <= 0) return null
  const token = value.slice(0, separator)
  const provided = value.slice(separator + 1)
  if (!/^[a-f0-9]{32,128}$/i.test(token) || !/^[a-f0-9]{64}$/i.test(provided)) return null
  const expected = signature(token, secret)
  const left = Buffer.from(provided, 'hex')
  const right = Buffer.from(expected, 'hex')
  return left.length === right.length && timingSafeEqual(left, right) ? token : null
}

export function newGuestToken(): string {
  return randomBytes(32).toString('hex')
}

export function readCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0) continue
    if (part.slice(0, separator).trim() !== name) continue
    const value = part.slice(separator + 1).trim()
    if (!value) continue
    try {
      return decodeURIComponent(value)
    } catch {
      return value
    }
  }
  return null
}

/** True when the cookie must carry `Secure` (production deployment). */
export function isSecureDeployment(env: GuestCookieEnvironment, requestUrl?: string): boolean {
  if (env.VERCEL_ENV === 'production' || env.NODE_ENV === 'production') return true
  try {
    return requestUrl ? new URL(requestUrl).protocol === 'https:' : false
  } catch {
    return false
  }
}

export function guestCookieHeader(token: string, secret: string, secure: boolean): string {
  const attributes = [
    `${GUEST_COOKIE_NAME}=${encodeURIComponent(signGuestCookieValue(token, secret))}`,
    'Path=/',
    `Max-Age=${GUEST_COOKIE_MAX_AGE_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (secure) attributes.push('Secure')
  return attributes.join('; ')
}

export function hashGuestDeviceToken(token: string): string {
  return createHash('sha256').update(`guest-device:${token}`).digest('hex')
}

export function hashUserQuotaKey(userId: string): string {
  return createHash('sha256').update(`account:${userId}`).digest('hex')
}

/** Client IP from standard proxy headers; the caller only sees its hash. */
export function requestClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  const first = forwarded?.split(',')[0]?.trim()
  if (first) return first
  const real = request.headers.get('x-real-ip')?.trim()
  return real || 'unknown'
}

export function hashClientIp(ip: string): string {
  return createHash('sha256').update(`guest-ip:${ip.trim().toLowerCase()}`).digest('hex')
}
