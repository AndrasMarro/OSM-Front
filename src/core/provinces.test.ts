import { describe, expect, it } from 'vitest';
import { execute } from './commands';
import { DEFAULT_RULES, Game, NEUTRAL } from './game';
import { GridProjection } from './maps/projection';
import { breakingPoint, outnumbers, setProvinceOwner, type Province } from './provinces';
import { boardTerrain } from './setup';
import { Terrain } from './terrain';
import { at, human, run, world } from './testkit';

const rules = { mode: 'provinces' as const };
/** 46 columns of mainland, a 4-cell strait, a 6x6 island, a 2x2 island and a single cell. */
const archipelago = (gap = 4) => (x: number, y: number) => {
  if (x < 46) return Terrain.PLAINS;
  const ix = x - 46 - gap;
  if (ix >= 0 && ix < 6 && y >= 5 && y < 11) return Terrain.PLAINS;
  if (x >= 56 && x < 58 && y >= 20 && y < 22) return Terrain.PLAINS;
  if (x === 58 && y === 30) return Terrain.PLAINS;
  return Terrain.WATER;
};
const pm = (g: ReturnType<typeof world>) => g.provinces!;

describe('province map', () => {
  it('shares nothing between two games on one terrain array, and a board from the cache equals a fresh one', () => {
    const first = world(60, 40, archipelago(), 1, rules);
    const { terrain } = first;
    const play = (t: Uint8Array, name: string) => new Game(60, 40, t, { seed: 1, rules: { ...DEFAULT_RULES, ...rules }, cities: [{ cell: at(first, 52, 7), name, tier: 1 }] });
    const a = play(terrain, 'Alpha');
    const b = play(terrain, 'Beta');
    const fresh = play(terrain.slice(), 'Beta');
    expect(pm(b).cellProvince).toBe(pm(a).cellProvince);
    expect(pm(fresh).cellProvince).not.toBe(pm(a).cellProvince);
    expect(pm(b)).toEqual(pm(fresh));
    expect(b.rng()).toBe(fresh.rng());

    const island = pm(a).cellProvince[at(a, 52, 7)];
    setProvinceOwner(a, pm(a).provinces[island], human(a, 10, 10).id);
    pm(a).provinces[island].troops = 99;
    pm(a).regions[0].name = 'Umbenannt';
    expect(pm(a).provinces[island].name).toBe('Alpha');
    expect(pm(b)).toEqual(pm(fresh));
    // A later game starts clean, with its own city names.
    expect(pm(play(terrain, 'Gamma')).provinces[island]).toMatchObject({ name: 'Gamma', owner: 0 });
  });
  it('covers all land, and gives bigger islands a province of their own', () => {
    const g = world(60, 40, archipelago(), 1, rules);
    const { cellProvince: cp, provinces } = pm(g);
    for (let c = 0; c < cp.length; c++) {
      const land = g.terrain[c] !== Terrain.WATER;
      expect(cp[c] >= 0, `cell ${c % 60},${Math.floor(c / 60)}`).toBe(land);
    }
    expect(provinces.length).toBeGreaterThanOrEqual(16);
    for (const p of provinces) {
      expect(p.cells.length).toBeGreaterThanOrEqual(12);
      expect(cp[p.label]).toBe(p.id);
      expect(p.troops).toBeGreaterThanOrEqual(1);
      expect(p.troops).toBeLessThanOrEqual(3);
    }
    const island = cp[at(g, 52, 7)];
    expect(provinces[island].cells.length).toBeGreaterThanOrEqual(36);
    expect(cp[at(g, 10, 10)]).not.toBe(island);
  });

  it('has symmetric, sorted borders and a sea link across a narrow strait', () => {
    const g = world(60, 40, archipelago(), 1, rules);
    for (const p of pm(g).provinces) {
      expect(p.neighbors).toEqual([...p.neighbors].sort((a, b) => a - b));
      for (const n of p.neighbors) expect(pm(g).provinces[n].neighbors).toContain(p.id);
    }
    const island = pm(g).provinces[pm(g).cellProvince[at(g, 52, 7)]];
    expect(island.neighbors.length).toBeGreaterThan(0);
    expect(island.sea).toEqual(island.neighbors);
  });

  it('gives islets to the coast they lie off, makes an archipelago one province, and a remote rock part of the nearest one', () => {
    // Mainland; a 2x2 islet 5 cells off it; far out four 3x3 islands with gaps of 3; and a lone rock.
    const isle = (x: number, y: number, x0: number, y0: number, s: number) => x >= x0 && x < x0 + s && y >= y0 && y < y0 + s;
    const group = [[70, 5], [76, 5], [70, 11], [76, 11]];
    const g = world(100, 40, (x, y) => (x < 46 || isle(x, y, 51, 20, 2) || group.some(([a, b]) => isle(x, y, a, b, 3)) || isle(x, y, 90, 36, 1) ? Terrain.PLAINS : Terrain.WATER), 1, rules);
    const { provinces, cellProvince: cp } = pm(g);
    expect(cp[at(g, 51, 20)]).toBe(cp[at(g, 45, 20)]);
    const chain = cp[at(g, 71, 6)];
    expect(group.map(([x, y]) => cp[at(g, x, y)])).toEqual([chain, chain, chain, chain]);
    expect(provinces[chain].cells.length).toBe(37);
    expect(provinces[chain].sea.length).toBeGreaterThan(0);
    // Its piece stands on one of the four, not on the rock or in the sea.
    expect(group.some(([x, y]) => isle(provinces[chain].label % 100, Math.floor(provinces[chain].label / 100), x, y, 3))).toBe(true);
    expect(cp[at(g, 90, 36)]).toBe(chain);
  });

  it('leaves no island cut off: the pieces of the board are joined by their shortest ways over the sea', () => {
    // Mainland, an island 16 cells off its coast, and a second one 14 cells beyond that: all far over the usual reach.
    const isle = (x: number, y: number, x0: number, y0: number) => x >= x0 && x < x0 + 6 && y >= y0 && y < y0 + 6;
    const g = world(100, 40, (x, y) => (x < 46 || isle(x, y, 62, 5) || isle(x, y, 82, 25) ? Terrain.PLAINS : Terrain.WATER), 1, rules);
    const { provinces, cellProvince: cp } = pm(g);
    const seen = new Set([0]);
    for (const id of seen) for (const n of provinces[id].neighbors) seen.add(n);
    expect(seen.size).toBe(provinces.length);
    const near = provinces[cp[at(g, 64, 7)]];
    const outer = provinces[cp[at(g, 84, 27)]];
    expect(near.sea).toContain(outer.id);
    // Two ways out where there is a second one of similar length; never a web of links across the map.
    expect(near.sea.length).toBeGreaterThanOrEqual(2);
    for (const p of [near, outer]) {
      expect(p.sea.length).toBeLessThanOrEqual(4);
      for (const n of p.sea) expect(provinces[n].sea).toContain(p.id);
    }
  });

  it('groups provinces into regions with a bonus, and is deterministic', () => {
    const a = world(60, 40, archipelago(), 7, rules);
    const b = world(60, 40, archipelago(), 7, rules);
    expect(Array.from(a.provinces!.cellProvince)).toEqual(Array.from(b.provinces!.cellProvince));
    expect(a.provinces!.provinces.map((p) => [p.neighbors, p.troops])).toEqual(b.provinces!.provinces.map((p) => [p.neighbors, p.troops]));
    const { regions, provinces } = a.provinces!;
    expect(regions.length).toBeGreaterThanOrEqual(2);
    expect(regions.reduce((n, r) => n + r.provinces.length, 0)).toBe(provinces.length);
    for (const r of regions) {
      const rim = r.provinces.filter((id) => provinces[id].neighbors.some((m) => provinces[m].region !== r.id)).length;
      expect(r.bonus).toBe(Math.max(1, Math.floor((r.provinces.length + rim + 1) / 3)));
      for (const id of r.provinces) expect(provinces[id].region).toBe(r.id);
    }
  });

  it('names provinces after real cities inside them', () => {
    const t = new Uint8Array(60 * 40).fill(Terrain.PLAINS);
    const g = new Game(60, 40, t, { seed: 1, rules: { ...DEFAULT_RULES, ...rules }, cities: [{ cell: 10 * 60 + 10, name: 'Teststadt', tier: 1 }] });
    const p = g.provinces!;
    expect(p.provinces[p.cellProvince[10 * 60 + 10]].name).toBe('Teststadt');
    expect(p.regions[p.provinces[p.cellProvince[10 * 60 + 10]].region].name).toBe('Teststadt');
    expect(p.provinces.filter((q) => q.name.startsWith('Provinz ')).length).toBe(p.provinces.length - 1);
  });
});

