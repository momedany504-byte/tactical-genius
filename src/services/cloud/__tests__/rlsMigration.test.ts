import { describe, expect, it } from 'vitest'
import migration from '../../../../supabase/migrations/202612190002_private_account_workspaces.sql?raw'
import invitationMigration from '../../../../supabase/migrations/202612200001_workspace_invitations.sql?raw'
import inviteLinksMigration from '../../../../supabase/migrations/202612200002_shareable_workspace_invitation_links.sql?raw'

/**
 * Static regression checks for the additive RLS migration. These do NOT execute
 * PostgreSQL; run supabase/tests/private_workspaces_rls.sql against a real
 * Supabase/Postgres instance before relying on the policies in production.
 */
const flat = migration.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim()
const squashed = flat.replace(/\s+/g, '')

function functionBody(name: string): string {
  const start = flat.indexOf(`create or replace function public.${name}(`)
  expect(start, `function ${name} exists`).toBeGreaterThanOrEqual(0)
  const asIndex = flat.indexOf('as $$', start)
  expect(asIndex, `function ${name} has a dollar-quoted body`).toBeGreaterThan(start)
  const end = flat.indexOf('$$;', asIndex)
  expect(end).toBeGreaterThan(asIndex)
  return flat.slice(asIndex + 5, end)
}
function policy(name: string): string {
  const start = flat.indexOf(`create policy ${name} on `)
  expect(start, `policy ${name} exists`).toBeGreaterThanOrEqual(0)
  const end = flat.indexOf(';', start)
  return flat.slice(start, end + 1)
}
function compact(value: string): string {
  return value.replace(/\s+/g, '')
}

const tables = ['profiles', 'organizations', 'organization_memberships', 'projects', 'workspace_snapshots']

