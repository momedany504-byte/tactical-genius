-- Per-account rolling window for authenticated tactical analysis requests.
create table if not exists public.analysis_rate_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0)
);

alter table public.analysis_rate_limits enable row level security;
revoke all on public.analysis_rate_limits from public, anon, authenticated;

create or replace function public.tg_consume_analysis_rate_limit(max_requests integer default 5, window_seconds integer default 60)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare current_count integer;
begin
  if auth.uid() is null or max_requests < 1 or window_seconds < 1 or window_seconds > 3600 then
    return false;
  end if;

  insert into public.analysis_rate_limits as limits (user_id, window_started_at, request_count)
    values (auth.uid(), now(), 1)
  on conflict (user_id) do update set
    window_started_at = case
      when limits.window_started_at <= now() - make_interval(secs => window_seconds) then now()
      else limits.window_started_at
    end,
    request_count = case
      when limits.window_started_at <= now() - make_interval(secs => window_seconds) then 1
      else limits.request_count + 1
    end
  returning request_count into current_count;

  return current_count <= max_requests;
end;
$$;

revoke all on function public.tg_consume_analysis_rate_limit(integer, integer) from public, anon;
grant execute on function public.tg_consume_analysis_rate_limit(integer, integer) to authenticated;
