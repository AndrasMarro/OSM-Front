-- OSM-Front: accounts, saved nations and maps, game statistics, leaderboard, friends, coins, achievements and shop.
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

-- Coins and the shop picture worn (null: the Google picture). Players cannot write these two, only the functions below.
alter table public.profiles add column if not exists coins integer not null default 0 check (coins >= 0);
alter table public.profiles add column if not exists avatar text;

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
-- `facts` are things that happened in the game (see finish_game), `coins` what it earned.
alter table public.games add column if not exists mode text not null default 'main' check (mode in ('main', 'provinces'));
alter table public.games add column if not exists conquered integer not null default 0;
alter table public.games add column if not exists facts text[] not null default '{}';
alter table public.games add column if not exists coins integer not null default 0;

-- Friendship: `requester` asked, `addressee` accepts by setting accepted = true.
create table if not exists public.friends (
  requester uuid not null references public.profiles on delete cascade default auth.uid(),
  addressee uuid not null references public.profiles on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

create index if not exists friends_addressee on public.friends (addressee);

-- Achievements a player has earned; their names and conditions are in src/ui/achievements.ts.
create table if not exists public.achievements (
  player uuid not null references public.profiles on delete cascade,
  id text not null,
  earned_at timestamptz not null default now(),
  primary key (player, id)
);

-- The shop: profile pictures (src/ui/shop.ts). Prices live here, so a client cannot choose its own.
create table if not exists public.shop_items (
  id text primary key,
  kind text not null default 'avatar',
  price integer not null check (price >= 0)
);
insert into public.shop_items (id, price) values
  ('infantry', 0), ('cannon', 0), ('compass', 0), ('anchor', 50), ('dice', 50), ('tower', 100), ('cavalry', 100),
  ('tank', 150), ('ship', 150), ('viking', 250), ('roman', 250), ('skull', 300), ('pyramid', 300), ('rocket', 400),
  ('globe', 500), ('crown', 800), ('trophy', 1200), ('mushroom', 2000)
on conflict (id) do update set price = excluded.price;

create table if not exists public.purchases (
  player uuid not null references public.profiles on delete cascade,
  item text not null references public.shop_items,
  bought_at timestamptz not null default now(),
  primary key (player, item)
);

-- An invitation into a room, one per pair; inviting again renews it.
create table if not exists public.invites (
  sender uuid not null references public.profiles on delete cascade default auth.uid(),
  recipient uuid not null references public.profiles on delete cascade,
  room text not null check (room ~ '^[A-Za-z0-9_-]{3,40}$'),
  created_at timestamptz not null default now(),
  primary key (sender, recipient),
  check (sender <> recipient)
);
create index if not exists invites_recipient on public.invites (recipient);
-- The server's clock stamps an invitation, also a renewed one.
create or replace function public.stamp_invite() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  return new;
end $$;
drop trigger if exists stamp_invite on public.invites;
create trigger stamp_invite before insert or update on public.invites for each row execute function public.stamp_invite();

-- Leaderboard: wins weigh by difficulty; only players with at least one game appear.
create or replace view public.leaderboard with (security_invoker = on) as
select p.id, p.display_name, p.avatar_url, p.nation,
  count(*)::int as games,
  count(*) filter (where g.won)::int as wins,
  max(g.peak_share) as best_share,
  sum(case when g.won then case g.difficulty when 'easy' then 1 when 'normal' then 2 when 'hard' then 3 else 5 end else 0 end)::int as points,
  p.avatar -- new columns of an existing view can only be appended
from public.games g join public.profiles p on p.id = g.player
group by p.id;

alter table public.profiles enable row level security;
alter table public.maps enable row level security;
alter table public.games enable row level security;
alter table public.friends enable row level security;
alter table public.achievements enable row level security;
alter table public.shop_items enable row level security;
alter table public.purchases enable row level security;
alter table public.invites enable row level security;

-- Profiles and games are public (names and results on the leaderboard); only the owner writes.
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select using (true);
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "own maps" on public.maps;
create policy "own maps" on public.maps for all using (auth.uid() = owner) with check (auth.uid() = owner);

drop policy if exists "games readable" on public.games;
create policy "games readable" on public.games for select using (true);
-- Games are written by finish_game only. (A client from before that inserts directly: its games are lost between
-- running this script and deploying the new client.)
drop policy if exists "own games" on public.games;

drop policy if exists "achievements readable" on public.achievements;
create policy "achievements readable" on public.achievements for select using (true);
drop policy if exists "shop readable" on public.shop_items;
create policy "shop readable" on public.shop_items for select using (true);
drop policy if exists "own purchases" on public.purchases;
create policy "own purchases" on public.purchases for select using (auth.uid() = player);

drop policy if exists "see own invites" on public.invites;
create policy "see own invites" on public.invites for select using (auth.uid() in (sender, recipient));
drop policy if exists "invite friends" on public.invites;
create policy "invite friends" on public.invites for insert with check (auth.uid() = sender and exists (
  select 1 from public.friends f where f.accepted
    and ((f.requester = sender and f.addressee = recipient) or (f.requester = recipient and f.addressee = sender))));
drop policy if exists "renew invite" on public.invites;
create policy "renew invite" on public.invites for update using (auth.uid() = sender) with check (auth.uid() = sender and exists (
  select 1 from public.friends f where f.accepted
    and ((f.requester = sender and f.addressee = recipient) or (f.requester = recipient and f.addressee = sender))));
drop policy if exists "end invite" on public.invites;
create policy "end invite" on public.invites for delete using (auth.uid() in (sender, recipient));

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
-- Older projects grant everything by default: take the writing back before granting what is meant.
revoke insert, update, delete on public.profiles, public.games, public.achievements, public.shop_items, public.purchases from anon, authenticated;
revoke update on public.friends from anon, authenticated;
grant select on public.profiles, public.games, public.leaderboard, public.achievements, public.shop_items to anon, authenticated;
grant select on public.purchases to authenticated;
-- Not coins and avatar (nor friend_code): a player could give himself anything.
grant update (display_name, nation, settings, room, seen_at, updated_at) on public.profiles to authenticated;
grant select, insert, update, delete on public.maps, public.invites to authenticated;
-- Accepting is the only change of a friendship; who asked whom stays as it was.
grant select, insert, delete on public.friends to authenticated;
grant update (accepted) on public.friends to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- --- coins, achievements, shop ----------------------------------------------
-- Games run on the players' machines: the server cannot verify a result. It checks the ranges, pays for one game in
-- 45 seconds and at most 1000 coins of games a day, and each achievement once. That limits the damage, no more.

-- Gives a player every achievement the tables show he has reached and pays the rewards. Not callable by clients.
create or replace function public.award(p_player uuid) returns json
language plpgsql set search_path = '' as $$
declare
  v_bonus integer;
  v_ids text[];
begin
  with s as (
    select
      count(*) as games,
      count(*) filter (where g.won) as wins,
      count(*) filter (where g.won and g.difficulty in ('hard', 'impossible')) as hard_wins,
      count(*) filter (where g.won and g.difficulty = 'impossible') as impossible_wins,
      max(g.peak_share) as peak,
      count(*) filter (where g.won and g.seconds < 600 and g.difficulty <> 'easy') as fast_wins,
      count(*) filter (where g.won and g.mode = 'provinces') as board_wins,
      count(*) filter (where g.won and g.mode = 'provinces' and 'turns' = any (g.facts)) as classic_wins,
      sum(g.conquered) as conquered,
      count(*) filter (where g.multiplayer) as online_games,
      count(*) filter (where g.multiplayer and g.won) as online_wins,
      count(distinct g.map) as maps,
      count(distinct g.map) filter (where g.won and 'historic' = any (g.facts)) as historic,
      count(*) filter (where g.won and 'planet' = any (g.facts)) as planet_wins,
      count(*) filter (where 'mirv' = any (g.facts)) as mirvs,
      count(*) filter (where 'landing' = any (g.facts)) as landings,
      sum(g.seconds) as seconds
    from public.games g where g.player = p_player
  ), list as (
    select v.id, v.reward, v.reached from s cross join lateral (values
      ('first-game', 10, s.games >= 1),
      ('first-win', 25, s.wins >= 1),
      ('wins-10', 100, s.wins >= 10),
      ('wins-50', 400, s.wins >= 50),
      ('hard-win', 75, s.hard_wins >= 1),
      ('impossible-win', 200, s.impossible_wins >= 1),
      ('share-50', 50, s.peak >= 50),
      ('share-90', 150, s.peak >= 90),
      ('fast-win', 100, s.fast_wins >= 1),
      ('board-win', 50, s.board_wins >= 1),
      ('classic-win', 75, s.classic_wins >= 1),
      ('board-10', 200, s.board_wins >= 10),
      ('conquered-25', 50, s.conquered >= 25),
      ('conquered-250', 250, s.conquered >= 250),
      ('online-game', 25, s.online_games >= 1),
      ('online-win', 75, s.online_wins >= 1),
      ('online-10', 150, s.online_games >= 10),
      ('maps-10', 100, s.maps >= 10),
      ('historic-5', 200, s.historic >= 5),
      ('planet-win', 75, s.planet_wins >= 1),
      ('mirv', 50, s.mirvs >= 1),
      ('landing', 25, s.landings >= 1),
      ('hours-10', 150, s.seconds >= 36000),
      ('friend', 25, exists (select 1 from public.friends f where f.accepted and p_player in (f.requester, f.addressee)))
    ) as v(id, reward, reached)
  ), fresh as (
    insert into public.achievements (player, id) select p_player, l.id from list l where l.reached
    on conflict do nothing returning id
  )
  select coalesce(sum(l.reward), 0), coalesce(array_agg(l.id), '{}') into v_bonus, v_ids from fresh join list l using (id);
  update public.profiles set coins = coins + v_bonus where id = p_player;
  return json_build_object('bonus', v_bonus, 'achievements', v_ids);
end $$;

-- Records a finished game and pays for it.
create or replace function public.finish_game(
  p_map text, p_difficulty text, p_won boolean, p_multiplayer boolean, p_seconds integer, p_peak_share real,
  p_rank integer, p_mode text, p_conquered integer, p_facts text[]
) returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_facts text[] := coalesce(p_facts, '{}');
  v_coins integer := 0;
  v_today integer;
  v_last timestamptz;
  v_award json;
begin
  if p_map is null or char_length(p_map) not between 1 and 80
    or p_difficulty is null or p_difficulty not in ('easy', 'normal', 'hard', 'impossible')
    or p_won is null or p_multiplayer is null
    or p_seconds is null or p_seconds not between 0 and 86400
    or p_peak_share is null or p_peak_share not between 0 and 100
    or p_rank not between 1 and 10000
    or p_mode is null or p_mode not in ('main', 'provinces')
    or p_conquered is null or p_conquered not between 0 and 500
    or cardinality(v_facts) > 5 or not v_facts <@ array['historic', 'planet', 'turns', 'mirv', 'landing']
  then
    raise exception 'invalid_game';
  end if;
  -- The lock puts two calls at the same time one after the other, so neither the balance nor the limits break.
  perform 1 from public.profiles where id = me for update;
  if not found then raise exception 'not_signed_in'; end if;
  select max(g.played_at), coalesce(sum(g.coins) filter (where g.played_at > now() - interval '24 hours'), 0)
    into v_last, v_today from public.games g where g.player = me;
  if p_seconds >= 60 and (v_last is null or v_last <= now() - interval '45 seconds') then
    v_coins := 10 + least(p_seconds / 60, 20);
    if p_won then
      v_coins := v_coins + case p_difficulty when 'easy' then 25 when 'normal' then 50 when 'hard' then 100 else 200 end
        + case when p_multiplayer then 50 else 0 end;
    end if;
    v_coins := greatest(0, least(v_coins, 1000 - v_today));
  end if;
  insert into public.games (player, map, difficulty, won, multiplayer, seconds, peak_share, rank, mode, conquered, facts, coins)
  values (me, p_map, p_difficulty, p_won, p_multiplayer, p_seconds, p_peak_share, p_rank, p_mode, p_conquered, v_facts, v_coins);
  update public.profiles set coins = coins + v_coins where id = me;
  v_award := public.award(me);
  return json_build_object('coins', v_coins, 'bonus', v_award -> 'bonus', 'achievements', v_award -> 'achievements',
    'total', (select p.coins from public.profiles p where p.id = me));
end $$;

-- Achievements that need no new game: games from before, a new friend.
create or replace function public.claim_achievements() returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_award json;
begin
  perform 1 from public.profiles where id = me for update;
  if not found then raise exception 'not_signed_in'; end if;
  v_award := public.award(me);
  return json_build_object('coins', 0, 'bonus', v_award -> 'bonus', 'achievements', v_award -> 'achievements',
    'total', (select p.coins from public.profiles p where p.id = me));
end $$;

-- Returns the new balance. The error messages are codes the client turns into sentences.
create or replace function public.buy_item(p_item text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_coins integer;
  v_price integer;
begin
  select p.coins into v_coins from public.profiles p where p.id = me for update;
  if not found then raise exception 'not_signed_in'; end if;
  select i.price into v_price from public.shop_items i where i.id = p_item;
  if not found then raise exception 'unknown_item'; end if;
  if v_price = 0 or exists (select 1 from public.purchases b where b.player = me and b.item = p_item) then raise exception 'owned'; end if;
  if v_coins < v_price then raise exception 'too_poor'; end if;
  insert into public.purchases (player, item) values (me, p_item);
  update public.profiles set coins = coins - v_price where id = me;
  return v_coins - v_price;
end $$;

-- Wears a free or bought picture; null goes back to the Google picture.
create or replace function public.wear_avatar(p_item text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_item is not null and not exists (
    select 1 from public.shop_items i where i.id = p_item and i.kind = 'avatar'
      and (i.price = 0 or exists (select 1 from public.purchases b where b.player = me and b.item = i.id))
  ) then
    raise exception 'not_owned';
  end if;
  update public.profiles set avatar = p_item where id = me;
end $$;

revoke execute on function public.award(uuid), public.finish_game(text, text, boolean, boolean, integer, real, integer, text, integer, text[]),
  public.claim_achievements(), public.buy_item(text), public.wear_avatar(text) from public, anon, authenticated;
grant execute on function public.finish_game(text, text, boolean, boolean, integer, real, integer, text, integer, text[]),
  public.claim_achievements(), public.buy_item(text), public.wear_avatar(text) to authenticated;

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
-- Replaced, not dropped: auth.users belongs to Supabase's sign-in service, and only an owner may drop its triggers.
create or replace trigger on_auth_user_created after insert on auth.users for each row execute function public.new_profile();

-- Accounts created before this script ran get their profile now.
insert into public.profiles (id, display_name, avatar_url)
select id, left(coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', 'Spieler'), 40), raw_user_meta_data->>'avatar_url'
from auth.users on conflict (id) do nothing;

-- The API learns the new tables and functions at once.
notify pgrst, 'reload schema';
