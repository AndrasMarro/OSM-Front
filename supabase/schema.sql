-- OSM-Front: accounts, saved nations and maps, game statistics, leaderboard and friends.
-- Paste into the Supabase SQL editor and run once. Safe to run again (it only adds what is missing).

-- One profile per account, created at the first Google sign-in.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default 'Spieler' check (char_length(display_name) <= 40),
  avatar_url text,
  -- Short code that friends type in to find each other.
  friend_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  -- The nation from the editor and small settings (difficulty, last map, volume).
  nation jsonb,
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) < 4096),
  -- The multiplayer room the player is in, so friends can join; seen_at says how fresh that is.
  room text check (room ~ '^[A-Za-z0-9_-]{3,40}$'),
  seen_at timestamptz,
  updated_at timestamptz not null default now(),
  check (nation is null or pg_column_size(nation) < 4096)
);

-- Custom maps made or imported by a player. Large terrain masks are kept out by the size check.
create table if not exists public.maps (
  owner uuid not null references public.profiles on delete cascade default auth.uid(),
  id text not null check (char_length(id) <= 80),
  name text not null check (char_length(name) <= 80),
  pack jsonb not null check (pg_column_size(pack) < 2000000),
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);

-- One row per finished game.
create table if not exists public.games (
  id bigint generated always as identity primary key,
  player uuid not null references public.profiles on delete cascade default auth.uid(),
  map text not null check (char_length(map) <= 80),
  difficulty text not null check (difficulty in ('easy', 'normal', 'hard', 'impossible')),
  won boolean not null,
  multiplayer boolean not null default false,
  seconds integer not null check (seconds >= 0),
  peak_share real not null check (peak_share between 0 and 100),
  rank integer check (rank > 0),
  played_at timestamptz not null default now()
);
create index if not exists games_player on public.games (player);

-- Friendship: `requester` asked, `addressee` accepts by setting accepted = true.
create table if not exists public.friends (
  requester uuid not null references public.profiles on delete cascade default auth.uid(),
  addressee uuid not null references public.profiles on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

-- Leaderboard: wins weigh by difficulty; only players with at least one game appear.
create or replace view public.leaderboard with (security_invoker = on) as
select p.id, p.display_name, p.avatar_url, p.nation,
  count(*)::int as games,
  count(*) filter (where g.won)::int as wins,
  max(g.peak_share) as best_share,
  sum(case when g.won then case g.difficulty when 'easy' then 1 when 'normal' then 2 when 'hard' then 3 else 5 end else 0 end)::int as points
from public.games g join public.profiles p on p.id = g.player
group by p.id;

alter table public.profiles enable row level security;
alter table public.maps enable row level security;
alter table public.games enable row level security;
alter table public.friends enable row level security;

-- Profiles and games are public (names and results on the leaderboard); only the owner writes.
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select using (true);
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "own maps" on public.maps;
create policy "own maps" on public.maps for all using (auth.uid() = owner) with check (auth.uid() = owner);

drop policy if exists "games readable" on public.games;
create policy "games readable" on public.games for select using (true);
drop policy if exists "own games" on public.games;
create policy "own games" on public.games for insert with check (auth.uid() = player);

drop policy if exists "see own friendships" on public.friends;
create policy "see own friendships" on public.friends for select using (auth.uid() in (requester, addressee));
drop policy if exists "ask" on public.friends;
create policy "ask" on public.friends for insert with check (auth.uid() = requester and not accepted);
drop policy if exists "accept" on public.friends;
create policy "accept" on public.friends for update using (auth.uid() = addressee) with check (auth.uid() = addressee);
drop policy if exists "end" on public.friends;
create policy "end" on public.friends for delete using (auth.uid() in (requester, addressee));

-- Table privileges. Newer Supabase projects no longer grant these by default; without them every request fails with
-- "permission denied for table ...". What a row may be read or changed is still decided by the policies above.
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.games, public.leaderboard to anon, authenticated;
grant update on public.profiles to authenticated;
grant insert on public.games to authenticated;
grant select, insert, update, delete on public.maps, public.friends to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- A profile for every new account, named after the Google account.
create or replace function public.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Spieler'), 40),
    new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.new_profile();

-- Accounts created before this script ran get their profile now.
insert into public.profiles (id, display_name, avatar_url)
select id, left(coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', 'Spieler'), 40), raw_user_meta_data->>'avatar_url'
from auth.users on conflict (id) do nothing;
