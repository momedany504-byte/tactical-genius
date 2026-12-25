import { useSyncExternalStore } from 'react'
import { getStandaloneSnapshot, subscribeStandaloneMode } from '@/lib/pwa'

/** True while the page runs as an installed app (standalone or desktop app window). */
export function useStandaloneMode(): boolean {
  return useSyncExternalStore(subscribeStandaloneMode, getStandaloneSnapshot, () => false)
}
