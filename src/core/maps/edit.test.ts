import { describe, expect, it } from 'vitest';
import { Terrain as T } from '../terrain';
import { cellToSpawn, checkMap, floodFill, islandsTemplate, landMasses, lineCells, paintDisc, removeTinyIslands, spawnToCell, tinyIslands } from './edit';
import { GridProjection } from './projection';
import { FANTASY_BBOX } from './planets';
import { validateMapPack } from './registry';

const W = 12;
const H = 8;
const grid = (rows: string[]) => Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? T.PLAINS : T.WATER)));

describe('flood fill', () => {
  it('fills one 4-neighbour region and not the diagonal one', () => {
    const g = grid(['..#.', '.#..', '....'].map((r) => r.padEnd(4, '.')));
    const changed = floodFill(g, 4, 3, 0, 0, T.ICE);
    // (2,0) is water reachable only around the wall of land; the water region is one piece here
    expect(changed.length).toBe(g.filter((t) => t === T.ICE).length);
    expect(g[2]).toBe(T.PLAINS);
    expect(floodFill(g, 4, 3, 0, 0, T.ICE)).toEqual([]);
  });

  it('does not leak across a diagonal', () => {
    const g = grid(['.#', '#.']);
    floodFill(g, 2, 2, 0, 0, T.ICE);
    expect([...g]).toEqual([T.ICE, T.PLAINS, T.PLAINS, T.WATER]);
  });
});

describe('islands', () => {
  const g = grid(['#...#####...', '............', '.##.........', '.##.....#...', '............', '###.........', '............', '............']);
  it('finds land masses and the tiny ones', () => {
    expect(landMasses(g, W, H).map((m) => m.length).sort((a, b) => a - b)).toEqual([1, 1, 3, 4, 5]);
    expect(tinyIslands(g, W, H).map((m) => m.length).sort((a, b) => a - b)).toEqual([1, 1, 3]);
  });
  it('turns tiny islands into water and keeps the rest', () => {
    expect(removeTinyIslands(g, W, H)).toBe(3);
    expect(landMasses(g, W, H).map((m) => m.length).sort((a, b) => a - b)).toEqual([4, 5]);
  });
  it('handles a 1-cell, 2x2 and 5x5 island and a diagonal pair', () => {
    for (const [n, tiny] of [[1, 1], [2, 0], [5, 0]] as const) {
      const s = new Uint8Array(100);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) s[(y + 2) * 10 + x + 2] = T.PLAINS;
      expect(tinyIslands(s, 10, 10).length).toBe(tiny);
    }
    expect(landMasses(grid(['#.', '.#']), 2, 2).length).toBe(2);
  });
});

describe('brush', () => {
  it('paints a single cell at size 1 and a disc beyond', () => {
    const g = new Uint8Array(100);
    paintDisc(g, 10, 10, 5, 5, 1, T.PLAINS);
    expect(g.filter(Boolean).length).toBe(1);
    paintDisc(g, 10, 10, 5, 5, 5, T.FOREST);
    expect(g[55]).toBe(T.FOREST);
    expect(paintDisc(g, 10, 10, -20, -20, 3, T.ICE)).toBeNull();
  });
  it('draws gap-free lines', () => {
    const cells = lineCells(0, 0, 5, 2);
    expect(cells[0]).toEqual([0, 0]);
    expect(cells[cells.length - 1]).toEqual([5, 2]);
    for (let i = 1; i < cells.length; i++) expect(Math.max(Math.abs(cells[i][0] - cells[i - 1][0]), Math.abs(cells[i][1] - cells[i - 1][1]))).toBe(1);
  });
});

describe('templates', () => {
  it('islands are deterministic and mix land and water', () => {
    const a = islandsTemplate(128, 80, 7);
    expect(a).toEqual(islandsTemplate(128, 80, 7));
    const land = a.filter((t) => t !== T.WATER).length / a.length;
    expect(land > 0.1 && land < 0.9).toBe(true);
  });
});

describe('spawn cells', () => {
  it('round-trips through the projection', () => {
    const proj = new GridProjection(FANTASY_BBOX, 512);
    for (const [x, y] of [[0, 0], [10, 20], [255, 100], [511, proj.height - 1]]) {
      const s = { name: 'A', kind: 'tribe' as const, x, y };
      expect(spawnToCell(cellToSpawn(s, proj), proj)).toEqual(s);
    }
  });
});

describe('checkMap', () => {
  const land = new Uint8Array(W * H).fill(T.PLAINS);
  const texts = (g: Uint8Array, spawns: Parameters<typeof checkMap>[3]) => checkMap(g, W, H, spawns).filter((f) => f.level !== 'info').map((f) => f.text);

  it('reports water spawns, too few and too close nations, land share and tiny islands', () => {
    const g = grid(['#...........', '............', '............', '............', '............', '............', '............', '...........#']);
    const out = texts(g, [{ name: 'Nass', x: 5, y: 5, kind: 'nation' }]);
    expect(out).toEqual(expect.arrayContaining([expect.stringContaining('Landanteil 2 %'), expect.stringContaining('„Nass“ liegt im Wasser'), expect.stringContaining('Mindestens 2 Nationen'), expect.stringContaining('2 Mini-Inseln')]));
    const close = texts(land, [{ name: 'A', x: 1, y: 1, kind: 'nation' }, { name: 'B', x: 4, y: 1, kind: 'nation' }]);
    expect(close.some((t) => t.includes('„A“ und „B“'))).toBe(true);
  });
  it('is quiet about a good map', () => {
    const g = land.slice();
    for (let x = 0; x < W; x++) g[x] = T.WATER;
    g.fill(T.WATER, 0, 12 * 2);
    expect(texts(g, [{ name: 'A', x: 0, y: 3, kind: 'nation' }, { name: 'B', x: 11, y: 7, kind: 'nation' }])).toEqual([]);
  });
});

describe('built pack', () => {
  it('passes validateMapPack', () => {
    const proj = new GridProjection(FANTASY_BBOX, 512);
    const pack = { id: 'custom-edit-x-1', name: 'X', theme: 'mars' as const, bbox: FANTASY_BBOX, zoom: { min: 1.5, max: 7 }, grid: { width: 512 }, terrain: { type: 'mask' as const, url: 'data:image/png;base64,AA' }, spawns: [cellToSpawn({ name: 'A', x: 3, y: 3, kind: 'nation' }, proj)], randomTribes: 20 };
    expect(validateMapPack(pack)).toEqual([]);
  });
});
