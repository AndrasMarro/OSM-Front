import { damage, pace, reach, type Building, type OrderResult } from './buildings';
import type { Faction } from './faction';
import { NEUTRAL, type Game } from './game';
import { Registry } from './registry';
import { isLand, Terrain } from './terrain';

export type Domain = 'sea' | 'air' | 'missile';

/** Air defence: shoots at flying units of the listed domains within `radius` cells. */
export interface InterceptSpec {
  radius: number;
  /** Ticks between shots; several interceptors at one site share it out. */
  cooldown: number;
  chancePct: number;
  domains: Domain[];
}

export interface BlastSpec {
  radius: number;
  buildingDamage: number;
  troopsPct: number;
  neutralize?: boolean;
  fallout?: boolean;
}

/**
 * A unit type. Its role follows from which optional block is set - troops to
 * land, a blast, guns, a trade run or an interceptor - never from its id.
 */
export interface UnitDefinition {
  id: string;
  /** Display name (German UI). */
  name: string;
  /** One character for menus. */
  icon: string;
  /** Gold per unit, sortie or shot. */
  cost: number;
  /** Id of the building it starts from. */
  base: string;
  domain: Domain;
  /** Cells per tick. */
  speed: number;
  /** Reach from the base in cells: sailing distance for ships, straight line otherwise. */
  range: number;
  hp: number;
  /** Carries a share of the owner's troops and puts them ashore at the target. */
  carriesTroops?: boolean;
  /**
   * Explodes at the target. `troopsPct` of a faction's troops are lost if the whole blast hits it. `neutralize`
   * turns the land in the radius into burnt free land; `fallout` also irradiates it (slow and costly to take).
   */
  blast?: BlastSpec;
  /** Chance in percent of an interceptor's normal chance to stop it (hardened warheads); 100 if omitted. */
  interceptPct?: number;
  /**
   * A carrier aimed at a faction: on the way (`MIRV_SPLIT`) it splits into `mirvWarheads` units of `unit`, each
   * falling on a target of its own in that faction's land and each to be stopped on its own.
   */
  mirv?: { unit: string };
  /** Only ever made by another unit (a warhead of a MIRV): not for sale. */
  child?: boolean;
  /**
   * Patrols and fires on enemy ships, never on the shore (warship). An enemy trade ship in range is seized instead,
   * after which the guns rest `captureCooldown` ticks. Every warship it sinks raises its level (up to `maxLevel`),
   * worth `hpPerLevel` more hit points.
   */
  guns?: { radius: number; cooldown: number; captureCooldown: number; maxLevel: number; hpPerLevel: number };
  /** Sails to a foreign port at most `reach` cells away and earns gold for the run (trade ship). */
  trade?: { gold: number; perCell: number; reach: number };
  /**
   * Not for sale: every base sends one out on its own every `every` ticks - divided by its level - as long
   * as it has fewer than `afloat` plus its level of them at sea (trade ships leaving a port).
   */
  auto?: { every: number; afloat: number };
  /** Stays at its base and intercepts (fighter). */
  intercept?: InterceptSpec;
}

export interface Unit {
  id: number;
  def: UnitDefinition;
  owner: number;
  hp: number;
  troops: number;
  /** Faction the mission is aimed at (0 = nobody). */
  targetOwner: number;
  from: number;
  /** Destination cell: where troops land or the blast goes off; for ships the last water cell. */
  to: number;
  /** Sea route over water cells; null for flying units, which go straight. */
  path: number[] | null;
  /** Ships: position along `path`. Flying units: ticks flown out of `steps`. */
  progress: number;
  steps: number;
  /** Current position in cells, for range checks and rendering. */
  x: number;
  y: number;
  /** Guns: tick of the next shot. */
  readyAt: number;
  /** Rises when a warship sinks another one. */
  level: number;
  /** Warships: patrol centre (the station cell it was sent to or last re-stationed at); -1 otherwise. */
  centre: number;
  /** Warships: tick at which an idle ship picks its next patrol leg (0 = not scheduled yet). */
  idleUntil: number;
  /** Warships: id of the hostile ship it is chasing right now (0 = none). */
  hunt: number;
  /** This mission's own blast, instead of `def.blast` (MIRV warheads: sized for the country they fall on). */
  blast?: BlastSpec;
}

export type UnitRegistry = Registry<UnitDefinition>;
export const unitRegistry: UnitRegistry = new Registry<UnitDefinition>();

