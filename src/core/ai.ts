import { build, buildingRegistry, MAX_LEVEL, price, sell, upgrade, upgradeCost, type OrderResult } from './buildings';
import { peaceful, rulesOf, type Faction } from './faction';
import { NEUTRAL, type Game } from './game';
import { endTurn, hostileTo, place, ROUND_TICKS, shift, strike, type Province } from './provinces';
import { TEMPERS } from './rulers';
import { isLand } from './terrain';
import { eachAdjacentWater, launch, seaMap, seaRoute, unitCost, unitRegistry } from './units';

/**
 * One AI decision for an AI nation or tribe. Deterministic: reads only game
 * state and the game's seeded PRNG.
 *
 * - AI nations take free land, strike back when attacked, start wars against
 *   their weakest neighbour as often as their aggression allows, and use the
 *   whole toolbox: economy, navy, air force, missiles and diplomacy.
 * - Peaceful tribes do nothing at all.
 * - Elite tribes stay put too, fortify, and answer an attack with almost everything they have.
 */
export function decide(g: Game, f: Faction): void {
  if (g.provinces) return decideProvinces(g, f);
  if (peaceful(f)) return;
  develop(g, f);
  if (f.type === 'AI_NATION') {
    negotiate(g, f);
    operate(g, f);
  }
  fight(g, f);
}

/**
 * Whom the AI nations close ranks against at the highest level: the player
 * with the most land, once that player has outgrown this nation. A small
 * player is left to the ordinary rules, so lying low and treaties still work.
 */
function rivalOf(g: Game, f: Faction): Faction | undefined {
  if (!g.level.coalition || f.type !== 'AI_NATION') return undefined;
  // ponytail: "fastest growing" is read as "largest"; keep a cell history per faction if the difference ever matters.
  let rival: Faction | undefined;
  for (const p of g.factions) if (p.alive && p.type === 'HUMAN_NATION' && p.cells > f.cells && (!rival || p.cells > rival.cells)) rival = p;
  return rival && g.diplo.status(g, f.id, rival.id) === 'Neutral' ? rival : undefined;
}

// --- ground war ------------------------------------------------------------

function fight(g: Game, f: Faction): void {
  const tribe = f.type === 'AI_TRIBE';

  if (f.lastAttacker) {
    const enemy = g.factions[f.lastAttacker];
    f.lastAttacker = 0;
    if (enemy.alive) {
      g.attack(f.id, enemy.id, f.elite ? 80 : 40);
      return;
    }
  }

  // Rebuild before doing anything else.
  if (f.troops * 5 < g.maxTroops(f) * 2) return;

  if (f.bordersNeutral && f.cells < rulesOf(f).maxCells) {
    g.attack(f.id, NEUTRAL, tribe ? 15 : 30);
    return;
  }
  // Peaceful tribes are not all eaten at once: only one decision in four goes against one.
  let bold: boolean | undefined;
  const spared = (n: Faction) => peaceful(n) && !(bold ??= g.rng() < RAID_CHANCE);

  // No free land left to take: a bordering peaceful tribe without a treaty is loot, ahead of any war.
  if (!tribe) {
    let loot: Faction | undefined;
    for (const id of f.neighbors) {
      const n = g.factions[id];
      if (!n.alive || !peaceful(n) || g.diplo.trading(f.id, id)) continue;
      const status = g.diplo.status(g, f.id, id);
      if (status !== 'Alliance' && status !== 'NonAggressionPact' && (!loot || n.troops < loot.troops)) loot = n;
    }
    if (loot && f.troops * 10 > loot.troops * 12 && !spared(loot)) {
      g.attack(f.id, loot.id, 30);
      return;
    }
  }

  // A running war (ours or an ally's) is fought on; otherwise the weakest neighbour we have no treaty with is prey.
  let foe: Faction | undefined;
  let prey: Faction | undefined;
  // Capitals mode: a neighbour whose capital lies near our land counts as weaker than it is.
  const weight = (n: Faction) => (n.capital >= 0 && g.nearest(n.capital, CAPITAL_REACH, (c) => g.owner[c] === f.id) >= 0 ? n.troops / 2 : n.troops);
  for (const id of f.neighbors) {
    const n = g.factions[id];
    if (!n.alive || spared(n)) continue;
    const status = g.diplo.status(g, f.id, id);
    if (status === 'War') {
      if (!foe || n.troops < foe.troops) foe = n;
    } else if (status === 'Neutral' && g.diplo.relation(f.id, id) < 50 && (!prey || weight(n) < weight(prey))) {
      // Players get a head start: for a while at the beginning the AI does not pick them as prey.
      if (n.type !== 'HUMAN_NATION' || g.tick >= g.level.peaceTicks) prey = n;
    }
  }
  // The coalition's rival comes before any weaker neighbour.
  const rival = rivalOf(g, f);
  if (rival && f.neighbors.includes(rival.id)) prey = rival;
  if (foe && f.troops * 10 > foe.troops * 8) {
    g.attack(f.id, foe.id, f.elite ? 60 : 40);
    return;
  }
  // Elite tribes never start a war; nations accept a modest edge.
  if (tribe || !prey || g.rng() * 100 >= f.aggression) return;
  if (f.troops * 10 > prey.troops * 12) g.attack(f.id, prey.id, 50);
}

