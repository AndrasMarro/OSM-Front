// Inlined as a data: URL: a built asset URL is absolute (http://...) on some hosts, which a pack may not use.
import atlasMaskUrl from '../../assets/maps/world-equal-earth.png?inline';
import { ATLAS_BBOX, toAtlas } from './equal-earth';
import { FANTASY_BBOX, PLANET_SITES, planetToCell, type PlanetKind } from './planets';
import { GridProjection } from './projection';
import type { BBox, MapPackDefinition, SpawnKind, SpawnPoint } from './types';

/**
 * Spawn catalogue: [name, lng, lat, tier]. Tier 1 appears on every map that
 * covers the spot, tier 2 from continent maps down, tier 3 only on regional maps.
 */
type Entry = [name: string, lng: number, lat: number, tier: 1 | 2 | 3];

const NATIONS: Entry[] = [
  // Europe
  ['Deutschland', 13.4, 52.52, 1],
  ['Frankreich', 2.35, 48.86, 1],
  ['Vereinigtes Königreich', -0.13, 51.51, 1],
  ['Spanien', -3.7, 40.42, 1],
  ['Italien', 12.5, 41.9, 1],
  ['Polen', 21.01, 52.23, 1],
  ['Ukraine', 30.52, 50.45, 1],
  ['Schweden', 18.07, 59.33, 1],
  ['Türkei', 32.86, 39.93, 1],
  ['Russland', 37.62, 55.75, 1],
  ['Portugal', -9.14, 38.72, 2],
  ['Irland', -6.26, 53.35, 2],
  ['Niederlande', 4.9, 52.37, 2],
  ['Belgien', 4.35, 50.85, 2],
  ['Schweiz', 7.45, 46.95, 2],
  ['Österreich', 16.37, 48.21, 2],
  ['Tschechien', 14.42, 50.09, 2],
  ['Ungarn', 19.04, 47.5, 2],
  ['Rumänien', 26.1, 44.43, 2],
  ['Bulgarien', 23.32, 42.7, 2],
  ['Griechenland', 23.73, 37.98, 2],
  ['Serbien', 20.46, 44.8, 2],
  ['Kroatien', 15.98, 45.81, 2],
  ['Norwegen', 10.75, 59.91, 2],
  ['Finnland', 24.94, 60.17, 2],
  ['Dänemark', 12.57, 55.68, 2],
  ['Belarus', 27.56, 53.9, 2],
  ['Litauen', 25.28, 54.69, 2],
  ['Lettland', 24.11, 56.95, 2],
  ['Estland', 24.75, 59.44, 2],
  ['Slowakei', 17.11, 48.15, 2],
  ['Island', -21.94, 64.15, 2],
  ['Bosnien', 18.41, 43.86, 3],
  ['Albanien', 19.82, 41.33, 3],
  ['Nordmazedonien', 21.43, 42.0, 3],
  ['Montenegro', 19.26, 42.44, 3],
  ['Kosovo', 21.17, 42.66, 3],
  ['Slowenien', 14.51, 46.05, 3],
  ['Moldau', 28.86, 47.01, 3],
  // Asia
  ['China', 116.4, 39.9, 1],
  ['Japan', 139.69, 35.69, 1],
  ['Indien', 77.21, 28.61, 1],
  ['Mongolei', 106.92, 47.92, 1],
  ['Kasachstan', 71.43, 51.13, 1],
  ['Iran', 51.39, 35.69, 1],
  ['Saudi-Arabien', 46.72, 24.69, 1],
  ['Pakistan', 73.05, 33.69, 1],
  ['Indonesien', 106.85, -6.21, 1],
  ['Thailand', 100.5, 13.76, 1],
  ['Südkorea', 126.98, 37.57, 2],
  ['Nordkorea', 125.75, 39.02, 2],
  ['Irak', 44.37, 33.31, 2],
  ['Afghanistan', 69.17, 34.53, 2],
  ['Vietnam', 105.83, 21.03, 2],
  ['Philippinen', 120.98, 14.6, 2],
  ['Myanmar', 96.13, 19.76, 2],
  ['Bangladesch', 90.41, 23.81, 2],
  ['Usbekistan', 69.24, 41.3, 2],
  ['Malaysia', 101.69, 3.14, 2],
  ['Israel', 35.21, 31.77, 2],
  ['Syrien', 36.29, 33.51, 2],
  ['Nepal', 85.32, 27.72, 2],
  ['Sri Lanka', 79.86, 6.93, 2],
  ['Jordanien', 35.93, 31.95, 3],
  ['Libanon', 35.5, 33.89, 3],
  ['Kuwait', 47.98, 29.38, 3],
  ['Oman', 58.41, 23.59, 3],
  ['Jemen', 44.21, 15.37, 3],
  ['Vereinigte Arabische Emirate', 54.37, 24.45, 3],
  ['Katar', 51.53, 25.29, 3],
  ['Georgien', 44.79, 41.72, 3],
  ['Armenien', 44.51, 40.18, 3],
  ['Aserbaidschan', 49.87, 40.41, 3],
  ['Taiwan', 121.56, 25.03, 3],
  ['Laos', 102.63, 17.98, 3],
  ['Kambodscha', 104.92, 11.56, 3],
  ['Turkmenistan', 58.38, 37.95, 3],
  ['Tadschikistan', 68.79, 38.56, 3],
  ['Kirgisistan', 74.59, 42.87, 3],
  ['Bhutan', 89.64, 27.47, 3],
  ['Singapur', 103.82, 1.35, 3],
  ['Osttimor', 125.57, -8.56, 3],
  // Africa
  ['Ägypten', 31.24, 30.04, 1],
  ['Nigeria', 7.49, 9.06, 1],
  ['Südafrika', 28.19, -25.75, 1],
  ['Äthiopien', 38.75, 9.02, 1],
  ['DR Kongo', 15.27, -4.44, 1],
  ['Algerien', 3.06, 36.75, 1],
  ['Marokko', -6.84, 34.02, 2],
  ['Kenia', 36.82, -1.29, 2],
  ['Tansania', 35.74, -6.17, 2],
  ['Angola', 13.23, -8.84, 2],
  ['Sudan', 32.56, 15.5, 2],
  ['Libyen', 13.19, 32.89, 2],
  ['Mali', -8.0, 12.64, 2],
  ['Ghana', -0.19, 5.6, 2],
  ['Madagaskar', 47.52, -18.88, 2],
  ['Senegal', -17.47, 14.72, 2],
  ['Tunesien', 10.18, 36.81, 3],
  ['Niger', 2.11, 13.51, 3],
  ['Tschad', 15.04, 12.13, 3],
  ['Kamerun', 11.5, 3.85, 3],
  ['Mosambik', 32.59, -25.97, 3],
  ['Simbabwe', 31.05, -17.83, 3],
  ['Sambia', 28.32, -15.39, 3],
  ['Uganda', 32.58, 0.35, 3],
  ['Somalia', 45.32, 2.05, 3],
  ['Elfenbeinküste', -4.03, 5.35, 3],
  ['Burkina Faso', -1.53, 12.37, 3],
  ['Namibia', 17.08, -22.56, 3],
  ['Botswana', 25.91, -24.65, 3],
  ['Mauretanien', -15.98, 18.08, 3],
  ['Südsudan', 31.58, 4.85, 3],
  ['Zentralafrika', 18.56, 4.39, 3],
  ['Gabun', 9.45, 0.39, 3],
  ['Eritrea', 38.93, 15.32, 3],
  // Americas
  ['USA', -77.04, 38.91, 1],
  ['Kanada', -75.7, 45.42, 1],
  ['Mexiko', -99.13, 19.43, 1],
  ['Brasilien', -47.88, -15.79, 1],
  ['Argentinien', -58.38, -34.6, 1],
  ['Kolumbien', -74.07, 4.71, 1],
  ['Peru', -77.04, -12.05, 1],
  ['Chile', -70.67, -33.45, 1],
  ['Venezuela', -66.9, 10.48, 2],
  ['Kuba', -80.4, 22.5, 2],
  ['Bolivien', -68.15, -16.5, 2],
  ['Ecuador', -78.47, -0.18, 2],
  ['Paraguay', -57.58, -25.26, 2],
  ['Uruguay', -56.16, -34.9, 2],
  ['Guatemala', -90.51, 14.63, 2],
  ['Nicaragua', -86.25, 12.13, 2],
  ['Panama', -79.52, 8.98, 2],
  ['Dominikanische Republik', -69.93, 18.47, 2],
  ['Grönland', -51.74, 64.18, 2],
  // Oceania
  ['Australien', 149.13, -35.28, 1],
  ['Neuseeland', 174.78, -41.29, 1],
  ['Papua-Neuguinea', 147.18, -9.44, 2],
];

/** Great tribes with a regional home. */
const ELITE_TRIBES: Entry[] = [
  ['Sahara-Konföderation', 8, 23, 1],
  ['Kongo-Bund', 22, 0, 1],
  ['Kalahari-Clans', 22, -23, 2],
  ['Atlas-Clans', -5, 32, 2],
  ['Amazonas-Bund', -63, -4, 1],
  ['Anden-Clans', -72, -14, 1],
  ['Patagonien-Clans', -70, -46, 2],
  ['Rocky-Mountain-Clans', -110, 44, 1],
  ['Yukon-Clans', -135, 63, 2],
  ['Appalachen-Clans', -81, 37.5, 3],
  ['Alpen-Clans', 10.5, 46.6, 2],
  ['Hochland-Clans', -4.5, 57, 2],
  ['Karpaten-Clans', 24.8, 47.6, 2],
  ['Pindos-Clans', 21.2, 39.8, 3],
  ['Rhodopen-Clans', 24.6, 41.6, 3],
  ['Kaukasus-Clans', 44, 42.7, 2],
  ['Ural-Horde', 59, 60, 2],
  ['Sibirische Horde', 100, 62, 1],
  ['Himalaya-Clans', 86, 29.5, 1],
  ['Gobi-Horde', 103, 43, 2],
  ['Hindukusch-Warlords', 70.5, 35.5, 2],
  ['Arabische Wüstenclans', 50, 21, 2],
  ['Borneo-Dschungelbund', 114, 1, 2],
  ['Outback-Clans', 128, -25, 1],
];

const spawn = (kind: SpawnKind) => (e: readonly [string, number, number, ...unknown[]]): SpawnPoint => ({
  name: e[0],
  lngLat: [e[1], e[2]],
  kind,
});

/** Catalogue entries up to `maxTier` that lie inside the bounding box. */
function catalogue(bbox: BBox, maxTier: number): SpawnPoint[] {
  const inside = (e: Entry) => e[3] <= maxTier && e[1] > bbox[0] && e[1] < bbox[2] && e[2] > bbox[1] && e[2] < bbox[3];
  return [...NATIONS.filter(inside).map(spawn('nation')), ...ELITE_TRIBES.filter(inside).map(spawn('eliteTribe'))];
}

/** Every catalogued nation and great tribe inside a box - the spawn points of a custom map. */
export const spawnsIn = (bbox: BBox): SpawnPoint[] => catalogue(bbox, 3);

/** The territorial claims on Antarctica, as nations of the world map; they fly the Antarctic flag. Points lie inland on the ice sheet. */
const ANTARCTIC_CLAIMS: SpawnPoint[] = (
  [
    ['Königin-Maud-Land', 10, -75],
    ['Australisches Antarktis-Territorium', 95, -77],
    ['Adélieland', 140, -72],
    ['Ross-Gebiet', 160, -80],
    ['Marie-Byrd-Land', -125, -79],
    ['Antártica Chilena', -75, -79],
    ['Britisches Antarktis-Territorium', -62, -73],
  ] as [string, number, number][]
).map((e) => ({ ...spawn('nation')(e), flag: 'aq' }));

/** The claims whose coast lies on the world map, moved there. */
const COAST: Record<string, [number, number]> = { 'Königin-Maud-Land': [10, -72.5], 'Australisches Antarktis-Territorium': [95, -70], 'Ross-Gebiet': [162, -72.5], 'Britisches Antarktis-Territorium': [-64, -71] };

/** [name, lng, lat, start strength (1 if omitted)]. The strongest nation of a map comes first. */
const nations = (...list: [string, number, number, number?][]): SpawnPoint[] =>
  list.map(([name, lng, lat, strength]) => ({ ...spawn('nation')([name, lng, lat]), ...(strength && { strength }) }));
/** The wide north, empty but for a few cities too small for a world map: without nations of its own nothing happens there. */
const NORTH = nations(['Grönland', -49, 66.8], ['Ostgrönland', -24, 71.5], ['Nordgrönland', -60, 79.5], ['Nunavut', -96, 65], ['Alaska', -149.9, 61.22], ['Jakutien', 129.73, 62.03]);
/** The heart of an empire flies the empire's flag. */
const led = (flag: string, [first, ...rest]: SpawnPoint[]): SpawnPoint[] => [{ ...first, flag }, ...rest];
const elites = (...list: [string, number, number][]): SpawnPoint[] => list.map(spawn('eliteTribe'));

/** The maps list their tribes in small numbers; peaceful tribes are loot and fill the land, so there are far more. */
const TRIBE_FACTOR = 5;

function preset(
  id: string,
  name: string,
  bbox: BBox,
  zoom: [min: number, max: number],
  width: number,
  spawns: SpawnPoint[],
  randomTribes: number,
  extra: Partial<MapPackDefinition> = {},
): MapPackDefinition {
  return { id, name, bbox, zoom: { min: zoom[0], max: zoom[1] }, grid: { width }, terrain: { type: 'osm' }, spawns, randomTribes: Math.min(300, randomTribes * TRIBE_FACTOR), ...extra };
}

/** Catalogue entries inside the Europe box that belong to no member country (Near East, North Africa, Central Asia). */
const EUROPE_FOREIGN = new Set(['Iran', 'Irak', 'Israel', 'Syrien', 'Ägypten', 'Algerien', 'Marokko', 'Tunesien', 'Libyen', 'Turkmenistan', 'Kaukasus-Clans', 'Atlas-Clans', 'Jordanien', 'Libanon', 'Georgien', 'Armenien', 'Aserbaidschan', 'Kasachstan', 'Sahara-Konföderation']);

