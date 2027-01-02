import { describe, expect, it } from 'vitest';
import { createGame } from '../setup';
import { Terrain } from '../terrain';
import { GridProjection } from './projection';
import { clearSpecks, drawLine, fillPolygon, restoreIslands, smallHoles } from './rasterize';
import { packFromBBox } from './custom';
import { FANTASY_BBOX, generatePlanet, PLANET_SITES, planetToCell } from './planets';
import { mapRegistry, MapRegistry, validateMapPack } from './registry';

const REQUIRED = ['World', 'WorldEqualArea', 'Europe', 'Asia', 'Americas', 'NorthAmerica', 'SouthAmerica', 'Balkans', 'USA', 'China', 'Russia', 'Australia', 'Antarctica'];

describe('MapRegistry', () => {
  it('ships every required preset with valid data and spawns inside its box', () => {
    // The required presets come first; more regions follow.
    expect(mapRegistry.list().map((p) => p.id).slice(0, REQUIRED.length)).toEqual(REQUIRED);
    expect(mapRegistry.list().length).toBeGreaterThanOrEqual(22);
    const historic = mapRegistry.list().filter((p) => p.year !== undefined);
    expect(historic).toHaveLength(23);
    expect(historic.map((p) => p.id)).toEqual(expect.arrayContaining(['RomanEmpire', 'AlexanderEmpire', 'AchaemenidEmpire', 'MauryaEmpire']));
    for (const pack of mapRegistry.list()) {
      expect(validateMapPack(pack)).toEqual([]);
      const [minLng, minLat, maxLng, maxLat] = pack.bbox;
      for (const s of pack.spawns) {
        expect(s.lngLat[0] > minLng && s.lngLat[0] < maxLng && s.lngLat[1] > minLat && s.lngLat[1] < maxLat, `${pack.id}: ${s.name}`).toBe(true);
      }
      expect(pack.spawns.filter((s) => s.kind === 'nation').length, pack.id).toBeGreaterThanOrEqual(8);
      expect(pack.spawns.some((s) => s.kind === 'eliteTribe'), pack.id).toBe(true);
    }
  });

  it('accepts custom maps as data and rejects broken ones', () => {
    const registry = new MapRegistry();
    const custom = { ...mapRegistry.get('Balkans')!, id: 'Custom', name: 'Eigene Karte', bbox: [5, 45, 11, 48] as [number, number, number, number] };
    registry.register(JSON.parse(JSON.stringify(custom)));
    expect(registry.get('Custom')?.name).toBe('Eigene Karte');
    expect(() => registry.register({ ...custom, bbox: [11, 45, 5, 48] })).toThrow(/bbox/);
    expect(() => registry.register({ ...custom, grid: { width: 99999 } })).toThrow(/grid/);
  });
});

describe('GridProjection', () => {
  const proj = new GridProjection([13, 34.5, 30, 48.5], 512);

  it('puts the north-west corner at cell 0 and rejects points outside', () => {
    expect(proj.cellAt(13.001, 48.499)).toBe(0);
    expect(proj.cellAt(29.999, 34.501)).toBe(proj.width * proj.height - 1);
    expect(proj.cellAt(12.9, 40)).toBe(-1);
    expect(proj.cellAt(20, 49)).toBe(-1);
  });

  it('round-trips cell centres', () => {
    for (const [x, y] of [[0, 0], [100, 37], [511, proj.height - 1]]) {
      const [lng, lat] = proj.lngLat(x + 0.5, y + 0.5);
      expect(proj.cellAt(lng, lat)).toBe(y * proj.width + x);
    }
  });
});

