import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Difficulty } from '../core/game';
import type { MapPackDefinition } from '../core/maps/types';
import type { NationProfile } from '../core/nation';

/**
 * The player's account: Google sign-in through Supabase, and what is kept with it - nation, settings,
 * own maps, finished games, friends. Everything here is optional: without the build variables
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
}
export interface Settings {
  difficulty?: Difficulty;
  map?: string;
  volume?: number;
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
}
export interface Standing {
  id: string;
  display_name: string;
  avatar_url: string | null;
  games: number;
  wins: number;
  best_share: number;
  points: number;
}
export interface Friend {
  profile: Pick<Profile, 'id' | 'display_name' | 'avatar_url' | 'friend_code' | 'room' | 'seen_at'>;
  accepted: boolean;
  /** True if the other one asked and waits for this player's answer. */
  incoming: boolean;
}

/** A room a friend was seen in counts this long. */
const ROOM_FRESH_MS = 3 * 60_000;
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

/** Connects to Supabase (loaded only when configured) and reports the signed-in profile, now and on every change. */
export async function initAccount(onChange: (profile: Profile | null) => void): Promise<void> {
  listener = onChange;
  if (!accountsEnabled) return;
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
}

/**
 * Where Google sends the player back: this page without its `#room=…`, because Supabase only accepts
 * addresses on its allow list (Authentication → URL Configuration → Redirect URLs) and falls back to its
 * Site URL otherwise. The room waits in sessionStorage and is put back after the return.
 */
export const returnUrl = () => location.origin + location.pathname;
const RETURN_HASH = 'osm-front:return-hash';

export async function signIn(): Promise<void> {
  if (location.hash) sessionStorage.setItem(RETURN_HASH, location.hash);
  await client?.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnUrl() } });
}

export async function signOut(): Promise<void> {
  await client?.auth.signOut();
}

/** Writes part of the profile. Calls in quick succession are merged into one write. */
let pending: Partial<Profile> = {};
let flushTimer = 0;
export function saveProfile(patch: Partial<Pick<Profile, 'nation' | 'settings' | 'display_name' | 'room'>>): void {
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

/** The room the player is in (null when they left), with a heartbeat so friends see it is current. */
let heartbeat = 0;
export async function announceRoom(room: string | null): Promise<void> {
  if (!client || !profile) return;
  const beat = async () => void (await client!.from('profiles').update({ room, seen_at: new Date().toISOString() }).eq('id', profile!.id));
  clearInterval(heartbeat);
  if (room) heartbeat = window.setInterval(beat, 60_000);
  await beat();
}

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

export async function recordGame(game: GameRecord): Promise<void> {
  if (!client || !profile) return;
  const { error } = await client.from('games').insert({ player: profile.id, ...game });
  if (error) console.warn('record game', error.message);
}

export async function leaderboard(limit = 20): Promise<Standing[]> {
  if (!client) return [];
  const { data } = await client.from('leaderboard').select('id,display_name,avatar_url,games,wins,best_share,points').order('points', { ascending: false }).order('best_share', { ascending: false }).limit(limit);
  return (data ?? []) as Standing[];
}

export async function myStanding(): Promise<Standing | null> {
  if (!client || !profile) return null;
  const { data } = await client.from('leaderboard').select('id,display_name,avatar_url,games,wins,best_share,points').eq('id', profile.id).maybeSingle();
  return (data as Standing | null) ?? null;
}

export async function friends(): Promise<Friend[]> {
  if (!client || !profile) return [];
  const me = profile.id;
  const { data } = await client.from('friends').select('requester,addressee,accepted');
  const rows = (data ?? []) as { requester: string; addressee: string; accepted: boolean }[];
  const others = rows.map((r) => (r.requester === me ? r.addressee : r.requester));
  if (!others.length) return [];
  const { data: people } = await client.from('profiles').select('id,display_name,avatar_url,friend_code,room,seen_at').in('id', others);
  const byId = new Map((people ?? []).map((p) => [p.id as string, p as Friend['profile']]));
  return rows.flatMap((r) => {
    const other = byId.get(r.requester === me ? r.addressee : r.requester);
    return other ? [{ profile: other, accepted: r.accepted, incoming: r.addressee === me && !r.accepted }] : [];
  });
}

/** The room a friend is playing in right now, if they were seen there lately. */
export function friendRoom(f: Friend, now = Date.now()): string | null {
  return f.accepted && f.profile.room && f.profile.seen_at && now - Date.parse(f.profile.seen_at) < ROOM_FRESH_MS ? f.profile.room : null;
}

/** Sends a friend request to the player with this code. Returns what to tell the player. */
export async function addFriend(code: string): Promise<string> {
  if (!client || !profile) return 'Bitte zuerst anmelden.';
  const clean = code.trim().toUpperCase();
  if (clean === profile.friend_code) return 'Das ist dein eigener Code.';
  const { data } = await client.from('profiles').select('id,display_name').eq('friend_code', clean).maybeSingle();
  if (!data) return `Niemand hat den Code ${clean}.`;
  // If they already asked me, adding them back accepts.
  const back = await client.from('friends').update({ accepted: true }).eq('requester', data.id).eq('addressee', profile.id).select();
  if (back.data?.length) return `${data.display_name} ist jetzt dein Freund.`;
  const { error } = await client.from('friends').insert({ requester: profile.id, addressee: data.id });
  return error ? (error.code === '23505' ? `Anfrage an ${data.display_name} läuft schon.` : 'Anfrage fehlgeschlagen.') : `Anfrage an ${data.display_name} gesendet.`;
}

export async function acceptFriend(id: string): Promise<void> {
  if (client && profile) await client.from('friends').update({ accepted: true }).eq('requester', id).eq('addressee', profile.id);
}

export async function removeFriend(id: string): Promise<void> {
  if (!client || !profile) return;
  await client.from('friends').delete().or(`and(requester.eq.${profile.id},addressee.eq.${id}),and(requester.eq.${id},addressee.eq.${profile.id})`);
}
