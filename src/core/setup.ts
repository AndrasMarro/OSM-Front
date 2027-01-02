import { SPACING } from './buildings';
import { Game, type Difficulty, type RealCity } from './game';
import { GridProjection } from './maps/projection';
import { REAL_CITIES } from './maps/cities';
import { toAtlas } from './maps/equal-earth';
import { EMPTY_BOOK, nameBoard, planetBook, type PlaceBook } from './maps/names';
import { planetToCell } from './maps/planets';
import type { MapPackDefinition } from './maps/types';
import { flagFor } from './nation-presets';
import { mulberry32 } from './rng';
import { rulerRegistry } from './rulers';
import { isLand, Terrain, type TerrainName } from './terrain';

/** Share of all tribes that are elite tribes; the rest are peaceful and there to be conquered. */
const ELITE_SHARE = 0.05;

/** Start area of a peaceful tribe: 30 to 199 cells, mostly small. */
const tribeArea = (rng: () => number) => 30 + Math.floor(rng() * rng() * 170);
/** In empty country a peaceful tribe spreads wider: up to this many times its area, the full size with `WIDE_ROOM` cells to the next start. */
const WIDE = 3;
const WIDE_ROOM = 45;
/** Random free cells a tribe's start is picked from: the one farthest from every other start wins. */
const CANDIDATES = 8;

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
 * Names the board of the province game. Apart from `createGame` because the Earth's `places` are loaded on demand, and
 * a guest's game must exist at once: names are for people only, so they may come a moment later.
 */
export function nameProvinces(game: Game, pack: MapPackDefinition, proj: GridProjection, places: PlaceBook): void {
  if (!game.provinces || game.provinces.named) return;
  const { theme = 'earth' } = pack;
  const rng = mulberry32(game.landCells); // of its own: names must not shift the game's dice
  const [book, cellAt] =
    theme === 'mars' || theme === 'moon'
      ? [planetBook(theme), (lng: number, lat: number) => planetToCell(lng, lat, proj.width, proj.height)]
      : theme === 'plain'
        ? [EMPTY_BOOK, () => -1]
        : [places, (lng: number, lat: number) => proj.cellAt(...(theme === 'atlas' ? toAtlas(lng, lat) : ([lng, lat] as [number, number])))];
  nameBoard(game.provinces, game.terrain, proj.width, cellAt, book, () => tribeName(rng));
}

/**
 * Provinces mode: one AI per seat of the rules, each a historical ruler. The first starts on the rim as seen from a random
 * province, every further one as far as possible from those before along the borders. A third of the provinces stays free for the players.
 */
function seatRulers(game: Game): void {
  const { rng } = game;
  const { provinces } = game.provinces!;
  const seats = game.rules.rulers.slice(0, provinces.length - Math.ceil(provinces.length / 3));
  const rest = rulerRegistry.list().filter((r) => !seats.some((s) => s.ruler === r.id));
  /** Borders between a province and the nearest one taken. */
  const far = provinces.map(() => Infinity);
  const measure = (from: number) => {
    far[from] = 0;
    const queue = [from];
    for (const id of queue) for (const m of provinces[id].neighbors) if (far[id] + 1 < far[m]) ((far[m] = far[id] + 1), queue.push(m));
  };
  if (seats.length > 0) measure(Math.floor(rng() * provinces.length));
  for (const seat of seats) {
    const r = seat.ruler ? rulerRegistry.get(seat.ruler)! : rest.splice(Math.floor(rng() * rest.length), 1)[0];
    let most = 0;
    for (const p of provinces) if (p.owner === 0) most = Math.max(most, far[p.id]);
    const best = provinces.filter((p) => p.owner === 0 && far[p.id] === most);
    const home = best[Math.floor(rng() * best.length)];
    game.addFaction({ name: r.name, type: 'AI_NATION', ruler: { id: r.id, color: r.color, temper: seat.temper ?? r.temper } }, home.label, 0);
    if (game.factions.length === 2) far.fill(Infinity); // the random province only showed where the rim is
    measure(home.id);
  }
}

