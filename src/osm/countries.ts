import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import atlasUrl from 'world-atlas/countries-50m.json?url';
import { atlasLine } from '../core/maps/equal-earth';
import { worldX, worldY, type GridProjection } from '../core/maps/projection';
import type { BBox, MapPackDefinition } from '../core/maps/types';

/**
 * Country borders of the world: Natural Earth 1:50m, as packed by `world-atlas`.
 * Loaded on demand, once; the menu preview, the in-game outlines and the map mask share it.
 */
type Atlas = Topology<{ countries: GeometryCollection<{ name: string }> }>;
let atlas: Promise<Atlas> | null = null;
export const loadCountries = () => (atlas ??= fetch(atlasUrl).then((r) => r.json() as Promise<Atlas>));

/** Historic realms: polygon files in `src/assets/regions`, fetched on demand and cached per id. */
const regionUrls = import.meta.glob<string>('/src/assets/regions/*.json', { query: '?url', import: 'default', eager: true });
const regions = new Map<string, Promise<number[][][][]>>();
const loadArea = (id: string) => {
  let polygons = regions.get(id);
  if (!polygons) {
    const url = regionUrls[`/src/assets/regions/${id}.json`];
    polygons = url ? fetch(url).then((r) => r.json() as Promise<{ polygons: number[][][][] }>).then((j) => j.polygons) : Promise.reject(new Error(`unknown region ${id}`));
    regions.set(id, polygons);
  }
  return polygons;
};

type Country = Atlas['objects']['countries']['geometries'][number];
/** A pack names its countries by ISO 3166 numeric code, or by Natural Earth name where there is no code (Kosovo). */
const memberOf = (pack: MapPackDefinition) => {
  const set = new Set(pack.countries ?? []);
  return (c: Country) => set.has(`${c.id ?? ''}`) || set.has((c.properties as { name?: string } | undefined)?.name ?? '');
};

export const polygonsOf = (topo: Atlas, c: Country): number[][][][] => {
  const geo = (feature(topo, c) as GeoJSON.Feature).geometry;
  return geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
};

/** The map's own land as lng/lat polygons (lists of rings): its countries, its historic area, or - for a plain box - all land. */
async function ownPolygons(pack: MapPackDefinition): Promise<number[][][][]> {
  if (pack.area) return loadArea(pack.area);
  const topo = await loadCountries();
  const member = pack.countries?.length ? memberOf(pack) : () => true;
  return topo.objects.countries.geometries.filter(member).flatMap((c) => polygonsOf(topo, c));
}

