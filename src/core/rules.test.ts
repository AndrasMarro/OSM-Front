import { describe, expect, it } from 'vitest';
import { build, buildingRegistry, PRICE_STEPS, price, sell, sellValue, SPACING, upgrade } from './buildings';
import { execute, type Command } from './commands';
import { NEUTRAL, type Game } from './game';
import { mapRegistry } from './maps/registry';
import { GridProjection } from './maps/projection';
import './maps/presets';
import { createGame } from './setup';
import { Terrain } from './terrain';
import { at, buildPort, human, run, world } from './testkit';
import { launch, sellUnitValue, unitRegistry } from './units';

/** Land in the west and in the east, sea between them; `land` adds more. */
const sea = (land: (x: number, y: number) => boolean = () => false) => world(60, 30, (x, y) => (x < 20 || x >= 40 || land(x, y) ? Terrain.PLAINS : Terrain.WATER));
const owned = (g: Game, id: number, cells: number[]) => cells.filter((c) => g.owner[c] === id).length;
const block = (g: Game, x: number, y: number, w: number, h: number) => Array.from({ length: w * h }, (_, i) => at(g, x + (i % w), y + Math.floor(i / w)));

describe('a port being set up', () => {
  it('is no base and no trading place for 150 ticks', () => {
    const g = sea();
    const a = human(g, 10, 15, 'A');
    const b = human(g, 50, 15, 'B');
    for (const [f, x] of [[a, 19], [b, 40]] as const) {
      for (let c = 0; c < g.owner.length; c++) if (g.isFreeLand(c) && c % 60 < 20 === x < 20) g.setOwner(c, f.id);
      expect(build(g, f.id, 'Port', at(g, x, 15))).toBe('ok');
    }
    expect(launch(g, a.id, 'Warship', at(g, 30, 15))).toBe('arming');
    run(g, 150);
    expect(g.units).toHaveLength(0);
    let traded = false;
    for (let i = 0; i < 250; i++) (g.step(), (traded ||= g.units.some((u) => u.def.trade)));
    expect(traded).toBe(true);
    expect(launch(g, a.id, 'Warship', at(g, 30, 15))).toBe('ok');
  });
});

describe('selling', () => {
  const setup = () => {
    const g = sea();
    const a = human(g, 10, 15, 'A');
    const b = human(g, 50, 15, 'B');
    for (const c of block(g, 0, 0, 20, 30)) g.setOwner(c, a.id);
    return { g, a, b };
  };

  it('pays half of the base price and the upgrades, never more than was paid', () => {
    const { g, a } = setup();
    a.bonus = { ...a.bonus, navalDiscountPct: 20 };
    const before = a.gold;
    expect(buildPort(g, a.id, at(g, 19, 15))).toBe('ok');
    expect(upgrade(g, a.id, at(g, 19, 15))).toBe('ok');
    expect(upgrade(g, a.id, at(g, 19, 15))).toBe('ok');
    const paid = before - a.gold;
    const value = sellValue(g, a.id, g.buildings[0]);
    expect(value).toBe(450 * 4 * 0.8 * 0.5);
    expect(value).toBeLessThanOrEqual(paid);
    expect(execute(g, a.id, { type: 'sell', cell: at(g, 19, 15) })).toBe('ok');
    expect(a.gold).toBe(before - paid + value);
    expect(g.buildings).toHaveLength(0);
  });

  it('refuses what is not yours and what is malformed', () => {
    const { g, a, b } = setup();
    expect(build(g, a.id, 'City', at(g, 10, 10))).toBe('ok');
    expect(buildPort(g, a.id, at(g, 19, 15))).toBe('ok');
    expect(launch(g, a.id, 'Warship', at(g, 30, 15))).toBe('ok');
    const ship = g.units[0].id;
    expect(execute(g, b.id, { type: 'sell', cell: at(g, 10, 10) })).toBe('place');
    expect(sell(g, a.id, at(g, 3, 3))).toBe('place');
    expect(execute(g, b.id, { type: 'sellUnit', unit: ship })).toBe('target');
    for (const cmd of [{ type: 'sell', cell: -1 }, { type: 'sell' }, { type: 'sellUnit', unit: 'x' }, { type: 'sellUnit', unit: 1.5 }]) expect(execute(g, a.id, cmd as unknown as Command)).toBe('refused');
    const gold = a.gold;
    const value = sellUnitValue(g, a.id, g.units[0]);
    expect(value).toBe(unitRegistry.get('Warship')!.cost / 2);
    expect(execute(g, a.id, { type: 'sellUnit', unit: ship })).toBe('ok');
    expect(execute(g, a.id, { type: 'sellUnit', unit: ship })).toBe('target');
    expect(a.gold).toBe(gold + value);
    expect(g.units).toHaveLength(0);
  });

  it('is switched off in provinces mode', () => {
    const g = world(40, 20, undefined, 1, { mode: 'provinces' });
    const a = human(g, 5, 10);
    expect(execute(g, a.id, { type: 'sell', cell: 0 })).toBe('disabled');
    expect(execute(g, a.id, { type: 'sellUnit', unit: 1 })).toBe('disabled');
  });

  it('building prices stop rising after eight of a kind', () => {
    const g = world(120, 20);
    const a = human(g, 5, 10);
    for (let c = 0; c < g.owner.length; c++) g.setOwner(c, a.id);
    for (let i = 0; i < PRICE_STEPS + 2; i++) expect(build(g, a.id, 'City', at(g, 2 + 10 * i, 10))).toBe('ok');
    expect(price(g, a.id, buildingRegistry.get('City')!)).toBe((600 * (2 + PRICE_STEPS)) / 2);
  });
});

