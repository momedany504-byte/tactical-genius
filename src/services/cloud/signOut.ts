import { flushWorkspaceSync, waitForActiveWorkspaceWrite } from './sync'

export type SignOutSyncResult = 'synced' | 'local-only' | 'pending'

/** Confirm the complete IndexedDB project save before touching auth or cloud sync state. */
export async function signOutWithWorkspaceSync(
  saveLocal: () => Promise<boolean>,
  signOut: () => Promise<void>,
  deviceOnly = false,
): Promise<SignOutSyncResult> {
  if (!await saveLocal()) {
    throw new Error('Your device copy could not be confirmed. You are still signed in; export a backup and retry.')
  }
  let syncResult: SignOutSyncResult
  if (deviceOnly) {
    await waitForActiveWorkspaceWrite()
    syncResult = 'local-only'
  } else syncResult = await flushWorkspaceSync()
  if (syncResult === 'pending') return 'pending'
  await signOut()
  return syncResult
}
