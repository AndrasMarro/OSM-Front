import { describe, expect, it } from 'vitest';
import { Game, NEUTRAL } from './game';
import { isLand, Terrain } from './terrain';
import { at, human, run, world } from './testkit';

/** Cells of `a` or `b` whose land neighbours all belong to the other one: the checkerboard speckles. */
function speckles(g: Game, a: number, b: number): number {
  let n = 0;
  for (let c = 0; c < g.owner.length; c++) {
    const o = g.owner[c];
    if (o !== a && o !== b) continue;
    const foe = o === a ? b : a;
    let enclosed = true;
    let neighbours = 0;
    g.eachNeighbor(c, (m) => {
      if (!isLand(g.terrain[m])) return;
      neighbours++;
      if (g.owner[m] !== foe) enclosed = false;
    });
    if (enclosed && neighbours > 0) n++;
  }
  return n;
}

/** Two nations side by side that have filled a plain between them. */
function neighbours(seed = 1) {
  const g = world(60, 30, undefined, seed);
  const a = human(g, 18, 15, 'A');
  const b = human(g, 41, 15, 'B');
  a.troops = b.troops = 20_000;
  g.attack(a.id, NEUTRAL, 50);
  g.attack(b.id, NEUTRAL, 50);
  run(g, 250);
  return { g, a, b };
}

describe('front line: tug of war and smoothing', () => {
  it('leaves no isolated enclaves when attack and counter-attack meet', () => {
    for (const seed of [1, 2, 3]) {
      const { g, a, b } = neighbours(seed);
      expect(a.neighbors).toContain(b.id);
      a.troops = b.troops = 30_000;
      let worst = 0;
      for (let i = 0; i < 300; i++) {
        // Both keep pushing, as two players (or a player and a retaliating AI) would.
        if (i % 15 === 0) {
          g.attack(a.id, b.id, 20);
          g.attack(b.id, a.id, 20);
        }
        g.step();
        worst = Math.max(worst, speckles(g, a.id, b.id));
      }
      expect(worst).toBe(0);
      expect(a.alive && b.alive).toBe(true);
    }
  });

  it('sets the two offensives against each other: equal forces bleed and the front stands still', () => {
    const { g, a, b } = neighbours();
    const before = g.owner.slice();
    a.troops = b.troops = 10_000;
    expect(g.attack(a.id, b.id, 50)).toBe(true);
    expect(g.attack(b.id, a.id, 50)).toBe(true);
    const committed = g.attacks.reduce((sum, atk) => sum + atk.troops, 0);
    run(g, 20);
    let moved = 0;
    for (let c = 0; c < before.length; c++) if (before[c] !== g.owner[c]) moved++;
    expect(moved).toBe(0);
    expect(g.attacks.reduce((sum, atk) => sum + atk.troops, 0)).toBeLessThan(committed / 2);
  });

  it('lets only the side with the net advantage push forward', () => {
    const { g, a, b } = neighbours();
    const [cellsA, cellsB] = [a.cells, b.cells];
    a.troops = 30_000;
    b.troops = 10_000;
    g.attack(a.id, b.id, 60); // 18 000
    g.attack(b.id, a.id, 60); // 6 000
    run(g, 150);
    expect(a.cells).toBeGreaterThan(cellsA + 20);
    expect(b.cells).toBeLessThan(cellsB);
    // Nothing of A's fell to the weaker counter-attack.
    expect(speckles(g, a.id, b.id)).toBe(0);
  });

  it('only lets a cell fall that the attacker already surrounds on two sides', () => {
    const g = world(40, 20);
    const a = human(g, 10, 10, 'A');
    const b = human(g, 21, 10, 'B');
    a.troops = 50_000;
    g.attack(a.id, b.id, 100);
    let taken = 0;
    let unbacked = 0;
    for (let i = 0; i < 150; i++) {
      const before = g.owner.slice();
      g.step();
      for (let c = 0; c < before.length; c++) {
        if (before[c] !== b.id || g.owner[c] !== a.id) continue;
        taken++;
        let own = 0;
        for (const d of [-41, -40, -39, -1, 1, 39, 40, 41]) if (g.owner[c + d] === a.id) own++;
        if (own < 2) unbacked++;
      }
    }
    // The exceptions are the first step where two borders meet at a point, never the rule.
    expect(taken).toBeGreaterThan(40);
    expect(unbacked).toBeLessThanOrEqual(2);
  });

  it('still crosses a bridge one cell wide and grows from a lone beachhead', () => {
    // Two islands joined by a single row of land.
    const g = world(40, 11, (x, y) => (x < 15 || x > 24 || y === 5 ? Terrain.PLAINS : Terrain.WATER));
    const a = human(g, 6, 5, 'A');
    a.troops = 50_000;
    for (let i = 0; i < 40; i++) {
      g.attack(a.id, NEUTRAL, 20);
      run(g, 20);
    }
    expect(g.owner[at(g, 20, 5)]).toBe(a.id);
    expect(g.owner[at(g, 35, 5)]).toBe(a.id);

    const h = world(30, 30);
    const c = human(h, 5, 5, 'C');
    expect(h.land(c.id, at(h, 22, 22), 3000)).toBe(true);
    run(h, 100);
    expect(c.cells).toBeGreaterThan(90);
  });

  it('swallows a pocket of free land once it is enclosed', () => {
    const g = world(40, 20);
    const a = human(g, 20, 10, 'A');
    a.troops = 100_000;
    for (let i = 0; i < 30; i++) {
      g.attack(a.id, NEUTRAL, 30);
      run(g, 20);
    }
    let holes = 0;
    for (let c = 0; c < g.owner.length; c++) if (g.owner[c] === NEUTRAL) holes++;
    expect(holes).toBe(0);
  });

  it('keeps land outside the map borders out of reach', () => {
    const g = world(40, 20, (x) => (x >= 20 ? Terrain.OUT_OF_BOUNDS : Terrain.PLAINS));
    const a = human(g, 10, 10, 'A');
    a.troops = 100_000;
    for (let i = 0; i < 20; i++) {
      g.attack(a.id, NEUTRAL, 30);
      run(g, 20);
    }
    expect(a.cells).toBe(20 * 20);
    expect(g.landCells).toBe(20 * 20);
    expect(g.land(a.id, at(g, 30, 10), 5000)).toBe(false);
    expect(g.addFaction({ name: 'X', type: 'AI_TRIBE' }, at(g, 30, 10), 0)).toBeNull();
    expect(g.touchesWater(at(g, 19, 10))).toBe(false);
  });
});