describe('rasterize', () => {
  it('fills a polygon and leaves its hole empty', () => {
    const grid = new Uint8Array(10 * 10);
    fillPolygon([[1, 1, 9, 1, 9, 9, 1, 9], [4, 4, 6, 4, 6, 6, 4, 6]], 10, 10, (c) => (grid[c] = 1));
    expect(grid.reduce((a, b) => a + b)).toBe(8 * 8 - 2 * 2);
    expect(grid[5 * 10 + 5]).toBe(0);
    expect(grid[2 * 10 + 2]).toBe(1);
    expect(grid[0]).toBe(0);
  });

  it('clips polygons to the grid', () => {
    const grid = new Uint8Array(4 * 4);
    fillPolygon([[-50, -50, 50, -50, 50, 50, -50, 50]], 4, 4, (c) => (grid[c] = 1));
    expect(grid.every((v) => v === 1)).toBe(true);
  });

  it('draws 4-connected lines', () => {
    const cells: number[] = [];
    drawLine([0.5, 0.5, 7.5, 4.5, 2.5, 9.5], 10, 10, (c) => cells.push(c));
    expect(cells[0]).toBe(0);
    expect(cells.at(-1)).toBe(9 * 10 + 2);
    for (let i = 1; i < cells.length; i++) {
      const step = Math.abs((cells[i] % 10) - (cells[i - 1] % 10)) + Math.abs(Math.floor(cells[i] / 10) - Math.floor(cells[i - 1] / 10));
      expect(step).toBeLessThanOrEqual(1);
    }
  });
});

describe('createGame', () => {
  const pack = mapRegistry.get('Europe')!;
  const proj = new GridProjection(pack.bbox, 256);
  const terrain = new Uint8Array(proj.width * proj.height).map((_, i) => (i % 5 === 0 ? Terrain.MOUNTAIN : Terrain.PLAINS));

  it('spawns nations plus mostly peaceful and very few elite tribes', () => {
    const g = createGame(pack, proj, terrain, 1);
    const nations = g.factions.filter((f) => f.type === 'AI_NATION');
    const tribes = g.factions.filter((f) => f.id > 0 && f.type === 'AI_TRIBE');
    const eliteShare = tribes.filter((f) => f.elite).length / tribes.length;
    expect(nations.length).toBeGreaterThan(20);
    expect(nations.some((f) => f.name === 'Deutschland')).toBe(true);
    expect(tribes.length).toBeGreaterThan(200);
    expect(eliteShare).toBeGreaterThanOrEqual(0.03);
    expect(eliteShare).toBeLessThanOrEqual(0.08);
  });

  it('places exactly the chosen number of opponents, skipping capitals off the map', () => {
    // The first nation's capital lies on out-of-bounds land: the next one takes its place.
    const first = pack.spawns.find((s) => s.kind === 'nation')!;
    const blocked = terrain.slice();
    blocked[proj.cellAt(first.lngLat[0], first.lngLat[1])] = Terrain.OUT_OF_BOUNDS;
    const g = createGame({ ...pack, opponents: { nations: 4, tribes: 6 } }, proj, blocked, 3);
    const nations = g.factions.filter((f) => f.type === 'AI_NATION');
    expect(nations).toHaveLength(4);
    expect(nations.some((f) => f.name === first.name)).toBe(false);
    expect(g.factions.filter((f) => f.id > 0 && f.type === 'AI_TRIBE')).toHaveLength(6);
    expect(createGame({ ...pack, opponents: { nations: 0, tribes: 40 } }, proj, terrain, 3).factions.filter((f) => f.id > 0)).toHaveLength(40);
  });

  it('is reproducible per seed', () => {
    const a = createGame(pack, proj, terrain, 5);
    const b = createGame(pack, proj, terrain, 5);
    expect(a.owner).toEqual(b.owner);
    expect(a.factions.map((f) => f.name)).toEqual(b.factions.map((f) => f.name));
    expect(createGame(pack, proj, terrain, 6).owner).not.toEqual(a.owner);
  });
});

