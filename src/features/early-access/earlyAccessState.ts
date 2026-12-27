import { create } from 'zustand'
import type { EarlyAccessReason } from '@/config/earlyAccess'

interface EarlyAccessState {
  open: boolean
  reason: EarlyAccessReason | null
  openEarlyAccess: (reason: EarlyAccessReason) => void
  closeEarlyAccess: () => void
}

export const useEarlyAccessStore = create<EarlyAccessState>()((set) => ({
  open: false,
  reason: null,
  openEarlyAccess: (reason) => set({ open: true, reason }),
  closeEarlyAccess: () => set({ open: false }),
}))

export function openEarlyAccess(reason: EarlyAccessReason): void {
  useEarlyAccessStore.getState().openEarlyAccess(reason)
}