describe('provinces mode', () => {
  const game = (seed = 1) => world(60, 40, () => Terrain.PLAINS, seed, rules);
  const pair = (g: ReturnType<typeof game>) => {
    const a = human(g, 5, 20);
    const b = human(g, 50, 20);
    const provinces = pm(g).provinces;
    const own = (f: { id: number }) => provinces.filter((p) => p.owner === f.id);
    return { a, b, provinces, pa: own(a)[0], pb: own(b)[0] };
  };
  const adjacent = (g: ReturnType<typeof game>, p: Province, owner: number) => pm(g).provinces.find((q) => p.neighbors.includes(q.id) && q.owner === owner)!;

  it('starts a nation on its province with 5 troops and 3 in reserve; a second one takes the nearest free province; no tribes', () => {
    const g = game();
    const a = human(g, 5, 20);
    const first = pm(g).provinces.find((p) => p.owner === a.id)!;
    expect(first.troops).toBe(5);
    expect(a.reserve).toBe(3);
    expect(a.troops).toBe(8);
    expect(a.cells).toBe(first.cells.length);
    for (const c of first.cells) expect(g.owner[c]).toBe(a.id);
    const b = human(g, 5, 20);
    expect(pm(g).provinces.find((p) => p.owner === b.id)!.neighbors).toContain(first.id);
    expect(g.addFaction({ name: 'Stamm', type: 'AI_TRIBE' }, at(g, 30, 20))).toBeNull();
  });

  it('refuses cell commands and validates place, strike and shift', () => {
    const g = game();
    const { a, b, pa, pb } = pair(g);
    expect(execute(g, a.id, { type: 'attack', target: 0, percent: 50 })).toBe('disabled');
    expect(execute(g, a.id, { type: 'build', def: 'City', cell: pa.label })).toBe('disabled');
    expect(execute(g, a.id, { type: 'place', province: 9999, amount: 1 })).toBe('refused');
    expect(execute(g, a.id, { type: 'place', province: pb.id, amount: 1 })).toBe('place');
    expect(execute(g, a.id, { type: 'place', province: pa.id, amount: 100 })).toBe('ok');
    expect(pa.troops).toBe(8);
    expect(a.reserve).toBe(0);
    expect(execute(g, a.id, { type: 'place', province: pa.id, amount: 1 })).toBe('troops');
    // strike: not own, not adjacent, own target, ally
    expect(execute(g, a.id, { type: 'strike', from: pb.id, to: pa.id, amount: 4 })).toBe('lost');
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: pb.id, amount: 4 })).toBe('target');
    const next = adjacent(g, pa, 0);
    pa.troops = 1;
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: next.id, amount: 4 })).toBe('troops');
    pa.troops = 8;
    next.owner = b.id; // pretend the neighbour is b's, and b is an ally
    g.diplo.teamUp(a.id, b.id);
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: next.id, amount: 4 })).toBe('target');
    next.owner = 0;
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: next.id, amount: 0 })).toBe('refused');
    // shift
    const own2 = adjacent(g, pa, 0);
    setProvinceOwner(g, own2, a.id);
    own2.troops = 1;
    expect(execute(g, a.id, { type: 'shift', from: pa.id, to: own2.id, amount: 3 })).toBe('ok');
    expect(pa.troops + own2.troops).toBe(9);
    expect(own2.troops).toBe(4); // floor(7 * 50 / 100) = 3 moved
    expect(execute(g, a.id, { type: 'shift', from: pa.id, to: pb.id, amount: 4 })).toBe('place');
    expect(execute(g, a.id, { type: 'shift', from: own2.id, to: pa.id, amount: 1000 })).toBe('ok');
    expect(own2.troops).toBe(1);
  });

  it('settles a strike with dice: deterministic, troops only ever fall, a wiped-out province flips with all its cells', () => {
    const outcome = () => {
      const g = game(3);
      const { a, pa } = pair(g);
      const target = adjacent(g, pa, 0);
      pa.troops = 30;
      target.troops = 12;
      const before = pa.troops + target.troops;
      expect(execute(g, a.id, { type: 'strike', from: pa.id, to: target.id, amount: 1000 })).toBe('ok');
      expect(pa.troops + target.troops).toBeLessThanOrEqual(before);
      const flipped = target.owner === a.id;
      expect(target.troops).toBeGreaterThanOrEqual(1);
      expect(pa.troops).toBeGreaterThanOrEqual(1);
      for (const c of target.cells) expect(g.owner[c]).toBe(target.owner);
      expect(g.events.some((e) => e.type === 'battle' && e.cell === target.label && e.owner === a.id && e.attack === 29 && e.defense === 12)).toBe(true);
      return [flipped, pa.troops, target.troops, a.cells];
    };
    expect(outcome()).toEqual(outcome());
    expect(outcome()[0]).toBe(true); // 29 against 12: wins
  });

  it('reports every throw of a battle: replaying the dice gives exactly the losses', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = world(60, 40, archipelago(), seed, rules);
      const a = human(g, 5, 5, 'A');
      const from = pm(g).provinces.find((p) => p.owner === a.id)!;
      const target = pm(g).provinces[from.neighbors[0]];
      from.troops = 15;
      target.troops = 12;
      expect(execute(g, a.id, { type: 'strike', from: from.id, to: target.id, amount: 1000 })).toBe('ok');
      const e = g.events.find((x) => x.type === 'battle')!;
      expect(e.against).toBe(NEUTRAL);
      let att = e.attack!;
      let def = e.defense!;
      for (const [x, y] of e.rolls!) {
        expect(x).toHaveLength(Math.min(3, att));
        expect(y).toHaveLength(Math.min(2, def));
        for (const die of [...x, ...y]) expect(die >= 1 && die <= 6).toBe(true);
        const ties = outnumbers(att, def);
        for (let i = 0; i < Math.min(x.length, y.length); i++) x[i] > y[i] || (ties && x[i] === y[i]) ? def-- : att--;
      }
      // Taken, or broken off with two thirds of the men still standing (the last throw may cost one more).
      expect(def === 0 || (att <= 14 - breakingPoint(14) && att >= 13 - breakingPoint(14))).toBe(true);
      expect(e.left).toBe(def);
      expect(att).toBe(e.troops);
      expect(def).toBe(target.owner === a.id ? 0 : target.troops);
    }
  });

  it('leaves specks off the board: islets sink, ponds are filled, the map itself stays as it is', () => {
    const [w, h] = [200, 100];
    const t = new Uint8Array(w * h);
    const box = (x0: number, y0: number, x1: number, y1: number, v: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) t[y * w + x] = v;
    };
    box(10, 10, 150, 90, Terrain.PLAINS);
    box(160, 10, 190, 40, Terrain.PLAINS); // an island worth having
    box(160, 60, 162, 62, Terrain.PLAINS); // a speck
    box(50, 50, 52, 52, Terrain.WATER); // a pond
    box(80, 40, 100, 50, Terrain.WATER); // a lake
    box(10, 70, 40, 90, Terrain.OUT_OF_BOUNDS); // a country that does not take part, with a pond of its own
    box(20, 80, 22, 82, Terrain.WATER);
    const before = t.slice();
    const board = boardTerrain(t, new GridProjection([0, -1, 4, 1], w), 'plain');
    const at = (x: number, y: number) => board[y * w + x];
    expect([at(170, 20), at(160, 60), at(50, 50), at(90, 45), at(20, 80)]).toEqual([Terrain.PLAINS, Terrain.WATER, Terrain.PLAINS, Terrain.WATER, Terrain.WATER]);
    expect(t).toEqual(before);
    expect(boardTerrain(t, new GridProjection([0, -1, 4, 1], w), 'plain')).toBe(board);
  });

  it('keeps islands beyond the polar circle off the board, unless the map is about them', () => {
    const north = new GridProjection([0, 50, 40, 80], 200);
    const t = new Uint8Array(200 * north.height);
    const box = (lng: number, lat: number, size: number) => {
      const from = north.cellAt(lng, lat);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) t[from + y * 200 + x] = Terrain.PLAINS;
    };
    const at = (g: Uint8Array, lng: number, lat: number) => g[north.cellAt(lng, lat) + 201];
    box(5, 76, 12);
    expect(at(boardTerrain(t.slice(), north), 5, 76)).toBe(Terrain.PLAINS);
    box(5, 65, 60);
    const board = boardTerrain(t, north);
    expect([at(board, 5, 76), at(board, 5, 65)]).toEqual([Terrain.WATER, Terrain.PLAINS]);
  });

  it('nine do not lose to one, and no single attack loses more than about a third', () => {
    let taken = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const g = game(seed);
      const { a, pa } = pair(g);
      const target = adjacent(g, pa, 0);
      pa.troops = 10;
      target.troops = 1;
      execute(g, a.id, { type: 'strike', from: pa.id, to: target.id, amount: 9 });
      if (target.owner === a.id) taken++;
      expect(pa.troops + (target.owner === a.id ? target.troops : 0)).toBeGreaterThanOrEqual(7);
    }
    expect(taken).toBeGreaterThan(190);
  });

  it('two orders at the same moment: the one who lost the province is told so, the event keeps how each battle ended', () => {
    const g = game(3);
    const { a, pa } = pair(g);
    const pb = adjacent(g, pa, 0);
    const b = human(g, pb.label % g.width, Math.floor(pb.label / g.width), 'B');
    expect(pb.owner).toBe(b.id);
    pa.troops = 200;
    pb.troops = 2;
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: pb.id, amount: 150 })).toBe('ok');
    expect(pb.owner).toBe(a.id);
    expect(execute(g, b.id, { type: 'strike', from: pb.id, to: pa.id, amount: 1 })).toBe(b.alive ? 'lost' : 'refused');
    expect(g.events.find((e) => e.type === 'battle')).toMatchObject({ owner: a.id, left: 0 });
    // A second order for a target that is already taken sends the troops after the first.
    const [there, here] = [pb.troops, pa.troops];
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: pb.id, amount: 5 })).toBe('ok');
    expect([pb.troops, pa.troops]).toEqual([there + 5, here - 5]);
  });

  it('a lost strike leaves the defenders standing and the attackers go home', () => {
    const g = game(3);
    const { a, pa } = pair(g);
    const target = adjacent(g, pa, 0);
    pa.troops = 2;
    target.troops = 3000;
    execute(g, a.id, { type: 'strike', from: pa.id, to: target.id, amount: 1000 });
    expect(target.owner).toBe(0);
    expect(target.troops).toBeGreaterThan(2900);
    expect(pa.troops).toBe(1);
  });

  it('strikes at a nation break treaties like a land attack, and a pact or alliance forbids them', () => {
    const g = game();
    const a = human(g, 5, 20);
    const b = human(g, 5, 20); // the neighbouring province
    const pa = pm(g).provinces.find((p) => p.owner === a.id)!;
    const pb = pm(g).provinces.find((p) => p.owner === b.id)!;
    expect(pa.neighbors).toContain(pb.id);
    pa.troops = 10;
    g.diplo.propose(g, b.id, a.id, 'NonAggressionPact');
    g.diplo.accept(g, a.id, b.id, 'NonAggressionPact');
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: pb.id, amount: 4 })).toBe('target');
    g.diplo.hostile(g, a.id, b.id); // a breaks the pact the usual way
    expect(g.diplo.status(g, a.id, b.id)).toBe('War');
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: pb.id, amount: 4 })).toBe('ok');
    expect(g.diplo.status(g, a.id, b.id)).toBe('War');
  });

  it('reinforces every round: a third of the provinces (at least 3) plus the bonus of every region it holds whole', () => {
    const g = game();
    const a = human(g, 5, 20);
    expect(g.roundTicksLeft()).toBe(300);
    run(g, 100);
    expect(g.roundTicksLeft()).toBe(200);
    run(g, 201); // the step at tick 300 pays out
    expect(a.reserve).toBe(3 + 3);
    const region = pm(g).regions[0];
    for (const id of region.provinces) setProvinceOwner(g, pm(g).provinces[id], a.id);
    const owned = pm(g).provinces.filter((p) => p.owner === a.id).length;
    a.reserve = 0;
    run(g, 300);
    expect(a.reserve).toBe(Math.max(3, Math.floor(owned / 3)) + region.bonus);
    expect(a.troops).toBe(a.reserve + pm(g).provinces.reduce((n, p) => n + (p.owner === a.id ? p.troops : 0), 0));
  });

  it('two AI nations take the neutral provinces, fight, and the game ends with a result', () => {
    const g = world(60, 40, () => Terrain.PLAINS, 5, { ...rules, victoryPct: 50 });
    const a = g.addFaction({ name: 'West', type: 'AI_NATION' }, at(g, 8, 20))!;
    const b = g.addFaction({ name: 'Ost', type: 'AI_NATION' }, at(g, 52, 20))!;
    run(g, 3000);
    expect(pm(g).provinces.filter((p) => p.owner === 0).length).toBeLessThan(pm(g).provinces.length / 2);
    for (let i = 0; i < 80 && !g.result; i++) run(g, 1000);
    expect(g.result).not.toBeNull();
    expect(g.result!.winners.length).toBe(1);
    expect([a.id, b.id]).toContain(g.result!.winners[0]);
    // the books balance: every province's cells belong to its owner
    for (const p of pm(g).provinces) for (const c of p.cells) expect(g.owner[c]).toBe(p.owner);
  });

  it('allies cannot be struck', () => {
    const g = world(60, 40, () => Terrain.PLAINS, 5, rules);
    const a = human(g, 5, 20);
    const b = human(g, 5, 20);
    g.diplo.teamUp(a.id, b.id);
    const pa = pm(g).provinces.find((p) => p.owner === a.id)!;
    pa.troops = 20;
    expect(execute(g, a.id, { type: 'strike', from: pa.id, to: pm(g).provinces.find((p) => p.owner === b.id)!.id, amount: 1000 })).toBe('target');
  });
});