describe('custom maps', () => {
  it('builds a playable pack for any bounding box, with the capitals inside it', () => {
    const iberia = packFromBBox('Iberische Halbinsel', [-10, 35.5, 4.5, 44], 640, 25);
    expect(validateMapPack(iberia)).toEqual([]);
    expect(iberia.id).toBe(packFromBBox('Iberische Halbinsel', [-10, 35.5, 4.5, 44]).id);
    expect(iberia.spawns.map((s) => s.name)).toEqual(expect.arrayContaining(['Spanien', 'Portugal']));
    expect(iberia.spawns.some((s) => s.name === 'Deutschland')).toBe(false);
    expect(iberia.zoom.min).toBeGreaterThanOrEqual(3);
    expect(iberia.zoom.max).toBeGreaterThan(iberia.zoom.min);
    expect(packFromBBox('Welt', [-180, -60, 180, 80]).zoom.min).toBeLessThanOrEqual(1);
    // It survives the trip through JSON, which is how maps are exported, imported and sent to other players.
    const registry = new MapRegistry();
    registry.register(JSON.parse(JSON.stringify(iberia)));
    expect(registry.get(iberia.id)).toEqual(iberia);
  });

  it('rejects packs that are not what they claim to be', () => {
    const good = packFromBBox('Test', [5, 45, 11, 48]);
    const bad = (patch: object) => validateMapPack({ ...good, ...patch } as never).length;
    expect(validateMapPack(null as never).length).toBe(1);
    expect(validateMapPack('pack' as never).length).toBe(1);
    expect(bad({ name: 'x'.repeat(200) })).toBe(1);
    expect(bad({ id: 5 })).toBe(1);
    expect(bad({ bbox: ['a', 1, 2, 3] })).toBe(1);
    expect(bad({ zoom: { min: -3, max: 99 } })).toBe(1);
    expect(bad({ spawns: [{ name: 'Nirgendwo' }] })).toBe(1);
    expect(bad({ spawns: [{ name: 'X', lngLat: [1, 2], kind: 'emperor' }] })).toBe(1);
    expect(bad({ randomTribes: 1e9 })).toBe(1);
    for (const year of [1.5, -5000, 3000, '1683']) expect(bad({ year }), `${year}`).toBe(1);
    expect(bad({ year: -323 })).toBe(0);
    const spawnOf = (strength: number) => ({ spawns: [{ name: 'X', lngLat: [7, 46], kind: 'nation', strength }] });
    for (const strength of [0, 9, NaN]) expect(bad(spawnOf(strength)), `${strength}`).toBe(1);
    expect(bad(spawnOf(3))).toBe(0);
    expect(bad({ terrainWeights: { PLAINS: -1 } })).toBe(1);
    expect(bad({ terrain: { type: 'mask', url: 'javascript:alert(1)' } })).toBe(1);
    expect(bad({ terrain: { type: 'mask', url: 'data:image/png;base64,AAAA' } })).toBe(0);
    expect(bad({ terrain: { type: 'mask', url: './maps/alps.png' } })).toBe(0);
  });
});


describe('planet packs', () => {
  const mars = mapRegistry.get('Mars')!;
  it('ships Mars and Mond with a theme, no countries and spawns on land', () => {
    for (const id of ['Mars', 'Mond']) {
      const p = mapRegistry.get(id)!;
      expect(p.theme).toBe(id === 'Mars' ? 'mars' : 'moon');
      expect(p.countries).toBeUndefined();
      expect(p.bbox).toEqual(FANTASY_BBOX);
      const proj = new GridProjection(p.bbox, p.grid.width);
      const t = p.terrain.type === 'planet' ? generatePlanet(p.terrain.planet, proj.width, proj.height, p.terrain.seed) : new Uint8Array();
      for (const s of p.spawns) expect(t[proj.cellAt(s.lngLat[0], s.lngLat[1])], `${id}: ${s.name}`).not.toBe(Terrain.WATER);
    }
    const proj = new GridProjection(FANTASY_BBOX, 768);
    expect(planetToCell(PLANET_SITES.mars[0].lon, PLANET_SITES.mars[0].lat, proj.width, proj.height)).toBe(proj.cellAt(mars.spawns[0].lngLat[0], mars.spawns[0].lngLat[1]));
  });
  it('validates theme and planet source', () => {
    expect(validateMapPack({ ...mars, theme: 'venus' as never })).toEqual(['unknown theme']);
    expect(validateMapPack({ ...mars, terrain: { type: 'planet', planet: 'mars', seed: 1.5 } })).toHaveLength(1);
    expect(validateMapPack({ ...mars, terrain: { type: 'planet', planet: 'pluto' as never, seed: 1 } })).toHaveLength(1);
    expect(validateMapPack({ ...mars, countries: ['276'] })).toHaveLength(1);
    expect(validateMapPack({ ...mapRegistry.get('Europe')!, theme: 'earth' })).toEqual([]);
  });
  it('starts a game on the generated grid', () => {
    const proj = new GridProjection(mars.bbox, mars.grid.width);
    const g = createGame(mars, proj, generatePlanet('mars', proj.width, proj.height, 1), 7, 'normal');
    expect(g.factions.length).toBeGreaterThan(10);
  });
});