/** Chance that an AI decision may go against a peaceful tribe. */
const RAID_CHANCE = 0.25;
/** Cells from our land within which an enemy capital tempts the AI. */
const CAPITAL_REACH = 10;

// --- provinces mode ---------------------------------------------------------

const ownProvinces = (g: Game, f: Faction) => g.provinces!.provinces.filter((p) => p.owner === f.id);
const openTo = (g: Game, f: Faction, p: Province) => p.owner !== f.id && hostileTo(g, f.id, p.owner);
const onFrontier = (g: Game, f: Faction, p: Province) => p.neighbors.some((m) => openTo(g, f, g.provinces!.provinces[m]));

/** Provinces mode: place the reserve where it is needed, strike what it clearly beats, and feed the front from the interior. */
function decideProvinces(g: Game, f: Faction): void {
  if (g.turn) return takeTurn(g, f);
  placeReserve(g, f);
  for (const p of ownProvinces(g, f)) strikeFrom(g, f, p);
  // One march at a time, like a player: the strongest idle garrison.
  let idle: Province | undefined;
  for (const p of ownProvinces(g, f)) if (p.troops > (idle?.troops ?? 1) && !onFrontier(g, f, p)) idle = p;
  const to = idle && neediest(g, f);
  if (idle && to) shift(g, f, idle.id, to.id, idle.troops - 1);
}

/** Actions after which an AI's turn is cut short, so that it can never hold up the game. */
const AI_MAX_ACTIONS = 40;

/** Classic mode, one step of the AI's turn: place, then one strike per step, then one shift, which ends it. */
function takeTurn(g: Game, f: Faction): void {
  const turn = g.turn!;
  if (++g.turnActions > AI_MAX_ACTIONS) return endTurn(g);
  // A phase with nothing to show passes on within the same step.
  if (turn.phase === 'place') {
    if (placeReserve(g, f)) return;
    turn.phase = 'attack';
  }
  if (turn.phase === 'attack') {
    for (const p of ownProvinces(g, f)) {
      // A province that declined is not asked again, or the temper roll would be repeated until it passes.
      if (g.turnTried.has(p.id)) continue;
      if (strikeFrom(g, f, p)) return;
      g.turnTried.add(p.id);
    }
    turn.phase = 'shift';
  }
  // The strongest idle garrison goes all the way to the front.
  const { provinces } = g.provinces!;
  const dist = frontDistance(g, f);
  let from: Province | undefined;
  for (const p of ownProvinces(g, f)) if (dist.get(p.id) && p.troops > 1 && (!from || p.troops > from.troops)) from = p;
  if (!from) return endTurn(g);
  let to = from.id;
  while (dist.get(to)! > 0) to = provinces[to].neighbors.find((m) => provinces[m].owner === f.id && dist.get(m) === dist.get(to)! - 1)!;
  shift(g, f, from.id, to, from.troops - 1);
}

