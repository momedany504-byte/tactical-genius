-- Batch 1 (manual): defense-in-depth RLS for CLOUD_SYNC_MODE='admin_only'.
--
-- The app already hides Cloud Sync and the server capability endpoint verifies
-- ADMIN_PRIORITY_EMAILS before any sync starts. This migration adds database
-- enforcement so a signed-in non-admin calling the REST API directly with their
-- own JWT cannot read or write sync rows either.
--
-- IMPORTANT: before/after applying this file, insert the SAME addresses that
-- are in the Vercel ADMIN_PRIORITY_EMAILS env var. The email claim in a Supabase
-- JWT is signed, so it is safe to compare here. Keep both lists in sync; if the
-- list is empty, NO ONE can sync (fail closed).
--
--   insert into public.platform_admins (email) values
--     ('OWNER_EMAIL_HERE')
--   on conflict (email) do nothing;
--
-- This file is intentionally NOT destructive to data, but it replaces the
-- workspace_snapshots/projects policies. Review it before running. If you later
-- set CLOUD_SYNC_MODE back to 'on' or 'off', restore the original member/editor
-- policies from supabase/migrations/202612190002_private_account_workspaces.sql.

create table if not exists public.platform_admins (
  email text primary key check (email = lower(btrim(email))),
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;
revoke all on table public.platform_admins from public, anon, authenticated;

create or replace function public.tg_is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins a
    where a.email = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  );
$$;

revoke all on function public.tg_is_platform_admin() from public, anon;
grant execute on function public.tg_is_platform_admin() to authenticated;

-- workspace_snapshots: the live Cloud Sync payload.
drop policy if exists workspace_snapshot_select_member on public.workspace_snapshots;
drop policy if exists workspace_snapshot_insert_editor on public.workspace_snapshots;
drop policy if exists workspace_snapshot_update_editor on public.workspace_snapshots;
drop policy if exists workspace_snapshot_select_admin on public.workspace_snapshots;
create policy workspace_snapshot_select_admin on public.workspace_snapshots
  for select to authenticated
  using (public.tg_is_platform_admin() and public.tg_is_org_member(organization_id));

drop policy if exists workspace_snapshot_insert_admin on public.workspace_snapshots;
create policy workspace_snapshot_insert_admin on public.workspace_snapshots
  for insert to authenticated
  with check (
    public.tg_is_platform_admin()
    and owner_id = (select auth.uid())
    and public.tg_can_edit_workspace(organization_id)
  );

drop policy if exists workspace_snapshot_update_admin on public.workspace_snapshots;
create policy workspace_snapshot_update_admin on public.workspace_snapshots
  for update to authenticated
  using (public.tg_is_platform_admin() and public.tg_can_edit_workspace(organization_id))
  with check (public.tg_is_platform_admin() and public.tg_can_edit_workspace(organization_id));

-- Legacy projects: keep them admin-only too until they have been migrated.
drop policy if exists project_select_member on public.projects;
drop policy if exists project_select_admin on public.projects;
create policy project_select_admin on public.projects
  for select to authenticated
  using (public.tg_is_platform_admin() and public.tg_is_org_member(organization_id));

drop policy if exists project_insert_member_owner on public.projects;
drop policy if exists project_insert_admin_owner on public.projects;
create policy project_insert_admin_owner on public.projects
  for insert to authenticated
  with check (
    public.tg_is_platform_admin()
    and owner_id = (select auth.uid())
    and public.tg_is_org_member(organization_id)
  );

drop policy if exists project_update_owner_or_admin on public.projects;
drop policy if exists project_update_admin on public.projects;
create policy project_update_admin on public.projects
  for update to authenticated
  using (public.tg_is_platform_admin() and (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id)))
  with check (public.tg_is_platform_admin() and (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id)));

drop policy if exists project_delete_owner_or_admin on public.projects;
drop policy if exists project_delete_admin on public.projects;
create policy project_delete_admin on public.projects
  for delete to authenticated
  using (public.tg_is_platform_admin() and (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id)));

-- After this file runs, the only permissive policies on both sync tables are
-- the admin ones above (Supabase ORs permissive policies, so the old member
-- policies MUST be absent for this to fail closed).
