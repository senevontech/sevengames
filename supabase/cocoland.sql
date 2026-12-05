-- ============================================================
-- CocoLand progress on Senevon accounts
-- Run in: Supabase Dashboard → SQL Editor. Safe to re-run.
--
-- CocoLand (cocoland.onrender.com) signs players in with their Senevon account
-- (game_signin.sql) and keeps their progress here:
--   cocoland_profiles  one row per player: XP / level, stats, best times, medals, codex,
--                      weekly challenges and chosen weapon, as JSON the game reads and writes
--   cocoland_daily     the Daily Lake leaderboard: each player's best time for each day
-- ============================================================

-- ---------- Profiles ----------
create table if not exists public.cocoland_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.cocoland_profiles enable row level security;

-- Each player reads and writes only their own row.
drop policy if exists "cocoland_profiles own read" on public.cocoland_profiles;
create policy "cocoland_profiles own read" on public.cocoland_profiles
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "cocoland_profiles own insert" on public.cocoland_profiles;
create policy "cocoland_profiles own insert" on public.cocoland_profiles
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "cocoland_profiles own update" on public.cocoland_profiles;
create policy "cocoland_profiles own update" on public.cocoland_profiles
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Keep rows a sensible size (the game's profile is a few KB).
alter table public.cocoland_profiles drop constraint if exists cocoland_profiles_size;
alter table public.cocoland_profiles add constraint cocoland_profiles_size check (pg_column_size(data) < 64000);

-- ---------- Daily Lake ----------
create table if not exists public.cocoland_daily (
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  time_ms integer not null check (time_ms > 0),
  relics smallint not null default 0,
  bounty integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (day, user_id)
);

create index if not exists cocoland_daily_board on public.cocoland_daily (day, time_ms);

alter table public.cocoland_daily enable row level security;

-- The leaderboard is public; scores only arrive through cocoland_submit_daily().
drop policy if exists "cocoland_daily read" on public.cocoland_daily;
create policy "cocoland_daily read" on public.cocoland_daily
  for select to anon, authenticated using (true);

-- Post (or improve) today's time. Keeps the faster of the old and new time. Rejects days other
-- than yesterday / today / tomorrow (time zones) and times faster than a crossing can be run.
create or replace function public.cocoland_submit_daily(
  p_day date,
  p_time_ms integer,
  p_relics integer,
  p_bounty integer,
  p_name text
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  if p_day < current_date - 1 or p_day > current_date + 1 then raise exception 'bad_day'; end if;
  if p_time_ms < 25000 or p_time_ms > 3600000 then raise exception 'bad_time'; end if;
  insert into cocoland_daily (day, user_id, name, time_ms, relics, bounty)
  values (p_day, v_user, left(coalesce(nullif(trim(p_name), ''), 'Explorer'), 24), p_time_ms,
          greatest(0, least(p_relics, 5)), greatest(0, least(p_bounty, 100000)))
  on conflict (day, user_id) do update
    set time_ms = least(cocoland_daily.time_ms, excluded.time_ms),
        relics = case when excluded.time_ms < cocoland_daily.time_ms then excluded.relics else cocoland_daily.relics end,
        bounty = case when excluded.time_ms < cocoland_daily.time_ms then excluded.bounty else cocoland_daily.bounty end,
        name = excluded.name;
end;
$$;

revoke all on function public.cocoland_submit_daily(date, integer, integer, integer, text) from public, anon;
grant execute on function public.cocoland_submit_daily(date, integer, integer, integer, text) to authenticated;