/** All of the reserve where it is needed most. */
function placeReserve(g: Game, f: Faction): boolean {
  const to = f.reserve >= 1 && neediest(g, f);
  return !!to && place(g, f, to.id, Math.floor(f.reserve)) === 'ok';
}

/** The frontier province facing the strongest enemy; a region that is nearly ours counts extra. */
function neediest(g: Game, f: Faction): Province | undefined {
  const { provinces, regions } = g.provinces!;
  const front = ownProvinces(g, f).filter((p) => onFrontier(g, f, p));
  const need = (p: Province) => {
    let score = -p.troops;
    for (const m of p.neighbors) {
      const o = provinces[m];
      if (!openTo(g, f, o)) continue;
      score = Math.max(score, 2 * o.troops - p.troops);
      if (regions[o.region].provinces.every((id) => id === o.id || provinces[id].owner === f.id)) score += 5;
    }
    return score;
  };
  let best = front[0];
  for (const p of front) if (need(p) > need(best)) best = p;
  return best;
}

/** Neutral first, then the weak, then the same region; against nations only as eagerly as the temper allows. */
function strikeFrom(g: Game, f: Faction, p: Province): boolean {
  const { provinces } = g.provinces!;
  // In classic mode the players' head start is counted in rounds, one standing for a real-time round.
  const now = g.turn ? (g.turn.round - 1) * ROUND_TICKS : g.tick;
  let target: Province | undefined;
  let best = -Infinity;
  const { odds } = TEMPERS[f.ruler?.temper ?? 'balanced'];
  for (const m of p.neighbors) {
    const o = provinces[m];
    if (!openTo(g, f, o) || p.troops - 1 < odds * o.troops + 1) continue;
    if (o.owner && g.factions[o.owner].type === 'HUMAN_NATION' && now < g.level.peaceTicks) continue;
    const score = (o.owner === 0 ? 1000 : 0) + (o.region === p.region ? 100 : 0) - o.troops;
    if (score > best) ((best = score), (target = o));
  }
  if (!target || (target.owner && g.rng() * 100 >= f.aggression)) return false;
  return strike(g, f, p.id, target.id, p.troops - 1) === 'ok';
}

/** Steps from each own province to the nearest one on the frontier, through own land. */
function frontDistance(g: Game, f: Faction): Map<number, number> {
  const { provinces } = g.provinces!;
  const dist = new Map<number, number>();
  const queue = ownProvinces(g, f).filter((p) => onFrontier(g, f, p));
  for (const p of queue) dist.set(p.id, 0);
  for (let i = 0; i < queue.length; i++) {
    for (const m of queue[i].neighbors) {
      const o = provinces[m];
      if (o.owner === f.id && !dist.has(m)) (dist.set(m, dist.get(queue[i].id)! + 1), queue.push(o));
    }
  }
  return dist;
}

// --- construction ----------------------------------------------------------

/** What a nation builds, most wanted first: [building, cells it needs for the first one, cells per further one]. */
const NATION_WISHES: [id: string, first: number, every: number][] = [
  ['City', 0, 900],
  ['Factory', 150, 400],
  ['Port', 250, 2000],
  ['Bunker', 400, 900],
  ['Airfield', 700, 4000],
  ['SAMSite', 1000, 4000],
  ['MissileSilo', 1400, 6000],
];
/** Land from which a nation wants at least one building of every kind. */
const BIG_NATION = 1400;
/** Elite tribes fortify: bunkers and cities, this many in total. */
const ELITE_BUILDINGS = 5;

