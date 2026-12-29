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
  blast?: { radius: number; buildingDamage: number; troopsPct: number; neutralize?: boolean; fallout?: boolean };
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
   * Patrols and fires on enemy ships and shores (warship). An enemy trade ship in range is seized instead,
   * after which the guns rest `captureCooldown` ticks. Every warship it sinks raises its level (up to `maxLevel`),
   * worth `hpPerLevel` more hit points.
   */
  guns?: { radius: number; cooldown: number; troops: number; captureCooldown: number; maxLevel: number; hpPerLevel: number };
  /** Sails to a foreign port and earns gold for the run (trade ship). */
  trade?: { gold: number; perCell: number };
  /**
   * Not for sale: every base sends one out on its own every `every` ticks - divided by its level - as long
   * as it has fewer than its level of them at sea (trade ships leaving a port).
   */
  auto?: { every: number };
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
}

export type UnitRegistry = Registry<UnitDefinition>;
export const unitRegistry: UnitRegistry = new Registry<UnitDefinition>();

unitRegistry.register({ id: 'TransportShip', name: 'Truppentransporter', icon: '⛵', cost: 60, base: 'Port', domain: 'sea', speed: 0.5, range: 400, hp: 2, carriesTroops: true });
unitRegistry.register({
  id: 'Warship',
  name: 'Kriegsschiff',
  icon: '☸',
  cost: 250,
  base: 'Port',
  domain: 'sea',
  speed: 0.5,
  range: 400,
  hp: 4,
  guns: { radius: 7, cooldown: 15, troops: 40, captureCooldown: 100, maxLevel: 4, hpPerLevel: 2 },
});
unitRegistry.register({ id: 'TradeShip', name: 'Handelsschiff', icon: '⚖', cost: 0, base: 'Port', domain: 'sea', speed: 0.4, range: 400, hp: 1, trade: { gold: 20, perCell: 0.5 }, auto: { every: 200 } });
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
// Many small warheads over a whole faction: strong, and each battery under them picks off only a few.
unitRegistry.register({ id: 'MIRV', name: 'MIRV', icon: '⁂', cost: 3500, base: 'MissileSilo', domain: 'missile', speed: 2, range: 600, hp: 1, interceptPct: 25, mirv: { unit: 'Warhead' } });
unitRegistry.register({ id: 'Warhead', name: 'Sprengkopf', icon: '•', cost: 0, base: 'MissileSilo', domain: 'missile', speed: 2, range: 999, hp: 1, child: true, blast: { radius: 3, buildingDamage: 2, troopsPct: 1.15, neutralize: true } });

/** Share of its route after which a MIRV carrier separates: high over the approach, not at the target. */
export const MIRV_SPLIT = 0.6;
/** How many warheads fall on a nation of `cells` cells. */
export const mirvWarheads = (cells: number): number => Math.min(24, 12 + Math.floor(cells / 400));
/** Ticks the first warhead flies (long enough to be seen and intercepted) and between the first and the last impact. */
const WARHEAD_FLIGHT = 15;
const WARHEAD_SPREAD = 35;
/** Cells (Chebyshev) the targets keep from each other, so that craters do not pile up. */
const WARHEAD_GAP = 5;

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
  return (def.cost * (100 - discount)) / 100;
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
  const all = g.buildings.filter((b) => b.owner === factionId && b.def.id === def.base);
  if (all.length === 0) return 'base';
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
  const targetOwner = def.trade ? 0 : g.owner[def.guns ? target : to];
  if (targetOwner && g.sameTeam(factionId, targetOwner)) return 'target';
  return { def, base: base!, path, to, eta, troops, landing: def.carriesTroops ? to : -1, cost, targetOwner };
}

