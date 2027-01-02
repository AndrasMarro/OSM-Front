import { describe, expect, it } from 'vitest';
import { decide } from './ai';
import { build, upgrade } from './buildings';
import { Game, NEUTRAL } from './game';
import { Terrain } from './terrain';
import { at, human, run, world, buildPort } from './testkit';
import { FALLOUT_TICKS, flightPoint, launch, MIRV_SPLIT, mirvWarheads, MIRV_SURCHARGE, unitCost, unitRegistry } from './units';

const { WATER, PLAINS } = Terrain;

/** Two shores with twenty cells of sea in between: A in the west, B (optional) in the east. */
function strait(withB = true) {
  const g = world(80, 30, (x) => (x >= 30 && x < 50 ? WATER : PLAINS));
  const a = human(g, 24, 15, 'A');
  const b = withB ? human(g, 55, 15, 'B') : null;
  expect(buildPort(g, a.id, at(g, 29, 15))).toBe('ok');
  return { g, a, b: b! };
}

const eastCells = (g: ReturnType<typeof world>, id: number) => {
  let n = 0;
  for (let i = 0; i < g.owner.length; i++) if (g.owner[i] === id && i % g.width >= 50) n++;
  return n;
};

describe('navy', () => {
  it('lands troops across the sea and floods on from the beachhead', () => {
    const { g, a } = strait(false);
    const troops = a.troops;
    expect(g.attack(a.id, NEUTRAL, 100)).toBe(true); // by land they only get the western shore
    run(g, 150);
    expect(eastCells(g, a.id)).toBe(0);

    a.troops = troops;
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 50)).toBe('ok');
    expect(a.troops).toBe(troops / 2);
    expect(g.units.length).toBe(1);
    run(g, 30);
    expect(eastCells(g, a.id)).toBe(0); // still at sea
    expect(g.units[0].x).toBeGreaterThan(30);
    run(g, 200);
    expect(g.units.length).toBe(0);
    expect(g.owner[at(g, 50, 15)]).toBe(a.id);
    expect(eastCells(g, a.id)).toBeGreaterThan(50);
    expect(g.events.length).toBe(0); // old events are dropped
  });

  it('invades an enemy coast, which is an act of war', () => {
    const { g, a, b } = strait();
    a.troops = 30_000;
    expect(launch(g, a.id, 'TransportShip', at(g, 55, 15), 100)).toBe('ok'); // inland click: nearest shore is used
    expect(g.diplo.status(g, a.id, b.id)).toBe('War');
    run(g, 400);
    expect(b.alive).toBe(false);
    expect(eastCells(g, a.id)).toBeGreaterThan(80);
  });

  it('needs a port, gold, troops and a way over water', () => {
    const g = world(80, 30, (x) => (x >= 30 && x < 50 ? WATER : PLAINS));
    const a = human(g, 24, 15, 'A');
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 50)).toBe('base');
    buildPort(g, a.id, at(g, 29, 15));
    a.gold = 10;
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 50)).toBe('gold');
    a.gold = 1000;
    expect(launch(g, a.id, 'TransportShip', at(g, 20, 15), 50)).toBe('target'); // our own land
    expect(launch(g, a.id, 'TransportShip', at(g, 79, 15), 50)).toBe('shore'); // no shore near there
    a.troops = 0;
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 50)).toBe('troops');
    expect(a.gold).toBe(1000);
    expect(g.units.length).toBe(0);
  });

  it('lets a warship sink an invasion fleet', () => {
    const { g, a, b } = strait();
    buildPort(g, b.id, at(g, 50, 15));
    expect(launch(g, b.id, 'Warship', at(g, 44, 15))).toBe('ok');
    run(g, 20);
    const cells = b.cells;
    a.troops = 30_000;
    expect(launch(g, a.id, 'TransportShip', at(g, 52, 15), 100)).toBe('ok');
    const seen: string[] = [];
    for (let i = 0; i < 100; i++) {
      g.step();
      for (const e of g.events) if (e.tick === g.tick - 1) seen.push(e.type);
    }
    expect(seen).toContain('sunk');
    expect(g.units.map((u) => u.def.id)).toEqual(['Warship']);
    expect(b.cells).toBe(cells);
    expect(a.troops).toBeLessThan(5000); // the army went down with the ship
  });

  it('sends trade ships from the ports on their own, pays both ends and stops at war', () => {
    const { g, a, b } = strait();
    buildPort(g, b.id, at(g, 50, 15));
    expect(launch(g, a.id, 'TradeShip', at(g, 29, 15))).toBe('target'); // not for sale
    const gold = [a.gold, b.gold];
    const income = [0, 0];
    let ships = 0;
    for (let i = 0; i < 400; i++) {
      g.step();
      income[0] += a.income;
      income[1] += b.income;
      ships = Math.max(ships, g.units.filter((u) => u.def.trade).length);
    }
    expect(ships).toBeGreaterThanOrEqual(2); // both ports sent one
    const earned = [a.gold - gold[0] - income[0], b.gold - gold[1] - income[1]];
    // Each side: at least its own run (20 + 0.5 per cell) and half of the other side's.
    expect(earned[0]).toBeGreaterThanOrEqual((20 + 0.5 * 19) * 1.5 - 0.01);
    expect(earned[1]).toBeGreaterThanOrEqual((20 + 0.5 * 19) * 1.5 - 0.01);
    g.diplo.hostile(g, a.id, b.id);
    run(g, 120);
    expect(g.units.filter((u) => u.def.trade).length).toBe(0); // war closes the route
  });
});

