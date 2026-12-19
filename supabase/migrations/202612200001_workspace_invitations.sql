-- Additive: preserve existing workspaces, memberships and coaching data.
-- analyst = read + analysis; coach = editor; viewer = read only.
create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 320),
  role text not null check (role in ('coach', 'analyst')),
  invited_by uuid not null references auth.users (id) on delete restrict,
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  delivered_at timestamptz,
  unique (organization_id, email)
);
create index workspace_invitations_email_idx on public.workspace_invitations (email, expires_at);
alter table public.workspace_invitations enable row level security;
revoke all on table public.workspace_invitations from public, anon, authenticated;
-- Tokens/hashes are never returned to browsers, including workspace managers.
grant select (id, organization_id, email, role, invited_by, created_at, expires_at, delivered_at)
  on public.workspace_invitations to authenticated;
create policy workspace_invitation_select_admin on public.workspace_invitations
  for select to authenticated using (public.tg_is_team_org(organization_id));

-- Direct inserts previously allowed an admin to add arbitrary users without
-- their consent. New memberships now go through acceptance (owner triggers
-- still run as a privileged definer). Existing membership rows are untouched.
drop policy if exists membership_insert_admin on public.organization_memberships;
revoke insert on public.organization_memberships from authenticated;

create function public.tg_membership_identity_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.organization_id <> old.organization_id or new.user_id <> old.user_id then
    raise exception 'Membership identity cannot be changed; invite the new member instead.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.tg_membership_identity_guard() from public, anon, authenticated;
create trigger tg_membership_identity_guard before update on public.organization_memberships
  for each row execute function public.tg_membership_identity_guard();
revoke all on function public.tg_membership_identity_guard() from public, anon, authenticated;

