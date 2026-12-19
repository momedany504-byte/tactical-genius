import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Cloud, Download, FolderSync, LockKeyhole, LogOut, Network, Plus, ShieldCheck, UserPlus, Wifi, WifiOff, X } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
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
  loadCloudProject,
  readCloudSession,
  signIn,
  signOut,
  signUp,
  subscribeCloudSession,
} from '@/services/cloud/client'
import { forgetInvitationLink, readInvitationLink } from '@/services/cloud/invitationLink'
import type { CloudOrganization, CloudProjectRecord, WorkspaceInvitation, WorkspaceMember } from '@/services/cloud/client'
import {
  getCloudSyncSnapshot,
  recoverInterruptedInstall,
  refreshWorkspace,
  resolveWorkspace,
  restoreWorkspaceBackup,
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

export function WorkspacePage() {
  useDocumentTitle('Account and workspace')
  const [searchParams] = useSearchParams()
  const projectStatus = useProjectStore((state) => state.status)
  const sessions = useProjectStore((state) => state.sessions)
  const cloudSync = useSyncExternalStore(subscribeCloudSync, getCloudSyncSnapshot, getCloudSyncSnapshot)
  const session = useSyncExternalStore(subscribeCloudSession, readCloudSession, readCloudSession)
  const configured = cloudConfigured()
  const [organizationState, setOrganizationState] = useState<{
    userId: string
    organizations: CloudOrganization[]
    copies: Record<string, CloudProjectRecord | null>
  } | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'analyst' | 'coach'>('analyst')
  const [inviteUrl, setInviteUrl] = useState('')
  const [memberState, setMemberState] = useState<{ organizationId: string; members: WorkspaceMember[]; invitations: WorkspaceInvitation[] } | null>(null)
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>(() => searchParams.get('mode') === 'sign-up' ? 'sign-up' : 'sign-in')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [allowLocalOnlySignOut, setAllowLocalOnlySignOut] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const acceptingInvitation = useRef(false)
  const [legacyState, setLegacyState] = useState<{ userId: string; data: LegacyLocalData | null } | null>(null)
  const userId = session?.user.id ?? null
  // State from another account is never rendered while a new account is loading.
  const organizations = userId && organizationState?.userId === userId ? organizationState.organizations : []
  const cloudCopies = userId && organizationState?.userId === userId ? organizationState.copies : {}
  const legacy = userId && legacyState?.userId === userId ? legacyState.data : null
  const hasImportableLegacy = Boolean(legacy && (legacy.project || legacy.simulations.length || legacy.analysisHistory.length))
  const workspaceStatus = projectStatus === 'error' || projectStatus === 'memory' || projectStatus === 'loading'
    ? 'Needs attention'
    : projectStatus === 'unsaved' || projectStatus === 'saving'
      ? 'Syncing'
      : configured && cloudSync.workspaceId
        ? cloudSync.status === 'synced'
          ? 'Synced'
          : cloudSync.status === 'syncing'
            ? 'Syncing'
            : cloudSync.status === 'conflict'
              ? 'Review copies'
              : 'Saved on this device'
        : 'Saved on this device'

  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  useEffect(() => {
    if (!userId) return
    let current = true
    void (async () => {
      try {
        await ensurePersonalWorkspace()
        const items = await listOrganizations()
        if (!current || readCloudSession()?.user.id !== userId) return
        const copies = await Promise.all(items.map(async (organization) => [organization.id, await loadCloudProject(organization.id, userId)] as const))
        if (current && readCloudSession()?.user.id === userId) {
          setOrganizationState({ userId, organizations: items, copies: Object.fromEntries(copies) })
        }
      } catch (error) {
        if (current && readCloudSession()?.user.id === userId) {
          setMessage(error instanceof Error ? error.message : 'Workspaces could not be loaded.')
        }
      }
    })()
    return () => { current = false }
  }, [userId, reloadKey])
  useEffect(() => {
    const invitationLink = readInvitationLink()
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
  }, [userId, searchParams])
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
    setOrganizationState(null); setLegacyState(null); setAllowLocalOnlySignOut(false)
    setMessage(syncResult === 'synced'
      ? 'Signed out. Your device and shared workspace copies are saved.'
      : 'Signed out. Your work is saved on this device only; it will not appear on another device until you sync a workspace.')
  })
  const authenticate = () => void run(async () => {
    const next = mode === 'sign-in' ? await signIn(email, password) : await signUp(email, password)
    if (next) setMessage(mode === 'sign-in' ? 'Signed in. Loading your private workspace and local data…' : 'Account created and signed in. Loading your private workspace…')
    else setMessage('Account created. Check your email to confirm it, then sign in.')
  })
  const importLegacy = () => void run(async () => {
    const result = await importLegacyLocalData()
    if (userId) setLegacyState({ userId, data: null })
    setReloadKey((value) => value + 1)
    setMessage(`Imported ${result.sessions} session(s), ${result.simulations} simulator record(s) and ${result.analyses} analyses into this account. Backups were kept; nothing is uploaded until you confirm a copy.`)
  })
  const hideLegacy = () => {
    try {
      dismissLegacyLocalData()
      if (userId) setLegacyState({ userId, data: null })
      setMessage('Older local data stays hidden and untouched in this browser.')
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
  const personalWorkspace = organizations.find((organization) => organization.kind === 'personal' && organization.ownerId === userId)
  const comparisonOrganization = organizations.find((organization) => organization.id === cloudSync.review?.workspaceId)
    ?? organizations.find((organization) => organization.id === cloudSync.workspaceId)
    ?? personalWorkspace
  const comparisonCopy = comparisonOrganization ? cloudCopies[comparisonOrganization.id] : null

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow="Your account"
          title="Account and workspace"
          icon={Cloud}
          description="Keep sessions, squads, formations and simulator work private to your account and available across your signed-in devices."
          meta={<Badge tone={workspaceStatus === 'Synced' ? 'turf' : workspaceStatus === 'Needs attention' || workspaceStatus === 'Review copies' ? 'gold' : 'neutral'} icon={workspaceStatus === 'Needs attention' || !online ? WifiOff : Wifi}>{workspaceStatus}</Badge>}
        />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <div className="space-y-4">
            <Card className="p-5 sm:p-6">
              <SectionHeader
                eyebrow="Sign in to sync"
                title={configured ? 'Your coaching account' : 'Local work is ready'}
                headingLevel="h2"
                description={configured ? 'Signed-out work is isolated from every account. Sign in to open your own private workspace and compare copies before syncing.' : 'Connect Supabase when your workspace is configured. Local work stays isolated per account or guest on this browser.'}
              />
              {configured && session ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-turf-400/20 bg-turf-400/[0.04] p-3">
                  <div>
                    <p className="text-[12px] font-semibold text-ink">{session.user.email ?? session.user.id}</p>
                    <p className="mt-1 text-[11px] text-ink-muted">{cloudSync.message}</p>
                    {!cloudSync.workspaceId ? <p className="mt-1 text-[11px] text-gold-200">No workspace selected. Work is saved on this browser and device only.</p> : null}
                    {allowLocalOnlySignOut && cloudSync.status !== 'synced' ? <p className="mt-2 text-[11px] text-gold-200">Unsynced changes may not appear on another device.</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {cloudSync.workspaceId && cloudSync.status !== 'synced' && !cloudSync.review ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => refreshWorkspace())}><FolderSync className="size-3.5" />Retry sync</Button> : null}
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => handleSignOut()}><LogOut className="size-3.5" />Sign out</Button>
                    {allowLocalOnlySignOut && cloudSync.status !== 'synced' ? <Button size="sm" variant="danger" disabled={busy} onClick={() => handleSignOut(true)}><LogOut className="size-3.5" />Sign out with device copy only</Button> : null}
                  </div>
                </div>
              ) : configured ? (
                <>
                  <AuthForm mode={mode} email={email} password={password} onMode={setMode} onEmail={setEmail} onPassword={setPassword} onSubmit={authenticate} busy={busy} />
                  <p className="mt-3 text-[11px] leading-5 text-ink-muted">Signed out, you only see an isolated guest workspace. Account data stays hidden on this browser until its owner signs in.</p>
                </>
              ) : (
                <div className="mt-4 rounded-xl border border-gold-300/20 bg-gold-300/[0.04] p-4 text-[12px] leading-5 text-ink-muted">
                  <p className="flex items-center gap-2 font-semibold text-ink"><LockKeyhole className="size-4 text-gold-200" />Local mode</p>
                  <p className="mt-1">Your work stays on this browser and device, isolated per account. Cloud sync starts only after cloud access is configured and you confirm a workspace copy.</p>
                </div>
              )}
              {message ? <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">{message}</p> : null}
            </Card>

            {legacy ? (
              <Card className="border-gold-300/20 p-5 sm:p-6" data-legacy-local-offer="">
                <SectionHeader
                  eyebrow="Older local data"
                  title="Data from before account storage"
                  headingLevel="h2"
                  description="Older unscoped local data is hidden from signed-out visitors and is only offered inside the signed-in account. Original records are left untouched."
                />
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <Inventory label="Older local project" value={legacy.project ? `${legacy.project.data.sessions.length} sessions · ${legacy.project.data.squads.length} squads` : 'Damaged · raw backup only'} />
                  <Inventory label="Older simulator records" value={`${legacy.simulations.length}${legacy.invalidSimulationCount ? ` · ${legacy.invalidSimulationCount} damaged` : ''}`} />
                  <Inventory label="Older analyses" value={legacy.analysisHistory.length} />
                </div>
                <div className="mt-3 rounded-lg border border-line bg-canvas/40 p-3 text-[11px] leading-5 text-ink-muted">
                  <p>This account on this device: {sessions.length} session(s).</p>
                  {comparisonOrganization ? (
                    comparisonCopy
                      ? <p className="mt-1">Shared copy “{comparisonOrganization.name}”: {comparisonCopy.project.data.sessions.length} session(s) · {comparisonCopy.simulations.length} simulator record(s). Importing will open the copy comparison and will not replace this shared copy until you choose.</p>
                      : <p className="mt-1">Workspace “{comparisonOrganization.name}”: no shared copy was loaded or the shared copy is unavailable on this device.</p>
                  ) : <p className="mt-1">Your private workspace will be checked for a shared copy when you import.</p>}
                </div>
                {legacy.projectError ? <p role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger/[0.05] p-3 text-[11px] leading-5 text-danger">{legacy.projectError} Download the raw backup before attempting recovery. Valid older simulator or analysis records can still be imported separately.</p> : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  {hasImportableLegacy ? <Button size="sm" disabled={busy} onClick={importLegacy} data-import-legacy-local=""><Download className="size-3.5" />Import into this account</Button> : null}
                  <Button size="sm" variant="secondary" onClick={downloadLegacyBackup} data-download-legacy-local=""><Download className="size-3.5" />Download legacy backup</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={hideLegacy} data-dismiss-legacy-local="">Keep hidden</Button>
                </div>
                <p className="mt-3 text-[11px] leading-5 text-ink-subtle">Importing backs up your current account copy, the imported copy and the raw older source to scoped recovery storage first.</p>
              </Card>
            ) : null}

            <Card className="p-5 sm:p-6">
              <SectionHeader eyebrow="Shared coaching data" title="Select a workspace" headingLevel="h2" description="Your personal workspace is private to your account. Team workspaces require explicit membership. Review both copies and choose which to use before syncing." />
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Inventory label="Sessions on this device" value={sessions.length} />
                <Inventory label="Device storage" value={projectStatus} />
                <Inventory label="Your workspaces" value={organizations.length} />
              </div>
              {session && organizations.length ? (
                <div className="mt-4 space-y-3">
                  {organizations.map((organization) => (
                    <div key={organization.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
                      <div>
                        <p className="text-[12px] font-semibold text-ink">{organization.name}</p>
                        <p className="mt-1 text-[10px] text-ink-muted">
                          {organization.kind === 'personal' ? 'Private personal workspace' : 'Team workspace'} · {organization.role} · {cloudCopies[organization.id] ? `Shared copy · revision ${cloudCopies[organization.id]?.revision}` : 'No loaded shared copy'}
                        </p>
                      </div>
                      <Button size="sm" variant={cloudSync.workspaceId === organization.id ? 'primary' : 'secondary'} disabled={busy} onClick={() => void run(() => selectCloudWorkspace(organization.id))}>
                        <FolderSync className="size-3.5" />{cloudSync.workspaceId === organization.id ? 'Refresh copy review' : 'Review copies'}
                      </Button>
                    </div>
                  ))}
                </div>
              ) : session ? <p className="mt-4 rounded-lg border border-dashed border-line p-4 text-[12px] leading-5 text-ink-muted">Your private workspace is being prepared. Create a team workspace below if you need to collaborate.</p> : <p className="mt-4 text-[12px] text-ink-muted">Sign in to see your private workspace and team workspaces.</p>}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => downloadJson(currentProject(), 'tactical-genius-local-project-backup.json')}><Download className="size-3.5" />Download project JSON</Button>
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-[11px] font-semibold text-ink-muted hover:text-ink">
                  <FolderSync className="size-3.5" />Import workspace JSON
                  <input className="sr-only" type="file" accept="application/json,.json" onChange={(event) => {
                    const file = event.target.files?.[0]; if (!file) return
                    void run(async () => { const raw: unknown = JSON.parse(await file.text()); await restoreWorkspaceBackup(raw); setMessage('Workspace backup restored to this device account only. Review a workspace before syncing.') })
                    event.target.value = ''
                  }} />
                </label>
                <Button size="sm" variant="ghost" onClick={downloadReport}><Download className="size-3.5" />Export coaching report</Button>
              </div>
            </Card>

            {selectedOrganization ? (
              <Card className="p-5 sm:p-6" data-workspace-members={selectedOrganization.id}>
                <SectionHeader eyebrow="Team access" title={`Members · ${selectedOrganization.name}`} headingLevel="h2" description="Create a one-time invite link for the invited email. They must sign in with that confirmed address before access is granted." />
                {canManageSelected ? <form className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px_auto]" onSubmit={(event) => {
                  event.preventDefault()
                  void run(async () => {
                    const createdInviteUrl = await inviteWorkspaceMember(selectedOrganization.id, inviteEmail, inviteRole)
                    setInviteUrl(createdInviteUrl)
                    setInviteEmail('')
                    setReloadKey((value) => value + 1)
                    setMessage('One-time invite link created and ready to copy and share. It expires after 7 days and works once for the invited email.')
                  })
                }}>
                  <input aria-label="Invite email" type="email" required maxLength={320} value={inviteEmail} onChange={(event) => { setInviteEmail(event.target.value); setInviteUrl('') }} placeholder="name@example.com" className="h-10 min-w-0 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" />
                  <select aria-label="Invitation role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as 'analyst' | 'coach')} className="h-10 rounded-lg border border-line bg-canvas/70 px-3 text-[12px] text-ink">
                    <option value="analyst">Analyst (read-only)</option>
                    <option value="coach">Coach (editor)</option>
                  </select>
                  <Button type="submit" disabled={busy || !inviteEmail.trim()}><UserPlus className="size-3.5" />Create invite link</Button>
                </form> : null}
                {canManageSelected && inviteUrl ? <div className="mt-3 rounded-lg border border-turf-400/25 bg-turf-400/[0.04] p-3">
                  <p className="text-[11px] font-semibold text-ink">One-time invite link ready to copy and share</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input aria-label="Created invite link" readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} className="h-9 min-w-0 flex-1 rounded-md border border-line bg-canvas/70 px-2 text-[11px] text-ink-muted" />
                    <Button size="sm" variant="secondary" onClick={() => void copyText(inviteUrl).then((copied) => setMessage(copied ? 'Invite link copied. It can be accepted once by the signed-in invited email before it expires.' : 'Select and copy the invite link above.'))}>Copy link</Button>
                  </div>
                  <p className="mt-2 text-[10px] leading-4 text-ink-subtle">Anyone with this link can attempt acceptance, but only the invited email can join. The link expires in 7 days and is consumed after acceptance.</p>
                </div> : null}
                {canManageSelected ? <p className="mt-2 text-[10px] leading-5 text-ink-muted">Analysts can view sessions, squads and formations and use Tactical Analyst. Coaches can also edit shared coaching data. Neither role can manage members or workspace settings.</p> : null}
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {canManageSelected ? <section>
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">Active members</h3>
                    <ul className="mt-2 space-y-2">
                      {(memberState?.organizationId === selectedOrganization.id ? memberState.members : []).map((member) => (
                        <li key={member.user_id} className="flex items-center justify-between rounded-lg border border-line p-2.5 text-[11px]">
                          <span className="min-w-0 truncate text-ink-muted">{member.user_id === userId ? `${(session?.user.email ?? member.display_name) || member.user_id} · you` : (member.email ?? member.display_name) || member.user_id}</span>
                          <Badge tone={member.role === 'owner' || member.role === 'admin' ? 'gold' : 'neutral'}>{member.role}</Badge>
                        </li>
                      ))}
                    </ul>
                  </section> : null}
                  <section>
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">Pending invitations</h3>
                    <ul className="mt-2 space-y-2">
                      {(memberState?.organizationId === selectedOrganization.id ? memberState.invitations.filter((invitation) => invitation.link_ready_at || invitation.delivered_at) : []).map((invitation) => (
                        <li key={invitation.id} className="flex items-center justify-between gap-2 rounded-lg border border-line p-2.5 text-[11px]">
                          <span className="min-w-0"><span className="block truncate text-ink">{invitation.email}</span><span className="text-ink-subtle">{invitation.role === 'analyst' ? 'Analyst (read-only)' : 'Coach (editor)'}</span></span>
                          <Button size="sm" variant="ghost" aria-label={`Cancel invitation for ${invitation.email}`} disabled={busy} onClick={() => void run(async () => {
                            await cancelWorkspaceInvitation(invitation.id)
                            setReloadKey((value) => value + 1)
                            setMessage(`Invitation for ${invitation.email} cancelled.`)
                          })}><X className="size-3.5" />Cancel</Button>
                        </li>
                      ))}
                      {memberState?.organizationId === selectedOrganization.id && memberState.invitations.length === 0 ? <li className="text-[11px] text-ink-subtle">No pending invitations.</li> : null}
                    </ul>
                  </section>
                </div>
              </Card>
            ) : null}

            {cloudSync.review ? (
              <Card className="border-gold-300/20 p-5 sm:p-6">
                <SectionHeader eyebrow="Choose a saved copy" title="Review before syncing" headingLevel="h2" description="Both copies are preserved in account-scoped recovery storage. Download either complete JSON bundle before choosing." />
                <Button className="mt-3" size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => selectCloudWorkspace(cloudSync.review!.workspaceId))}><FolderSync className="size-3.5" />Refresh copy review</Button>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-line p-3">
                    <p className="text-[12px] font-semibold text-ink">This account on this device</p>
                    <p className="mt-1 text-[11px] text-ink-muted">{cloudSync.review.local.project.data.sessions.length} sessions · {cloudSync.review.local.simulations.length} simulator records</p>
                    <Button className="mt-3 w-full" size="sm" variant="ghost" onClick={() => downloadJson(cloudSync.review!.local, 'tactical-genius-device-workspace.json')}><Download className="size-3.5" />Download device copy</Button>
                    <Button className="mt-2 w-full" size="sm" disabled={busy || !organizations.find((item) => item.id === cloudSync.review?.workspaceId)?.role.match(/^(owner|admin|coach)$/)} onClick={() => void run(() => resolveWorkspace('device'))}>Use this device’s copy</Button>
                  </div>
                  <div className="rounded-xl border border-line p-3">
                    <p className="text-[12px] font-semibold text-ink">Shared workspace</p>
                    <p className="mt-1 text-[11px] text-ink-muted">{cloudSync.review.remote ? `${cloudSync.review.remote.project.data.sessions.length} sessions · ${cloudSync.review.remote.simulations.length} simulator records` : 'No shared copy yet'}</p>
                    {cloudSync.review.remote ? <Button className="mt-3 w-full" size="sm" variant="ghost" onClick={() => downloadJson(cloudSync.review!.remote, 'tactical-genius-shared-workspace.json')}><Download className="size-3.5" />Download shared copy</Button> : null}
                    <Button className="mt-2 w-full" size="sm" variant="secondary" disabled={busy || !cloudSync.review.remote} onClick={() => void run(() => resolveWorkspace('shared'))}>Use shared copy</Button>
                  </div>
                </div>
              </Card>
            ) : null}

            {cloudSync.recoveryPending ? (
              <Card className="border-danger/30 p-5 sm:p-6">
                <SectionHeader eyebrow="Interrupted recovery" title="Choose which saved copy to recover" headingLevel="h2" description="A reload interrupted a workspace restore. The before and target copies are still recorded in this account’s sync journal." />
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => void run(() => recoverInterruptedInstall('before'))}>Restore copy from before</Button>
                  <Button variant="secondary" disabled={busy} onClick={() => void run(() => recoverInterruptedInstall('target'))}>Finish restoring selected copy</Button>
                </div>
              </Card>
            ) : null}

            {session ? (
              <Card className="p-5 sm:p-6">
                <SectionHeader eyebrow="Team workspace" title="Create a team workspace" headingLevel="h2" description="Team workspaces start private to you and are shared only with members you explicitly add." />
                <div className="mt-4 flex gap-2">
                  <input aria-label="Workspace name" maxLength={120} className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" placeholder="For example, First Team" value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} />
                  <Button disabled={busy || !organizationName.trim()} onClick={() => void run(async () => {
                    if (!userId) return
                    const created = await createOrganization(organizationName.trim())
                    setOrganizationState((current) => current && current.userId === userId
                      ? { ...current, organizations: [...current.organizations, created], copies: { ...current.copies, [created.id]: null } }
                      : { userId, organizations: [created], copies: { [created.id]: null } })
                    setOrganizationName('')
                    await selectCloudWorkspace(created.id)
                    setMessage(`Team workspace ${created.name} is ready. Choose which copy to sync.`)
                  })}><Plus className="size-3.5" />Create workspace</Button>
                </div>
              </Card>
            ) : null}
          </div>
          <div className="space-y-4">
            <Card className="p-5 sm:p-6">
              <SectionHeader eyebrow="Your data" title="Saved safely" headingLevel="h2" />
              <ul className="mt-4 space-y-3 text-[12px] leading-5 text-ink-muted">
                <li className="flex gap-2"><ShieldCheck className="size-4 shrink-0 text-turf-300" />Every account has a private local database and a private cloud workspace.</li>
                <li className="flex gap-2"><Network className="size-4 shrink-0 text-turf-300" />Cloud status changes to Synced only after Supabase confirms the saved workspace.</li>
                <li className="flex gap-2"><WifiOff className="size-4 shrink-0 text-turf-300" />Offline or cloud-unavailable work is labelled as saved on this device.</li>
              </ul>
            </Card>
            <Card className="p-5 sm:p-6">
              <SectionHeader eyebrow="Cloud setup" title="Connect your Supabase project" headingLevel="h2" />
              <p className="mt-3 text-[12px] leading-5 text-ink-muted">Add the public project URL and anon key to the deployment environment. Apply all additive database migrations and never expose a service-role key in the browser.</p>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}