unitRegistry.register({ id: 'TransportShip', name: 'Truppentransporter', icon: '⛵', cost: 60, base: 'Port', domain: 'sea', speed: 0.25, range: 400, hp: 2, carriesTroops: true });
unitRegistry.register({
  id: 'Warship',
  name: 'Kriegsschiff',
  icon: '☸',
  cost: 250,
  base: 'Port',
  domain: 'sea',
  speed: 0.3,
  range: 400,
  hp: 4,
  guns: { radius: 7, cooldown: 15, captureCooldown: 100, maxLevel: 4, hpPerLevel: 2 },
});
unitRegistry.register({ id: 'TradeShip', name: 'Handelsschiff', icon: '⚖', cost: 0, base: 'Port', domain: 'sea', speed: 0.2, range: 400, hp: 1, trade: { gold: 20, perCell: 0.6, reach: 120 }, auto: { every: 120, afloat: 1 } });
unitRegistry.register({
  id: 'Fighter',
  name: 'Jäger', icon: '➹',
  cost: 200,
  base: 'Airfield',
  domain: 'air',
  speed: 0,
  range: 0,
  hp: 1,
  intercept: { radius: 18, cooldown: 60, chancePct: 60, domains: ['air'] },
});
unitRegistry.register({ id: 'Bomber', name: 'Bomber', icon: '✹', cost: 120, base: 'Airfield', domain: 'air', speed: 1.2, range: 160, hp: 1, blast: { radius: 3, buildingDamage: 2, troopsPct: 4 } });
unitRegistry.register({ id: 'Paratrooper', name: 'Fallschirmjäger', icon: '☂', cost: 100, base: 'Airfield', domain: 'air', speed: 1.2, range: 70, hp: 1, carriesTroops: true });
// Three missiles. The cheap one burns a small patch and a few buildings, and a battery always stops it.
unitRegistry.register({ id: 'Missile', name: 'Rakete', icon: '➤', cost: 250, base: 'MissileSilo', domain: 'missile', speed: 3, range: 300, hp: 1, blast: { radius: 3, buildingDamage: 3, troopsPct: 6, neutralize: true } });
// The hydrogen bomb: wide enough to take a battery with it, and hard to stop.
unitRegistry.register({
  id: 'Nuke',
  name: 'Wasserstoffbombe', icon: '☢',
  cost: 1500,
  base: 'MissileSilo',
  domain: 'missile',
  speed: 2,
  range: 500,
  hp: 1,
  interceptPct: 35,
  blast: { radius: 9, buildingDamage: 99, troopsPct: 22, neutralize: true, fallout: true },
});
// Aimed at a whole faction: warheads over all of its land, the price rising with every one launched. A heavy blow, not
// the end of a nation, and its air defence takes most of the warheads near it.
unitRegistry.register({ id: 'MIRV', name: 'MIRV', icon: '⁂', cost: 5000, base: 'MissileSilo', domain: 'missile', speed: 3, range: 1e9, hp: 1, interceptPct: 25, mirv: { unit: 'Warhead' } });
// Radius and troop losses are set per salvo (`Unit.blast`).
unitRegistry.register({ id: 'Warhead', name: 'Sprengkopf', icon: '•', cost: 0, base: 'MissileSilo', domain: 'missile', speed: 2, range: 999, hp: 1, child: true, blast: { radius: 3, buildingDamage: 99, troopsPct: 1, neutralize: true, fallout: true } });

/** Share of its route after which a MIRV carrier separates: high over the approach, not at the target. */
export const MIRV_SPLIT = 0.6;
/** Gold every MIRV launched by anybody adds to the price of the next one. */
export const MIRV_SURCHARGE = 2500;
/** Share of the target's land, in percent, that a salvo lays waste, and of its troops that it kills. */
export const MIRV_COVERAGE_PCT = 30;
export const MIRV_KILL_PCT = 35;
/** How many warheads fall on a nation of `cells` cells. */
export const mirvWarheads = (cells: number): number => Math.min(80, Math.max(12, Math.ceil(cells / 100)));
/** Crater area of all warheads together per cell of the target: more than the share laid waste, since craters overlap and reach past the borders. */
const MIRV_OVERLAP = 0.36;
/** Crater radius of a salvo on a nation of `cells` cells. */
export const mirvRadius = (cells: number): number => Math.max(3, Math.sqrt((MIRV_OVERLAP * cells) / (mirvWarheads(cells) * Math.PI)));
/** Ticks the first warhead flies (long enough to be seen and intercepted) and between the first and the last impact. */
const WARHEAD_FLIGHT = 15;
const WARHEAD_SPREAD = 45;
/** Ticks a battery needs between two shots at warheads: it takes on a salvo with its light weapons, whatever its big launcher does. */
const FLAK_COOLDOWN = 4;

/** Ticks a nuked cell stays irradiated: slow and costly to take. */
export const FALLOUT_TICKS = 600;

// --- sea routes ------------------------------------------------------------

interface Scratch {
  prev: Int32Array;
  mark: Uint32Array;
  queue: Int32Array;
  gen: number;
  tail: number;
}
const scratch = new WeakMap<Game, Scratch>();

function push(g: Game, s: Scratch, cell: number, via: number): void {
  if (s.mark[cell] === s.gen || g.terrain[cell] !== Terrain.WATER) return;
  s.mark[cell] = s.gen;
  s.prev[cell] = via;
  s.queue[s.tail++] = cell;
}

/** Queues the water among the 8 neighbours of `cell` (straight ones first); corner-touching channels are passable. */
function expand(g: Game, s: Scratch, cell: number, via: number): void {
  const w = g.width;
  const l = cell % w > 0;
  const r = cell % w < w - 1;
  const up = cell >= w;
  const down = cell < g.owner.length - w;
  if (l) push(g, s, cell - 1, via);
  if (r) push(g, s, cell + 1, via);
  if (up) push(g, s, cell - w, via);
  if (down) push(g, s, cell + w, via);
  if (up && l) push(g, s, cell - w - 1, via);
  if (up && r) push(g, s, cell - w + 1, via);
  if (down && l) push(g, s, cell + w - 1, via);
  if (down && r) push(g, s, cell + w + 1, via);
}

/**
 * Shortest route over water (8 neighbours, every step costs 1) from the shore - or water - cell `from`, at most
 * `maxSteps` long, to the first water cell that `goal` accepts. Null if there is none. Pure apart from the shared
 * scratch buffers.
 */