const EUROPE_INLAND: Record<string, [number, number]> = { Schweden: [15.2, 59.27], Portugal: [-8.6, 39.0], Dänemark: [12.4, 55.7] };

// Mercator blows Antarctica up to a quarter of the map: of it only the coasts are played. It has a map of its own.
const WORLD: BBox = [-180, -74, 180, 85];
// A continent holds whole countries: each piece of their land is on the map or left off, never cut (except at the date line).
// East to the Urals and Novaya Zemlya, north to Franz Josef Land, west to the Azores, south to the Canary Islands (27 N).
// Russia is cut along the borders of its units at the Urals: `russia-europe` here, `russia-asia` on the Asia map.
const EUROPE: BBox = [-32, 27, 69.5, 82];
const ASIA: BBox = [25, -11, 180, 82];
// North to Greenland's tip, west to the Aleutians at the date line.
const AMERICAS: BBox = [-180, -57, -11, 83.8];
const NORTH_AMERICA: BBox = [-180, 7, -11, 83.8];
// West edge -92: the Galápagos Islands.
const SOUTH_AMERICA: BBox = [-92, -57, -33, 13.5];
const BALKANS: BBox = [13, 34.5, 30.5, 48.5];

export const PRESETS: MapPackDefinition[] = [
  preset('World', 'Welt', WORLD, [0, 6], 1024, [...catalogue(WORLD, 1), ...NORTH, ...ANTARCTIC_CLAIMS.filter((s) => COAST[s.name]).map((s) => ({ ...s, lngLat: COAST[s.name] }))], 70),
  preset(
    'Europe',
    'Europa',
    EUROPE,
    [1.5, 8],
    960,
    [
      // Stockholm, Lisbon and Copenhagen sit on the 50 m coastline's water: moved a few cells inland.
      // The catalogue box stops at the Urals: beyond them lies Asia.
      ...catalogue([-32, 27, 60, 72], 2)
        .filter((s) => !EUROPE_FOREIGN.has(s.name))
        .map((s) => (EUROPE_INLAND[s.name] ? { ...s, lngLat: EUROPE_INLAND[s.name] } : s)),
      ...nations(['Kasan', 49.11, 55.8], ['Perm', 56.25, 58.01], ['Samara', 50.15, 53.2], ['Orenburg', 55.1, 51.77], ['Grosny', 45.69, 43.32], ['Spitzbergen', 16, 78.6], ['Nowaja Semlja', 56, 74]),
    ],
    45,
    { area: 'russia-europe' },
  ),
  preset(
    'Asia',
    'Asien',
    ASIA,
    [1, 7],
    1024,
    [...catalogue([25, -11, 150, 78], 2), ...nations(['Jakutien', 129.73, 62.03], ['Fernost', 131.89, 44], ['Taimyr', 92, 70], ['Tschukotka', 172, 65.5])],
    70,
    { area: 'russia-asia' },
  ),
  preset(
    'Americas',
    'Amerika (Nord & Süd)',
    AMERICAS,
    [1, 7],
    768,
    [...catalogue([-170, -57, -30, 75], 2), ...nations(['Nunavut', -68.52, 63.75], ['Ostgrönland', -24, 71.5], ['Alaska', -149.9, 61.22])],
    60,
  ),
  preset(
    'NorthAmerica',
    'Nordamerika',
    NORTH_AMERICA,
    [1.5, 7],
    1024,
    [
      ...catalogue([-170, 7, -50, 75], 2),
      ...nations(['Alaska', -149.9, 61.22], ['Québec', -71.21, 46.81], ['Kalifornien', -121.49, 38.58], ['Texas', -97.74, 30.27], ['Prärie', -104.62, 50.45]),
      ...nations(['Nunavut', -68.52, 63.75], ['Nordwest-Territorien', -114.4, 62.45], ['Ostgrönland', -24, 71.5], ['Nordgrönland', -66, 77.6]),
    ],
    50,
  ),
  preset('SouthAmerica', 'Südamerika', SOUTH_AMERICA, [2, 8], 600, catalogue(SOUTH_AMERICA, 2), 45),
  preset(
    'Balkans',
    'Balkan',
    BALKANS,
    [4, 10],
    512,
    [...catalogue(BALKANS, 3), ...nations(['Türkei', 28.98, 41.01])],
    30,
    // Zoom 7 is the first tile level that carries OSM forests.
    { terrain: { type: 'osm', zoom: 7, mountainElevation: 1000 }, area: 'thrace' },
  ),
  preset(
    'USA',
    'USA',
    // Alaska and Hawaii included; only the Aleutians west of the date line stay cut. ~0.09 degrees per cell.
    [-179.5, 18.5, -66, 71.6],
    [3, 9],
    1280,
    [
      ...nations(
        ['Kalifornien', -121.49, 38.58],
        ['Texas', -97.74, 30.27],
        ['New York', -73.76, 42.65],
        ['Florida', -84.28, 30.44],
        ['Illinois', -89.65, 39.8],
        ['Georgia', -84.39, 33.75],
        ['Colorado', -104.99, 39.74],
        ['Washington', -122.9, 47.04],
        ['Arizona', -112.07, 33.45],
        ['Minnesota', -93.09, 44.95],
        ['Tennessee', -86.78, 36.16],
        ['Virginia', -77.43, 37.54],
        ['Ohio', -83.0, 39.96],
        ['Louisiana', -91.19, 30.46],
        ['Montana', -112.04, 46.59],
        ['Utah', -111.89, 40.76],
        ['Kansas', -95.69, 39.05],
        ['Neuengland', -71.06, 42.36],
        ['Kanada', -75.7, 45.42],
        ['Mexiko', -100.32, 25.69],
        ['Alaska', -149.9, 61.22],
        ['Hawaii', -157.86, 21.31],
      ),
      ...elites(['Rocky-Mountain-Clans', -110, 44], ['Appalachen-Clans', -81, 37.5], ['Sierra-Nevada-Clans', -118.8, 37]),
    ],
    45,
  ),
  preset(
    'China',
    'China',
    [73, 17.5, 135.5, 54],
    [2.5, 9],
    768,
    [
      ...nations(
        ['Peking', 116.4, 39.9],
        ['Shanghai', 121.47, 31.23],
        ['Guangdong', 113.26, 23.13],
        ['Sichuan', 104.07, 30.57],
        ['Xinjiang', 87.62, 43.83],
        ['Tibet', 91.13, 29.65],
        ['Innere Mongolei', 111.75, 40.84],
        ['Heilongjiang', 126.53, 45.8],
        ['Yunnan', 102.71, 25.04],
        ['Shaanxi', 108.94, 34.34],
        ['Hubei', 114.31, 30.59],
        ['Shandong', 117.0, 36.65],
        ['Gansu', 103.83, 36.06],
        ['Fujian', 119.3, 26.07],
        ['Qinghai', 101.78, 36.62],
        ['Mongolei', 106.92, 47.92],
        ['Korea', 126.98, 37.57],
        ['Indien', 77.21, 28.61],
        ['Vietnam', 105.83, 21.03],
        ['Kasachstan', 76.89, 43.24],
        ['Myanmar', 96.13, 19.76],
      ),
      ...elites(['Himalaya-Clans', 86, 29.5], ['Gobi-Horde', 103, 43], ['Tian-Shan-Clans', 80.5, 42]),
    ],
    45,
  ),
  preset(
    'Russia',
    'Russland',
    [19, 41, 180, 82],
    [1.5, 8],
    1024,
    [
      ...nations(
        ['Moskau', 37.62, 55.75],
        ['Sankt Petersburg', 30.31, 59.94],
        ['Tatarstan', 49.11, 55.8],
        ['Ural', 60.6, 56.84],
        ['Sibirien', 82.92, 55.03],
        ['Krasnojarsk', 92.87, 56.01],
        ['Baikal', 104.28, 52.29],
        ['Jakutien', 129.73, 62.03],
        ['Fernost', 131.89, 43.12],
        ['Kamtschatka', 158.65, 53.02],
        ['Kaukasus', 45.69, 43.32],
        ['Wolga', 44.52, 48.71],
        ['Archangelsk', 40.54, 64.54],
        ['Murmansk', 33.08, 68.97],
        ['Tschukotka', 177.51, 64.73],
        ['Magadan', 150.8, 59.56],
        ['Omsk', 73.37, 54.99],
        ['Ukraine', 30.52, 50.45],
        ['Kasachstan', 71.43, 51.13],
        ['Mongolei', 106.92, 47.92],
        ['Finnland', 24.94, 60.17],
        ['Japan', 141.35, 43.06],
      ),
      ...elites(['Ural-Horde', 59, 61.5], ['Sibirische Horde', 100, 64], ['Altai-Clans', 87, 50], ['Werchojansk-Clans', 133, 67]),
    ],
    70,
  ),
  preset(
    'Australia',
    'Australien & Ozeanien',
    [110, -48, 180, 0],
    [2.5, 9],
    768,
    [
      ...nations(
        ['New South Wales', 151.21, -33.87],
        ['Victoria', 144.96, -37.81],
        ['Queensland', 153.03, -27.47],
        ['Westaustralien', 115.86, -31.95],
        ['Südaustralien', 138.6, -34.93],
        ['Nordterritorium', 130.84, -12.46],
        ['Tasmanien', 147.33, -42.88],
        ['Zentralaustralien', 133.88, -23.7],
        ['Kimberley', 122.24, -17.96],
        ['Neuseeland', 174.78, -41.29],
        ['Auckland', 174.76, -36.85],
        ['Südinsel', 172.64, -43.53],
        ['Papua-Neuguinea', 147.18, -9.44],
        ['Westpapua', 140.72, -2.53],
      ),
      ...elites(['Outback-Clans', 128, -25], ['Kap-York-Clans', 143, -14], ['Hochland-Stämme', 144.5, -4.5]),
    ],
    40,
  ),
  preset(
    'Antarctica',
    'Antarktis',
    [-180, -85, 180, -60],
    [0, 6],
    1024,
    [
      ...nations(
        // McMurdo and Esperanza sit on an island and a narrow headland; nudged a few cells onto the ice so they find room.
        ['Station McMurdo', 165.41, -78.2],
        ['Station Wostok', 106.84, -78.46],
        ['Station Neumayer', -8.27, -70.67],
        ['Station Halley', -26.6, -75.6],
        ['Station Rothera', -68.13, -67.57],
        ['Station Casey', 110.53, -66.28],
        ['Station Davis', 77.97, -68.58],
        ['Station Mawson', 62.87, -67.6],
        ["Station Dumont d'Urville", 140.0, -66.66],
        ['Station Concordia', 123.33, -75.1],
        ['Station Troll', 2.53, -72.01],
        ['Station Syowa', 39.58, -69.0],
        ['Station Esperanza', -58.54, -63.88],
        ['Station Byrd', -119.5, -80.0],
        ['Station Kunlun', 77.12, -80.42],
        ['Station Nowolasarewskaja', 11.83, -70.78],
        ['Station Belgrano II', -34.63, -77.87],
      ),
      ...elites(['Transantarktische Clans', 160, -83], ['Ellsworth-Clans', -85, -78.5], ['Gamburzew-Clans', 76, -83]),
    ],
    40,
    // Ice sheet everywhere; only the high plateau and the ranges count as mountains, and both are brutal to take.
    { terrain: { type: 'osm', mountainElevation: 2800 }, terrainWeights: { ICE: 1.4, MOUNTAIN: 1.5 } },
  ),
];

/** Capitals (and one claim) that fall on water at this grid's 30 km cells: moved a little inland. */
const ATLAS_INLAND: Record<string, [number, number]> = { Schweden: [15.2, 59.27], Argentinien: [-59.2, -34.8], Neuseeland: [175.6, -39.2], 'Antártica Chilena': [-75, -76] };
const ATLAS_CLAIMS = new Set(['Königin-Maud-Land', 'Australisches Antarktis-Territorium', 'Marie-Byrd-Land', 'Antártica Chilena']);
/** The world with true sizes: the nations of the world map, fewer claims on the now rather small Antarctica. */
PRESETS.splice(
  1,
  0,
  preset(
    'WorldEqualArea',
    'Welt (echte Größen)',
    ATLAS_BBOX,
    [1.5, 7],
    1200,
    [...catalogue(WORLD, 1), ...NORTH, ...ANTARCTIC_CLAIMS.filter((s) => ATLAS_CLAIMS.has(s.name))].map((s) => ({ ...s, lngLat: toAtlas(...(ATLAS_INLAND[s.name] ?? s.lngLat)) })),
    70,
    { theme: 'atlas', terrain: { type: 'mask', url: atlasMaskUrl } },
  ),
);

/**
 * The countries each country or region map is about, as ISO 3166 numeric codes. Land of any other
 * country is out of bounds there. World, Asia, the Americas and Antarctica are played box to box.
 */
