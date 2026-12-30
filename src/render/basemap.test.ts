import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { fadeRegionLabels, markBasemap, staffMap } from './basemap';

const STYLE = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'https://example.test/planet' } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#f2f3f0' } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#c2c8ca', 'fill-antialias': true } },
    { id: 'highway_name', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', layout: { 'text-field': '{ref}' } },
    { id: 'label_country_1', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': '{name:latin}', 'text-size': 12 } },
  ],
} as StyleSpecification;

describe('staffMap', () => {
  const styled = staffMap(STYLE, '#000001');
  const layer = (id: string) => styled.layers.find((l) => l.id === id) as { paint: Record<string, unknown>; layout: Record<string, unknown> };

  it('is finished before the map draws: colours, German names, dark space around the world', () => {
    expect(styled.layers.map((l) => l.id)).toEqual(['space', 'background', 'world-land', 'water', 'highway_name', 'label_country_1']);
    expect(layer('space').layout.visibility).toBe('none');
    expect(layer('background').paint['background-color']).toBe('#000001');
    expect(layer('water').paint).toEqual({ 'fill-color': '#34626e', 'fill-antialias': true });
    expect(JSON.stringify(layer('label_country_1').layout['text-field'])).toContain('name:de');
    expect(layer('label_country_1').layout['text-size']).toBe(12);
    expect(layer('highway_name').layout['text-field']).toBe('{ref}');
    expect(Object.keys(styled.sources)).toEqual(['openmaptiles', 'world']);
  });

  it('leaves the style it was given alone', () => {
    expect(STYLE.layers).toHaveLength(4);
    expect(STYLE.layers[1].paint).toEqual({ 'fill-color': '#c2c8ca', 'fill-antialias': true });
  });
});

describe('basemap labels', () => {
  const set = new Map<string, unknown>();
  const map = {
    getStyle: () => ({ layers: [{ id: 'label_country_1', type: 'symbol' }, { id: 'label_city', type: 'symbol' }] }),
    setPaintProperty: (id: string, property: string, value: unknown) => set.set(`${id} ${property}`, value),
  } as unknown as MapLibreMap;

  it('hides marked nations and all city names, fading or not', () => {
    markBasemap(map, ['Island']);
    fadeRegionLabels(map, true);
    expect(JSON.stringify(set.get('label_country_1 text-opacity'))).toContain('["literal",["Island"]]],0,0.35]');
    expect(set.get('label_city text-opacity')).toBe(0);
    markBasemap(map, null);
    expect(set.get('label_country_1 text-opacity')).toBe(0.35);
    expect(set.get('label_city text-opacity')).toBeUndefined();
    fadeRegionLabels(map, false);
    expect(set.get('label_country_1 text-opacity')).toBe(1);
  });
});
