import { describe, expect, it } from 'vitest';
import { execute } from './commands';
import { isLand, Terrain } from './terrain';
import { at, human, run, world, buildPort } from './testkit';
import { launch, planLaunch, unitRegistry, type Unit } from './units';

const { WATER, PLAINS } = Terrain;

/** West coast x<30, sea x 30..49, east coast x>=50, two harbours. */
function harbours() {
  const g = world(80, 30, (x) => (x >= 30 && x < 50 ? WATER : PLAINS));
  const a = human(g, 24, 15, 'A');
  const b = human(g, 60, 15, 'B');
  for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) g.setOwner(at(g, x, y), a.id);
  for (let y = 0; y < 30; y++) for (let x = 50; x < 80; x++) g.setOwner(at(g, x, y), b.id);
  buildPort(g, a.id, at(g, 29, 15));
  buildPort(g, b.id, at(g, 50, 15));
  return { g, a, b };
}

const tradeShipOf = (g: ReturnType<typeof world>, owner: number, x: number): Unit => {
  const path = [];
  for (let c = x; c <= 48; c++) path.push(at(g, c, 15));
  return { id: g.nextId++, def: unitRegistry.get('TradeShip')!, owner, hp: 1, troops: 0, targetOwner: 0, from: at(g, 29, 15), to: at(g, 50, 15), path, progress: 0, steps: 0, x, y: 15, readyAt: 0, level: 1, centre: -1, idleUntil: 0, hunt: 0 };
};

describe('troop capacity', () => {
  it('gives land diminishing returns beyond the knee, and a city adds 25000', () => {
    const g = world(60, 60);
    const f = human(g, 30, 30);
    const r = g.capacityKnee;
    expect(r).toBe(60_000);
    f.capacity = 5000;
    expect(g.landCapacity(f)).toBe(5000); // small factions are unchanged
    f.capacity = 4 * r;
    const small = g.landCapacity(f);
    f.capacity = 40 * r;
    const big = g.landCapacity(f);
    expect(big).toBeLessThan(4 * small); // 10x the land, less than 4x the capacity
    f.capacity = r;
    expect(g.landCapacity(f)).toBe(r); // continuous at the knee
    f.capacity = 0;
    f.cityCapacity = 25000;
    expect(g.maxTroops(f)).toBe(3000 + 25000);
  });

  it('lets troops above the cap melt away instead of piling up', () => {
    const g = world(60, 60);
    const f = human(g, 30, 30);
    const max = g.maxTroops(f);
    f.troops = 3 * max;
    run(g, 300);
    expect(f.troops).toBeLessThan(1.2 * g.maxTroops(f));
    expect(f.troops).toBeGreaterThanOrEqual(g.maxTroops(f));
  });
});

