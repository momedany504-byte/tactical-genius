export interface CloudConfig { url: string; anonKey: string }

export function getCloudConfig(): CloudConfig | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  return url && anonKey ? { url: url.replace(/\/$/, ''), anonKey } : null
}

export function cloudConfigured(): boolean { return getCloudConfig() !== null }
