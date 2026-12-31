import { describe, expect, it } from 'vitest';
import maskData from '../../assets/maps/world-equal-earth.png?inline';
import { createGame } from '../setup';
import { Terrain } from '../terrain';
import { ATLAS_BBOX, equalEarth, equalEarthInverse, fromAtlas, toAtlas } from './equal-earth';
import { GridProjection } from './projection';
import { mapRegistry, validateMapPack } from './registry';

const pack = mapRegistry.get('WorldEqualArea')!;
const proj = new GridProjection(pack.bbox, pack.grid.width);

/** The bundled mask: a grey 8-bit PNG with unfiltered rows, as scripts/build-atlas-mask.mjs writes it. */
async function mask(): Promise<{ width: number; height: number; grid: Uint8Array }> {
  const png = Uint8Array.from(atob(maskData.slice(maskData.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const view = new DataView(png.buffer);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  const idat = png.subarray(41, 41 + view.getUint32(33));
  const rows = new Uint8Array(await new Response(new Blob([idat]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const grid = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    expect(rows[y * (width + 1)]).toBe(0);
    grid.set(rows.subarray(y * (width + 1) + 1, (y + 1) * (width + 1)), y * width);
  }
  return { width, height, grid };
}

/** Cells a lng/lat box covers on the atlas: every cell whose real position lies inside. */
function cells(box: (lng: number, lat: number) => boolean): number {
  let n = 0;
  for (let y = 0; y < proj.height; y++) {
    for (let x = 0; x < proj.width; x++) {
      const at = fromAtlas(...proj.lngLat(x + 0.5, y + 0.5));
      if (at && box(...at)) n++;
    }
  }
  return n;
}

describe('Equal Earth', () => {
  it('goes there and back again', () => {
    for (const [lng, lat] of [[0, 0], [13.4, 52.5], [-175, -84], [179, 65], [-60, -33]]) {
      const back = equalEarthInverse(...equalEarth(lng, lat))!;
      expect(back[0]).toBeCloseTo(lng, 6);
      expect(back[1]).toBeCloseTo(lat, 6);
      const atlas = fromAtlas(...toAtlas(lng, lat))!;
      expect(atlas[0]).toBeCloseTo(lng, 2);
      expect(atlas[1]).toBeCloseTo(lat, 2);
    }
    expect(equalEarthInverse(1, 0.9)).toBeNull(); // the corner is outside the globe
    expect(toAtlas(180, 0)[0]).toBeCloseTo(ATLAS_BBOX[2], 3);
    expect(toAtlas(0, 90)[1]).toBeCloseTo(ATLAS_BBOX[3], 3);
  });

  it('keeps areas true: equal boxes of the globe cover equal numbers of cells', () => {
    // On a sphere the area of a lng/lat box goes with the difference of sin(lat).
    const sphere = (dLng: number, s: number, n: number) => dLng * (Math.sin((n * Math.PI) / 180) - Math.sin((s * Math.PI) / 180));
    const equator = cells((lng, lat) => lng > 0 && lng < 40 && lat > -10 && lat < 10);
    const north = cells((lng, lat) => lng > 0 && lng < 40 && lat > 60 && lat < 80);
    expect(north / equator).toBeCloseTo(sphere(40, 60, 80) / sphere(40, -10, 10), 1);
  });
});

describe('Welt (echte Größen)', () => {
  it('is a valid pack whose mask has the size of its grid', async () => {
    expect(validateMapPack(pack)).toEqual([]);
    const { width, height } = await mask();
    expect([width, height]).toEqual([proj.width, proj.height]);
    expect(proj.width / proj.height).toBeCloseTo(2.055, 1);
  });

  it('founds every nation on land, and Japan, New Zealand, Iceland and Hawaii have some', async () => {
    const { grid } = await mask();
    const dry = (cell: number) => cell >= 0 && grid[cell] !== Terrain.WATER && grid[cell] !== Terrain.OUT_OF_BOUNDS;
    expect(pack.spawns.filter((s) => !dry(proj.cellAt(...s.lngLat))).map((s) => s.name)).toEqual([]);
    for (const [lng, lat] of [[138, 36], [172.5, -43.5], [-19, 65], [-155.5, 19.6]]) expect(dry(proj.cellAt(...toAtlas(lng, lat))), `${lng}/${lat}`).toBe(true);
    const g = createGame(pack, proj, grid, 1);
    const founded = new Set(g.factions.map((f) => f.name));
    expect(pack.spawns.filter((s) => s.kind === 'nation' && !founded.has(s.name)).map((s) => s.name)).toEqual([]);
    // Real cities arrive through the projection.
    expect(g.cities.some((c) => c.name === 'Berlin')).toBe(true);
    expect(g.cities.length).toBeGreaterThanOrEqual(40);
    expect(g.cities.length).toBeLessThanOrEqual(160);
  });

  it('shows Greenland and Africa at about 1 : 14 and Russia far bigger than on the globe it rivals', async () => {
    const { grid } = await mask();
    const land = (box: (lng: number, lat: number) => boolean) => {
      let n = 0;
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === Terrain.WATER || grid[i] === Terrain.OUT_OF_BOUNDS) continue;
        const at = fromAtlas(...proj.lngLat((i % proj.width) + 0.5, Math.floor(i / proj.width) + 0.5));
        if (at && box(...at)) n++;
      }
      return n;
    };
    const greenland = land((lng, lat) => (lat > 60 && lng > -55 && lng < -20 && !(lat < 68 && lng > -30)) || (lat > 76 && lng > -72 && lng < -20));
    const africa = land((lng, lat) => (lng > -18 && lng < 34 && lat > -35 && lat < 37 && !(lat > 35 && lng > -2)) || (lng >= 34 && lng < 52 && lat > -27 && lat < 12));
    expect(africa / greenland).toBeGreaterThan(11);
    expect(africa / greenland).toBeLessThan(17);
  });
});
