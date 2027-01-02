import type { OrderResult } from './buildings';
import type { Faction } from './faction';
import { TICKS_PER_SECOND, type Game } from './game';
import { decodeDivision, type Division } from './maps/division';
import { mulberry32 } from './rng';
import { isLand, Terrain } from './terrain';

/**
 * 'provinces' mode: the land is cut into provinces that hold whole troop counts and change hands in dice battles.
 * The cut comes with the map (`Division`, real borders) or else from the terrain alone; the rest follows from it, so
 * every peer builds the same map.
 */

/** Seconds between two reinforcements in real time: what the rules may ask for. */
export const ROUND_SECONDS = { min: 10, max: 120, default: 30 };
/** The default real-time round in ticks. Classic mode, which has no clock of its own, counts one of its rounds as this. */
export const ROUND_TICKS = 300;
/** Troops of a nation's first province (and the limits of the rule), and what it may place in the first round. */
export const START_TROOPS = 5;
export const START_TROOPS_LIMITS = { min: 3, max: 20 };
export const START_RESERVE = 3;
/** Troops of a neutral province, from and to. */
export const GARRISONS = { weak: [1, 1], normal: [1, 3], strong: [2, 5] } as const;
export type Garrison = keyof typeof GARRISONS;
/** Provinces under this share of the mean province size are merged into their largest neighbour. */
const MIN_SHARE = 0.25;
/** An island, or a group of islands no more than SEA_LINK apart, is a province from this share of the mean size on: Madagascar, Franz Josef Land. */
const ISLAND_SHARE = 0.04;
/** Two coasts this many water cells apart (or fewer) are linked by sea; what then still is apart is joined by `joinPieces`. */
const SEA_LINK = 10;

export interface Province {
  id: number;
  /** As the division says, else a real city inside it, else "Provinz n". */
  name: string;
  cells: number[];
  /** A land cell of the province near its centre: where its number and flashes go. */
  label: number;
  region: number;
  /** Provinces one can strike or shift to: land border and sea links, ascending. */
  neighbors: number[];
  /** The part of `neighbors` that is only reachable over water. */
  sea: number[];
  /** Faction id, 0 = neutral. All cells of a province belong to its owner. */
  owner: number;
  troops: number;
}

/** A "Großregion": holding all of its provinces earns `bonus` extra reinforcements per round. */
export interface Region {
  id: number;
  name: string;
  provinces: number[];
  bonus: number;
}

export interface ProvinceMap {
  /** Province id per cell, -1 for water and out of bounds. */
  cellProvince: Int32Array;
  provinces: Province[];
  regions: Region[];
  /** The names came with the division: nobody has to look for any. */
  named?: boolean;
}

/** Classic mode: whose turn it is and how far it has got. `endsAt` is a tick, 0 without a time limit. */
export interface TurnState {
  faction: number;
  phase: 'place' | 'attack' | 'shift';
  round: number;
  endsAt: number;
}

/** What a province order can answer: also "not yours any more", in classic mode "not your turn" and "not in this phase". */
export type ProvinceResult = OrderResult | 'lost' | 'turn' | 'phase';

/** One throw of a battle: the attacker's up to three dice and the defender's up to two, highest first. */
export type Throw = [attacker: number[], defender: number[]];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const sq = (v: number) => v * v;

/** The part of a province map that follows from terrain, grid and division alone: built once, never written to. */
interface Board extends ProvinceMap {
  width: number;
  division?: Division;
}
/** By terrain array, which never changes after loading: the setup's preview and the game itself share the work. */
const boards = new WeakMap<Uint8Array, Board>();

export function buildProvinces(g: Game, division?: Division): ProvinceMap {
  let board = boards.get(g.terrain);
  if (board?.width !== g.width || board.division !== division) boards.set(g.terrain, (board = { ...buildBoard(g, division), division }));
  // Every game gets its own province and region objects; the arrays in and around them are only ever read.
  const provinces = board.provinces.map((p) => ({ ...p }));
  const regions = board.regions.map((r) => ({ ...r }));
  if (!board.named) nameThings(g, board.cellProvince, provinces, regions);
  // Neutral garrisons.
  const [least, most] = GARRISONS[g.rules.garrison];
  for (const p of provinces) p.troops = least + Math.floor(g.rng() * (most - least + 1));
  return { cellProvince: board.cellProvince, provinces, regions, named: board.named };
}

