-- Tactical Genius Phase 8 workspace schema.
-- Apply with the Supabase CLI or SQL editor after backing up the project.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  owner_id uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.organization_memberships (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'coach', 'analyst', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete restrict,
  schema_version integer not null check (schema_version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  revision integer not null default 1 check (revision > 0),
  local_saved_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, owner_id)
);

create index if not exists organization_memberships_user_idx on public.organization_memberships (user_id, organization_id);
create index if not exists projects_organization_updated_idx on public.projects (organization_id, updated_at desc);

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
  return new;
end;
$$;

drop trigger if exists tg_auth_user_profile on auth.users;
create trigger tg_auth_user_profile
after insert on auth.users
for each row execute function public.tg_create_profile_and_membership();

create or replace function public.tg_add_organization_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.owner_id <> auth.uid() then
    raise exception 'organization owner must be the authenticated user' using errcode = '42501';
  end if;
  insert into public.organization_memberships (organization_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

drop trigger if exists tg_organization_owner_membership on public.organizations;
create trigger tg_organization_owner_membership
after insert on public.organizations
for each row execute function public.tg_add_organization_owner();

create or replace function public.tg_is_org_member(target_organization uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = target_organization and m.user_id = (select auth.uid())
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
    select 1 from public.organization_memberships m
    where m.organization_id = target_organization
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  );
$$;

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.projects enable row level security;

drop policy if exists profile_select_self on public.profiles;
create policy profile_select_self on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists profile_update_self on public.profiles;
create policy profile_update_self on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists organization_select_member on public.organizations;
create policy organization_select_member on public.organizations for select to authenticated using (public.tg_is_org_member(id));
drop policy if exists organization_insert_owner on public.organizations;
create policy organization_insert_owner on public.organizations for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists organization_update_admin on public.organizations;
create policy organization_update_admin on public.organizations for update to authenticated using (public.tg_can_manage_org(id)) with check (public.tg_can_manage_org(id));

drop policy if exists membership_select_org_member on public.organization_memberships;
create policy membership_select_org_member on public.organization_memberships for select to authenticated using (public.tg_is_org_member(organization_id));
drop policy if exists membership_insert_admin on public.organization_memberships;
create policy membership_insert_admin on public.organization_memberships for insert to authenticated with check (public.tg_can_manage_org(organization_id));
drop policy if exists membership_update_admin on public.organization_memberships;
create policy membership_update_admin on public.organization_memberships for update to authenticated using (public.tg_can_manage_org(organization_id)) with check (public.tg_can_manage_org(organization_id));
drop policy if exists membership_delete_admin on public.organization_memberships;
create policy membership_delete_admin on public.organization_memberships for delete to authenticated using (public.tg_can_manage_org(organization_id));

drop policy if exists project_select_member on public.projects;
create policy project_select_member on public.projects for select to authenticated using (public.tg_is_org_member(organization_id));
drop policy if exists project_insert_member_owner on public.projects;
create policy project_insert_member_owner on public.projects for insert to authenticated with check (owner_id = (select auth.uid()) and public.tg_is_org_member(organization_id));
drop policy if exists project_update_owner_or_admin on public.projects;
create policy project_update_owner_or_admin on public.projects for update to authenticated using (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id)) with check (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id));
drop policy if exists project_delete_owner_or_admin on public.projects;
create policy project_delete_owner_or_admin on public.projects for delete to authenticated using (owner_id = (select auth.uid()) or public.tg_can_manage_org(organization_id));

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_memberships to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant execute on function public.tg_is_org_member(uuid) to authenticated;
grant execute on function public.tg_can_manage_org(uuid) to authenticated;
