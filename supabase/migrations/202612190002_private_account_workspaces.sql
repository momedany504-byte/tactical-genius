-- Tactical Genius: private personal workspaces and strict account/workspace RLS.
-- Additive migration. Apply after 202612180001_phase8_workspace.sql and
-- 202612190001_workspace_simulation_sync.sql. Back up the database first.

alter table public.organizations
  add column if not exists kind text not null default 'team';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.organizations'::regclass
      and conname = 'organizations_kind_check'
  ) then
    alter table public.organizations
      add constraint organizations_kind_check check (kind in ('personal', 'team'));
  end if;
end;
$$;

-- One private personal workspace per account. Existing rows stay team workspaces.
create unique index if not exists organizations_one_personal_per_owner
  on public.organizations (owner_id)
  where kind = 'personal';
create index if not exists organizations_owner_kind_idx
  on public.organizations (owner_id, kind);

-- Membership/edit helpers never trust stray membership rows for personal
-- workspaces: only the account that owns the personal workspace can use it.
create or replace function public.tg_is_org_member(target_organization uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    where o.id = target_organization
      and (
        o.owner_id = (select auth.uid())
        or (
          o.kind = 'team'
          and exists (
            select 1
            from public.organization_memberships m
            where m.organization_id = o.id
              and m.user_id = (select auth.uid())
          )
        )
      )
  );
$$;

create or replace function public.tg_can_manage_org(target_organization uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    where o.id = target_organization
      and (
        o.owner_id = (select auth.uid())
        or (
          o.kind = 'team'
          and exists (
            select 1
            from public.organization_memberships m
            where m.organization_id = o.id
              and m.user_id = (select auth.uid())
              and m.role in ('owner', 'admin')
          )
        )
      )
  );
$$;

create or replace function public.tg_can_edit_workspace(target_organization uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    where o.id = target_organization
      and (
        o.owner_id = (select auth.uid())
        or (
          o.kind = 'team'
          and exists (
            select 1
            from public.organization_memberships m
            where m.organization_id = o.id
              and m.user_id = (select auth.uid())
              and m.role in ('owner', 'admin', 'coach')
          )
        )
      )
  );
$$;

-- True only when the caller can manage an actual team workspace. Non-members
-- and personal workspace owners learn nothing about another workspace by ID.
create or replace function public.tg_is_team_org(target_organization uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    where o.id = target_organization
      and o.kind = 'team'
      and (
        o.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.organization_memberships m
          where m.organization_id = o.id
            and m.user_id = (select auth.uid())
            and m.role in ('owner', 'admin')
        )
      )
  );
$$;