/**
 * The 4-neighbours of `c` into `out`, in the order of `Game.eachNeighbor` (ties are decided by it); returns how many.
 * For the floods, where a callback per cell costs too much.
 */
function around(c: number, w: number, n: number, out: Int32Array): number {
  const x = c % w;
  let k = 0;
  if (x > 0) out[k++] = c - 1;
  if (x < w - 1) out[k++] = c + 1;
  if (c >= w) out[k++] = c - w;
  if (c < n - w) out[k++] = c + w;
  return k;
}

function buildBoard(g: Game, division?: Division): Board {
  const { width: w, height: h, terrain } = g;
  const n = w * h;
  const land = (c: number) => isLand(terrain[c]);
  if (g.landCells === 0) return { width: w, cellProvince: new Int32Array(n).fill(-1), provinces: [], regions: [] };

  // Land masses.
  const comp = new Int32Array(n).fill(-1);
  const compSize: number[] = [];
  const queue = new Int32Array(n);
  let tail = 0;
  const nb = new Int32Array(4);
  for (let c = 0; c < n; c++) {
    if (comp[c] >= 0 || !land(c)) continue;
    const id = compSize.length;
    let head = 0;
    tail = 0;
    comp[c] = id;
    queue[tail++] = c;
    while (head < tail) {
      for (let i = 0, k = around(queue[head++], w, n, nb); i < k; i++) {
        const m = nb[i];
        if (comp[m] < 0 && land(m)) ((comp[m] = id), (queue[tail++] = m));
      }
    }
    compSize.push(tail);
  }

  // Which province every cell belongs to, as ids that may have gaps.
  const given = division ? decodeDivision(division, w, h) : null;
  const cp = given?.map((p, c) => (land(c) ? p : -1)) ?? scatter(g, comp, compSize);
  const newId: number[] = [];
  const provinces: Province[] = [];
  const seen = new Set<number>();
  for (let c = 0; c < n; c++) if (cp[c] >= 0) seen.add(cp[c]);
  for (const old of [...seen].sort((a, b) => a - b)) {
    const id = (newId[old] = provinces.length);
    const [name, region] = given ? division!.provinces[old] : [`Provinz ${id + 1}`, 0];
    provinces.push({ id, name, cells: [], label: 0, region, neighbors: [], sea: [], owner: 0, troops: 0 });
  }
  for (let c = 0; c < n; c++) if (cp[c] >= 0) provinces[(cp[c] = newId[cp[c]])].cells.push(c);

  // Borders: land first, then sea links between different land masses.
  const land2 = landBorders(g, cp, provinces.length);
  const sea = Array.from({ length: provinces.length }, () => new Set<number>());
  // A province with islets off its coast belongs to the land mass most of it lies on.
  const mass = provinces.map((p) => {
    const parts = new Map<number, number>();
    for (const c of p.cells) parts.set(comp[c], (parts.get(comp[c]) ?? 0) + 1);
    return [...parts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  });
  seaLinks(g, cp, mass, sea);
  for (const [a, b] of (given && division!.sea)?.map((link) => link.map((p) => newId[p])) ?? []) if (a !== undefined && b !== undefined && a !== b && !land2[a].has(b)) (sea[a].add(b), sea[b].add(a));
  joinPieces(g, cp, land2, sea);
  const cx: number[] = [];
  const cy: number[] = [];
  for (const p of provinces) {
    p.neighbors = [...new Set([...land2[p.id], ...sea[p.id]])].sort((a, b) => a - b);
    p.sea = [...sea[p.id]].sort((a, b) => a - b);
    let sx = 0;
    let sy = 0;
    // Its place on the board is on its main island, not in the sea between them.
    const main = p.cells.filter((c) => comp[c] === mass[p.id]);
    for (const c of main) {
      sx += c % w;
      sy += Math.floor(c / w);
    }
    cx.push(sx / main.length);
    cy.push(sy / main.length);
    let best = Infinity;
    for (const c of main) {
      const d = sq((c % w) - cx[p.id]) + sq(Math.floor(c / w) - cy[p.id]);
      if (d < best) ((best = d), (p.label = c));
    }
  }

  const names = given ? division!.regions : [];
  const region = given ? provinces.map((p) => p.region) : groupProvinces(provinces, cx, cy);
  return { width: w, cellProvince: cp, provinces, regions: buildRegions(provinces, region, names), named: !!given };
}

/**
 * Cuts the land into provinces where no borders are given. Seeds on a jittered grid (so provinces are irregular, not
 * squares), each at the land cell nearest its point; then one flood from all of them. Few, large provinces: a board of a
 * few dozen, not hundreds. `comp` is the land mass of every cell.
 */
function scatter(g: Game, comp: Int32Array, compSize: number[]): Int32Array {
  const { width: w, height: h, terrain } = g;
  const n = w * h;
  const land = (c: number) => isLand(terrain[c]);
  const queue = new Int32Array(n);
  const nb = new Int32Array(4);
  const target = clamp(Math.round(g.landCells / 3000), 16, 64);
  const step = Math.sqrt(g.landCells / target);
  const minSize = Math.max(12, Math.floor((g.landCells / target) * MIN_SHARE));
  const islandSize = Math.max(12, Math.floor((g.landCells / target) * ISLAND_SHARE));
  const jitter = mulberry32(w * 7919 + h * 104729 + g.landCells);
  const cp = new Int32Array(n).fill(-1);
  let count = 0;
  let tail = 0;
  for (let gy = step / 2; gy < h; gy += step) {
    for (let gx = step / 2; gx < w; gx += step) {
      const jx = clamp(Math.floor(gx + (jitter() - 0.5) * step * 0.8), 0, w - 1);
      const jy = clamp(Math.floor(gy + (jitter() - 0.5) * step * 0.8), 0, h - 1);
      const c = g.nearest(jy * w + jx, Math.ceil(step / 2), (x) => land(x) && cp[x] < 0 && compSize[comp[x]] >= islandSize);
      if (c >= 0) {
        cp[c] = count++;
        queue[tail++] = c;
      }
    }
  }
  const seeded = new Set<number>();
  for (let i = 0; i < tail; i++) seeded.add(comp[queue[i]]);
  for (let head = 0; head < tail; ) {
    const c = queue[head++];
    for (let i = 0, k = around(c, w, n, nb); i < k; i++) {
      const m = nb[i];
      if (cp[m] < 0 && land(m)) ((cp[m] = cp[c]), (queue[tail++] = m));
    }
  }
  // An island without a seed becomes one province of its own, if it is big enough.
  const own = new Map<number, number>();
  for (let c = 0; c < n; c++) {
    if (cp[c] >= 0 || !land(c) || seeded.has(comp[c]) || compSize[comp[c]] < islandSize) continue;
    if (!own.has(comp[c])) own.set(comp[c], count++);
    cp[c] = own.get(comp[c])!;
  }
  count = groupIslets(g, cp, comp, compSize, islandSize, count);

  // Merge small provinces into their largest land neighbour.
  const size = new Array<number>(count).fill(0);
  for (let c = 0; c < n; c++) if (cp[c] >= 0) size[cp[c]]++;
  const adj = landBorders(g, cp, count);
  const into = Array.from({ length: count }, (_, i) => i);
  const gone = new Array<boolean>(count).fill(false);
  for (;;) {
    let small = -1;
    for (let i = 0; i < count; i++) if (!gone[i] && size[i] < minSize && adj[i].size > 0 && (small < 0 || size[i] < size[small])) small = i;
    if (small < 0) break;
    let big = -1;
    for (const m of [...adj[small]].sort((a, b) => a - b)) if (big < 0 || size[m] > size[big]) big = m;
    size[big] += size[small];
    for (const m of adj[small]) {
      adj[m].delete(small);
      if (m !== big) (adj[m].add(big), adj[big].add(m));
    }
    adj[small] = new Set();
    gone[small] = true;
    into[small] = big;
  }
  const root = (i: number): number => (gone[i] ? root(into[i]) : i);
  for (let c = 0; c < n; c++) if (cp[c] >= 0) cp[c] = root(cp[c]);
  return cp;
}

/**
 * The islands too small for a province of their own: those within SEA_LINK of a province's coast belong to it, the
 * rest form archipelagos, which are a province each if they add up to enough land. What is left (the Azores) goes to
 * the nearest province, however far. Returns the new province count.
 */
function groupIslets(g: Game, cp: Int32Array, comp: Int32Array, compSize: number[], islandSize: number, count: number): number {
  const { width: w, terrain } = g;
  const n = cp.length;
  const nb = new Int32Array(4);
  const loose = (c: number) => cp[c] < 0 && isLand(terrain[c]);
  const anyLoose = () => {
    for (let c = 0; c < n; c++) if (loose(c)) return true;
    return false;
  };
  if (!anyLoose()) return count;
  /**
   * The water up to `reach` cells off the cells that carry a label (>= 0), nearest first: whose it is, and how far out.
   * Of the labelled cells only those on the water are queued: inland ones never lead anywhere.
   * With `home`, every loose mass the flood washes against is noted there under the label that got to it first.
   */
  const flood = (label: (c: number) => number, reach = SEA_LINK, home?: Map<number, number>) => {
    const lab = new Int32Array(n).fill(-1);
    const dist = new Int32Array(n);
    const queue = new Int32Array(n);
    let tail = 0;
    for (let c = 0; c < n; c++) {
      if ((lab[c] = label(c)) < 0) continue;
      let wet = false;
      for (let i = 0, k = around(c, w, n, nb); i < k; i++) wet ||= terrain[nb[i]] === Terrain.WATER;
      if (wet) queue[tail++] = c;
    }
    for (let head = 0; head < tail; head++) {
      const c = queue[head];
      for (let i = 0, k = around(c, w, n, nb); i < k; i++) {
        const m = nb[i];
        if (terrain[m] === Terrain.WATER) {
          if (lab[m] < 0 && dist[c] < reach) ((lab[m] = lab[c]), (dist[m] = dist[c] + 1), (queue[tail++] = m));
        } else if (home && loose(m) && !home.has(comp[m])) home.set(comp[m], lab[c]);
      }
    }
    return { lab, dist, queue: queue.subarray(0, tail) };
  };

  /** Loose islands go to the province whose flood washes against them first. */
  const adopt = (reach?: number) => {
    const home = new Map<number, number>();
    flood((c) => cp[c], reach, home);
    for (let c = 0; c < n; c++) if (loose(c)) cp[c] = home.get(comp[c]) ?? -1;
  };

  adopt();
  if (!anyLoose()) return count;
  const { lab, dist, queue } = flood((c) => (loose(c) ? comp[c] : -1));
  const parent = compSize.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (const c of queue) {
    for (let i = 0, k = around(c, w, n, nb); i < k; i++) {
      const m = nb[i];
      if (lab[m] >= 0 && dist[c] + dist[m] <= SEA_LINK) parent[root(lab[m])] = root(lab[c]);
    }
  }
  const area = new Array<number>(compSize.length).fill(0);
  const counted = new Uint8Array(compSize.length);
  for (let c = 0; c < n; c++) if (loose(c) && !counted[comp[c]]) ((counted[comp[c]] = 1), (area[root(comp[c])] += compSize[comp[c]]));
  const id = new Map<number, number>();
  for (let c = 0; c < n; c++) {
    if (!loose(c)) continue;
    const r = root(comp[c]);
    if (area[r] < islandSize) continue;
    if (!id.has(r)) id.set(r, count++);
    cp[c] = id.get(r)!;
  }
  if (anyLoose()) adopt(Infinity);
  return count;
}

/** Provinces that share a land border (4-neighbours), as one set per province. */
function landBorders(g: Game, cp: Int32Array, count: number): Set<number>[] {
  const adj = Array.from({ length: count }, () => new Set<number>());
  const { width: w, height: h } = g;
  const link = (a: number, b: number) => a >= 0 && b >= 0 && a !== b && (adj[a].add(b), adj[b].add(a));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = y * w + x;
    if (x < w - 1) link(cp[c], cp[c + 1]);
    if (y < h - 1) link(cp[c], cp[c + w]);
  }
  return adj;
}

