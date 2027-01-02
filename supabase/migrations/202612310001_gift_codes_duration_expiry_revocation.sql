-- Extend gift_codes (System A) with duration, expiry and revocation support.
--
-- Run this file in the Supabase SQL editor BEFORE deploying the matching app
-- build. It is additive and safe to re-run.
--
-- All gift state is service-role only. Anon/authenticated users have no
-- access to gift_codes and cannot call the redemption RPC directly.

alter table public.gift_codes add column if not exists duration_days integer check (duration_days is null or duration_days > 0);
alter table public.gift_codes add column if not exists expires_at timestamptz;
alter table public.gift_codes add column if not exists revoked_at timestamptz;

create index if not exists gift_codes_revoked_at_idx on public.gift_codes (revoked_at) where revoked_at is not null;
create index if not exists gift_codes_expires_at_idx on public.gift_codes (expires_at) where expires_at is not null;

create or replace function public.tg_redeem_gift_code(
  p_code text,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  v_row public.gift_codes%rowtype;
  v_now timestamptz := now();
begin
  if v_code = '' or p_token_hash is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  -- Atomic single-use gate. Also reject codes that are revoked or already expired.
  -- On successful redemption, compute expires_at from duration_days if set.
  update public.gift_codes
  set used_at = v_now,
      redeemed_token_hash = p_token_hash,
      expires_at = case
        when duration_days is not null then v_now + make_interval(days => duration_days)
        else expires_at
      end
  where code = v_code
    and used_at is null
    and revoked_at is null
    and (expires_at is null or expires_at > v_now)
  returning * into v_row;

  if not found then
    select * into v_row from public.gift_codes where code = v_code;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'gift_not_found');
    end if;
    if v_row.used_at is not null then
      return jsonb_build_object('ok', false, 'reason', 'gift_used');
    end if;
    if v_row.revoked_at is not null then
      return jsonb_build_object('ok', false, 'reason', 'gift_revoked');
    end if;
    if v_row.expires_at is not null and v_row.expires_at <= v_now then
      return jsonb_build_object('ok', false, 'reason', 'gift_expired');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'gift_unavailable');
  end if;

  return jsonb_build_object(
    'ok', true, 'redeemed', true,
    'code', v_row.code,
    'tier', v_row.tier,
    'label', v_row.label,
    'used_at', v_row.used_at,
    'expires_at', v_row.expires_at
  );
end;
$$;

revoke all on function public.tg_redeem_gift_code(text, text) from public, anon, authenticated;
grant execute on function public.tg_redeem_gift_code(text, text) to service_role;

notify pgrst, 'reload schema';