-- The owner membership is created for auth signup/backfill (no JWT caller) and
-- for an authenticated creator; direct callers cannot add or alter memberships
-- through this trigger function because execute is revoked below.
create or replace function public.tg_add_organization_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid;
begin
  caller := (select auth.uid());
  if caller is not null and new.owner_id <> caller then
    raise exception 'organization owner must be the authenticated user' using errcode = '42501';
  end if;
  insert into public.organization_memberships (organization_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (organization_id, user_id) do nothing;
  return new;
end;
$$;

-- New accounts receive a profile, a private personal workspace and its owner
-- membership in the same transaction as the auth user insert.
create or replace function public.tg_create_profile_and_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;

  insert into public.organizations (name, owner_id, kind)
  select 'Personal workspace', new.id, 'personal'
  where not exists (
    select 1
    from public.organizations o
    where o.owner_id = new.id and o.kind = 'personal'
  )
  on conflict (owner_id) where kind = 'personal' do nothing;
  return new;
end;
$$;

create or replace function public.tg_guard_organization_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org_kind text;
  org_owner uuid;
begin
  if tg_op = 'DELETE' then
    select o.kind, o.owner_id into org_kind, org_owner
    from public.organizations o
    where o.id = old.organization_id;

    if org_kind = 'personal' then
      raise exception 'Personal workspace memberships are private and cannot be changed.' using errcode = '42501';
    end if;
    if old.user_id = org_owner then
      raise exception 'The workspace owner membership cannot be removed.' using errcode = '42501';
    end if;
    return old;
  end if;

  select o.kind, o.owner_id into org_kind, org_owner
  from public.organizations o
  where o.id = new.organization_id;

  if org_kind = 'personal' then
    if tg_op = 'INSERT' and new.user_id = org_owner and new.role = 'owner' then
      return new;
    end if;
    raise exception 'Personal workspace memberships are private and cannot be changed.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.role = 'owner' and new.user_id <> org_owner then
      raise exception 'Only the workspace owner can hold the owner role.' using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.user_id = org_owner and (
      new.user_id <> old.user_id
      or new.organization_id <> old.organization_id
      or new.role <> 'owner'
    ) then
      raise exception 'The workspace owner membership cannot be changed.' using errcode = '42501';
    end if;
    if new.role = 'owner' and new.user_id <> org_owner then
      raise exception 'Only the workspace owner can hold the owner role.' using errcode = '42501';
    end if;
    return new;
  end if;

  return new;
end;
$$;

create or replace function public.tg_protect_organization()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.owner_id <> old.owner_id or new.kind <> old.kind then
    raise exception 'Workspace identity, kind and owner cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.tg_protect_workspace_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id or new.owner_id <> old.owner_id then
    raise exception 'Workspace snapshot identity cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.tg_protect_project()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.organization_id <> old.organization_id or new.owner_id <> old.owner_id then
    raise exception 'Project identity and ownership cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists tg_organization_guard on public.organizations;
create trigger tg_organization_guard
before update on public.organizations
for each row execute function public.tg_protect_organization();

drop trigger if exists tg_membership_guard on public.organization_memberships;
create trigger tg_membership_guard
before insert or update or delete on public.organization_memberships
for each row execute function public.tg_guard_organization_membership();

drop trigger if exists tg_workspace_snapshot_guard on public.workspace_snapshots;
create trigger tg_workspace_snapshot_guard
before update on public.workspace_snapshots
for each row execute function public.tg_protect_workspace_snapshot();

drop trigger if exists tg_project_guard on public.projects;
create trigger tg_project_guard
before update on public.projects
for each row execute function public.tg_protect_project();

-- Backfill one personal workspace for every existing account and repair any
-- missing owner membership. Existing organizations remain team workspaces.
insert into public.organizations (name, owner_id, kind)
select 'Personal workspace', u.id, 'personal'
from auth.users u
where not exists (
  select 1
  from public.organizations o
  where o.owner_id = u.id and o.kind = 'personal'
);

insert into public.organization_memberships (organization_id, user_id, role)
select o.id, o.owner_id, 'owner'
from public.organizations o
where not exists (
  select 1
  from public.organization_memberships m
  where m.organization_id = o.id and m.user_id = o.owner_id
)
on conflict (organization_id, user_id) do nothing;

-- Profiles: self only.
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.projects enable row level security;
alter table public.workspace_snapshots enable row level security;

drop policy if exists profile_select_self on public.profiles;
create policy profile_select_self on public.profiles
  for select to authenticated using (id = (select auth.uid()));
drop policy if exists profile_update_self on public.profiles;
create policy profile_update_self on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Organizations: visible to members; a personal workspace is visible only to its owner.
drop policy if exists organization_select_member on public.organizations;
create policy organization_select_member on public.organizations
  for select to authenticated using (public.tg_is_org_member(id));
drop policy if exists organization_insert_owner on public.organizations;
create policy organization_insert_owner on public.organizations
  for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists organization_update_admin on public.organizations;
create policy organization_update_admin on public.organizations
  for update to authenticated
  using (public.tg_can_manage_org(id))
  with check (public.tg_can_manage_org(id));

-- Memberships: personal workspaces never accept additional or changed memberships.
drop policy if exists membership_select_org_member on public.organization_memberships;
create policy membership_select_org_member on public.organization_memberships
  for select to authenticated using (public.tg_is_org_member(organization_id));
drop policy if exists membership_insert_admin on public.organization_memberships;
create policy membership_insert_admin on public.organization_memberships
  for insert to authenticated
  with check (public.tg_can_manage_org(organization_id) and public.tg_is_team_org(organization_id));
drop policy if exists membership_update_admin on public.organization_memberships;
create policy membership_update_admin on public.organization_memberships
  for update to authenticated
  using (public.tg_can_manage_org(organization_id) and public.tg_is_team_org(organization_id))
  with check (public.tg_can_manage_org(organization_id) and public.tg_is_team_org(organization_id));
drop policy if exists membership_delete_admin on public.organization_memberships;
create policy membership_delete_admin on public.organization_memberships
  for delete to authenticated
  using (public.tg_can_manage_org(organization_id) and public.tg_is_team_org(organization_id));

-- Legacy owner-scoped project rows keep member-scoped access; personal access is owner-only.
drop policy if exists project_select_member on public.projects;
create policy project_select_member on public.projects
  for select to authenticated using (public.tg_is_org_member(organization_id));
drop policy if exists project_insert_member_owner on public.projects;
create policy project_insert_member_owner on public.projects
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.tg_is_org_member(organization_id));
drop policy if exists project_update_owner_or_admin on public.projects;
create policy project_update_owner_or_admin on public.projects
  for update to authenticated
  using (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id))
  with check (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id));
