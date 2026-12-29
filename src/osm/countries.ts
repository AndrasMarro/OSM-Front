import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import atlasUrl from 'world-atlas/countries-50m.json?url';
import { atlasLine } from '../core/maps/equal-earth';
import { GridProjection, worldX, worldY } from '../core/maps/projection';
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

/** Whether the pack says which land is its own; a plain box takes all land there is. */
const bounded = (pack: MapPackDefinition) => !!(pack.countries?.length || pack.area);

/** Land as lng/lat polygons (lists of rings): the map's own - its countries and its area together, or all land for a plain box - and the other countries. */
async function landOf(pack: MapPackDefinition): Promise<{ own: number[][][][]; other: number[][][][] }> {
  const topo = await loadCountries();
  const member = bounded(pack) ? memberOf(pack) : () => true;
  const of = (wanted: boolean) => topo.objects.countries.geometries.filter((c) => member(c) === wanted).flatMap((c) => polygonsOf(topo, c));
  return { own: [...of(true), ...(pack.area ? await loadArea(pack.area) : [])], other: of(false) };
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

/** Whether a real place lies on the map's own land. An atlas map has a dummy box: any land counts. */
export async function ownLand(pack: MapPackDefinition): Promise<(lng: number, lat: number) => boolean> {
  const inside = insideOf((await landOf(pack)).own);
  const [w, s, e, n] = pack.theme === 'atlas' ? [-180, -90, 180, 90] : pack.bbox;
  return (lng, la) => lng >= w && lng <= e && la >= s && la <= n && inside(lng, la);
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

type Canvas2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
/** Fills polygons on a grid's canvas in the current colour, one by one (they may overlap), `grow` pixels larger if wanted. */
function fillLand(ctx: Canvas2D, proj: GridProjection, polygons: number[][][][], grow = 0): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = grow * 2;
  // Rings over the date line are cut there, or they would sweep across the whole grid.
  for (const rings of polygons.flatMap(cutPolygon)) {
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach(([lng, la], i) => {
        const [x, y] = proj.fromWorld(worldX(lng), worldY(lat(la)));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    }
    ctx.fill('evenodd');
    if (grow) ctx.stroke();
  }
}

/** Spreads the marked cells over the unmarked ones (0) until all are taken: each gets the value of a nearest mark. */
export function spread(mask: Uint8Array, width: number): Uint8Array {
  const queue = new Uint32Array(mask.length);
  let tail = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) queue[tail++] = i;
  for (let head = 0; head < tail; head++) {
    const c = queue[head];
    const x = c % width;
    for (const n of [x > 0 ? c - 1 : -1, x < width - 1 ? c + 1 : -1, c - width, c + width]) {
      if (n < 0 || n >= mask.length || mask[n]) continue;
      mask[n] = mask[c];
      queue[tail++] = n;
    }
  }
  return mask;
}

/**
 * Whose land a cell is: 1 the map's own, 2 anybody else's. The outlines are coarser than the OSM coast, so shores
 * and islets lie outside all of them: they belong to the nearest outline, and nothing is left undecided.
 */
export async function countryMask(pack: MapPackDefinition, proj: GridProjection): Promise<Uint8Array> {
  const { width: w, height: h } = proj;
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  const { own, other } = await landOf(pack);
  ctx.fillStyle = '#f00';
  fillLand(ctx, proj, other);
  // The own land is drawn last and a little larger: it wins along the border, and small islands leave a mark.
  ctx.fillStyle = ctx.strokeStyle = '#0f0';
  fillLand(ctx, proj, own, 0.75);
  const px = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 1] >= 128 ? 1 : px[i * 4] >= 128 ? 2 : 0;
  return spread(mask, w);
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

/** The stretches of `lines` that do not run along `others` (within some 0.2 degrees). */
function apart(lines: number[][][], others: number[][][]): number[][][] {
  const step = 0.2;
  const dense = (l: number[][]) =>
    l.flatMap(([x, y], i) => {
      const [px, py] = l[Math.max(0, i - 1)];
      const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / step));
      return Array.from({ length: n }, (_, k) => [px + ((x - px) * (k + 1)) / n, py + ((y - py) * (k + 1)) / n]);
    });
  const key = (x: number, y: number) => `${Math.round(x / step)},${Math.round(y / step)}`;
  const near = new Set<string>();
  for (const [x, y] of others.flatMap(dense)) for (const dx of [-step, 0, step]) for (const dy of [-step, 0, step]) near.add(key(x + dx, y + dy));
  return lines.flatMap((l) => {
    const runs: number[][][] = [[]];
    for (const p of dense(l)) {
      if (!near.has(key(p[0], p[1]))) runs[runs.length - 1].push(p);
      else if (runs[runs.length - 1].length) runs.push([]);
    }
    return runs.filter((r) => r.length > 1);
  });
}

