-- OSM-Front: accounts, saved nations and maps, game statistics, leaderboard, friends, gold, achievements, quests and shop.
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

-- Coins (shown as "Gold") and the shop picture worn (null: the Google picture). Players cannot write these two, only the
-- functions below.
alter table public.profiles add column if not exists coins integer not null default 0 check (coins >= 0);
alter table public.profiles add column if not exists avatar text;
-- The self-made flags, one per slot (src/ui/flags.ts).
alter table public.profiles add column if not exists flags jsonb check (pg_column_size(flags) < 8192);
-- What was in the welcome chest (open_gift); null: it is still shut.
alter table public.profiles add column if not exists gift text;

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
-- The gold waits until the player collects it. What was earned before this column came had been paid at once: it gets
-- the day of the change, and only from then on does a new row start uncollected.
alter table public.achievements add column if not exists reward integer not null default 0;
alter table public.achievements add column if not exists claimed_at timestamptz default now();
alter table public.achievements alter column claimed_at drop default;

-- The shop (src/ui/shop.ts). Prices live here, so a client cannot choose its own. What a colour set or a flag slot
-- unlocks is up to the client; only pictures are checked here, because others see them. Doctrines were sold here once:
-- who bought one keeps it, now they come with achievements only.
create table if not exists public.shop_items (
  id text primary key,
  kind text not null default 'avatar',
  price integer not null check (price >= 0)
);
insert into public.shop_items (id, kind, price) values
  ('infantry', 'avatar', 0), ('cannon', 'avatar', 0), ('compass', 'avatar', 0), ('anchor', 'avatar', 50), ('dice', 'avatar', 50),
  ('tower', 'avatar', 100), ('cavalry', 'avatar', 100), ('tank', 'avatar', 150), ('ship', 'avatar', 150), ('viking', 'avatar', 250),
  ('roman', 'avatar', 250), ('skull', 'avatar', 300), ('pyramid', 'avatar', 300), ('rocket', 'avatar', 400), ('globe', 'avatar', 500),
  ('bismarck', 'avatar', 200), ('lincoln', 'avatar', 250), ('victoria', 'avatar', 300), ('genghis', 'avatar', 350), ('stalin', 'avatar', 350),
  ('churchill', 'avatar', 400), ('hitler', 'avatar', 400), ('caesar', 'avatar', 450), ('cleopatra', 'avatar', 500), ('napoleon', 'avatar', 600),
  ('crown', 'avatar', 800), ('trophy', 'avatar', 1200), ('mushroom', 'avatar', 2000),
  ('colors-earth', 'colors', 150), ('colors-pastel', 'colors', 200), ('colors-metal', 'colors', 250), ('colors-neon', 'colors', 300),
  ('colors-free', 'colors', 600),
  ('flag-slot-4', 'slot', 100), ('flag-slot-5', 'slot', 150), ('flag-slot-6', 'slot', 200), ('flag-slot-7', 'slot', 300), ('flag-slot-8', 'slot', 400)
on conflict (id) do update set kind = excluded.kind, price = excluded.price;
-- Not for sale: these come with an achievement.
alter table public.shop_items add column if not exists achievement text;
update public.shop_items i set achievement = (
  select k.achievement from (values ('trophy', 'board-10'), ('mushroom', 'conquered-250'), ('crown', 'wins-50')) k (id, achievement) where k.id = i.id);

create table if not exists public.purchases (
  player uuid not null references public.profiles on delete cascade,
  item text not null references public.shop_items,
  bought_at timestamptz not null default now(),
  primary key (player, item)
);