/** Islands and lakes under this share of a map's land are not on the board of the province game: specks that only distract. */
const SPECK_SHARE = 5e-4;
/** Islands wholly beyond 70° of latitude have to be this big: a flat map blows them up, and they are only dead ends. */
const POLAR_SHARE = 2e-2;
const boards = new WeakMap<Uint8Array, Uint8Array>();

/**
 * The terrain of the province game: a copy in which small islands have sunk and ponds are filled. The same array for the
 * same terrain.
 * Sizes are true ones where the map has them: Mercator blows up every islet of the Arctic.
 */
export function boardTerrain(terrain: Uint8Array, proj: GridProjection, theme: MapPackDefinition['theme'] = 'earth'): Uint8Array {
  const known = boards.get(terrain);
  if (known) return known;
  const { width, height } = proj;
  // Whole numbers, so that every player's machine sinks the same islands.
  const size = (lat: number) => (theme === 'earth' ? Math.round(1024 * Math.cos((lat * Math.PI) / 180) ** 2) : 1024);
  const row = Array.from({ length: height }, (_, y) => size(proj.lngLat(0.5, y + 0.5)[1]));
  const seen = new Uint8Array(terrain.length);
  const queue = new Int32Array(terrain.length);
  const patches: { from: number; to: number; area: number; share: number; land: boolean }[] = [];
  let all = 0;
  for (let start = 0, end = 0; start < terrain.length; start++) {
    if (seen[start] || terrain[start] === Terrain.OUT_OF_BOUNDS) continue;
    const land = isLand(terrain[start]);
    const from = end;
    let area = 0;
    let near = 0; // the cell size at its end towards the equator
    let inside = true; // a pond in the land beyond the map's borders stays what it is
    seen[start] = 1;
    queue[end++] = start;
    for (let i = from; i < end; i++) {
      const c = queue[i];
      const x = c % width;
      const cell = row[(c - x) / width];
      area += cell;
      near = Math.max(near, cell);
      for (const n of [x > 0 ? c - 1 : -1, x < width - 1 ? c + 1 : -1, c - width, c + width]) {
        if (n < 0 || n >= terrain.length || seen[n]) continue;
        if (terrain[n] === Terrain.OUT_OF_BOUNDS) inside = false;
        else if (isLand(terrain[n]) === land) ((seen[n] = 1), (queue[end++] = n));
      }
    }
    if (land || inside) patches.push({ from, to: end, area, share: land && near < size(70) ? POLAR_SHARE : SPECK_SHARE, land });
    if (land) all += area;
  }
  const out = terrain.slice();
  for (const { from, to, area, share, land } of patches) if (area < all * share) for (let i = from; i < to; i++) out[queue[i]] = land ? Terrain.WATER : Terrain.PLAINS;
  boards.set(terrain, out);
  return out;
}

/**
 * Builds a game on `terrain` and populates it from the map pack: nations and
 * named tribes at their spawn points, then random tribes on the land left over.
 * The province game ignores the pack's spawns and opponents: its AI are the rulers of the rules.
 */
