import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { hideCityLabels } from './basemap';

/** A place worth knowing before choosing where to start: the capital of another nation, or a real city. */
export interface Start {
  lngLat: [lng: number, lat: number];
  name: string;
  kind: 'nation' | 'city';
  /** Bigger marks for stronger nations and bigger cities: 1 (small) to 4. */
  weight: number;
  color: string;
}
export const CITY_COLOR = '#ffd45e';

const INK = '#1b2a2c';
const LAYERS = ['start-city', 'start-nation', 'start-names'];
const isCity: ExpressionSpecification = ['==', ['get', 'kind'], 'city'];
/** Smaller cities appear as one zooms in: the metropolises always, big cities from zoom 2, the rest from zoom 4. */
const inView: ExpressionSpecification = ['>=', ['zoom'], ['match', ['get', 'weight'], 3, 0, 2, 2, 4]];

/** Smaller marks on a whole world, so that they do not cover the small realms they stand on. */
const radius = (base: number, step: number): ExpressionSpecification => {
  const full: ExpressionSpecification = ['+', base, ['*', step, ['get', 'weight']]];
  return ['interpolate', ['linear'], ['zoom'], 1, ['*', 0.6, full], 3, full];
};

/** Marks the places on the map, or clears the marks. MapLibre places the names, so none covers another: nations first, then the biggest cities. */
export function showStarts(map: MapLibreMap, starts: Start[]): void {
  const data: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: starts.map(({ lngLat, name, kind, weight, color }) => ({ type: 'Feature', properties: { name, kind, weight, color, rank: (kind === 'nation' ? 0 : 10) - weight }, geometry: { type: 'Point', coordinates: lngLat } })),
  };
  hideCityLabels(map, starts.some((s) => s.kind === 'city'));
  const source = map.getSource<GeoJSONSource>('starts');
  if (source) source.setData(data);
  else if (starts.length) {
    map.addSource('starts', { type: 'geojson', data });
    const fonts = map.getStyle().layers.flatMap((l) => (l.type === 'symbol' && Array.isArray(l.layout?.['text-font']) ? [l.layout['text-font'] as string[]] : []));
    const bold = fonts.find((f) => f.join().includes('Bold')) ?? fonts[0] ?? ['Noto Sans Bold'];
    map.addLayer({ id: 'start-city', type: 'circle', source: 'starts', filter: ['all', isCity, inView], paint: { 'circle-radius': radius(1.5, 1), 'circle-color': ['get', 'color'], 'circle-stroke-color': INK, 'circle-stroke-width': 1.2 } });
    map.addLayer({ id: 'start-nation', type: 'circle', source: 'starts', filter: ['!', isCity], paint: { 'circle-radius': radius(4, 1.5), 'circle-color': ['get', 'color'], 'circle-stroke-color': '#f7f1de', 'circle-stroke-width': 2 } });
    map.addLayer({
      id: 'start-names',
      type: 'symbol',
      source: 'starts',
      filter: ['any', ['!', isCity], inView],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': bold,
        'text-size': ['case', isCity, 11, 13],
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': ['case', isCity, 0.55, 0.9],
        'text-max-width': 9,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: { 'text-color': ['case', isCity, CITY_COLOR, '#ffffff'], 'text-halo-color': INK, 'text-halo-width': 1.6 },
    });
  }
  // A map's ground and territories are added later than these marks may be: keep the marks on top.
  for (const id of LAYERS) if (map.getLayer(id)) map.moveLayer(id);
}
