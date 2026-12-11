import { feature } from 'topojson-client';
import { describe, expect, it } from 'vitest';
import { mapRegistry, validateMapPack } from '../core/maps/registry';
import type { BBox } from '../core/maps/types';
import atlasJson from 'world-atlas/countries-50m.json?raw';
import romeJson from '../assets/regions/rome-117.json?raw';
import { clipLine, edgeRuns, insideOf } from './countries';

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

describe('map packs with an area', () => {
  const rome = mapRegistry.get('RomanEmpire')!;
  it('validates the area rules', () => {
    expect(validateMapPack(rome)).toEqual([]);
    expect(validateMapPack({ ...rome, countries: ['380'] }).join()).toMatch(/area and countries/);
    expect(validateMapPack({ ...rome, area: 'Rome 117!' }).join()).toMatch(/area must be/);
    expect(validateMapPack({ ...rome, theme: 'mars' }).join()).toMatch(/earth theme/);
    expect(validateMapPack({ ...rome, terrain: { type: 'osm', ancient: 'yes' as unknown as boolean } }).join()).toMatch(/ancient/);
  });
  it('has every spawn inside the area', () => {
    const polygons = (JSON.parse(romeJson) as { polygons: number[][][][] }).polygons;
    const inside = insideOf(polygons);
    expect(rome.spawns.filter((s) => !inside(s.lngLat[0], s.lngLat[1])).map((s) => s.name)).toEqual([]);
  });
});

describe('new presets', () => {
  it('are valid and every country spawn lies on its own land', () => {
    const topo = JSON.parse(atlasJson);
    const geoms = topo.objects.countries.geometries as { id?: string; properties?: { name?: string } }[];
    for (const id of ['Switzerland', 'Austria', 'Germany', 'France', 'SovietUnion', 'BritishEmpire']) {
      const pack = mapRegistry.get(id)!;
      expect(validateMapPack(pack)).toEqual([]);
      const own = new Set(pack.countries);
      const polygons = geoms.filter((g) => own.has(`${g.id ?? ''}`) || own.has(g.properties?.name ?? '')).flatMap((g) => {
        const geo = (feature(topo, g as never) as unknown as GeoJSON.Feature).geometry;
        return geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
      });
      const inside = insideOf(polygons);
      expect(pack.spawns.filter((s) => !inside(s.lngLat[0], s.lngLat[1])).map((s) => `${id}: ${s.name}`)).toEqual([]);
    }
    for (const id of ['Vienna', 'NewYork']) expect(validateMapPack(mapRegistry.get(id)!)).toEqual([]);
  });
});