create function public.tg_create_workspace_invitation(target_organization uuid, invited_email text, invited_role text, invitation_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  org public.organizations%rowtype;
  invitation public.workspace_invitations%rowtype;
  normalized_email text := lower(btrim(invited_email));
begin
  if not public.tg_is_team_org(target_organization) then
    raise exception 'Only team owners/admins can invite members.' using errcode = '42501';
  end if;
  select * into org from public.organizations where id = target_organization;
  if invited_role not in ('analyst', 'coach') or normalized_email is null
     or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or char_length(normalized_email) > 320 then
    raise exception 'Invalid invitation.' using errcode = '22023';
  end if;
  if exists (select 1 from public.organization_memberships m join auth.users u on u.id = m.user_id
             where m.organization_id = target_organization and lower(u.email) = normalized_email) then
    raise exception 'This person is already a member.' using errcode = '23505';
  end if;
  -- Lock a workspace row to serialize duplicate invites and bound email volume.
  perform 1 from public.organizations where id = target_organization for update;
  if (select count(*) from public.workspace_invitations
      where organization_id = target_organization and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Invitation limit reached; try later.' using errcode = 'P0001';
  end if;
  delete from public.workspace_invitations
    where organization_id = target_organization and email = normalized_email and expires_at <= now();
  insert into public.workspace_invitations (organization_id, email, role, invited_by, token_hash)
    values (target_organization, normalized_email, invited_role, auth.uid(), invitation_hash)
    returning * into invitation;
  return jsonb_build_object('id', invitation.id, 'workspaceName', org.name, 'expiresAt', invitation.expires_at);
end;
$$;
revoke all on function public.tg_create_workspace_invitation(uuid, text, text, text) from public, anon, authenticated;

-- Only the email-sending server may mark an invitation delivered or remove a
-- failed delivery. Neither operation creates a membership.
create function public.tg_finish_workspace_invitation(invitation_id uuid, invitation_hash text, email_sent boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  if email_sent then
    update public.workspace_invitations set delivered_at = now()
      where id = invitation_id and token_hash = invitation_hash and expires_at > now();
  else
    delete from public.workspace_invitations where id = invitation_id and token_hash = invitation_hash;
  end if;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.tg_finish_workspace_invitation(uuid, text, boolean) from public, anon, authenticated;

create function public.tg_cancel_workspace_invitation(invitation_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target_organization uuid; changed integer;
begin
  select organization_id into target_organization from public.workspace_invitations where id = invitation_id;
  if target_organization is null or not public.tg_is_team_org(target_organization) then
    raise exception 'Invitation unavailable or not authorized.' using errcode = '42501';
  end if;
  delete from public.workspace_invitations where id = invitation_id;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.tg_cancel_workspace_invitation(uuid) from public, anon, authenticated;

create function public.tg_accept_workspace_invitation(invitation_id uuid, invitation_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare invitation public.workspace_invitations%rowtype; actor auth.users%rowtype;
begin
  -- The same row lock serializes acceptance, cancellation and concurrent reuse.
  select * into invitation from public.workspace_invitations where id = invitation_id for update;
  select * into actor from auth.users where id = auth.uid();
  if invitation.id is null or actor.id is null or actor.email_confirmed_at is null
     or lower(actor.email) is distinct from invitation.email
     or invitation.token_hash is distinct from invitation_hash
     or invitation.expires_at <= now() or invitation.delivered_at is null
     or not exists (select 1 from public.organizations o where o.id = invitation.organization_id and o.kind = 'team') then
    raise exception 'Invitation invalid, expired, cancelled, or for another confirmed email.' using errcode = '42501';
  end if;
  insert into public.organization_memberships (organization_id, user_id, role)
    values (invitation.organization_id, actor.id, invitation.role)
    on conflict (organization_id, user_id) do nothing;
  delete from public.workspace_invitations where id = invitation.id;
  return invitation.organization_id;
end;
$$;
revoke all on function public.tg_accept_workspace_invitation(uuid, text) from public, anon, authenticated;

create function public.tg_workspace_members(target_organization uuid)
returns table (user_id uuid, role text, created_at timestamptz, display_name text, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.tg_is_org_member(target_organization) then
    raise exception 'Workspace membership required.' using errcode = '42501';
  end if;
  return query select m.user_id, m.role, m.created_at, p.display_name,
    case when public.tg_can_manage_org(target_organization) or m.user_id = auth.uid() then u.email::text else null end
    from public.organization_memberships m join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.organization_id = target_organization order by m.created_at, m.user_id;
end;
$$;
revoke all on function public.tg_workspace_members(uuid) from public, anon, authenticated;

create function public.tg_can_analyze_workspace(target_organization uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations o where o.id = target_organization and (
    o.owner_id = auth.uid() or (o.kind = 'team' and exists (
      select 1 from public.organization_memberships m where m.organization_id = o.id
      and m.user_id = auth.uid() and m.role in ('owner', 'admin', 'coach', 'analyst')
    ))
  ));
$$;
revoke all on function public.tg_can_analyze_workspace(uuid) from public, anon, authenticated;

revoke all on function public.tg_create_workspace_invitation(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.tg_finish_workspace_invitation(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.tg_cancel_workspace_invitation(uuid) from public, anon, authenticated;
revoke all on function public.tg_accept_workspace_invitation(uuid, text) from public, anon, authenticated;
revoke all on function public.tg_workspace_members(uuid) from public, anon, authenticated;
revoke all on function public.tg_can_analyze_workspace(uuid) from public, anon, authenticated;
grant execute on function public.tg_create_workspace_invitation(uuid, text, text, text) to authenticated;
grant execute on function public.tg_finish_workspace_invitation(uuid, text, boolean) to service_role;
grant execute on function public.tg_cancel_workspace_invitation(uuid) to authenticated;
grant execute on function public.tg_accept_workspace_invitation(uuid, text) to authenticated;
grant execute on function public.tg_workspace_members(uuid) to authenticated;
grant execute on function public.tg_can_analyze_workspace(uuid) to authenticated;

-- Close legacy project-row ownership exceptions for read-only/ex-members.
drop policy if exists project_insert_member_owner on public.projects;
create policy project_insert_member_owner on public.projects
  for insert to authenticated with check (
    owner_id = (select auth.uid()) and public.tg_can_edit_workspace(organization_id)
  );
drop policy if exists project_update_owner_or_admin on public.projects;
create policy project_update_editor on public.projects
  for update to authenticated using (public.tg_can_edit_workspace(organization_id))
  with check (public.tg_can_edit_workspace(organization_id));
drop policy if exists project_delete_owner_or_admin on public.projects;
create policy project_delete_editor on public.projects
  for delete to authenticated using (public.tg_can_edit_workspace(organization_id));

notify pgrst, 'reload schema';
