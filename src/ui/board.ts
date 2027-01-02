/**
 * The province game's board as pure rules of the interface: what a click means, how large an order is, the odds of
 * a battle and who holds a region. No DOM in here; main.ts carries out the answers.
 */

import { breakingPoint, outnumbers } from '../core/provinces';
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

// --- dragging troops ----------------------------------------------------------------

/** The reserve as the place a drag starts from. */
export const RESERVE = -2;

/** The most troops a drag from `from` can take along; 0 when there is nothing to drag. */
export function draggable(s: BoardState, from: number): number {
  if (s.phase !== null && !s.myTurn) return 0;
  if (from === RESERVE) return s.phase === null || s.phase === 'place' ? s.reserve : 0;
  const t = s.tiles[from];
  return t?.owner === s.me && s.phase !== 'place' ? Math.max(0, t.troops - 1) : 0;
}

/** What letting `n` troops go over province `at` orders; null where they cannot go. */
export function dropOrder(s: BoardState, from: number, at: number, n: number): BoardOrder | null {
  const t = s.tiles[at];
  const amount = Math.min(n, draggable(s, from));
  if (!t || at === from || amount < 1) return null;
  if (from === RESERVE) return t.owner === s.me ? { type: 'place', province: at, amount } : null;
  if (t.owner === s.me) return s.phase !== 'attack' && s.reachable(from).includes(at) ? { type: 'shift', from, to: at, amount } : null;
  return s.phase !== 'shift' && s.hostile(t.owner) && s.tiles[from].neighbors.includes(at) ? { type: 'strike', from, to: at, amount } : null;
}

/** After an attack: with nothing left to attack with, the selection moves along into the conquered province. */
export function afterStrike(tiles: readonly Tile[], me: number, selected: number, from: number, to: number): number {
  return selected === from && tiles[from].troops < 2 && tiles[to].owner === me ? to : selected;
}

// --- battle odds --------------------------------------------------------------------

const rounds: number[][] = [];
/** One throw of `a` (1-3) against `d` (1-2) dice: the chance that the defender loses 0, 1, ... troops. `ties`: equal dice go to the attacker. */
export function roundOdds(a: number, d: number, ties = false): readonly number[] {
  const key = a * 6 + d * 2 + +ties;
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
    for (let i = 0; i < n; i++) if (att[i] > def[i] || (ties && att[i] === def[i])) wins++;
    count[wins]++;
  }
  return (rounds[key] = count.map((c) => c / all));
}

/** What one attack is likely to bring: the chance that it takes the province, the men it costs and the men it kills. */
export interface Forecast {
  chance: number;
  cost: number;
  kills: number;
}
// ponytail: armies beyond this count as this many; a table is at most 334 x 1001 numbers.
const MOST = 1000;
const known = new Map<number, Forecast>();
/** One attack with `att` troops on a province held by `def`: it ends when the defenders are gone or when it breaks off. */
export function forecast(att: number, def: number): Forecast {
  if (def <= 0) return { chance: 1, cost: 0, kills: 0 };
  if (att <= 0) return { chance: 0, cost: 0, kills: 0 };
  att = Math.min(att, MOST);
  def = Math.min(def, MOST);
  const key = att * (MOST + 1) + def;
  const done = known.get(key);
  if (done) return done;
  // Row by row from the last loss the attack can bear, three numbers for every count of defenders. `rows[k]` is the row
  // with k more men lost; past the breaking point all is zero.
  let rows = [0, 1, 2].map(() => new Float64Array(3 * (def + 1)));
  for (let lost = breakingPoint(att) - 1; lost >= 0; lost--) {
    const row = new Float64Array(3 * (def + 1));
    row[0] = 1;
    rows = [row, rows[0], rows[1]];
    for (let d = 1; d <= def; d++) {
      const odds = roundOdds(Math.min(3, att - lost), Math.min(2, d), outnumbers(att - lost, d));
      const n = odds.length - 1;
      for (let k = 0; k <= n; k++) {
        const then = rows[n - k];
        const at = 3 * (d - k);
        row[3 * d] += odds[k] * then[at];
        row[3 * d + 1] += odds[k] * (then[at + 1] + n - k);
        row[3 * d + 2] += odds[k] * (then[at + 2] + k);
      }
    }
  }
  const [chance, cost, kills] = rows[0].subarray(3 * def);
  const out = { chance, cost, kills };
  if (known.size > 5000) known.clear();
  known.set(key, out);
  return out;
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
