import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Difficulty } from '../core/game';
import type { MapPackDefinition } from '../core/maps/types';
import type { NationProfile } from '../core/nation';
import { t } from '../i18n';

/**
 * The player's account: Google sign-in through Supabase, and what is kept with it - nation, settings,
 * own maps, finished games, gold, achievements, quests, shop, friends. Everything here is optional: without the build variables
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, or signed out, the game works as before from localStorage.
 * The tables and their access rules are in supabase/schema.sql.
 */

export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  friend_code: string;
  nation: NationProfile | null;
  settings: Settings;
  room: string | null;
  seen_at: string | null;
  /** Missing while the database still has the tables from before coins and shop (see `upgraded`). */
  coins?: number;
  /** Id of the shop picture worn; null: the Google picture. */
  avatar?: string | null;
  /** The self-made flags, unchecked. Missing while the database has no quests yet (see `hasQuests`). */
  flags?: unknown;
  /** What was in the welcome chest; null: still shut. Missing while the database pays rewards at once (see `collects`). */
  gift?: string | null;
}
export interface Settings {
  difficulty?: Difficulty;
  map?: string;
  volume?: number;
  music?: number;
  track?: string;
  supplyLines?: 'all' | 'own' | 'off';
  rules?: { startGold: number; incomePct: number; growthPct: number; disabled: string[] };
  opponents?: Record<string, { nations: number; tribes: number }>;
}
export interface GameRecord {
  map: string;
  difficulty: Difficulty;
  won: boolean;
  multiplayer: boolean;
  seconds: number;
  peak_share: number;
  rank: number | null;
  mode: 'main' | 'provinces';
  /** Nations, rulers and players beaten - not the small tribes. */
  conquered: number;
  facts: Fact[];
}
export type Fact = 'historic' | 'planet' | 'turns' | 'mirv' | 'landing';
/** A recorded game as the achievements count it. */
export type GameRow = Omit<GameRecord, 'rank'>;
/** What a game (or a claim) brought: its coins, the new balance, and what it completed. */
export interface Reward {
  coins: number;
  /** Paid for achievements and quests: only by a database from before they were collected. */
  bonus: number;
  total: number;
  achievements: string[];
  quests?: string[];
}
export interface QuestState {
  id: string;
  period: 'day' | 'week';
  goal: number;
  reward: number;
  progress: number;
  /** When new ones come. */
  ends: string;
  /** Its gold has been collected. */
  claimed?: boolean;
}
/** The running quests and the reward of the week: `games` of `needed` played, then `gold` or one of the `items`. */
export interface Quests {
  quests: QuestState[];
  games: number;
  needed: number;
  gold: number;
  items: string[];
  choice: string | null;
  /** Done on an earlier day or in an earlier week, not collected yet. */
  waiting?: (Pick<QuestState, 'id' | 'period' | 'goal' | 'reward'> & { starts: string })[];
}
/** An achievement the player has earned; without `claimed_at` its gold waits (`reward`). */
export interface Earned {
  id: string;
  earned_at: string;
  claimed_at: string | null;
  reward: number;
}
/** Somebody who wants something from the player. */
export interface Person {
  from: string;
  name: string;
  avatar_url: string | null;
  avatar?: string | null;
}
export interface Invite extends Person {
  room: string;
}
/** What waits for the player: friend requests to answer and invitations into rooms. */
export interface Social {
  requests: Person[];
  invites: Invite[];
}
export interface Standing {
  id: string;
  display_name: string;
  avatar_url: string | null;
  games: number;
  wins: number;
  best_share: number;
  points: number;
  avatar?: string | null;
}
export interface Friend {
  profile: Pick<Profile, 'id' | 'display_name' | 'avatar_url' | 'avatar' | 'friend_code' | 'room' | 'seen_at'>;
  accepted: boolean;
  /** True if the other one asked and waits for this player's answer. */
  incoming: boolean;
}