export function seaRoute(g: Game, from: number, maxSteps: number, goal: (water: number) => boolean): number[] | null {
  let s = scratch.get(g);
  if (!s) scratch.set(g, (s = { prev: new Int32Array(g.owner.length), mark: new Uint32Array(g.owner.length), queue: new Int32Array(g.owner.length), gen: 0, tail: 0 }));
  s.gen++;
  s.tail = 0;
  expand(g, s, from, -1);
  for (let head = 0, steps = 0; head < s.tail && steps <= maxSteps; steps++) {
    for (const levelEnd = s.tail; head < levelEnd; head++) {
      const cell = s.queue[head];
      if (goal(cell)) {
        const path: number[] = [];
        for (let c = cell; c >= 0; c = s.prev[c]) path.push(c);
        return path.reverse();
      }
      expand(g, s, cell, cell);
    }
  }
  return null;
}

/** The water among the 8 neighbours of `cell`. */
export function eachAdjacentWater(g: Game, cell: number, fn: (water: number) => void): void {
  const w = g.width;
  const x = cell % w;
  const y = (cell - x) / w;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const n = cell + dy * w + dx;
      if (n !== cell && x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < g.height && g.terrain[n] === Terrain.WATER) fn(n);
    }
  }
}

/** Per water cell the number of its sea (8-connected, like the routes), flooded once per game: terrain never changes. */
const seaMaps = new WeakMap<Game, { of: Int32Array; size: number[] }>();
export function seaMap(g: Game): { of: Int32Array; size: number[] } {
  let map = seaMaps.get(g);
  if (!map) {
    const seas = new Int32Array(g.owner.length);
    const size = [0];
    seaMaps.set(g, (map = { of: seas, size }));
    const queue: number[] = [];
    let n = 0;
    for (let start = 0; start < seas.length; start++) {
      if (seas[start] || g.terrain[start] !== Terrain.WATER) continue;
      seas[start] = ++n;
      size[n] = 1;
      queue.push(start);
      while (queue.length > 0) {
        eachAdjacentWater(g, queue.pop()!, (c) => {
          if (!seas[c]) ((seas[c] = n), size[n]++, queue.push(c));
        });
      }
    }
  }
  return map;
}

const touchesCell = (g: Game, water: number, land: number) => {
  let hit = false;
  g.eachNeighbor(water, (n) => (hit ||= n === land));
  return hit;
};

const chebyshev = (g: Game, a: number, b: number) =>
  Math.max(Math.abs((a % g.width) - (b % g.width)), Math.abs(Math.floor(a / g.width) - Math.floor(b / g.width)));

// --- orders ----------------------------------------------------------------

/** What one unit of this type costs the faction: a naval doctrine makes ships cheaper. */
export function unitCost(g: Game, factionId: number, def: UnitDefinition): number {
  const b = g.factions[factionId]?.bonus;
  const discount = def.domain === 'sea' ? (b?.navalDiscountPct ?? 0) : def.domain === 'air' ? (b?.airDiscountPct ?? 0) : (b?.missileDiscountPct ?? 0);
  return ((def.cost + (def.mirv ? MIRV_SURCHARGE * g.mirvsLaunched : 0)) * (100 - discount)) / 100;
}

/** What selling the unit brings: half of what one costs now. */
export const sellUnitValue = (g: Game, factionId: number, u: Unit): number => unitCost(g, factionId, u.def) / 2;

/** Gives up one of the faction's warships, at sea or in port, for gold. */
export function sellUnit(g: Game, factionId: number, unitId: number): OrderResult {
  const u = g.units.find((o) => o.id === unitId);
  const f = g.factions[factionId];
  if (!u || !f?.alive || u.owner !== factionId || u.hp <= 0 || !u.def.guns) return 'target';
  f.gold += sellUnitValue(g, factionId, u);
  g.units = g.units.filter((o) => o !== u);
  return 'ok';
}

/** Why an order cannot be carried out. 'shore': a troop carrier finds no landing shore within 25 cells of the target. */
export type LaunchProblem = Exclude<OrderResult, 'ok'>;

/** What `launch` would do. Everything the preview needs; nothing has been bought or changed. */
export interface LaunchPlan {
  def: UnitDefinition;
  /** The base it starts from. */
  base: Building;
  /** Sea route (first to last water cell); null for flying units and stationed interceptors. */
  path: number[] | null;
  /** Destination: the landing cell for troop carriers, the last water cell for other ships, the target in the air. */
  to: number;
  /** Ticks until arrival. */
  eta: number;
  /** Troops taken along (0 if none). */
  troops: number;
  /** Troop carriers: the shore cell they put the troops ashore on (may differ from the clicked cell); else -1. */
  landing: number;
  /** Gold it costs after discounts. */
  cost: number;
  /** Faction the mission is aimed at (0 = nobody). */
  targetOwner: number;
}

/** How far from the target a troop carrier looks for a shore, and how far for one of the target owner's. */
const SHORE_SEARCH = 25;
const OWNER_SHORE_SEARCH = 6;

/**
 * Works out what ordering one unit of type `unitId` at `target` would do, from the nearest of the faction's
 * bases that can reach it. `percent` is the share of the faction's troops a troop carrier takes along.
 * Side-effect free (apart from the shared route scratch buffers): safe to call on every mouse move.
 */
