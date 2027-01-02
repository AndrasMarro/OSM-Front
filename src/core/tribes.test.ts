import { describe, expect, it } from 'vitest';
import { peaceful, TRIBE_HOARD, tribeWorth } from './faction';
import { NEUTRAL, type Game } from './game';
import { mapRegistry } from './maps/registry';
import { GridProjection } from './maps/projection';
import './maps/presets';
import { createGame } from './setup';
import { Terrain } from './terrain';
import { at, human, run, world } from './testkit';

const tribeAt = (g: Game, x: number, y: number, area?: number, elite = false) => g.addFaction({ name: 'Stamm', type: 'AI_TRIBE', elite, area }, at(g, x, y))!;
const cellsOf = (g: Game, id: number) => [...g.owner.keys()].filter((c) => g.owner[c] === id);
const conquests = (g: Game) => g.events.filter((e) => e.type === 'conquest');

describe('peaceful tribes', () => {
  it('are the tribes that are not elite', () => {
    expect(peaceful({ type: 'AI_TRIBE' })).toBe(true);
    expect(peaceful({ type: 'AI_TRIBE', elite: true })).toBe(false);
    expect(peaceful({ type: 'AI_NATION' })).toBe(false);
  });

  it('claim a connected blob of the asked size, holding about 80 % of its capacity', () => {
    const g = world(60, 40);
    const tribe = tribeAt(g, 30, 20, 100);
    expect(tribe.cells).toBe(100);
    expect(cellsOf(g, NEUTRAL)).toHaveLength(60 * 40 - 100);
    const own = new Set(cellsOf(g, tribe.id));
    const reached = [at(g, 30, 20)];
    for (let i = 0; i < reached.length; i++) g.eachNeighbor(reached[i], (n) => own.has(n) && !reached.includes(n) && reached.push(n));
    expect(reached).toHaveLength(100);
    expect(tribe.troops).toBe(Math.floor(0.8 * g.maxTroops(tribe)));
    expect(g.maxTroops(tribe)).toBe(3000);
  });

  it('find no start on less than four cells', () => {
    const g = world(9, 9, (x, y) => (y === 4 && x >= 3 && x <= 5 ? Terrain.PLAINS : Terrain.WATER));
    expect(g.addFaction({ name: 'Stamm', type: 'AI_TRIBE', area: 30 }, at(g, 4, 4))).toBeNull();
  });

  it('do nothing on open land', () => {
    const g = world(60, 40);
    const tribe = tribeAt(g, 30, 20, 80);
    const before = cellsOf(g, tribe.id);
    for (let i = 0; i < 1200; i++) {
      g.step();
      expect(g.attacks).toHaveLength(0);
    }
    expect(cellsOf(g, tribe.id)).toEqual(before);
    expect(g.buildings).toHaveLength(0);
    expect(tribe.gold).toBeLessThanOrEqual(1200 * (0.1 + 0.0005 * 80) + 1e-6);
  });

  it('do not strike back', () => {
    const g = world(60, 30);
    const me = human(g, 10, 15);
    const tribe = tribeAt(g, 19, 15, 100);
    for (const c of cellsOf(g, NEUTRAL)) if (c % 60 <= 19) g.setOwner(c, me.id);
    me.troops = 20_000;
    expect(g.attack(me.id, tribe.id, 5)).toBe(true);
    for (let i = 0; i < 200; i++) {
      g.step();
      expect(g.attacks.some((a) => a.attacker === tribe.id)).toBe(false);
    }
  });

  it('cost about twice as much as free land', () => {
    const g = world(60, 40);
    const tribe = tribeAt(g, 30, 20, 100);
    const ratio = g.cost(at(g, 30, 20), tribe.id) / g.cost(0, NEUTRAL);
    expect(ratio).toBeGreaterThanOrEqual(1.7);
    expect(ratio).toBeLessThanOrEqual(2.5);
  });
});

describe('loot', () => {
  /** A tribe and a player; without stepping there is no income, so every gold piece gained is loot. */
  const conquer = (elite: boolean, incomePct = 100) => {
    const g = world(40, 20, undefined, 1, { incomePct });
    const me = human(g, 5, 10);
    const tribe = tribeAt(g, 30, 10, 50, elite);
    const cells = cellsOf(g, tribe.id);
    const gold = me.gold;
    for (const c of cells) expect(g.land(me.id, c, 1_000_000)).toBe(true);
    return { g, me, tribe, n: cells.length, got: me.gold - gold, last: cells[cells.length - 1] };
  };

  it('pays a peaceful tribe per cell and a prize, once', () => {
    const { g, me, tribe, n, got, last } = conquer(false);
    expect(got).toBe(0.5 * n + 40);
    expect(tribe.alive).toBe(false);
    expect(conquests(g)).toEqual([expect.objectContaining({ owner: me.id, loser: tribe.id, gold: 40, cell: last })]);
  });

  it('pays more for an elite tribe', () => {
    const { n, got } = conquer(true);
    expect(got).toBe(n + 300);
  });

  it('follows the income rule', () => {
    const { g, n, got } = conquer(false, 200);
    expect(got).toBe(n + 80);
    expect(conquests(g)[0].gold).toBe(80);
  });

  it('pays the same when the last cells are swallowed as a pocket', () => {
    const g = world(12, 12);
    const me = human(g, 2, 2);
    const tribe = tribeAt(g, 8, 8);
    const keep = [at(g, 4, 6), at(g, 5, 6), at(g, 6, 6)];
    for (let c = 0; c < g.owner.length; c++) g.setOwner(c, keep.includes(c) ? tribe.id : me.id);
    const gold = me.gold;
    expect(g.land(me.id, keep[0], 1_000_000)).toBe(true);
    g.step();
    expect(tribe.cells).toBe(0);
    expect(me.gold - gold - me.income).toBeCloseTo(0.5 * 3 + 40);
    expect(conquests(g)).toEqual([expect.objectContaining({ owner: me.id, loser: tribe.id, gold: 40 })]);
  });

  it('pays nobody for a tribe wiped out by a strike', () => {
    const g = world(40, 20);
    const me = human(g, 5, 10);
    const tribe = tribeAt(g, 30, 10, 50);
    const gold = me.gold;
    for (const c of cellsOf(g, tribe.id)) g.setOwner(c, NEUTRAL);
    g.buryIfGone(tribe.id);
    expect(me.gold).toBe(gold);
    expect(conquests(g)).toHaveLength(0);
  });

  it('reports a fallen nation without a prize', () => {
    const g = world(40, 20);
    const me = human(g, 5, 10);
    const other = human(g, 30, 10, 'B');
    const gold = me.gold;
    for (const c of cellsOf(g, other.id)) g.land(me.id, c, 1_000_000);
    expect(me.gold).toBe(gold);
    expect(conquests(g)).toEqual([expect.objectContaining({ owner: me.id, loser: other.id, gold: 0 })]);
  });
});

