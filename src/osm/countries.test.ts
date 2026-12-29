import { feature } from 'topojson-client';
import { describe, expect, it, vi } from 'vitest';
import { mapRegistry, validateMapPack } from '../core/maps/registry';
import type { BBox } from '../core/maps/types';
import atlasJson from 'world-atlas/countries-50m.json?raw';
const regionFiles = import.meta.glob('../assets/regions/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
import { clipLine, cutPolygon, edgeRuns, insideOf, outsideArea } from './countries';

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
  it('dims all of Antarctica behind a country map, without a hole in the west', async () => {
    vi.stubGlobal('fetch', async () => new Response(atlasJson));
    const dimmed = await outsideArea(mapRegistry.get('Europe')!);
    vi.unstubAllGlobals();
    const polygons = dimmed.features.flatMap((f) => (f.geometry as GeoJSON.MultiPolygon).coordinates);
    // Every piece lies on the map as it is: nothing beyond the date line.
    expect(polygons.flat(2).every(([lng]) => lng >= -180 && lng <= 180)).toBe(true);
    const inside = insideOf(polygons);
    expect([-170, -120, -92, -60, 0, 100, 170].filter((lng) => !inside(lng, -86))).toEqual([]);
    expect([-120, -100, 0, 100].filter((lng) => !inside(lng, -78))).toEqual([]);
  });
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
    expect(validateMapPack({ ...rome, countries: ['380'] }).join()).toMatch(/area and countries/);
    expect(validateMapPack({ ...rome, area: 'Rome 117!' }).join()).toMatch(/area must be/);
    expect(validateMapPack({ ...rome, theme: 'mars' }).join()).toMatch(/earth theme/);
    expect(validateMapPack({ ...rome, terrain: { type: 'osm', ancient: 'yes' as unknown as boolean } }).join()).toMatch(/ancient/);
  });
  it('has every spawn of every area preset inside its area', () => {
    const stray: string[] = [];
    for (const pack of mapRegistry.list().filter((p) => p.area)) {
      const polygons = (JSON.parse(regionFiles[`../assets/regions/${pack.area}.json`]) as { polygons: number[][][][] }).polygons;
      const inside = insideOf(polygons);
      stray.push(...pack.spawns.filter((s) => !inside(s.lngLat[0], s.lngLat[1])).map((s) => `${pack.id}: ${s.name}`));
    }
    expect(stray).toEqual([]);
  });
});

describe('new presets', () => {
  it('are valid and every country spawn lies on its own land', () => {
    const topo = JSON.parse(atlasJson);
    const geoms = topo.objects.countries.geometries as { id?: string; properties?: { name?: string } }[];
    const stray: string[] = [];
    for (const id of mapRegistry.list().filter((p) => p.countries).map((p) => p.id)) {
      const pack = mapRegistry.get(id)!;
      expect(validateMapPack(pack)).toEqual([]);
      const own = new Set(pack.countries);
      const polygons = geoms.filter((g) => own.has(`${g.id ?? ''}`) || own.has(g.properties?.name ?? '')).flatMap((g) => {
        const geo = (feature(topo, g as never) as unknown as GeoJSON.Feature).geometry;
        return geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
      });
      const inside = insideOf(polygons);
      stray.push(...pack.spawns.filter((s) => !inside(s.lngLat[0], s.lngLat[1])).map((s) => `${id}: ${s.name}`));
    }
    expect(stray).toEqual([]);
    for (const id of ['Vienna', 'NewYork']) expect(validateMapPack(mapRegistry.get(id)!)).toEqual([]);
  });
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

/** [packId, country code, reason]: land of a member that deliberately lies outside the map's box. */
const OUTSIDE_EXCEPTIONS: [pack: string, country: string, reason: string][] = [
  ['Europe', '250', 'France: French Guiana, Reunion and the other overseas parts are not the subject of the Europe map'],
  ['Europe', '528', 'Netherlands: Caribbean Netherlands'],
  ['Europe', '578', 'Norway: Svalbard, polar remnant north of the box'],
  ['Europe', '643', 'Russia: everything east of the Urals, plus Franz Josef Land and Novaya Zemlya'],
  ['NorthAmerica', '124', 'Canada: Arctic archipelago north of the box'],
  ['NorthAmerica', '304', 'Greenland: ice sheet north and east of the box; the settled south-west coast is inside'],
  ['SouthAmerica', '250', 'France itself: only French Guiana is the subject'],
  ['Balkans', '792', 'Turkey: Anatolia; the map shows Thrace and the Bosporus'],
  ['Russia', '643', 'Russia: Franz Josef Land and Severnaya Zemlya (polar), Chukotka east of the date line'],
  ['Australia', '554', 'New Zealand: Chatham Islands across the date line'],
  ['Australia', '242', 'Fiji: islands east of the date line'],
  ['Scandinavia', '578', 'Norway: Svalbard, polar remnant'],
  ['Iberia', '620', 'Portugal: the Azores lie 1500 km out in the Atlantic'],
  ['CentralEurope', '528', 'Netherlands: Caribbean Netherlands'],
  ['France', '250', 'France: overseas parts (Guiana, Reunion, ...)'],
  ['SovietUnion', '643', 'Russia: Franz Josef Land and Severnaya Zemlya (polar), Chukotka east of the date line'],
];

describe('maps cut off no land of their own countries', () => {
  it('keeps every member within 0.5 % and every island group under 0.5 deg2 outside the box, unless excepted', () => {
    const topo = JSON.parse(atlasJson);
    const geoms = topo.objects.countries.geometries as { id?: string; properties?: { name?: string } }[];
    const excepted = new Set(OUTSIDE_EXCEPTIONS.map(([p, c]) => `${p}:${c}`));
    const used = new Set<string>();
    const problems: string[] = [];
    for (const pack of mapRegistry.list().filter((p) => p.countries)) {
      for (const code of pack.countries!) {
        const g = geoms.find((x) => `${x.id ?? ''}` === code || x.properties?.name === code);
        if (!g) continue; // not in the 50m atlas (Gibraltar)
        const geo = (feature(topo, g as never) as unknown as GeoJSON.Feature).geometry;
        const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
        let total = 0;
        let outside = 0;
        let biggest = 0;
        for (const poly of polys) {
          const rings = poly.map(unwrapRing);
          const holes = rings.slice(1);
          const whole = ringArea(rings[0]) - holes.reduce((s, h) => s + ringArea(h), 0);
          const inner = inBox(rings[0], pack.bbox) - holes.reduce((s, h) => s + inBox(h, pack.bbox), 0);
          total += whole;
          outside += whole - inner;
          biggest = Math.max(biggest, whole - inner);
        }
        const key = `${pack.id}:${code}`;
        if (outside / total > 0.005 || biggest > 0.5) {
          if (excepted.has(key)) used.add(key);
          else problems.push(`${key} ${g.properties?.name}: ${((outside / total) * 100).toFixed(1)} % outside, biggest piece ${biggest.toFixed(2)} deg2`);
        }
      }
    }
    expect(problems).toEqual([]);
    expect([...excepted].filter((k) => !used.has(k))).toEqual([]); // a stale exception is an error
  });
});