describe('private workspace RLS migration (static)', () => {
  it('enables RLS on every table, removes anonymous access and never grants to anon/public', () => {
    for (const table of tables) {
      expect(flat).toContain(`alter table public.${table} enable row level security;`)
    }
    expect(flat).toContain(`revoke all on table ${tables.map((table) => `public.${table}`).join(', ')} from public, anon, authenticated;`)
    expect(flat).not.toMatch(/grant\s+[^;]*\bto\s+(anon|public)\b/i)
    expect(flat).not.toMatch(/\bto\s+anon\b/i)
    expect(flat).not.toMatch(/\busing\s*\(\s*true\s*\)/i)
    expect(flat).not.toMatch(/\bwith\s+check\s*\(\s*true\s*\)/i)
    expect(flat).toContain('grant select, insert, update on public.profiles to authenticated;')
    expect(flat).toContain('grant select, insert, update on public.organizations to authenticated;')
    expect(flat).toContain('grant select, insert, update, delete on public.organization_memberships to authenticated;')
    expect(flat).toContain('grant select, insert, update, delete on public.projects to authenticated;')
    expect(flat).toContain('grant select, insert, update on public.workspace_snapshots to authenticated;')
    expect(flat).not.toContain('grant select, insert, update, delete on public.workspace_snapshots')
  })

  it('defines every policy for authenticated users only', () => {
    const policies = [...flat.matchAll(/create policy ([a-z_]+) on public\.([a-z_]+) for ([a-z]+) to ([a-z]+)/g)]
    expect(policies.map((match) => match[1]).sort()).toEqual([
      'membership_delete_admin',
      'membership_insert_admin',
      'membership_select_org_member',
      'membership_update_admin',
      'organization_insert_owner',
      'organization_select_member',
      'organization_update_admin',
      'profile_select_self',
      'profile_update_self',
      'project_delete_owner_or_admin',
      'project_insert_member_owner',
      'project_select_member',
      'project_update_owner_or_admin',
      'workspace_snapshot_insert_editor',
      'workspace_snapshot_select_member',
      'workspace_snapshot_update_editor',
    ].sort())
    for (const [, name, , command, role] of policies) {
      expect(role, `${name} must target authenticated only`).toBe('authenticated')
      expect(['select', 'insert', 'update', 'delete'], `${name} has a known command`).toContain(command)
    }
  })

  it('only grants personal workspace access to its owner and keeps team permissions membership-based', () => {
    const member = compact(functionBody('tg_is_org_member'))
    expect(member).toContain("o.owner_id=(selectauth.uid())")
    expect(member).toContain("o.kind='team'andexists(select1frompublic.organization_membershipsmwherem.organization_id=o.idandm.user_id=(selectauth.uid()))")
    // Membership rows are only consulted inside the team branch, never directly for personal workspaces.
    expect(member.match(/organization_memberships/g)).toHaveLength(1)

    const manage = compact(functionBody('tg_can_manage_org'))
    expect(manage).toContain("o.kind='team'andexists(select1frompublic.organization_membershipsmwherem.organization_id=o.idandm.user_id=(selectauth.uid())andm.rolein('owner','admin'))")
    const edit = compact(functionBody('tg_can_edit_workspace'))
    expect(edit).toContain("o.kind='team'andexists(select1frompublic.organization_membershipsmwherem.organization_id=o.idandm.user_id=(selectauth.uid())andm.rolein('owner','admin','coach'))")
    const team = compact(functionBody('tg_is_team_org'))
    expect(team).toContain("o.kind='team'and(o.owner_id=(selectauth.uid())orexists(select1frompublic.organization_membershipsmwherem.organization_id=o.idandm.user_id=(selectauth.uid())andm.rolein('owner','admin')))")
  })

  it('prevents anonymous or mismatched organization ownership and protects identity columns', () => {
    const ownerTrigger = compact(functionBody('tg_add_organization_owner'))
    expect(ownerTrigger).toContain("caller:=(selectauth.uid());")
    expect(ownerTrigger).toContain('ifcallerisnotnullandnew.owner_id<>callerthen')
    expect(ownerTrigger).toContain("insertintopublic.organization_memberships(organization_id,user_id,role)values(new.id,new.owner_id,'owner')onconflict(organization_id,user_id)donothing;")

    const orgGuard = compact(functionBody('tg_protect_organization'))
    expect(orgGuard).toContain('ifnew.id<>old.idornew.owner_id<>old.owner_idornew.kind<>old.kindthen')
    const snapshotGuard = compact(functionBody('tg_protect_workspace_snapshot'))
    expect(snapshotGuard).toContain('ifnew.organization_id<>old.organization_idornew.owner_id<>old.owner_idthen')
    const projectGuard = compact(functionBody('tg_protect_project'))
    expect(projectGuard).toContain('ifnew.id<>old.idornew.organization_id<>old.organization_idornew.owner_id<>old.owner_idthen')

    expect(flat).toContain('create trigger tg_organization_guard before update on public.organizations')
    expect(flat).toContain('create trigger tg_membership_guard before insert or update or delete on public.organization_memberships')
    expect(flat).toContain('create trigger tg_workspace_snapshot_guard before update on public.workspace_snapshots')
    expect(flat).toContain('create trigger tg_project_guard before update on public.projects')
  })

  it('creates one private personal workspace per account at signup and for existing accounts', () => {
    const signup = compact(functionBody('tg_create_profile_and_membership'))
    expect(signup).toContain('insertintopublic.organizations(name,owner_id,kind)')
    expect(signup).toContain("select'Personalworkspace',new.id,'personal'")
    expect(signup).toContain("onconflict(owner_id)wherekind='personal'donothing")
    expect(flat).toContain("insert into public.organizations (name, owner_id, kind) select 'Personal workspace', u.id, 'personal' from auth.users u where not exists ( select 1 from public.organizations o where o.owner_id = u.id and o.kind = 'personal' );")
    expect(flat).toContain('create unique index if not exists organizations_one_personal_per_owner on public.organizations (owner_id) where kind = \'personal\';')
  })

  it('makes personal memberships private and immutable through the guard trigger', () => {
    const guard = compact(functionBody('tg_guard_organization_membership'))
    expect(guard).toContain("iforg_kind='personal'then")
    expect(guard).toContain("raiseexception'Personalworkspacemembershipsareprivateandcannotbechanged.'usingerrcode='42501';")
    expect(guard).toContain("iftg_op='INSERT'andnew.user_id=org_ownerandnew.role='owner'thenreturnnew;")
    expect(guard).toContain("ifold.user_id=org_ownerthenraiseexception'Theworkspaceownermembershipcannotberemoved.'")
    expect(guard).toContain("ifnew.role='owner'andnew.user_id<>org_ownerthen")
    expect(guard).toContain("ifold.user_id=org_ownerand(new.user_id<>old.user_idornew.organization_id<>old.organization_idornew.role<>'owner')then")
  })

  it('scopes organization, membership, snapshot and legacy project policies by owner/workspace checks', () => {
    expect(policy('organization_select_member')).toContain('for select to authenticated using (public.tg_is_org_member(id));')
    expect(policy('organization_insert_owner')).toContain('with check (owner_id = (select auth.uid()));')
    expect(policy('organization_update_admin')).toContain('using (public.tg_can_manage_org(id)) with check (public.tg_can_manage_org(id));')

    for (const name of ['membership_select_org_member']) {
      expect(policy(name)).toContain('public.tg_is_org_member(organization_id)')
    }
    for (const name of ['membership_insert_admin', 'membership_update_admin', 'membership_delete_admin']) {
      expect(policy(name), `${name} must require team workspace management`).toContain('public.tg_is_team_org(organization_id)')
      expect(policy(name)).toContain('public.tg_can_manage_org(organization_id)')
    }
    expect(policy('workspace_snapshot_select_member')).toContain('for select to authenticated using (public.tg_is_org_member(organization_id));')
    expect(policy('workspace_snapshot_insert_editor')).toContain('with check (owner_id = (select auth.uid()) and public.tg_can_edit_workspace(organization_id));')
    expect(policy('workspace_snapshot_update_editor')).toContain('using (public.tg_can_edit_workspace(organization_id)) with check (public.tg_can_edit_workspace(organization_id));')
    expect(policy('project_select_member')).toContain('public.tg_is_org_member(organization_id)')
    expect(policy('project_insert_member_owner')).toContain('owner_id = (select auth.uid()) and public.tg_is_org_member(organization_id)')
  })

  it('revokes execute on trigger functions and grants helper execution only to authenticated', () => {
    expect(squashed).toContain('revokeallonfunctionpublic.tg_guard_organization_membership()frompublic,anon,authenticated;')
    expect(squashed).toContain('revokeallonfunctionpublic.tg_add_organization_owner()frompublic,anon,authenticated;')
    expect(squashed).toContain('revokeallonfunctionpublic.tg_protect_project()frompublic,anon,authenticated;')
    expect(squashed).toContain('revokeallonfunctionpublic.tg_is_org_member(uuid)frompublic,anon;')
    expect(squashed).toContain('grantexecuteonfunctionpublic.tg_is_org_member(uuid)toauthenticated;')
    expect(flat).not.toMatch(/grant\s+execute\s+on\s+function\s+[^;]+\s+to\s+(anon|public)/i)
  })
})

