-- One-Time Gift / Comp Pro Access + anti-sharing protection.
--
-- NOTE: the entitlement table in this repository is
-- `public.account_entitlements` (created in
-- 202612270004_batch2_billing_pro_sync_share.sql). That is the table referred
-- to as `entitlements` in the feature brief. This migration adds `source`
-- ('paddle' | 'gift') and a nullable `expires_at` (NULL = lifetime) to it.
--
-- Run this file in the Supabase SQL editor BEFORE deploying the matching app
-- build. It is additive and safe to re-run.
--
-- All gift state is service-role only. Anon/authenticated users have no
-- access to gift_invites or account_entitlements and cannot call the redemption
-- or session RPCs directly.

create extension if not exists pgcrypto;

-- 1) One-time gift invites (the link is `/activate-account?gift=<code>`).
create table if not exists public.gift_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{20,128}$'),
  plan text not null default 'pro' check (plan = 'pro'),
  duration_days integer check (duration_days is null or duration_days in (30, 365)),
  link_expires_at timestamptz not null default (now() + interval '24 hours'),
  target_email text check (target_email is null or target_email = lower(btrim(target_email))),
  created_by_email text not null check (created_by_email = lower(btrim(created_by_email))),
  used_by_user_id uuid references auth.users(id) on delete set null,
  used_by_email text,
  used_at timestamptz,
  revoked_at timestamptz,
  -- Anti-sharing hook: when true the newest signed-in session replaces the
  -- previous one for gift Pro access (see tg_register_gift_session below).
  single_session boolean not null default true,
  created_at timestamptz not null default now(),
  check (used_at is null or used_by_user_id is not null)
);

create index if not exists gift_invites_created_at_idx on public.gift_invites (created_at desc);
create index if not exists gift_invites_link_expires_at_idx on public.gift_invites (link_expires_at);
create index if not exists gift_invites_target_email_idx on public.gift_invites (target_email) where target_email is not null;
create index if not exists gift_invites_used_by_user_idx on public.gift_invites (used_by_user_id) where used_by_user_id is not null;

alter table public.gift_invites enable row level security;
revoke all on table public.gift_invites from public, anon, authenticated;
grant select, insert, update, delete on table public.gift_invites to service_role;

-- 2) Entitlement source + expiry + gift grant metadata.
alter table public.account_entitlements add column if not exists source text;
update public.account_entitlements set source = 'paddle' where source is null;
alter table public.account_entitlements alter column source set default 'paddle';
alter table public.account_entitlements alter column source set not null;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.account_entitlements'::regclass
      and conname = 'account_entitlements_source_check'
  ) then
    alter table public.account_entitlements
      add constraint account_entitlements_source_check check (source in ('paddle', 'gift'));
  end if;
end;
$$;

alter table public.account_entitlements add column if not exists expires_at timestamptz;
alter table public.account_entitlements add column if not exists gift_invite_id uuid;
alter table public.account_entitlements add column if not exists single_session boolean not null default false;
alter table public.account_entitlements add column if not exists active_session_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.account_entitlements'::regclass
      and conname = 'account_entitlements_gift_invite_id_fkey'
  ) then
    alter table public.account_entitlements
      add constraint account_entitlements_gift_invite_id_fkey
      foreign key (gift_invite_id) references public.gift_invites(id) on delete set null;
  end if;
end;
$$;

create index if not exists account_entitlements_gift_invite_idx
  on public.account_entitlements (gift_invite_id)
  where gift_invite_id is not null;