/** A friend (and the room he was seen in) counts as there this long. */
const FRESH_MS = 3 * 60_000;
/** A map larger than this stays in the browser only. */
export const MAX_MAP_BYTES = 1_500_000;

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True if this build knows a Supabase project. */
export const accountsEnabled = Boolean(url && key);

let client: SupabaseClient | null = null;
let user: User | null = null;
/** Called after sign-in, sign-out and profile loads. */
let listener: (profile: Profile | null) => void = () => {};
let profile: Profile | null = null;

export const currentProfile = () => profile;
/** True if the signed-in player's database knows coins, achievements, shop and invitations. */
export const upgraded = () => profile?.coins !== undefined;
/** True if it also knows quests, colours, doctrines and flag slots. */
export const hasQuests = () => profile?.flags !== undefined;
/** True if rewards wait there to be collected, and there is a welcome chest. */
export const collects = () => profile?.gift !== undefined;

let sessionKnown = () => {};
/** Resolves once it is known whether somebody is signed in. */
export const ready = new Promise<void>((done) => (sessionKnown = done));

/** Connects to Supabase (loaded only when configured) and reports the signed-in profile, now and on every change. */
export async function initAccount(onChange: (profile: Profile | null) => void): Promise<void> {
  listener = onChange;
  if (!accountsEnabled) return sessionKnown();
  const { createClient } = await import('@supabase/supabase-js');
  // PKCE returns with ?code=..., which leaves the #room=... of an invitation intact.
  client = createClient(url!, key!, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
  client.auth.onAuthStateChange((_event, session) => {
    const next = session?.user ?? null;
    if (next?.id === user?.id) return;
    user = next;
    void reload();
  });
  const { data } = await client.auth.getSession();
  user = data.session?.user ?? null;
  await reload();
  sessionKnown();
  // Drop the ?code= of the sign-in from the address bar and go back to the room the player was in.
  if (new URLSearchParams(location.search).has('code')) {
    const hash = sessionStorage.getItem(RETURN_HASH) ?? location.hash;
    sessionStorage.removeItem(RETURN_HASH);
    history.replaceState(null, '', location.pathname + hash);
    if (hash) dispatchEvent(new HashChangeEvent('hashchange'));
  }
}

async function reload(): Promise<void> {
  profile = null;
  if (client && user) {
    const { data, error } = await client.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (error) console.warn('profile', error.message);
    profile = (data as Profile | null) ?? null;
  }
  listener(profile);
  startSocial();
  // A game finished signed out, whose player then signed in from the end screen.
  const waiting = profile && sessionStorage.getItem(PENDING_GAME);
  if (waiting) {
    sessionStorage.removeItem(PENDING_GAME);
    await recordGame(JSON.parse(waiting) as GameRecord);
  }
}

/**
 * Where Google sends the player back: this page without its `#room=…`, because Supabase only accepts
 * addresses on its allow list (Authentication → URL Configuration → Redirect URLs) and falls back to its
 * Site URL otherwise. The room waits in sessionStorage and is put back after the return.
 */
export const returnUrl = () => location.origin + location.pathname;
const RETURN_HASH = 'osm-front:return-hash';
const PENDING_GAME = 'osm-front:pending-game';

/** `game`: a finished one to record once signed in. */
export async function signIn(game?: GameRecord): Promise<void> {
  if (game) sessionStorage.setItem(PENDING_GAME, JSON.stringify(game));
  if (location.hash) sessionStorage.setItem(RETURN_HASH, location.hash);
  await client?.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnUrl() } });
}

export async function signOut(): Promise<void> {
  await client?.auth.signOut();
}

/** Writes part of the profile. Calls in quick succession are merged into one write. */
let pending: Partial<Profile> = {};
let flushTimer = 0;
export function saveProfile(patch: Partial<Pick<Profile, 'nation' | 'settings' | 'display_name' | 'room' | 'flags'>>): void {
  if (!client || !profile) return;
  Object.assign(profile, patch);
  pending = { ...pending, ...patch };
  clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => {
    const body = { ...pending, updated_at: new Date().toISOString() };
    pending = {};
    void client!.from('profiles').update(body).eq('id', profile!.id).then(({ error }) => error && console.warn('save profile', error.message));
  }, 800);
}

