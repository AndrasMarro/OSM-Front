import { describe, expect, it } from 'vitest';
import sql from '../../supabase/schema.sql?raw';
import { friendStatus, parseFriendHash, type Friend, type GameRow } from '../net/account';
import { ACHIEVEMENTS, gameFacts, liveDone, progress, totals } from './achievements';
import { checkedFlags } from './flags';
import { QUESTS, questProgress } from './quests';
import { DOCTRINE_KEY, doctrineOpen, flagSlots, nextSlot, owns, SHOP_ITEMS } from './shop';

const game = (over: Partial<GameRow> = {}): GameRow => ({ map: 'Europe', difficulty: 'normal', won: false, multiplayer: false, seconds: 300, peak_share: 10, mode: 'main', conquered: 0, facts: [], ...over });

describe('achievements and shop', () => {
  it('have the ids and coins of the database', () => {
    const inSql = [...sql.matchAll(/^\s*\('([\w-]+)', (\d+), /gm)].map((m) => `${m[1]} ${m[2]}`);
    expect(inSql.sort()).toEqual(ACHIEVEMENTS.map((a) => `${a.id} ${a.coins}`).sort());
  });
  it('have the shop ids, kinds and prices of the database', () => {
    const list = sql.slice(sql.indexOf('insert into public.shop_items'), sql.indexOf('on conflict (id) do update set kind'));
    expect([...list.matchAll(/\('([\w-]+)', '(\w+)', (\d+)\)/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`)).toEqual(SHOP_ITEMS.map((i) => `${i.id} ${i.kind} ${i.price}`));
  });
  it('have the same things come with an achievement as the database', () => {
    const list = sql.slice(sql.indexOf('select k.achievement'), sql.indexOf(') k (id, achievement)'));
    const locked = SHOP_ITEMS.filter((i) => i.achievement);
    expect([...list.matchAll(/\('([\w-]+)', '([\w-]+)'\)/g)].map((m) => `${m[1]} ${m[2]}`).sort()).toEqual(locked.map((i) => `${i.id} ${i.achievement}`).sort());
    for (const i of locked) {
      expect(ACHIEVEMENTS.map((a) => a.id)).toContain(i.achievement);
      expect([owns(i.id, { items: [], achievements: [] }), owns(i.id, { items: [], achievements: [i.achievement!] }), owns(i.id, { items: [i.id], achievements: [] })]).toEqual([false, true, true]);
    }
  });
  it('tell quests and achievements apart by their ids', () => {
    for (const a of ACHIEVEMENTS) expect(Object.keys(QUESTS)).not.toContain(a.id); // collect() takes either
  });
  it('have the quests of the database', () => {
    const list = sql.slice(sql.indexOf('insert into public.quests'), sql.indexOf('on conflict (id) do update set period'));
    expect([...list.matchAll(/\('([\w-]+)', '(day|week)'/g)].map((m) => m[1]).sort()).toEqual(Object.keys(QUESTS).sort());
  });
  it('unlock doctrines and flag slots', () => {
    const own = { items: ['flag-slot-4'], achievements: [] as string[] };
    expect(doctrineOpen('industry', own)).toBe(true);
    expect(doctrineOpen('airpower', own)).toBe(false);
    expect(doctrineOpen('airpower', { ...own, achievements: [DOCTRINE_KEY.airpower] })).toBe(true);
    expect(doctrineOpen('airpower', { ...own, items: ['doctrine-airpower'] })).toBe(true);
    expect(doctrineOpen('airpower', { ...own, all: true })).toBe(true);
    expect([flagSlots({ items: [], achievements: [] }), flagSlots(own), nextSlot(own)?.id]).toEqual([3, 4, 'flag-slot-5']);
    for (const key of Object.values(DOCTRINE_KEY)) expect(ACHIEVEMENTS.map((a) => a.id)).toContain(key);
  });
  it('keep only sound flags, and no more than the shop sells', () => {
    const flag = { layout: 'triH', colors: ['#111111', '#222222', '#333333'], emblem: 'none', emblemColor: '#444444', preset: 'n-DE' };
    expect(checkedFlags(Array(12).fill(flag))).toHaveLength(8);
    expect(checkedFlags([flag])[0]).not.toHaveProperty('preset');
    expect(checkedFlags([{ layout: '<svg>', colors: 'x' }])[0].layout).not.toBe('<svg>');
    expect(checkedFlags('x')).toEqual([]);
  });
  it('adds up finished games', () => {
    const t = totals([game({ won: true, difficulty: 'hard', conquered: 2, facts: ['historic'] }), game({ won: true, facts: ['historic'] }), game({ map: 'World', multiplayer: true, conquered: 1, facts: ['mirv'] })]);
    expect(t).toMatchObject({ games: 3, wins: 2, hardWins: 1, fastWins: 2, conquered: 3, maps: 2, historic: 1, mirvs: 1, onlineGames: 1, seconds: 900 });
    expect(progress(ACHIEVEMENTS.find((a) => a.id === 'wins-10')!, t)).toEqual({ text: '2/10', part: 0.2 });
    expect(totals([]).peak).toBe(0);
  });
  it('sees what a running game completes, and nothing that takes a finished one', () => {
    const live = game({ seconds: 130, peak_share: 52, conquered: 5, facts: ['landing'] });
    expect(liveDone([], live, [])).toEqual(['landing', 'share-50']);
    expect(liveDone([game({ conquered: 20 })], live, ['landing'])).toEqual(['conquered-25', 'share-50']);
    const q = (id: string, goal: number, progress = 0) => questProgress({ id, goal, progress }, live);
    expect([q('d-conquer', 5), q('w-conquer', 40, 10), q('d-minutes', 20, 3), q('d-landing', 1), q('d-share', 25), q('d-games', 2), q('d-win', 1)]).toEqual([5, 15, 5, 1, 25, 0, 0]);
    expect(questProgress({ id: 'd-landing', goal: 1, progress: 0 }, { ...live, seconds: 59 })).toBe(0);
    expect(questProgress({ id: 'd-landing', goal: 1, progress: 1 }, null)).toBe(1);
  });
  it('names the facts of a game', () => {
    expect(gameFacts({ year: -500 }, false, ['mirv'])).toEqual(['historic', 'mirv']);
    expect(gameFacts({ terrain: { type: 'planet', planet: 'mars', seed: 1 } }, true, [])).toEqual(['planet', 'turns']);
  });
});

describe('friends', () => {
  it('reads only well-formed friend links', () => {
    expect(parseFriendHash('#friend=ab12cd')).toBe('AB12CD');
    expect(parseFriendHash('#room=abc123')).toBeNull();
    expect(parseFriendHash('#friend=<script>')).toBeNull();
  });
  it('says where a friend is', () => {
    const now = Date.parse('2027-01-01T12:00:00Z');
    const f = (ago: number, room: string | null = null) => ({ accepted: true, profile: { room, seen_at: new Date(now - ago * 60_000).toISOString() } }) as Friend;
    expect(friendStatus(f(1), now)).toBe('Online');
    expect(friendStatus(f(1, 'abc'), now)).toBe('Im Raum abc');
    expect(friendStatus(f(200, 'abc'), now)).toBe('Zuletzt vor 3 Std.');
  });
});