-- 3) Atomic single-use redemption.
--
-- Called only by /api/gift with the service-role key after the caller's
-- Supabase Auth JWT has been verified. The user email is read from
-- auth.users (never from the client). The conditional UPDATE is the
-- single-use gate: two concurrent requests cannot both update the same row,
-- and the second receives a clear `gift_used` reason.
create or replace function public.tg_redeem_gift_invite(
  p_code text,
  p_user_id uuid,
  p_session_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  v_email text;
  v_confirmed timestamptz;
  v_invite public.gift_invites%rowtype;
  v_existing public.account_entitlements%rowtype;
  v_now timestamptz := now();
  v_expires timestamptz;
  v_paddle_active boolean := false;
  v_existing_gift_active boolean := false;
  v_existing_lifetime boolean := false;
  v_next_source text := 'gift';
  v_session text := nullif(btrim(coalesce(p_session_id, '')), '');
begin
  if v_code = '' or p_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  select lower(btrim(u.email)), u.email_confirmed_at
    into v_email, v_confirmed
  from auth.users u
  where u.id = p_user_id;
  if v_email is null or v_email = '' then
    return jsonb_build_object('ok', false, 'reason', 'user_not_found');
  end if;
  -- Standard Supabase email confirmation is required before access is granted.
  if v_confirmed is null then
    return jsonb_build_object('ok', false, 'reason', 'email_not_confirmed');
  end if;

  -- The one and only claim. All validity checks live in this conditional
  -- UPDATE so no concurrent request can redeem the same link twice.
  update public.gift_invites
  set used_at = v_now,
      used_by_user_id = p_user_id,
      used_by_email = v_email
  where code = v_code
    and used_at is null
    and revoked_at is null
    and link_expires_at > v_now
    and (target_email is null or target_email = v_email)
  returning * into v_invite;

  if not found then
    select * into v_invite from public.gift_invites where code = v_code;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'gift_not_found');
    end if;
    if v_invite.revoked_at is not null then
      return jsonb_build_object('ok', false, 'reason', 'gift_revoked');
    end if;
    if v_invite.used_at is not null then
      -- An idempotent refresh by the exact same recipient reports the claim
      -- they already own without granting anything a second time.
      if v_invite.used_by_user_id = p_user_id then
        select * into v_existing from public.account_entitlements where user_id = p_user_id;
        return jsonb_build_object(
          'ok', true, 'redeemed', true, 'already_claimed', true,
          'plan', 'pro', 'source', 'gift',
          'expires_at', v_existing.expires_at,
          'duration_days', v_invite.duration_days,
          'lifetime', v_existing.expires_at is null
        );
      end if;
      return jsonb_build_object('ok', false, 'reason', 'gift_used');
    end if;
    if v_invite.link_expires_at <= v_now then
      return jsonb_build_object('ok', false, 'reason', 'gift_expired');
    end if;
    if v_invite.target_email is not null and v_invite.target_email <> v_email then
      return jsonb_build_object('ok', false, 'reason', 'email_mismatch');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'gift_unavailable');
  end if;

  -- 30 = one month, 365 = one year, NULL = lifetime.
  v_expires := case
    when v_invite.duration_days is null then null
    else v_now + make_interval(days => v_invite.duration_days)
  end;

  select * into v_existing
  from public.account_entitlements
  where user_id = p_user_id
  for update;

  if found then
    -- Keep an active paid Paddle subscription intact when a comp is added.
    v_paddle_active := v_existing.plan = 'pro'
      and v_existing.subscription_status in ('active', 'trialing', 'past_due', 'canceled')
      and (
        (v_existing.current_period_end is not null and v_existing.current_period_end > v_now)
        or (v_existing.current_period_end is null and v_existing.subscription_status in ('active', 'trialing'))
      );
    v_existing_lifetime := v_existing.plan = 'pro'
      and v_existing.gift_invite_id is not null
      and v_existing.expires_at is null;
    v_existing_gift_active := v_existing.plan = 'pro'
      and v_existing.gift_invite_id is not null
      and v_existing.expires_at is not null
      and v_existing.expires_at > v_now;

    -- Stacking gifts: keep the later expiry; a lifetime grant stays lifetime.
    if v_existing_lifetime then
      v_expires := null;
    elsif v_existing_gift_active and v_expires is not null and v_existing.expires_at > v_expires then
      v_expires := v_existing.expires_at;
    end if;

    v_next_source := case when v_paddle_active then 'paddle' else 'gift' end;

    update public.account_entitlements
    set email = v_email,
        plan = 'pro',
        subscription_status = case when v_paddle_active then subscription_status else 'gift' end,
        monthly_analysis_limit = greatest(coalesce(monthly_analysis_limit, 0), 50),
        source = v_next_source,
        expires_at = v_expires,
        gift_invite_id = v_invite.id,
        single_session = v_invite.single_session,
        active_session_id = case when v_invite.single_session then v_session else null end,
        updated_at = v_now
    where user_id = p_user_id;
  else
    insert into public.account_entitlements (
      user_id, email, plan, pack_credits, monthly_analysis_limit,
      monthly_analysis_used, subscription_status, source, expires_at,
      gift_invite_id, single_session, active_session_id, updated_at
    ) values (
      p_user_id, v_email, 'pro', 0, 50,
      0, 'gift', 'gift', v_expires,
      v_invite.id, v_invite.single_session,
      case when v_invite.single_session then v_session else null end,
      v_now
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'redeemed', true, 'already_claimed', false,
    'plan', 'pro', 'source', v_next_source,
    'duration_days', v_invite.duration_days,
    'expires_at', v_expires, 'lifetime', v_expires is null
  );
end;
$$;