describe('small islands', () => {
  it('an islet follows the coast next to it, without troops', () => {
    const g = sea((x, y) => x >= 24 && x < 26 && y >= 14 && y < 16);
    const islet = block(g, 24, 14, 2, 2);
    const a = human(g, 10, 15, 'A');
    const b = human(g, 50, 15, 'B');
    for (const c of block(g, 15, 0, 5, 30)) g.setOwner(c, a.id);
    run(g, 11);
    expect(owned(g, a.id, islet)).toBe(4);
    const troops = b.troops;
    for (const c of block(g, 15, 0, 5, 30)) g.setOwner(c, b.id);
    run(g, 11);
    expect(owned(g, b.id, islet)).toBe(4);
    expect(b.troops).toBeGreaterThanOrEqual(troops);
  });

  it('an islet stays with a third party, and where something is built on it', () => {
    const g = sea((x, y) => x >= 24 && x < 26 && y >= 14 && y < 16);
    const islet = block(g, 24, 14, 2, 2);
    const a = human(g, 10, 15, 'A');
    const b = human(g, 50, 15, 'B');
    for (const c of islet) g.setOwner(c, b.id);
    for (const c of block(g, 15, 0, 5, 30)) g.setOwner(c, a.id);
    run(g, 11);
    expect(owned(g, b.id, islet)).toBe(4);
  });

  it('a landing takes a small free island in one go and the survivors go home', () => {
    const g = sea((x, y) => x >= 28 && x < 33 && y >= 13 && y < 18);
    const a = human(g, 10, 15, 'A');
    const troops = a.troops;
    expect(g.land(a.id, at(g, 28, 15), 2000)).toBe(true);
    expect(owned(g, a.id, block(g, 28, 13, 5, 5))).toBe(25);
    expect(g.attacks).toHaveLength(0);
    expect(a.troops).toBeGreaterThan(troops);
  });

  it('a landing takes a peaceful tribe on a small island with its hoard', () => {
    const g = sea((x, y) => x >= 28 && x < 33 && y >= 13 && y < 18);
    const a = human(g, 10, 15, 'A');
    const tribe = g.addFaction({ name: 'Stamm', type: 'AI_TRIBE', area: 25 }, at(g, 30, 15))!;
    tribe.gold = 200;
    const gold = a.gold;
    expect(g.land(a.id, at(g, 28, 15), 20_000)).toBe(true);
    expect(tribe.alive).toBe(false);
    expect(a.gold - gold).toBeCloseTo(200 + 25 * 0.5 + 40);
  });

  it('against a nation it stays an ordinary attack, which finishes the island', () => {
    const g = sea((x, y) => x >= 28 && x < 30 && y >= 14 && y < 16);
    const a = human(g, 10, 15, 'A');
    const b = human(g, 50, 15, 'B');
    const isle = block(g, 28, 14, 2, 2);
    for (const c of isle) g.setOwner(c, b.id);
    b.troops = 1000;
    expect(g.land(a.id, isle[0], 5000)).toBe(true);
    expect(owned(g, b.id, isle)).toBe(3);
    run(g, 100);
    expect(owned(g, a.id, isle)).toBe(4);
  });

  it('a transport aimed at the water near a tiny island finds its shore', () => {
    const g = sea((x, y) => x === 30 && y === 15);
    const a = human(g, 10, 15, 'A');
    for (const c of block(g, 15, 0, 5, 30)) g.setOwner(c, a.id);
    expect(buildPort(g, a.id, at(g, 19, 15))).toBe('ok');
    expect(launch(g, a.id, 'TransportShip', at(g, 32, 16), 50)).toBe('ok');
    expect(g.units[0].to).toBe(at(g, 30, 15));
    run(g, 100);
    expect(g.owner[at(g, 30, 15)]).toBe(a.id);
    expect(g.owner[at(g, 29, 15)]).toBe(NEUTRAL);
  });
});

describe('real cities of a game', () => {
  it('are few enough and far enough apart that each can be built', () => {
    const pack = mapRegistry.get('Europe')!;
    const proj = new GridProjection(pack.bbox, 512);
    const g = createGame(pack, proj, new Uint8Array(proj.width * proj.height).fill(Terrain.PLAINS), 1);
    expect(g.cities.length).toBeGreaterThanOrEqual(40);
    expect(g.cities.length).toBeLessThanOrEqual(160);
    for (const a of g.cities) {
      for (const b of g.cities) if (a !== b) expect(Math.max(Math.abs((a.cell % g.width) - (b.cell % g.width)), Math.abs(Math.floor(a.cell / g.width) - Math.floor(b.cell / g.width)))).toBeGreaterThan(2 * SPACING);
    }
  });
});
