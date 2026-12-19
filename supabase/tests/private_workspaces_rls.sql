-- Live verification for 202612190002_private_account_workspaces.sql.
-- Run this in a privileged SQL editor session against a disposable project.
-- It requires at least three existing auth.users. Everything is rolled back.
-- This complements the static migration test; it is intentionally not run by
-- the local Vitest suite because this workspace has no Postgres/Supabase access.

begin;

create temporary table tg_private_rls_fixture (
  user_a uuid not null,
  user_b uuid not null,
  user_c uuid not null,
  personal_a uuid,
  personal_b uuid,
  team_id uuid,
  snapshot_org uuid
) on commit drop;

insert into tg_private_rls_fixture (user_a, user_b, user_c)
select a.id, b.id, c.id
from (select id from auth.users order by created_at, id limit 1) a
cross join lateral (select id from auth.users where id <> a.id order by created_at, id limit 1) b
cross join lateral (select id from auth.users where id not in (a.id, b.id) order by created_at, id limit 1) c;

grant select, update on tg_private_rls_fixture to authenticated;

do $$
begin
  if not exists (select 1 from tg_private_rls_fixture) then
    raise exception 'Create at least three test auth users before running this script.';
  end if;
end;
$$;

-- Anonymous has no table privileges. The table policies also target only the
-- authenticated role, so PostgREST requests without a user are rejected.
do $$
begin
  if has_table_privilege('anon', 'public.organizations', 'select')
     or has_table_privilege('anon', 'public.workspace_snapshots', 'select') then
    raise exception 'anon unexpectedly has table access';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.organizations'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.workspace_snapshots'::regclass) then
    raise exception 'RLS is not enabled on workspace tables';
  end if;
end;
$$;

-- Account A owns a personal workspace and creates a team workspace.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', user_a::text, 'role', 'authenticated')::text, true)
from tg_private_rls_fixture;
select set_config('request.jwt.claim.sub', user_a::text, true)
from tg_private_rls_fixture;

update tg_private_rls_fixture
set personal_a = (
  select id from public.organizations
  where owner_id = tg_private_rls_fixture.user_a and kind = 'personal'
  limit 1
);

do $$
begin
  if not exists (select 1 from tg_private_rls_fixture where personal_a is not null) then
    raise exception 'Account A has no private personal workspace';
  end if;
end;
$$;

with created as (
  insert into public.organizations (name, owner_id, kind)
  select 'RLS test team', user_a, 'team' from tg_private_rls_fixture
  returning id
)
update tg_private_rls_fixture set team_id = created.id from created;

insert into public.organization_memberships (organization_id, user_id, role)
select team_id, user_b, 'viewer' from tg_private_rls_fixture;

insert into public.workspace_snapshots (
  organization_id, owner_id, schema_version, payload, simulation_records, local_saved_at
)
select team_id, user_a, 1,
  '{"activeSessionId":"rls-test","sessions":[],"squads":[],"formations":[]}'::jsonb,
  '[]'::jsonb, now()
from tg_private_rls_fixture;

-- Account B is an explicit team member and can read the team snapshot.
select set_config('request.jwt.claims', json_build_object('sub', user_b::text, 'role', 'authenticated')::text, true)
from tg_private_rls_fixture;
select set_config('request.jwt.claim.sub', user_b::text, true)
from tg_private_rls_fixture;

do $$
declare
  visible_team integer;
  visible_personal integer;
  changed integer;
begin
  select count(*) into visible_team
  from public.workspace_snapshots s, tg_private_rls_fixture f
  where s.organization_id = f.team_id;
  select count(*) into visible_personal
  from public.organizations o, tg_private_rls_fixture f
  where o.id = f.personal_a;
  if visible_team <> 1 or visible_personal <> 0 then
    raise exception 'member visibility is incorrect: team %, personal %', visible_team, visible_personal;
  end if;

  update public.workspace_snapshots s
  set revision = revision + 1
  from tg_private_rls_fixture f
  where s.organization_id = f.team_id;
  get diagnostics changed = row_count;
  if changed <> 0 then
    raise exception 'viewer unexpectedly updated a workspace snapshot';
  end if;
end;
$$;

-- Account C is not a member and cannot read or write the team workspace.
select set_config('request.jwt.claims', json_build_object('sub', user_c::text, 'role', 'authenticated')::text, true)
from tg_private_rls_fixture;
select set_config('request.jwt.claim.sub', user_c::text, true)
from tg_private_rls_fixture;

do $$
declare
  visible_team integer;
  changed integer;
begin
  select count(*) into visible_team
  from public.workspace_snapshots s, tg_private_rls_fixture f
  where s.organization_id = f.team_id;
  if visible_team <> 0 then
    raise exception 'non-member can read a team workspace';
  end if;

  update public.workspace_snapshots s
  set revision = revision + 1
  from tg_private_rls_fixture f
  where s.organization_id = f.team_id;
  get diagnostics changed = row_count;
  if changed <> 0 then
    raise exception 'non-member updated a team workspace';
  end if;
end;
$$;

reset role;
rollback;

-- Expected results: the script completes without an exception. The fixture
-- organization, membership and snapshot are rolled back at the end.