-- Quests: three of the day and three of the week, the same for everybody. Their sentences are in src/ui/quests.ts, how
-- far a player has got is counted by quest_progress below.
create table if not exists public.quests (
  id text primary key,
  period text not null check (period in ('day', 'week')),
  goal integer not null check (goal > 0),
  reward integer not null check (reward > 0)
);
insert into public.quests (id, period, goal, reward) values
  ('d-games', 'day', 2, 30), ('d-win', 'day', 1, 40), ('d-main', 'day', 1, 20), ('d-board', 'day', 1, 20), ('d-conquer', 'day', 5, 40),
  ('d-share', 'day', 25, 30), ('d-minutes', 'day', 20, 30), ('d-landing', 'day', 1, 30), ('d-online', 'day', 1, 40), ('d-turns', 'day', 1, 30),
  ('w-games', 'week', 10, 150), ('w-wins', 'week', 5, 200), ('w-conquer', 'week', 40, 200), ('w-maps', 'week', 4, 150),
  ('w-minutes', 'week', 120, 150), ('w-hard', 'week', 1, 200), ('w-both', 'week', 2, 200), ('w-historic', 'week', 2, 200)
on conflict (id) do update set period = excluded.period, goal = excluded.goal, reward = excluded.reward;

-- A quest that is done, once per day or week (`starts`). Its gold waits to be collected, also after the day is over;
-- `claimed_at` came later, as with the achievements.
create table if not exists public.quest_rewards (
  player uuid not null references public.profiles on delete cascade,
  quest text not null references public.quests,
  starts date not null,
  primary key (player, quest, starts)
);
alter table public.quest_rewards add column if not exists claimed_at timestamptz default now();
alter table public.quest_rewards alter column claimed_at drop default;
-- What a player picked as the reward of the week: 'gold' or a shop item.
create table if not exists public.weekly_rewards (
  player uuid not null references public.profiles on delete cascade,
  week date not null,
  choice text not null,
  primary key (player, week)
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
-- Read and written by the functions below only.
alter table public.quests enable row level security;
alter table public.quest_rewards enable row level security;
alter table public.weekly_rewards enable row level security;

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
revoke all on public.quests, public.quest_rewards, public.weekly_rewards from anon, authenticated;
revoke update on public.friends from anon, authenticated;
grant select on public.profiles, public.games, public.leaderboard, public.achievements, public.shop_items to anon, authenticated;
grant select on public.purchases to authenticated;
-- Not coins, avatar and gift (nor friend_code): a player could give himself anything.
grant update (display_name, nation, settings, flags, room, seen_at, updated_at) on public.profiles to authenticated;
grant select, insert, update, delete on public.maps, public.invites to authenticated;
-- Accepting is the only change of a friendship; who asked whom stays as it was.
grant select, insert, delete on public.friends to authenticated;
grant update (accepted) on public.friends to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- --- gold, achievements, quests, shop ---------------------------------------
-- Games run on the players' machines: the server cannot verify a result. It checks the ranges, pays for one game in
-- 45 seconds and at most 1000 coins of games a day, and each achievement once. That limits the damage, no more.

-- Gives a player every achievement the tables show he has reached; returns the new ones. Not callable by clients.
create or replace function public.award(p_player uuid) returns json
language plpgsql set search_path = '' as $$
declare
  v_ids json;
begin
  with s as (
    select
      count(*) as games,
      count(*) filter (where g.won) as wins,
      count(*) filter (where g.won and g.difficulty in ('hard', 'impossible')) as hard_wins,
      count(*) filter (where g.won and g.difficulty = 'impossible') as impossible_wins,
      max(g.peak_share) filter (where g.mode = 'main') as peak,
      count(*) filter (where g.won and g.mode = 'main' and g.seconds < 600 and g.difficulty <> 'easy') as fast_wins,
      count(*) filter (where g.won and g.mode = 'main') as main_wins,
      sum(g.conquered) filter (where g.mode = 'main') as main_conquered,
      count(*) filter (where g.won and g.mode = 'provinces' and g.difficulty in ('hard', 'impossible')) as board_hard,
      count(*) filter (where g.multiplayer and g.mode = 'provinces') as board_online,
      count(distinct g.map) filter (where g.won and g.mode = 'provinces') as board_maps,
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
      ('board-hard', 100, s.board_hard >= 1),
      ('board-online', 50, s.board_online >= 1),
      ('board-maps-5', 150, s.board_maps >= 5),
      ('main-wins-10', 150, s.main_wins >= 10),
      ('main-conquered-100', 150, s.main_conquered >= 100),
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
    insert into public.achievements (player, id, reward) select p_player, l.id, l.reward from list l where l.reached
    on conflict do nothing returning id
  )
  select coalesce(json_agg(id), '[]') into v_ids from fresh;
  return v_ids;
end $$;

-- The quests of this day and week and how far a player has got. Days and weeks (from Monday) turn at midnight UTC.
create or replace function public.quest_progress(p_player uuid)
returns table (id text, period text, goal integer, reward integer, progress integer, starts date, ends timestamptz)
language sql stable set search_path = '' as $$
  with span (period, starts, ends) as (
    select u.period, date_trunc(u.period, now() at time zone 'utc')::date,
      (date_trunc(u.period, now() at time zone 'utc') + ('1 ' || u.period)::interval) at time zone 'utc'
    from (values ('day'), ('week')) u (period)
  ), pick as (
    -- Shuffled by the date: the same for everybody, new ones every day and week.
    select q.*, s.starts, s.ends, row_number() over (partition by q.period order by md5(q.id || s.starts::text)) as place
    from public.quests q join span s using (period)
  ), done as (
    select s.period,
      count(g.id) as games,
      count(g.id) filter (where g.won) as wins,
      count(g.id) filter (where g.mode = 'main') as main_games,
      count(g.id) filter (where g.mode = 'provinces') as board_games,
      coalesce(sum(g.conquered), 0) as conquered,
      coalesce(max(g.peak_share), 0) as peak,
      coalesce(sum(g.seconds), 0) / 60 as minutes,
      count(g.id) filter (where 'landing' = any (g.facts)) as landings,
      count(g.id) filter (where g.multiplayer) as online,
      count(g.id) filter (where 'turns' = any (g.facts)) as turns,
      count(distinct g.map) as maps,
      count(g.id) filter (where g.won and g.difficulty in ('hard', 'impossible')) as hard_wins,
      count(distinct g.mode) filter (where g.won) as modes_won,
      count(distinct g.map) filter (where g.won and 'historic' = any (g.facts)) as historic
    from span s left join public.games g on g.player = p_player and g.seconds >= 60 and g.played_at >= s.starts::timestamp at time zone 'utc'
    group by s.period
  )
  select p.id, p.period, p.goal, p.reward, least(p.goal, floor(case p.id
      when 'd-games' then d.games when 'w-games' then d.games
      when 'd-win' then d.wins when 'w-wins' then d.wins
      when 'd-main' then d.main_games when 'd-board' then d.board_games
      when 'd-conquer' then d.conquered when 'w-conquer' then d.conquered
      when 'd-share' then d.peak
      when 'd-minutes' then d.minutes when 'w-minutes' then d.minutes
      when 'd-landing' then d.landings when 'd-online' then d.online when 'd-turns' then d.turns
      when 'w-maps' then d.maps when 'w-hard' then d.hard_wins when 'w-both' then d.modes_won when 'w-historic' then d.historic
      else 0 end))::integer, p.starts, p.ends
  from pick p join done d using (period) where p.place <= 3
  order by p.period, p.place
$$;

-- Notes every quest that is done now and was not before; returns them. Not callable by clients.
create or replace function public.award_quests(p_player uuid) returns json
language plpgsql set search_path = '' as $$
declare
  v_ids json;
begin
  with fresh as (
    insert into public.quest_rewards (player, quest, starts)
    select p_player, q.id, q.starts from public.quest_progress(p_player) q where q.progress >= q.goal
    on conflict do nothing returning quest
  )
  select coalesce(json_agg(quest), '[]') into v_ids from fresh;
  return v_ids;
end $$;

-- Collects the gold of one achievement or quest, or of all that wait (null). Collecting twice brings nothing.
create or replace function public.collect(p_id text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_gold integer;
begin
  perform 1 from public.profiles p where p.id = me for update;
  if not found then raise exception 'not_signed_in'; end if;
  with a as (
    update public.achievements x set claimed_at = now()
    where x.player = me and x.claimed_at is null and (p_id is null or x.id = p_id) returning x.reward
  ), q as (
    update public.quest_rewards x set claimed_at = now() from public.quests d
    where d.id = x.quest and x.player = me and x.claimed_at is null and (p_id is null or x.quest = p_id) returning d.reward
  )
  select coalesce(sum(w.reward), 0) into v_gold from (select reward from a union all select reward from q) w;
  update public.profiles set coins = coins + v_gold where id = me;
  return json_build_object('gold', v_gold, 'total', (select p.coins from public.profiles p where p.id = me));
end $$;

-- The welcome chest, once per account: something from the shop the player does not have. The dearer, the rarer.
create or replace function public.open_gift() returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_gift text;
begin
  select p.gift into v_gift from public.profiles p where p.id = me for update;
  if not found then raise exception 'not_signed_in'; end if;
  if v_gift is not null then raise exception 'opened'; end if;
  -- A weighted draw: each item waits a random time, on average as long as the root of its price; the first one wins.
  select i.id into v_gift from public.shop_items i
  where i.price > 0 and i.achievement is null and i.kind <> 'doctrine' and i.id <> 'hitler' -- nobody is handed this one unasked
    and not exists (select 1 from public.purchases b where b.player = me and b.item = i.id)
  order by -ln(1 - random()) * sqrt(i.price) limit 1;
  if v_gift is null then
    v_gift := 'gold';
    update public.profiles set coins = coins + 500 where id = me;
  else
    insert into public.purchases (player, item) values (me, v_gift);
  end if;
  update public.profiles set gift = v_gift where id = me;
  return json_build_object('item', v_gift, 'total', (select p.coins from public.profiles p where p.id = me));
end $$;

-- The two shop items a player can pick this week (besides the gold): not owned yet, of a middling price, other ones
-- every week. Not callable by clients.
create or replace function public.weekly_items(p_player uuid) returns setof text
language sql stable set search_path = '' as $$
  select i.id from public.shop_items i
  where i.kind in ('avatar', 'colors') and i.price between 100 and 400 and i.achievement is null and i.id <> 'hitler'
    and not exists (select 1 from public.purchases b where b.player = p_player and b.item = i.id)
  order by md5(i.id || p_player::text || date_trunc('week', now() at time zone 'utc')::date::text) limit 2
$$;

-- Everything the quest window shows. The reward of the week waits after 5 games of at least a minute.
create or replace function public.my_quests() returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_week date := date_trunc('week', now() at time zone 'utc')::date;
begin
  if not exists (select 1 from public.profiles p where p.id = me) then raise exception 'not_signed_in'; end if;
  return json_build_object(
    'quests', (select json_agg(json_build_object('id', q.id, 'period', q.period, 'goal', q.goal, 'reward', q.reward, 'progress', q.progress, 'ends', q.ends,
        'claimed', exists (select 1 from public.quest_rewards r where r.player = me and r.quest = q.id and r.starts = q.starts and r.claimed_at is not null)))
      from public.quest_progress(me) q),
    -- Done on an earlier day or in an earlier week, and not collected yet.
    'waiting', (select coalesce(json_agg(json_build_object('id', d.id, 'period', d.period, 'goal', d.goal, 'reward', d.reward, 'starts', r.starts) order by r.starts desc, d.id), '[]'::json)
      from public.quest_rewards r join public.quests d on d.id = r.quest
      where r.player = me and r.claimed_at is null and r.starts <> date_trunc(d.period, now() at time zone 'utc')::date),
    'games', (select count(*) from public.games g where g.player = me and g.seconds >= 60 and g.played_at >= v_week::timestamp at time zone 'utc'),
    'needed', 5, 'gold', 200,
    'items', (select coalesce(json_agg(i), '[]'::json) from public.weekly_items(me) i),
    'choice', (select w.choice from public.weekly_rewards w where w.player = me and w.week = v_week));
end $$;

-- Takes the reward of the week: 'gold' or one of the two items. Returns the balance.
create or replace function public.choose_weekly(p_choice text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_week date := date_trunc('week', now() at time zone 'utc')::date;
begin
  perform 1 from public.profiles p where p.id = me for update;
  if not found then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.weekly_rewards w where w.player = me and w.week = v_week) then raise exception 'chosen'; end if;
  if (select count(*) from public.games g where g.player = me and g.seconds >= 60 and g.played_at >= v_week::timestamp at time zone 'utc') < 5 then
    raise exception 'too_few_games';
  end if;
  if p_choice = 'gold' then
    update public.profiles set coins = coins + 200 where id = me;
  elsif p_choice in (select public.weekly_items(me)) then
    insert into public.purchases (player, item) values (me, p_choice);
  else
    raise exception 'unknown_item';
  end if;
  insert into public.weekly_rewards (player, week, choice) values (me, v_week, p_choice);
  return (select p.coins from public.profiles p where p.id = me);
end $$;

-- Achievements and quests together, as finish_game and claim_achievements report them. Not callable by clients.
create or replace function public.award_all(p_player uuid, p_coins integer) returns json
language plpgsql set search_path = '' as $$
declare
  v_award json := public.award(p_player);
  v_quests json := public.award_quests(p_player);
begin
  -- `bonus` was the gold of both when it was still paid at once; a page from before adds it up.
  return json_build_object('coins', p_coins, 'bonus', 0, 'achievements', v_award, 'quests', v_quests,
    'total', (select p.coins from public.profiles p where p.id = p_player));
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
  return public.award_all(me, v_coins);
end $$;

-- Achievements and quests that need no new game: games from before, a new friend.
create or replace function public.claim_achievements() returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  perform 1 from public.profiles where id = me for update;
  if not found then raise exception 'not_signed_in'; end if;
  return public.award_all(me, 0);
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
  select i.price into v_price from public.shop_items i where i.id = p_item and i.achievement is null and i.kind <> 'doctrine';
  if not found then raise exception 'unknown_item'; end if;
  if v_price = 0 or exists (select 1 from public.purchases b where b.player = me and b.item = p_item) then raise exception 'owned'; end if;
  if v_coins < v_price then raise exception 'too_poor'; end if;
  insert into public.purchases (player, item) values (me, p_item);
  update public.profiles set coins = coins - v_price where id = me;
  return v_coins - v_price;
end $$;

-- Wears a picture that is free, bought or earned; null goes back to the Google picture.
create or replace function public.wear_avatar(p_item text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_item is not null and not exists (
    select 1 from public.shop_items i where i.id = p_item and i.kind = 'avatar'
      and (i.price = 0 or exists (select 1 from public.purchases b where b.player = me and b.item = i.id)
        or exists (select 1 from public.achievements a where a.player = me and a.id = i.achievement))
  ) then
    raise exception 'not_owned';
  end if;
  update public.profiles set avatar = p_item where id = me;
end $$;

revoke execute on function public.award(uuid), public.finish_game(text, text, boolean, boolean, integer, real, integer, text, integer, text[]),
  public.claim_achievements(), public.buy_item(text), public.wear_avatar(text), public.quest_progress(uuid), public.award_quests(uuid),
  public.weekly_items(uuid), public.award_all(uuid, integer), public.my_quests(), public.choose_weekly(text),
  public.collect(text), public.open_gift() from public, anon, authenticated;
grant execute on function public.finish_game(text, text, boolean, boolean, integer, real, integer, text, integer, text[]),
  public.claim_achievements(), public.buy_item(text), public.wear_avatar(text), public.my_quests(), public.choose_weekly(text),
  public.collect(text), public.open_gift() to authenticated;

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
