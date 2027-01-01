/**
 * The province game's board as pure rules of the interface: what a click means, how large an order is, the odds of
 * a battle and who holds a region. No DOM in here; main.ts carries out the answers.
 */

import { t } from '../i18n';

// --- amounts ------------------------------------------------------------------------

/** How many troops an order takes, as the player chose it: resolved against what is possible at that moment. */
export type Amount = 'one' | 'half' | 'all' | number;

/** A stored choice; anything odd is the default 'all'. */
export function parseAmount(raw: unknown): Amount {
  if (raw === 'one' || raw === 'half' || raw === 'all') return raw;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 1e9 ? n : 'all';
}

/** The troops the choice stands for when at most `max` can go; 0 when none can. */
export function amountOf(choice: Amount, max: number): number {
  if (max < 1) return 0;
  if (choice === 'one') return 1;
  if (choice === 'half') return Math.ceil(max / 2);
  return choice === 'all' ? max : Math.min(choice, max);
}

/** The exact number one step away from what the choice stands for now. */
export function stepAmount(choice: Amount, delta: number, max: number): number {
  if (max < 1) return typeof choice === 'number' ? Math.max(1, choice + delta) : 1;
  return Math.max(1, Math.min(max, amountOf(choice, max) + delta));
}

// --- clicks -------------------------------------------------------------------------

export type Phase = 'place' | 'attack' | 'shift';

export interface Tile {
  owner: number;
  troops: number;
  neighbors: readonly number[];
}

export interface BoardState {
  tiles: readonly Tile[];
  me: number;
  /** The selected province, or -1. */
  selected: number;
  /** The "Verschieben" action is on. */
  moving: boolean;
  /** Whole troops in reserve. */
  reserve: number;
  /** The step of the running turn; null in the real-time game. */
  phase: Phase | null;
  /** Classic game: the turn is the player's own. */
  myTurn: boolean;
  hostile: (owner: number) => boolean;
  /** Where a shift from an own province may go. */
  reachable: (from: number) => readonly number[];
  amount: Amount;
}

export type BoardOrder = { type: 'place'; province: number; amount: number } | { type: 'strike' | 'shift'; from: number; to: number; amount: number };
export type Refusal = 'turn' | 'place-first' | 'not-attacking' | 'treaty' | 'weak' | 'far';

export interface Click {
  selected: number;
  moving: boolean;
  /** A foreign province marked for a second click, or -1. */
  target: number;
  order?: BoardOrder;
  refusal?: Refusal;
}

/** In the classic game's last step the move action is on as soon as a province that can send troops is selected. */
export function movesByItself(s: BoardState, id: number): boolean {
  const t = s.tiles[id];
  return s.phase === 'shift' && s.myTurn && !!t && t.owner === s.me && t.troops > 1 && s.reachable(id).length > 0;
}

/** What a click on province `at` (-1: water or outside) does. */
export function boardClick(s: BoardState, at: number): Click {
  const t = s.tiles[at];
  if (!t) return { selected: -1, moving: false, target: -1 };
  const sel = s.tiles[s.selected];
  const from = sel?.owner === s.me ? sel : null;
  const waiting = s.phase !== null && !s.myTurn;
  if (t.owner === s.me) {
    if (s.moving && from && at !== s.selected && from.troops > 1 && !waiting && (s.phase === null || s.phase === 'shift') && s.reachable(s.selected).includes(at))
      return { selected: at, moving: false, target: -1, order: { type: 'shift', from: s.selected, to: at, amount: amountOf(s.amount, from.troops - 1) } };
    const chosen: Click = { selected: at, moving: movesByItself(s, at), target: -1 };
    const places = s.reserve > 0 && (s.phase === null || (s.myTurn && s.phase === 'place'));
    if (places && (s.phase === 'place' || (at === s.selected && !s.moving))) return { ...chosen, order: { type: 'place', province: at, amount: amountOf(s.amount, s.reserve) } };
    return chosen;
  }
  const keep: Click = { selected: s.selected, moving: s.moving && s.phase === 'shift', target: -1 };
  if (waiting) return { ...keep, refusal: 'turn' };
  if (s.phase === 'place') return { ...keep, refusal: 'place-first' };
  if (s.phase === 'shift') return { ...keep, refusal: 'not-attacking' };
  if (!s.hostile(t.owner)) return { ...keep, refusal: 'treaty' };
  if (from && from.troops > 1 && from.neighbors.includes(at))
    return { selected: s.selected, moving: false, target: -1, order: { type: 'strike', from: s.selected, to: at, amount: amountOf(s.amount, from.troops - 1) } };
  const near = t.neighbors.filter((n) => s.tiles[n].owner === s.me);
  let best = -1;
  for (const n of near) if (s.tiles[n].troops > 1 && (best < 0 || s.tiles[n].troops > s.tiles[best].troops)) best = n;
  if (best >= 0) return { selected: best, moving: false, target: at };
  return { ...keep, refusal: near.length ? 'weak' : 'far' };
}

