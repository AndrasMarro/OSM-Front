import { Game, type Difficulty, type RealCity } from './game';
import { GridProjection } from './maps/projection';
import { REAL_CITIES } from './maps/cities';
import { toAtlas } from './maps/equal-earth';
import type { MapPackDefinition } from './maps/types';
import { flagFor } from './nation-presets';
import { isLand, Terrain, type TerrainName } from './terrain';

/** Share of all tribes that are elite tribes; the rest are peaceful and there to be conquered. */
const ELITE_SHARE = 0.05;

/** Start area of a peaceful tribe: 25 to 150 cells, mostly small. */
const tribeArea = (rng: () => number) => 25 + Math.floor(rng() * rng() * 126);

const SYLLABLES = ['ka', 'ro', 'vel', 'dun', 'mir', 'tas', 'gor', 'el', 'an', 'ur', 'sho', 'bek', 'li', 'zan', 'tor', 'ha', 'ne', 'yu', 'ol', 'dra'];
const ELITE_TITLE: Record<number, string> = {
  [Terrain.MOUNTAIN]: 'Bergclans',
  [Terrain.FOREST]: 'Waldkonföderation',
  [Terrain.ICE]: 'Eisclans',
};

function tribeName(rng: () => number): string {
  const pick = () => SYLLABLES[Math.floor(rng() * SYLLABLES.length)];
  const word = pick() + pick() + (rng() < 0.4 ? pick() : '');
  return word[0].toUpperCase() + word.slice(1);
}

/**
 * Builds a game on `terrain` and populates it from the map pack: nations and
 * named tribes at their spawn points, then random tribes on the land left over.
 */
export function createGame(pack: MapPackDefinition, proj: GridProjection, terrain: Uint8Array, seed: number, difficulty: Difficulty = 'normal'): Game {
  const weights: number[] = [];
  for (const [name, w] of Object.entries(pack.terrainWeights ?? {})) weights[Terrain[name as TerrainName]] = w;
  // Real cities on playable land; where two share a cell, the bigger one (first in the catalogue) stays.
  const cities: RealCity[] = [];
  const onMap: (lng: number, lat: number) => [number, number] = pack.theme === 'atlas' ? toAtlas : (lng, lat) => [lng, lat];
  // The Moon, Mars and editor worlds lie on a dummy rectangle: no city of the Earth belongs there.
  for (const [name, lng, lat, , tier] of ['earth', 'atlas'].includes(pack.theme ?? 'earth') ? REAL_CITIES : []) {
    const cell = proj.cellAt(...onMap(lng, lat));
    if (cell >= 0 && isLand(terrain[cell]) && !cities.some((c) => c.cell === cell)) cities.push({ cell, name, tier });
  }
  const game = new Game(proj.width, proj.height, terrain, { seed, terrainWeights: weights, difficulty, cities, rules: pack.rules });
  const { rng } = game;

  const limit = pack.opponents ?? { nations: Infinity, tribes: Infinity };
  let elites = 0;
  let nations = 0;
  let named = 0;
  for (const s of pack.spawns) {
    const nation = s.kind === 'nation';
    if (nation ? nations >= limit.nations : named >= limit.tribes) continue;
    const cell = proj.cellAt(s.lngLat[0], s.lngLat[1]);
    // A capital beyond the map's borders founds nothing.
    if (cell < 0 || terrain[cell] === Terrain.OUT_OF_BOUNDS) continue;
    const elite = s.kind === 'eliteTribe';
    const area = s.kind === 'tribe' ? tribeArea(rng) : undefined;
    if (!game.addFaction({ name: s.name, type: nation ? 'AI_NATION' : 'AI_TRIBE', elite, flag: nation ? (s.flag ?? flagFor(s.name)) : undefined, strength: s.strength, area }, cell)) continue;
    if (nation) nations++;
    else named++;
    if (elite) elites++;
  }

  // The rest of the tribes at random, elite ones topped up to the target share.
  const randomTribes = pack.opponents ? Math.max(0, pack.opponents.tribes - named) : pack.randomTribes;
  const randomElites = Math.round(ELITE_SHARE * (named + randomTribes)) - elites;
  const rough = (cell: number) => terrain[cell] === Terrain.MOUNTAIN || terrain[cell] === Terrain.FOREST || terrain[cell] === Terrain.ICE;

  for (let i = 0; i < randomTribes; i++) {
    const elite = i < randomElites;
    const name = tribeName(rng);
    const area = elite ? undefined : tribeArea(rng);
    // Elite tribes look for rough home terrain first; everybody takes what is free after that.
    for (let attempt = 0; attempt < 60; attempt++) {
      const cell = Math.floor(rng() * terrain.length);
      if (!game.isFreeLand(cell) || (elite && attempt < 40 && !rough(cell))) continue;
      const title = elite ? (ELITE_TITLE[terrain[cell]] ?? 'Horde') : '';
      if (game.addFaction({ name: elite ? `${name}-${title}` : `Stamm ${name}`, type: 'AI_TRIBE', elite, area }, cell, 0)) break;
    }
  }
  return game;
}
