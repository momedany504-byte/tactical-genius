export const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/
export const BROADCAST_CHAT_MAX_LENGTH = 500
export const BROADCAST_VIEWER_ID_KEY = 'tactical_genius_jitsi_viewer_id'

export interface YouTubeVideo {
  id: string
  embedUrl: string
}

export interface BroadcastChatMessage {
  id: string
  text: string
  name: string
  senderId: string
  sentAt: number
  verifiedCoach: boolean
}

export type BroadcastMode = 'interactive' | 'youtube'

export function parseYouTubeUrl(value: string): YouTubeVideo | null {
  if (typeof value !== 'string' || value.trim().length === 0 || /<|>|javascript:/i.test(value)) return null
  let url: URL
  try { url = new URL(value.trim()) } catch { return null }
  if (url.protocol !== 'https:' || url.port) return null
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  let id = ''
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const parts = url.pathname.split('/').filter(Boolean)
    if (url.pathname === '/watch') id = url.searchParams.get('v') ?? ''
    else if ((parts[0] === 'live' || parts[0] === 'embed') && parts.length === 2) id = parts[1] ?? ''
  } else if (host === 'youtu.be') {
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.length === 1) id = parts[0] ?? ''
  }
  if (!YOUTUBE_ID_PATTERN.test(id)) return null
  return { id, embedUrl: `https://www.youtube-nocookie.com/embed/${id}?controls=0&rel=0&modestbranding=1&playsinline=1&enablejsapi=1` }
}

export function validateBroadcastChatMessage(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text && Array.from(text).length <= BROADCAST_CHAT_MAX_LENGTH ? text : null
}

export function canManageBroadcast(roomId: string, userId: string | undefined): boolean {
  const ownerId = roomId.split('.')[0]
  return Boolean(userId && ownerId && userId.toLowerCase() === ownerId.toLowerCase())
}

export function broadcastTopic(lectureId: string): string {
  return `broadcast:${lectureId}`
}

export function hostBroadcastTopic(lectureId: string): string {
  return `${broadcastTopic(lectureId)}:host`
}