/** A passive defender of 930 cells next to an equally large attacker, who re-orders half its troops whenever no attack runs. */
function overrun(ratio: number, seed: number) {
  const g = world(90, 50, undefined, seed);
  const a = human(g, 10, 25, 'A');
  const d = human(g, 70, 25, 'D');
  for (let y = 10; y < 40; y++) for (let x = 14; x < 76; x++) g.setOwner(at(g, x, y), x < 45 ? a.id : d.id);
  d.troops = 10_000;
  a.troops = ratio * d.troops;
  const left: number[] = [d.cells];
  for (let t = 0; t < 1000 && d.alive; t++) {
    if (g.attacks.length === 0) g.attack(a.id, d.id, 50);
    g.step();
    left.push(d.cells);
  }
  const took = left.slice(1).map((n, i) => n < left[i]);
  const first = took.indexOf(true);
  const last = took.lastIndexOf(true);
  let pause = 0;
  let longest = 0;
  let empty = 0;
  for (let i = first; i <= last; i++) {
    pause = took[i] ? 0 : pause + 1;
    if (!took[i]) empty++;
    longest = Math.max(longest, pause);
  }
  const quarter = left.findIndex((n) => n <= left[0] / 4) - 1;
  return { alive: d.alive, emptyShare: empty / (last - first + 1), longest, lastQuarter: (last - quarter) / (last - first + 1) };
}

