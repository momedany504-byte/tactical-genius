export interface InvitationLink { id: string; token: string }
const key = 'tg:workspace-invitation:v1'
const valid = (value: Partial<InvitationLink>): value is InvitationLink =>
  typeof value.id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value.id)
  && typeof value.token === 'string' && /^[a-f0-9]{64}$/.test(value.token)

/** Keep the acceptance secret only in this tab, not navigation/referrer URLs. */
export function readInvitationLink(): InvitationLink | null {
  const params = new URLSearchParams(window.location.search)
  const fromUrl = { id: params.get('invitation') ?? '', token: params.get('invite_token') ?? '' }
  if (valid(fromUrl)) {
    try { window.sessionStorage.setItem(key, JSON.stringify(fromUrl)) } catch { return fromUrl }
    params.delete('invite_token')
    window.history.replaceState(null, '', `${window.location.pathname}?${params}${window.location.hash}`)
    return fromUrl
  }
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? 'null')
    if (parsed && typeof parsed === 'object' && valid(parsed) && (!params.has('invitation') || params.get('invitation') === parsed.id)) return parsed
  } catch { /* Malformed or unavailable tab storage is not an invitation. */ }
  return null
}

export function forgetInvitationLink(): void {
  try { window.sessionStorage.removeItem(key) } catch { /* Storage may be unavailable. */ }
}