describe('air force and missiles', () => {
  /** A in the west with every launch site, B in the east; `sam` puts a SAM site next to B's city. */
  function duel(sam: boolean, seed = 1) {
    const g = world(90, 30, undefined, seed);
    const a = human(g, 10, 15, 'A');
    const b = human(g, 70, 15, 'B');
    expect(build(g, a.id, 'MissileSilo', at(g, 10, 15))).toBe('ok');
    expect(build(g, a.id, 'Airfield', at(g, 15, 15))).toBe('ok');
    expect(build(g, b.id, 'City', at(g, 75, 15))).toBe('ok');
    if (sam) expect(build(g, b.id, 'SAMSite', at(g, 70, 15))).toBe('ok');
    run(g, sam ? 150 : 1); // a SAM battery has to be set up first
    return { g, a, b, city: g.buildingAt.get(at(g, 75, 15))! };
  }
  const types = (g: ReturnType<typeof world>) => g.events.map((e) => e.type);

  it('lets a missile burn land, buildings and troops when nothing stops it', () => {
    const { g, a, b, city } = duel(false);
    expect(launch(g, a.id, 'Missile', city.cell)).toBe('ok');
    expect(g.diplo.status(g, a.id, b.id)).toBe('War');
    let troops = b.troops;
    while (g.events.length === 0 && g.tick < 100) {
      troops = b.troops;
      g.step();
    }
    expect(types(g)).toEqual(['explosion']);
    // The land in the blast is free and burnt; the city on it is gone.
    expect(g.owner[city.cell]).toBe(0);
    expect(g.scorched[city.cell]).toBe(1);
    expect(g.buildingAt.has(city.cell)).toBe(false);
    expect(g.owner[at(g, 70, 15)]).toBe(b.id); // outside the small radius
    expect(b.troops).toBeLessThan(troops * 0.99);
    expect(g.units.length).toBe(0);
    // Taken again, it looks like any other land.
    g.setOwner(city.cell, b.id);
    expect(g.scorched[city.cell]).toBe(0);
  });

  it('has a SAM site shoot down missiles and bombers, one per reload', () => {
    const { g, a, b, city } = duel(true);
    const troops = b.troops;
    expect(launch(g, a.id, 'Missile', city.cell)).toBe('ok');
    run(g, 20);
    expect(types(g)).toEqual(['intercept']);
    expect(city.hp).toBe(5);
    expect(b.troops).toBeGreaterThanOrEqual(troops);

    run(g, 100); // reloaded
    expect(launch(g, a.id, 'Bomber', city.cell)).toBe('ok');
    run(g, 35);
    expect(types(g)).toEqual(['intercept']);
    expect(city.hp).toBe(5);

    // Two at once from a silo of level 2: the second one arrives while the SAM site reloads.
    run(g, 300);
    a.gold = 100_000;
    expect(upgrade(g, a.id, at(g, 10, 15))).toBe('ok');
    expect(launch(g, a.id, 'Missile', city.cell)).toBe('ok');
    expect(launch(g, a.id, 'Missile', city.cell)).toBe('ok');
    run(g, 25);
    expect(types(g).sort()).toEqual(['explosion', 'intercept']);
    expect(g.buildingAt.has(city.cell)).toBe(false);
    expect(g.buildingAt.has(at(g, 70, 15))).toBe(true); // a plain missile is too small to reach the battery
  });

  it('makes the hydrogen bomb hard to stop and wide enough to take the battery with it', () => {
    let through = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { g, a, city } = duel(true, seed);
      expect(launch(g, a.id, 'Nuke', city.cell)).toBe('ok');
      run(g, 40);
      if (types(g).includes('nuke')) {
        through++;
        expect(g.buildingAt.has(at(g, 70, 15))).toBe(false);
        expect(g.fallout[city.cell]).toBeGreaterThan(g.tick);
      }
    }
    // A battery stops 35 % of them.
    expect(through).toBeGreaterThan(8);
    expect(through).toBeLessThan(20);
  });

  /** A silo far in the west, B a big block in the east. */
  function mirv(seed = 1) {
    const g = world(200, 60, undefined, seed);
    const a = human(g, 10, 30, 'A');
    const b = human(g, 150, 30, 'B');
    build(g, a.id, 'MissileSilo', at(g, 10, 30));
    for (let y = 5; y < 55; y++) for (let x = 120; x < 180; x++) g.setOwner(at(g, x, y), b.id);
    b.troops = 50_000;
    return { g, a, b };
  }
  const warheadsOf = (g: Game) => g.units.filter((u) => u.def.id === 'Warhead');
  /** Steps until the carrier is gone; returns it as it was last seen. */
  function untilSplit(g: Game) {
    let carrier = g.units.find((u) => u.def.id === 'MIRV')!;
    while (g.units.some((u) => u.def.id === 'MIRV')) {
      carrier = { ...g.units.find((u) => u.def.id === 'MIRV')! };
      g.step();
    }
    return carrier;
  }

  it('sizes the MIRV salvo by the nation', () => {
    expect([0, 1200, 1201, 2000, 4800, 100_000].map(mirvWarheads)).toEqual([12, 12, 13, 20, 48, 80]);
  });

  it('separates a MIRV on the approach into warheads over all of the aimed nation', () => {
    const { g, a, b } = mirv();
    b.gold = 100_000;
    const cities = [[130, 10], [170, 10], [130, 50], [170, 50], [150, 20]].map(([x, y]) => (expect(build(g, b.id, 'City', at(g, x, y))).toBe('ok'), at(g, x, y)));
    for (let y = 2; y < 14; y++) for (let x = 185; x < 197; x++) g.setOwner(at(g, x, y), b.id); // a far-off possession
    expect(launch(g, a.id, 'MIRV', at(g, 80, 30))).toBe('target'); // free land is no target
    expect(launch(g, a.id, 'MIRV', at(g, 150, 30))).toBe('ok');
    const cells = b.cells;
    const count = mirvWarheads(cells);
    const carrier = untilSplit(g);
    expect((carrier.progress + 1) / carrier.steps).toBeGreaterThanOrEqual(MIRV_SPLIT);
    expect(carrier.progress / carrier.steps).toBeLessThan(MIRV_SPLIT);
    const warheads = warheadsOf(g);
    expect(warheads).toHaveLength(count);
    for (const w of warheads) {
      expect(w.from % g.width).toBeLessThan(120); // still short of the border
      expect(g.owner[w.to]).toBe(b.id);
      expect(w.steps).toBeGreaterThanOrEqual(15);
      expect(w.steps).toBeLessThanOrEqual(60);
    }
    expect(new Set(warheads.map((w) => w.to)).size).toBe(count);
    expect(warheads.some((w) => w.to % g.width >= 185)).toBe(true);
    let nukes = 0;
    for (let t = 0; t < 70; t++) {
      g.step();
      nukes += g.events.filter((e) => e.type === 'nuke').length;
    }
    expect(warheadsOf(g)).toHaveLength(0);
    expect(nukes).toBe(0); // every impact is an 'explosion' to see and hear
    // A heavy blow, not the end: about a third of the land, and every building hit is gone.
    expect(1 - b.cells / cells).toBeGreaterThan(0.2);
    expect(1 - b.cells / cells).toBeLessThan(0.4);
    expect(cities.filter((c) => g.scorched[c] === 1 && g.buildingAt.has(c))).toHaveLength(0);
  });

  it('gives the same strike wherever in the nation it is aimed', () => {
    const targets = (x: number, y: number) => {
      const { g, a } = mirv();
      expect(launch(g, a.id, 'MIRV', at(g, x, y))).toBe('ok');
      return g.units[0].to;
    };
    expect(targets(121, 6)).toBe(targets(178, 53));
  });

  it('kills about a third of the army, compared with the same game in peace', () => {
    const troops = (fire: boolean) => {
      const { g, a, b } = mirv();
      if (fire) expect(launch(g, a.id, 'MIRV', at(g, 150, 30))).toBe('ok');
      run(g, 100);
      return b.troops;
    };
    expect(troops(true) / troops(false)).toBeLessThan(0.8);
    expect(troops(true) / troops(false)).toBeGreaterThan(0.55);
  });

  it('gets dearer for everybody with every launch, but not with a refused one', () => {
    const { g, a, b } = mirv();
    const def = unitRegistry.get('MIRV')!;
    expect(launch(g, a.id, 'MIRV', at(g, 80, 30))).toBe('target');
    expect(unitCost(g, b.id, def)).toBe(5000);
    expect(launch(g, a.id, 'MIRV', at(g, 150, 30))).toBe('ok');
    expect(unitCost(g, b.id, def)).toBe(5000 + MIRV_SURCHARGE);
    expect(g.mirvsLaunched).toBe(1);
  });

  it('lets SAM sites pick off most of the warheads near them', () => {
    let fell = 0;
    let all = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { g, a, b } = mirv(seed);
      b.gold = 100_000;
      for (const [x, y] of [[135, 20], [135, 40], [160, 20], [160, 40]]) expect(build(g, b.id, 'SAMSite', at(g, x, y))).toBe('ok');
      run(g, 100); // set up
      expect(launch(g, a.id, 'MIRV', at(g, 150, 30))).toBe('ok');
      const count = mirvWarheads(b.cells);
      let shot = 0;
      for (let t = 0; t < 150; t++) {
        g.step();
        shot += g.events.filter((e) => e.type === 'intercept' && e.tick === g.tick - 1).length;
      }
      expect(shot).toBeLessThan(count);
      fell += shot;
      all += count;
    }
    expect(fell / all).toBeGreaterThan(0.5);
  });

  it('flies in an arc that starts at the base and ends on the target', () => {
    const g = world(90, 30);
    const u = { from: at(g, 10, 20), to: at(g, 70, 20) };
    expect(flightPoint(g, u, 0)).toEqual({ x: 10, y: 20 });
    expect(flightPoint(g, u, 1)).toEqual({ x: 70, y: 20 });
    expect(flightPoint(g, u, 0.5).y).toBeLessThan(12); // bows upwards, both ways
    expect(flightPoint(g, { from: u.to, to: u.from }, 0.5).y).toBeLessThan(12);
    expect(flightPoint(g, { from: at(g, 0, 2), to: at(g, 89, 2) }, 0.5).y).toBe(0); // never leaves the map
  });

  it('plays a MIRV the same way twice', () => {
    const play = () => {
      const { g, a } = mirv(7);
      launch(g, a.id, 'MIRV', at(g, 150, 30));
      run(g, 120);
      return g.hash();
    };
    expect(play()).toBe(play());
  });

  it('follows the house rules: no silo when it is switched off, more start gold and income', () => {
    const terrain = new Uint8Array(60 * 30).fill(Terrain.PLAINS);
    const rules = { startGold: 5000, incomePct: 200, growthPct: 100, disabled: ['MissileSilo', 'MIRV'] };
    const g = new Game(60, 30, terrain, { seed: 1, rules });
    const plain = new Game(60, 30, terrain.slice(), { seed: 1 });
    const f = g.addFaction({ name: 'A', type: 'AI_NATION' }, at(g, 20, 15))!;
    const p = plain.addFaction({ name: 'A', type: 'AI_NATION' }, at(plain, 20, 15))!;
    expect(f.gold - p.gold).toBe(5000);
    expect(build(g, f.id, 'MissileSilo', at(g, 20, 15))).toBe('disabled');
    expect(build(g, f.id, 'City', at(g, 20, 15))).toBe('ok');
    const [g0, p0] = [f.gold, p.gold];
    g.step();
    plain.step();
    expect(f.gold - g0).toBeCloseTo((p.gold - p0) * 2, 5);
  });

  it('stations fighters at an airfield, where they guard the sky around it', () => {
    const { g, a, b } = duel(false);
    build(g, b.id, 'Airfield', at(g, 67, 15));
    const field = g.buildingAt.get(at(g, 67, 15))!;
    expect(launch(g, b.id, 'Fighter', field.cell)).toBe('ok');
    expect(launch(g, b.id, 'Fighter', field.cell)).toBe('ok');
    expect(field.interceptors).toBe(2);
    expect(g.units.length).toBe(0);
    // Sixty percent a shot: out of ten bombers some fall and some get through.
    let shot = 0;
    for (let i = 0; i < 10; i++) {
      launch(g, a.id, 'Bomber', at(g, 70, 12));
      for (let t = 0; t < 40; t++) {
        g.step();
        shot += g.events.filter((e) => e.type === 'intercept' && e.tick === g.tick - 1).length;
      }
    }
    expect(shot).toBeGreaterThan(2);
    expect(shot).toBeLessThan(10);
  });

  it('drops paratroopers behind a river, within range only', () => {
    const g = world(120, 30, (x) => (x === 30 ? WATER : PLAINS));
    const a = human(g, 20, 15, 'A');
    build(g, a.id, 'Airfield', at(g, 20, 15));
    expect(launch(g, a.id, 'Paratrooper', at(g, 110, 15), 50)).toBe('range');
    expect(launch(g, a.id, 'Paratrooper', at(g, 40, 15), 50)).toBe('ok');
    run(g, 120);
    expect(g.owner[at(g, 40, 15)]).toBe(a.id);
    let beyond = 0;
    for (let i = 0; i < g.owner.length; i++) if (g.owner[i] === a.id && i % g.width > 30) beyond++;
    expect(beyond).toBeGreaterThan(50);
  });

  it('turns the target of a nuke into irradiated no-mans-land', () => {
    const { g, a, b, city } = duel(false);
    const centre = at(g, 70, 15);
    const clean = g.cost(centre, NEUTRAL);
    expect(launch(g, a.id, 'Nuke', centre)).toBe('ok');
    run(g, 32);
    expect(types(g)).toEqual(['nuke']);
    expect(b.alive).toBe(false);
    expect(g.owner[centre]).toBe(NEUTRAL);
    expect(g.buildings.includes(city)).toBe(false);
    expect(g.fallout[centre]).toBeGreaterThan(g.tick);
    expect(g.cost(centre, NEUTRAL)).toBe(clean * 3);
    g.tick += FALLOUT_TICKS;
    expect(g.cost(centre, NEUTRAL)).toBe(clean);
  });
});