describe('a flowing conquest', () => {
  it.each([1.5, 2.5, 4])('overruns a passive defender without stalling (ratio %s)', (ratio) => {
    for (const seed of [1, 2, 3]) {
      const r = overrun(ratio, seed);
      expect(r.alive).toBe(false);
      expect(r.emptyShare).toBeLessThan(0.1);
      expect(r.longest).toBeLessThanOrEqual(3);
      expect(r.lastQuarter).toBeLessThanOrEqual(0.35);
    }
  });

  it('takes the first cells in the tick after the order', () => {
    const g = world(60, 30);
    const a = human(g, 18, 15, 'A');
    const b = human(g, 41, 15, 'B');
    for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) g.setOwner(at(g, x, y), x < 20 ? a.id : b.id);
    a.troops = 50_000;
    for (const target of [b.id, NEUTRAL]) {
      if (target === NEUTRAL) for (let y = 0; y < 30; y++) g.setOwner(at(g, 0, y), NEUTRAL);
      const before = a.cells;
      expect(g.attack(a.id, target, 20)).toBe(true);
      run(g, 2);
      expect(a.cells).toBeGreaterThan(before);
      g.retreat(a.id, target);
    }
  });

  /** A player on the left, mountains burnt by fallout (66 troops a cell) to its right, optionally a plain lane (14 a cell). */
  const burnt = (lane: boolean, troops: number) => {
    const g = world(40, 12, (x, y) => (x < 10 || (lane && y === 11) ? Terrain.PLAINS : Terrain.MOUNTAIN));
    const a = human(g, 3, 5);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 10; x++) g.setOwner(at(g, x, y), a.id);
    for (let c = 0; c < g.owner.length; c++) if (g.terrain[c] === Terrain.MOUNTAIN) g.fallout[c] = 10_000;
    a.troops = troops * 2;
    expect(g.attack(a.id, NEUTRAL, 50)).toBe(true);
    return { g, a };
  };

  it('goes on over the plain next to a mountain it cannot afford', () => {
    const { g, a } = burnt(true, 65);
    const before = a.cells;
    run(g, 60);
    expect(a.cells).toBe(before + 4);
    expect(g.attacks).toHaveLength(0);
  });

  it('ends an attack that can afford nothing and gives all troops back', () => {
    const { g, a } = burnt(false, 65);
    const cells = a.cells;
    run(g, 15);
    expect(g.attacks).toHaveLength(0);
    expect(a.cells).toBe(cells);
    expect(a.troops).toBeGreaterThanOrEqual(130);
  });

  it('collapses only a defender below a quarter of its old size and weaker than the attacker', () => {
    const g = world(40, 20);
    const a = human(g, 3, 3, 'A');
    const d = human(g, 30, 10, 'D');
    const cells: number[] = [];
    for (let y = 0; y < 20; y++) for (let x = 20; x < 40; x++) cells.push(at(g, x, y));
    for (const c of cells) g.setOwner(c, d.id);
    expect(d.peak).toBe(400);
    for (const c of cells.slice(110)) g.setOwner(c, a.id);
    d.troops = 1100;
    const full = g.cost(cells[0], d.id);
    // A larger country has depth: an attacker with a third of its land pays more, one of its own size does not.
    expect(g.cost(cells[0], d.id, 0, d.cells / 3)).toBeGreaterThan(full);
    expect(g.cost(cells[0], d.id, 0, d.cells)).toBe(full);
    expect(g.cost(cells[0], d.id, 5000)).toBe(full); // above a quarter
    for (const c of cells.slice(90, 110)) g.setOwner(c, a.id);
    d.troops = 900;
    const standing = g.cost(cells[0], d.id);
    expect(g.cost(cells[0], d.id, 900)).toBe(standing); // not weaker than the attacker
    expect(g.cost(cells[0], d.id, 901)).toBe(standing - 5); // 10 defenders a cell count half
    run(g, 4000);
    expect(d.peak).toBe(d.cells); // the old glory fades, never below what is held
  });

  it('stays identical on two peers', () => {
    const play = () => {
      const { g, a, b } = neighbours(5);
      a.troops = 40_000;
      b.troops = 8000;
      for (let i = 0; i < 600; i++) {
        if (i % 25 === 0) {
          g.attack(a.id, b.id, 40);
          g.attack(b.id, a.id, 10);
        }
        g.step();
      }
      return g.hash();
    };
    expect(play()).toBe(play());
  });
});
