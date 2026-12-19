-- Publish one-time links without requiring Supabase Auth email delivery.
-- Existing email-delivered invitations remain acceptable until expiry.
alter table public.workspace_invitations
  add column if not exists link_ready_at timestamptz;
grant select (link_ready_at) on public.workspace_invitations to authenticated;

create function public.tg_mark_workspace_invitation_link_ready(invitation_id uuid, invitation_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare changed integer; target_organization uuid;
begin
  select organization_id into target_organization
    from public.workspace_invitations
    where id = invitation_id and token_hash = invitation_hash and invited_by = auth.uid()
      and expires_at > now()
    for update;
  if target_organization is null or not public.tg_is_team_org(target_organization) then
    raise exception 'Invitation unavailable or not authorized.' using errcode = '42501';
  end if;
  update public.workspace_invitations set link_ready_at = coalesce(link_ready_at, now())
    where id = invitation_id and token_hash = invitation_hash and expires_at > now();
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.tg_mark_workspace_invitation_link_ready(uuid, text) from public, anon, authenticated;
grant execute on function public.tg_mark_workspace_invitation_link_ready(uuid, text) to authenticated;

create or replace function public.tg_accept_workspace_invitation(invitation_id uuid, invitation_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare invitation public.workspace_invitations%rowtype; actor auth.users%rowtype;
begin
  -- Locking the pending row makes link acceptance one-use and serializes it
  -- against administrator cancellation.
  select * into invitation from public.workspace_invitations where id = invitation_id for update;
  select * into actor from auth.users where id = auth.uid();
  if invitation.id is null or actor.id is null or actor.email_confirmed_at is null
     or lower(actor.email) is distinct from invitation.email
     or invitation.token_hash is distinct from invitation_hash
     or invitation.expires_at <= now()
     or coalesce(invitation.link_ready_at, invitation.delivered_at) is null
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
grant execute on function public.tg_accept_workspace_invitation(uuid, text) to authenticated;

notify pgrst, 'reload schema';