/** The room the player is in (null when they left). `pollSocial` keeps it fresh, so friends see it is current. */
let myRoom: string | null = null;
export async function announceRoom(room: string | null): Promise<void> {
  myRoom = room;
  if (!client || !profile) return;
  await client.from('profiles').update({ room, seen_at: new Date().toISOString() }).eq('id', profile.id);
}

// --- friend requests, invitations, "online" --------------------------------------

const INVITE_MS = 10 * 60_000;
let social: Social = { requests: [], invites: [] };
let watcher: (s: Social) => void = () => {};
export function watchSocial(onChange: (s: Social) => void): void {
  watcher = onChange;
}
function publish(next: Social): void {
  if (JSON.stringify(next) === JSON.stringify(social)) return;
  social = next;
  watcher(next);
}

let timer = 0;
let lastBeat = 0;
let socialOf: string | null = null;
function startSocial(): void {
  if ((profile?.id ?? null) === socialOf) return;
  socialOf = profile?.id ?? null;
  clearInterval(timer);
  publish({ requests: [], invites: [] });
  if (!profile) return;
  // A room left behind by a closed tab must not look current just because this one is open.
  void announceRoom(myRoom);
  lastBeat = Date.now();
  lastLook = 0;
  timer = window.setInterval(pollSocial, 10_000);
  void pollSocial();
}

/**
 * Every 10 s: requests and invitations; every minute a sign of life. A tab in the background looks every half minute:
 * an invitation should be heard by somebody who waits in another window.
 * ponytail: polling; Supabase Realtime once so many play that this costs something.
 */
let lastLook = 0;
export async function pollSocial(): Promise<void> {
  if (!client || !profile) return;
  const hidden = document.hidden;
  // In a room the sign of life goes on in a background tab: the player is still there.
  if ((!hidden || myRoom) && Date.now() - lastBeat >= 55_000) {
    lastBeat = Date.now();
    void client.from('profiles').update({ seen_at: new Date().toISOString(), ...(myRoom && { room: myRoom }) }).eq('id', profile.id).then();
  }
  if (hidden && Date.now() - lastLook < 30_000) return;
  lastLook = Date.now();
  const me = profile.id;
  const since = new Date(Date.now() - INVITE_MS).toISOString();
  const [asked, invited] = await Promise.all([
    client.from('friends').select('requester').eq('addressee', me).eq('accepted', false).limit(20),
    upgraded() ? client.from('invites').select('sender,room').eq('recipient', me).gt('created_at', since) : { data: [], error: null },
  ]);
  // No answer is no news: what is known stays, and is not announced a second time.
  if (asked.error || invited.error) return;
  const requests = (asked.data as { requester: string }[]).map((r) => r.requester);
  const rooms = (invited.data as { sender: string; room: string }[]).filter((r) => isRoom(r.room));
  const people = new Map<string, Person>();
  if (requests.length + rooms.length) {
    const { data, error } = await client.from('profiles').select(`id,display_name,avatar_url${upgraded() ? ',avatar' : ''}`).in('id', [...requests, ...rooms.map((r) => r.sender)]);
    if (error) return;
    for (const p of data as unknown as Friend['profile'][]) people.set(p.id, { from: p.id, name: String(p.display_name), avatar_url: p.avatar_url, avatar: p.avatar });
  }
  if (profile?.id !== me) return;
  publish({
    requests: requests.flatMap((id) => people.get(id) ?? []),
    invites: rooms.flatMap((r) => (people.has(r.sender) ? [{ ...people.get(r.sender)!, room: r.room }] : [])),
  });
}

/** A room id as main.ts accepts it; what another player wrote is not to be trusted. */
export const isRoom = (room: unknown): room is string => typeof room === 'string' && /^[\w-]{3,40}$/.test(room);