/**
 * Border lines for the map, by `properties.kind`: 'all' every border between two countries (not on a historic map);
 * 'pack' the outer line around the map's own land, clipped to the box; 'edge' where the box edge cuts through that land.
 */
export async function borderLines(pack: MapPackDefinition | null): Promise<GeoJSON.FeatureCollection> {
  const topo = await loadCountries();
  const countries = topo.objects.countries;
  const line = (kind: string, coordinates: number[][][]): GeoJSON.Feature => ({ type: 'Feature', properties: { kind }, geometry: { type: 'MultiLineString', coordinates } });
  const features: GeoJSON.Feature[] = [];
  if (!pack?.area || pack.countries?.length) features.push(line('all', splitLines(mesh(topo, countries, (a, b) => a !== b).coordinates)));
  if (pack && bounded(pack)) {
    const area = pack.area ? splitLines((await loadArea(pack.area)).flat()) : [];
    const member = memberOf(pack);
    const around = pack.countries?.length ? splitLines(mesh(topo, countries, (a, b) => (a === b ? member(a as Country) : member(a as Country) !== member(b as Country))).coordinates) : [];
    // Where the area borders on the countries, the line runs inside the map: it is no outer line.
    const outer = area.length && around.length ? [...apart(area, around), ...apart(around, area)] : [...area, ...around];
    features.push(line('pack', outer.flatMap((l) => clipLine(l, pack.bbox))));
  }
  if (pack) features.push(line('edge', edgeRuns(pack.bbox, insideOf((await landOf(pack)).own))));
  return { type: 'FeatureCollection', features };
}

/**
 * The outline of a map for its tile in the menu: SVG paths in a box of `width` units, the pack's own
 * countries (or all land, for a map without countries) and the land around them apart, plus `cut`: open
 * lines where the box edge runs through the own land. Points closer than half a unit are dropped, which keeps the path small.
 */
export async function silhouette(pack: MapPackDefinition, width = 120): Promise<{ own: string; other: string; cut: string; globe: string; width: number; height: number }> {
  const topo = await loadCountries();
  const member = bounded(pack) ? memberOf(pack) : () => true;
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
    : edgeRuns(pack.bbox, insideOf((await landOf(pack)).own))
        .map((run) => run.map(([lng, la], i) => `${i ? 'L' : 'M'}${((worldX(lng) - x0) * scale).toFixed(1)} ${((worldY(lat(la)) - y0) * scale).toFixed(1)}`).join(''))
        .join('');
  return { ...paths, cut, globe, width, height };
}

/** The world around the map's box, to be dimmed as a whole. The hole is a touch smaller than the box, so no gap shows between this and `dimLand`. */
export function aroundBox([w, s, e, n]: BBox): GeoJSON.Feature {
  const d = (e - w) / 2000;
  const TOP = 85.051129; // where the web map ends; stopping at 85 would leave a bright sliver along its edge
  const world = [[-180, -TOP], [180, -TOP], [180, TOP], [-180, TOP], [-180, -TOP]];
  const [x0, y0, x1, y1] = [w > -180 ? w + d : w, s > -85 ? s + d : -TOP, e < 180 ? e - d : e, n < 85 ? n - d : TOP];
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world, [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]]] } };
}

/**
 * Everything inside the box that is not the map's own land, painted in `color` for a picture over the box, or null
 * for a plain box. The same rule as in the game (`countryMask`) decides shores and islets the outlines miss, so land
 * is clearly in or out; along the borders the real outlines are drawn on top of it. The sea is the caller's to draw again.
 */
export async function dimLand(pack: MapPackDefinition, color: string): Promise<HTMLCanvasElement | null> {
  if (!bounded(pack)) return null;
  const SIDE = 2048;
  const span = new GridProjection(pack.bbox, 1000);
  const proj = new GridProjection(pack.bbox, span.height > 1000 ? Math.round((SIDE * 1000) / span.height) : SIDE);
  const canvas = Object.assign(document.createElement('canvas'), { width: proj.width, height: proj.height });
  const ctx = canvas.getContext('2d')!;
  // Half the resolution is enough for the nearest-outline rule: its edges lie in the sea.
  const coarse = new GridProjection(pack.bbox, proj.width >> 1);
  const mask = await countryMask(pack, coarse);
  const small = new OffscreenCanvas(coarse.width, coarse.height);
  const picture = new ImageData(coarse.width, coarse.height);
  for (let i = 0; i < mask.length; i++) picture.data[i * 4 + 3] = mask[i] === 1 ? 0 : 255;
  small.getContext('2d')!.putImageData(picture, 0, 0);
  ctx.drawImage(small, 0, 0, proj.width, proj.height);
  const { own, other } = await landOf(pack);
  fillLand(ctx, proj, other);
  ctx.globalCompositeOperation = 'destination-out';
  fillLand(ctx, proj, own, 1);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, proj.width, proj.height);
  return canvas;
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