drop policy if exists project_delete_owner_or_admin on public.projects;
create policy project_delete_owner_or_admin on public.projects
  for delete to authenticated
  using (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id));

-- Shared snapshots: members read; editors write; personal workspaces only allow the owner.
drop policy if exists workspace_snapshot_select_member on public.workspace_snapshots;
create policy workspace_snapshot_select_member on public.workspace_snapshots
  for select to authenticated using (public.tg_is_org_member(organization_id));
drop policy if exists workspace_snapshot_insert_editor on public.workspace_snapshots;
create policy workspace_snapshot_insert_editor on public.workspace_snapshots
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.tg_can_edit_workspace(organization_id));
drop policy if exists workspace_snapshot_update_editor on public.workspace_snapshots;
create policy workspace_snapshot_update_editor on public.workspace_snapshots
  for update to authenticated
  using (public.tg_can_edit_workspace(organization_id))
  with check (public.tg_can_edit_workspace(organization_id));

-- Anonymous callers and over-broad default privileges receive no table grants.
-- Authenticated grants are limited to the operations the policies below allow.
revoke all on table
  public.profiles,
  public.organizations,
  public.organization_memberships,
  public.projects,
  public.workspace_snapshots
from public, anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_memberships to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update on public.workspace_snapshots to authenticated;

revoke all on function public.tg_create_profile_and_membership() from public, anon, authenticated;
revoke all on function public.tg_add_organization_owner() from public, anon, authenticated;
revoke all on function public.tg_guard_organization_membership() from public, anon, authenticated;
revoke all on function public.tg_protect_organization() from public, anon, authenticated;
revoke all on function public.tg_protect_workspace_snapshot() from public, anon, authenticated;
revoke all on function public.tg_protect_project() from public, anon, authenticated;
revoke all on function public.tg_is_org_member(uuid) from public, anon;
revoke all on function public.tg_can_manage_org(uuid) from public, anon;
revoke all on function public.tg_can_edit_workspace(uuid) from public, anon;
revoke all on function public.tg_is_team_org(uuid) from public, anon;

grant execute on function public.tg_is_org_member(uuid) to authenticated;
grant execute on function public.tg_can_manage_org(uuid) to authenticated;
grant execute on function public.tg_can_edit_workspace(uuid) to authenticated;
grant execute on function public.tg_is_team_org(uuid) to authenticated;

notify pgrst, 'reload schema';