/** After an attack: with nothing left to attack with, the selection moves along into the conquered province. */
export function afterStrike(tiles: readonly Tile[], me: number, selected: number, from: number, to: number): number {
  return selected === from && tiles[from].troops < 2 && tiles[to].owner === me ? to : selected;
}

// --- battle odds --------------------------------------------------------------------

const rounds: number[][] = [];
/** One throw of `a` (1-3) against `d` (1-2) dice, ties to the defender: the chance that the defender loses 0, 1, ... troops. */
export function roundOdds(a: number, d: number): readonly number[] {
  const key = a * 3 + d;
  if (rounds[key]) return rounds[key];
  const n = Math.min(a, d);
  const count = new Array<number>(n + 1).fill(0);
  const all = 6 ** (a + d);
  for (let code = 0; code < all; code++) {
    let rest = code;
    const roll = (k: number) => Array.from({ length: k }, () => {
      const eye = rest % 6;
      rest = Math.floor(rest / 6);
      return eye;
    }).sort((x, y) => y - x);
    const att = roll(a);
    const def = roll(d);
    let wins = 0;
    for (let i = 0; i < n; i++) if (att[i] > def[i]) wins++;
    count[wins]++;
  }
  return (rounds[key] = count.map((c) => c / all));
}

// ponytail: armies beyond this count as this many; the table is at most 1001 x 1001 numbers.
const MOST = 1000;
let size = 0;
let table = new Float64Array(0);
/** The chance that `att` attacking troops take a province held by `def`, fighting until one side is gone. */
export function strikeOdds(att: number, def: number): number {
  if (def <= 0) return 1;
  if (att <= 0) return 0;
  att = Math.min(att, MOST);
  def = Math.min(def, MOST);
  if (att >= size || def >= size) {
    size = Math.min(MOST, Math.max(att, def, 200)) + 1;
    table = new Float64Array(size * size);
    for (let a = 0; a < size; a++) {
      table[a * size] = 1;
      for (let d = 1; a > 0 && d < size; d++) {
        const odds = roundOdds(Math.min(3, a), Math.min(2, d));
        const n = odds.length - 1;
        let p = 0;
        for (let k = 0; k <= n; k++) p += odds[k] * table[(a - (n - k)) * size + d - k];
        table[a * size + d] = p;
      }
    }
  }
  return table[att * size + def];
}

/** "62 %"; never a flat 0 or 100 while both can still happen. */
export function percentText(p: number): string {
  const n = Math.round(p * 100);
  return n < 1 ? `<${t('{n} %', { n: 1 })}` : n > 99 ? `>${t('{n} %', { n: 99 })}` : t('{n} %', { n });
}

// --- regions ------------------------------------------------------------------------

export interface RegionStatus {
  /** Who holds all of it, or 0. */
  holder: number;
  /** Who has the most provinces of it (the player wins a tie), or 0 when all are free. */
  leader: number;
  count: number;
  /** One owner per province, those of one owner side by side, the largest first, free ones last. */
  squares: number[];
}

export function regionStatus(owners: readonly number[], me: number): RegionStatus {
  const held = new Map<number, number>();
  for (const o of owners) held.set(o, (held.get(o) ?? 0) + 1);
  const rank = (o: number) => (o === 0 ? -1 : held.get(o)! + (o === me ? 0.5 : 0));
  const order = [...held.keys()].sort((a, b) => rank(b) - rank(a) || a - b);
  const leader = order[0] ?? 0;
  const count = leader ? held.get(leader)! : 0;
  return { holder: count === owners.length ? leader : 0, leader, count, squares: order.flatMap((o) => new Array<number>(held.get(o)!).fill(o)) };
}
