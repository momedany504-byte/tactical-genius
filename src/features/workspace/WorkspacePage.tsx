import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, ChevronDown, Cloud, Download, FolderSync, LoaderCircle, LogOut, Plus, UserPlus, WifiOff, X } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useLanguage } from '@/services/localization'
import { downloadJson } from '@/services/export/download'
import { copyText } from '@/lib/clipboard'
import { currentProject, saveProject, useProjectStore } from '@/store/projectStore'
import { flushSimulationSaves } from '@/services/simulation/storage'
import { buildProjectReport } from '@/services/cloud/report'
import { cloudConfigured } from '@/services/cloud/config'
import {
  CloudClientError,
  createOrganization,
  acceptWorkspaceInvitation,
  cancelWorkspaceInvitation,
  completeInvitationSignIn,
  ensurePersonalWorkspace,
  inviteWorkspaceMember,
  listWorkspaceInvitations,
  listWorkspaceMembers,
  listOrganizations,
  readCloudSession,
  requestPasswordReset,
  signIn,
  signOut,
  signUp,
  subscribeCloudSession,
  updatePassword,
} from '@/services/cloud/client'
import { forgetInvitationLink, readInvitationLink } from '@/services/cloud/invitationLink'
import type { CloudOrganization, WorkspaceInvitation, WorkspaceMember } from '@/services/cloud/client'
import {
  WorkspaceSwitchBlockedError,
  getCloudSyncSnapshot,
  recoverInterruptedInstall,
  refreshWorkspace,
  resolveWorkspace,
  selectCloudWorkspace,
  subscribeCloudSync,
} from '@/services/cloud/sync'
import { signOutWithWorkspaceSync } from '@/services/cloud/signOut'
import {
  detectLegacyLocalDataForCurrentAccount,
  dismissLegacyLocalData,
  importLegacyLocalData,
  type LegacyLocalData,
} from '@/services/persistence/legacy'
import { useCapabilities } from '@/services/auth/capabilities'
import { CLOUD_SYNC_MODE } from '@/config/features'
import { isGiftOwnerEmail } from '@/config/admin'
import { AdminGiftPanel } from '@/features/account/AdminGiftPanel'

