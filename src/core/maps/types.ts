import type { Rules } from '../game';
import type { TerrainName } from '../terrain';
import type { Division } from './division';

export type BBox = [minLng: number, minLat: number, maxLng: number, maxLat: number];

export type SpawnKind = 'nation' | 'tribe' | 'eliteTribe';

export interface SpawnPoint {
  name: string;
  lngLat: [lng: number, lat: number];
  kind: SpawnKind;
  /** Library flag id for a nation that is not named after a state (e.g. 'aq'); otherwise the flag is found by name. */
  flag?: string;
  /** A stronger start, 1 to 4 (1 if omitted): start area, troops and gold grow with it, and the population grows faster. */
  strength?: number;
}

/** Where the terrain grid of a map comes from. */
export type TerrainSource =
  /** Generated from OSM vector tiles (plus elevation) for the map's bounding box. */
  /** `ancient`: no motorways and railways (real or synthesised), for a map set before them. */
  | { type: 'osm'; zoom?: number; mountainElevation?: number; ancient?: boolean }
  /** PNG terrain mask, one pixel per cell, red channel = terrain id. Loader lands with the custom-map importer (phase 3). */
  | { type: 'mask'; url: string }
  /** Procedural Mars or Moon (see planets.ts), laid onto FANTASY_BBOX. */
  | { type: 'planet'; planet: 'mars' | 'moon'; seed: number };

/**
 * Look of a map: basemap, palette and terrain names. 'plain' is for editor maps. Earth if omitted.
 * 'atlas' is the Earth in the Equal Earth projection (see equal-earth.ts): the bbox is then a dummy
 * rectangle, and real coordinates such as cities are projected onto it.
 */
export type MapTheme = 'earth' | 'mars' | 'moon' | 'plain' | 'atlas';

/**
 * Plain-JSON description of a map. Presets and custom maps use this one
 * schema, so a new region is data, not code: register it with the MapRegistry.
 */
export interface MapPackDefinition {
  id: string;
  name: string;
  /** The year a historic map shows, negative for BC. */
  year?: number;
  bbox: BBox;
  /** Default 'earth'. Other themes show no basemap and must not list `countries`. */
  theme?: MapTheme;
  /** Camera zoom limits. */
  zoom: { min: number; max: number };
  /** Grid width in cells; the height follows from the bounding box (Web Mercator). */
  grid: { width: number };
  terrain: TerrainSource;
  /** Multiplier on conquest delay and cost per terrain; 1 if omitted. */
  terrainWeights?: Partial<Record<TerrainName, number>>;
  /** Historic/regional starting points of AI nations and named tribes. */
  spawns: SpawnPoint[];
  /**
   * The countries the map is about, as ISO 3166 numeric codes (or Natural Earth names where a
   * territory has no code). Together with `area` the map's own land is the union of both; land of
   * anything else is out of bounds. Omit both to play the whole box.
   */
  countries?: string[];
  /**
   * Land given by polygons: the id of a file in `src/assets/regions/<id>.json` (a historic realm, or the
   * part of a country that `countries` cannot name). May be combined with `countries`; earth theme only.
   */
  area?: string;
  /** Extra tribes the seeded PRNG scatters over the remaining land. */
  randomTribes: number;
  /**
   * How many AI nations and tribes the game gets, chosen in the menu by the host. Nations come from the
   * spawn list in order (as far as they lie on the map), tribes first from named spawns, then at random.
   * Without it the spawn list and `randomTribes` count as they are.
   */
  opponents?: { nations: number; tribes: number };
  /** Province game: the board cut along real borders. The host adds it at the start of a game; without it the terrain is cut up. */
  division?: Division;
  /** House rules for this game (start gold, income, growth, switched-off buildings and units). */
  rules?: Rules;
}