describe('workspace invitation migration (static)', () => {
  const flatInvitations = invitationMigration.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim()

  it('keeps email-bound invitation secrets inaccessible to browser roles', () => {
    expect(flatInvitations).toContain("check (role in ('coach', 'analyst'))")
    expect(flatInvitations).toContain('alter table public.workspace_invitations enable row level security;')
    expect(flatInvitations).toContain('revoke all on table public.workspace_invitations from public, anon, authenticated;')
    expect(flatInvitations).toContain('grant select (id, organization_id, email, role, invited_by, created_at, expires_at, delivered_at) on public.workspace_invitations to authenticated;')
    expect(flatInvitations).not.toMatch(/grant\s+[^;]*\bto\s+(anon|public)\b/i)
    expect(flatInvitations).toContain('token_hash text not null')
    expect(flatInvitations).toContain('create policy workspace_invitation_select_admin on public.workspace_invitations for select to authenticated using (public.tg_is_team_org(organization_id));')
  })

  it('applies the editor role to legacy project writes as well as shared snapshots', () => {
    expect(flatInvitations).toContain('create policy project_insert_member_owner on public.projects')
    expect(flatInvitations).toContain('owner_id = (select auth.uid()) and public.tg_can_edit_workspace(organization_id)')
    expect(flatInvitations).toContain('create policy project_update_editor on public.projects for update to authenticated using (public.tg_can_edit_workspace(organization_id)) with check (public.tg_can_edit_workspace(organization_id));')
    expect(flatInvitations).toContain('create policy project_delete_editor on public.projects for delete to authenticated using (public.tg_can_edit_workspace(organization_id));')
    expect(flat).toContain("m.role in ('owner', 'admin', 'coach')")
    expect(flat).not.toContain("m.role in ('owner', 'admin', 'coach', 'analyst')")
  })

  it('accepts only a delivered, unexpired one-use invite matching the confirmed auth email', () => {
    expect(flatInvitations).toContain('lower(actor.email) is distinct from invitation.email')
    expect(flatInvitations).toContain('invitation.token_hash is distinct from invitation_hash')
    expect(flatInvitations).toContain('invitation.expires_at <= now() or invitation.delivered_at is null')
    expect(flatInvitations).toContain('select * into invitation from public.workspace_invitations where id = invitation_id for update;')
    expect(flatInvitations).toContain('delete from public.workspace_invitations where id = invitation.id;')
    expect(flatInvitations).toContain('grant execute on function public.tg_accept_workspace_invitation(uuid, text) to authenticated;')
  })

  it('provides analysis only to analyst, coach, owner and admin memberships', () => {
    expect(flatInvitations).toContain("m.role in ('owner', 'admin', 'coach', 'analyst')")
    expect(flatInvitations).toContain('grant execute on function public.tg_can_analyze_workspace(uuid) to authenticated;')
    expect(flatInvitations).toContain('revoke all on function public.tg_cancel_workspace_invitation(uuid) from public, anon, authenticated;')
  })

  it('allows link-ready invitations to be accepted without email delivery', () => {
    const flatLinks = inviteLinksMigration.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim()
    expect(flatLinks).toContain('add column if not exists link_ready_at timestamptz')
    expect(flatLinks).toContain('create function public.tg_mark_workspace_invitation_link_ready(invitation_id uuid, invitation_hash text)')
    expect(flatLinks).toContain('invitation.token_hash is distinct from invitation_hash')
    expect(flatLinks).toContain('coalesce(invitation.link_ready_at, invitation.delivered_at) is null')
    expect(flatLinks).toContain('grant execute on function public.tg_mark_workspace_invitation_link_ready(uuid, text) to authenticated;')
    expect(flatLinks).not.toMatch(/grant\s+execute\s+on\s+function\s+public\.tg_mark_workspace_invitation_link_ready\([^;]+\)\s+to\s+(anon|public)/i)
  })
})