describe('warships', () => {
  it('can be launched to any reachable water cell in range', () => {
    const { g, a } = harbours();
    for (const [x, y] of [[31, 2], [49, 28], [40, 15], [45, 1]]) {
      const plan = planLaunch(g, a.id, 'Warship', at(g, x, y));
      expect(typeof plan).not.toBe('string');
      if (typeof plan !== 'string') expect(plan.to).toBe(at(g, x, y));
    }
    expect(launch(g, a.id, 'Warship', at(g, 45, 5))).toBe('ok');
    expect(g.units[0].centre).toBe(at(g, 45, 5));
  });

  it('sinks a hostile warship in range - even without a declared war', () => {
    const { g, a, b } = harbours();
    expect(launch(g, a.id, 'Warship', at(g, 42, 15))).toBe('ok');
    expect(launch(g, b.id, 'Warship', at(g, 46, 15))).toBe('ok');
    g.units[0].hp = 20;
    run(g, 150);
    expect(g.units.some((u) => u.owner === b.id && u.def.guns)).toBe(false);
    expect(g.units.some((u) => u.owner === a.id && u.def.guns)).toBe(true);
  });

  it('seizes the trade ship of a non-allied faction, and leaves an ally alone', () => {
    const gains: number[] = [];
    for (const allied of [false, true]) {
      const { g, a, b } = harbours();
      expect(launch(g, b.id, 'Warship', at(g, 40, 15))).toBe('ok');
      run(g, 40);
      if (allied) {
        g.diplo.propose(g, a.id, b.id, 'Alliance');
        g.diplo.accept(g, b.id, a.id, 'Alliance');
        expect(g.diplo.allied(a.id, b.id)).toBe(true);
      }
      const ship = tradeShipOf(g, a.id, 31);
      g.units.push(ship);
      const gold = b.gold;
      run(g, 20);
      expect(g.units.includes(ship)).toBe(allied);
      gains.push(b.gold - gold);
    }
    expect(gains[0] - gains[1]).toBeGreaterThan(25); // the cargo, over and above the income
  });

  it('roams its patrol area while idle, and hunts a hostile ship that comes close', () => {
    const { g, a, b } = harbours();
    expect(launch(g, a.id, 'Warship', at(g, 40, 15))).toBe('ok');
    const w = g.units[0];
    run(g, 40);
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) {
      g.step();
      seen.add(Math.floor(w.y) * g.width + Math.floor(w.x));
      expect(g.terrain[Math.floor(w.y) * g.width + Math.floor(w.x)]).toBe(WATER);
    }
    expect(seen.size).toBeGreaterThan(5);
    // A hostile transport sails by out of gun range: the warship turns towards it.
    const transport: Unit = { ...tradeShipOf(g, b.id, 31), def: unitRegistry.get('TransportShip')!, path: [at(g, 49, 4), at(g, 49, 5)], x: 49, y: 4, progress: 0 };
    Object.assign(w, { x: 45, y: 10, centre: at(g, 45, 10), path: [at(g, 45, 10)], progress: 0, to: at(g, 45, 10) });
    g.units.push(transport);
    transport.path = Array.from({ length: 12 }, (_, i) => at(g, 49 - i, 4));
    run(g, 12);
    expect(w.hunt === transport.id || transport.hp <= 0).toBe(true);
  });

  it('never lies idle on patrol, and leaves the enemy shore alone', () => {
    const { g, a, b } = harbours();
    g.diplo.hostile(g, a.id, b.id);
    expect(launch(g, a.id, 'Warship', at(g, 48, 15))).toBe('ok');
    const w = g.units[0];
    run(g, 80);
    b.lastAttacker = 0;
    const port = g.buildingAt.get(at(g, 50, 15))!;
    let still = 0;
    let longest = 0;
    let last = w.progress;
    for (let i = 0; i < 400; i++) {
      g.step();
      still = w.progress === last ? still + 1 : 0;
      last = w.progress;
      longest = Math.max(longest, still);
      expect(g.events.some((e) => e.type === 'hit')).toBe(false);
    }
    expect(longest).toBeLessThan(25);
    expect(port.hp).toBe(port.def.hp);
  });

  it('is re-stationed by moveWarship, which only accepts own warships and water', () => {
    const { g, a, b } = harbours();
    expect(launch(g, a.id, 'Warship', at(g, 40, 15))).toBe('ok');
    run(g, 40);
    const w = g.units[0];
    expect(execute(g, a.id, { type: 'moveWarship', unit: w.id, cell: at(g, 45, 25) })).toBe('ok');
    expect(w.centre).toBe(at(g, 45, 25));
    run(g, 80);
    expect(Math.abs(w.y - 25)).toBeLessThan(21);
    expect(w.to).not.toBe(at(g, 40, 15));
    expect(execute(g, b.id, { type: 'moveWarship', unit: w.id, cell: at(g, 45, 25) })).toBe('target');
    expect(execute(g, a.id, { type: 'moveWarship', unit: w.id, cell: at(g, 10, 10) })).toBe('target');
    expect(isLand(g.terrain[at(g, 10, 10)])).toBe(true);
    expect(execute(g, a.id, { type: 'moveWarship', unit: 999, cell: at(g, 45, 25) })).toBe('target');
    expect(execute(g, a.id, { type: 'moveWarship', unit: -1, cell: 5 })).toBe('refused');
  });
});

describe('AI sea invasions', () => {
  /** Island 1 (x 2..19) is the AI's whole land; island 2 (x 35..54) lies across 15 cells of sea. */
  const islands = (second: 'free' | 'rival') => {
    const g = world(60, 20, (x, y) => (y >= 2 && y < 18 && ((x >= 2 && x < 20) || (x >= 35 && x < 55)) ? PLAINS : WATER));
    const ai = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 10, 10))!;
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) if (g.isFreeLand(at(g, x, y))) g.setOwner(at(g, x, y), ai.id);
    ai.gold = 5000;
    ai.troops = 20_000;
    const rival = second === 'rival' ? g.addFaction({ name: 'Rivale', type: 'AI_TRIBE' }, at(g, 50, 10))! : null;
    if (rival) {
      for (let y = 0; y < 20; y++) for (let x = 35; x < 60; x++) if (g.isFreeLand(at(g, x, y))) g.setOwner(at(g, x, y), rival.id);
      rival.troops = 100;
    }
    return { g, ai, rival };
  };

  it.each(['free', 'rival'] as const)('crosses the water when its island is full (%s land across)', (second) => {
    const { g, ai } = islands(second);
    let landed = false;
    for (let i = 0; i < 3000 && !landed; i++) {
      g.step();
      for (let c = 0; c < g.owner.length; c++) if (c % g.width >= 35 && g.owner[c] === ai.id) landed = true;
    }
    expect(landed).toBe(true);
    expect(g.buildings.some((b) => b.owner === ai.id && b.def.id === 'Port')).toBe(true);
    run(g, 600);
    expect(g.units.filter((u) => u.def.carriesTroops).length).toBeLessThanOrEqual(2); // nothing stuck at sea
  });
});
