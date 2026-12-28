/** Client-side display gate for the gift admin panel. The server is authoritative. */
export const GIFT_OWNER_EMAIL = 'momedany504@gmail.com'

export function isGiftOwnerEmail(value: unknown): boolean {
  return typeof value === 'string' && value.trim().toLowerCase() === GIFT_OWNER_EMAIL
}
