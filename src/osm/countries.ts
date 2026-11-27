import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import atlasUrl from 'world-atlas/countries-50m.json?url';
import { worldX, worldY, type GridProjection } from '../core/maps/projection';
import type { MapPackDefinition } from '../core/maps/types';

/**
 * Country borders of the world: Natural Earth 1:50m, as packed by `world-atlas`.
 * Loaded on demand, once; the menu preview, the in-game outlines and the map mask share it.
 */
type Atlas = Topology<{ countries: GeometryCollection<{ name: string }> }>;
let atlas: Promise<Atlas> | null = null;
const load = () => (atlas ??= fetch(atlasUrl).then((r) => r.json() as Promise<Atlas>));

type Country = Atlas['objects']['countries']['geometries'][number];
/** A pack names its countries by ISO 3166 numeric code, or by Natural Earth name where there is no code (Kosovo). */
const memberOf = (pack: MapPackDefinition) => {
  const set = new Set(pack.countries ?? []);
  return (c: Country) => set.has(`${c.id ?? ''}`) || set.has((c.properties as { name?: string } | undefined)?.name ?? '');
};

/** Mercator has no poles. */
const lat = (v: number) => Math.max(-85, Math.min(85, v));

/** Outside the countries of the pack: 2. Inside: 1. Covered by no country at all (open sea, a stray islet): 0. */
export async function countryMask(pack: MapPackDefinition, proj: GridProjection): Promise<Uint8Array> {
  const topo = await load();
  const member = memberOf(pack);
  const { width: w, height: h } = proj;
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  ctx.lineJoin = 'round';
  const draw = (wanted: boolean, color: string, grow: number) => {
    ctx.beginPath();
    for (const c of topo.objects.countries.geometries) {
      if (member(c) !== wanted) continue;
      const geo = (feature(topo, c) as GeoJSON.Feature).geometry;
      const polygons: number[][][][] = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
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
    }
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = grow * 2;
    ctx.fill('evenodd');
    ctx.stroke();
  };
  // The borders in the data are coarser than the OSM coastline. Everything is grown a little so that no
  // strip of shore falls between the two; the pack's own countries are drawn last and win along the border.
  draw(false, '#f00', 3);
  draw(true, '#0f0', 1.5);
  const px = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 1] >= 128 ? 1 : px[i * 4] >= 128 ? 2 : 0;
  return mask;
}

/**
 * Border lines for the map: every border between two countries, and - for a pack that is
 * about certain countries - the outer line around them (their coasts and their borders with others).
 */
export async function borderLines(pack: MapPackDefinition | null): Promise<GeoJSON.FeatureCollection> {
  const topo = await load();
  const countries = topo.objects.countries;
  // A border that crosses the date line would be drawn once around the world: cut it where it jumps.
  const split = (g: GeoJSON.MultiLineString): GeoJSON.MultiLineString => ({
    type: 'MultiLineString',
    coordinates: g.coordinates.flatMap((l) => {
      const parts: number[][][] = [[]];
      l.forEach((p, i) => {
        if (i && Math.abs(p[0] - l[i - 1][0]) > 180) parts.push([]);
        parts[parts.length - 1].push(p);
      });
      return parts.filter((part) => part.length > 1);
    }),
  });
  const line = (kind: string, geometry: GeoJSON.MultiLineString): GeoJSON.Feature => ({ type: 'Feature', properties: { kind }, geometry: split(geometry) });
  const features = [line('all', mesh(topo, countries, (a, b) => a !== b))];
  if (pack?.countries?.length) {
    const member = memberOf(pack);
    features.push(line('pack', mesh(topo, countries, (a, b) => (a === b ? member(a as Country) : member(a as Country) !== member(b as Country)))));
  }
  return { type: 'FeatureCollection', features };
}

/**
 * The outline of a map for its tile in the menu: SVG paths in a box of `width` units, the pack's own
 * countries (or all land, for a map without countries) and the land around them apart.
 * Points closer than half a unit are dropped, which keeps the path small.
 */
