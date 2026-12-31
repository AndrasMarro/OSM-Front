import { describe, expect, it } from 'vitest';
import sql from '../../supabase/schema.sql?raw';
import { friendStatus, parseFriendHash, type Friend, type GameRow } from '../net/account';
import { ACHIEVEMENTS, gameFacts, progress, totals } from './achievements';
import { SHOP_ITEMS } from './shop';

const game = (over: Partial<GameRow> = {}): GameRow => ({ map: 'Europe', difficulty: 'normal', won: false, multiplayer: false, seconds: 300, peak_share: 10, mode: 'main', conquered: 0, facts: [], ...over });

describe('achievements and shop', () => {
  it('have the ids and coins of the database', () => {
    const inSql = [...sql.matchAll(/^\s*\('([\w-]+)', (\d+), /gm)].map((m) => `${m[1]} ${m[2]}`);
    expect(inSql).toEqual(ACHIEVEMENTS.map((a) => `${a.id} ${a.coins}`));
  });
  it('have the shop ids and prices of the database', () => {
    const list = sql.slice(sql.indexOf('insert into public.shop_items'), sql.indexOf('on conflict (id) do update set price'));
    expect([...list.matchAll(/\('(\w+)', (\d+)\)/g)].map((m) => `${m[1]} ${m[2]}`)).toEqual(SHOP_ITEMS.map((i) => `${i.id} ${i.price}`));
  });
  it('adds up finished games', () => {
    const t = totals([game({ won: true, difficulty: 'hard', conquered: 2, facts: ['historic'] }), game({ won: true, facts: ['historic'] }), game({ map: 'World', multiplayer: true, conquered: 1, facts: ['mirv'] })]);
    expect(t).toMatchObject({ games: 3, wins: 2, hardWins: 1, fastWins: 2, conquered: 3, maps: 2, historic: 1, mirvs: 1, onlineGames: 1, seconds: 900 });
    expect(progress(ACHIEVEMENTS.find((a) => a.id === 'wins-10')!, t)).toEqual({ text: '2/10', part: 0.2 });
    expect(totals([]).peak).toBe(0);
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