function develop(g: Game, f: Faction): void {
  const count = (id: string) => {
    let n = 0;
    for (const b of g.buildings) if (b.owner === f.id && b.def.id === id) n++;
    return n;
  };
  if (f.type === 'AI_TRIBE') {
    const bunkers = count('Bunker');
    const cities = count('City');
    if (bunkers + cities < ELITE_BUILDINGS) site(g, f, bunkers <= cities ? 'Bunker' : 'City');
    return;
  }
  const arms = g.level.armsPct / 100;
  // How many of a kind the land calls for: one per `every` cells, but beyond 6 only slowly more.
  const wish = (first: number, every: number) => {
    if (f.cells < first * arms) return 0;
    const n = Math.floor((f.cells - first * arms) / (every * arms)) + 1;
    return n <= 6 ? n : Math.floor(6 + 1.5 * Math.sqrt(n - 6));
  };
  // Clearly too many of a kind (conquered ones): the lowest of them goes.
  for (const [id, first, every] of NATION_WISHES) {
    if (count(id) <= 1.25 * wish(first, every) + 2) continue;
    let low: (typeof g.buildings)[number] | undefined;
    for (const b of g.buildings) if (b.owner === f.id && b.def.id === id && (!low || b.level < low.level)) low = b;
    sell(g, f.id, low!.cell);
    return;
  }
  const wanted = NATION_WISHES.filter(([id, first, every]) => !g.rules.disabled.includes(id) && count(id) < wish(first, every));
  // A big nation first gets what it has none of. Walked top-down alone, the list never gets past the cities
  // of a growing empire, and nobody has an air force, missiles or air defence.
  const missing = ([id]: (typeof NATION_WISHES)[number]) => f.cells >= BIG_NATION && count(id) === 0;
  for (const [id] of [...wanted.filter(missing), ...wanted.filter((w) => !missing(w))]) {
    const result = site(g, f, id);
    if (result === 'ok' || result === 'gold') return; // built it, or saving up for it
  }
  // Nothing left to build for now: the cheapest upgrade, once the treasury holds half again its price.
  let best: (typeof g.buildings)[number] | undefined;
  for (const b of g.buildings) if (b.owner === f.id && b.level < MAX_LEVEL && (!best || upgradeCost(b) < upgradeCost(best))) best = b;
  if (best && f.gold >= upgradeCost(best) * 1.5) upgrade(g, f.id, best.cell);
}

/** Builds on a random own cell; coastal buildings walk from there to the shore first. */
function site(g: Game, f: Faction, id: string): OrderResult {
  const def = buildingRegistry.get(id)!;
  if (f.gold < price(g, f.id, def)) return 'gold';
  const w = g.width;
  for (let attempt = 0; attempt < 12; attempt++) {
    const x = f.minX + Math.floor(g.rng() * (f.maxX - f.minX + 1));
    let cell = (f.minY + Math.floor(g.rng() * (f.maxY - f.minY + 1))) * w + x;
    if (g.owner[cell] !== f.id) continue;
    if (def.coastal) {
      const step = [1, -1, w, -w][Math.floor(g.rng() * 4)];
      const row = Math.floor(cell / w);
      for (let n = cell + step; n >= 0 && n < g.owner.length && g.owner[n] === f.id && (step === w || step === -w || Math.floor(n / w) === row); n += step) cell = n;
    }
    if (build(g, f.id, id, cell) === 'ok') return 'ok';
  }
  return 'place';
}

// --- diplomacy -------------------------------------------------------------