export function planLaunch(g: Game, factionId: number, unitId: string, target: number, percent = 0): LaunchPlan | LaunchProblem {
  const def = unitRegistry.get(unitId);
  const f = g.factions[factionId];
  // Units that sail on their own are not for sale.
  if (!def || def.auto || def.child || !f?.alive || target < 0 || target >= g.owner.length) return 'target';
  if (g.rules.disabled.includes(def.id) || g.rules.disabled.includes(def.base)) return 'disabled';
  // A MIRV is aimed at a faction, not at free land.
  if (def.mirv && (!g.owner[target] || g.owner[target] === factionId)) return 'target';
  const cost = unitCost(g, factionId, def);
  if (f.gold < cost) return 'gold';
  const own = g.buildings.filter((b) => b.owner === factionId && b.def.id === def.base);
  if (own.length === 0) return 'base';
  const all = own.filter((b) => b.armedAt <= g.tick);
  if (all.length === 0) return 'arming';
  // A MIRV takes the whole country: wherever it was clicked, it flies to the heart of that land.
  if (def.mirv) target = landCentre(g, g.factions[g.owner[target]]);
  // A magazine that is empty is reloading.
  const bases = all.filter((b) => !b.def.magazine || b.charges > 0).sort((a, b) => chebyshev(g, a.cell, target) - chebyshev(g, b.cell, target) || a.id - b.id);
  if (bases.length === 0) return 'reload';

  // Stationed at the base; several of them shorten its reload.
  if (def.intercept) return { def, base: bases[0], path: null, to: bases[0].cell, eta: 0, troops: 0, landing: -1, cost, targetOwner: 0 };

  const water = g.terrain[target] === Terrain.WATER;
  let base: Building | undefined;
  let path: number[] | null = null;
  let to = target;
  let eta = 0;
  if (def.domain === 'sea') {
    let goal: (cell: number) => boolean;
    if (def.carriesTroops) {
      // Troops need a foreign or free shore: the clicked cell, or the nearest one - of the same owner, if there is one.
      if (!water && g.owner[target] === factionId) return 'target';
      const shore = (c: number) => isLand(g.terrain[c]) && g.owner[c] !== factionId && g.touchesWater(c);
      to = water ? -1 : g.nearest(target, OWNER_SHORE_SEARCH, (c) => g.owner[c] === g.owner[target] && shore(c));
      if (to < 0) to = g.nearest(target, SHORE_SEARCH, shore);
      if (to < 0) return 'shore';
      goal = (cell) => touchesCell(g, cell, to);
    } else {
      const station = water ? target : g.nearest(target, 6, (c) => g.terrain[c] === Terrain.WATER);
      if (station < 0) return 'target';
      to = station;
      goal = (cell) => cell === station;
    }
    for (const b of bases) if ((path = seaRoute(g, b.cell, def.range, goal))) {
      base = b;
      break;
    }
    if (!path) return 'range';
    eta = Math.ceil((path.length - 1) / def.speed);
  } else {
    if (water || g.owner[target] === factionId) return 'target';
    base = bases.find((b) => chebyshev(g, b.cell, target) <= def.range);
    if (!base) return 'range';
    eta = Math.max(1, Math.ceil(chebyshev(g, base.cell, to) / def.speed));
  }

  let troops = 0;
  if (def.carriesTroops) {
    troops = Math.floor((f.troops * Math.min(100, Math.max(1, percent))) / 100);
    if (troops < 1) return 'troops';
  }
  // A patrol in open water or a trade run threatens nobody; everything else aimed at a faction does.
  const targetOwner = def.trade || def.guns ? 0 : g.owner[to];
  if (targetOwner && g.sameTeam(factionId, targetOwner)) return 'target';
  return { def, base: base!, path, to, eta, troops, landing: def.carriesTroops ? to : -1, cost, targetOwner };
}

/** The faction's cell nearest to the mean of its land. */
function landCentre(g: Game, f: Faction): number {
  const w = g.width;
  const mx = f.sumX / f.cells;
  const my = f.sumY / f.cells;
  let best = -1;
  let least = Infinity;
  for (let y = f.minY; y <= f.maxY; y++) {
    for (let x = f.minX; x <= f.maxX; x++) {
      const d = (x - mx) * (x - mx) + (y - my) * (y - my);
      if (d < least && g.owner[y * w + x] === f.id) ((least = d), (best = y * w + x));
    }
  }
  return best;
}

/** Buys one unit of type `unitId` and sends it at `target`, as `planLaunch` worked it out. */
export function launch(g: Game, factionId: number, unitId: string, target: number, percent = 0): OrderResult {
  const plan = planLaunch(g, factionId, unitId, target, percent);
  if (typeof plan === 'string') return plan;
  const { def, base, path, to, eta, troops, cost, targetOwner } = plan;
  const f = g.factions[factionId];
  f.gold -= cost;
  if (def.mirv) g.mirvsLaunched++;
  if (def.intercept) {
    base.intercept = def.intercept;
    base.interceptors++;
    return 'ok';
  }
  f.troops -= troops;
  if (base.def.magazine) {
    // The reload starts with the first shot of a full magazine.
    if (base.charges === base.level) base.readyAt = g.tick + pace(base, base.def.magazine.reload);
    base.charges--;
  }
  if (targetOwner && targetOwner !== factionId) g.diplo.hostile(g, factionId, targetOwner);
  const start = path ? path[0] : base.cell;
  g.units.push({
    id: g.nextId++,
    def,
    owner: factionId,
    hp: def.hp,
    troops,
    targetOwner,
    from: base.cell,
    to,
    path,
    progress: 0,
    steps: path ? 0 : eta,
    x: start % g.width,
    y: Math.floor(start / g.width),
    readyAt: 0,
    level: 1,
    centre: def.guns ? to : -1,
    idleUntil: 0,
    hunt: 0,
  });
  return 'ok';
}

/**
 * Re-stations one of the faction's warships: it sails to the water cell `cell`, which becomes its patrol centre.
 * 'target': not an own warship or not a water cell; 'range': no sea route within its range.
 */
