import { describe, expect, it } from 'vitest';
import { Game, type Rules } from '../game';
import { Terrain } from '../terrain';
import { decodeDivision, encodeCells, MAX_PROVINCES, type Division } from './division';
import { GridProjection } from './projection';
import { mapRegistry } from './registry';

const boards = import.meta.glob<Division>('../../assets/boards/*.json', { import: 'default', eager: true });

/** Four provinces in stripes of ten columns, two regions; the last stripe is water in the game below. */
const cells = Array.from({ length: 40 * 30 }, (_, c) => Math.floor((c % 40) / 10));
const stripes: Division = { width: 40, height: 30, provinces: [['Uri', 1], ['Schwyz', 1], ['Zug', 0], ['Atlantis', 0]], regions: ['West', 'Ost'], cells: encodeCells(cells) };

describe('division', () => {
  it('survives encoding, also with very long runs', () => {
    expect(Array.from(decodeDivision(stripes, 40, 30)!)).toEqual(cells);
    const long = new Int32Array(1200 * 1000).fill(63);
    long[5] = 0;
    const provinces = Array.from({ length: MAX_PROVINCES }, (_, i): [string, number] => [`P${i}`, 0]);
    expect(decodeDivision({ width: 1200, height: 1000, provinces, regions: ['R'], cells: encodeCells(long) }, 1200, 1000)).toEqual(long);
  });

  it('refuses what does not fit the grid or is broken: it may come from another player', () => {
    const bad: unknown[] = [
      null, 'x', {}, { ...stripes, width: 41 }, { ...stripes, cells: stripes.cells.slice(0, -2) }, { ...stripes, cells: `${stripes.cells}AB` }, { ...stripes, cells: '!!' }, { ...stripes, cells: `A${'/'.repeat(50)}` },
      { ...stripes, provinces: stripes.provinces.slice(0, 2) }, { ...stripes, provinces: [['Uri', 7], ...stripes.provinces.slice(1)] }, { ...stripes, provinces: [[5, 0], ...stripes.provinces.slice(1)] }, { ...stripes, regions: 'West' }, { ...stripes, sea: [[0, 9]] }, { ...stripes, sea: [3] },
    ];
    for (const d of bad) expect(decodeDivision(d, 40, 30)).toBeNull();
  });

  it('makes the board: names, regions and borders as given, provinces without land left out', () => {
    const terrain = new Uint8Array(40 * 30).map((_, c) => (c % 40 < 30 ? Terrain.PLAINS : Terrain.WATER));
    const play = (division?: Division) => new Game(40, 30, terrain, { seed: 1, rules: { mode: 'provinces' } as Rules, division }).provinces!;
    const { provinces, regions, cellProvince, named } = play(stripes);
    expect(named).toBe(true);
    expect(provinces.map((p) => [p.name, p.cells.length, p.neighbors])).toEqual([['Uri', 300, [1]], ['Schwyz', 300, [0, 2]], ['Zug', 300, [1]]]);
    expect(regions.map((r) => [r.name, r.provinces])).toEqual([['West', [2]], ['Ost', [0, 1]]]);
    expect(provinces.map((p) => p.region)).toEqual([1, 1, 0]);
    expect(cellProvince[35]).toBe(-1);
    // A way over the sea is added, but not where there is a border, nor to what is not on the board.
    expect(play({ ...stripes, sea: [[0, 2], [0, 1], [2, 3]] }).provinces.map((p) => p.sea)).toEqual([[2], [], [0]]);
    // One that does not fit is ignored, and the two boards of one terrain do not mix.
    expect(play({ ...stripes, width: 41 }).named).toBe(false);
    expect(play().provinces[0].name).not.toBe('Uri');
  });
});

describe('the boards cut along real borders', () => {
  const list = Object.entries(boards).map(([file, d]) => [file.match(/(\w+)\.json$/)![1], d] as const);
  it('are there for the modern maps of the Earth', () => {
    expect(list.map(([id]) => id)).toEqual(expect.arrayContaining(['Switzerland', 'Germany', 'Austria', 'Europe', 'World', 'USA']));
  });
  it.each(list)('%s fits its map, with 25 to 64 provinces of distinct names in regions of 3 or more', (id, d) => {
    const pack = mapRegistry.get(id)!;
    const { width, height } = new GridProjection(pack.bbox, pack.grid.width);
    const at = decodeDivision(d, width, height)!;
    expect(new Set(at).size).toBe(d.provinces.length);
    expect(d.provinces.length).toBeGreaterThanOrEqual(25);
    const names = d.provinces.map(([name]) => name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    expect(new Set(d.regions).size).toBe(d.regions.length);
    d.regions.forEach((_, r) => expect(d.provinces.filter(([, of]) => of === r).length).toBeGreaterThanOrEqual(3));
  });
});