function negotiate(g: Game, f: Faction): void {
  const d = g.diplo;
  // An ally on its knees gets troops.
  for (const id of d.allies(f.id)) {
    const ally = g.factions[id];
    if (ally.alive && ally.troops * 4 < g.maxTroops(ally) && f.troops * 2 > g.maxTroops(f)) {
      d.sendAid(g, f.id, id, 'troops', f.troops / 10);
      break;
    }
  }
  if (f.neighbors.length === 0 || g.rng() >= 0.15) return;
  const n = g.factions[f.neighbors[Math.floor(g.rng() * f.neighbors.length)]];
  if (!n.alive) return;
  // Closing ranks: with a player ahead of them, AI nations warm to each other instead of to the player.
  const rival = rivalOf(g, f);
  if (rival === n) return;
  if (rival && n.type === 'AI_NATION') d.adjust(f.id, n.id, 10);
  const status = d.status(g, f.id, n.id);
  if (status === 'War' || (status === 'Neutral' && n.troops > f.troops * 1.3)) {
    // Sue the stronger side for peace, or keep a strong neighbour quiet.
    if (n.troops > f.troops * 1.3) d.propose(g, f.id, n.id, 'NonAggressionPact');
  } else if (!d.trading(f.id, n.id)) d.propose(g, f.id, n.id, 'TradeAgreement');
  else if (status !== 'Alliance' && d.relation(f.id, n.id) >= 40) d.propose(g, f.id, n.id, 'Alliance');
}

// --- navy, air force, missiles ---------------------------------------------

function operate(g: Game, f: Faction): void {
  // Strikes and landings go against the war enemy - or, in a coalition, against the player who leads.
  // A peaceful tribe is loot, not worth a missile.
  const foe = g.factions[f.enemy];
  const enemy = f.enemy && foe.alive && !peaceful(foe) && g.diplo.status(g, f.id, f.enemy) === 'War' ? foe : rivalOf(g, f);

  if (enemy) {
    // Aim at a building, or failing that at the heart of the enemy's land.
    const heart = Math.round(enemy.sumY / enemy.cells) * g.width + Math.round(enemy.sumX / enemy.cells);
    const target = g.buildings.find((b) => b.owner === enemy.id)?.cell ?? g.nearest(heart, 12, (c) => g.owner[c] === enemy.id);
    // A treasury saved up over a long peace must not arrive as one salvo: one strike per ten seconds,
    // and a nuclear one at most once a minute. That leaves the defender's SAM sites time to reload.
    const turn = Math.floor(g.tick / 20) + f.id;
    if (target >= 0 && turn % 5 === 1) {
      // A MIRV only against a big enemy, rarely; then the hydrogen bomb; then the cheap stuff.
      if (enemy.cells > 3000 && turn % 90 === 31 && launch(g, f.id, 'MIRV', target) === 'ok') return;
      if (enemy.cells > 400 && turn % 30 === 1 && launch(g, f.id, 'Nuke', target) === 'ok') return;
      if (launch(g, f.id, 'Missile', target) === 'ok' || launch(g, f.id, 'Bomber', target) === 'ok') return;
    }
  }
  const airfield = g.buildings.find((b) => b.owner === f.id && b.def.id === 'Airfield' && b.interceptors < 2);
  if (airfield && launch(g, f.id, 'Fighter', airfield.cell) === 'ok') return;

  // The navy thinks every fifth decision: its searches over open water are the costly ones.
  if ((Math.floor(g.tick / 20) + f.id) % 5 !== 0) return;
  navy(g, f, enemy);
}

const MAX_TRANSPORTS = 2;
const MAX_PORTS_SEARCHED = 3;
/** Cells the sea search keeps looking for a weaker victim after it has found a first enemy shore. */
const SEA_EXTRA_CELLS = 1500;