export function createGame(pack: MapPackDefinition, proj: GridProjection, terrain: Uint8Array, seed: number, difficulty: Difficulty = 'normal'): Game {
  if (pack.rules?.mode === 'provinces') terrain = boardTerrain(terrain, proj, pack.theme);
  const weights: number[] = [];
  for (const [name, w] of Object.entries(pack.terrainWeights ?? {})) weights[Terrain[name as TerrainName]] = w;
  // Real cities on playable land; where two share a cell, the bigger one (first in the catalogue) stays.
  const cities: RealCity[] = [];
  const onMap: (lng: number, lat: number) => [number, number] = pack.theme === 'atlas' ? toAtlas : (lng, lat) => [lng, lat];
  // The Moon, Mars and editor worlds lie on a dummy rectangle: no city of the Earth belongs there.
  for (const [name, lng, lat, , tier] of ['earth', 'atlas'].includes(pack.theme ?? 'earth') ? REAL_CITIES : []) {
    const cell = proj.cellAt(...onMap(lng, lat));
    if (cell < 0 || !isLand(terrain[cell])) continue;
    // Every real city must be buildable: no two so close that one city building's surroundings block the other's
    // (in provinces mode cities only name the provinces, so all of them stay).
    const gap = pack.rules?.mode === 'provinces' ? 0 : 2 * SPACING;
    const x = cell % proj.width;
    const y = (cell - x) / proj.width;
    if (!cities.some((c) => Math.abs((c.cell % proj.width) - x) <= gap && Math.abs(Math.floor(c.cell / proj.width) - y) <= gap)) cities.push({ cell, name, tier });
  }
  if (pack.rules?.mode !== 'provinces') {
    let land = 0;
    for (const t of terrain) if (isLand(t)) land++;
    cities.splice(Math.min(160, Math.max(40, Math.floor(land / 2500))));
  }
  const game = new Game(proj.width, proj.height, terrain, { seed, terrainWeights: weights, difficulty, cities, rules: pack.rules, division: pack.division });
  const { rng } = game;
  if (game.provinces) {
    seatRulers(game);
    return game;
  }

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
    if (!game.addFaction({ name: s.name, type: nation ? 'AI_NATION' : 'AI_TRIBE', elite, flag: nation ? (s.flag ?? flagFor(s.name, pack.year)) : undefined, strength: s.strength, area }, cell)) continue;
    if (nation) nations++;
    else named++;
    if (elite) elites++;
  }

  // The rest of the tribes at random, elite ones topped up to the target share.
  const randomTribes = pack.opponents ? Math.max(0, pack.opponents.tribes - named) : Math.max(pack.randomTribes, Math.min(400, Math.round(game.landCells / 1000)));
  const randomElites = Math.round(ELITE_SHARE * (named + randomTribes)) - elites;
  const rough = (cell: number) => terrain[cell] === Terrain.MOUNTAIN || terrain[cell] === Terrain.FOREST || terrain[cell] === Terrain.ICE;

  // Where everybody started, so that the tribes spread over all the land, the empty quarters included.
  const w = proj.width;
  const starts = game.factions.filter((f) => f.cells > 0).map((f) => [f.sumX / f.cells, f.sumY / f.cells]);
  const room = (cell: number) => {
    let least = Infinity;
    for (const [x, y] of starts) least = Math.min(least, (x - (cell % w)) * (x - (cell % w)) + (y - Math.floor(cell / w)) * (y - Math.floor(cell / w)));
    return least;
  };
  for (let i = 0; i < randomTribes; i++) {
    const elite = i < randomElites;
    const name = tribeName(rng);
    const area = elite ? undefined : tribeArea(rng);
    const spots: { cell: number; room: number }[] = [];
    // Elite tribes look for rough home terrain first; everybody takes what is free after that.
    for (let attempt = 0; attempt < 400 && spots.length < CANDIDATES; attempt++) {
      const cell = Math.floor(rng() * terrain.length);
      if (!game.isFreeLand(cell) || (elite && attempt < 200 && !rough(cell))) continue;
      spots.push({ cell, room: room(cell) });
    }
    for (const { cell, room: free } of spots.sort((a, b) => b.room - a.room || a.cell - b.cell)) {
      const title = elite ? (ELITE_TITLE[terrain[cell]] ?? 'Horde') : '';
      const f = game.addFaction({ name: elite ? `${name}-${title}` : `Stamm ${name}`, type: 'AI_TRIBE', elite, area: area && Math.round(area * (1 + (WIDE - 1) * Math.min(1, free / (WIDE_ROOM * WIDE_ROOM)))) }, cell, 0);
      if (!f) continue;
      starts.push([f.sumX / f.cells, f.sumY / f.cells]);
      break;
    }
  }
  return game;
}
