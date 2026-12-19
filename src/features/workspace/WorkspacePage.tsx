import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Cloud, Download, FolderSync, LockKeyhole, LogOut, Network, Plus, ShieldCheck, Wifi, WifiOff } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { downloadJson } from '@/services/export/download'
import { currentProject, saveProject, useProjectStore } from '@/store/projectStore'
import { flushSimulationSaves } from '@/services/simulation/storage'
import { buildProjectReport } from '@/services/cloud/report'
import { cloudConfigured } from '@/services/cloud/config'
import { CloudClientError, createOrganization, listOrganizations, loadCloudProject, readCloudSession, signIn, signOut, signUp } from '@/services/cloud/client'
import type { CloudOrganization, CloudProjectRecord, CloudSession } from '@/services/cloud/client'
import { getCloudSyncSnapshot, recoverInterruptedInstall, refreshWorkspace, resolveWorkspace, restoreWorkspaceBackup, resumeAccountSync, selectCloudWorkspace, stopCloudSync, subscribeCloudSync } from '@/services/cloud/sync'
import { signOutWithWorkspaceSync } from '@/services/cloud/signOut'
import { useSyncExternalStore } from 'react'

export function WorkspacePage() {
  useDocumentTitle('Account and workspace')
  const [searchParams] = useSearchParams()
  const projectStatus = useProjectStore((state) => state.status)
  const sessions = useProjectStore((state) => state.sessions)
  const cloudSync = useSyncExternalStore(subscribeCloudSync, getCloudSyncSnapshot, getCloudSyncSnapshot)
  const configured = cloudConfigured()
  const [session, setSession] = useState<CloudSession | null>(() => readCloudSession())
  const [organizations, setOrganizations] = useState<CloudOrganization[]>([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>(() => searchParams.get('mode') === 'sign-up' ? 'sign-up' : 'sign-in')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [allowLocalOnlySignOut, setAllowLocalOnlySignOut] = useState(false)
  const [cloudCopies, setCloudCopies] = useState<Record<string, CloudProjectRecord | null>>({})
  const workspaceStatus = projectStatus === 'error' || projectStatus === 'memory' || projectStatus === 'loading'
    ? 'Needs attention'
    : projectStatus === 'unsaved' || projectStatus === 'saving'
      ? 'Syncing'
      : configured && cloudSync.workspaceId
      ? cloudSync.status === 'synced' ? 'Synced' : cloudSync.status === 'syncing' ? 'Syncing' : cloudSync.status === 'local' ? 'Saved on this device' : 'Needs attention'
      : 'Saved on this device'

  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  useEffect(() => {
    if (!session) return
    let current = true
    void listOrganizations().then(async (items) => {
      if (!current) return
      setOrganizations(items)
      const copies = await Promise.all(items.map(async (organization) => [organization.id, await loadCloudProject(organization.id)] as const))
      if (current) setCloudCopies(Object.fromEntries(copies))
    }).catch((error: unknown) => {
      if (current) setMessage(error instanceof Error ? error.message : 'Workspaces could not be loaded.')
    })
    return () => { current = false }
  }, [session])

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
    stopCloudSync()
    setSession(null); setOrganizations([]); setCloudCopies({}); setAllowLocalOnlySignOut(false)
    setMessage(syncResult === 'synced'
      ? 'Signed out. Your device and shared workspace copies are saved.'
      : 'Signed out. Your work is saved on this device only; it will not appear on another device until you sync a workspace.')
  })
  const authenticate = () => void run(async () => {
    const next = mode === 'sign-in' ? await signIn(email, password) : await signUp(email, password)
    if (next) { setSession(next); await resumeAccountSync(); setMessage(mode === 'sign-in' ? 'Signed in. Choose a workspace to sync your coaching data.' : 'Account created and signed in.') }
    else setMessage('Account created. Check your email to confirm it, then sign in.')
  })
  const downloadReport = () => {
    const blob = new Blob([buildProjectReport(currentProject())], { type: 'text/html' })
    const url = URL.createObjectURL(blob); const link = document.createElement('a')
    link.href = url; link.download = 'tactical-genius-coaching-report.html'; link.click(); URL.revokeObjectURL(url)
  }
  return <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10"><div className="space-y-5 sm:space-y-6">
    <PageHeader eyebrow="Your account" title="Account and workspace" icon={Cloud} description="Keep sessions, squads, formations and simulator work available across your signed-in devices." meta={<Badge tone={workspaceStatus === 'Synced' ? 'turf' : workspaceStatus === 'Needs attention' ? 'gold' : 'neutral'} icon={workspaceStatus === 'Needs attention' || !online ? WifiOff : Wifi}>{workspaceStatus}</Badge>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start"><div className="space-y-4">
      <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Sign in to sync" title={configured ? 'Your coaching account' : 'Local work is ready'} headingLevel="h2" description={configured ? 'Sign in, then select a workspace to sync your project and simulator library.' : 'Connect Supabase when your workspace is configured. You can keep working locally and export backups.'} />{configured && session ? <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-turf-400/20 bg-turf-400/[0.04] p-3"><div><p className="text-[12px] font-semibold text-ink">{session.user.email ?? session.user.id}</p><p className="mt-1 text-[11px] text-ink-muted">{cloudSync.message}</p>{!cloudSync.workspaceId ? <p className="mt-1 text-[11px] text-gold-200">No workspace selected. Work is saved on this browser and device only.</p> : null}{allowLocalOnlySignOut && cloudSync.status !== 'synced' ? <p className="mt-2 text-[11px] text-gold-200">Unsynced changes may not appear on another device.</p> : null}</div><div className="flex flex-wrap gap-2">{cloudSync.workspaceId && cloudSync.status !== 'synced' && !cloudSync.review ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => refreshWorkspace())}><FolderSync className="size-3.5" />Retry sync</Button> : null}<Button size="sm" variant="secondary" disabled={busy} onClick={() => handleSignOut()}><LogOut className="size-3.5" />Sign out</Button>{allowLocalOnlySignOut && cloudSync.status !== 'synced' ? <Button size="sm" variant="danger" disabled={busy} onClick={() => handleSignOut(true)}><LogOut className="size-3.5" />Sign out with device copy only</Button> : null}</div></div> : configured ? <><AuthForm mode={mode} email={email} password={password} onMode={setMode} onEmail={setEmail} onPassword={setPassword} onSubmit={authenticate} busy={busy} /><p className="mt-3 text-[11px] leading-5 text-ink-muted">Until you select a workspace, work is saved on this browser and device only.</p></> : <div className="mt-4 rounded-xl border border-gold-300/20 bg-gold-300/[0.04] p-4 text-[12px] leading-5 text-ink-muted"><p className="flex items-center gap-2 font-semibold text-ink"><LockKeyhole className="size-4 text-gold-200" />Local mode</p><p className="mt-1">Your work stays on this browser and device until cloud access is configured and a workspace is selected.</p></div>}{message ? <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-line bg-canvas/50 p-3 text-[11px] leading-5 text-ink-muted">{message}</p> : null}</Card>
      <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Shared coaching data" title="Select a workspace" headingLevel="h2" description="Review both copies and choose which to use. Sync starts only after that choice." /><div className="mt-4 grid gap-3 sm:grid-cols-3"><Inventory label="Sessions on this device" value={sessions.length} /><Inventory label="Device storage" value={projectStatus} /><Inventory label="Your workspaces" value={organizations.length} /></div>{session && organizations.length ? <div className="mt-4 space-y-3">{organizations.map((organization) => <div key={organization.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"><div><p className="text-[12px] font-semibold text-ink">{organization.name}</p><p className="mt-1 text-[10px] text-ink-muted">{cloudCopies[organization.id] ? `Shared copy · revision ${cloudCopies[organization.id]?.revision}` : 'No shared copy yet'} · {organization.role}</p></div><Button size="sm" variant={cloudSync.workspaceId === organization.id ? 'primary' : 'secondary'} disabled={busy} onClick={() => void run(() => selectCloudWorkspace(organization.id))}><FolderSync className="size-3.5" />{cloudSync.workspaceId === organization.id ? 'Refresh copy review' : 'Review copies'}</Button></div>)}</div> : session ? <p className="mt-4 rounded-lg border border-dashed border-line p-4 text-[12px] leading-5 text-ink-muted">Create a workspace below. Then review the copies before syncing.</p> : <p className="mt-4 text-[12px] text-ink-muted">Sign in to see your shared workspaces.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2"><Button size="sm" variant="secondary" onClick={() => downloadJson(currentProject(), 'tactical-genius-local-project-backup.json')}><Download className="size-3.5" />Download project JSON</Button><label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-[11px] font-semibold text-ink-muted hover:text-ink"><FolderSync className="size-3.5" />Import workspace JSON<input className="sr-only" type="file" accept="application/json,.json" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; void run(async () => { const raw: unknown = JSON.parse(await file.text()); await restoreWorkspaceBackup(raw); setMessage('Workspace backup restored to this device. Review a workspace before syncing.') }); event.target.value = '' }} /></label><Button size="sm" variant="ghost" onClick={downloadReport}><Download className="size-3.5" />Export coaching report</Button></div></Card>
      {cloudSync.review ? <Card className="border-gold-300/20 p-5 sm:p-6"><SectionHeader eyebrow="Choose a saved copy" title="Review before syncing" headingLevel="h2" description="Both copies are preserved in recovery storage. Download either complete JSON bundle before choosing." /><Button className="mt-3" size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => selectCloudWorkspace(cloudSync.review!.workspaceId))}><FolderSync className="size-3.5" />Refresh copy review</Button><div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-line p-3"><p className="text-[12px] font-semibold text-ink">This device</p><p className="mt-1 text-[11px] text-ink-muted">{cloudSync.review.local.project.data.sessions.length} sessions · {cloudSync.review.local.simulations.length} simulator records</p><Button className="mt-3 w-full" size="sm" variant="ghost" onClick={() => downloadJson(cloudSync.review!.local, 'tactical-genius-device-workspace.json')}><Download className="size-3.5" />Download device copy</Button><Button className="mt-2 w-full" size="sm" disabled={busy || !organizations.find((item) => item.id === cloudSync.review?.workspaceId)?.role.match(/^(owner|admin|coach)$/)} onClick={() => void run(() => resolveWorkspace('device'))}>Use this device’s copy</Button></div><div className="rounded-xl border border-line p-3"><p className="text-[12px] font-semibold text-ink">Shared workspace</p><p className="mt-1 text-[11px] text-ink-muted">{cloudSync.review.remote ? `${cloudSync.review.remote.project.data.sessions.length} sessions · ${cloudSync.review.remote.simulations.length} simulator records` : 'No shared copy yet'}</p>{cloudSync.review.remote ? <Button className="mt-3 w-full" size="sm" variant="ghost" onClick={() => downloadJson(cloudSync.review!.remote, 'tactical-genius-shared-workspace.json')}><Download className="size-3.5" />Download shared copy</Button> : null}<Button className="mt-2 w-full" size="sm" variant="secondary" disabled={busy || !cloudSync.review.remote} onClick={() => void run(() => resolveWorkspace('shared'))}>Use shared copy</Button></div></div></Card> : null}
      {cloudSync.recoveryPending ? <Card className="border-danger/30 p-5 sm:p-6"><SectionHeader eyebrow="Interrupted recovery" title="Choose which saved copy to recover" headingLevel="h2" description="A reload interrupted a workspace restore. The before and target copies are still recorded in the sync journal." /><div className="mt-4 flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void run(() => recoverInterruptedInstall('before'))}>Restore copy from before</Button><Button variant="secondary" disabled={busy} onClick={() => void run(() => recoverInterruptedInstall('target'))}>Finish restoring selected copy</Button></div></Card> : null}
      {session ? <Card className="p-5 sm:p-6"><SectionHeader eyebrow="Workspace setup" title="Create a workspace" headingLevel="h2" description="A workspace is the shared home for your team’s coaching plans." /><div className="mt-4 flex gap-2"><input aria-label="Workspace name" maxLength={120} className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" placeholder="For example, First Team" value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} /><Button disabled={busy || !organizationName.trim()} onClick={() => void run(async () => { const created = await createOrganization(organizationName.trim()); setOrganizations((current) => [...current, created]); setCloudCopies((current) => ({ ...current, [created.id]: null })); setOrganizationName(''); await selectCloudWorkspace(created.id); setMessage(`Workspace ${created.name} is ready. Choose which copy to sync.`) })}><Plus className="size-3.5" />Create workspace</Button></div></Card> : null}
    </div><div className="space-y-4"><Card className="p-5 sm:p-6"><SectionHeader eyebrow="Your data" title="Saved safely" headingLevel="h2" /><ul className="mt-4 space-y-3 text-[12px] leading-5 text-ink-muted"><li className="flex gap-2"><ShieldCheck className="size-4 shrink-0 text-turf-300" />Local changes save on this device first.</li><li className="flex gap-2"><Network className="size-4 shrink-0 text-turf-300" />Cloud status changes to Synced only after confirmation.</li><li className="flex gap-2"><WifiOff className="size-4 shrink-0 text-turf-300" />Offline edits stay local and retry when you reconnect.</li></ul></Card><Card className="p-5 sm:p-6"><SectionHeader eyebrow="Cloud setup" title="Connect your Supabase project" headingLevel="h2" /><p className="mt-3 text-[12px] leading-5 text-ink-muted">Add the public project URL and anon key to the deployment environment. Setup steps and the additive database migration are in the deployment guide.</p></Card></div></div>
  </div></div>
}

function Inventory({ label, value }: { label: string; value: string | number }) { return <div className="rounded-xl border border-line/80 bg-canvas/40 p-3"><p className="text-[11px] text-ink-subtle">{label}</p><p className="mt-1 truncate font-mono text-[14px] text-ink">{value}</p></div> }
function AuthForm({ mode, email, password, onMode, onEmail, onPassword, onSubmit, busy }: { mode: 'sign-in' | 'sign-up'; email: string; password: string; onMode: (mode: 'sign-in' | 'sign-up') => void; onEmail: (value: string) => void; onPassword: (value: string) => void; onSubmit: () => void; busy: boolean }) {
  return <div className="mt-4 space-y-3"><label className="block text-[12px] font-semibold text-ink-muted">Email<input autoComplete="email" className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" type="email" value={email} onChange={(event) => onEmail(event.target.value)} /></label><label className="block text-[12px] font-semibold text-ink-muted">Password<input autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} className="mt-1.5 h-10 w-full rounded-lg border border-line bg-canvas/70 px-3 text-[13px] text-ink" type="password" value={password} onChange={(event) => onPassword(event.target.value)} /></label><div className="flex flex-wrap gap-2"><Button onClick={onSubmit} disabled={busy || !email.trim() || password.length < 8}>{mode === 'sign-in' ? 'Sign in' : 'Create account'}</Button><Button variant="ghost" onClick={() => onMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>{mode === 'sign-in' ? 'Create account' : 'Already have an account? Sign in'}</Button></div></div>
}