/** Buys one unit of type `unitId` and sends it at `target`, as `planLaunch` worked it out. */
export function launch(g: Game, factionId: number, unitId: string, target: number, percent = 0): OrderResult {
  const plan = planLaunch(g, factionId, unitId, target, percent);
  if (typeof plan === 'string') return plan;
  const { def, base, path, to, eta, troops, cost, targetOwner } = plan;
  const f = g.factions[factionId];
  f.gold -= cost;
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

/** Ports (and any other base of a unit with `auto`) send out their own ships, free of charge. */
function dispatch(g: Game): void {
  for (const def of unitRegistry.list()) {
    if (!def.auto || !def.trade) continue;
    for (const b of g.buildings) {
      // Staggered by building id; more often at a higher level and with supply.
      if (b.def.id !== def.base || (g.tick + b.id * 7) % pace(b, Math.ceil(def.auto.every / b.level)) !== 0) continue;
      let afloat = 0;
      for (const u of g.units) if (u.def === def && u.from === b.cell) afloat++;
      if (afloat >= b.level) continue;
      let to = -1;
      // The nearest port of someone the owner is neither fighting nor boycotting.
      const path = seaRoute(g, b.cell, def.range, (cell) => {
        g.eachNeighbor(cell, (n) => {
          const port = g.buildingAt.get(n);
          if (to < 0 && port?.def.id === def.base && port.owner !== b.owner && g.diplo.status(g, b.owner, port.owner) !== 'War' && !g.diplo.embargoed(b.owner, port.owner)) to = n;
        });
        return to >= 0;
      });
      if (!path) continue;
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
  for (const u of g.units) {
    if (u.hp <= 0) continue; // sunk earlier this tick
    if (!g.factions[u.owner].alive) u.hp = 0;
    else if (u.path) sail(g, u);
    else fly(g, u);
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
  if (u.def.guns && g.tick >= u.readyAt) fire(g, u, u.progress >= end);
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
const PATROL_WAIT = 30;

function patrol(g: Game, u: Unit): void {
  const w = g.width;
  const cur = Math.floor(u.y) * w + Math.floor(u.x);
  const home = u.centre;
  if (home < 0) return;
  if ((g.tick + u.id) % HUNT_EVERY === 0 && chebyshev(g, cur, home) <= HUNT_LEASH) {
    let prey: Unit | undefined;
    let best = HUNT_RADIUS * HUNT_RADIUS + 1;
    for (const o of g.units) {
      if (!o.path || o.hp <= 0 || !hostile(g, u, o)) continue;
      const d = (o.x - u.x) * (o.x - u.x) + (o.y - u.y) * (o.y - u.y);
      if (d < best && chebyshev(g, Math.floor(o.y) * w + Math.floor(o.x), home) <= HUNT_LEASH) {
        best = d;
        prey = o;
      }
    }
    u.hunt = prey ? prey.id : 0;
    if (prey) {
      const r = u.def.guns!.radius;
      if (best <= r * r) {
        u.path = [cur]; // in range: hold and fire
        u.progress = 0;
        u.to = cur;
      } else {
        const at = Math.floor(prey.y) * w + Math.floor(prey.x);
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
  if (u.idleUntil === 0) {
    u.idleUntil = g.tick + PATROL_WAIT + Math.floor(g.rng() * (PATROL_WAIT + 1));
    return;
  }
  if (g.tick < u.idleUntil) return;
  u.idleUntil = 0;
  const hx = home % w;
  const hy = Math.floor(home / w);
  for (let tries = 0; tries < 3; tries++) {
    const x = hx + Math.floor(g.rng() * (2 * PATROL_RADIUS + 1)) - PATROL_RADIUS;
    const y = hy + Math.floor(g.rng() * (2 * PATROL_RADIUS + 1)) - PATROL_RADIUS;
    const cell = y * w + x;
    if (x < 0 || y < 0 || x >= w || y >= g.height || cell === cur || g.terrain[cell] !== Terrain.WATER) continue;
    const route = seaRoute(g, cur, PATROL_STEPS, (c) => c === cell);
    if (!route) continue;
    u.path = [cur, ...route];
    u.progress = 0;
    u.to = cell;
    return;
  }
}

/**
 * One salvo: at the nearest enemy ship, otherwise (on station) at the nearest enemy shore.
 * A hostile trade ship is not sunk but seized, and the guns then rest a while.
 */
function fire(g: Game, u: Unit, onStation: boolean): void {
  const guns = u.def.guns!;
  const r2 = guns.radius * guns.radius;
  const atWar = (other: number) => other !== u.owner && other !== NEUTRAL && g.diplo.status(g, u.owner, other) === 'War';
  let ship: Unit | undefined;
  let best = r2 + 1;
  for (const o of g.units) {
    if (!o.path || o.hp <= 0 || !hostile(g, u, o)) continue;
    const d = (o.x - u.x) * (o.x - u.x) + (o.y - u.y) * (o.y - u.y);
    if (d < best) {
      best = d;
      ship = o;
    }
  }
  if (ship) {
    const at = Math.floor(ship.y) * g.width + Math.floor(ship.x);
    if (ship.def.trade) {
      // Seized: the cargo goes to the captor.
      ship.hp = 0;
      g.factions[u.owner].gold += cargo(ship);
      g.diplo.adjust(u.owner, ship.owner, -5);
      g.emit('captured', at, 2);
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
    return;
  }
  if (!onStation) return;
  const shore = g.nearest(Math.floor(u.y) * g.width + Math.floor(u.x), guns.radius, (c) => isLand(g.terrain[c]) && atWar(g.owner[c]));
  if (shore < 0) return;
  const victim = g.factions[g.owner[shore]];
  victim.troops -= Math.min(victim.troops, guns.troops);
  const b = g.buildingAt.get(shore);
  if (b) damage(g, b, 1);
  g.emit('hit', shore, 2, { from: Math.floor(u.y) * g.width + Math.floor(u.x) });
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
      if (!o.path || o.hp <= 0 || o.owner === b.owner || g.diplo.status(g, b.owner, o.owner) !== 'War') continue;
      const d = (o.x - bx) * (o.x - bx) + (o.y - by) * (o.y - by);
      if (d < best) {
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
  if (g.buildings.some((b) => b.owner === u.owner && b.def.id === u.def.base && chebyshev(g, b.cell, cur) <= REPAIR_RANGE)) u.hp++;
}

function fly(g: Game, u: Unit): void {
  const w = g.width;
  u.progress++;
  const fx = u.from % w;
  const fy = Math.floor(u.from / w);
  u.x = fx + (((u.to % w) - fx) * u.progress) / u.steps;
  u.y = fy + ((Math.floor(u.to / w) - fy) * u.progress) / u.steps;

  for (const b of g.buildings) {
    const spec = b.intercept;
    if (!spec || b.readyAt > g.tick || b.owner === u.owner || !spec.domains.includes(u.def.domain)) continue;
    const r = reach(b, spec.radius);
    // Defends its owner, its owner's allies, and against anyone its owner is at war with.
    if (b.owner !== u.targetOwner && !g.diplo.allied(b.owner, u.targetOwner) && g.diplo.status(g, b.owner, u.owner) !== 'War') continue;
    const dx = (b.cell % w) - u.x;
    const dy = Math.floor(b.cell / w) - u.y;
    if (dx * dx + dy * dy > r * r) continue;
    b.readyAt = g.tick + pace(b, Math.ceil(spec.cooldown / Math.max(1, b.interceptors)));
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

/** The targets of a salvo: about a third different buildings of the faction, the rest random cells of its land, spread out. */
function warheadTargets(g: Game, f: Faction): number[] {
  const count = mirvWarheads(f.cells);
  const buildings = g.buildings.filter((b) => b.owner === f.id).map((b) => b.cell);
  const targets: number[] = [];
  while (targets.length < count / 3 && buildings.length > 0) targets.push(...buildings.splice(Math.floor(g.rng() * buildings.length), 1));
  const land: number[] = [];
  for (let y = f.minY; y <= f.maxY; y++) {
    for (let x = f.minX; x <= f.maxX; x++) if (g.owner[y * g.width + x] === f.id) land.push(y * g.width + x);
  }
  // A small nation has no room for the gap: after half of the tries it is dropped.
  for (let tries = 0; targets.length < count && land.length > 0; tries++) {
    const cell = land[Math.floor(g.rng() * land.length)];
    if (tries < count * 20 && targets.some((t) => chebyshev(g, t, cell) < WARHEAD_GAP)) continue;
    targets.push(cell);
  }
  return targets;
}

/** A MIRV separates where it is: the warheads fan out, the near ones land first, so the impacts roll over the country. */
function split(g: Game, u: Unit): void {
  const def = unitRegistry.get(u.def.mirv!.unit)!;
  const f = g.factions[u.targetOwner];
  if (!f?.alive) return;
  const w = g.width;
  const from = Math.round(u.y) * w + Math.round(u.x);
  const targets = warheadTargets(g, f).sort((a, b) => chebyshev(g, from, a) - chebyshev(g, from, b) || a - b);
  targets.forEach((to, i) => {
    const steps = WARHEAD_FLIGHT + Math.floor((i * WARHEAD_SPREAD) / targets.length);
    g.units.push({ id: g.nextId++, def, owner: u.owner, hp: 1, troops: 0, targetOwner: f.id, from, to, path: null, progress: 0, steps, x: from % w, y: Math.floor(from / w), readyAt: 0, level: 1, centre: -1, idleUntil: 0, hunt: 0 });
  });
  g.emit('explosion', from, 2);
}

/** The explosion at `u.to`: damages buildings, kills troops and - for a nuke - leaves a wasteland. */
function blast(g: Game, u: Unit): void {
  const { radius: r, buildingDamage, troopsPct, neutralize, fallout } = u.def.blast!;
  const { width: w, height: h } = g;
  const cx = u.to % w;
  const cy = Math.floor(u.to / w);
  const hits = new Map<number, number>();
  let area = 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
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
  for (const [owner, n] of hits) {
    const f = g.factions[owner];
    f.troops -= Math.min(f.troops, (((f.troops * troopsPct) / 100) * n) / area);
    if (owner !== u.owner) g.diplo.hostile(g, u.owner, owner);
    g.buryIfGone(owner);
  }
  g.emit(fallout ? 'nuke' : 'explosion', u.to, r);
}