export function moveWarship(g: Game, factionId: number, unitId: number, cell: number): OrderResult {
  const u = g.units.find((o) => o.id === unitId);
  if (!u || u.owner !== factionId || u.hp <= 0 || !u.def.guns || !u.path || cell < 0 || cell >= g.owner.length || g.terrain[cell] !== Terrain.WATER) return 'target';
  const cur = Math.floor(u.y) * g.width + Math.floor(u.x);
  const route = cur === cell ? [] : seaRoute(g, cur, u.def.range, (water) => water === cell);
  if (!route) return 'range';
  u.path = [cur, ...route];
  u.progress = 0;
  u.to = u.path[u.path.length - 1];
  u.targetOwner = 0;
  u.centre = cell;
  u.idleUntil = 0;
  u.hunt = 0;
  return 'ok';
}

/**
 * Sends one of the faction's warships back along the shortest sea route to its nearest own port (the base of the
 * unit type). 'target': not a warship of the faction; 'base': no port; 'range': no route within its range.
 */
export function recall(g: Game, factionId: number, unitId: number): OrderResult {
  const u = g.units.find((o) => o.id === unitId);
  if (!u || u.owner !== factionId || u.hp <= 0 || !u.def.guns || !u.path) return 'target';
  const cur = Math.floor(u.y) * g.width + Math.floor(u.x);
  const own = (n: number) => {
    const b = g.buildingAt.get(n);
    return b !== undefined && b.owner === factionId && b.def.id === u.def.base;
  };
  if (!g.buildings.some((b) => own(b.cell))) return 'base';
  const home = (water: number) => {
    let hit = false;
    g.eachNeighbor(water, (n) => (hit ||= own(n)));
    return hit;
  };
  const route = home(cur) ? [] : seaRoute(g, cur, u.def.range, home);
  if (!route) return 'range';
  u.path = [cur, ...route];
  u.progress = 0;
  u.to = u.path[u.path.length - 1];
  u.targetOwner = 0;
  u.centre = -1; // docked: no patrol until it is re-stationed
  u.idleUntil = 0;
  u.hunt = 0;
  return 'ok';
}

/** Trade ships choose among this many of the nearest foreign ports. */
const TRADE_PARTNERS = 4;

/** Ports (and any other base of a unit with `auto`) send out their own ships, free of charge. */
function dispatch(g: Game): void {
  for (const def of unitRegistry.list()) {
    if (!def.auto || !def.trade) continue;
    for (const b of g.buildings) {
      // Staggered by building id; more often at a higher level and with supply.
      if (b.def.id !== def.base || b.armedAt > g.tick || (g.tick + b.id * 7) % pace(b, Math.ceil(def.auto.every / b.level)) !== 0) continue;
      let afloat = 0;
      for (const u of g.units) if (u.def === def && u.from === b.cell) afloat++;
      if (afloat >= def.auto.afloat + b.level) continue;
      // A port of someone the owner is neither fighting nor boycotting: its water, on the same sea as ours.
      const welcome = (port: Building | undefined): boolean =>
        port?.def.id === def.base && port.armedAt <= g.tick && port.owner !== b.owner && g.diplo.status(g, b.owner, port.owner) !== 'War' && !g.diplo.embargoed(b.owner, port.owner);
      const seas = new Set<number>();
      const sea = seaMap(g).of;
      eachAdjacentWater(g, b.cell, (n) => seas.add(sea[n]));
      const harbour = new Map<number, number>();
      for (const port of g.buildings) {
        if (!welcome(port)) continue;
        g.eachNeighbor(port.cell, (n) => {
          if (g.terrain[n] === Terrain.WATER && seas.has(sea[n])) harbour.set(n, port.cell);
        });
      }
      if (harbour.size === 0) continue;
      // Any one of the ports around, so that the lanes spread over the sea; the nearest by water if that one is too far.
      const near = [...new Set(harbour.values())].sort((p, q) => chebyshev(g, b.cell, p) - chebyshev(g, b.cell, q) || p - q).slice(0, TRADE_PARTNERS);
      const pick = near[Math.floor(g.rng() * near.length)];
      const path = seaRoute(g, b.cell, def.trade.reach, (cell) => harbour.get(cell) === pick) ?? seaRoute(g, b.cell, def.range, (cell) => harbour.has(cell));
      if (!path) continue;
      let to = -1;
      g.eachNeighbor(path[path.length - 1], (n) => {
        if (to < 0 && welcome(g.buildingAt.get(n))) to = n;
      });
      g.units.push({ id: g.nextId++, def, owner: b.owner, hp: def.hp, troops: 0, targetOwner: 0, from: b.cell, to, path, progress: 0, steps: 0, x: path[0] % g.width, y: Math.floor(path[0] / g.width), readyAt: 0, level: 1, centre: -1, idleUntil: 0, hunt: 0 });
    }
  }
}

/** Ticks until a unit reaches its target: along its sea route, or the rest of its flight. */
export const etaTicks = (u: Unit) => (u.path ? Math.ceil((u.path.length - 1 - u.progress) / u.def.speed) : u.steps - u.progress);

/** What a trade run along `path` is worth. */
const cargo = (u: Unit) => u.def.trade!.gold + u.def.trade!.perCell * (u.path!.length - 1);

// --- simulation ------------------------------------------------------------

/** Moves every unit by one tick and resolves arrivals, gunfire and interceptions. */
export function stepUnits(g: Game): void {
  if (g.buildings.length > 0) dispatch(g);
  if (g.units.length === 0) return;
  coastalFire(g);
  // The air defences, listed once however many units are in the air.
  let guards: Building[] | undefined;
  for (const u of g.units) {
    if (u.hp <= 0) continue; // sunk earlier this tick
    if (!g.factions[u.owner].alive) u.hp = 0;
    else if (u.path) sail(g, u);
    else fly(g, u, (guards ??= g.buildings.filter((b) => b.intercept)));
  }
  if (g.units.some((u) => u.hp <= 0)) g.units = g.units.filter((u) => u.hp > 0);
}