describe('hoard', () => {
  it('fills up to TRIBE_HOARD and then stops', () => {
    const g = world(60, 40);
    const tribe = tribeAt(g, 30, 20, 100);
    tribe.gold = TRIBE_HOARD - 0.1;
    run(g, 50);
    expect(tribe.gold).toBe(TRIBE_HOARD);
  });

  it('goes to the conqueror cell by cell, the rest with the last one, and tribeWorth says how much that is', () => {
    const g = world(300, 20);
    const me = human(g, 5, 10);
    const tribe = tribeAt(g, 30, 10, 50);
    tribe.gold = 500;
    const worth = tribeWorth(g, tribe);
    expect(worth).toBe(500 + 0.5 * 50 + 40);
    const gold = me.gold;
    const cells = cellsOf(g, tribe.id);
    g.setOwner(cells[0], NEUTRAL); // one cell less to loot, the hoard stays whole
    g.setOwner(cells[0], tribe.id);
    for (const c of cells) if (g.owner[c] === tribe.id) g.land(me.id, c, 1_000_000);
    expect(tribe.cells).toBe(0);
    expect(me.gold - gold).toBeCloseTo(worth);
    expect(conquests(g)[0].gold).toBeGreaterThanOrEqual(40);
  });
});

describe('AI nations and peaceful tribes', () => {
  /** Nation and tribe share the whole map: no free land is left. */
  const full = () => {
    const g = world(30, 12);
    const ai = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 6, 6))!;
    const tribe = tribeAt(g, 24, 6, 60);
    for (const c of cellsOf(g, NEUTRAL)) g.setOwner(c, ai.id);
    ai.troops = 20_000;
    return { g, ai, tribe };
  };

  it('take a bordering one once no free land is left', () => {
    const { g, tribe } = full();
    g.diplo.setEmbargo(1, tribe.id, true); // no trade agreement in the way
    run(g, 400);
    expect(tribe.alive).toBe(false);
  });

  it('leave a trading partner to the ordinary rules of war', () => {
    const { g, ai, tribe } = full();
    ai.aggression = 0; // no war of choice: only looting could reach the tribe
    expect(g.diplo.propose(g, ai.id, tribe.id, 'TradeAgreement')).toBe(true);
    run(g, 400);
    expect(tribe.cells).toBe(60);
  });
});

describe('tribes of a map', () => {
  const pack = mapRegistry.get('Europe')!;
  const proj = new GridProjection(pack.bbox, 256);
  const terrain = new Uint8Array(proj.width * proj.height).map((_, i) => (i % 5 === 0 ? Terrain.MOUNTAIN : Terrain.PLAINS));

  it('are spread over all the land, the empty corners included', () => {
    const g = createGame(pack, proj, terrain, 1);
    const tribes = g.factions.filter((f) => f.id > 0 && f.type === 'AI_TRIBE');
    for (let qx = 0; qx < 2; qx++) for (let qy = 0; qy < 2; qy++) {
      expect(tribes.filter((f) => Math.floor((2 * f.sumX) / f.cells / g.width) === qx && Math.floor((2 * f.sumY) / f.cells / g.height) === qy).length).toBeGreaterThan(tribes.length / 10);
    }
  });

  it('are many, small and rarely elite', () => {
    const g = createGame(pack, proj, terrain, 1);
    const tribes = g.factions.filter((f) => f.id > 0 && f.type === 'AI_TRIBE');
    expect(tribes.length).toBeGreaterThan(200);
    const share = tribes.filter((f) => f.elite).length / tribes.length;
    expect(share).toBeGreaterThanOrEqual(0.03);
    expect(share).toBeLessThanOrEqual(0.08);
    const areas = tribes.filter(peaceful).map((f) => f.cells);
    expect(Math.min(...areas)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...areas)).toBeLessThanOrEqual(3 * 199); // up to three times as wide in empty country
    expect(new Set(areas).size).toBeGreaterThan(40);
  });
});