function Inventory({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-xl border border-line/80 bg-canvas/40 p-3"><p className="text-[11px] text-ink-subtle">{label}</p><p className="mt-1 truncate font-mono text-[14px] text-ink">{value}</p></div>
}
function AuthForm({ mode, email, password, onMode, onEmail, onPassword, onSubmit, busy }: { mode: 'sign-in' | 'sign-up'; email: string; password: string; onMode: (mode: 'sign-in' | 'sign-up') => void; onEmail: (value: string) => void; onPassword: (value: string) => void; onSubmit: () => void; busy: boolean }) {
  return (
    <div className="mt-4 space-y-3">
      <label className="block text-[12px] font-semibold text-ink-muted">Email<input autoComplete="email" className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" type="email" value={email} onChange={(event) => onEmail(event.target.value)} /></label>
      <label className="block text-[12px] font-semibold text-ink-muted">Password<input autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" type="password" value={password} onChange={(event) => onPassword(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onSubmit} disabled={busy || !email.trim() || password.length < 8}>{mode === 'sign-in' ? 'Sign in' : 'Create account'}</Button>
        <Button variant="ghost" onClick={() => onMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>{mode === 'sign-in' ? 'Create account' : 'Already have an account? Sign in'}</Button>
      </div>
    </div>
  )
}
