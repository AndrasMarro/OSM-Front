import { describe, expect, it } from 'vitest';
import type { ProvinceMap } from '../provinces';
import { EMPTY_BOOK, nameBoard, planetBook, type PlaceBook } from './names';
import { planetToCell } from './planets';

/** A strip of land 1 cell high per row: `rows` regions of `cols` provinces of 10 x 10 cells; a cell is a degree. */
function board(cols: number, rows: number): { pm: ProvinceMap; terrain: Uint8Array; width: number } {
  const width = cols * 10;
  const cellProvince = Int16Array.from({ length: width * rows * 10 }, (_, c) => Math.floor(c / width / 10) * cols + Math.floor((c % width) / 10));
  const provinces = Array.from({ length: cols * rows }, (_, id) => {
    const [x, y] = [id % cols, Math.floor(id / cols)];
    const neighbors = [x > 0 ? id - 1 : -1, x < cols - 1 ? id + 1 : -1, y > 0 ? id - cols : -1, y < rows - 1 ? id + cols : -1].filter((n) => n >= 0);
    return { id, name: `Provinz ${id + 1}`, region: y, neighbors, label: (y * 10 + 5) * width + x * 10 + 5, owner: 0, troops: 1 };
  });
  const regions = Array.from({ length: rows }, (_, id) => ({ id, name: `Region ${id + 1}`, provinces: provinces.filter((p) => p.region === id).map((p) => p.id), bonus: 1 }));
  return { pm: { cellProvince, provinces, regions } as unknown as ProvinceMap, terrain: new Uint8Array(cellProvince.length).fill(1), width };
}
const names = (list: { name: string }[]) => list.map((p) => p.name);
const run = (cols: number, rows: number, book: PlaceBook, invent = () => 'Erfunden') => {
  const { pm, terrain, width } = board(cols, rows);
  nameBoard(pm, terrain, width, (x, y) => (x >= 0 && x < width && y >= 0 && y < rows * 10 ? y * width + x : -1), book, invent);
  return { provinces: names(pm.provinces), regions: names(pm.regions) };
};

describe('names of the board', () => {
  it('calls a province after its largest town, else its part of the country, else a neighbour', () => {
    const book: PlaceBook = { ...EMPTY_BOOK, countries: ['Schweiz'], units: [['Uri', 0]], points: [[0, 15, 5, 1]], towns: [['Zürich', 3, 3], ['Winterthur', 4, 4], ['Zürich', 25, 5]] };
    // The second Zürich is no name any more, and its province has no part of a country in it.
    expect(run(3, 1, book)).toEqual({ provinces: ['Zürich', 'Uri', 'Uri-Ost'], regions: ['Schweiz'] });
  });

  it('calls regions after the country, its leading part, or what lies across the border', () => {
    const book: PlaceBook = {
      countries: ['Schweiz', 'Italien', 'Island'],
      units: [['Wallis', 0], ['Uri', 0], ['Zug', 0], ['Glarus', 0], ['Schwyz', 0], ['Piemont', 1], ['Island', 2]],
      points: [[0, 5, 5, 9], [1, 5, 15, 1], [2, 6, 15, 1], [3, 7, 15, 1], [4, 8, 15, 1], [4, 5, 25, 5], [5, 15, 25, 5], [6, 5, 35, 5], [0, 5, 45, 5], [5, 15, 45, 5]],
      towns: [['Sitten', 5, 5]],
      areas: [['Alpen', 'Alpen', 'Europa', 5, 25], ['Island', 'Norden', 'Europa', 500, 500], ['Balkan', 'Süden', 'Europa', 500, 0]],
    };
    expect(run(2, 5, book).regions).toEqual(['Wallis', 'Südschweiz', 'Alpen', 'Island', 'Schweiz und Italien']);
  });

  it('never gives a name twice nor leaves a number, however little it knows', () => {
    for (const book of [EMPTY_BOOK, { ...EMPTY_BOOK, towns: [['Ort', 5, 5]] } as PlaceBook]) {
      const { provinces, regions } = run(8, 6, book);
      expect(new Set(provinces).size).toBe(48);
      expect(new Set(regions).size).toBe(6);
      expect([...provinces, ...regions].filter((n) => /^(Provinz|Region) \d/.test(n) || /undefined/.test(n))).toEqual([]);
    }
  });

  it('knows enough of Mars and the Moon for a whole board', () => {
    for (const planet of ['mars', 'moon'] as const) {
      const { pm, terrain, width } = board(12, 6);
      nameBoard(pm, terrain, width, (lng, lat) => planetToCell(lng, lat, width, 60), planetBook(planet), () => 'Erfunden');
      const all = names(pm.provinces);
      expect(new Set(all).size).toBe(72);
      expect(all.filter((n) => /Erfunden|-(Nord|Süd|Ost|West)$/.test(n))).toEqual([]);
    }
  });
});