export async function inviteFriend(id: string, room: string): Promise<boolean> {
  if (!client || !profile || !upgraded()) return false;
  const { error } = await client.from('invites').upsert({ sender: profile.id, recipient: id, room }, { onConflict: 'sender,recipient' });
  if (error) console.warn('invite', error.message);
  return !error;
}

/** Takes an invitation away, answered either way. */
export async function dropInvite(from: string): Promise<void> {
  publish({ ...social, invites: social.invites.filter((i) => i.from !== from) });
  if (client && profile) await client.from('invites').delete().eq('sender', from).eq('recipient', profile.id);
}

/** The friend code of a `#friend=ABC123` link. */
export function parseFriendHash(hash: string): string | null {
  const code = new URLSearchParams(hash.replace(/^#/, '')).get('friend')?.trim().toUpperCase();
  return code && /^[0-9A-Z]{6}$/.test(code) ? code : null;
}
export const friendLink = (code: string): string => `${returnUrl()}#friend=${code}`;

export async function loadMaps(): Promise<MapPackDefinition[]> {
  if (!client || !profile) return [];
  const { data } = await client.from('maps').select('pack').eq('owner', profile.id);
  return (data ?? []).map((row) => row.pack as MapPackDefinition);
}

/** Keeps a map with the account. Returns false if it is too large for that. */
export async function saveMap(pack: MapPackDefinition): Promise<boolean> {
  if (!client || !profile) return false;
  if (JSON.stringify(pack).length > MAX_MAP_BYTES) return false;
  const { error } = await client.from('maps').upsert({ owner: profile.id, id: pack.id, name: pack.name, pack, updated_at: new Date().toISOString() });
  if (error) console.warn('save map', error.message);
  return !error;
}

export async function deleteMaps(): Promise<void> {
  if (client && profile) await client.from('maps').delete().eq('owner', profile.id);
}

function setCoins(coins: number): void {
  if (!profile || profile.coins === coins) return;
  profile = { ...profile, coins };
  listener(profile);
}

/** Records a finished game. Returns what it earned, or null (signed out, old database, failed). */
export async function recordGame(game: GameRecord): Promise<Reward | null> {
  if (!client || !profile) return null;
  if (!upgraded()) {
    // The database from before: only the columns it has.
    const { mode: _, conquered: __, facts: ___, ...old } = game;
    const { error } = await client.from('games').insert({ player: profile.id, ...old });
    if (error) console.warn('record game', error.message);
    return null;
  }
  return reward('finish_game', Object.fromEntries(Object.entries(game).map(([k, v]) => [`p_${k}`, v])));
}

/** Awards what past games and friendships have earned without a new game: achievements and quests. */
export const claimAchievements = (): Promise<Reward | null> => (upgraded() ? reward('claim_achievements') : Promise.resolve(null));

async function reward(fn: string, args?: Record<string, unknown>): Promise<Reward | null> {
  if (!client || !profile) return null;
  const { data, error } = await client.rpc(fn, args);
  if (error || !data) {
    console.warn(fn, error?.message);
    return null;
  }
  const r = data as Reward;
  setCoins(r.total);
  return r;
}

/** The player's achievements, newest first. */
export async function earnedAchievements(): Promise<Earned[]> {
  if (!client || !upgraded()) return [];
  const { data, error } = await client.from('achievements').select(collects() ? 'id,earned_at,claimed_at,reward' : 'id,earned_at').eq('player', profile!.id).order('earned_at', { ascending: false });
  if (error) throw error;
  return (data as unknown as Earned[]).map((e) => (collects() ? e : { ...e, claimed_at: e.earned_at, reward: 0 }));
}

/** Collects the gold of one achievement or quest, or of all that wait. Returns how much it was; null: it failed. */
export async function collect(id?: string): Promise<number | null> {
  if (!client || !profile || !collects()) return null;
  const { data, error } = await client.rpc('collect', { p_id: id ?? null });
  if (error || !data) {
    console.warn('collect', error?.message);
    return null;
  }
  setCoins((data as { total: number }).total);
  return (data as { gold: number }).gold;
}

/** Opens the welcome chest: a shop item, or 'gold' for somebody who has everything. */
export async function openGift(): Promise<{ item: string } | { error: string }> {
  if (!client || !profile) return { error: shopError('not_signed_in') };
  const { data, error } = await client.rpc('open_gift');
  if (error || !data) return { error: shopError(error?.message ?? '') };
  const { item, total } = data as { item: string; total: number };
  profile = { ...profile, gift: item, coins: total };
  listener(profile);
  return { item };
}

/** The player's games, for the progress bars. ponytail: the server sends at most 1000, plenty for every goal. */
export async function myGames(): Promise<GameRow[]> {
  if (!client || !upgraded()) return [];
  const { data, error } = await client.from('games').select('map,difficulty,won,multiplayer,seconds,peak_share,mode,conquered,facts').eq('player', profile!.id).order('played_at', { ascending: false });
  if (error) throw error;
  return data as GameRow[];
}

export async function purchases(): Promise<string[]> {
  if (!client || !upgraded()) return [];
  const { data, error } = await client.from('purchases').select('item').eq('player', profile!.id);
  if (error) throw error;
  return data.map((row) => row.item as string);
}

export async function myQuests(): Promise<Quests | null> {
  if (!client || !hasQuests()) return null;
  const { data, error } = await client.rpc('my_quests');
  if (error) throw error;
  return data as Quests;
}

/** Takes the reward of the week: 'gold' or a shop item. Returns what went wrong, or null. */
export async function chooseWeekly(choice: string): Promise<string | null> {
  if (!client || !profile) return shopError('not_signed_in');
  const { data, error } = await client.rpc('choose_weekly', { p_choice: choice });
  if (error) return shopError(error.message);
  setCoins(data as number);
  return null;
}

const SHOP_ERRORS: Record<string, () => string> = {
  not_signed_in: () => t('Bitte zuerst anmelden.'),
  unknown_item: () => t('Das gibt es im Shop nicht.'),
  owned: () => t('Das gehört dir schon.'),
  too_poor: () => t('Dafür reicht dein Gold nicht.'),
  not_owned: () => t('Das gehört dir noch nicht.'),
  chosen: () => t('Die Belohnung dieser Woche hast du schon.'),
  opened: () => t('Deine Truhe hast du schon geöffnet.'),
  too_few_games: () => t('Dafür fehlen dir diese Woche noch Spiele.'),
};
const shopError = (message: string) => SHOP_ERRORS[message]?.() ?? t('Das hat nicht geklappt. Versuch es gleich noch einmal.');

/** Buys something from the shop. Returns what went wrong, or null. */
export async function buyItem(item: string): Promise<string | null> {
  if (!client || !profile) return shopError('not_signed_in');
  const { data, error } = await client.rpc('buy_item', { p_item: item });
  if (error) return shopError(error.message);
  setCoins(data as number);
  return null;
}

/** Wears a picture (null: the Google one). Returns what went wrong, or null. */
export async function wearAvatar(item: string | null): Promise<string | null> {
  if (!client || !profile) return shopError('not_signed_in');
  const { error } = await client.rpc('wear_avatar', { p_item: item });
  if (error) return shopError(error.message);
  profile = { ...profile, avatar: item };
  listener(profile);
  return null;
}

const standingColumns = () => `id,display_name,avatar_url,games,wins,best_share,points${upgraded() ? ',avatar' : ''}`;

export async function leaderboard(limit = 20): Promise<Standing[]> {
  if (!client) return [];
  const { data } = await client.from('leaderboard').select(standingColumns()).order('points', { ascending: false }).order('best_share', { ascending: false }).limit(limit);
  return (data ?? []) as unknown as Standing[];
}

export async function myStanding(): Promise<Standing | null> {
  if (!client || !profile) return null;
  const { data } = await client.from('leaderboard').select(standingColumns()).eq('id', profile.id).maybeSingle();
  return (data as unknown as Standing | null) ?? null;
}

/** The place of somebody with these points (ties count as the same place). */
export async function rankOf(points: number): Promise<number | null> {
  if (!client) return null;
  const { count, error } = await client.from('leaderboard').select('id', { count: 'exact', head: true }).gt('points', points);
  return error || count === null ? null : count + 1;
}

export async function friends(): Promise<Friend[]> {
  if (!client || !profile) return [];
  const me = profile.id;
  const { data } = await client.from('friends').select('requester,addressee,accepted');
  const rows = (data ?? []) as { requester: string; addressee: string; accepted: boolean }[];
  const others = rows.map((r) => (r.requester === me ? r.addressee : r.requester));
  if (!others.length) return [];
  const { data: people } = await client.from('profiles').select(`id,display_name,avatar_url,friend_code,room,seen_at${upgraded() ? ',avatar' : ''}`).in('id', others);
  const byId = new Map(((people ?? []) as unknown as Friend['profile'][]).map((p) => [p.id, p]));
  return rows.flatMap((r) => {
    const other = byId.get(r.requester === me ? r.addressee : r.requester);
    return other ? [{ profile: other, accepted: r.accepted, incoming: r.addressee === me && !r.accepted }] : [];
  });
}

/** The room a friend is playing in right now, if they were seen there lately. */
export function friendRoom(f: Friend, now = Date.now()): string | null {
  return f.accepted && isRoom(f.profile.room) && isOnline(f, now) ? f.profile.room : null;
}
export const isOnline = (f: Friend, now = Date.now()): boolean => !!f.profile.seen_at && now - Date.parse(f.profile.seen_at) < FRESH_MS;

/** "Online", "Im Raum abc" or when the friend was last here. */
export function friendStatus(f: Friend, now = Date.now()): string {
  const room = friendRoom(f, now);
  if (room) return t('Im Raum {room}', { room });
  if (isOnline(f, now)) return 'Online';
  if (!f.profile.seen_at) return 'Offline';
  const min = Math.max(1, Math.floor((now - Date.parse(f.profile.seen_at)) / 60_000));
  if (min < 60) return t('Zuletzt vor {n} Min.', { n: min });
  if (min < 1440) return t('Zuletzt vor {n} Std.', { n: Math.floor(min / 60) });
  return min < 2880 ? t('Zuletzt vor 1 Tag') : t('Zuletzt vor {n} Tagen', { n: Math.floor(min / 1440) });
}

/** Sends a friend request to the player with this code. Returns what to tell the player. */
export async function addFriend(code: string): Promise<string> {
  if (!client || !profile) return t('Bitte zuerst anmelden.');
  const clean = code.trim().toUpperCase();
  if (clean === profile.friend_code) return t('Das ist dein eigener Code.');
  const { data } = await client.from('profiles').select('id,display_name').eq('friend_code', clean).maybeSingle();
  if (!data) return t('Niemand hat den Code {code}.', { code: clean });
  // If they already asked me, adding them back accepts.
  const back = await client.from('friends').update({ accepted: true }).eq('requester', data.id).eq('addressee', profile.id).select();
  const name = String(data.display_name);
  if (back.data?.length) return t('Du und {name} seid jetzt befreundet.', { name });
  const { error } = await client.from('friends').insert({ requester: profile.id, addressee: data.id });
  if (error) return error.code === '23505' ? t('Anfrage an {name} läuft schon.', { name }) : t('Anfrage fehlgeschlagen.');
  return t('Anfrage an {name} gesendet.', { name });
}

export async function acceptFriend(id: string): Promise<void> {
  if (client && profile) await client.from('friends').update({ accepted: true }).eq('requester', id).eq('addressee', profile.id);
}

export async function removeFriend(id: string): Promise<void> {
  if (!client || !profile) return;
  await client.from('friends').delete().or(`and(requester.eq.${profile.id},addressee.eq.${id}),and(requester.eq.${id},addressee.eq.${profile.id})`);
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => void (document.hidden || pollSocial()));