export async function silhouette(pack: MapPackDefinition, width = 120): Promise<{ own: string; other: string; width: number; height: number }> {
  const topo = await load();
  const member = pack.countries?.length ? memberOf(pack) : () => true;
  const [w, s, e, n] = pack.bbox;
  const x0 = worldX(w);
  const y0 = worldY(lat(n));
  const scale = width / (worldX(e) - x0);
  const height = Math.round((worldY(lat(s)) - y0) * scale);
  const paths = { own: '', other: '' };
  for (const c of topo.objects.countries.geometries) {
    const geo = (feature(topo, c) as GeoJSON.Feature).geometry;
    const polygons: number[][][][] = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
    let d = '';
    for (const rings of polygons) {
      for (const ring of rings) {
        // Skip rings wholly outside the box.
        if (ring.every(([lng]) => lng < w - 2) || ring.every(([lng]) => lng > e + 2) || ring.every(([, la]) => la < s - 2) || ring.every(([, la]) => la > n + 2)) continue;
        let px = Infinity;
        let py = Infinity;
        let plng = NaN;
        let part = '';
        for (const [lng, la] of ring) {
          const x = (worldX(lng) - x0) * scale;
          const y = (worldY(lat(la)) - y0) * scale;
          if (Math.abs(x - px) + Math.abs(y - py) < 0.5) continue;
          // A ring that crosses the date line jumps from one edge to the other: start a new stroke there.
          const jump = Math.abs(lng - plng) > 180;
          part += `${part && !jump ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
          px = x;
          py = y;
          plng = lng;
        }
        if (part) d += `${part}Z`;
      }
    }
    if (d) paths[member(c) ? 'own' : 'other'] += d;
  }
  return { ...paths, width, height };
}

/**
 * Everything that is not part of the map, as one GeoJSON area to dim: the land of other countries along their real
 * outlines, or - for a map that is a plain box - the world around the box. Without a hard edge of the grid's rectangle.
 */
export async function outsideArea(pack: MapPackDefinition | null): Promise<GeoJSON.FeatureCollection> {
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  if (!pack) return empty;
  const area = (geometry: GeoJSON.Geometry): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry });
  if (!pack.countries?.length) {
    const [w, s, e, n] = pack.bbox;
    const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
    const hole = [[w, s], [w, n], [e, n], [e, s], [w, s]];
    return { type: 'FeatureCollection', features: [area({ type: 'Polygon', coordinates: [world, hole] })] };
  }
  const topo = await load();
  const member = memberOf(pack);
  const [w, s, e, n] = pack.bbox;
  // The map's own countries can reach beyond the box (Anatolia on the Balkans map): those parts are dimmed too.
  // Four strips around the box do not overlap, so nothing is dimmed twice.
  const strips: [number, number, number, number][] = [[-180, -90, w, 90], [e, -90, 180, 90], [w, n, e, 90], [w, -90, e, s]];
  const features: GeoJSON.Feature[] = [];
  for (const c of topo.objects.countries.geometries) {
    const geo = (feature(topo, c) as GeoJSON.Feature).geometry;
    const polygons: number[][][][] = (geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : []).map((rings) => rings.map(unwrap));
    if (!member(c)) {
      features.push(area({ type: 'MultiPolygon', coordinates: polygons }));
      continue;
    }
    const parts = strips.flatMap((box) => polygons.map((rings) => rings.map((ring) => clip(ring, box)).filter((ring) => ring.length > 3)).filter((rings) => rings.length));
    if (parts.length) features.push(area({ type: 'MultiPolygon', coordinates: parts }));
  }
  return { type: 'FeatureCollection', features };
}

/**
 * A ring that crosses the date line jumps from +180 to -180; filled as it is, it sweeps across the whole world.
 * Shifted by 360 degrees where it jumps, it stays one piece (MapLibre draws longitudes beyond 180).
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
