import type { Map as MapLibreMap } from 'maplibre-gl';
import { mesh } from 'topojson-client';
import { REAL_CITIES } from '../core/maps/cities';
import { atlasLine, toAtlas } from '../core/maps/equal-earth';
import { spawnsIn } from '../core/maps/presets';
import type { MapPackDefinition } from '../core/maps/types';
import { tn } from '../i18n';
import { cutPolygon, insideOf, loadCountries, polygonsOf, splitLines } from '../osm/countries';

/**
 * The ground of the atlas maps (Equal Earth): no tiles exist in this projection, so sea, land, borders
 * and names are drawn from the bundled country outlines. Same colours as the staff map (basemap.ts).
 */
const SAND = '#e9dfc6';
const SEA = '#34626e';
const INK = '#1b2a2c';
const BORDER = '#8a7a5c';

const GROUND = ['atlas-sea', 'atlas-graticule', 'atlas-land', 'atlas-coast', 'atlas-borders'];
// The "label_country" prefix makes `fadeRegionLabels` fade the names in a game, as on the other maps.
const NAMES = ['atlas-city-dot', 'atlas-city', 'label_country_atlas'];

type Data = Record<'sea' | 'graticule' | 'land' | 'coast' | 'borders' | 'countries' | 'cities', GeoJSON.FeatureCollection>;

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const shape = (geometry: GeoJSON.Geometry, properties: Record<string, unknown> = {}): GeoJSON.Feature => ({ type: 'Feature', properties, geometry });
const lines = (list: number[][][]) => collection([shape({ type: 'MultiLineString', coordinates: list.map((l) => atlasLine(l)) })]);
const point = (at: number[], name: string, rank = 0) => shape({ type: 'Point', coordinates: at }, { name, rank });

/** Area and centre of a ring (shoelace). */
function centroid(ring: number[][]): { area: number; at: number[] } {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 1; i < ring.length; i++) {
    const c = ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
    a += c;
    x += (ring[i - 1][0] + ring[i][0]) * c;
    y += (ring[i - 1][1] + ring[i][1]) * c;
  }
  return { area: Math.abs(a / 2), at: a ? [x / (3 * a), y / (3 * a)] : ring[0] };
}

async function build(): Promise<Data> {
  const topo = await loadCountries();
  const countries = topo.objects.countries;
  // The pole itself is in the data as a line of points; it is not a coast.
  const meshed = (coast: boolean) => splitLines(mesh(topo, countries, (a, b) => (a === b) === coast).coordinates).filter((l) => l.every(([, la]) => la > -89.9));

  // Names (translated for the player) and capitals from the spawn catalogue; a country's name sits in the middle of its biggest piece.
  const capitals = spawnsIn([-180, -90, 180, 90]).filter((s) => s.kind === 'nation');
  const land: number[][][][] = [];
  const names = [point(toAtlas(20, -82), tn('Antarktis'))];
  for (const c of countries.geometries) {
    const real = polygonsOf(topo, c);
    const drawn = real.flatMap(cutPolygon).map((rings) => rings.map((r) => atlasLine(r)));
    land.push(...drawn);
    const inside = insideOf(real);
    const capital = capitals.find((s) => inside(...s.lngLat));
    if (!capital || !drawn.length) continue;
    const biggest = drawn.map((rings) => centroid(rings[0])).reduce((a, b) => (b.area > a.area ? b : a));
    names.push(point(biggest.at, tn(capital.name), -biggest.area));
  }

  const outline = [[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]];
  const graticule = [outline];
  for (let lng = -150; lng <= 150; lng += 30) graticule.push([[lng, -90], [lng, 90]]);
  for (let lat = -60; lat <= 60; lat += 30) graticule.push([[-180, lat], [180, lat]]);

  return {
    sea: collection([shape({ type: 'Polygon', coordinates: [atlasLine(outline)] })]),
    graticule: lines(graticule),
    land: collection([shape({ type: 'MultiPolygon', coordinates: land })]),
    coast: lines(meshed(true)),
    borders: lines(meshed(false)),
    countries: collection(names),
    cities: collection(REAL_CITIES.filter((c) => c[4] === 1).map(([name, lng, lat, population]) => point(toAtlas(lng, lat), tn(name), -population))),
  };
}

function add(map: MapLibreMap, data: Data): void {
  for (const [name, d] of Object.entries(data)) map.addSource(`atlas-${name}`, { type: 'geojson', data: d });
  const layers = map.getStyle().layers;
  // Below the territories, the dimming and the borders of the earth maps, whichever exist already.
  const below = ['territory', 'outside', 'borders-all'].find((id) => map.getLayer(id)) ?? layers.find((l) => l.type === 'symbol')?.id;
  const fonts = layers.flatMap((l) => (l.type === 'symbol' && Array.isArray(l.layout?.['text-font']) ? [l.layout['text-font'] as string[]] : []));
  // The style's upright face; its first label layer is the italic one of the waters.
  const font = fonts.find((f) => !f.join().includes('Italic')) ?? fonts[0] ?? ['Noto Sans Regular'];
  map.addLayer({ id: 'atlas-sea', type: 'fill', source: 'atlas-sea', paint: { 'fill-color': SEA } }, below);
  map.addLayer({ id: 'atlas-graticule', type: 'line', source: 'atlas-graticule', paint: { 'line-color': '#dbe8e6', 'line-opacity': 0.14, 'line-width': 0.8 } }, below);
  map.addLayer({ id: 'atlas-land', type: 'fill', source: 'atlas-land', paint: { 'fill-color': SAND, 'fill-antialias': false } }, below);
  map.addLayer({ id: 'atlas-coast', type: 'line', source: 'atlas-coast', paint: { 'line-color': '#c9bb95', 'line-width': 0.8 } }, below);
  map.addLayer({ id: 'atlas-borders', type: 'line', source: 'atlas-borders', paint: { 'line-color': BORDER, 'line-width': 0.8 } }, below);
  const halo = { 'text-color': INK, 'text-halo-color': SAND, 'text-halo-width': 1.4 };
  map.addLayer({ id: 'atlas-city-dot', type: 'circle', source: 'atlas-cities', minzoom: 3, paint: { 'circle-radius': 2.2, 'circle-color': INK } });
  map.addLayer({ id: 'atlas-city', type: 'symbol', source: 'atlas-cities', minzoom: 3, layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'symbol-sort-key': ['get', 'rank'] }, paint: halo });
  map.addLayer({ id: 'label_country_atlas', type: 'symbol', source: 'atlas-countries', layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 6, 17], 'text-transform': 'uppercase', 'text-letter-spacing': 0.08, 'symbol-sort-key': ['get', 'rank'] }, paint: halo });
}

let data: Promise<Data> | null = null;
let wanted = false;

/** Shows the atlas ground for a pack with the 'atlas' theme and hides it for every other pack (or none). */
export async function showAtlas(map: MapLibreMap, pack: MapPackDefinition | null): Promise<void> {
  wanted = pack?.theme === 'atlas';
  if (wanted && !map.getSource('atlas-sea')) {
    const built = await (data ??= build());
    if (!map.getSource('atlas-sea')) add(map, built);
  }
  // `wanted` is read again: another map may have been picked while the outlines loaded.
  for (const id of [...GROUND, ...NAMES]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', wanted ? 'visible' : 'none');
}
