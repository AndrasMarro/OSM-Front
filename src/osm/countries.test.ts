import { feature } from 'topojson-client';
import { describe, expect, it } from 'vitest';
import { mapRegistry, validateMapPack } from '../core/maps/registry';
import { GridProjection, worldX, worldY } from '../core/maps/projection';
import { fillPolygon } from '../core/maps/rasterize';
import type { BBox, MapPackDefinition } from '../core/maps/types';
import { createGame } from '../core/setup';
import { Terrain } from '../core/terrain';
import atlasJson from 'world-atlas/countries-50m.json?raw';
const regionFiles = import.meta.glob('../assets/regions/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
import { clipLine, cutPolygon, edgeRuns, insideOf } from './countries';

const BOX: BBox = [0, 0, 10, 10];

describe('clipLine', () => {
  it('keeps a line inside the box as it is', () => {
    expect(clipLine([[1, 1], [5, 5], [9, 2]], BOX)).toEqual([[[1, 1], [5, 5], [9, 2]]]);
  });
  it('cuts at the boundary and splits where the line leaves and re-enters', () => {
    const runs = clipLine([[-5, 5], [5, 5], [5, 15], [8, 15], [8, 5]], BOX);
    expect(runs).toEqual([[[0, 5], [5, 5], [5, 10]], [[8, 10], [8, 5]]]);
  });
  it('drops a line wholly outside, even one that crosses the box corner region without touching it', () => {
    expect(clipLine([[-5, -5], [-1, 20]], BOX)).toEqual([]);
    expect(clipLine([[-5, 12], [12, 12]], BOX)).toEqual([]);
  });
  it('cuts a line that crosses the box without a vertex inside', () => {
    expect(clipLine([[-5, 5], [15, 5]], BOX)).toEqual([[[0, 5], [10, 5]]]);
  });
});

describe('edgeRuns', () => {
  it('marks only the stretches of the box edge over land', () => {
    // Land: the west half of the box.
    const runs = edgeRuns(BOX, (lng) => lng <= 5, 100);
    expect(runs.length).toBe(3); // south edge west half, west edge entirely, north edge west half
    for (const run of runs) expect(run.length).toBeGreaterThan(1);
    expect(runs.some((r) => r.every(([x]) => x === 0))).toBe(true);
  });
  it('gives nothing for a box in the sea and ignores single stray samples', () => {
    expect(edgeRuns(BOX, () => false)).toEqual([]);
    let n = 0;
    expect(edgeRuns(BOX, () => n++ === 7, 100)).toEqual([]);
  });
});

describe('rings over the date line and around the pole', () => {
  it('cuts a ring over the date line into two pieces and closes a ring around a pole along it', () => {
    const fiji = cutPolygon([[[170, 0], [-170, 0], [-170, 10], [170, 10], [170, 0]]]);
    expect(fiji.map((p) => p[0].map(([lng]) => lng).sort((a, b) => a - b)[0]).sort((a, b) => a - b)).toEqual([-180, 170]);
    const cap = cutPolygon([[[-180, -80], [-60, -70], [60, -70], [179, -80], [-180, -80]]]);
    expect(insideOf(cap)(0, -85)).toBe(true);
    expect(insideOf(cap)(-150, -89)).toBe(true);
    expect(insideOf(cap)(0, -60)).toBe(false);
  });
});

describe('map packs with an area', () => {
  const rome = mapRegistry.get('RomanEmpire')!;
  it('validates the area rules', () => {
    expect(validateMapPack(rome)).toEqual([]);
    expect(validateMapPack({ ...rome, countries: ['380'] })).toEqual([]); // land of both together
    expect(validateMapPack({ ...rome, area: 'Rome 117!' }).join()).toMatch(/area must be/);
    expect(validateMapPack({ ...rome, theme: 'mars' }).join()).toMatch(/earth theme/);
    expect(validateMapPack({ ...rome, terrain: { type: 'osm', ancient: 'yes' as unknown as boolean } }).join()).toMatch(/ancient/);
  });
  it('keeps every area inside its map', () => {
    const outside = mapRegistry.list().filter((p) => p.area).filter((pack) => {
      const [w, s, e, n] = pack.bbox;
      return areaPolygons(pack.area!).flat(2).some(([lng, lat]) => lng < w || lng > e || lat < s || lat > n);
    });
    // Chukotka lies across the date line, which these maps end at.
    expect(outside.map((p) => p.id).filter((id) => !['Asia', 'RussianEmpire'].includes(id))).toEqual([]);
  });
});

const areaPolygons = (id: string) => (JSON.parse(regionFiles[`../assets/regions/${id}.json`]) as { polygons: number[][][][] }).polygons;
const topo = JSON.parse(atlasJson);
const geoms = topo.objects.countries.geometries as { id?: string; properties?: { name?: string } }[];
const countryPolygons = (g: unknown): number[][][][] => {
  const geo = (feature(topo, g as never) as unknown as GeoJSON.Feature).geometry;
  return geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
};
/** The own land of a pack: its countries plus its area. */
const ownPolygons = (pack: MapPackDefinition): number[][][][] => {
  const own = new Set(pack.countries);
  return [...geoms.filter((g) => own.has(`${g.id ?? ''}`) || own.has(g.properties?.name ?? '')).flatMap(countryPolygons), ...(pack.area ? areaPolygons(pack.area) : [])];
};
const ownPacks = () => mapRegistry.list().filter((p) => p.countries || p.area);

describe('presets with own land', () => {
  it('are valid and every spawn lies on it', () => {
    const stray: string[] = [];
    for (const pack of ownPacks()) {
      expect(validateMapPack(pack)).toEqual([]);
      const inside = insideOf(ownPolygons(pack));
      stray.push(...pack.spawns.filter((s) => !inside(s.lngLat[0], s.lngLat[1])).map((s) => `${pack.id}: ${s.name}`));
    }
    expect(stray).toEqual([]);
  });

  it('gives every nation of every map a place on the grid', () => {
    const homeless: string[] = [];
    for (const pack of ownPacks()) {
      const proj = new GridProjection(pack.bbox, pack.grid.width);
      const terrain = new Uint8Array(proj.width * proj.height).fill(Terrain.OUT_OF_BOUNDS);
      for (const polygon of ownPolygons(pack).flatMap(cutPolygon)) {
        const rings = polygon.map((ring) => ring.flatMap(([lng, lat]) => proj.fromWorld(worldX(lng), worldY(Math.max(-85, Math.min(85, lat))))));
        fillPolygon(rings, proj.width, proj.height, (c) => (terrain[c] = Terrain.PLAINS));
      }
      const placed = new Set(createGame(pack, proj, terrain, 1).factions.map((f) => f.name));
      homeless.push(...pack.spawns.filter((s) => s.kind === 'nation' && !placed.has(s.name)).map((s) => `${pack.id}: ${s.name}`));
    }
    expect(homeless).toEqual([]);
  }, 120000);
});

// Planar area in deg2 on a sphere: shoelace on (lng, sin lat), so a degree of longitude shrinks with the latitude.
type Ring = number[][];
const ringArea = (r: Ring) => {
  const sy = (y: number) => Math.sin((y * Math.PI) / 180) * 57.3;
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * sy(r[i][1]) - r[i][0] * sy(r[j][1])) / 2;
  return Math.abs(a);
};
/** Sutherland-Hodgman against a box. */
function clipRing(r: Ring, [x0, y0, x1, y1]: BBox): Ring {
  let out = r;
  const edges: [(p: number[]) => boolean, (a: number[], b: number[]) => number[]][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  for (const [ins, cut] of edges) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length];
      const b = inp[i];
      if (ins(b)) {
        if (!ins(a)) out.push(cut(a, b));
        out.push(b);
      } else if (ins(a)) out.push(cut(a, b));
    }
    if (!out.length) break;
  }
  return out;
}
/** Rings over the date line jump from +180 to -180; shifted they stay one piece. */
const unwrapRing = (ring: Ring): Ring => {
  let prev = NaN;
  return ring.map(([lng, lat]) => {
    while (lng - prev > 180) lng -= 360;
    while (lng - prev < -180) lng += 360;
    prev = lng;
    return [lng, lat];
  });
};
const inBox = (r: Ring, b: BBox) => [-360, 0, 360].reduce((s, d) => s + ringArea(clipRing(r, [b[0] + d, b[1], b[2] + d, b[3]])), 0);

