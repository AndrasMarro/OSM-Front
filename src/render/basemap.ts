import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { lang } from '../i18n';

/**
 * Turns OpenFreeMap "positron" into the printed staff map: sand land, petrol sea, quiet lines, names in the player's language.
 * Works by layer type and source layer, so a changed upstream style loses a tint at worst and never throws.
 */

export const SAND = '#e9dfc6';
const SEA = '#34626e';
const INK = '#1b2a2c';

const NAME: ExpressionSpecification = ['coalesce', ['get', lang === 'de' ? 'name:de' : 'name:en'], ['get', 'name:latin'], ['get', 'name_en'], ['get', 'name']];

/** The world itself; beyond 85 degrees and past the date line there is no map. */
const WORLD: GeoJSON.Feature = {
  type: 'Feature',
  properties: {},
  geometry: { type: 'Polygon', coordinates: [[[-180, -85.051129], [180, -85.051129], [180, 85.051129], [-180, 85.051129], [-180, -85.051129]]] },
};

/**
 * The style as the game wants it, made before the map draws anything: recoloured afterwards, it would show in its own
 * grey with English names first. `space` is the dark around the world; the land colour lies only on the world itself.
 * The hidden layer `space` covers everything below the ground of other planets.
 */
export function staffMap(style: StyleSpecification, space: string): StyleSpecification {
  const layers = style.layers.map(staffLayer);
  const ground = layers.findIndex((l) => l.type === 'background');
  if (ground >= 0) layers.splice(ground, 1, { ...layers[ground], paint: { 'background-color': space } } as LayerSpecification, { id: 'world-land', type: 'fill', source: 'world', paint: { 'fill-color': SAND, 'fill-antialias': false } });
  return {
    ...style,
    sources: { ...style.sources, world: { type: 'geojson', data: WORLD } },
    layers: [{ id: 'space', type: 'background', paint: { 'background-color': space }, layout: { visibility: 'none' } }, ...layers],
  };
}

function staffLayer(layer: LayerSpecification): LayerSpecification {
  const id = layer.id;
  const source = ('source-layer' in layer && layer['source-layer']) || '';
  const paint = (values: Record<string, string | number>, layout = {}) => ({ ...layer, paint: { ...layer.paint, ...values }, layout: { ...layer.layout, ...layout } }) as LayerSpecification;
  if (layer.type === 'fill') {
    const color =
      source === 'water' ? SEA : /ice|glacier/.test(id) ? '#f5f2e8' : source === 'park' || /wood|park/.test(id) ? '#d8d8ae' : source === 'landuse' || source === 'building' ? '#e0d4b6' : '#e2d8bd';
    return paint(source === 'building' || source === 'park' ? { 'fill-color': color, 'fill-outline-color': color } : { 'fill-color': color });
  }
  if (layer.type === 'line') {
    if (source === 'waterway') return paint({ 'line-color': SEA });
    if (source === 'boundary') return paint({ 'line-color': '#8a7a5c' });
    return paint({ 'line-color': /casing/.test(id) ? '#cdbd98' : /dashline/.test(id) ? SAND : /rail/.test(id) ? '#bcae90' : '#d6c6a0' });
  }
  if (layer.type !== 'symbol') return layer;
  const text = JSON.stringify(layer.layout?.['text-field'] ?? '');
  if (!text.includes('name')) return text.includes('ref') ? paint({ 'icon-opacity': 0.45 }) : layer; // road shields
  const water = source === 'water_name' || source === 'waterway';
  // Rivers are thin lines on sand: their names carry a sea-coloured halo, the sea's names none at all.
  return paint(
    { 'text-color': water ? '#b5d0d2' : source === 'place' ? INK : '#5d5745', 'text-halo-color': water ? SEA : SAND, 'text-halo-width': source === 'water_name' ? 0 : 1.4, 'text-halo-blur': 0 },
    { 'text-field': NAME },
  );
}

/** The sea of the province game's board, and everything around it: printed paper instead of the basemap. */
export const PAPER_SEA = '#e6d8b4';

let faded = false;
/** The nations named by the start marks; null while there are no marks. */
let marked: string[] | null = null;

/** The basemap's country and state names collide with the nation names, so a game fades them. */
export function fadeRegionLabels(map: MapLibreMap, fade: boolean): void {
  faded = fade;
  paintLabels(map);
}

/** While there are start marks, the map's own city names and the marked nations' country names would say the same twice. */
export function markBasemap(map: MapLibreMap, nations: string[] | null): void {
  marked = nations;
  paintLabels(map);
}

/** The one owner of the basemap's label opacity; call again when layers were added. */
export function paintLabels(map: MapLibreMap): void {
  const base = faded ? 0.35 : 1;
  const region: number | ExpressionSpecification = marked?.length ? ['case', ['in', NAME, ['literal', marked]], 0, base] : base;
  for (const { id, type } of map.getStyle()?.layers ?? []) {
    if (type === 'symbol' && /^label_(country|state)/.test(id)) map.setPaintProperty(id, 'text-opacity', region);
    else if (/^(label_(city|town|village|other)|atlas-city)/.test(id))
      for (const property of type === 'circle' ? (['circle-opacity'] as const) : (['text-opacity', 'icon-opacity'] as const)) map.setPaintProperty(id, property, marked ? 0 : undefined);
  }
}