/** Floods the water from every coast: two provinces on different land masses are linked where their floods meet within SEA_LINK cells. */
function seaLinks(g: Game, cp: Int32Array, mass: number[], sea: Set<number>[]): void {
  const { width: w, terrain } = g;
  const n = cp.length;
  const nb = new Int32Array(4);
  const lab = new Int32Array(n).fill(-1);
  const dist = new Uint8Array(n);
  const queue = new Int32Array(n);
  let tail = 0;
  for (let c = 0; c < n; c++) {
    if (terrain[c] !== Terrain.WATER) continue;
    for (let i = 0, k = around(c, w, n, nb); i < k; i++) {
      if (cp[nb[i]] < 0) continue;
      lab[c] = cp[nb[i]];
      dist[c] = 1;
      queue[tail++] = c;
      break;
    }
  }
  for (let head = 0; head < tail; head++) {
    const c = queue[head];
    if (dist[c] >= SEA_LINK) continue;
    for (let i = 0, k = around(c, w, n, nb); i < k; i++) {
      const m = nb[i];
      if (lab[m] < 0 && terrain[m] === Terrain.WATER) ((lab[m] = lab[c]), (dist[m] = dist[c] + 1), (queue[tail++] = m));
    }
  }
  for (let head = 0; head < tail; head++) {
    const c = queue[head];
    for (let i = 0, k = around(c, w, n, nb); i < k; i++) {
      const m = nb[i];
      const other = cp[m] >= 0 ? cp[m] : lab[m];
      const gap = cp[m] >= 0 ? dist[c] : lab[m] >= 0 ? dist[c] + dist[m] : Infinity;
      if (other < 0 || other === lab[c] || gap > SEA_LINK || mass[other] === mass[lab[c]]) continue;
      sea[lab[c]].add(other);
      sea[other].add(lab[c]);
    }
  }
}