/** Maps of a whole continent: land of a member that lies completely outside them must be listed with a reason. */
const CONTINENTS = ['Europe', 'Asia', 'Africa', 'Americas', 'NorthAmerica', 'SouthAmerica', 'Australia'];
const OUTSIDE_EXCEPTIONS: [pack: string, country: string, reason: string][] = [
  ['Europe', '250', 'France: French Guiana, the Antilles and Reunion are overseas parts'],
  ['Americas', '840', 'USA: the Near Islands of the Aleutians lie beyond the date line'],
  ['NorthAmerica', '840', 'USA: the Near Islands of the Aleutians lie beyond the date line'],
  ['Americas', '250', 'France is a member for French Guiana and the Antilles only'],
  ['SouthAmerica', '250', 'France is a member for French Guiana only'],
  ['Australia', '554', 'New Zealand: the Chatham Islands lie beyond the date line'],
];

describe('a piece of a member country is on the map as a whole or not at all', () => {
  it('cuts no piece, and leaves off a continent only what is listed', () => {
    const excepted = new Set(OUTSIDE_EXCEPTIONS.map(([p, c]) => `${p}:${c}`));
    const used = new Set<string>();
    const problems: string[] = [];
    for (const pack of mapRegistry.list().filter((p) => p.countries)) {
      for (const code of pack.countries!) {
        const g = geoms.find((x) => `${x.id ?? ''}` === code || x.properties?.name === code);
        if (!g) continue; // not in the 50m atlas (Gibraltar)
        const key = `${pack.id}:${code}`;
        for (const poly of countryPolygons(g)) {
          const ring = unwrapRing(poly[0]);
          const whole = ringArea(ring);
          const inner = inBox(ring, pack.bbox);
          const at = `${key} ${g.properties?.name} at ${ring[0].map(Math.round)}`;
          // A box that ends at the date line may cut there: what lies on its other side is not counted.
          const beyond = pack.bbox[2] === 180 ? inBox(ring, [-180, -90, -168, 90]) : pack.bbox[0] === -180 ? inBox(ring, [168, -90, 180, 90]) : 0;
          if (inner > 0.05 && whole - inner - beyond > 0.05) problems.push(`${at}: cut, ${(whole - inner).toFixed(2)} deg2 outside`);
          else if (CONTINENTS.includes(pack.id) && whole > 0.05 && inner <= 0.05) {
            if (excepted.has(key)) used.add(key);
            else problems.push(`${at}: ${whole.toFixed(2)} deg2 left off`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
    expect([...excepted].filter((k) => !used.has(k))).toEqual([]); // a stale exception is an error
  });
});
