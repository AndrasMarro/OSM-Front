import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { tn } from '../i18n';
import { markBasemap, SAND } from './basemap';

/** A place worth knowing before choosing where to start: another nation, a capital (quietly named, only when zoomed in) or a real city (a dot). */
export interface Start {
  lngLat: [lng: number, lat: number];
  name: string;
  kind: 'nation' | 'capital' | 'city';
  /** Bigger marks for stronger nations and bigger cities: 1 (small) to 4. */
  weight: number;
  color: string;
}
export const CITY_COLOR = '#ffd45e';

const INK = '#1b2a2c';
// Bottom to top: MapLibre places the names of upper layers first, so nations win over capitals.
const LAYERS = ['start-city', 'start-capital', 'start-capital-names', 'start-nation', 'start-names'];
const is = (kind: Start['kind']): ExpressionSpecification => ['==', ['get', 'kind'], kind];
/** Smaller cities appear as one zooms in: the metropolises always, big cities from zoom 2, the rest from zoom 4. */
const inView: ExpressionSpecification = ['>=', ['zoom'], ['match', ['get', 'weight'], 3, 0, 2, 2, 4]];

/** Smaller marks on a whole world, so that they do not cover the small realms they stand on. */
const radius = (base: number, step: number): ExpressionSpecification => {
  const full: ExpressionSpecification = ['+', base, ['*', step, ['get', 'weight']]];
  return ['interpolate', ['linear'], ['zoom'], 1, ['*', 0.6, full], 3, full];
};

/** Marks the places on the map, or clears the marks. MapLibre places the names, so none covers another: nations first, then capitals. */
export function showStarts(map: MapLibreMap, starts: Start[]): void {
  const nations = starts.filter((s) => s.kind === 'nation').map((s) => s.name);
  starts = starts.filter((s) => s.kind !== 'capital' || !nations.includes(s.name)); // Bern the canton already names Bern the capital
  const data: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: starts.map(({ lngLat, name, kind, weight, color }) => ({ type: 'Feature', properties: { name: tn(name), kind, weight, color, rank: -weight }, geometry: { type: 'Point', coordinates: lngLat } })),
  };
  markBasemap(map, starts.length ? nations.map(tn) : null);
  const source = map.getSource<GeoJSONSource>('starts');
  if (source) source.setData(data);
  else if (starts.length) {
    map.addSource('starts', { type: 'geojson', data });
    const fonts = map.getStyle().layers.flatMap((l) => (l.type === 'symbol' && Array.isArray(l.layout?.['text-font']) ? [l.layout['text-font'] as string[]] : []));
    const face = (weight: string) => fonts.find((f) => f.join().includes(weight)) ?? fonts[0] ?? [`Noto Sans ${weight}`];
    const place = (offset: number) => ({ 'text-field': ['get', 'name'] as ExpressionSpecification, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'] as ('top' | 'bottom' | 'left' | 'right')[], 'text-radial-offset': offset, 'text-max-width': 9, 'symbol-sort-key': ['get', 'rank'] as ExpressionSpecification });
    map.addLayer({ id: 'start-city', type: 'circle', source: 'starts', filter: ['all', is('city'), inView], paint: { 'circle-radius': radius(1.5, 1), 'circle-color': ['get', 'color'], 'circle-stroke-color': INK, 'circle-stroke-width': 1.2 } });
    map.addLayer({ id: 'start-capital', type: 'circle', source: 'starts', minzoom: 3, filter: is('capital'), paint: { 'circle-radius': 2.5, 'circle-color': ['get', 'color'], 'circle-stroke-color': INK, 'circle-stroke-width': 0.8 } });
    map.addLayer({ id: 'start-capital-names', type: 'symbol', source: 'starts', minzoom: 3, filter: is('capital'), layout: { ...place(1), 'text-font': face('Regular'), 'text-size': 10.5 }, paint: { 'text-color': INK, 'text-opacity': 0.8, 'text-halo-color': SAND, 'text-halo-width': 1 } });
    map.addLayer({ id: 'start-nation', type: 'circle', source: 'starts', filter: is('nation'), paint: { 'circle-radius': radius(4, 1.5), 'circle-color': ['get', 'color'], 'circle-stroke-color': '#f7f1de', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'start-names', type: 'symbol', source: 'starts', filter: is('nation'), layout: { ...place(0.9), 'text-font': face('Bold'), 'text-size': 13 }, paint: { 'text-color': '#ffffff', 'text-halo-color': INK, 'text-halo-width': 1.6 } });
  }
  // A map's ground and territories are added later than these marks may be: keep the marks on top.
  for (const id of LAYERS) if (map.getLayer(id)) map.moveLayer(id);
}