/**
 * Links what is still apart, however far: Iceland, Spitsbergen, a remote archipelago. The whole map is flooded from all
 * provinces; where two floods meet lies a shortest way. The shortest ones that join two pieces of the board become links,
 * and each piece gets a second one of similar length if it has any, so that few islands are dead ends.
 */
function joinPieces(g: Game, cp: Int32Array, land: Set<number>[], sea: Set<number>[]): void {
  const total = sea.length;
  const parent = Array.from({ length: total }, (_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let p = 0; p < total; p++) for (const m of [...land[p], ...sea[p]]) parent[root(m)] = root(p);
  const piece = parent.map((_, i) => root(i));
  if (piece.every((p) => p === piece[0])) return;

  const lab = cp.slice();
  const dist = new Int32Array(cp.length);
  const queue = new Int32Array(cp.length);
  let tail = 0;
  for (let c = 0; c < cp.length; c++) if (cp[c] >= 0) queue[tail++] = c;
  const nb = new Int32Array(4);
  for (let head = 0; head < tail; head++) {
    const c = queue[head];
    for (let i = 0, k = around(c, g.width, cp.length, nb); i < k; i++) {
      const m = nb[i];
      if (lab[m] < 0) ((lab[m] = lab[c]), (dist[m] = dist[c] + 1), (queue[tail++] = m));
    }
  }
  const ways = new Map<number, number>();
  for (let c = 0; c < cp.length; c++) {
    for (let i = 0, k = around(c, g.width, cp.length, nb); i < k; i++) {
      const a = lab[c];
      const b = lab[nb[i]];
      if (a >= b || piece[a] === piece[b]) continue;
      const gap = dist[c] + dist[nb[i]];
      if (gap < (ways.get(a * total + b) ?? Infinity)) ways.set(a * total + b, gap);
    }
  }
  /** Links per piece, and the length of its first one. */
  const links = new Map<number, [count: number, first: number]>();
  for (const [key, gap] of [...ways].sort((x, y) => x[1] - y[1] || x[0] - y[0])) {
    const a = Math.floor(key / total);
    const b = key % total;
    const wants = (p: number) => {
      const l = links.get(piece[p]);
      return !!l && l[0] < 2 && gap <= 2 * l[1];
    };
    if (root(a) === root(b) && !wants(a) && !wants(b)) continue;
    parent[root(b)] = root(a);
    sea[a].add(b);
    sea[b].add(a);
    for (const p of [a, b]) {
      const l = links.get(piece[p]);
      if (l) l[0]++;
      else links.set(piece[p], [1, gap]);
    }
  }
}

/** Groups the provinces: farthest-point seeds on the centroids, every province to the nearest seed along the border graph. Returns the region of each. */
function groupProvinces(provinces: Province[], cx: number[], cy: number[]): number[] {
  const total = provinces.length;
  if (total === 0) return [];
  const count = Math.min(total, Math.max(2, Math.round(total / 6)));
  const seeds = [0];
  const near = provinces.map((p) => sq(cx[p.id] - cx[0]) + sq(cy[p.id] - cy[0]));
  while (seeds.length < count) {
    let far = 0;
    for (let i = 1; i < total; i++) if (near[i] > near[far]) far = i;
    seeds.push(far);
    for (let i = 0; i < total; i++) near[i] = Math.min(near[i], sq(cx[i] - cx[far]) + sq(cy[i] - cy[far]));
  }
  const region = new Array<number>(total).fill(-1);
  const queue: number[] = [];
  seeds.forEach((s, r) => ((region[s] = r), queue.push(s)));
  for (let head = 0; head < queue.length; head++) {
    for (const m of provinces[queue[head]].neighbors) if (region[m] < 0) ((region[m] = region[queue[head]]), queue.push(m));
  }
  // Provinces cut off from every seed (an island group) go to the nearest seed in the plane.
  for (let i = 0; i < total; i++) {
    if (region[i] >= 0) continue;
    let best = 0;
    for (let r = 1; r < seeds.length; r++) {
      const d = (s: number) => sq(cx[i] - cx[s]) + sq(cy[i] - cy[s]);
      if (d(seeds[r]) < d(seeds[best])) best = r;
    }
    region[i] = best;
  }
  return region;
}

/** `region`: of every province, as numbers that may have gaps; `names` by that number. */
function buildRegions(provinces: Province[], region: number[], names: string[]): Region[] {
  const regions: Region[] = [...new Set(region)].sort((a, b) => a - b).map((old, id) => ({ id, name: names[old] ?? `Region ${id + 1}`, provinces: provinces.filter((p) => region[p.id] === old).map((p) => p.id), bonus: 1 }));
  for (const r of regions) for (const p of r.provinces) provinces[p].region = r.id;
  // The more provinces it takes and the more of them lie at the border and need guarding, the more it earns.
  for (const r of regions) {
    const rim = r.provinces.filter((p) => provinces[p].neighbors.some((m) => provinces[m].region !== r.id)).length;
    r.bonus = Math.max(1, Math.floor((r.provinces.length + rim + 1) / 3));
  }
  return regions;
}

/** Province and region names from the real cities inside them. */
function nameThings(g: Game, cp: Int32Array, provinces: Province[], regions: Region[]): void {
  const { width: w } = g;
  const bestOfProvince = new Map<number, { d: number; name: string }>();
  const bestOfRegion = new Map<number, { tier: number; name: string }>();
  for (const city of g.cities) {
    const p = cp[city.cell];
    if (p === undefined || p < 0) continue;
    const l = provinces[p].label;
    const d = sq((city.cell % w) - (l % w)) + sq(Math.floor(city.cell / w) - Math.floor(l / w));
    if (!bestOfProvince.has(p) || d < bestOfProvince.get(p)!.d) bestOfProvince.set(p, { d, name: city.name });
    const r = provinces[p].region;
    if (!bestOfRegion.has(r) || city.tier < bestOfRegion.get(r)!.tier) bestOfRegion.set(r, { tier: city.tier, name: city.name });
  }
  for (const [p, b] of bestOfProvince) provinces[p].name = b.name;
  for (const [r, b] of bestOfRegion) regions[r].name = b.name;
}

// --- state ---------------------------------------------------------------

/** The province a newcomer gets: the one at `cell`, or else the nearest free one along the border graph. Null if there is none. */
export function freeProvinceNear(g: Game, cell: number, radius: number): Province | null {
  const pm = g.provinces!;
  const at = g.nearest(cell, radius, (c) => pm.cellProvince[c] >= 0);
  if (at < 0) return null;
  const seen = new Set<number>([pm.cellProvince[at]]);
  for (const id of seen) {
    const p = pm.provinces[id];
    if (p.owner === 0) return p;
    for (const m of p.neighbors) seen.add(m);
  }
  return null;
}

/** Hands a whole province (all its cells) to `to`, through the normal ownership bookkeeping. */
export function setProvinceOwner(g: Game, p: Province, to: number): void {
  const from = p.owner;
  p.owner = to;
  for (const c of p.cells) g.setOwner(c, to);
  if (from) g.buryIfGone(from);
}

/** Troops shown for a nation: its provinces plus what it still has to place. */
export function syncTroops(g: Game): void {
  const sum = new Float64Array(g.factions.length);
  for (const p of g.provinces!.provinces) sum[p.owner] += p.troops;
  for (const f of g.factions) if (f.alive) f.troops = sum[f.id] + f.reserve;
}

/** Ticks between two reinforcements in this game. */
export const roundTicks = (g: Game): number => g.rules.roundSeconds * TICKS_PER_SECOND;

export const roundTicksLeft = (g: Game): number => roundTicks(g) - (g.tick % roundTicks(g));

/** What faction `id` gets next round as things stand: max(3, a third of its provinces) plus the bonus of each region it holds whole. */
export function reinforcement(g: Game, id: number): number {
  const { provinces, regions } = g.provinces!;
  let held = 0;
  for (const p of provinces) if (p.owner === id) held++;
  let n = Math.max(3, Math.floor(held / 3));
  for (const r of regions) if (r.provinces.every((p) => provinces[p].owner === id)) n += r.bonus;
  return n;
}

/** At the end of every round the reinforcements go to the reserves. */
export function reinforce(g: Game): void {
  if (g.tick % roundTicks(g) !== 0) return;
  for (const f of g.factions) if (f.alive && f.id) f.reserve += reinforcement(g, f.id);
}

// --- turns (classic mode) ------------------------------------------------

/** The nation whose turn it is, or null outside classic mode and before the first turn. */
export const turnOf = (g: Game): Faction | null => (g.turn ? g.factions[g.turn.faction] : null);

/** Ticks left of the running turn, or null without a time limit. */
export const turnTicksLeft = (g: Game): number | null => (g.turn?.endsAt ? Math.max(0, g.turn.endsAt - g.tick) : null);

function startTurn(g: Game, f: Faction, round: number): void {
  // The first turn is played with the start reserve alone.
  if (g.hadTurn.has(f.id)) f.reserve += reinforcement(g, f.id);
  else g.hadTurn.add(f.id);
  g.turnActions = 0;
  g.turnTried.clear();
  const seconds = g.rules.turnSeconds;
  g.turn = { faction: f.id, phase: f.reserve >= 1 ? 'place' : 'attack', round, endsAt: seconds ? g.tick + seconds * TICKS_PER_SECOND : 0 };
}

/** Passes the turn to the next living nation by id; a new round starts when the order wraps. */
export function endTurn(g: Game): void {
  const { faction, round } = g.turn!;
  const alive = g.factions.filter((f) => f.alive && f.type !== 'AI_TRIBE');
  const next = alive.find((f) => f.id > faction);
  if (next) startTurn(g, next, round);
  else if (alive.length > 0) startTurn(g, alive[0], round + 1);
  else g.turn = null;
}

/** The turn clock, once per tick: opens the first turn, and passes on a fallen nation's or an expired one. */
export function stepTurns(g: Game): void {
  const t = g.turn;
  if (!t) {
    // Nothing runs until a player is there; the first one begins.
    const first = g.factions.find((f) => f.alive && f.type === 'HUMAN_NATION');
    if (first) startTurn(g, first, 1);
  } else if (!g.factions[t.faction].alive || (t.endsAt && g.tick >= t.endsAt)) endTurn(g);
}

/** Why `f` may not give this order now, or null. Always null without turns. */
function outOfTurn(g: Game, f: Faction, phase?: TurnState['phase']): 'turn' | 'phase' | null {
  if (!g.rules.turns) return null;
  if (g.turn?.faction !== f.id) return 'turn';
  return phase && g.turn.phase !== phase ? 'phase' : null;
}

/** Classic mode: on to the next phase (after the last one the turn is over), or end the turn at once. */
export function proceed(g: Game, f: Faction, end: boolean): ProvinceResult {
  if (!g.rules.turns) return 'disabled';
  const no = outOfTurn(g, f);
  if (no) return no;
  const t = g.turn!;
  if (end || t.phase === 'shift') endTurn(g);
  else t.phase = t.phase === 'place' ? 'attack' : 'shift';
  return 'ok';
}

// --- commands ------------------------------------------------------------

/** Can `f` attack land of `owner`? Free land and war or neutrality yes; allies, teammates and pact partners no. */
export function hostileTo(g: Game, f: number, owner: number): boolean {
  if (owner === 0) return true;
  const s = g.diplo.status(g, f, owner);
  return s === 'War' || s === 'Neutral';
}

export function place(g: Game, f: Faction, province: number, amount: number): ProvinceResult {
  const no = outOfTurn(g, f, 'place');
  if (no) return no;
  const p = g.provinces?.provinces[province];
  if (!p || p.owner !== f.id) return 'place';
  const n = Math.min(amount, Math.floor(f.reserve));
  if (n < 1) return 'troops';
  f.reserve -= n;
  p.troops += n;
  if (g.turn && f.reserve < 1) g.turn.phase = 'attack';
  return 'ok';
}

/** An attack breaks off once this many of `sent` have fallen: a third, one at least. The rest goes home and may try again. */
export const breakingPoint = (sent: number): number => Math.ceil(sent / 3);
/** Equal dice fall to the defender, but to an attacker who is twice as strong: nine do not lose to one. */
export const outnumbers = (att: number, def: number): boolean => att >= 2 * def;

/** One attack, throw by throw, until the defenders are gone or it breaks off: what is left of both sides. */
function dice(g: Game, sent: number, defenders: number): { att: number; def: number; rolls: Throw[] } {
  const rolls: Throw[] = [];
  const roll = (k: number) => Array.from({ length: k }, () => 1 + Math.floor(g.rng() * 6)).sort((a, b) => b - a);
  const least = sent - breakingPoint(sent);
  let att = sent;
  let def = defenders;
  while (att > least && def > 0) {
    const ties = outnumbers(att, def);
    const a = roll(Math.min(3, att));
    const d = roll(Math.min(2, def));
    rolls.push([a, d]);
    for (let i = 0; i < Math.min(a.length, d.length); i++) {
      if (a[i] > d[i] || (ties && a[i] === d[i])) def--;
      else att--;
    }
  }
  return { att, def, rolls };
}

export function strike(g: Game, f: Faction, from: number, to: number, amount: number): ProvinceResult {
  const no = outOfTurn(g, f, 'attack');
  if (no) return no;
  const pm = g.provinces?.provinces;
  const a = pm?.[from];
  const d = pm?.[to];
  if (!a) return 'place';
  // Somebody else's order came first: the province is gone, or the target is already taken and the troops follow into it.
  if (a.owner !== f.id) return 'lost';
  if (a.troops < 2) return 'troops';
  if (d?.owner === f.id && !g.turn) return shift(g, f, from, to, amount);
  if (!d || d.owner === f.id || !a.neighbors.includes(to) || !hostileTo(g, f.id, d.owner)) return 'target';
  // The board may have changed since the click: send what is there, one stays behind.
  const sent = Math.min(amount, a.troops - 1);
  const defenders = d.troops;
  const against = d.owner;
  a.troops -= sent;
  if (d.owner) g.diplo.hostile(g, f.id, d.owner);
  const { att, def, rolls } = dice(g, sent, defenders);
  if (def === 0) {
    d.troops = att;
    setProvinceOwner(g, d, f.id);
  } else {
    a.troops += att;
    d.troops = def;
  }
  g.emit('battle', d.label, 0, { owner: f.id, against, attack: sent, defense: defenders, troops: att, left: def, rolls });
  return 'ok';
}

/** The own provinces a shift from `from` may go to: in real time all of them, in classic mode those connected through own land. */
export function reachable(g: Game, faction: number, from: number): number[] {
  const pm = g.provinces?.provinces;
  if (pm?.[from]?.owner !== faction) return [];
  if (!g.rules.turns) return pm.filter((p) => p.owner === faction && p.id !== from).map((p) => p.id);
  const seen = new Set([from]);
  for (const id of seen) for (const m of pm[id].neighbors) if (pm[m].owner === faction) seen.add(m);
  seen.delete(from);
  return [...seen];
}

export function shift(g: Game, f: Faction, from: number, to: number, amount: number): ProvinceResult {
  const no = outOfTurn(g, f, 'shift');
  if (no) return no;
  const pm = g.provinces?.provinces;
  const a = pm?.[from];
  const b = pm?.[to];
  if (a && a.owner !== f.id) return 'lost';
  if (!a || !b || !reachable(g, f.id, from).includes(to)) return 'place';
  if (a.troops < 2) return 'troops';
  const n = Math.min(amount, a.troops - 1);
  a.troops -= n;
  b.troops += n;
  if (g.turn) endTurn(g);
  return 'ok';
}