function sail(g: Game, u: Unit): void {
  const path = u.path!;
  const end = path.length - 1;
  if (u.progress < end) {
    u.progress = Math.min(end, u.progress + u.def.speed);
    const cell = path[Math.floor(u.progress)];
    u.x = cell % g.width;
    u.y = Math.floor(cell / g.width);
  }
  if (u.def.guns) repair(g, u);
  if (u.def.guns && g.tick >= u.readyAt) fire(g, u);
  if (u.def.guns) patrol(g, u);
  if (u.progress < end) return;

  if (u.def.carriesTroops) {
    g.emit(g.land(u.owner, u.to, u.troops) ? 'landing' : 'repelled', u.to, 2);
    u.hp = 0;
  } else if (u.def.trade) {
    // One run, paid on arrival: the far port earns half as much. Then the ship is done.
    u.hp = 0;
    const port = g.buildingAt.get(u.to);
    if (!port || port.owner === u.owner || g.diplo.status(g, u.owner, port.owner) === 'War' || g.diplo.embargoed(u.owner, port.owner)) return; // the route closed
    const gold = cargo(u);
    g.factions[u.owner].gold += gold;
    g.factions[port.owner].gold += gold / 2;
    g.diplo.adjust(u.owner, port.owner, 1);
  }
}

/** Warships treat every ship as prey unless its owner is allied with, under a pact with, or trading with the warship's owner. */
function hostile(g: Game, u: Unit, o: Unit): boolean {
  if (o.owner === u.owner || o.owner === NEUTRAL || g.diplo.trading(u.owner, o.owner)) return false;
  const s = g.diplo.status(g, u.owner, o.owner);
  return s !== 'Alliance' && s !== 'NonAggressionPact';
}

/** Patrol: roam within PATROL_RADIUS of the centre, hunt hostile ships within HUNT_RADIUS (unless they are too far from the centre). */
const PATROL_RADIUS = 20;
const HUNT_RADIUS = 14;
const HUNT_LEASH = PATROL_RADIUS + 10;
const HUNT_EVERY = 5;
const HUNT_STEPS = 40;
const PATROL_STEPS = 60;
/** Ticks after which a ship that found no way looks again. */
const PATROL_RETRY = 10;

function patrol(g: Game, u: Unit): void {
  const w = g.width;
  const cur = Math.floor(u.y) * w + Math.floor(u.x);
  const home = u.centre;
  if (home < 0) return;
  if ((g.tick + u.id) % HUNT_EVERY === 0 && chebyshev(g, cur, home) <= HUNT_LEASH) {
    let prey: Unit | undefined;
    let best = HUNT_RADIUS * HUNT_RADIUS + 1;
    for (const o of g.units) {
      if (!o.path || o.hp <= 0) continue;
      const d = (o.x - u.x) * (o.x - u.x) + (o.y - u.y) * (o.y - u.y);
      if (d < best && hostile(g, u, o) && chebyshev(g, Math.floor(o.y) * w + Math.floor(o.x), home) <= HUNT_LEASH) {
        best = d;
        prey = o;
      }
    }
    u.hunt = prey ? prey.id : 0;
    if (prey) {
      const r = u.def.guns!.radius;
      const at = Math.floor(prey.y) * w + Math.floor(prey.x);
      if (best <= r * r) {
        // In range: circle it under fire instead of lying still.
        if (chebyshev(g, u.to, at) >= r || u.progress >= u.path!.length - 1) leg(g, u, at, Math.ceil(r / 2));
      } else {
        const route = seaRoute(g, cur, HUNT_STEPS, (c) => chebyshev(g, c, at) <= 1);
        if (route) {
          u.path = [cur, ...route];
          u.progress = 0;
          u.to = u.path[u.path.length - 1];
        }
      }
      return;
    }
  }
  if (u.hunt) {
    if (g.units.some((o) => o.id === u.hunt && o.hp > 0 && o.path && hostile(g, u, o))) return;
    u.hunt = 0;
  }
  if (u.progress < u.path!.length - 1) return; // still sailing a leg
  // One leg follows the other without a stop.
  if (g.tick >= u.idleUntil && !leg(g, u, home, PATROL_RADIUS)) u.idleUntil = g.tick + PATROL_RETRY;
}

/** Sends a warship to a random water cell within `radius` of `centre`, rather a far one than one next to it. False if it found none. */
function leg(g: Game, u: Unit, centre: number, radius: number): boolean {
  const w = g.width;
  const cur = Math.floor(u.y) * w + Math.floor(u.x);
  for (let tries = 0; tries < 6; tries++) {
    const x = (centre % w) + Math.floor(g.rng() * (2 * radius + 1)) - radius;
    const y = Math.floor(centre / w) + Math.floor(g.rng() * (2 * radius + 1)) - radius;
    const cell = y * w + x;
    if (x < 0 || y < 0 || x >= w || y >= g.height || cell === cur || g.terrain[cell] !== Terrain.WATER) continue;
    if (tries < 3 && chebyshev(g, cur, cell) < radius / 2) continue;
    const route = seaRoute(g, cur, PATROL_STEPS, (c) => c === cell);
    if (!route) continue;
    u.path = [cur, ...route];
    u.progress = 0;
    u.to = cell;
    return true;
  }
  return false;
}