function navy(g: Game, f: Faction, enemy: Faction | undefined): void {
  const ports = g.buildings.filter((b) => b.owner === f.id && b.def.id === 'Port');
  const count = (id: string) => g.units.reduce((n, u) => (u.owner === f.id && u.def.id === id ? n + 1 : n), 0);

  // No free land and nobody to walk against: the only way on is across the water.
  let landTarget = f.bordersNeutral && f.cells < rulesOf(f).maxCells;
  for (const id of f.neighbors) {
    const status = g.factions[id].alive ? g.diplo.status(g, f.id, id) : 'Alliance';
    if (status === 'War' || status === 'Neutral') landTarget = true;
  }

  if (ports.length === 0) {
    if (!landTarget) site(g, f, 'Port');
    return;
  }

  // New ports are still being set up.
  const open = ports.filter((p) => p.armedAt <= g.tick);
  if (open.length === 0) return;

  // Warships: a couple in peacetime, more in war; they patrol around their port.
  const want = Math.min(enemy ? 4 : 3, Math.ceil(ports.length / 2) + (enemy ? 1 : 0));
  const warship = unitRegistry.get('Warship')!;
  if (count('Warship') < want && f.gold >= unitCost(g, f.id, warship) + (enemy ? 0 : 300)) {
    const port = open[Math.floor(g.rng() * open.length)];
    const x = Math.floor(g.rng() * 13) - 6;
    const y = Math.floor(g.rng() * 13) - 6;
    const spot = port.cell + y * g.width + x;
    if (launch(g, f.id, 'Warship', spot >= 0 && spot < g.owner.length ? spot : port.cell) === 'ok') return;
  }

  // Invasion by sea: always when there is no land target left, now and then against an enemy otherwise.
  const transport = unitRegistry.get('TransportShip')!;
  if (landTarget && (!enemy || g.rng() >= 0.15)) return;
  if (f.troops * 10 < g.maxTroops(f) * 3 || f.gold < unitCost(g, f.id, transport) || count('TransportShip') >= MAX_TRANSPORTS) return;

  let shore = -1;
  let weakest = Infinity;
  let seen = 0;
  const peace = (o: number) => o === f.id || g.diplo.status(g, f.id, o) === 'Alliance' || g.diplo.status(g, f.id, o) === 'NonAggressionPact';
  // Per owner of a shore: its troops if we would land there, else -1. Asked once, the search passes thousands of cells.
  const victims = new Map<number, number>();
  const victim = (o: number): number => {
    let troops = victims.get(o);
    if (troops !== undefined) return troops;
    const v = g.factions[o];
    const spare =
      peace(o) ||
      !v.alive ||
      (v.type === 'HUMAN_NATION' && g.tick < g.level.peaceTicks) ||
      (landTarget && o !== enemy?.id) ||
      // Attack only a victim we clearly outweigh, unless it is the war enemy.
      (o !== enemy?.id && f.troops * 10 <= v.troops * 12);
    victims.set(o, (troops = spare ? -1 : v.troops));
    return troops;
  };
  const seas = seaMap(g);
  // Seas one port has already searched from end to end without finding anybody: the next need not search them again.
  const empty = new Set<number>();
  for (const port of open.slice(0, MAX_PORTS_SEARCHED)) {
    const here = new Set<number>();
    eachAdjacentWater(g, port.cell, (n) => here.add(seas.of[n]));
    if ([...here].every((s) => empty.has(s))) continue;
    const before = seen;
    // ponytail: launch() searches the same route again. Hand the path over if the navy ever shows up in profiles.
    seaRoute(g, port.cell, transport.range, (water) => {
      seen++;
      g.eachNeighbor(water, (n) => {
        if (!isLand(g.terrain[n])) return;
        const o = g.owner[n];
        if (o === NEUTRAL) {
          if (!landTarget && weakest >= 0) {
            shore = n;
            weakest = -1; // free land beats any enemy: stop searching
          }
          return;
        }
        if (weakest < 0) return;
        const troops = victim(o);
        if (troops >= 0 && troops < weakest) {
          shore = n;
          weakest = troops;
        }
      });
      return weakest < 0 || (shore >= 0 && seen > SEA_EXTRA_CELLS);
    });
    if (shore >= 0) break;
    let size = 0;
    for (const s of here) size += seas.size[s];
    // Only once enough cells are counted that skipping cannot change when a later search stops.
    if (seen - before === size && seen > SEA_EXTRA_CELLS) for (const s of here) empty.add(s);
  }
  if (shore < 0) return;
  const owner = g.owner[shore];
  if (owner && peaceful(g.factions[owner]) && g.rng() >= RAID_CHANCE) return;
  launch(g, f.id, 'TransportShip', shore, 35);
}