// prettier-ignore
const COUNTRIES: Record<string, string[]> = {
  Europe: ['008', '020', '040', '112', '056', '070', '100', '191', '196', '203', '208', '233', '246', '250', '276', '300', '348', '352', '372', '380', '428', '438', '440', '442', '470',
    '498', '492', '499', '528', '807', '578', '616', '620', '642', '674', '688', '703', '705', '724', '752', '756', '804', '826', '336', '792', '234', '833', '831', '832', '248', 'Kosovo', 'N. Cyprus'],
  // Slovenia to Moldova and Greece, with Hungary and Turkey.
  Balkans: ['705', '191', '070', '688', '499', 'Kosovo', '008', '807', '300', '100', '642', '498', '348'],
  USA: ['840'],
  China: ['156', '344', '446'],
  Russia: ['643'],
  // Australia, New Zealand, Papua New Guinea, Solomon Islands, Vanuatu, New Caledonia, Fiji.
  Australia: ['036', '554', '598', '090', '548', '540', '242'],
  // Canada, USA, Mexico, Greenland, Central America and the Caribbean (every island state and territory).
  NorthAmerica: ['124', '840', '484', '304', '320', '084', '222', '340', '558', '188', '591', '192', '388', '332', '214', '044', '630',
    '028', '052', '060', '092', '136', '212', '308', '500', '531', '533', '534', '652', '659', '660', '662', '663', '666', '670', '796', '850'],
  // France is in for French Guiana.
  SouthAmerica: ['170', '862', '328', '740', '250', '218', '604', '076', '068', '600', '152', '032', '858', '238', '780'],
  // Without Russia: its Asian part is the pack's area.
  Asia: ['004', '031', '048', '050', '051', '064', '096', '104', '116', '144', '156', '158', '196', '268', '275', '344', '356', '360', '364', '368', '376', '392', '398', '400', '408', '410', '414',
    '417', '418', '422', '446', '458', '462', '496', '512', '524', '586', '608', '626', '634', '682', '702', '704', '760', '762', '764', '784', '792', '795', '860', '887', 'N. Cyprus', 'Siachen Glacier'],
};
COUNTRIES.Americas = [...COUNTRIES.NorthAmerica, ...COUNTRIES.SouthAmerica];

// --- more regions: each one is the real countries of its area -----------------------

const AFRICA: BBox = [-26, -36, 60, 38.5];
const MIDDLE_EAST: BBox = [24, 11.5, 63.5, 43.5];
const SCANDINAVIA: BBox = [3, 54, 32.5, 71.5];
const BRITISH_ISLES: BBox = [-11, 49.5, 2.5, 61];
// West and south edges take in Madeira and the Canary Islands (the Azores stay out).
const IBERIA: BBox = [-18.5, 27.4, 4.5, 44];
const ITALY: BBox = [6.5, 35.2, 19, 47.2];
const CENTRAL_EUROPE: BBox = [2.5, 45, 24.5, 55.5];
const SOUTH_ASIA: BBox = [60, -1, 98, 39];
const EAST_ASIA: BBox = [118, 21.5, 146.5, 46];
const SOUTHEAST_ASIA: BBox = [92, -11.5, 141.5, 28.5];

PRESETS.push(
  preset('Africa', 'Afrika', AFRICA, [1.5, 8], 768, [...catalogue(AFRICA, 3), ...elites(['Sahara-Konföderation', 8, 23], ['Kongo-Bund', 22, 0], ['Kalahari-Clans', 22, -23], ['Atlas-Clans', -5, 32])], 60),
  preset('MiddleEast', 'Naher Osten', MIDDLE_EAST, [3, 9], 768, [...catalogue(MIDDLE_EAST, 3).filter((s) => s.kind === 'nation'), ...elites(['Arabische Wüstenclans', 50, 21], ['Kaukasus-Clans', 44, 42.7], ['Zagros-Stämme', 47, 33.5])], 35),
  preset(
    'Scandinavia',
    'Skandinavien',
    SCANDINAVIA,
    [3.5, 9],
    512,
    [...catalogue(SCANDINAVIA, 3).filter((s) => s.kind === 'nation'), ...nations(['Lappland', 25.72, 66.5], ['Westnorwegen', 5.32, 60.39], ['Schonen', 13.0, 55.6], ['Gotland', 18.29, 57.64]), ...elites(['Kjölen-Clans', 15, 66])],
    25,
  ),
  preset('BritishIsles', 'Britische Inseln', BRITISH_ISLES, [4.5, 10], 512, [...nations(['Vereinigtes Königreich', -0.13, 51.51], ['Irland', -6.26, 53.35], ['Schottland', -3.19, 55.95], ['Wales', -3.18, 51.48], ['Nordirland', -5.93, 54.6], ['Northumbria', -1.61, 54.97], ['Cornwall', -5.05, 50.26], ['Yorkshire', -1.08, 53.96]), ...elites(['Hochland-Clans', -4.5, 57])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 700 } }),
  preset('Iberia', 'Iberische Halbinsel', IBERIA, [4.5, 10], 768, [...nations(['Spanien', -3.7, 40.42], ['Portugal', -8.6, 39.0], ['Katalonien', 2.17, 41.39], ['Andalusien', -5.98, 37.39], ['Galicien', -8.54, 42.88], ['Baskenland', -2.93, 43.26], ['Valencia', -0.38, 39.47], ['Porto', -8.61, 41.15], ['Kanaren', -15.43, 28.12]), ...elites(['Pyrenäen-Clans', 0.5, 42.6])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1200 } }),
  preset('Italy', 'Italien', ITALY, [4.5, 10], 512, [...nations(['Italien', 12.5, 41.9], ['Lombardei', 9.19, 45.46], ['Venetien', 12.2, 45.55], ['Piemont', 7.69, 45.07], ['Toskana', 11.26, 43.77], ['Neapel', 14.27, 40.85], ['Sizilien', 13.36, 38.12], ['Sardinien', 9.11, 39.22]), ...elites(['Apennin-Clans', 13.5, 42.5], ['Alpen-Clans', 10.5, 46.4])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1200 } }),
  preset('CentralEurope', 'Mitteleuropa', CENTRAL_EUROPE, [3.5, 9], 768, [...catalogue(CENTRAL_EUROPE, 3).filter((s) => s.kind === 'nation'), ...nations(['Bayern', 11.58, 48.14], ['Sachsen', 13.74, 51.05], ['Rheinland', 6.96, 50.94], ['Hamburg', 9.99, 53.55]), ...elites(['Alpen-Clans', 10.5, 46.6], ['Karpaten-Clans', 22.5, 48.8])], 35),
  preset('SouthAsia', 'Südasien', SOUTH_ASIA, [2.5, 9], 768, [...catalogue(SOUTH_ASIA, 3).filter((s) => s.kind === 'nation'), ...nations(['Bombay', 72.88, 19.08], ['Kalkutta', 88.36, 22.57], ['Madras', 80.27, 13.08], ['Hyderabad', 78.49, 17.39]), ...elites(['Himalaya-Clans', 86, 29.5], ['Hindukusch-Warlords', 70.5, 35.5], ['Dekkan-Bund', 76, 15.5])], 40),
  preset('EastAsia', 'Japan & Korea', EAST_ASIA, [3.5, 9], 640, [...nations(['Japan', 139.69, 35.69], ['Südkorea', 126.98, 37.57], ['Nordkorea', 125.75, 39.02], ['Taiwan', 121.56, 25.03], ['Osaka', 135.5, 34.69], ['Hokkaido', 141.35, 43.06], ['Kyushu', 130.4, 33.59], ['Busan', 129.08, 35.18]), ...elites(['Japanische Alpen-Clans', 137.6, 36.2])], 25),
  preset('SoutheastAsia', 'Südostasien', SOUTHEAST_ASIA, [2.5, 9], 768, [...catalogue(SOUTHEAST_ASIA, 3).filter((s) => s.kind === 'nation'), ...elites(['Borneo-Dschungelbund', 114, 1], ['Sumatra-Clans', 101.5, -0.5], ['Luzon-Bergclans', 121, 16.8])], 40),
);
Object.assign(COUNTRIES, {
  // All of Africa, Madagascar and the islands near it.
  Africa: ['012', '024', '204', '072', '854', '108', '120', '132', '140', '148', '174', '178', '180', '262', '818', '226', '232', '748', '231', '266', '270', '288', '324', '624', '384', '404', '426', '430', '434', '450', '454', '466', '478', '480', '504', '508', '516', '562', '566', '646', '678', '686', '690', '694', '706', '710', '728', '729', '834', '768', '788', '800', '732', '894', '716', 'Somaliland'],
  MiddleEast: ['792', '760', '422', '376', '275', '400', '368', '364', '682', '414', '048', '634', '784', '512', '887', '818', '196', 'N. Cyprus', '268', '051', '031'],
  Scandinavia: ['578', '752', '246', '208'],
  BritishIsles: ['826', '372', '833'],
  Iberia: ['724', '620', '020', '292'],
  Italy: ['380', '674', '336', '470'],
  CentralEurope: ['276', '040', '756', '203', '616', '528', '056', '442', '438', '703', '348', '705'],
  SouthAsia: ['356', '586', '050', '524', '144', '064', '004', '462'],
  EastAsia: ['392', '410', '408', '158'],
  SoutheastAsia: ['104', '764', '418', '116', '704', '458', '702', '360', '608', '096', '626'],
});
for (const pack of PRESETS) if (COUNTRIES[pack.id]) pack.countries = COUNTRIES[pack.id];

// --- country maps, historic maps and city maps ---------------------------------------

const SWITZERLAND: BBox = [5.85, 45.75, 10.6, 47.9];
const AUSTRIA: BBox = [9.45, 46.3, 17.25, 49.1];
const GERMANY: BBox = [5.8, 47.2, 15.1, 55.1];
const FRANCE: BBox = [-5.3, 41.3, 9.7, 51.2];
const SOVIET: BBox = [19, 35, 180, 82];
const ROME: BBox = [-10.5, 22, 45.5, 56.5];