/** One salvo at the nearest enemy ship. A hostile trade ship is not sunk but seized, and the guns then rest a while. */
function fire(g: Game, u: Unit): void {
  const guns = u.def.guns!;
  let ship: Unit | undefined;
  let best = guns.radius * guns.radius + 1;
  for (const o of g.units) {
    if (!o.path || o.hp <= 0) continue;
    const d = (o.x - u.x) * (o.x - u.x) + (o.y - u.y) * (o.y - u.y);
    if (d < best && hostile(g, u, o)) {
      best = d;
      ship = o;
    }
  }
  if (!ship) return;
  if (ship.def.trade) {
    // Seized: the cargo goes to the captor.
    ship.hp = 0;
    g.factions[u.owner].gold += cargo(ship);
    g.diplo.adjust(u.owner, ship.owner, -5);
    g.emit('captured', Math.floor(ship.y) * g.width + Math.floor(ship.x), 2);
    u.readyAt = g.tick + guns.captureCooldown;
    return;
  }
  if (hitShip(g, ship, Math.floor(u.y) * g.width + Math.floor(u.x), 1)) g.diplo.adjust(u.owner, ship.owner, -10);
  // A warship that sinks another one gains a level and with it a thicker hull.
  if (ship.hp <= 0 && ship.def.guns && u.level < guns.maxLevel) {
    u.level++;
    u.hp += guns.hpPerLevel;
  }
  u.readyAt = g.tick + guns.cooldown;
}

/** One hit on a ship from the cell `from`: 'hit', or 'sunk' (with the troops lost, for a transport). True if it sank. */
function hitShip(g: Game, ship: Unit, from: number, dmg: number): boolean {
  ship.hp -= dmg;
  const at = Math.floor(ship.y) * g.width + Math.floor(ship.x);
  const sunk = ship.hp <= 0;
  g.emit(sunk ? 'sunk' : 'hit', at, 2, sunk && ship.def.carriesTroops ? { from, owner: ship.owner, troops: ship.troops } : { from, owner: ship.owner });
  return sunk;
}

/** Forts with a `battery` shoot at the nearest ship of anyone their owner is at war with, in reach. */
function coastalFire(g: Game): void {
  for (const b of g.buildings) {
    const spec = b.def.battery;
    if (!spec || b.readyAt > g.tick || g.tick < b.armedAt) continue;
    const r = reach(b, spec.radius);
    const bx = b.cell % g.width;
    const by = Math.floor(b.cell / g.width);
    let ship: Unit | undefined;
    let best = r * r + 1;
    for (const o of g.units) {
      if (!o.path || o.hp <= 0 || o.owner === b.owner) continue;
      const d = (o.x - bx) * (o.x - bx) + (o.y - by) * (o.y - by);
      if (d < best && g.diplo.status(g, b.owner, o.owner) === 'War') {
        best = d;
        ship = o;
      }
    }
    if (!ship) continue;
    hitShip(g, ship, b.cell, spec.damage);
    b.readyAt = g.tick + pace(b, spec.cooldown);
  }
}

/** Ticks between the repairs a warship gets in port, and how near (in cells) it has to lie. */
const REPAIR_EVERY = 100;
const REPAIR_RANGE = 2;

/** A warship next to an own port mends 1 hit point every REPAIR_EVERY ticks, up to its hull with levels. */
function repair(g: Game, u: Unit): void {
  const max = u.def.hp + (u.level - 1) * u.def.guns!.hpPerLevel;
  if (u.hp >= max || (g.tick + u.id) % REPAIR_EVERY !== 0) return;
  const cur = Math.floor(u.y) * g.width + Math.floor(u.x);
  if (g.buildings.some((b) => b.owner === u.owner && b.def.id === u.def.base && b.armedAt <= g.tick && chebyshev(g, b.cell, cur) <= REPAIR_RANGE)) u.hp++;
}

/** How far a flight path bows out at its middle, as a share of its length. */
const BOW = 0.18;

/** Where a flight is after the share `p` of its way: on an arc that bows towards the top of the map. */
export function flightPoint(g: Game, u: Pick<Unit, 'from' | 'to'>, p: number): { x: number; y: number } {
  const w = g.width;
  const fx = u.from % w;
  const fy = Math.floor(u.from / w);
  const dx = (u.to % w) - fx;
  const dy = Math.floor(u.to / w) - fy;
  const bow = 4 * p * (1 - p) * (dx < 0 ? -BOW : BOW);
  return { x: Math.max(0, Math.min(w - 1, fx + dx * p + dy * bow)), y: Math.max(0, Math.min(g.height - 1, fy + dy * p - dx * bow)) };
}