-- 4) Single active session hook for gifted Pro accounts.
--
-- The client calls this (through /api/gift/session) after a successful
-- sign-in. Only the newest session id is kept; older access tokens are then
-- rejected by tg_has_active_pro() RLS checks and by /api/capabilities.
create or replace function public.tg_register_gift_session(
  p_user_id uuid,
  p_session_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account public.account_entitlements%rowtype;
  v_now timestamptz := now();
  v_session text := nullif(btrim(coalesce(p_session_id, '')), '');
begin
  if p_user_id is null or v_session is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;
  select * into v_account
  from public.account_entitlements
  where user_id = p_user_id
  for update;
  if not found
     or v_account.plan <> 'pro'
     or v_account.gift_invite_id is null
     or (v_account.expires_at is not null and v_account.expires_at <= v_now) then
    return jsonb_build_object('ok', true, 'registered', false, 'reason', 'no_active_gift');
  end if;
  if not v_account.single_session then
    return jsonb_build_object('ok', true, 'registered', false, 'reason', 'single_session_disabled');
  end if;
  update public.account_entitlements
  set active_session_id = v_session,
      updated_at = v_now
  where user_id = p_user_id;
  return jsonb_build_object(
    'ok', true, 'registered', true,
    'previous_session_replaced', v_account.active_session_id is not null
      and v_account.active_session_id <> v_session
  );
end;
$$;

-- 5) RLS helper: gift Pro counts as active Pro while unexpired, and (when
-- single-session is on) only for the registered session. Paid Paddle access is
-- unchanged.
create or replace function public.tg_has_active_pro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select public.tg_is_platform_admin()), false)
    or exists (
      select 1
      from public.account_entitlements e
      where e.user_id = (select auth.uid())
        and e.plan = 'pro'
        and (
          (
            e.subscription_status in ('active', 'trialing', 'past_due', 'canceled')
            and (
              (e.current_period_end is not null and e.current_period_end > now())
              or (e.current_period_end is null and e.subscription_status in ('active', 'trialing'))
            )
          )
          or (
            e.gift_invite_id is not null
            and (e.expires_at is null or e.expires_at > now())
            and (
              e.single_session = false
              or e.active_session_id is null
              or e.active_session_id = coalesce((select auth.jwt()) ->> 'session_id', '')
            )
          )
        )
    );
$$;

-- 6) Gift Pro participates in the monthly analysis quota exactly like Paddle
-- Pro. Paddle and pack behaviour is unchanged.
create or replace function public.tg_consume_analysis_entitlement(target_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account public.account_entitlements%rowtype;
  next_used integer;
  next_limit integer;
  remaining_credits integer;
begin
  select * into account
  from public.account_entitlements
  where user_id = target_user
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'source', null, 'remaining', 0, 'reason', 'no_entitlement');
  end if;

  -- Active Pro: paid period state OR an unexpired gift grant.
  if account.plan = 'pro'
     and account.monthly_analysis_used < greatest(account.monthly_analysis_limit, 50)
     and (
       (
         account.gift_invite_id is not null
         and (account.expires_at is null or account.expires_at > now())
       )
       or (
         account.subscription_status in ('active', 'trialing', 'past_due', 'canceled')
         and (
           (account.current_period_end is not null and account.current_period_end > now())
           or (account.current_period_end is null and account.subscription_status in ('active', 'trialing'))
         )
       )
     )
  then
    next_limit := greatest(account.monthly_analysis_limit, 50);
    update public.account_entitlements
    set monthly_analysis_used = monthly_analysis_used + 1,
        monthly_analysis_limit = next_limit,
        updated_at = now()
    where user_id = target_user
    returning monthly_analysis_used, monthly_analysis_limit into next_used, next_limit;
    return jsonb_build_object(
      'ok', true, 'source', 'pro', 'remaining', greatest(0, next_limit - next_used),
      'limit', next_limit, 'used', next_used
    );
  end if;

  -- Purchased Pack credits are spent only after a valid analysis completes.
  if account.pack_credits > 0 then
    update public.account_entitlements
    set pack_credits = pack_credits - 1, updated_at = now()
    where user_id = target_user
      and pack_credits > 0
    returning pack_credits into remaining_credits;
    if found then
      return jsonb_build_object('ok', true, 'source', 'pack', 'remaining', remaining_credits);
    end if;
  end if;

  return jsonb_build_object('ok', false, 'source', null, 'remaining', 0, 'reason', 'quota_exhausted');
end;
$$;

-- 7) Permissions: gift data and mutations are service-role only.
revoke all on function public.tg_redeem_gift_invite(text, uuid, text) from public, anon, authenticated;
grant execute on function public.tg_redeem_gift_invite(text, uuid, text) to service_role;
revoke all on function public.tg_register_gift_session(uuid, text) from public, anon, authenticated;
grant execute on function public.tg_register_gift_session(uuid, text) to service_role;
revoke all on function public.tg_has_active_pro() from public, anon;
grant execute on function public.tg_has_active_pro() to authenticated;
revoke all on function public.tg_consume_analysis_entitlement(uuid) from public, anon, authenticated;
grant execute on function public.tg_consume_analysis_entitlement(uuid) to service_role;

grant select, update on table public.account_entitlements to service_role;

notify pgrst, 'reload schema';