PRESETS.push(
  preset('Switzerland', 'Schweiz', SWITZERLAND, [4.5, 10], 512, [...nations(['Zürich', 8.54, 47.37], ['Bern', 7.45, 46.95], ['Luzern', 8.31, 47.05], ['Basel', 7.59, 47.56], ['Genf', 6.14, 46.2], ['Waadt', 6.63, 46.52], ['Wallis', 7.36, 46.23], ['Tessin', 9.02, 46.19], ['Graubünden', 9.53, 46.85], ['St. Gallen', 9.38, 47.42], ['Aargau', 8.05, 47.39], ['Freiburg', 7.16, 46.81], ['Neuenburg', 6.93, 46.99], ['Uri', 8.64, 46.88], ['Schwyz', 8.65, 47.02], ['Thurgau', 8.9, 47.56]), ...elites(['Gotthard-Clans', 8.57, 46.56], ['Jura-Clans', 7.1, 47.2])], 15, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1600 } }),
  preset('Austria', 'Österreich', AUSTRIA, [4.5, 10], 512, [...nations(['Wien', 16.37, 48.21], ['Niederösterreich', 15.63, 48.2], ['Oberösterreich', 14.29, 48.31], ['Salzburg', 13.04, 47.8], ['Tirol', 11.39, 47.27], ['Vorarlberg', 9.75, 47.5], ['Kärnten', 14.31, 46.62], ['Steiermark', 15.44, 47.07], ['Burgenland', 16.52, 47.85], ['Osttirol', 12.77, 46.83], ['Waldviertel', 15.17, 48.61]), ...elites(['Hohe-Tauern-Clans', 12.7, 47.1], ['Ötztaler Clans', 11.0, 46.97])], 15, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1500 } }),
  preset('Germany', 'Deutschland', GERMANY, [4.5, 10], 640, [...nations(['Berlin', 13.4, 52.52], ['Hamburg', 9.99, 53.55], ['Bayern', 11.58, 48.14], ['Baden-Württemberg', 9.18, 48.78], ['Nordrhein-Westfalen', 6.77, 51.23], ['Hessen', 8.24, 50.08], ['Niedersachsen', 9.73, 52.37], ['Sachsen', 13.74, 51.05], ['Thüringen', 11.03, 50.98], ['Sachsen-Anhalt', 11.63, 52.13], ['Brandenburg', 13.06, 52.4], ['Mecklenburg-Vorpommern', 11.41, 53.63], ['Schleswig-Holstein', 10.14, 54.32], ['Rheinland-Pfalz', 8.2, 49.98], ['Saarland', 6.99, 49.24], ['Bremen', 8.8, 53.08]), ...elites(['Schwarzwald-Clans', 8.2, 48.0], ['Harz-Clans', 10.6, 51.75])], 20, { terrain: { type: 'osm', zoom: 8, mountainElevation: 800 } }),
  preset('France', 'Frankreich', FRANCE, [4.5, 10], 640, [...nations(['Île-de-France', 2.35, 48.86], ['Lyon', 4.84, 45.76], ['Provence', 5.37, 43.3], ['Okzitanien', 1.44, 43.6], ['Aquitanien', -0.58, 44.84], ['Pays de la Loire', -1.55, 47.22], ['Bretagne', -1.68, 48.11], ['Hauts-de-France', 3.06, 50.63], ['Elsass', 7.75, 48.58], ['Burgund', 5.04, 47.32], ['Normandie', 1.1, 49.44], ['Centre', 1.91, 47.9], ['Korsika', 8.95, 42.1], ['Nizza', 6.9, 43.9]), ...elites(['Pyrenäen-Clans', 0.4, 42.8], ['Alpen-Clans', 6.6, 45.3], ['Zentralmassiv-Clans', 2.9, 45.3])], 20, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1000 } }),
  preset('SovietUnion', 'Sowjetunion (1945–1991)', SOVIET, [1.5, 8], 1024, [...nations(['Russische SFSR', 37.62, 55.75, 4], ['Ukrainische SSR', 31.5, 49.5, 2.5], ['Kasachische SSR', 71.43, 49, 1.8], ['Belorussische SSR', 27.56, 53.7, 1.4], ['Usbekische SSR', 64.5, 41, 1.4], ['Leningrad', 30.6, 59.6, 1.3], ['Ural', 60.6, 56.84, 1.3], ['Westsibirien', 82.92, 55.03, 1.2], ['Georgische SSR', 43.6, 42.1], ['Armenische SSR', 44.7, 40.3], ['Aserbaidschanische SSR', 47.8, 40.4], ['Litauische SSR', 23.9, 55.4], ['Lettische SSR', 25, 57], ['Estnische SSR', 25.7, 58.8], ['Moldauische SSR', 28.6, 47.2], ['Kirgisische SSR', 74.8, 41.5], ['Tadschikische SSR', 69.5, 38.6], ['Turkmenische SSR', 58.6, 39], ['Stalingrad', 44.3, 48.7], ['Tatarische ASSR', 50.5, 55.4], ['Nordkaukasus', 41.9, 45], ['Ostsibirien', 104.28, 53], ['Krasnojarsk', 92.87, 57], ['Jakutische ASSR', 129.73, 62.03], ['Fernost', 133, 45], ['Magadan', 150.8, 60.2], ['Kamtschatka', 158, 54], ['Murmansk', 33.5, 67.8], ['Archangelsk', 42, 63.5]), ...elites(['Sibirische Horde', 100, 64], ['Ural-Horde', 59, 61.5], ['Pamir-Clans', 72.5, 38.5], ['Kaukasus-Clans', 43, 43.1])], 60),
  preset('BritishEmpire', 'Britisches Weltreich (1920)', WORLD, [0, 6], 1024, [...nations(['Vereinigtes Königreich', -1.5, 52.5, 4], ['Britisch-Indien', 77.21, 27, 3], ['Dominion Kanada', -77, 47, 2.5], ['Australischer Bund', 146, -34, 2], ['Südafrikanische Union', 26, -30, 1.8], ['Ägypten', 31, 28, 1.5], ['Nigeria', 8, 9.5, 1.3], ['Neuseeland', 175.6, -39, 1.2], ['Irland', -8, 53.2], ['Westkanada', -113.5, 53.5], ['Britisch-Columbia', -124, 54], ['Westaustralien', 119, -29], ['Queensland', 145, -23], ['Bengalen', 88, 24, 1.5], ['Bombay', 75, 19], ['Madras', 78.5, 13], ['Karatschi', 68.5, 26.5], ['Birma', 96, 20], ['Ceylon', 80.7, 7.6], ['Malaya', 102.2, 4], ['Irak', 44, 33], ['Palästina', 35.1, 31.6], ['Sudan', 30, 15], ['Somaliland', 46, 9.8], ['Kenia', 37.5, 0.5], ['Uganda', 32.5, 1.5], ['Tanganjika', 35, -6], ['Rhodesien', 30, -19], ['Njassaland', 34, -13.3], ['Goldküste', -1.2, 7.5], ['Neufundland', -56.5, 48.8], ['Guayana', -59, 5], ['Papua', 143.5, -7]), ...elites(['Outback-Clans', 128, -25], ['Kalahari-Clans', 22, -23], ['Himalaya-Clans', 77.5, 32.5])], 50, {}),
  preset('RomanEmpire', 'Römisches Reich (117 n. Chr.)', ROME, [2.5, 9], 768, [...led('h-rome', nations(['Italia', 12.5, 42.2, 4], ['Aegyptus', 30.9, 29.5, 2.5], ['Africa', 9.6, 36, 2], ['Syria', 36.6, 35.5, 2], ['Gallia Lugdunensis', 2.5, 48, 1.8], ['Hispania Tarraconensis', -3, 41.5, 1.8], ['Asia', 28, 38.5, 1.8], ['Britannia', -1.2, 52, 1.5], ['Baetica', -4.78, 37.7, 1.5], ['Lusitania', -7.5, 39.2], ['Gallia Narbonensis', 3.6, 43.8], ['Aquitania', 0, 45], ['Belgica', 5.5, 49.8], ['Germania Inferior', 6.5, 51], ['Raetia', 10.9, 47.9], ['Noricum', 14.36, 47.2], ['Pannonia', 18.2, 47], ['Dalmatia', 17, 44], ['Moesia', 23.5, 43.6], ['Dacia', 23.5, 45.8], ['Thracia', 26, 42], ['Macedonia', 22.3, 40.7], ['Achaia', 22.2, 38.3], ['Galatia', 32.86, 39.6], ['Cappadocia', 36, 38.5], ['Iudaea', 35, 31.6], ['Arabia Petraea', 35.44, 30.33], ['Cyrenaica', 21.5, 32.4], ['Mauretania', 2.5, 36.2])), ...elites(['Asturer', -6, 43.1], ['Isaurier', 32.5, 37.2], ['Mauren', -5.5, 34.2], ['Daker', 25.5, 46.5])], 30, { area: 'rome-117', terrain: { type: 'osm', ancient: true } }),
  preset('Vienna', 'Wien und Umland', [14.4, 47.4, 17.1, 49.05], [7, 15], 1024, [...nations(['Innere Stadt', 16.373, 48.208], ['Leopoldstadt', 16.42, 48.22], ['Landstraße', 16.4, 48.197], ['Wieden', 16.37, 48.19], ['Margareten', 16.355, 48.187], ['Mariahilf', 16.347, 48.195], ['Neubau', 16.34, 48.203], ['Josefstadt', 16.345, 48.211], ['Alsergrund', 16.355, 48.225], ['Favoriten', 16.38, 48.16], ['Simmering', 16.44, 48.17], ['Meidling', 16.33, 48.175], ['Hietzing', 16.29, 48.185], ['Penzing', 16.27, 48.2], ['Rudolfsheim-Fünfhaus', 16.32, 48.197], ['Ottakring', 16.3, 48.215], ['Hernals', 16.3, 48.23], ['Währing', 16.33, 48.23], ['Döbling', 16.35, 48.26], ['Brigittenau', 16.375, 48.24], ['Floridsdorf', 16.4, 48.28], ['Donaustadt', 16.49, 48.23], ['Liesing', 16.3, 48.15]), ...nations(['St. Pölten', 15.63, 48.2], ['Wiener Neustadt', 16.25, 47.81], ['Krems', 15.6, 48.41], ['Tulln', 16.02, 48.33], ['Mistelbach', 16.57, 48.57], ['Amstetten', 14.87, 48.12], ['Zwettl', 15.17, 48.61], ['Neunkirchen', 16.08, 47.72], ['Gänserndorf', 16.75, 48.34], ['Horn', 15.66, 48.66], ['Waidhofen an der Thaya', 15.28, 48.81], ['Melk', 15.33, 48.22], ['Scheibbs', 15.17, 47.95], ['Hollabrunn', 16.08, 48.56], ['Baden', 16.2, 47.99]), ...elites(['Wienerwald-Clans', 16.24, 48.24], ['Lobau-Bande', 16.52, 48.17])], 12, { area: 'vienna', terrain: { type: 'osm', mountainElevation: 450 } }),
  preset('NewYork', 'New York und Umland', [-74.93, 40.05, -71.83, 41.7], [7.5, 15], 1024, [...nations(['Manhattan', -73.985, 40.758], ['Brooklyn', -73.95, 40.65], ['Queens', -73.83, 40.73], ['Bronx', -73.88, 40.85], ['Staten Island', -74.15, 40.58], ['Yonkers', -73.9, 40.925], ['White Plains', -73.76, 41.03], ['Hempstead', -73.62, 40.71], ['Jersey City', -74.07, 40.72], ['Newark', -74.17, 40.735], ['Hackensack', -74.04, 40.885], ['Hoboken', -74.03, 40.745], ['Paterson', -74.145, 40.94]), ...nations(['Stamford', -73.55, 41.08], ['Bridgeport', -73.2, 41.2], ['Danbury', -73.45, 41.39], ['Huntington', -73.4, 40.85], ['Riverhead', -72.66, 40.92], ['Islip', -73.2, 40.76], ['Morristown', -74.48, 40.8], ['New Brunswick', -74.45, 40.49], ['Freehold', -74.27, 40.25], ['Somerville', -74.61, 40.57], ['Elizabeth', -74.21, 40.66], ['New City', -73.99, 41.15]), ...elites(['Meadowlands-Clans', -74.08, 40.79], ['Hudson-Highlands-Clans', -73.955, 41.26])], 12, { area: 'new-york', terrain: { type: 'osm', mountainElevation: 100 } }),
);
PRESETS.push(
  preset('London', 'London und Umland', [-1.62, 50.88, 1.5, 52.33], [7, 15], 1024, [...nations(['Westminster', -0.135, 51.513], ['City of London', -0.09, 51.514], ['Kensington', -0.19, 51.5], ['Camden', -0.14, 51.545], ['Islington', -0.105, 51.538], ['Hackney', -0.058, 51.545], ['Tower Hamlets', -0.025, 51.522], ['Greenwich', -0.003, 51.47], ['Lewisham', -0.02, 51.45], ['Southwark', -0.09, 51.49], ['Lambeth', -0.115, 51.46], ['Wandsworth', -0.19, 51.457], ['Hammersmith', -0.225, 51.492], ['Ealing', -0.31, 51.513], ['Brent', -0.27, 51.555], ['Barnet', -0.2, 51.625], ['Croydon', -0.1, 51.375], ['Bromley', 0.02, 51.405], ['Newham', 0.03, 51.53], ['Richmond', -0.305, 51.46], ['Hillingdon', -0.45, 51.54], ['Haringey', -0.11, 51.59], ['Enfield', -0.08, 51.65], ['Harrow', -0.34, 51.58], ['Kingston', -0.3, 51.41], ['Merton', -0.19, 51.41], ['Sutton', -0.19, 51.36], ['Hounslow', -0.37, 51.47], ['Bexley', 0.15, 51.455], ['Havering', 0.21, 51.57], ['Redbridge', 0.075, 51.59], ['Barking', 0.13, 51.545], ['Waltham Forest', -0.02, 51.59]), ...nations(['Reading', -0.97, 51.44], ['Guildford', -0.57, 51.23], ['Maidstone', 0.52, 51.27], ['Canterbury', 1.08, 51.27], ['Chelmsford', 0.47, 51.73], ['Colchester', 0.9, 51.88], ['Southend', 0.7, 51.56], ['St Albans', -0.34, 51.76], ['Stevenage', -0.2, 51.91], ['Aylesbury', -0.81, 51.81], ['Milton Keynes', -0.76, 52.04], ['Luton', -0.42, 51.89], ['Bedford', -0.47, 52.13], ['Newbury', -1.32, 51.4], ['High Wycombe', -0.75, 51.63], ['Dover', 1.22, 51.15], ['Woking', -0.57, 51.32]), ...elites(['Epping-Clans', 0.02, 51.63], ['North-Downs-Clans', -0.12, 51.32])], 12, { area: 'london', terrain: { type: 'osm', mountainElevation: 150 } }),
  preset('Paris', 'Paris und Île-de-France', [1.4, 48.1, 3.6, 49.27], [7.5, 15], 1024, [...nations(['Montmartre', 2.34, 48.887], ['Le Marais', 2.358, 48.861], ['Quartier Latin', 2.345, 48.848], ['Montparnasse', 2.325, 48.84], ['Bastille', 2.375, 48.852], ['Belleville', 2.385, 48.872], ['Batignolles', 2.32, 48.887], ['Passy', 2.275, 48.857], ['Louvre', 2.336, 48.861], ['Bercy', 2.385, 48.835], ['La Défense', 2.238, 48.892], ['Saint-Denis', 2.357, 48.936], ['Vincennes', 2.44, 48.848], ['Boulogne-Billancourt', 2.24, 48.835], ['Créteil', 2.46, 48.78], ['Nanterre', 2.207, 48.892], ['Ivry', 2.385, 48.81], ['Montreuil', 2.44, 48.862], ['Issy-les-Moulineaux', 2.27, 48.82], ['Neuilly', 2.268, 48.885], ['Clichy', 2.31, 48.9], ['Asnières', 2.285, 48.91], ['Colombes', 2.25, 48.923], ['Gennevilliers', 2.295, 48.935], ['Montrouge', 2.32, 48.82], ['Clamart', 2.265, 48.8], ['Antony', 2.3, 48.75], ['Bobigny', 2.44, 48.905], ['Aubervilliers', 2.38, 48.915], ['Pantin', 2.4, 48.895], ['Rosny-sous-Bois', 2.49, 48.87], ['Aulnay-sous-Bois', 2.5, 48.94], ['Villejuif', 2.365, 48.79], ['Maisons-Alfort', 2.435, 48.8], ['Saint-Maur', 2.5, 48.795], ['Orly', 2.4, 48.745], ['Champigny', 2.51, 48.815], ['Sevran', 2.53, 48.94]), ...nations(['Versailles', 2.12, 48.8], ['Pontoise', 2.1, 49.06], ['Mantes-la-Jolie', 1.72, 48.99], ['Rambouillet', 1.83, 48.65], ['Étampes', 2.16, 48.43], ['Évry', 2.43, 48.63], ['Melun', 2.66, 48.54], ['Meaux', 2.88, 48.96], ['Provins', 3.3, 48.56], ['Fontainebleau', 2.7, 48.4], ['Coulommiers', 3.08, 48.81], ['Nemours', 2.69, 48.27]), ...elites(['Bois-de-Boulogne-Clans', 2.25, 48.865], ['Meudon-Clans', 2.22, 48.795])], 12, { area: 'paris', terrain: { type: 'osm', mountainElevation: 150 } }),
  preset('Berlin', 'Berlin und Brandenburg', [11.2, 51.3, 14.8, 53.6], [6.5, 15], 960, [...nations(['Mitte', 13.375, 52.53], ['Friedrichshain-Kreuzberg', 13.42, 52.495], ['Pankow', 13.4, 52.57], ['Charlottenburg-Wilmersdorf', 13.3, 52.505], ['Spandau', 13.22, 52.52], ['Steglitz-Zehlendorf', 13.27, 52.43], ['Tempelhof-Schöneberg', 13.37, 52.47], ['Neukölln', 13.44, 52.44], ['Treptow-Köpenick', 13.55, 52.43], ['Marzahn-Hellersdorf', 13.58, 52.53], ['Lichtenberg', 13.5, 52.515], ['Reinickendorf', 13.33, 52.59]), ...nations(['Potsdam', 13.0, 52.38], ['Cottbus', 14.33, 51.76], ['Frankfurt (Oder)', 14.45, 52.34], ['Brandenburg an der Havel', 12.56, 52.41], ['Oranienburg', 13.24, 52.78], ['Neuruppin', 12.8, 52.92], ['Prenzlau', 13.86, 53.31], ['Eberswalde', 13.82, 52.83], ['Perleberg', 11.86, 53.07], ['Luckenwalde', 13.17, 52.09], ['Senftenberg', 14.0, 51.52], ['Eisenhüttenstadt', 14.6, 52.14], ['Pritzwalk', 12.18, 53.15], ['Lübben', 13.9, 51.94], ['Finsterwalde', 13.71, 51.63]), ...elites(['Grunewald-Clans', 13.25, 52.47], ['Barnim-Clans', 13.49, 52.64])], 12, { area: 'berlin', terrain: { type: 'osm', mountainElevation: 100 } }),
  preset('Rome', 'Rom und Latium', [11.4, 40.75, 14.05, 42.9], [7, 15], 900, [...nations(['Centro Storico', 12.48, 41.897], ['Trastevere', 12.465, 41.885], ['Vatikan', 12.453, 41.903], ['Prati', 12.465, 41.912], ['Monti', 12.495, 41.893], ['Testaccio', 12.482, 41.877], ['EUR', 12.47, 41.83], ['Ostiense', 12.485, 41.86], ['San Lorenzo', 12.52, 41.9], ['Parioli', 12.49, 41.93], ['Monte Mario', 12.44, 41.93], ['Tuscolano', 12.55, 41.86], ['Prenestino', 12.55, 41.89], ['Tiburtino', 12.56, 41.915], ['Magliana', 12.42, 41.84], ['Ostia', 12.29, 41.73], ['Fiumicino', 12.23, 41.77], ['Civitavecchia', 11.8, 42.09], ['Tivoli', 12.8, 41.96], ['Frascati', 12.68, 41.81], ['Velletri', 12.78, 41.69], ['Pomezia', 12.5, 41.67], ['Bracciano', 12.18, 42.1], ['Guidonia', 12.73, 42], ['Anzio', 12.63, 41.46], ['Ladispoli', 12.08, 41.95], ['Albano', 12.65, 41.73], ['Palestrina', 12.89, 41.84], ['Monterotondo', 12.62, 42.05], ['Cerveteri', 12.1, 41.99], ['Aprilia', 12.66, 41.61], ['Ardea', 12.55, 41.6]), ...nations(['Viterbo', 12.1, 42.42], ['Rieti', 12.86, 42.4], ['Latina', 12.9, 41.47], ['Frosinone', 13.35, 41.64], ['Cassino', 13.82, 41.49], ['Formia', 13.62, 41.28], ['Sora', 13.6, 41.72], ['Tarquinia', 11.77, 42.25], ['Terracina', 13.22, 41.31]), ...elites(['Castelli-Clans', 12.72, 41.76], ['Tolfa-Clans', 11.95, 42.15])], 12, { area: 'rome', terrain: { type: 'osm', mountainElevation: 120 } }),
  preset('Moscow', 'Moskau und Umland', [35.1, 54.2, 40.25, 57], [6.5, 15], 1024, [...nations(['Kreml', 37.62, 55.754], ['Arbat', 37.59, 55.752], ['Samoskworetschje', 37.635, 55.735], ['Sokolniki', 37.675, 55.79], ['Ismailowo', 37.77, 55.79], ['Lefortowo', 37.7, 55.76], ['Taganka', 37.655, 55.742], ['Chamowniki', 37.59, 55.741], ['Presnja', 37.56, 55.76], ['Ostankino', 37.61, 55.82], ['Kunzewo', 37.42, 55.73], ['Tscherjomuschki', 37.57, 55.69], ['Ljublino', 37.76, 55.68], ['Chimki', 37.445, 55.89], ['Marjino', 37.75, 55.65], ['Tuschino', 37.43, 55.83], ['Otradnoje', 37.6, 55.86], ['Zelenograd', 37.2, 55.985], ['Troizk', 37.3, 55.48], ['Kommunarka', 37.48, 55.57], ['Mitino', 37.36, 55.785], ['Babuschkinskij', 37.715, 55.875], ['Butowo', 37.58, 55.54], ['Wnukowo', 37.28, 55.6]), ...nations(['Podolsk', 37.55, 55.43], ['Kolomna', 38.78, 55.1], ['Serpuchow', 37.41, 54.92], ['Sergijew Possad', 38.13, 56.31], ['Klin', 36.73, 56.33], ['Dmitrow', 37.52, 56.35], ['Istra', 36.86, 55.91], ['Moschaisk', 36.02, 55.5], ['Wolokolamsk', 35.96, 56.04], ['Noginsk', 38.44, 55.85], ['Jegorjewsk', 39.03, 55.38], ['Schatura', 39.54, 55.57], ['Kaschira', 38.15, 54.85], ['Orechowo-Sujewo', 38.98, 55.81]), ...elites(['Losiny-Ostrow-Clans', 37.795, 55.84], ['Bitza-Clans', 37.57, 55.6])], 12, { area: 'moscow', terrain: { type: 'osm', mountainElevation: 250 } }),
  preset('Istanbul', 'Istanbul und Umland', [26.65, 40.42, 30.55, 41.6], [7, 15], 1024, [...nations(['Fatih', 28.94, 41.015], ['Beyoğlu', 28.975, 41.035], ['Beşiktaş', 28.995, 41.047], ['Şişli', 28.985, 41.065], ['Üsküdar', 29.03, 41.03], ['Kadıköy', 29.05, 40.995], ['Eyüp', 28.94, 41.065], ['Sarıyer', 29.02, 41.15], ['Bakırköy', 28.87, 40.985], ['Ataşehir', 29.12, 40.99], ['Ümraniye', 29.15, 41.02], ['Beykoz', 29.13, 41.12], ['Kartal', 29.2, 40.93], ['Başakşehir', 28.8, 41.09], ['Esenyurt', 28.66, 41.03], ['Küçükçekmece', 28.82, 41.03], ['Pendik', 29.26, 40.9], ['Silivri', 28.25, 41.12], ['Çatalca', 28.46, 41.145], ['Şile', 29.6, 41.17], ['Arnavutköy', 28.74, 41.18], ['Tuzla', 29.335, 40.94], ['Büyükçekmece', 28.58, 41.03], ['Avcılar', 28.72, 41], ['Çekmeköy', 29.2, 41.04], ['Sultanbeyli', 29.27, 40.96]), ...nations(['İzmit', 29.92, 40.78], ['Gebze', 29.43, 40.81], ['Yalova', 29.27, 40.63], ['Tekirdağ', 27.51, 41.0], ['Çorlu', 27.8, 41.16], ['Çerkezköy', 28.0, 41.29], ['Malkara', 26.9, 40.89], ['Gölcük', 29.82, 40.68], ['Kandıra', 30.15, 41.07], ['Şarköy', 27.11, 40.66]), ...elites(['Belgrader-Wald-Clans', 28.98, 41.19], ['Aydos-Clans', 29.28, 41])], 12, { area: 'istanbul', terrain: { type: 'osm', mountainElevation: 250 } }),
  preset('Beijing', 'Peking und Tianjin', [115.4, 38.53, 118.05, 41.07], [7, 15], 900, [...nations(['Dongcheng', 116.42, 39.93], ['Xicheng', 116.36, 39.915], ['Chaoyang', 116.5, 39.93], ['Haidian', 116.3, 39.98], ['Fengtai', 116.28, 39.86], ['Shijingshan', 116.2, 39.91], ['Fangshan', 115.95, 39.72], ['Tongzhou', 116.65, 39.9], ['Shunyi', 116.65, 40.13], ['Changping', 116.2, 40.22], ['Daxing', 116.34, 39.73], ['Mentougou', 115.9, 39.94], ['Huairou', 116.63, 40.32], ['Pinggu', 117.1, 40.14], ['Miyun', 116.84, 40.38], ['Yanqing', 115.97, 40.46]), ...nations(['Tianjin', 117.2, 39.1], ['Binhai', 117.65, 39.02], ['Wuqing', 117.04, 39.39], ['Jizhou', 117.41, 40.0], ['Baodi', 117.31, 39.72], ['Jinghai', 116.92, 38.93], ['Ninghe', 117.75, 39.35]), ...elites(['Xishan-Clans', 116.1, 39.98], ['Yanshan-Clans', 116.5, 40.55])], 12, { area: 'beijing', terrain: { type: 'osm', mountainElevation: 300 } }),
  preset('Tokyo', 'Tokio (Großraum)', [138.525, 34.79, 141.054, 36.381], [6.5, 16], 1024, [...nations(['Chiyoda', 139.75, 35.69], ['Chūō', 139.78, 35.68], ['Minato', 139.735, 35.655], ['Shinjuku', 139.7, 35.69], ['Shibuya', 139.7, 35.66], ['Taitō', 139.79, 35.715], ['Sumida', 139.81, 35.71], ['Kōtō', 139.83, 35.69], ['Shinagawa', 139.73, 35.61], ['Setagaya', 139.65, 35.645], ['Nakano', 139.665, 35.708], ['Toshima', 139.72, 35.73], ['Itabashi', 139.69, 35.75], ['Nerima', 139.65, 35.735], ['Adachi', 139.8, 35.775], ['Edogawa', 139.87, 35.69], ['Ōta', 139.72, 35.56], ['Katsushika', 139.85, 35.745], ['Bunkyō', 139.752, 35.718], ['Meguro', 139.698, 35.641], ['Suginami', 139.636, 35.699], ['Kita', 139.737, 35.753], ['Arakawa', 139.783, 35.736], ['Hachiōji', 139.32, 35.656], ['Tachikawa', 139.41, 35.7], ['Machida', 139.445, 35.545], ['Yokohama', 139.58, 35.46], ['Kawasaki', 139.7, 35.53], ['Sagamihara', 139.37, 35.57], ['Yokosuka', 139.67, 35.28], ['Odawara', 139.15, 35.3], ['Kamakura', 139.55, 35.32], ['Saitama', 139.65, 35.86], ['Kawagoe', 139.49, 35.925], ['Kawaguchi', 139.72, 35.8], ['Tokorozawa', 139.47, 35.8], ['Chiba', 140.12, 35.62], ['Funabashi', 139.98, 35.7], ['Kashiwa', 139.97, 35.87], ['Narita', 140.32, 35.78], ['Kisarazu', 139.95, 35.4], ['Abiko', 140.03, 35.89], ['Kumagaya', 139.39, 36.15], ['Chichibu', 139.08, 35.99]), ...elites(['Tama-Clans', 139.4, 35.63], ['Bōsō-Clans', 140, 35.25])], 15, { area: 'tokyo', terrain: { type: 'osm', mountainElevation: 100 } }),
);
PRESETS.push(
  preset('AustriaHungary', 'Österreich-Ungarn (1914)', [9.02, 41.68, 28.0, 51.54], [2.5, 9], 768, [...nations(['Österreich', 16.37, 48.21, 2.5], ['Ungarn', 19.04, 47.5, 2.5], ['Böhmen', 14.42, 50.09, 1.8], ['Galizien', 24.03, 49.84, 1.6], ['Kroatien-Slawonien', 15.98, 45.81, 1.3], ['Siebenbürgen', 23.6, 46.77, 1.3], ['Mähren', 16.9, 49.3], ['Oberungarn', 19.1, 48.7], ['Bosnien-Herzegowina', 18.0, 44.1], ['Krain', 14.51, 46.05], ['Banat', 21.23, 45.75], ['Tirol', 11.4, 47.26], ['Steiermark', 15.44, 47.07], ['Oberösterreich', 14.29, 48.2], ['Bukowina', 25.94, 48.29], ['Küstenland', 13.77, 45.75], ['Dalmatien', 16.45, 43.6], ['Wojwodina', 19.85, 45.4], ['Kärnten', 14.0, 46.7]), ...elites(['Karpaten-Clans', 24.8, 47.6], ['Dinarische Clans', 17.5, 43.7])], 20, { area: 'austria-hungary-1914', terrain: { type: 'osm' } }),
  preset('GermanReich', 'Deutsches Reich 1942 mit besetzten Gebieten und Verbündeten', [-5.5, 34.5, 46, 71.6], [2.5, 9], 960, [...nations(['Deutsches Reich', 13.4, 52.52, 4], ['Italien', 12.6, 42.2, 2.5], ['Rumänien', 25.5, 44.8, 2], ['Ungarn', 19.3, 47.2, 2], ['Finnland', 25.5, 62, 2], ['Reichskommissariat Ukraine', 30.52, 50.2, 1.5], ['Generalgouvernement', 21, 51.3, 1.5], ['Besetztes Frankreich', 1.5, 47.8, 1.3], ['Reichskommissariat Ostland', 25.5, 56.3, 1.3], ['Böhmen und Mähren', 15, 49.6, 1.3], ['Bulgarien', 25, 42.6, 1.3], ['Ostmark', 15, 48.1], ['Bayern', 11.6, 48.6], ['Sachsen', 13.3, 51.1], ['Ostpreußen', 21, 54.1], ['Sudetenland', 13, 50.35], ['Danzig-Westpreußen', 18.3, 53.8], ['Wartheland', 17.6, 52.3], ['Oberschlesien', 18.6, 50.4], ['Hamburg', 10, 53.6], ['Westfalen', 7.9, 51.8], ['Elsass-Lothringen', 6.9, 48.8], ['Luxemburg', 6.1, 49.75], ['Untersteiermark', 15.6, 46.45], ['Bezirk Bialystok', 23.1, 53.3], ['Slowakei', 19.2, 48.7], ['Kroatien', 17.2, 44.8], ['Militärverwaltung Belgien und Nordfrankreich', 4.2, 50.6], ['Südfrankreich', 2, 44.2], ['Reichskommissariat Niederlande', 5.5, 52.3], ['Reichskommissariat Norwegen', 10, 61], ['Dänemark', 9.3, 56], ['Serbien', 20.9, 44], ['Griechenland', 22.2, 39.3], ['Albanien', 20, 41.1], ['Montenegro', 19.2, 42.8], ['Ostkarelien', 33.5, 62.6], ['Militärverwaltung Nord', 29.5, 57.6], ['Militärverwaltung Mitte', 31.5, 54.3], ['Militärverwaltung Süd', 37, 49], ['Militärverwaltung Kaukasus', 41.5, 45]), ...elites(['Alpen-Clans', 10.5, 46.9], ['Masuren-Clans', 22.3, 53.8])], 25, { area: 'german-reich-1942', terrain: { type: 'osm' } }),
  preset('OttomanEmpire', 'Osmanisches Reich (1683)', [-2.72, 17.62, 49.06, 51.09], [2.5, 9], 1024, [...nations(['Konstantinopel', 28.6, 41.2, 4], ['Ägypten', 31, 29, 2.5], ['Rumelien', 24.5, 42.3, 2.2], ['Anatolien', 30, 39.3, 2], ['Bagdad', 44.37, 33.31, 1.6], ['Damaskus', 36.6, 33.5, 1.5], ['Budin', 19.04, 47.3, 1.5], ['Krim', 34.2, 45.2, 1.4], ['Aleppo', 37.5, 36.2, 1.3], ['Algier', 3.06, 36.3], ['Tunis', 9.8, 36], ['Tripolitanien', 13.8, 32], ['Hedschas', 40.5, 22.5], ['Basra', 47.3, 30.6], ['Mossul', 43, 36.4], ['Diyarbekir', 40.2, 38], ['Erzurum', 41.5, 40], ['Trapezunt', 39.3, 40.8], ['Sivas', 37, 39.6], ['Karaman', 33, 37.6], ['Smyrna', 28, 38.4], ['Morea', 22.2, 37.5], ['Kreta', 24.9, 35.25], ['Zypern', 33.2, 35], ['Bosnien', 18, 44], ['Temeschwar', 21.5, 45.9], ['Walachei', 25.5, 44.5], ['Moldau', 27.3, 47], ['Podolien', 27, 48.8], ['Saloniki', 22.6, 40.9]), ...elites(['Kurdische Stämme', 43.5, 37.5], ['Beduinen', 37.6, 28.3], ['Albanische Clans', 20.0, 41.0], ['Berber', 0.5, 34.5])], 40, { area: 'ottoman-1683', terrain: { type: 'osm', ancient: true } }),
  preset('JapaneseEmpire', 'Japanisches Kaiserreich (1942)', [91.68, -11.42, 166.65, 54.92], [2.5, 9], 1024, [...nations(['Japan', 138.5, 36, 4], ['Mandschukuo', 125.32, 44.5, 2], ['Korea', 127.5, 36.8, 1.8], ['Nordchina', 115.5, 38.5, 1.6], ['Nanking-China', 117.8, 32.3, 1.6], ['Java', 110, -7.3, 1.3], ['Philippinen', 121, 15.8, 1.3], ['Südchina', 113.5, 23.5, 1.2], ['Birma', 96, 20], ['Tonkin', 105.5, 21.3], ['Annam', 108, 14.5], ['Malaya', 102.2, 4], ['Sumatra', 101.5, 0], ['Borneo', 114.6, -2.5], ['Celebes', 120, -3.5], ['Neuguinea', 139.5, -3.5], ['Papua-Küste', 146.5, -6.5], ['Neubritannien', 150.5, -5.7], ['Taiwan', 121, 23.8], ['Kyushu', 130.9, 32.8], ['Hokkaido', 142.8, 43.5], ['Karafuto', 142.73, 46.96], ['Inneres Mongolien', 114, 42], ['Hubei', 112.5, 30.8], ['Shandong', 118, 36.3], ['Timor', 125.8, -8.8]), ...elites(['Borneo-Dschungelbund', 113, 1], ['Hochland-Stämme', 144.5, -4.8], ['Mandschurische Clans', 129, 48])], 45, { area: 'japan-1942', terrain: { type: 'osm' } }),
  preset('Qing', 'Qing-Dynastie (um 1820)', [73.1, 17.67, 139.53, 57.54], [2.5, 9], 1024, [...nations(['Zhili', 115.8, 39, 4], ['Sichuan', 104.07, 30.57, 2], ['Jiangsu', 119, 33, 2], ['Mandschurei', 124, 43, 2], ['Guangdong', 113.5, 23.5, 1.8], ['Shandong', 118, 36.4, 1.5], ['Henan', 113.65, 34, 1.5], ['Zhejiang', 120, 29.2, 1.4], ['Shaanxi', 108.94, 34.8], ['Shanxi', 112.4, 37.8], ['Hubei', 112.8, 31], ['Hunan', 112, 27.5], ['Anhui', 117.2, 31.6], ['Jiangxi', 115.8, 27.8], ['Fujian', 118.3, 26.3], ['Guangxi', 108.5, 23.6], ['Guizhou', 106.71, 26.8], ['Yunnan', 101.8, 25], ['Gansu', 103.83, 36.3], ['Qinghai', 97, 35.8], ['Tibet', 90, 30.5], ['Kaschgarien', 77, 39.3], ['Ili', 83, 44], ['Kobdo', 91.64, 48], ['Äußere Mongolei', 106.92, 47.3], ['Amur', 126.5, 49.5], ['Taiwan', 120.9, 23.6]), ...elites(['Mongolische Banner', 112.0, 43.5], ['Miao-Stämme', 108.5, 26.0], ['Ewenken', 122.0, 51.0], ['Kasachische Horde', 80.0, 44.8])], 40, { area: 'qing-1820', terrain: { type: 'osm', ancient: true } }),
  preset('MongolEmpire', 'Mongolisches Reich (1279)', [21.633, 17.669, 145.257, 66.2], [2.5, 9], 1024, [...nations(['Großkhanat', 115.5, 40.2, 4], ['Goldene Horde', 46.0, 48.7, 3], ['Ilchanat', 48, 36.5, 3], ['Tschagatai-Khanat', 77, 43.5, 3], ['Karakorum', 102.84, 47.2, 2], ['Song-Südchina', 117, 28, 1.6], ['Henan', 114, 34, 1.4], ['Goryeo', 127.5, 37], ['Sichuan', 104.07, 30.57], ['Tibet', 90, 31], ['Yunnan', 102, 25], ['Mandschurei', 126, 45], ['Baikal', 106, 53.5], ['Jenissei', 92, 56], ['Sibir', 68.26, 58.2], ['Choresm', 60, 42], ['Transoxanien', 66.5, 39.8], ['Chorasan', 59.5, 35.5], ['Persien', 52, 31.5], ['Irak', 44, 33], ['Georgien', 44, 42], ['Rum-Sultanat', 33, 39], ['Kiew', 30.52, 50.2], ['Wladimir', 41, 56.2], ['Nowgorod', 32.5, 58.8], ['Twer', 34.5, 57], ['Moskau', 37.62, 55.5], ['Rjasan', 40, 54], ['Wolgabulgarien', 50, 55], ['Perm', 56, 58.5]), ...elites(['Kiptschaken', 60.0, 48.0], ['Jenissei-Kirgisen', 94, 53], ['Tanguten', 102.0, 39.0], ['Baikal-Clans', 112, 54])], 50, { area: 'mongol-1279', terrain: { type: 'osm', ancient: true } }),
  preset('Caucasus', 'Kaukasus', [36.277, 38.096, 50.688, 47.162], [4, 10], 768, [...nations(['Tiflis', 44.79, 41.72], ['Jerewan', 44.51, 40.18], ['Baku', 49.87, 40.41], ['Batumi', 41.65, 41.63], ['Kutaissi', 42.7, 42.25], ['Gandscha', 46.36, 40.68], ['Nachitschewan', 45.41, 39.2], ['Krasnodar', 38.98, 45.04], ['Stawropol', 41.97, 45.04], ['Sotschi', 39.85, 43.7], ['Machatschkala', 47.3, 43], ['Grosny', 45.69, 43.32], ['Wladikawkas', 44.67, 43.03], ['Naltschik', 43.62, 43.5]), ...elites(['Swanetien-Clans', 42.73, 43.05], ['Dagestan-Hochland-Clans', 46.5, 42.4])], 20, { area: 'caucasus', terrain: { type: 'osm', mountainElevation: 1500 } }),
);
PRESETS.push(
  preset('NileRegion', 'Nil-Region', [21.5, -5, 48.2, 32], [3, 9], 768, [...nations(['Kairo', 31.24, 30.04], ['Alexandria', 29.92, 31.2], ['Assuan', 32.9, 24.09], ['Luxor', 32.64, 25.7], ['Sinai', 33.8, 29.5], ['Khartum', 32.56, 15.5], ['Port Sudan', 37.22, 19.62], ['Kassala', 36.4, 15.45], ['Dongola', 30.48, 19.17], ['El Fasher', 25.35, 13.63], ['Juba', 31.58, 4.85], ['Malakal', 31.65, 9.53], ['Wau', 28.0, 7.7], ['Addis Abeba', 38.75, 9.03], ['Gonder', 37.47, 12.6], ['Mekele', 39.47, 13.5], ['Dire Dawa', 41.87, 9.6], ['Jimma', 36.83, 7.67], ['Asmara', 38.93, 15.33], ['Kampala', 32.58, 0.35], ['Gulu', 32.3, 2.77], ['Kigali', 30.06, -1.95], ['Bujumbura', 29.36, -3.38]), ...elites(['Nubier', 31.35, 21.8], ['Darfur-Clans', 24.9, 12.9], ['Sudd-Marschstämme', 30.6, 7.6], ['Afar-Clans', 40.5, 12.0])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
  preset('SouthernAfrica', 'Südliches Afrika', [11.5, -35.2, 41, -10.3], [3.5, 9], 768, [...nations(['Gauteng', 28.05, -26.2], ['Westkap', 18.42, -33.92], ['KwaZulu-Natal', 30.38, -29.6], ['Ostkap', 28.78, -31.59], ['Freistaat', 26.2, -29.12], ['Limpopo', 29.45, -23.9], ['Mpumalanga', 30.97, -25.47], ['Nordkap', 24.76, -28.74], ['Nordwest', 25.64, -25.85], ['Lesotho', 27.48, -29.31], ['Eswatini', 31.13, -26.32], ['Windhoek', 17.08, -22.56], ['Ovamboland', 15.7, -17.8], ['Gaborone', 25.92, -24.65], ['Maun', 23.42, -19.99], ['Harare', 31.05, -17.83], ['Bulawayo', 28.58, -20.15], ['Maputo', 32.57, -25.97], ['Sofala', 34.1, -18.7], ['Tete', 33.58, -16.16], ['Nampula', 39.27, -15.12]), ...elites(['Kalahari-Clans', 21.5, -23.5], ['Drakensberg-Clans', 29.2, -29.3], ['Namib-Clans', 15.5, -24.5], ['Karoo-Clans', 22.5, -32.2])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
  preset('CentralAmerica', 'Mittelamerika & Karibik', [-117.6, 7, -64.5, 33], [2.5, 9], 1024, [...nations(['Mexiko-Stadt', -99.13, 19.43], ['Jalisco', -103.35, 20.67], ['Nuevo León', -100.32, 25.67], ['Yucatán', -89.62, 20.97], ['Baja California', -115.5, 31.0], ['Veracruz', -96.92, 19.53], ['Oaxaca', -96.73, 17.07], ['Chiapas', -93.12, 16.75], ['Chihuahua', -106.09, 28.63], ['Sonora', -110.96, 29.07], ['Puebla', -98.2, 19.04], ['Sinaloa', -107.39, 24.81], ['Quintana Roo', -88.05, 19.58], ['Guatemala-Stadt', -90.51, 14.63], ['Belmopan', -88.77, 17.25], ['Tegucigalpa', -87.2, 14.07], ['San Salvador', -89.19, 13.69], ['Managua', -86.25, 12.13], ['San José', -84.08, 9.93], ['Panama', -79.5, 9.0], ['Havanna', -82.3, 23.0], ['Camagüey', -77.92, 21.38], ['Kingston', -77.5, 18.04], ['Port-au-Prince', -72.33, 18.54], ['Santiago', -70.7, 19.45], ['Nassau', -77.35, 25.05], ['Puerto Rico', -66.04, 18.23]), ...elites(['Sierra-Madre-Clans', -106.0, 26.5], ['Maya-Dschungelbund', -89.8, 17.0], ['Mosquitia-Clans', -84.5, 15.2], ['Darién-Clans', -78.0, 8.1])], 30, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
  preset('WestAfrica', 'Westafrika', [-17.8, 4, 16.3, 27.5], [3, 9], 768, [...nations(['Thiès', -16.93, 14.79], ['Banjul', -16.65, 13.27], ['Bissau', -14.9, 12], ['Kindia', -12.86, 10.06], ['Bo', -11.74, 7.96], ['Gbarnga', -9.47, 7.0], ['Yamoussoukro', -5.28, 6.82], ['Bamako', -8.0, 12.64], ['Timbuktu', -3.0, 16.77], ['Ouagadougou', -1.52, 12.37], ['Kumasi', -1.62, 6.69], ['Atakpamé', 1.13, 7.53], ['Abomey', 1.99, 7.18], ['Niamey', 2.11, 13.51], ['Agadez', 7.99, 16.97], ['Abuja', 7.49, 9.06], ['Lagos', 3.35, 6.55], ['Kano', 8.52, 12.0], ['Enugu', 7.5, 6.45], ['Nouakchott', -15.98, 18.09], ['Atar', -13.05, 20.52]), ...elites(['Tuareg-Clans', 8.5, 18.0], ['Dogon-Clans', -3.3, 14.3], ['Fouta-Djallon-Clans', -12.29, 11.32])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1000 } }),
  preset('CentralAsia', 'Zentralasien', [46.3, 35, 87.5, 55.6], [2.5, 9], 1024, [...nations(['Samarkand', 66.96, 39.65], ['Buchara', 64.42, 39.77], ['Chiwa', 60.36, 41.38], ['Taschkent', 69.24, 41.3], ['Almaty', 76.89, 43.24], ['Astana', 71.43, 51.17], ['Bischkek', 74.59, 42.87], ['Duschanbe', 68.79, 38.56], ['Aşgabat', 58.38, 37.95], ['Nukus', 59.6, 42.46], ['Aqtöbe', 57.17, 50.28], ['Qaraghandy', 73.1, 49.8], ['Shymkent', 69.6, 42.3], ['Oral', 51.37, 51.23], ['Semei', 80.25, 50.41], ['Türkmenabat', 63.58, 39.07], ['Merw', 62.19, 37.66], ['Osch', 72.8, 40.53], ['Chudschand', 69.62, 40.28], ['Fergana', 71.78, 40.38], ['Termez', 67.28, 37.22], ['Qyzylorda', 65.5, 44.85]), ...elites(['Pamir-Clans', 72.5, 38.5], ['Tian-Shan-Clans', 78.0, 41.8], ['Karakum-Nomaden', 59.5, 39.5], ['Kasachische Steppenhorde', 67.0, 48.0])], 30, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
);
PRESETS.push(
  preset('SpanishEmpire', 'Spanisches Weltreich (um 1790)', [-127, -57.5, 147, 48], [0, 6], 1024, [...nations(['Spanien', -3.7, 40.4, 4], ['Neuspanien', -101, 21.5, 3], ['Peru', -75, -11, 2.5], ['Río de la Plata', -62, -34, 2], ['Neugranada', -74, 5.5, 2], ['Chile', -71.3, -35.5, 1.5], ['Philippinen', 121, 16, 1.5], ['Charcas', -65, -19], ['Cuzco', -72.5, -13.8], ['Quito', -78.5, -1.5], ['Venezuela', -67, 8], ['Paraguay', -57, -24], ['Tucumán', -65, -27.5], ['Cuyo', -68.5, -33.5], ['Guatemala', -90.5, 15], ['Nicaragua', -85.5, 12.8], ['Yucatán', -89, 20], ['Nueva Vizcaya', -106, 27.5], ['Sonora', -110.5, 30], ['Kalifornien', -119.8, 37], ['Neu-Mexiko', -107, 35], ['Texas', -99, 31], ['Louisiana', -95, 39], ['Florida', -81.8, 28.5], ['Kuba', -79, 22], ['Santo Domingo', -70.3, 19], ['Mindanao', 125, 7.8]), ...elites(['Comanchen', -101, 36], ['Amazonas-Bund', -72, -4], ['Patagonien-Clans', -69, -45])], 45, { area: 'spanish-1790', terrain: { type: 'osm', ancient: true } }),
  preset('PortugueseEmpire', 'Portugiesisches Weltreich (um 1820)', [-76, -37, 130, 45], [0, 6], 1024, [...nations(['Portugal', -8.2, 39.6, 4], ['Rio de Janeiro', -43.5, -22, 3], ['Bahia', -41, -12.5, 2], ['Angola', 15.5, -9.5, 2], ['Mosambik', 35, -17, 2], ['Minas Gerais', -44.5, -18.5, 1.5], ['Pernambuco', -37.5, -8.3, 1.5], ['São Paulo', -49, -23, 1.5], ['Grão-Pará', -51, -3], ['Maranhão', -45, -5.5], ['Ceará', -39.5, -5], ['Piauí', -43, -8], ['Goiás', -49, -15], ['Mato Grosso', -56, -14], ['Amazonas', -62, -3], ['Santa Catarina', -50.5, -27], ['Rio Grande do Sul', -53.5, -30], ['Cisplatina', -56, -33], ['Benguela', 15, -13], ['Moxico', 20.5, -13], ['Tete', 33, -15.5], ['Nampula', 39, -15], ['Portugiesisch-Guinea', -15, 12], ['Timor', 125.8, -8.8]), ...elites(['Lunda-Stämme', 20, -8.5], ['Kayapó', -53, -8.5])], 45, { area: 'portuguese-1820', terrain: { type: 'osm', ancient: true } }),
  preset('FrenchEmpire', 'Französisches Kolonialreich (1930)', [-154, -30, 170, 53.5], [0, 6], 1024, [...nations(['Frankreich', 2.5, 47, 4], ['Algerien', 2.5, 34, 2.5], ['Indochina-Tonkin', 105, 21.3, 1.8], ['Senegal', -14.8, 14.5, 1.8], ['Marokko', -6, 32.8, 1.5], ['Madagaskar', 47, -19, 1.5], ['Tunesien', 9.5, 35], ['Sahara', 4, 25], ['Mauretanien', -11, 19.5], ['Französisch-Sudan', -3, 17], ['Guinea', -11, 10.5], ['Elfenbeinküste', -5.3, 7.5], ['Obervolta', -1.5, 12.5], ['Dahomey', 2.3, 9.5], ['Niger', 10, 16], ['Tschad', 18, 15], ['Ubangi-Schari', 21, 6], ['Kamerun', 12.5, 5], ['Gabun', 11.5, -0.5], ['Mittelkongo', 15.3, -1.5], ['Dschibuti', 42.6, 11.7], ['Syrien', 38.5, 35], ['Annam', 108, 14.5], ['Kambodscha', 105, 12.5], ['Laos', 102.5, 19], ['Guayana', -53, 4], ['Neukaledonien', 165.5, -21.3]), ...elites(['Tuareg-Clans', 7, 20], ['Sakalaven', 45, -20])], 45, { area: 'french-1930', terrain: { type: 'osm' } }),
  preset('ItalianEmpire', 'Italienisches Kolonialreich (1940)', [6, -2.5, 52, 47.5], [2.5, 8], 1024, [...nations(['Italien', 12.5, 42.2, 4], ['Lombardei', 9.6, 45.5, 1.8], ['Neapel', 15.5, 40.7, 1.5], ['Äthiopien', 38.75, 9.3, 1.8], ['Tripolitanien', 13.5, 31.5, 1.5], ['Venetien', 11.9, 45.6], ['Toskana', 11.2, 43.4], ['Sizilien', 14.2, 37.5], ['Sardinien', 9, 40], ['Istrien', 13.9, 45.25], ['Albanien', 20, 41], ['Cyrenaika', 21.5, 31], ['Fessan', 14.5, 26.5], ['Kufra', 22, 25], ['Eritrea', 38.7, 15.5], ['Amhara', 38, 11.8], ['Galla-Sidamo', 36.3, 7], ['Harar', 42.5, 8.5], ['Somalia', 45, 3], ['Juba-Land', 42.5, 1], ['Britisch-Somaliland', 46, 9.8], ['Dodekanes', 27.95, 36.2]), ...elites(['Senussi', 19, 23], ['Afar-Clans', 40.8, 12])], 30, { area: 'italian-1940', terrain: { type: 'osm' } }),
  preset('DutchEmpire', 'Niederländisches Kolonialreich (1930)', [-72, -13, 143, 55.5], [0, 6], 1024, [...nations(['Niederlande', 5.5, 52.2, 4], ['Westjava', 107.3, -6.8, 3], ['Ostjava', 112.5, -7.8, 2], ['Mitteljava', 110, -7.4, 2], ['Nordsumatra', 99, 2.5, 1.5], ['Aceh', 96.8, 4.6], ['Westsumatra', 100.7, -0.8], ['Riau', 102, 0.8], ['Südsumatra', 104, -3.2], ['Westborneo', 110.5, 0], ['Zentralborneo', 113.5, -1.5], ['Südborneo', 115, -3], ['Ostborneo', 116.5, 1.5], ['Südcelebes', 120, -3.8], ['Mittelcelebes', 120.5, -1.5], ['Sumbawa', 117.6, -8.65], ['Flores', 121, -8.6], ['Timor', 124.3, -9.7], ['Seram', 129.5, -3.1], ['Halmahera', 127.9, 0.8], ['Vogelkop', 133, -1.3], ['Neuguinea', 138.5, -4], ['Merauke', 139.8, -7.5], ['Surinam', -56, 4]), ...elites(['Papua-Stämme', 136, -3.5], ['Dayak-Bund', 114, 0.8])], 30, { area: 'dutch-1930', terrain: { type: 'osm' } }),
  preset('GermanEmpire', 'Deutsches Kaiserreich mit Kolonien (1914)', [-175, -31, 174, 58], [0, 6], 1024, [...nations(['Preußen', 13.4, 52.5, 4], ['Bayern', 11.6, 48.6, 2], ['Deutsch-Ostafrika', 35, -6, 1.8], ['Kamerun', 12.5, 5.5, 1.5], ['Deutsch-Südwestafrika', 17.1, -22, 1.5], ['Württemberg', 9.4, 48.6], ['Rheinland', 7, 50.8], ['Hannover', 9.5, 52.8], ['Schlesien', 17, 51], ['Posen', 17, 52.4], ['Ostpreußen', 21, 54], ['Pommern', 16, 54], ['Togo', 1.1, 8], ['Ruanda-Urundi', 30, -2.8], ['Tabora', 32.8, -5], ['Lindi', 38.5, -10], ['Ovamboland', 16, -18.5], ['Keetmanshoop', 18, -26.5], ['Adamaua', 13.5, 8], ['Kaiser-Wilhelmsland', 143.5, -5], ['Neupommern', 150.5, -5.7]), ...elites(['Herero', 19, -20.5], ['Massai', 36.5, -4])], 30, { area: 'german-empire-1914', terrain: { type: 'osm' } }),
  preset('ByzantineEmpire', 'Oströmisches Reich (555, unter Justinian)', [-7, 21.5, 45.5, 47.5], [2.5, 9], 1024, [...nations(['Konstantinopel', 27.5, 41.5, 4], ['Aegyptus', 31, 29.5, 2.5], ['Italia', 12.6, 42.2, 2], ['Syria', 37, 35.5, 2], ['Africa', 9.5, 36, 1.8], ['Anatolia', 32.5, 39.5, 1.8], ['Asia', 28.5, 38.3, 1.5], ['Sicilia', 14.2, 37.5, 1.3], ['Pontus', 37, 40.5], ['Armenia', 40.5, 39], ['Cilicia', 34.5, 37.2], ['Palaestina', 35, 31.6], ['Arabia', 36.5, 32], ['Thebais', 32.5, 25.5], ['Libya', 21.8, 32.3], ['Tripolitana', 14, 32.3], ['Numidia', 6.6, 36], ['Sardinia', 9, 40], ['Ravenna', 11.8, 44.5], ['Liguria', 8.8, 45], ['Neapolis', 15.3, 40.8], ['Dalmatia', 16.8, 43.9], ['Moesia', 23.5, 43.5], ['Macedonia', 22.3, 40.8], ['Achaia', 22.3, 37.6], ['Creta', 24.9, 35.25], ['Cyprus', 33.2, 35], ['Spania', -4, 37.2], ['Cherson', 34.2, 44.75]), ...elites(['Isaurier', 32.3, 37], ['Mauren', 4, 35.6])], 30, { area: 'byzantine-555', terrain: { type: 'osm', ancient: true } }),
  preset('HolyRomanEmpire', 'Heiliges Römisches Reich (um 1250)', [2, 40.8, 19.5, 55.5], [3.5, 9], 768, [...nations(['Schwaben', 9.6, 48.3, 4], ['Böhmen', 14.6, 49.8, 2.5], ['Bayern', 12, 48.6, 2.5], ['Sachsen', 10.3, 52.5, 2], ['Lombardei', 9.5, 45.5, 2], ['Österreich', 15.7, 48.2, 1.8], ['Brandenburg', 13.2, 52.6, 1.3], ['Franken', 10.8, 49.7], ['Meißen', 13.4, 51.1], ['Thüringen', 11, 50.9], ['Rheinpfalz', 8, 49.3], ['Köln', 7.2, 50.9], ['Westfalen', 8, 51.9], ['Friesland', 6, 53.1], ['Holland', 4.7, 52.1], ['Brabant', 4.7, 50.7], ['Flandern', 3.5, 51], ['Lothringen', 6, 48.9], ['Burgund', 5.9, 47], ['Savoyen', 6.4, 45.6], ['Provence', 6, 43.8], ['Venetien', 11.9, 45.6], ['Genua', 8.7, 44.5], ['Toskana', 11.2, 43.4], ['Spoleto', 12.6, 42.8], ['Ancona', 13.2, 43.4], ['Steiermark', 15.3, 47.1], ['Kärnten', 14, 46.7], ['Tirol', 11.2, 47.1], ['Uri', 8.5, 46.8], ['Mecklenburg', 11.8, 53.7], ['Pommern', 14.5, 53.7], ['Schlesien', 16.7, 51.1], ['Mähren', 16.9, 49.3]), ...elites(['Alpen-Clans', 10, 46.5], ['Harz-Clans', 10.6, 51.7])], 15, { area: 'hre-1250', terrain: { type: 'osm', ancient: true } }),
  preset('FrankishEmpire', 'Frankenreich Karls des Großen (814)', [-5.5, 40.7, 17.7, 54.5], [3.5, 9], 768, [...nations(['Austrasien', 6.2, 50.6, 4], ['Neustrien', 2, 48.7, 3], ['Aquitanien', 0.5, 45.2, 2], ['Langobardien', 9.5, 45.5, 2], ['Bayern', 12, 48.6, 1.8], ['Sachsen', 9.5, 52.3, 1.8], ['Alemannien', 9, 48.2, 1.5], ['Burgund', 5, 47], ['Provence', 5.8, 43.9], ['Septimanien', 3, 43.6], ['Gascogne', -0.3, 43.7], ['Bretagne', -3, 48.2], ['Maine', -0.3, 47.9], ['Thüringen', 11, 50.9], ['Franken', 10.3, 49.8], ['Friesland', 6, 53.1], ['Friaul', 13, 46.1], ['Toskana', 11.2, 43.4], ['Spoleto', 12.6, 42.8], ['Karantanien', 14.3, 46.8], ['Avarenmark', 16, 48], ['Spanische Mark', 1.5, 42], ['Korsika', 9.15, 42.15]), ...elites(['Basken', -1.3, 43.1], ['Alpen-Clans', 10, 46.5])], 15, { area: 'frankish-814', terrain: { type: 'osm', ancient: true } }),
  preset('UmayyadCaliphate', 'Kalifat der Umayyaden (750)', [-18, 11.5, 76, 46], [2, 8], 1024, [...nations(['Syrien', 36.8, 34.5, 4], ['Irak', 44.4, 32.5, 2.5], ['Ägypten', 31, 28.5, 2], ['al-Andalus', -4.8, 38.2, 2], ['Chorasan', 59, 36, 1.8], ['Hedschas', 40, 23, 1.8], ['Ifriqiya', 9.8, 35.5, 1.5], ['Maghreb', -6, 32.8, 1.5], ['Fars', 52.5, 29.6, 1.5], ['Nordspanien', -2, 41.6], ['Septimanien', 3, 43.5], ['Zentralmaghreb', 2, 34.5], ['Tripolitanien', 14.5, 31], ['Barqa', 21.5, 31], ['Palästina', 35, 31.3], ['Dschazira', 41, 36.3], ['Nadschd', 45.5, 25], ['Jemen', 44.5, 15.5], ['Hadramaut', 49.5, 16.5], ['Oman', 56.8, 22.5], ['Armenien', 44, 40], ['Aserbaidschan', 47, 38.5], ['Dschibal', 49.5, 34], ['Sistan', 62, 31], ['Makran', 62, 27], ['Sind', 68.5, 26.5], ['Tocharistan', 67.5, 36.5], ['Transoxanien', 65.5, 39.8], ['Choresm', 60.3, 41.8]), ...elites(['Berber', 0, 31], ['Beduinen', 39.5, 31])], 35, { area: 'umayyad-750', terrain: { type: 'osm', ancient: true } }),
  preset('AlexanderEmpire', 'Makedonisches Reich (Alexander der Große, 323 v. Chr.)', [19, 21.5, 76, 46], [2.5, 9], 1024, [...nations(['Makedonien', 22.3, 40.8, 4], ['Babylonien', 44.4, 32.5, 2.5], ['Persis', 52.8, 29.8, 2], ['Ägypten', 31, 28.5, 2], ['Medien', 49, 34.8, 1.8], ['Baktrien', 67, 36.7, 1.5], ['Griechenland', 22, 38.6], ['Thrakien', 25.3, 42], ['Lydien', 28.5, 38.6], ['Phrygien', 31.5, 39.2], ['Kappadokien', 35.5, 38.8], ['Kilikien', 34.5, 37], ['Syrien', 37.5, 35.5], ['Judäa', 35.2, 31.6], ['Kyrene', 21.8, 32.2], ['Mesopotamien', 41.5, 35.8], ['Susiana', 48.5, 31.8], ['Karmanien', 57, 29.5], ['Parthien', 57.5, 36.5], ['Hyrkanien', 54.5, 36.8], ['Areia', 62.2, 34.3], ['Drangiana', 62, 31], ['Arachosien', 66, 32], ['Sogdien', 66.5, 40], ['Gedrosien', 62.5, 27], ['Gandhara', 71.7, 34], ['Pandschab', 73, 31.5], ['Patala', 68.4, 26]), ...elites(['Skythen', 60, 43], ['Kurden', 43.5, 37.3], ['Pamir-Clans', 72, 38.5])], 35, { area: 'alexander-323', terrain: { type: 'osm', ancient: true } }),
  preset('AchaemenidEmpire', 'Achämenidenreich (Perser, um 500 v. Chr.)', [19, 21.5, 76, 46], [2.5, 9], 1024, [...led('h-achaemenid', nations(['Persis', 52.8, 29.8, 4], ['Medien', 48.6, 34.8, 2.5], ['Babylonien', 44.4, 32.5, 2.5], ['Elam', 48.5, 31.9, 2], ['Ägypten', 31.2, 29.8, 2], ['Lydien', 28.3, 38.6, 1.8], ['Baktrien', 67, 36.7, 1.8], ['Assyrien', 43.2, 36.2], ['Syrien', 37, 35], ['Armenien', 43.5, 39.2], ['Kappadokien', 35.5, 38.8], ['Parthien', 57.5, 36.8], ['Areia', 62.2, 34.3], ['Arachosien', 66, 32], ['Sogdien', 67, 39.6], ['Gandhara', 71.7, 34], ['Hindusch', 68.4, 26.5], ['Ionien', 27.6, 38])), ...elites(['Saken', 60.5, 41.8], ['Thraker', 25.6, 42], ['Karduchen', 43.3, 37.4])], 30, { area: 'achaemenid-500bc', terrain: { type: 'osm', ancient: true } }),
  preset('MauryaEmpire', 'Maurya-Reich (um 250 v. Chr.)', [56, 8, 95, 39], [2.5, 9], 1024, [...led('h-maurya', nations(['Magadha', 85.1, 25.5, 4], ['Avanti', 75.8, 23.2, 2.5], ['Taxila', 72.8, 33.6, 2], ['Kalinga', 85.6, 20.4, 1.8], ['Suvarnagiri', 76.8, 15.3, 1.8], ['Kosala', 82, 26.8], ['Kuru', 77.2, 29], ['Vanga', 89.3, 23.6], ['Andhra', 80.3, 16.6], ['Vidarbha', 78.6, 20.8], ['Saurashtra', 70.8, 22], ['Sind', 68.6, 26], ['Pandschab', 73.5, 31], ['Kaschmir', 74.8, 34.1], ['Paropamisaden', 69.2, 34.5], ['Arachosien', 65.7, 31.8], ['Gedrosien', 65, 27])), ...elites(['Atavi-Stämme', 81.2, 19.6], ['Himalaya-Clans', 77.6, 31.8], ['Thar-Clans', 71.3, 27])], 30, { area: 'maurya-250bc', terrain: { type: 'osm', ancient: true } }),
  preset('RussianEmpire', 'Russisches Kaiserreich (1914)', SOVIET, [1.5, 8], 1024, [...nations(['Sankt Petersburg', 30.6, 59.6, 4], ['Moskau', 37.62, 55.75, 3], ['Kiew', 31, 50, 2], ['Polen', 20.5, 52, 1.8], ['Finnland', 26, 62.5, 1.5], ['Kaukasien', 43.8, 42, 1.5], ['Turkestan', 68, 42, 1.5], ['Livland', 25.5, 57.3], ['Estland', 25.7, 58.9], ['Litauen', 23.8, 55.4], ['Weißrussland', 28, 53.7], ['Bessarabien', 28.6, 47.3], ['Neurussland', 33.5, 47.3], ['Don-Kosaken', 41, 48], ['Wolga', 46, 52], ['Kasan', 50, 55.7], ['Ural', 60, 57], ['Archangelsk', 42, 63.5], ['Armenien', 44.5, 40.3], ['Baku', 48, 40.5], ['Steppengouvernement', 70, 50], ['Transkaspien', 58.5, 39], ['Buchara', 65, 39.8], ['Westsibirien', 82.9, 56], ['Ostsibirien', 103, 55], ['Jakutsk', 129.7, 62], ['Amur', 128, 53], ['Primorje', 134, 45.5], ['Kamtschatka', 158, 54], ['Tschukotka', 172, 66]), ...elites(['Sibirische Horde', 100, 64], ['Kasachische Horde', 63, 47])], 50, { area: 'russian-empire-1914', terrain: { type: 'osm' } }),
);
Object.assign(COUNTRIES, {
  NileRegion: ['818', '729', '728', '232', '231', '800', '646', '108'],
  SouthernAfrica: ['710', '426', '748', '516', '072', '716', '508'],
  CentralAmerica: ['484', '320', '084', '340', '222', '558', '188', '591', '192', '388', '332', '214', '044', '630'],
  WestAfrica: ['686', '270', '624', '324', '694', '430', '384', '466', '854', '288', '768', '204', '562', '566', '478'],
  CentralAsia: ['398', '860', '795', '417', '762'],
  Switzerland: ['756'],
  Austria: ['040'],
  Germany: ['276'],
  // Overseas parts (Guiana, Réunion, ...) lie outside the box and are clipped away.
  France: ['250'],
  // The 15 successor states.
  SovietUnion: ['643', '804', '112', '233', '428', '440', '498', '268', '051', '031', '398', '860', '795', '417', '762'],
  // The Empire around 1920, as today's countries.
  BritishEmpire: ['826', '372', '124', '036', '554', '710', '516', '426', '748', '072', '716', '894', '454', '404', '800', '834', '729', '728', '818', 'Somaliland', '566', '288', '694', '270', '368', '400', '376', '275', '414', '048', '634', '784', '512', '196', 'N. Cyprus', '470', '356', '586', '050', '104', '144', '458', '702', '096', '344', '462', '598', '242', '090', '548', '882', '776', '328', '084', '388', '044', '780', '052', '238', '060', '028', '659', '662', '670', '308', '212', '136', '796', '092', '660', '500', '654', '480', '690'],
});
for (const pack of PRESETS) if (COUNTRIES[pack.id]) pack.countries = COUNTRIES[pack.id];
/** The year a historic map shows (negative: BC). A preset with a year is a historic map. */
const YEARS: Record<string, number> = {
  AchaemenidEmpire: -500, AlexanderEmpire: -323, MauryaEmpire: -250, RomanEmpire: 117, ByzantineEmpire: 555, UmayyadCaliphate: 750,
  FrankishEmpire: 814, HolyRomanEmpire: 1250, MongolEmpire: 1279, OttomanEmpire: 1683, SpanishEmpire: 1790, PortugueseEmpire: 1820,
  Qing: 1820, AustriaHungary: 1914, GermanEmpire: 1914, RussianEmpire: 1914, BritishEmpire: 1920, DutchEmpire: 1930, FrenchEmpire: 1930,
  ItalianEmpire: 1940, GermanReich: 1942, JapaneseEmpire: 1942, SovietUnion: 1945,
};
for (const pack of PRESETS) if (YEARS[pack.id] !== undefined) pack.year = YEARS[pack.id];

/**
 * Catalogue spawns that fall outside the member land of a country map: dropped where the place belongs to a
 * non-member country, otherwise moved onto member land near the intended place (checked by the spawn test).
 */
const SPAWN_FIXES: Record<string, { drop?: string[]; move?: Record<string, [number, number]> }> = {
  NorthAmerica: { drop: ['Venezuela'], move: { Grönland: [-49, 66.8], Québec: [-71.21, 46.91] } },
  Europe: { move: { 'Ural-Horde': [58, 53.8], Island: [-19, 64.8] } },
  Asia: { drop: ['Ukraine', 'Rumänien', 'Belarus', 'Litauen', 'Ägypten', 'Äthiopien', 'Kenia', 'Tansania', 'Sudan', 'Papua-Neuguinea', 'Kaukasus-Clans'], move: { Russland: [82.92, 55.03] } },
  Americas: { move: { Grönland: [-49, 66.8], Nunavut: [-96, 65], Argentinien: [-61.5, -35], Peru: [-75.5, -11], Panama: [-81, 8.4] } },
  SouthAmerica: { drop: ['Nicaragua', 'Panama'] },
  Balkans: { drop: ['Österreich', 'Slowakei'], move: { Türkei: [28.96, 41.11] } },
  USA: { drop: ['Kanada', 'Mexiko'] },
  China: { drop: ['Mongolei', 'Korea', 'Indien', 'Vietnam', 'Kasachstan', 'Myanmar'], move: { Fujian: [119.33, 26.11], 'Gobi-Horde': [102.0, 40.8] } },
  Russia: { drop: ['Ukraine', 'Kasachstan', 'Mongolei', 'Finnland', 'Japan'], move: { Tschukotka: [177.63, 64.81] } },
  Australia: { drop: ['Westpapua'], move: { Neuseeland: [175.8, -39.5], 'Papua-Neuguinea': [144, -6], Nordterritorium: [130.94, -12.46], Tasmanien: [147.43, -42.86] } },
  Africa: { drop: ['Griechenland', 'Iran', 'Saudi-Arabien', 'Irak', 'Israel', 'Syrien', 'Jordanien', 'Libanon', 'Kuwait', 'Oman', 'Jemen', 'Vereinigte Arabische Emirate', 'Katar', 'Turkmenistan', 'Arabische Wüstenclans'], move: { Libyen: [17, 30], Senegal: [-15, 14.7], Mosambik: [34.5, -19], Gabun: [9.5, 0.4] } },
  MiddleEast: { drop: ['Turkmenistan', 'Sudan', 'Eritrea'], move: { 'Vereinigte Arabische Emirate': [54.5, 23.7], Libanon: [35.6, 33.89], 'Kaukasus-Clans': [43.92, 42.52] } },
  Scandinavia: { drop: ['Litauen', 'Lettland', 'Estland'], move: { Schweden: [15.2, 59.27], Dänemark: [12.4, 55.7] } },
  CentralEurope: { drop: ['Kroatien'], move: { 'Alpen-Clans': [10.35, 46.63], 'Karpaten-Clans': [22.42, 48.98] } },
  SouthAsia: { drop: ['Myanmar', 'Tadschikistan'], move: { 'Himalaya-Clans': [85.05, 28.55] } },
  SoutheastAsia: { drop: ['Taiwan'] },
};
for (const pack of PRESETS) {
  const fix = SPAWN_FIXES[pack.id];
  if (fix) pack.spawns = pack.spawns.filter((sp) => !fix.drop?.includes(sp.name)).map((sp) => (fix.move?.[sp.name] ? { ...sp, lngLat: fix.move[sp.name] } : sp));
}

/** Mars and Moon: generated terrain on the fantasy frame; spawns are the baked sites, put on their cell centres. */
function planetPreset(id: string, name: string, planet: PlanetKind): MapPackDefinition {
  const proj = new GridProjection(FANTASY_BBOX, 768);
  const spawns = PLANET_SITES[planet].map((s): SpawnPoint => {
    const c = planetToCell(s.lon, s.lat, proj.width, proj.height);
    return { name: s.name, lngLat: proj.lngLat((c % proj.width) + 0.5, Math.floor(c / proj.width) + 0.5), kind: s.kind };
  });
  // 180 degrees across fit a ~1400 px screen at zoom 2.2; Earth maps of that width use 2..8.
  return preset(id, name, FANTASY_BBOX, [1.5, 7], 768, spawns, 25, { theme: planet, terrain: { type: 'planet', planet, seed: 1 } });
}
PRESETS.push(planetPreset('Mars', 'Mars', 'mars'), planetPreset('Mond', 'Mond', 'moon'));