function fly(g: Game, u: Unit, guards: Building[]): void {
  const w = g.width;
  u.progress++;
  ({ x: u.x, y: u.y } = flightPoint(g, u, u.progress / u.steps));
  const warhead = !!u.def.child;

  for (const b of guards) {
    const spec = b.intercept;
    // Listed at the start of the tick: it may have been captured or destroyed since.
    if (!spec || (warhead ? b.flakAt : b.readyAt) > g.tick || g.tick < b.armedAt || b.owner === u.owner || !spec.domains.includes(u.def.domain) || g.buildingAt.get(b.cell) !== b) continue;
    const r = reach(b, spec.radius);
    // Defends its owner, its owner's allies, and against anyone its owner is at war with.
    if (b.owner !== u.targetOwner && !g.diplo.allied(b.owner, u.targetOwner) && g.diplo.status(g, b.owner, u.owner) !== 'War') continue;
    const dx = (b.cell % w) - u.x;
    const dy = Math.floor(b.cell / w) - u.y;
    if (dx * dx + dy * dy > r * r) continue;
    if (warhead) b.flakAt = g.tick + pace(b, FLAK_COOLDOWN);
    else b.readyAt = g.tick + pace(b, Math.ceil(spec.cooldown / Math.max(1, b.interceptors)));
    if (g.rng() * 100 < (spec.chancePct * (u.def.interceptPct ?? 100)) / 100) {
      u.hp = 0;
      g.emit('intercept', Math.floor(u.y) * w + Math.floor(u.x), 3);
      return;
    }
  }
  if (u.def.mirv && u.progress >= u.steps * MIRV_SPLIT) {
    u.hp = 0;
    split(g, u);
    return;
  }
  if (u.progress < u.steps) return;
  u.hp = 0;
  if (u.def.carriesTroops) g.emit(g.land(u.owner, u.to, u.troops) ? 'landing' : 'repelled', u.to, 2);
  if (u.def.blast) blast(g, u);
}

/**
 * The targets of a salvo, spread evenly over all of the faction's land, islands included: its cells are listed in
 * patches (bands as high as one warhead's share, column by column), the list is cut into equal shares, one each.
 */
function warheadTargets(g: Game, f: Faction): number[] {
  const count = mirvWarheads(f.cells);
  const band = Math.max(1, Math.round(Math.sqrt(f.cells / count)));
  const land: number[] = [];
  for (let top = f.minY, back = false; top <= f.maxY; top += band, back = !back) {
    const bottom = Math.min(f.maxY, top + band - 1);
    for (let i = 0; i <= f.maxX - f.minX; i++) {
      const x = back ? f.maxX - i : f.minX + i;
      for (let y = top; y <= bottom; y++) if (g.owner[y * g.width + x] === f.id) land.push(y * g.width + x);
    }
  }
  if (land.length === 0) return [];
  return Array.from({ length: count }, (_, i) => land[Math.floor(((i + 0.3 + 0.4 * g.rng()) * land.length) / count)]);
}

/** The share a warhead has to kill so that `count` of them leave 1 - MIRV_KILL_PCT of the troops (a root by bisection). */
function warheadKillPct(count: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    let left = 1;
    for (let n = 0; n < count; n++) left *= mid;
    if (left > 1 - MIRV_KILL_PCT / 100) high = mid;
    else low = mid;
  }
  return (1 - low) * 100;
}

/** A MIRV separates where it is: the warheads fan out, the near ones land first, so the impacts roll over the country. */
function split(g: Game, u: Unit): void {
  const def = unitRegistry.get(u.def.mirv!.unit)!;
  const f = g.factions[u.targetOwner];
  if (!f?.alive) return;
  const w = g.width;
  const from = Math.round(u.y) * w + Math.round(u.x);
  const spec: BlastSpec = { ...def.blast!, radius: mirvRadius(f.cells), troopsPct: warheadKillPct(mirvWarheads(f.cells)) };
  const targets = warheadTargets(g, f).sort((a, b) => chebyshev(g, from, a) - chebyshev(g, from, b) || a - b);
  targets.forEach((to, i) => {
    const steps = WARHEAD_FLIGHT + Math.floor((i * WARHEAD_SPREAD) / targets.length);
    g.units.push({ id: g.nextId++, def, owner: u.owner, hp: 1, troops: 0, targetOwner: f.id, from, to, path: null, progress: 0, steps, x: from % w, y: Math.floor(from / w), readyAt: 0, level: 1, centre: -1, idleUntil: 0, hunt: 0, blast: spec });
  });
  g.emit('explosion', from, 2);
}

/** The explosion at `u.to`: damages buildings, kills troops and - for a nuke - leaves a wasteland. */
function blast(g: Game, u: Unit): void {
  const { radius: r, buildingDamage, troopsPct, neutralize, fallout } = u.blast ?? u.def.blast!;
  const { width: w, height: h } = g;
  const cx = u.to % w;
  const cy = Math.floor(u.to / w);
  const span = Math.floor(r); // a salvo's radius is fractional
  const hits = new Map<number, number>();
  let area = 0;
  for (let y = Math.max(0, cy - span); y <= Math.min(h - 1, cy + span); y++) {
    for (let x = Math.max(0, cx - span); x <= Math.min(w - 1, cx + span); x++) {
      const cell = y * w + x;
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r || !isLand(g.terrain[cell])) continue;
      area++;
      const owner = g.owner[cell];
      if (owner) hits.set(owner, (hits.get(owner) ?? 0) + 1);
      const b = g.buildingAt.get(cell);
      if (b) damage(g, b, buildingDamage);
      if (neutralize) {
        if (fallout) g.fallout[cell] = g.tick + FALLOUT_TICKS;
        if (owner) g.setOwner(cell, NEUTRAL);
        g.scorched[cell] = 1;
        g.touch(cell);
      }
    }
  }
  // A warhead takes its full share of the troops of the nation it was sent against, wherever in it it falls.
  if (u.def.child && g.factions[u.targetOwner]?.alive) hits.set(u.targetOwner, area);
  for (const [owner, n] of hits) {
    const f = g.factions[owner];
    f.troops -= Math.min(f.troops, (((f.troops * troopsPct) / 100) * n) / area);
    if (owner !== u.owner) g.diplo.hostile(g, u.owner, owner);
    g.buryIfGone(owner);
  }
  // A salvo of warheads is not a hundred hydrogen bombs to see and hear.
  g.emit(fallout && !u.def.child ? 'nuke' : 'explosion', u.to, r);
}