export function WorkspacePage() {
  useDocumentTitle('Account & workspace')
  const { t } = useLanguage()
  const [searchParams] = useSearchParams()
  const projectStatus = useProjectStore((state) => state.status)
  const cloudSync = useSyncExternalStore(subscribeCloudSync, getCloudSyncSnapshot, getCloudSyncSnapshot)
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, readCloudSession)
  const configured = cloudConfigured()
  const [organizationState, setOrganizationState] = useState<{ userId: string; organizations: CloudOrganization[] } | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [creatingTeam, setCreatingTeam] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'analyst' | 'coach'>('analyst')
  const [inviteUrl, setInviteUrl] = useState<{ organizationId: string; url: string } | null>(null)
  const [memberState, setMemberState] = useState<{ organizationId: string; members: WorkspaceMember[]; invitations: WorkspaceInvitation[] } | null>(null)
  // Public self-service Sign Up stays closed on the Account page. New buyers
  // create an account from /activate-account after paying; here returning
  // users/admins only see Sign in and Forgot password.
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [allowLocalOnlySignOut, setAllowLocalOnlySignOut] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [moreOpen, setMoreOpen] = useState(false)
  const [pendingDiscard, setPendingDiscard] = useState<{ workspaceId: string; workspaceName: string; message: string } | null>(null)
  const acceptingInvitation = useRef(false)
  const [legacyState, setLegacyState] = useState<{ userId: string; data: LegacyLocalData | null } | null>(null)
  const userId = session?.user.id ?? null
  const signedIn = Boolean(configured && session)
  const capabilities = useCapabilities()
  const adminOnlyMode = CLOUD_SYNC_MODE === 'admin_only'
  const restrictedLocalAccount = adminOnlyMode && !capabilities.isAdmin && capabilities.pro !== true
  const adminSync = !adminOnlyMode || capabilities.isAdmin
  const allowSignUp = CLOUD_SYNC_MODE !== 'admin_only' && capabilities.isAdmin
  const [recoveryMode, setRecoveryMode] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  // State from another account is never rendered while a new account is loading.
  const organizations = userId && organizationState?.userId === userId ? organizationState.organizations : []
  const legacy = userId && legacyState?.userId === userId ? legacyState.data : null
  const hasImportableLegacy = Boolean(legacy && (legacy.project || legacy.simulations.length || legacy.analysisHistory.length))
  const orderedOrganizations = [...organizations].sort((left, right) => left.kind === right.kind ? 0 : left.kind === 'personal' ? -1 : 1)
  const syncBadge = !online || cloudSync.status === 'offline'
    ? { label: 'Offline', tone: 'neutral' as const, icon: WifiOff }
    : signedIn
      ? cloudSync.status === 'error' || cloudSync.status === 'conflict'
        // A terminal failure must not keep claiming it is saving.
        ? { label: cloudSync.status === 'error' ? 'Sync issue' : 'Conflict', tone: 'gold' as const, icon: WifiOff }
        : projectStatus !== 'saved' || cloudSync.status === 'syncing' || cloudSync.status === 'local'
          ? { label: 'Saving…', tone: 'gold' as const, icon: LoaderCircle }
          : { label: 'Synced', tone: 'turf' as const, icon: Check }
      : null

  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  useEffect(() => {
    if (!adminSync || !userId || !configured) return
    let current = true
    void (async () => {
      try {
        await ensurePersonalWorkspace()
        const items = await listOrganizations()
        if (!current || readCloudSession()?.user.id !== userId) return
        setOrganizationState({ userId, organizations: items })
      } catch (error) {
        if (current && readCloudSession()?.user.id === userId) {
          setMessage(error instanceof Error ? error.message : 'Workspaces could not be loaded.')
        }
      }
    })()
    return () => { current = false }
  }, [userId, configured, reloadKey, adminSync])
  useEffect(() => {
    const invitationLink = readInvitationLink()
    if (!adminSync) return
    if (!invitationLink || acceptingInvitation.current) return
    acceptingInvitation.current = true
    void (async () => {
      try {
        await completeInvitationSignIn()
        if (!readCloudSession()) {
          setMessage('Sign in with the email address that received the invitation to accept workspace access.')
          acceptingInvitation.current = false
          return
        }
        await acceptWorkspaceInvitation(invitationLink.id, invitationLink.token)
        forgetInvitationLink()
        window.history.replaceState(null, '', window.location.pathname)
        setReloadKey((value) => value + 1)
        setMessage('Invitation accepted. The team workspace is now in your workspace list.')
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'The invitation could not be accepted.')
        acceptingInvitation.current = false
      }
    })()
  }, [userId, searchParams, adminSync])
  useEffect(() => {
    if (!window.location.hash.includes('type=recovery')) return
    void (async () => {
      try {
        const ok = await completeInvitationSignIn()
        if (ok) setRecoveryMode(true)
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'The password reset link could not be verified.')
      }
    })()
  }, [])
  const selectedOrganization = organizations.find((organization) => organization.id === cloudSync.workspaceId && organization.kind === 'team')
  const canManageSelected = Boolean(selectedOrganization && /^(owner|admin)$/.test(selectedOrganization.role))
  useEffect(() => {
    if (!selectedOrganization) return
    let current = true
    void Promise.all([
      listWorkspaceMembers(selectedOrganization.id),
      canManageSelected ? listWorkspaceInvitations(selectedOrganization.id) : Promise.resolve([]),
    ])
      .then(([members, invitations]) => { if (current) setMemberState({ organizationId: selectedOrganization.id, members, invitations }) })
      .catch((error) => { if (current) setMessage(error instanceof Error ? error.message : 'Workspace members could not be loaded.') })
    return () => { current = false }
  }, [selectedOrganization, canManageSelected, reloadKey])
  useEffect(() => {
    // Older unscoped local data is only ever inspected inside a signed-in account context.
    if (!userId) return
    let current = true
    void detectLegacyLocalDataForCurrentAccount().then((found) => {
      if (current && readCloudSession()?.user.id === userId) setLegacyState({ userId, data: found })
    }).catch(() => { if (current && readCloudSession()?.user.id === userId) setLegacyState({ userId, data: null }) })
    return () => { current = false }
  }, [userId, reloadKey])

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setMessage('')
    try { await action() }
    catch (error) { setMessage(error instanceof CloudClientError ? error.message : error instanceof Error ? error.message : 'The action could not be completed.') }
    finally { setBusy(false) }
  }
  const openCloudWorkspace = (workspaceId: string, workspaceName: string) => void run(async () => {
    setPendingDiscard(null)
    try { await selectCloudWorkspace(workspaceId) }
    catch (error) {
      if (error instanceof WorkspaceSwitchBlockedError && error.canDiscardLocal) {
        setPendingDiscard({ workspaceId, workspaceName, message: error.message })
      }
      throw error
    }
  })
  const handleSignOut = (keepDeviceCopyOnly = false) => void run(async () => {
    const saveLocal = async () => {
      if (!await saveProject()) return false
      await flushSimulationSaves()
      return true
    }
    const syncResult = await signOutWithWorkspaceSync(saveLocal, signOut, keepDeviceCopyOnly)
    if (syncResult === 'pending' && !keepDeviceCopyOnly) {
      setAllowLocalOnlySignOut(true)
      setMessage('Your work is saved on this device, but the shared workspace has not confirmed the latest changes. Retry sync, or choose “Sign out with device copy only”.')
      return
    }
    // Clearing the session switches both local project and cloud sync runtimes to the isolated guest scope.
    setOrganizationState(null); setLegacyState(null); setAllowLocalOnlySignOut(false); setInviteUrl(null)
    setMessage(syncResult === 'synced'
      ? 'Signed out. Your device and shared workspace copies are saved.'
      : 'Signed out. Your work is saved on this device only; it will not appear on another device until you sync a workspace.')
  })
  // While Cross-device Sync is admin-only, everyone else gets a calm account
  // view with no workspace lists, sync controls, errors or background pushes.
  if (restrictedLocalAccount) {
    if (session && capabilities.status !== 'verified') {
      return (
        <div className="mx-auto w-full max-w-[760px] px-5 py-10 sm:px-8">
          <Card className="p-6 text-center text-[12px] text-ink-muted" data-account-checking="">
            {t('Checking your account…')}
          </Card>
        </div>
      )
    }
    return (
      <div className="mx-auto w-full max-w-[760px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
        <div className="space-y-4 sm:space-y-5">
          <PageHeader eyebrow={t('Your account')} title={t('Account')} icon={Cloud} description={t('Optional sign-in. Your coaching work stays on this device.')} />
          <Card className="p-5 sm:p-6" data-account-local-first="">
            {session ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-[13px] text-ink"><bdi>{session.user.email ?? session.user.id}</bdi></p>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => handleSignOut()} data-account-sign-out="">
                    <LogOut className="size-3.5" aria-hidden="true" />{t('Sign out')}
                  </Button>
                </div>
                <p className="mt-3 rounded-lg border border-line bg-canvas/50 p-3 text-[12px] leading-6 text-ink-muted" data-account-local-note="">
                  {t('Projects stay saved on this device while cross-device sync is coming soon.')}
                </p>
              </>
            ) : (
              <>
                <p className="text-[12px] leading-6 text-ink-muted">{t('Sign in with your email. No account is needed to use the Studio and save on this device.')}</p>
                {configured ? (
                  <AuthForm
                    mode="sign-in"
                    allowSignUp={false}
                    email={email}
                    password={password}
                    onMode={() => setMode('sign-in')}
                    onEmail={setEmail}
                    onPassword={setPassword}
                    onSubmit={() => {
                      if (mode !== 'sign-in') setMode('sign-in')
                      void run(async () => {
                        const next = await signIn(email, password)
                        if (next) setMessage('Signed in.')
                      })
                    }}
                    busy={busy}
                  />
                ) : (
                  <p className="mt-3 text-[12px] text-ink-muted">{t('Sign-in is not available right now. You can keep working on this device.')}</p>
                )}
              </>
            )}
            {message ? <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">{t(message)}</p> : null}
          </Card>
        </div>
      </div>
    )
  }
  const authenticate = () => void run(async () => {
    const next = mode === 'sign-in' ? await signIn(email, password) : await signUp(email, password)
    if (next) setMessage(mode === 'sign-in' ? 'Signed in. Loading your private workspace and local data…' : 'Account created and signed in. Loading your private workspace…')
    else setMessage('Account created. Check your email to confirm it, then sign in.')
  })
  const sendPasswordReset = () => void run(async () => {
    if (!email.trim()) {
      setMessage('Enter your account email first, then choose Forgot password.')
      return
    }
    await requestPasswordReset(email.trim(), `${window.location.origin}/workspace?reset=password`)
    setMessage('If that email has an account, a password reset link is on its way. Open it to choose a new password.')
  })
  const importLegacy = () => void run(async () => {
    await importLegacyLocalData()
    if (userId) setLegacyState({ userId, data: null })
    setReloadKey((value) => value + 1)
    setMessage('Older local data imported into this account. A backup was kept.')
  })
  const hideLegacy = () => {
    try {
      dismissLegacyLocalData()
      if (userId) setLegacyState({ userId, data: null })
      setMessage('Older local data stays hidden and untouched on this device.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Older local data could not be hidden.') }
  }
  const downloadLegacyBackup = () => {
    if (!legacy) return
    downloadJson({ schemaVersion: 'legacy-local-backup', project: legacy.projectRaw, simulations: legacy.simulationsRaw, analysisHistory: legacy.analysisHistory }, 'tactical-genius-legacy-local-backup.json')
  }
  const downloadReport = () => {
    const blob = new Blob([buildProjectReport(currentProject())], { type: 'text/html' })
    const url = URL.createObjectURL(blob); const link = document.createElement('a')
    link.href = url; link.download = 'tactical-genius-coaching-report.html'; link.click(); URL.revokeObjectURL(url)
  }
  const activeInviteUrl = inviteUrl && inviteUrl.organizationId === selectedOrganization?.id ? inviteUrl.url : ''
  const showConflict = Boolean(cloudSync.review || cloudSync.recoveryPending)

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-4 sm:space-y-5">
        <PageHeader
          eyebrow="Your account"
          title="Account & workspace"
          icon={Cloud}
          description="Your account, workspaces and team access."
        />

        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">{t('Account')}</h2>
            {syncBadge ? <Badge tone={syncBadge.tone} icon={syncBadge.icon} size="sm">{t(syncBadge.label)}</Badge> : null}
          </div>

          {signedIn ? (
            <>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 truncate text-[13px] text-ink"><bdi>{session?.user.email ?? session?.user.id}</bdi></p>
                <div className="flex flex-wrap gap-2">
                  {allowLocalOnlySignOut && cloudSync.status !== 'synced' ? <Button size="sm" variant="danger" disabled={busy} onClick={() => handleSignOut(true)}><LogOut className="size-3.5" />{t('Sign out with device copy only')}</Button> : null}
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => handleSignOut()}><LogOut className="size-3.5" />{t('Sign out')}</Button>
                </div>
              </div>
              {allowLocalOnlySignOut && cloudSync.status !== 'synced' ? <p className="mt-2 text-[11px] leading-5 text-gold-200">{t('Unsynced changes may not appear on another device.')}</p> : null}
              {cloudSync.status === 'error' ? (
                <p role="alert" data-sync-error="" className="mt-3 break-words rounded-lg border border-gold-300/25 bg-gold-300/[0.04] p-3 text-[11px] leading-5 text-gold-200">
                  <bdi>{cloudSync.message}</bdi>
                </p>
              ) : null}
            </>
          ) : configured ? (
            <>
              <p className="mt-3 text-[12px] text-ink-muted">{t('Sign in to sync across your devices.')}</p>
              <AuthForm mode={mode} allowSignUp={allowSignUp} email={email} password={password} onMode={() => setMode('sign-in')} onEmail={setEmail} onPassword={setPassword} onSubmit={authenticate} onForgot={sendPasswordReset} busy={busy} />
            </>
          ) : (
            <p className="mt-3 text-[12px] leading-5 text-ink-muted">{t('Cloud sync is not configured. Work stays on this device.')}</p>
          )}
          {message ? <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">{t(message)}</p> : null}
        </Card>

        {signedIn && capabilities.isAdmin && isGiftOwnerEmail(session?.user.email) ? (
          <AdminGiftPanel accessToken={session?.access_token ?? ''} />
        ) : null}

        {recoveryMode && session ? (
          <Card className="p-5 sm:p-6" data-password-recovery="">
            <h2 className="text-[15px] font-semibold text-ink">{t('Choose a new password')}</h2>
            <label className="mt-3 block text-[12px] font-semibold text-ink-muted">
              {t('New password')}
              <input
                className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={newPassword}
                onChange={(event) => setNewPassword(event.currentTarget.value)}
              />
            </label>
            <Button
              className="mt-3"
              disabled={busy || newPassword.length < 8}
              onClick={() => void run(async () => {
                await updatePassword(newPassword)
                setNewPassword('')
                setRecoveryMode(false)
                setMessage('Password updated. You are signed in.')
              })}
            >
              {t('Update password')}
            </Button>
          </Card>
        ) : null}

        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">{t('Workspaces')}</h2>
          {signedIn ? (
            <>
              {orderedOrganizations.length ? (
                <ul className="mt-4 space-y-2">
                  {orderedOrganizations.map((organization) => {
                    const active = cloudSync.workspaceId === organization.id
                    return (
                      <li key={organization.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${active ? 'border-turf-400/35 bg-turf-400/[0.05]' : 'border-line'}`}>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-ink"><bdi>{organization.name}</bdi></p>
                          <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-ink-subtle">{t(organization.kind === 'personal' ? 'Personal' : 'Team')}</p>
                        </div>
                        <Button
                          size="sm"
                          variant={active ? 'primary' : 'secondary'}
                          disabled={busy || active}
                          aria-current={active ? 'true' : undefined}
                          style={active ? { opacity: 1 } : undefined}
                          onClick={() => openCloudWorkspace(organization.id, organization.name)}
                        >
                          {active ? <Check className="size-3.5" /> : <FolderSync className="size-3.5" />}
                          {t(active ? 'Active' : 'Open')}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="mt-3 text-[12px] text-ink-muted">{t('Preparing your workspace…')}</p>}

              {pendingDiscard && organizations.some((organization) => organization.id === pendingDiscard.workspaceId) ? (
                <div role="alert" data-sync-switch-confirm="" className="mt-4 rounded-xl border border-gold-300/25 bg-gold-300/[0.04] p-3">
                  <p className="text-[11px] font-semibold text-ink">{t('The workspace could not be opened yet.')}</p>
                  <p className="mt-1 break-words text-[11px] leading-5 text-gold-200"><bdi>{pendingDiscard.message}</bdi></p>
                  <p className="mt-1 text-[11px] leading-5 text-ink-muted"><bdi>{pendingDiscard.workspaceName}</bdi> · {t('Retry sync first. Continuing discards the unsynced changes on this device; a recovery copy is kept.')}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => openCloudWorkspace(pendingDiscard.workspaceId, pendingDiscard.workspaceName)}><FolderSync className="size-3.5" />{t('Retry sync')}</Button>
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => void run(async () => {
                      const target = pendingDiscard
                      if (!target) return
                      await selectCloudWorkspace(target.workspaceId, { discardLocalChanges: true })
                      setPendingDiscard(null)
                    })}><FolderSync className="size-3.5" />{t('Discard local changes and switch')}</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPendingDiscard(null)}>{t('Cancel')}</Button>
                  </div>
                </div>
              ) : null}

              {creatingTeam ? (
                <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(event) => {
                  event.preventDefault()
                  void run(async () => {
                    if (!userId || !organizationName.trim()) return
                    const created = await createOrganization(organizationName.trim())
                    setOrganizationState((current) => current && current.userId === userId
                      ? { ...current, organizations: [...current.organizations, created] }
                      : { userId, organizations: [created] })
                    setOrganizationName('')
                    setCreatingTeam(false)
                    try {
                      await selectCloudWorkspace(created.id)
                      setMessage('Team workspace created.')
                    } catch (error) {
                      if (error instanceof WorkspaceSwitchBlockedError && error.canDiscardLocal) {
                        setPendingDiscard({ workspaceId: created.id, workspaceName: created.name, message: error.message })
                      }
                      throw error
                    }
                  })
                }}>
                  <label className="min-w-[200px] flex-1 text-[11px] text-ink-muted">
                    {t('Workspace name')}
                    <input aria-label={t('Workspace name')} maxLength={120} className="mt-1 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" placeholder={t('For example, First Team')} value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} />
                  </label>
                  <Button type="submit" size="sm" disabled={busy || !organizationName.trim()}><Plus className="size-3.5" />{t('Create workspace')}</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setCreatingTeam(false); setOrganizationName('') }}>{t('Cancel')}</Button>
                </form>
              ) : (
                <Button size="sm" variant="secondary" className="mt-4" onClick={() => setCreatingTeam(true)}><Plus className="size-3.5" />{t('New Team Workspace')}</Button>
              )}
            </>
          ) : (
            <p className="mt-3 text-[12px] leading-5 text-ink-muted">{t(configured ? 'Sign in to see your shared workspaces.' : 'Connect Cloud Sync to sync workspaces across your devices.')}</p>
          )}
        </Card>

        {selectedOrganization ? (
          <Card className="p-5 sm:p-6" data-workspace-members={selectedOrganization.id}>
            <SectionHeader title="Team Members" headingLevel="h2" />
            <p className="mt-2 text-[11px] text-ink-muted"><bdi>{selectedOrganization.name}</bdi></p>
            {canManageSelected ? (
              <form className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_190px_auto]" onSubmit={(event) => {
                event.preventDefault()
                void run(async () => {
                  const createdInviteUrl = await inviteWorkspaceMember(selectedOrganization.id, inviteEmail, inviteRole)
                  setInviteUrl({ organizationId: selectedOrganization.id, url: createdInviteUrl })
                  setInviteEmail('')
                  setReloadKey((value) => value + 1)
                  setMessage('Invite link created. It can be used once by the invited email.')
                })
              }}>
                <input aria-label={t('Invite email')} type="email" required maxLength={320} value={inviteEmail} onChange={(event) => { setInviteEmail(event.target.value); setInviteUrl(null) }} placeholder="name@example.com" className="h-10 min-w-0 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" />
                <select aria-label={t('Invitation role')} value={inviteRole} onChange={(event) => setInviteRole(event.target.value as 'analyst' | 'coach')} className="h-10 rounded-lg border border-line bg-canvas/70 px-3 text-[12px] text-ink">
                  <option value="analyst">{t('Analyst (read-only)')}</option>
                  <option value="coach">{t('Coach (editor)')}</option>
                </select>
                <Button type="submit" size="sm" disabled={busy || !inviteEmail.trim()}><UserPlus className="size-3.5" />{t('Create invite link')}</Button>
              </form>
            ) : null}
            {canManageSelected && activeInviteUrl ? (
              <div className="mt-3 rounded-xl border border-turf-400/25 bg-turf-400/[0.04] p-3">
                <p className="text-[11px] font-semibold text-ink">{t('Invite link')}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input aria-label={t('Created invite link')} readOnly value={activeInviteUrl} onFocus={(event) => event.currentTarget.select()} className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas/70 px-2 text-[11px] text-ink-muted" />
                  <Button size="sm" variant="secondary" onClick={() => void copyText(activeInviteUrl).then((copied) => setMessage(copied ? 'Invite link copied.' : 'Select and copy the invite link above.'))}>{t('Copy link')}</Button>
                </div>
                <p className="mt-2 text-[10px] leading-4 text-ink-subtle">{t('The link works once for the invited email and expires in 7 days.')}</p>
              </div>
            ) : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <section>
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">{t('Members')}</h3>
                <ul className="mt-2 space-y-2">
                  {(memberState?.organizationId === selectedOrganization.id ? memberState.members : []).map((member) => (
                    <li key={member.user_id} className="flex items-center justify-between gap-2 rounded-lg border border-line p-2.5 text-[11px]">
                      <span className="min-w-0 truncate text-ink-muted">
                        <bdi>{member.user_id === userId ? (session?.user.email ?? member.display_name ?? member.user_id) : (member.email ?? member.display_name ?? member.user_id)}</bdi>
                        {member.user_id === userId ? <span className="ms-1 text-ink-subtle">· {t('You')}</span> : null}
                      </span>
                      <Badge tone={member.role === 'owner' || member.role === 'admin' ? 'gold' : 'neutral'} size="sm">{member.role}</Badge>
                    </li>
                  ))}
                </ul>
              </section>
              {canManageSelected && memberState?.organizationId === selectedOrganization.id && memberState.invitations.length > 0 ? (
                <section>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">{t('Pending invitations')}</h3>
                  <ul className="mt-2 space-y-2">
                    {memberState.invitations.filter((invitation) => invitation.link_ready_at || invitation.delivered_at).map((invitation) => (
                      <li key={invitation.id} className="flex items-center justify-between gap-2 rounded-lg border border-line p-2.5 text-[11px]">
                        <span className="min-w-0"><span className="block truncate text-ink"><bdi>{invitation.email}</bdi></span><span className="text-ink-subtle">{t(invitation.role === 'analyst' ? 'Analyst (read-only)' : 'Coach (editor)')}</span></span>
                        <Button size="sm" variant="ghost" aria-label={`${t('Cancel invitation')}: ${invitation.email}`} disabled={busy} onClick={() => void run(async () => {
                          await cancelWorkspaceInvitation(invitation.id)
                          setReloadKey((value) => value + 1)
                          setMessage('Invitation cancelled.')
                        })}><X className="size-3.5" />{t('Cancel')}</Button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </Card>
        ) : null}

        <details
          className="group rounded-xl border border-line/70 bg-surface/40"
          open={moreOpen || showConflict}
          onToggle={(event) => setMoreOpen(event.currentTarget.open)}
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[12px] font-semibold text-ink-muted [&::-webkit-details-marker]:hidden hover:text-ink">
            <span>{t('More')}</span>
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-4 border-t border-line/70 p-4">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={downloadReport}><Download className="size-3.5" />{t('Export coaching report')}</Button>
              {signedIn && cloudSync.workspaceId && cloudSync.status !== 'synced' && !cloudSync.review ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => refreshWorkspace())}><FolderSync className="size-3.5" />{t('Retry sync')}</Button> : null}
            </div>

            {signedIn && (cloudSync.status === 'error' || cloudSync.status === 'conflict' || cloudSync.status === 'offline') ? (
              <section data-sync-details="" className="rounded-xl border border-gold-300/20 p-4">
                <h3 className="text-[12px] font-semibold text-ink">{t('Sync details')}</h3>
                <p className="mt-1 break-words text-[11px] leading-5 text-ink-muted"><bdi>{cloudSync.message}</bdi></p>
              </section>
            ) : null}

            {cloudSync.review ? (
              <section className="rounded-xl border border-gold-300/25 p-4">
                <h3 className="text-[12px] font-semibold text-ink">{t('Resolve sync conflict')}</h3>
                <p className="mt-1 text-[11px] leading-5 text-ink-muted">{t('Both copies changed since the last sync. Choose which one to keep.')}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-line p-3">
                    <p className="text-[11px] font-semibold text-ink">{t('This device')}</p>
                    <p className="mt-1 text-[11px] text-ink-muted">{cloudSync.review.local.project.data.sessions.length} {t('sessions')} · {cloudSync.review.local.simulations.length} {t('simulator records')}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="ghost" onClick={() => downloadJson(cloudSync.review!.local, 'tactical-genius-device-workspace.json')}><Download className="size-3.5" />{t('Download device copy')}</Button>
                      <Button size="sm" disabled={busy || !organizations.find((item) => item.id === cloudSync.review?.workspaceId)?.role.match(/^(owner|admin|coach)$/)} onClick={() => void run(() => resolveWorkspace('device'))}>{t('Use this device’s copy')}</Button>
                    </div>
                  </div>
                  <div className="rounded-lg border border-line p-3">
                    <p className="text-[11px] font-semibold text-ink">{t('Shared workspace')}</p>
                    <p className="mt-1 text-[11px] text-ink-muted">{cloudSync.review.remote ? `${cloudSync.review.remote.project.data.sessions.length} ${t('sessions')} · ${cloudSync.review.remote.simulations.length} ${t('simulator records')}` : t('No shared copy yet')}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {cloudSync.review.remote ? <Button size="sm" variant="ghost" onClick={() => downloadJson(cloudSync.review!.remote, 'tactical-genius-shared-workspace.json')}><Download className="size-3.5" />{t('Download shared copy')}</Button> : null}
                      <Button size="sm" variant="secondary" disabled={busy || !cloudSync.review.remote} onClick={() => void run(() => resolveWorkspace('shared'))}>{t('Use shared copy')}</Button>
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            {cloudSync.recoveryPending ? (
              <section className="rounded-xl border border-danger/30 p-4">
                <h3 className="text-[12px] font-semibold text-ink">{t('Recover interrupted sync')}</h3>
                <p className="mt-1 text-[11px] leading-5 text-ink-muted">{t('A save was interrupted. Restore the copy from before, or finish the interrupted restore.')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void run(() => recoverInterruptedInstall('before'))}>{t('Restore copy from before')}</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => recoverInterruptedInstall('target'))}>{t('Finish restoring selected copy')}</Button>
                </div>
              </section>
            ) : null}

            {legacy ? (
              <section data-legacy-local-offer="" className="rounded-xl border border-gold-300/20 p-4">
                <h3 className="text-[12px] font-semibold text-ink">{t('Older local data')}</h3>
                <p className="mt-1 text-[11px] leading-5 text-ink-muted">{t('This browser has older coaching data saved before accounts.')}</p>
                {legacy.projectError ? <p role="alert" className="mt-2 text-[11px] leading-5 text-danger">{t('Some older local project data could not be read. Download the backup before importing.')}</p> : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {hasImportableLegacy ? <Button size="sm" disabled={busy} onClick={importLegacy} data-import-legacy-local=""><Download className="size-3.5" />{t('Import into this account')}</Button> : null}
                  <Button size="sm" variant="secondary" onClick={downloadLegacyBackup} data-download-legacy-local=""><Download className="size-3.5" />{t('Download backup')}</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={hideLegacy} data-dismiss-legacy-local="">{t('Keep hidden')}</Button>
                </div>
              </section>
            ) : null}
          </div>
        </details>
      </div>
    </div>
  )
}

function AuthForm({ mode, email, password, onMode, onEmail, onPassword, onSubmit, onForgot, busy, allowSignUp = true }: { mode: 'sign-in' | 'sign-up'; email: string; password: string; onMode: (mode: 'sign-in' | 'sign-up') => void; onEmail: (value: string) => void; onPassword: (value: string) => void; onSubmit: () => void; onForgot?: () => void; busy: boolean; allowSignUp?: boolean }) {
  return (
    <div className="mt-4 space-y-3">
      <label className="block text-[12px] font-semibold text-ink-muted">Email<input autoComplete="email" className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" type="email" value={email} onChange={(event) => onEmail(event.target.value)} /></label>
      <label className="block text-[12px] font-semibold text-ink-muted">Password<input autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" type="password" value={password} onChange={(event) => onPassword(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onSubmit} disabled={busy || !email.trim() || password.length < 8}>{mode === 'sign-in' ? 'Sign in' : 'Create account'}</Button>
        {allowSignUp ? <Button variant="ghost" onClick={() => onMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>{mode === 'sign-in' ? 'Create account' : 'Already have an account? Sign in'}</Button> : null}
        {mode === 'sign-in' && onForgot ? <Button variant="ghost" onClick={onForgot} disabled={busy}>Forgot password</Button> : null}
      </div>
    </div>
  )
}
