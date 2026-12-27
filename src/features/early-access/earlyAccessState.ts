import { create } from 'zustand'
import type { EarlyAccessReason } from '@/config/earlyAccess'
import type { PlanId } from '@/config/pricing'

interface EarlyAccessState {
  open: boolean
  reason: EarlyAccessReason | null
  /** Plan preselected by a direct pricing-page checkout action. */
  plan: PlanId | null
  openEarlyAccess: (reason: EarlyAccessReason) => void
  openCheckout: (plan: PlanId) => void
  closeEarlyAccess: () => void
}

export const useEarlyAccessStore = create<EarlyAccessState>()((set) => ({
  open: false,
  reason: null,
  plan: null,
  openEarlyAccess: (reason) => set({ open: true, reason, plan: null }),
  openCheckout: (plan) => set({ open: true, reason: 'pro_feature', plan }),
  closeEarlyAccess: () => set({ open: false }),
}))

export function openEarlyAccess(reason: EarlyAccessReason): void {
  useEarlyAccessStore.getState().openEarlyAccess(reason)
}

export function openCheckout(plan: PlanId): void {
  useEarlyAccessStore.getState().openCheckout(plan)
}
