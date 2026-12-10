import { describe, expect, it } from 'vitest';
import { MIN_START_CELLS } from './game';
import { nearestLand } from './snap';
import { Terrain } from './terrain';
import { at, world } from './testkit';

const { WATER, PLAINS } = Terrain;

describe('nearestLand', () => {
  const g = world(20, 20, (x, y) => (x === 10 && y === 10 ? PLAINS : WATER));
  it('keeps a land cell', () => expect(nearestLand(g.terrain, 20, 20, at(g, 10, 10), 2)).toBe(at(g, 10, 10)));
  it('snaps water onto a near cell', () => expect(nearestLand(g.terrain, 20, 20, at(g, 12, 10), 2)).toBe(at(g, 10, 10)));
  it('gives up beyond the radius and at the map edge', () => {
    expect(nearestLand(g.terrain, 20, 20, at(g, 13, 10), 2)).toBe(-1);
    expect(nearestLand(g.terrain, 20, 20, at(g, 0, 0), 2)).toBe(-1);
  });
});

describe('start on small islands', () => {
  const isle = (n: number) => (x: number, y: number) => (x >= 5 && x < 5 + n && y >= 5 && y < 5 + n ? PLAINS : WATER);
  it('a 2x2 island takes a start, a 1-cell island does not', () => {
    const g = world(20, 20, isle(2));
    const f = g.addFaction({ name: 'A', type: 'HUMAN_NATION' }, at(g, 5, 5));
    expect(f).not.toBeNull();
    expect(g.owner.filter((o) => o === f!.id).length).toBe(MIN_START_CELLS);
    expect(world(20, 20, isle(1)).addFaction({ name: 'A', type: 'HUMAN_NATION' }, at(world(20, 20), 5, 5))).toBeNull();
  });
  it('a 3x3 and a 5x5 island are taken whole', () => {
    for (const n of [3, 5]) {
      const g = world(20, 20, isle(n));
      const f = g.addFaction({ name: 'A', type: 'HUMAN_NATION' }, at(g, 6, 6))!;
      expect(g.owner.filter((o) => o === f.id).length).toBe(n * n);
    }
  });
  it('a crowded mainland spot is still refused', () => {
    const g = world(60, 60);
    const other = g.addFaction({ name: 'B', type: 'AI_TRIBE' }, at(g, 5, 5))!;
    for (let i = 0; i < g.owner.length; i++) if (i % 3 !== 0 || Math.floor(i / 60) % 3 !== 0) g.setOwner(i, other.id);
    expect(g.addFaction({ name: 'A', type: 'HUMAN_NATION' }, at(g, 30, 30), 0)).toBeNull();
  });
});

describe('failed landing', () => {
  it('reports both troop numbers', () => {
    const g = world(20, 20);
    const a = g.addFaction({ name: 'A', type: 'HUMAN_NATION' }, at(g, 3, 3))!;
    const b = g.addFaction({ name: 'B', type: 'HUMAN_NATION' }, at(g, 15, 15))!;
    b.troops = 5000;
    expect(g.land(a.id, at(g, 15, 15), 1)).toBe(false);
    g.emit('repelled', at(g, 15, 15), 2);
    const e = g.events[g.events.length - 1];
    expect(e.owner).toBe(a.id);
    expect(e.attack).toBe(1);
    expect(e.defense).toBeGreaterThan(1);
  });
});
