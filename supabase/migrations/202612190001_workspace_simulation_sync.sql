-- A single revision-checked snapshot per workspace allows all permitted
-- members to read the same project and simulator library across devices.
create table if not exists public.workspace_snapshots (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete restrict,
  schema_version integer not null check (schema_version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  simulation_records jsonb not null default '[]'::jsonb check (jsonb_typeof(simulation_records) = 'array'),
  revision integer not null default 1 check (revision > 0),
  local_saved_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists workspace_snapshots_updated_idx
  on public.workspace_snapshots (updated_at desc);

create or replace function public.tg_can_edit_workspace(target_organization uuid)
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
      and m.role in ('owner', 'admin', 'coach')
  );
$$;

alter table public.workspace_snapshots enable row level security;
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

grant select, insert, update on public.workspace_snapshots to authenticated;
grant execute on function public.tg_can_edit_workspace(uuid) to authenticated;

-- Carry forward an unambiguous earlier project. When several members each
-- have an owner-scoped project, leave all rows intact for an explicit choice.
insert into public.workspace_snapshots (
  organization_id, owner_id, schema_version, payload, revision, local_saved_at, updated_at
)
select p.organization_id, p.owner_id, p.schema_version, p.payload, p.revision, p.local_saved_at, p.updated_at
from public.projects p
where not exists (
  select 1 from public.projects other
  where other.organization_id = p.organization_id and other.id <> p.id
)
on conflict (organization_id) do nothing;
