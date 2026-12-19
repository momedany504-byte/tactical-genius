-- Live invitation, role and visibility verification. Run against a disposable
-- Supabase project after migrations 1-4. Requires three confirmed auth users.
-- All fixture rows are rolled back.
begin;
create temporary table tg_invite_test (owner_id uuid, analyst_id uuid, invitee_id uuid, org_id uuid, invitation_id uuid, invitee_email text) on commit drop;
insert into tg_invite_test (owner_id, analyst_id, invitee_id, invitee_email)
select a.id, b.id, c.id, c.email
from (select id from auth.users where email_confirmed_at is not null order by created_at limit 1) a
cross join lateral (select id from auth.users where email_confirmed_at is not null and id <> a.id order by created_at limit 1) b
cross join lateral (select id, email from auth.users where email_confirmed_at is not null and id not in (a.id, b.id) order by created_at limit 1) c;
grant select, update on tg_invite_test to authenticated, service_role;

do $$ begin
  if not exists (select 1 from tg_invite_test where owner_id is not null) then
    raise exception 'Create at least three confirmed auth users before running this test';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', owner_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', owner_id::text, true) from tg_invite_test;
with created as (
  insert into public.organizations (name, owner_id, kind)
  select 'Invitation RLS test', owner_id, 'team' from tg_invite_test returning id
)
update tg_invite_test set org_id = created.id from created;
insert into public.organization_memberships (organization_id, user_id, role)
select org_id, analyst_id, 'viewer' from tg_invite_test;
insert into public.workspace_snapshots (organization_id, owner_id, schema_version, payload, simulation_records, local_saved_at)
select org_id, owner_id, 1, '{"activeSessionId":"invite-test","sessions":[],"squads":[],"formations":[]}'::jsonb, '[]'::jsonb, now()
from tg_invite_test;
update tg_invite_test set invitation_id = (public.tg_create_workspace_invitation(
  org_id, invitee_email, 'coach', encode(digest('single-use-test-token', 'sha256'), 'hex')
)->>'id')::uuid;

-- A Viewer reads but cannot analyze, write or manage members.
select set_config('request.jwt.claims', json_build_object('sub', analyst_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', analyst_id::text, true) from tg_invite_test;
do $$
declare visible integer; changed integer; may_analyze boolean; may_edit boolean;
begin
  select count(*) into visible from public.workspace_snapshots s, tg_invite_test f where s.organization_id = f.org_id;
  select public.tg_can_analyze_workspace(org_id), public.tg_can_edit_workspace(org_id) into may_analyze, may_edit from tg_invite_test;
  if visible <> 1 or may_analyze or may_edit then raise exception 'Viewer access is incorrect'; end if;
  update public.workspace_snapshots s set revision = revision + 1 from tg_invite_test f where s.organization_id = f.org_id;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Analyst updated workspace data'; end if;
  begin
    perform public.tg_create_workspace_invitation((select org_id from tg_invite_test), 'other@example.test', 'analyst', repeat('a', 64));
    raise exception 'Analyst created an invitation';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The owner promotes the same test account to analyst; analysis becomes allowed,
-- while shared data remains read-only.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', owner_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', owner_id::text, true) from tg_invite_test;
update public.organization_memberships m set role = 'analyst'
from tg_invite_test f where m.organization_id = f.org_id and m.user_id = f.analyst_id;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', analyst_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', analyst_id::text, true) from tg_invite_test;
do $$
declare may_analyze boolean; may_edit boolean;
begin
  select public.tg_can_analyze_workspace(org_id), public.tg_can_edit_workspace(org_id) into may_analyze, may_edit from tg_invite_test;
  if not may_analyze or may_edit then raise exception 'Analyst permissions are incorrect'; end if;
end $$;

-- A member cannot accept an invitation addressed to another email identity.
select set_config('request.jwt.claims', json_build_object('sub', analyst_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', analyst_id::text, true) from tg_invite_test;
do $$
begin
  begin
    perform public.tg_accept_workspace_invitation(invitation_id, encode(digest('single-use-test-token', 'sha256'), 'hex')) from tg_invite_test;
    raise exception 'Wrong user accepted invitation';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The owner marks the link ready without sending email. The invitee then accepts.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', owner_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', owner_id::text, true) from tg_invite_test;
select public.tg_mark_workspace_invitation_link_ready(invitation_id, encode(digest('single-use-test-token', 'sha256'), 'hex'))
from tg_invite_test;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', invitee_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', invitee_id::text, true) from tg_invite_test;
select public.tg_accept_workspace_invitation(invitation_id, encode(digest('single-use-test-token', 'sha256'), 'hex')) from tg_invite_test;

do $$
declare visible integer; actual_role text; changed integer;
begin
  select count(*) into visible from public.organizations o, tg_invite_test f where o.id = f.org_id;
  select m.role into actual_role from public.organization_memberships m, tg_invite_test f where m.organization_id = f.org_id and m.user_id = f.invitee_id;
  if visible <> 1 or actual_role <> 'coach' then raise exception 'Accepted workspace did not become visible with coach role'; end if;
  update public.workspace_snapshots s set revision = revision + 1 from tg_invite_test f where s.organization_id = f.org_id;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Accepted coach could not edit shared data'; end if;
end $$;

-- A non-member sees no team workspace and cannot analyze it.
select set_config('request.jwt.claims', json_build_object('sub', analyst_id::text, 'role', 'authenticated')::text, true) from tg_invite_test;
select set_config('request.jwt.claim.sub', analyst_id::text, true) from tg_invite_test;
delete from public.organization_memberships m using tg_invite_test f where m.organization_id = f.org_id and m.user_id = f.analyst_id;
do $$
declare visible integer; may_analyze boolean;
begin
  select count(*) into visible from public.organizations o, tg_invite_test f where o.id = f.org_id;
  select public.tg_can_analyze_workspace(org_id) into may_analyze from tg_invite_test;
  if visible <> 0 or may_analyze then raise exception 'Non-member can access a team workspace'; end if;
end $$;

reset role;
rollback;
