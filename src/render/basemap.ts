import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';

/**
 * Turns OpenFreeMap "positron" into the printed staff map: sand land, petrol sea, quiet lines, German names.
 * Works by layer type and source layer, so a changed upstream style loses a tint at worst and never throws.
 */

const SAND = '#e9dfc6';
const SEA = '#34626e';
const INK = '#1b2a2c';

const GERMAN: ExpressionSpecification = ['coalesce', ['get', 'name:de'], ['get', 'name:latin'], ['get', 'name_en'], ['get', 'name']];

export function styleBasemap(map: MapLibreMap): void {
  for (const layer of map.getStyle().layers) {
    const id = layer.id;
    const source = ('source-layer' in layer && layer['source-layer']) || '';
    const paint = (property: Parameters<MapLibreMap['setPaintProperty']>[1], value: string | number) => map.setPaintProperty(id, property, value);
    if (layer.type === 'background') paint('background-color', SAND);
    else if (layer.type === 'fill') {
      const color =
        source === 'water' ? SEA : /ice|glacier/.test(id) ? '#f5f2e8' : source === 'park' || /wood|park/.test(id) ? '#d8d8ae' : source === 'landuse' || source === 'building' ? '#e0d4b6' : '#e2d8bd';
      paint('fill-color', color);
      if (source === 'building' || source === 'park') paint('fill-outline-color', color);
    } else if (layer.type === 'line') {
      if (source === 'waterway') paint('line-color', SEA);
      else if (source === 'boundary') paint('line-color', '#8a7a5c');
      else paint('line-color', /casing/.test(id) ? '#cdbd98' : /dashline/.test(id) ? SAND : /rail/.test(id) ? '#bcae90' : '#d6c6a0');
    } else if (layer.type === 'symbol') {
      const text = JSON.stringify(layer.layout?.['text-field'] ?? '');
      if (!text.includes('name')) {
        if (text.includes('ref')) paint('icon-opacity', 0.45); // road shields
        continue;
      }
      map.setLayoutProperty(id, 'text-field', GERMAN);
      const water = source === 'water_name' || source === 'waterway';
      paint('text-color', water ? '#b5d0d2' : source === 'place' ? INK : '#5d5745');
      // Rivers are thin lines on sand: their names carry a sea-coloured halo, the sea's names none at all.
      paint('text-halo-color', water ? SEA : SAND);
      paint('text-halo-width', source === 'water_name' ? 0 : 1.4);
      paint('text-halo-blur', 0);
    }
  }
}

/** The sea of the province game's board, and everything around it: printed paper instead of the basemap. */
export const PAPER_SEA = '#e6d8b4';

/** The basemap's country and state names collide with the nation names, so a game fades them. */
export function fadeRegionLabels(map: MapLibreMap, faded: boolean): void {
  for (const layer of map.getStyle()?.layers ?? []) if (layer.type === 'symbol' && /^label_(country|state)/.test(layer.id)) map.setPaintProperty(layer.id, 'text-opacity', faded ? 0.35 : 1);
}

/** While the start marks name the real cities, the map's own city names would say the same twice. */
export function hideCityLabels(map: MapLibreMap, hidden: boolean): void {
  for (const { id, type } of map.getStyle()?.layers ?? []) {
    if (!/^(label_(city|town|village|other)|atlas-city)/.test(id)) continue;
    for (const property of type === 'circle' ? (['circle-opacity'] as const) : (['text-opacity', 'icon-opacity'] as const)) map.setPaintProperty(id, property, hidden ? 0 : undefined);
  }
}