/** Even-odd point-in-polygon over many polygons; a ring's bounding box rules out most rings at once. */
export function insideOf(polygons: number[][][][]): (lng: number, lat: number) => boolean {
  const rings = polygons.flatMap(cutPolygon).flatMap((p) =>
    p.map((ring) => {
      const xs = ring.map((q) => q[0]);
      const ys = ring.map((q) => q[1]);
      return { ring, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    }),
  );
  const odd = (lng: number, la: number) => {
    let inside = false;
    for (const { ring, x0, x1, y0, y1 } of rings) {
      if (lng < x0 || lng > x1 || la < y0 || la > y1) continue;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > la !== yj > la && lng < ((xj - xi) * (la - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside;
  };
  // -180 and 180 are the same meridian.
  return (lng, la) => odd(lng, la) || odd(lng > 0 ? lng - 360 : lng + 360, la);
}

/** A polyline cut to a box: a run is split where it leaves the box, and cut at the boundary (Liang-Barsky per segment). */
export function clipLine(line: number[][], [x0, y0, x1, y1]: BBox): number[][][] {
  const runs: number[][][] = [];
  let run: number[][] = [];
  const flush = () => {
    if (run.length > 1) runs.push(run);
    run = [];
  };
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    const dx = bx - ax;
    const dy = by - ay;
    let t0 = 0;
    let t1 = 1;
    let out = false;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (p === 0) out ||= q < 0;
      else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (out || t0 > t1) {
      flush();
      continue;
    }
    if (t0 > 0) flush();
    if (!run.length) run.push([ax + dx * t0, ay + dy * t0]);
    run.push([ax + dx * t1, ay + dy * t1]);
    if (t1 < 1) flush();
  }
  flush();
  return runs;
}

/** The stretches of the four box edges that lie on land (`inside`): where the map cuts through land. Runs of at least two samples. */
export function edgeRuns([w, s, e, n]: BBox, inside: (lng: number, lat: number) => boolean, samples = 512): number[][][] {
  const runs: number[][][] = [];
  for (const [ax, ay, bx, by] of [[w, s, e, s], [e, s, e, n], [e, n, w, n], [w, n, w, s]]) {
    let run: number[][] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      if (inside(x, y)) run.push([x, y]);
      else {
        if (run.length > 1) runs.push(run);
        run = [];
      }
    }
    if (run.length > 1) runs.push(run);
  }
  return runs;
}

/** Mercator has no poles. */
const lat = (v: number) => Math.max(-85, Math.min(85, v));

/** Outside the countries of the pack: 2. Inside: 1. Covered by no country at all (open sea, a stray islet): 0. */
export async function countryMask(pack: MapPackDefinition, proj: GridProjection): Promise<Uint8Array> {
  const { width: w, height: h } = proj;
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  ctx.lineJoin = 'round';
  const draw = (polygons: number[][][][], color: string, grow: number) => {
    ctx.beginPath();
    for (const rings of polygons) {
      for (const ring of rings) {
        ring.forEach(([lng, la], i) => {
          const [x, y] = proj.fromWorld(worldX(lng), worldY(lat(la)));
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
    }
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = grow * 2;
    ctx.fill('evenodd');
    ctx.stroke();
  };
  // The borders in the data are coarser than the OSM coastline. Everything is grown a little so that no
  // strip of shore falls between the two; the pack's own countries are drawn last and win along the border.
  if (pack.area) {
    ctx.fillStyle = '#f00';
    ctx.fillRect(0, 0, w, h);
    draw(await loadArea(pack.area), '#0f0', 1.5);
  } else {
    const topo = await loadCountries();
    const member = memberOf(pack);
    const of = (wanted: boolean) => topo.objects.countries.geometries.filter((c) => member(c) === wanted).flatMap((c) => polygonsOf(topo, c));
    draw(of(false), '#f00', 3);
    draw(of(true), '#0f0', 1.5);
  }
  const px = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 1] >= 128 ? 1 : px[i * 4] >= 128 ? 2 : 0;
  return mask;
}

/** A border that crosses the date line would be drawn once around the world: cut it where it jumps. */
export const splitLines = (lines: number[][][]) =>
  lines.flatMap((l) => {
    const parts: number[][][] = [[]];
    l.forEach((p, i) => {
      if (i && Math.abs(p[0] - l[i - 1][0]) > 180) parts.push([]);
      parts[parts.length - 1].push(p);
    });
    return parts.filter((part) => part.length > 1);
  });

/**
 * Border lines for the map, by `properties.kind`: 'all' every border between two countries (not on a historic map);
 * 'pack' the outer line around the map's own land, clipped to the box; 'edge' where the box edge cuts through that land.
 */
export async function borderLines(pack: MapPackDefinition | null): Promise<GeoJSON.FeatureCollection> {
  const topo = await loadCountries();
  const countries = topo.objects.countries;
  const line = (kind: string, coordinates: number[][][]): GeoJSON.Feature => ({ type: 'Feature', properties: { kind }, geometry: { type: 'MultiLineString', coordinates } });
  const features: GeoJSON.Feature[] = [];
  if (!pack?.area) features.push(line('all', splitLines(mesh(topo, countries, (a, b) => a !== b).coordinates)));
  if (pack?.area) features.push(line('pack', splitLines((await loadArea(pack.area)).flat()).flatMap((l) => clipLine(l, pack.bbox))));
  else if (pack?.countries?.length) {
    const member = memberOf(pack);
    const outer = mesh(topo, countries, (a, b) => (a === b ? member(a as Country) : member(a as Country) !== member(b as Country)));
    features.push(line('pack', splitLines(outer.coordinates).flatMap((l) => clipLine(l, pack.bbox))));
  }
  if (pack) features.push(line('edge', edgeRuns(pack.bbox, insideOf(await ownPolygons(pack)))));
  return { type: 'FeatureCollection', features };
}

/**
 * The outline of a map for its tile in the menu: SVG paths in a box of `width` units, the pack's own
 * countries (or all land, for a map without countries) and the land around them apart, plus `cut`: open
 * lines where the box edge runs through the own land. Points closer than half a unit are dropped, which keeps the path small.
 */
export async function silhouette(pack: MapPackDefinition, width = 120): Promise<{ own: string; other: string; cut: string; globe: string; width: number; height: number }> {
  const topo = await loadCountries();
  const member = pack.countries?.length && !pack.area ? memberOf(pack) : () => !pack.area;
  // An atlas map shows the world in the Equal Earth shape: its coastlines are projected, and it has an outline.
  const atlas = pack.theme === 'atlas';
  const [w, s, e, n] = pack.bbox;
  const x0 = worldX(w);
  const y0 = worldY(lat(n));
  const scale = width / (worldX(e) - x0);
  const height = Math.round((worldY(lat(s)) - y0) * scale);
  const pathOf = (polygons: number[][][][]) => {
    let d = '';
    // Rings over the date line are cut there: split strokes would be closed with straight lines and fill a stripe across the tile.
    for (const rings of polygons.flatMap(cutPolygon).map((p) => (atlas ? p.map((r) => atlasLine(r)) : p))) {
      for (const ring of rings) {
        // Skip rings wholly outside the box.
        if (ring.every(([lng]) => lng < w - 2) || ring.every(([lng]) => lng > e + 2) || ring.every(([, la]) => la < s - 2) || ring.every(([, la]) => la > n + 2)) continue;
        let px = Infinity;
        let py = Infinity;
        let part = '';
        for (const [lng, la] of ring) {
          const x = (worldX(lng) - x0) * scale;
          const y = (worldY(lat(la)) - y0) * scale;
          if (Math.abs(x - px) + Math.abs(y - py) < 0.5) continue;
          part += `${part ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
          px = x;
          py = y;
        }
        if (part) d += `${part}Z`;
      }
    }
    return d;
  };
  const paths = { own: pack.area ? pathOf(await loadArea(pack.area)) : '', other: '' };
  for (const c of topo.objects.countries.geometries) paths[member(c) ? 'own' : 'other'] += pathOf(polygonsOf(topo, c));
  // The globe's outline: up the date line in the east, back down in the west.
  const globe = atlas ? pathOf([[[[-180, -90], [0, -90], [180, -90], [180, 0], [180, 90], [0, 90], [-180, 90], [-180, 0], [-180, -90]]]]) : '';
  const cut = atlas
    ? ''
    : edgeRuns(pack.bbox, insideOf(await ownPolygons(pack)))
        .map((run) => run.map(([lng, la], i) => `${i ? 'L' : 'M'}${((worldX(lng) - x0) * scale).toFixed(1)} ${((worldY(lat(la)) - y0) * scale).toFixed(1)}`).join(''))
        .join('');
  return { ...paths, cut, globe, width, height };
}

/**
 * Everything that is not part of the map, as one GeoJSON area to dim: the land of other countries along their real
 * outlines, or - for a map that is a plain box - the world around the box. Without a hard edge of the grid's rectangle.
 */
export async function outsideArea(pack: MapPackDefinition | null): Promise<GeoJSON.FeatureCollection> {
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  if (!pack) return empty;
  const area = (geometry: GeoJSON.Geometry): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry });
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  if (pack.area) {
    // The world ring runs counter-clockwise; MapLibre takes a ring of the opposite winding for a hole.
    const turn = (ring: number[][]) => ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0);
    const holes = (await loadArea(pack.area)).map((rings) => (turn(rings[0]) > 0 ? [...rings[0]].reverse() : rings[0]));
    return { type: 'FeatureCollection', features: [area({ type: 'Polygon', coordinates: [world, ...holes] })] };
  }
  if (!pack.countries?.length) {
    const [w, s, e, n] = pack.bbox;
    const hole = [[w, s], [w, n], [e, n], [e, s], [w, s]];
    return { type: 'FeatureCollection', features: [area({ type: 'Polygon', coordinates: [world, hole] })] };
  }
  const topo = await loadCountries();
  const member = memberOf(pack);
  const [w, s, e, n] = pack.bbox;
  // The map's own countries can reach beyond the box (Anatolia on the Balkans map): those parts are dimmed too.
  // Four strips around the box do not overlap, so nothing is dimmed twice.
  const strips: [number, number, number, number][] = [[-180, -90, w, 90], [e, -90, 180, 90], [w, n, e, 90], [w, -90, e, s]];
  const features: GeoJSON.Feature[] = [];
  for (const c of topo.objects.countries.geometries) {
    const polygons = polygonsOf(topo, c).flatMap(cutPolygon);
    if (!member(c)) {
      // The ice shelves of Antarctica (010) reach beyond its outline: everything south of 60 degrees; the sea is drawn on top again.
      const south = [[-180, -90], [0, -90], [180, -90], [180, -60], [0, -60], [-180, -60], [-180, -90]];
      features.push(area({ type: 'MultiPolygon', coordinates: c.id === '010' ? [[south]] : polygons }));
      continue;
    }
    const parts = strips.flatMap((box) => polygons.map((rings) => rings.map((ring) => clip(ring, box)).filter((ring) => ring.length > 3)).filter((rings) => rings.length));
    if (parts.length) features.push(area({ type: 'MultiPolygon', coordinates: parts }));
  }
  return { type: 'FeatureCollection', features };
}

/**
 * A ring that crosses the date line jumps from +180 to -180; filled as it is, it sweeps across the whole world.
 * Shifted by 360 degrees where it jumps, it stays one piece.
 */
function unwrap(ring: number[][]): number[][] {
  let prev = NaN;
  return ring.map(([lng, lat]) => {
    while (lng - prev > 180) lng -= 360;
    while (lng - prev < -180) lng += 360;
    prev = lng;
    return [lng, lat];
  });
}

/** A ring that runs once around a pole (Antarctica) does not end where it began: it is closed along the pole. */
function closePole(ring: number[][]): number[][] {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (Math.abs(last[0] - first[0]) <= 180) return ring;
  const pole = ring.reduce((sum, p) => sum + p[1], 0) < 0 ? -90 : 90;
  return [...ring, [last[0], pole], [first[0], pole], first];
}

/**
 * A polygon (list of rings) as pieces that all lie within -180..180 and can be filled as they are:
 * cut at the date line, closed along the pole where it runs around it.
 */
export function cutPolygon(rings: number[][][]): number[][][][] {
  // The atlas data also carries the pole itself as a ring; it encloses nothing.
  const whole = rings.filter((r) => r.some(([, la]) => Math.abs(la) < 89.9)).map((r) => closePole(unwrap(r)));
  return [-360, 0, 360]
    .map((d) => whole.map((r) => clip(r, [d - 180, -90, d + 180, 90]).map(([x, y]) => [x - d, y])).filter((r) => r.length > 3))
    .filter((p) => p.length);
}

/** Sutherland-Hodgman: the part of a ring inside an axis-aligned box. */
function clip(ring: number[][], [x0, y0, x1, y1]: [number, number, number, number]): number[][] {
  const edges: [(p: number[]) => boolean, (a: number[], b: number[]) => number[]][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  let out = ring;
  for (const [inside, cut] of edges) {
    const input = out;
    out = [];
    input.forEach((p, i) => {
      const prev = input[(i + input.length - 1) % input.length];
      if (inside(p)) {
        if (!inside(prev)) out.push(cut(prev, p));
        out.push(p);
      } else if (inside(prev)) out.push(cut(prev, p));
    });
    if (!out.length) return [];
  }
  return [...out, out[0]];
}