describe('islands smaller than a cell', () => {
  // A sea square with a hole of 0.4 x 0.4 cells that covers no cell centre, plus a big hole that is a real island.
  const sea = [0, 0, 10, 0, 10, 10, 0, 10];
  const tiny = [8.6, 8.6, 8.6, 9.0, 9.0, 9.0, 9.0, 8.6]; // wound the other way round
  const big = [1, 1, 1, 6, 6, 6, 6, 1];
  it('puts one land cell back at the hole', () => {
    const grid = new Uint8Array(100).fill(Terrain.PLAINS);
    fillPolygon([sea, tiny, big], 10, 10, (c) => (grid[c] = Terrain.WATER));
    expect(grid[3 * 10 + 3]).not.toBe(Terrain.WATER); // the big island is land
    expect(grid[8 * 10 + 8]).toBe(Terrain.WATER); // the tiny island has vanished
    const spots = smallHoles([sea, tiny, big], 3);
    expect(spots).toEqual([[8.8, 8.8]]); // only the tiny hole; not the sea, not the big island
  });
  it('turns specks of water and broken rivers back into land', () => {
    const w = 60;
    const dry = new Uint8Array(w * w).fill(Terrain.FOREST);
    const wet = dry.slice();
    const still = new Set<number>();
    const box = (x0: number, y0: number, x1: number, y1: number, lake: boolean) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) (wet[y * w + x] = Terrain.WATER), lake && still.add(y * w + x);
    };
    box(2, 2, 4, 5, true); // a pond
    box(10, 2, 16, 8, true); // a lake
    box(16, 4, 24, 5, false); // the river that leaves it
    for (let x = 0; x < 40; x += 4) box(x, 30, x + 2, 31, false); // a river in pieces
    for (let i = 0; i < 50; i++) wet[(45 + (i % 2)) * w + i] = Terrain.WATER; // one that runs through, corner to corner
    expect(clearSpecks(wet, dry, (c) => still.has(c), w, w)).toBe(6 + 20);
    const at = (x: number, y: number) => wet[y * w + x];
    expect([at(2, 2), at(0, 30), at(12, 4), at(22, 4), at(0, 45), at(49, 46)]).toEqual([Terrain.FOREST, Terrain.FOREST, Terrain.WATER, Terrain.WATER, Terrain.WATER, Terrain.WATER]);
  });

  it('restores only water cells inside the grid', () => {
    const grid = new Uint8Array(100).fill(Terrain.WATER);
    grid[2 * 10 + 2] = Terrain.FOREST;
    const n = restoreIslands(grid, 10, 10, [[4.8, 4.8], [2.5, 2.5], [-1, 3], [30, 3]], Terrain.PLAINS);
    expect(n).toBe(1);
    expect(grid[4 * 10 + 4]).toBe(Terrain.PLAINS);
    expect(grid[2 * 10 + 2]).toBe(Terrain.FOREST);
  });
});