describe('beachheads', () => {
  it('lets a fresh landing dig in: retaking it costs far more for thirty seconds', () => {
    const { g, a, b } = strait();
    a.troops = 50_000;
    b.troops = 60_000; // strong enough to stand
    const shore = at(g, 50, 15);
    expect(g.land(a.id, shore, 5000)).toBe(true);
    expect(g.owner[shore]).toBe(a.id);
    const near = at(g, 51, 15);
    run(g, 3);
    const fresh = g.cost(shore, a.id);
    expect(g.beachheadAt(near, a.id)).toBe(true);
    run(g, 300);
    expect(g.beachheadAt(near, a.id)).toBe(false);
    expect(fresh).toBeGreaterThan(g.cost(shore, a.id) * 1.5);
    expect(b.alive).toBe(true);
  });

  it('calls a landing off when a treaty partner has taken the shore meanwhile, and the troops come home', () => {
    const { g, a, b } = strait();
    expect(g.diplo.propose(g, a.id, b.id, 'NonAggressionPact') || g.diplo.accept(g, b.id, a.id, 'NonAggressionPact')).toBe(true);
    const troops = a.troops;
    expect(g.land(a.id, at(g, 52, 15), 1000)).toBe(false);
    expect(a.troops).toBe(troops + 1000);
    expect(g.diplo.status(g, a.id, b.id)).toBe('NonAggressionPact');
  });
});

describe('AI and the MIRV', () => {
  it('fires one at a big enemy when its turn comes up', () => {
    const g = world(200, 60);
    const a = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 10, 30))!;
    const b = human(g, 150, 30, 'B');
    a.gold = 100_000;
    expect(build(g, a.id, 'MissileSilo', at(g, 10, 30))).toBe('ok');
    for (let y = 2; y < 58; y++) for (let x = 110; x < 180; x++) g.setOwner(at(g, x, y), b.id);
    g.tick = (31 - a.id + 90) * 20; // the decision's turn: 31 (mod 90)
    g.diplo.hostile(g, a.id, b.id);
    decide(g, a);
    expect(g.units.map((u) => u.def.id)).toContain('MIRV');
  });
});
