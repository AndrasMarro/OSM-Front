import { PRESETS } from './presets';
import type { MapPackDefinition } from './types';

/** Mercator cannot show the poles. */
const MAX_LAT = 85.05;

/** Returns what is wrong with a map pack; empty if it is usable. Custom maps arrive as untrusted JSON. */
export function validateMapPack(p: MapPackDefinition): string[] {
  if (typeof p !== 'object' || p === null) return ['a map pack must be an object'];
  const errors: string[] = [];
  const [minLng, minLat, maxLng, maxLat]: number[] = Array.isArray(p.bbox) ? p.bbox : [NaN, NaN, NaN, NaN];
  if (typeof p.id !== 'string' || typeof p.name !== 'string' || !p.id || !p.name || p.id.length > 100 || p.name.length > 60) errors.push('id and name are required (short strings)');
  if (p.year !== undefined && !(Number.isInteger(p.year) && p.year >= -4000 && p.year <= 2100)) errors.push('year must be an integer from -4000 to 2100');
  if (![minLng, minLat, maxLng, maxLat].every(Number.isFinite)) errors.push('bbox must be four numbers');
  else {
    if (minLng >= maxLng || minLat >= maxLat) errors.push('bbox must be [minLng, minLat, maxLng, maxLat]');
    if (minLng < -180 || maxLng > 180 || minLat < -MAX_LAT || maxLat > MAX_LAT) errors.push('bbox exceeds the Web Mercator world');
  }
  if (!Number.isInteger(p.grid?.width) || p.grid.width < 64 || p.grid.width > 2048) errors.push('grid.width must be an integer from 64 to 2048');
  if (!(p.zoom?.min >= 0 && p.zoom.min <= p.zoom.max && p.zoom.max <= 22)) errors.push('zoom must be 0 <= min <= max <= 22');
  if (p.terrain?.type === 'mask') {
    if (typeof p.terrain.url !== 'string' || !/^(data:image\/|https:\/\/|\.?\/)/.test(p.terrain.url)) errors.push('terrain.url must be a data:, https: or relative image URL');
  } else if (p.terrain?.type === 'planet') {
    if (!['mars', 'moon'].includes(p.terrain.planet) || !Number.isInteger(p.terrain.seed)) errors.push('planet terrain needs planet (mars, moon) and an integer seed');
  } else if (p.terrain?.type !== 'osm') errors.push('unknown terrain source');
  if (p.theme !== undefined && !['earth', 'mars', 'moon', 'plain', 'atlas'].includes(p.theme)) errors.push('unknown theme');
  else if (p.theme && p.theme !== 'earth' && p.countries !== undefined) errors.push('maps with a theme other than earth cannot list countries');
  if (!Array.isArray(p.spawns) || p.spawns.length > 500) errors.push('spawns must be an array of at most 500 points');
  else if (!p.spawns.every((s) => typeof s?.name === 'string' && s.name.length <= 60 && Array.isArray(s.lngLat) && s.lngLat.slice(0, 2).every(Number.isFinite) && ['nation', 'tribe', 'eliteTribe'].includes(s.kind)))
    errors.push('every spawn needs a name, lngLat and a kind (nation, tribe, eliteTribe)');
  else if (!p.spawns.every((s) => s.strength === undefined || (Number.isFinite(s.strength) && s.strength >= 1 && s.strength <= 4)))
    errors.push('spawn strength must be a number from 1 to 4');
  if (p.countries !== undefined && !(Array.isArray(p.countries) && p.countries.length <= 300 && p.countries.every((c) => typeof c === 'string' && c.length <= 40)))
    errors.push('countries must be an array of at most 300 short strings');
  if (p.area !== undefined) {
    if (typeof p.area !== 'string' || !/^[a-z0-9-]{1,40}$/.test(p.area)) errors.push('area must be a region id (a-z, 0-9, -; at most 40 characters)');
    if (p.theme && p.theme !== 'earth') errors.push('area needs the earth theme');
  }
  if (p.terrain?.type === 'osm' && p.terrain.ancient !== undefined && typeof p.terrain.ancient !== 'boolean') errors.push('terrain.ancient must be a boolean');
  if (!(Number.isInteger(p.randomTribes) && p.randomTribes >= 0 && p.randomTribes <= 500)) errors.push('randomTribes must be an integer from 0 to 500');
  if (p.opponents !== undefined && !([p.opponents?.nations, p.opponents?.tribes].every((n) => Number.isInteger(n) && n >= 0 && n <= 500)))
    errors.push('opponents must give nations and tribes as integers from 0 to 500');
  const r = p.rules;
  if (
    r !== undefined &&
    !(Number.isInteger(r?.startGold) && r.startGold >= 0 && r.startGold <= 100000 && [r.incomePct, r.growthPct].every((v) => Number.isInteger(v) && v >= 10 && v <= 1000) && Array.isArray(r.disabled) && r.disabled.length <= 50 && r.disabled.every((id) => typeof id === 'string' && id.length <= 40))
  )
    errors.push('rules must give startGold, incomePct, growthPct and a list of disabled ids');
  if (p.terrainWeights !== undefined && (typeof p.terrainWeights !== 'object' || p.terrainWeights === null || !Object.values(p.terrainWeights).every((w) => Number.isFinite(w) && (w as number) > 0)))
    errors.push('terrainWeights must map terrain names to positive numbers');
  return errors;
}

/** All selectable maps. Presets are registered up front; custom maps are added at runtime through `register`. */
export class MapRegistry {
  private readonly packs = new Map<string, MapPackDefinition>();

  register(pack: MapPackDefinition): void {
    const errors = validateMapPack(pack);
    if (errors.length) throw new Error(`Invalid map pack "${pack.id}": ${errors.join('; ')}`);
    this.packs.set(pack.id, pack);
  }

  get(id: string): MapPackDefinition | undefined {
    return this.packs.get(id);
  }

  list(): MapPackDefinition[] {
    return [...this.packs.values()];
  }
}

export const mapRegistry = new MapRegistry();
for (const pack of PRESETS) mapRegistry.register(pack);
