import { describe, expect, it } from 'vitest';
import { Terrain } from '../core/terrain';
import { at, world } from '../core/testkit';
import { islandTies } from './ties';

/** The 4-connected land mass of each cell, named by its first cell. */
function masses(g: ReturnType<typeof world>): Int32Array {
  const of = new Int32Array(g.terrain.length).fill(-1);
  for (let start = 0; start < of.length; start++) {
    if (of[start] >= 0 || g.terrain[start] === Terrain.WATER) continue;
    const queue = [start];
    of[start] = start;
    for (let i = 0; i < queue.length; i++) {
      g.eachNeighbor(queue[i], (n) => {
        if (of[n] < 0 && g.terrain[n] !== Terrain.WATER) (of[n] = start), queue.push(n);
      });
    }
  }
  return of;
}

describe('island ties', () => {
  it('ties far islands to their province, but not an islet off its coast', () => {
    // Mainland; a 2x2 islet 4 cells off it; far out four 3x3 islands with gaps of 3; and a lone rock.
    const isle = (x: number, y: number, x0: number, y0: number, s: number) => x >= x0 && x < x0 + s && y >= y0 && y < y0 + s;
    const group = [[70, 5], [76, 5], [70, 11], [76, 11]];
    const g = world(100, 40, (x, y) => (x < 46 || isle(x, y, 49, 20, 2) || group.some(([a, b]) => isle(x, y, a, b, 3)) || isle(x, y, 90, 36, 1) ? Terrain.PLAINS : Terrain.WATER), 1, { mode: 'provinces' });
    const cp = g.provinces!.cellProvince;
    const mass = masses(g);
    const ties = islandTies(g);

    for (const [from, to] of ties) {
      expect(cp[from]).toBe(cp[to]);
      expect(mass[from]).not.toBe(mass[to]);
    }
    expect(ties.map(([from]) => mass[from])).not.toContain(mass[at(g, 49, 20)]);

    // The group and the rock are one province: following the ties from each of them ends at the same piece.
    const next = new Map(ties.map(([from, to]) => [mass[from], mass[to]]));
    const root = (m: number): number => (next.has(m) ? root(next.get(m)!) : m);
    const far = [...group, [90, 36]].map(([x, y]) => at(g, x, y));
    expect(new Set(far.map((c) => cp[c])).size).toBe(1);
    // Islands 3 cells apart need no line between them; the rock does.
    expect(next.has(mass[at(g, 90, 36)])).toBe(true);
    expect(far.slice(0, 4).map((c) => mass[c])).toContain(root(mass[at(g, 90, 36)]));
  });
});
