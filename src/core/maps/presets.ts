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
  ['Kuba', -82.37, 23.11, 2],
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

const nations = (...list: [string, number, number][]): SpawnPoint[] => list.map(spawn('nation'));
const elites = (...list: [string, number, number][]): SpawnPoint[] => list.map(spawn('eliteTribe'));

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
  return { id, name, bbox, zoom: { min: zoom[0], max: zoom[1] }, grid: { width }, terrain: { type: 'osm' }, spawns, randomTribes, ...extra };
}

/** Catalogue entries inside the Europe box that belong to no member country (Near East, North Africa, Central Asia). */
const EUROPE_FOREIGN = new Set(['Iran', 'Irak', 'Israel', 'Syrien', 'Ägypten', 'Algerien', 'Marokko', 'Tunesien', 'Libyen', 'Turkmenistan', 'Kaukasus-Clans', 'Atlas-Clans', 'Jordanien', 'Libanon', 'Georgien', 'Armenien', 'Aserbaidschan', 'Kasachstan', 'Sahara-Konföderation']);

const EUROPE_INLAND: Record<string, [number, number]> = { Schweden: [15.2, 59.27], Portugal: [-8.6, 39.0], Dänemark: [12.4, 55.7] };

const WORLD: BBox = [-180, -85, 180, 85];
// East to the Urals, west to the Azores, south to the Canary Islands (27 N). North Africa and the Near East inside the box are not
// members and out of bounds, so the southern edge holds only Spanish and Portuguese islands, Malta and Cyprus.
const EUROPE: BBox = [-32, 27, 60, 72];
const ASIA: BBox = [25, -11, 150, 78];
const AMERICAS: BBox = [-170, -57, -30, 75];
const NORTH_AMERICA: BBox = [-170, 7, -50, 75];
// West edge -92: the Galápagos Islands.
const SOUTH_AMERICA: BBox = [-92, -57, -33, 13.5];
const BALKANS: BBox = [13, 34.5, 30.5, 48.5];

export const PRESETS: MapPackDefinition[] = [
  preset('World', 'Welt', WORLD, [0, 6], 1024, [...catalogue(WORLD, 1), ...ANTARCTIC_CLAIMS], 70),
  preset(
    'Europe',
    'Europa',
    EUROPE,
    [2, 8],
    1024,
    [
      // Stockholm, Lisbon and Copenhagen sit on the 50 m coastline's water: moved a few cells inland.
      ...catalogue(EUROPE, 2)
        .filter((s) => !EUROPE_FOREIGN.has(s.name))
        .map((s) => (EUROPE_INLAND[s.name] ? { ...s, lngLat: EUROPE_INLAND[s.name] } : s)),
      ...nations(['Kasan', 49.11, 55.8], ['Perm', 56.25, 58.01], ['Samara', 50.15, 53.2], ['Orenburg', 55.1, 51.77], ['Grosny', 45.69, 43.32]),
    ],
    45,
  ),
  preset('Asia', 'Asien', ASIA, [1, 7], 1024, catalogue(ASIA, 2), 70),
  preset('Americas', 'Amerika (Nord & Süd)', AMERICAS, [1, 7], 640, catalogue(AMERICAS, 2), 60),
  preset(
    'NorthAmerica',
    'Nordamerika',
    NORTH_AMERICA,
    [1.5, 7],
    768,
    [...catalogue(NORTH_AMERICA, 2), ...nations(['Alaska', -149.9, 61.22], ['Québec', -71.21, 46.81], ['Kalifornien', -121.49, 38.58], ['Texas', -97.74, 30.27], ['Prärie', -104.62, 50.45])],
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
    { terrain: { type: 'osm', zoom: 7, mountainElevation: 1000 } },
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
    [19, 41, 180, 78],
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
    [...catalogue(WORLD, 1), ...ANTARCTIC_CLAIMS.filter((s) => ATLAS_CLAIMS.has(s.name))].map((s) => ({ ...s, lngLat: toAtlas(...(ATLAS_INLAND[s.name] ?? s.lngLat)) })),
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
    '498', '492', '499', '528', '807', '578', '616', '620', '642', '643', '674', '688', '703', '705', '724', '752', '756', '804', '826', '336', '792', '234', '833', '831', '832', '248', 'Kosovo', 'N. Cyprus'],
  // Slovenia to Moldova and Greece, with Hungary and Turkey.
  Balkans: ['705', '191', '070', '688', '499', 'Kosovo', '008', '807', '300', '100', '642', '498', '348', '792'],
  USA: ['840'],
  China: ['156', '344', '446'],
  Russia: ['643'],
  // Australia, New Zealand, Papua New Guinea, Solomon Islands, Vanuatu, New Caledonia, Fiji.
  Australia: ['036', '554', '598', '090', '548', '540', '242'],
  // Canada, USA, Mexico, Greenland, Central America and the Caribbean.
  NorthAmerica: ['124', '840', '484', '304', '320', '084', '222', '340', '558', '188', '591', '192', '388', '332', '214', '044', '630'],
  // France is in for French Guiana.
  SouthAmerica: ['170', '862', '328', '740', '250', '218', '604', '076', '068', '600', '152', '032', '858', '238', '780'],
};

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
const SOVIET: BBox = [19, 35, 180, 78];
const ROME: BBox = [-10.5, 22, 45.5, 56.5];

PRESETS.push(
  preset('Switzerland', 'Schweiz', SWITZERLAND, [4.5, 10], 512, [...nations(['Zürich', 8.54, 47.37], ['Bern', 7.45, 46.95], ['Luzern', 8.31, 47.05], ['Basel', 7.59, 47.56], ['Genf', 6.14, 46.2], ['Waadt', 6.63, 46.52], ['Wallis', 7.36, 46.23], ['Tessin', 9.02, 46.19], ['Graubünden', 9.53, 46.85], ['St. Gallen', 9.38, 47.42], ['Aargau', 8.05, 47.39], ['Freiburg', 7.16, 46.81], ['Neuenburg', 6.93, 46.99], ['Uri', 8.64, 46.88], ['Schwyz', 8.65, 47.02], ['Thurgau', 8.9, 47.56]), ...elites(['Gotthard-Clans', 8.57, 46.56], ['Jura-Clans', 7.1, 47.2])], 15, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1600 } }),
  preset('Austria', 'Österreich', AUSTRIA, [4.5, 10], 512, [...nations(['Wien', 16.37, 48.21], ['Niederösterreich', 15.63, 48.2], ['Oberösterreich', 14.29, 48.31], ['Salzburg', 13.04, 47.8], ['Tirol', 11.39, 47.27], ['Vorarlberg', 9.75, 47.5], ['Kärnten', 14.31, 46.62], ['Steiermark', 15.44, 47.07], ['Burgenland', 16.52, 47.85], ['Osttirol', 12.77, 46.83], ['Waldviertel', 15.17, 48.61]), ...elites(['Hohe-Tauern-Clans', 12.7, 47.1], ['Ötztaler Clans', 11.0, 46.97])], 15, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1500 } }),
  preset('Germany', 'Deutschland', GERMANY, [4.5, 10], 640, [...nations(['Berlin', 13.4, 52.52], ['Hamburg', 9.99, 53.55], ['Bayern', 11.58, 48.14], ['Baden-Württemberg', 9.18, 48.78], ['Nordrhein-Westfalen', 6.77, 51.23], ['Hessen', 8.24, 50.08], ['Niedersachsen', 9.73, 52.37], ['Sachsen', 13.74, 51.05], ['Thüringen', 11.03, 50.98], ['Sachsen-Anhalt', 11.63, 52.13], ['Brandenburg', 13.06, 52.4], ['Mecklenburg-Vorpommern', 11.41, 53.63], ['Schleswig-Holstein', 10.14, 54.32], ['Rheinland-Pfalz', 8.2, 49.98], ['Saarland', 6.99, 49.24], ['Bremen', 8.8, 53.08]), ...elites(['Schwarzwald-Clans', 8.2, 48.0], ['Harz-Clans', 10.6, 51.75])], 20, { terrain: { type: 'osm', zoom: 8, mountainElevation: 800 } }),
  preset('France', 'Frankreich', FRANCE, [4.5, 10], 640, [...nations(['Île-de-France', 2.35, 48.86], ['Lyon', 4.84, 45.76], ['Provence', 5.37, 43.3], ['Okzitanien', 1.44, 43.6], ['Aquitanien', -0.58, 44.84], ['Pays de la Loire', -1.55, 47.22], ['Bretagne', -1.68, 48.11], ['Hauts-de-France', 3.06, 50.63], ['Elsass', 7.75, 48.58], ['Burgund', 5.04, 47.32], ['Normandie', 1.1, 49.44], ['Centre', 1.91, 47.9], ['Korsika', 8.95, 42.1], ['Nizza', 7.27, 43.7]), ...elites(['Pyrenäen-Clans', 0.4, 42.8], ['Alpen-Clans', 6.6, 45.3], ['Zentralmassiv-Clans', 2.9, 45.3])], 20, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1000 } }),
  preset('SovietUnion', 'Sowjetunion (1945–1991)', SOVIET, [1.5, 8], 1024, [...nations(['Moskau', 37.62, 55.75], ['Kiew', 30.52, 50.45], ['Minsk', 27.56, 53.9], ['Tallinn', 24.75, 59.44], ['Riga', 24.11, 56.95], ['Vilnius', 25.28, 54.69], ['Kischinjow', 28.86, 47.01], ['Tiflis', 44.79, 41.72], ['Jerewan', 44.51, 40.18], ['Baku', 49.87, 40.41], ['Alma-Ata', 76.89, 43.24], ['Taschkent', 69.24, 41.3], ['Aschgabat', 58.38, 37.95], ['Frunse', 74.59, 42.87], ['Duschanbe', 68.79, 38.56], ['Leningrad', 30.31, 59.94], ['Stalingrad', 44.52, 48.71], ['Kasan', 49.11, 55.8], ['Swerdlowsk', 60.6, 56.84], ['Nowosibirsk', 82.92, 55.03], ['Irkutsk', 104.28, 52.29], ['Jakutsk', 129.73, 62.03], ['Wladiwostok', 131.89, 43.12], ['Magadan', 150.8, 59.56], ['Murmansk', 33.08, 68.97], ['Archangelsk', 40.54, 64.54], ['Kamtschatka', 158.65, 53.02]), ...elites(['Sibirische Horde', 100, 64], ['Ural-Horde', 59, 61.5], ['Pamir-Clans', 72.5, 38.5], ['Kaukasus-Clans', 43, 43.1])], 60),
  preset('BritishEmpire', 'Britisches Weltreich (1920)', WORLD, [0, 6], 1024, [...nations(['London', -0.13, 51.51], ['Dublin', -6.26, 53.35], ['Ottawa', -75.7, 45.42], ['Kanada-West', -123.12, 49.28], ['Sydney', 151.21, -33.87], ['Perth', 115.86, -31.95], ['Wellington', 174.78, -41.29], ['Kapstadt', 18.42, -33.92], ['Johannesburg', 28.05, -26.2], ['Delhi', 77.21, 28.61], ['Kalkutta', 88.36, 22.57], ['Bombay', 72.88, 19.08], ['Karatschi', 67.01, 24.86], ['Rangun', 96.15, 16.87], ['Colombo', 79.86, 6.93], ['Kairo', 31.24, 30.04], ['Khartum', 32.56, 15.5], ['Nairobi', 36.82, -1.29], ['Lagos', 3.39, 6.52], ['Bagdad', 44.37, 33.31], ['Singapur', 103.82, 1.35], ['Hongkong', 114.15, 22.4], ['Salisbury', 31.05, -17.83]), ...elites(['Outback-Clans', 128, -25], ['Kalahari-Clans', 22, -23], ['Himalaya-Clans', 77.5, 32])], 50),
  preset('RomanEmpire', 'Römisches Reich (117 n. Chr.)', ROME, [2.5, 9], 768, [...nations(['Roma', 12.5, 41.9], ['Byzantium', 28.6, 41.1], ['Alexandria', 29.92, 31.2], ['Antiochia', 36.16, 36.2], ['Carthago', 10.15, 36.8], ['Londinium', -0.1, 51.51], ['Lugdunum', 4.83, 45.76], ['Tarraco', 1.25, 41.12], ['Corduba', -4.78, 37.88], ['Athenae', 23.73, 37.98], ['Ephesus', 27.34, 37.94], ['Aelia Capitolina', 35.21, 31.77], ['Augusta Treverorum', 6.64, 49.76], ['Mediolanum', 9.19, 45.46], ['Sirmium', 19.61, 44.97], ['Sarmizegetusa', 22.78, 45.52], ['Caesarea', 2.19, 36.61], ['Petra', 35.44, 30.33], ['Thessalonica', 22.94, 40.64], ['Colonia Agrippina', 6.96, 50.94], ['Burdigala', -0.58, 44.84]), ...elites(['Asturer', -6, 43.1], ['Isaurier', 32.5, 37.2], ['Mauren', -5.5, 34.2], ['Daker', 24.5, 46])], 30, { area: 'rome-117', terrain: { type: 'osm', ancient: true } }),
  preset('Vienna', 'Wien', [16.158, 48.12, 16.602, 48.346], [9, 16], 512, [...nations(['Innere Stadt', 16.373, 48.208], ['Leopoldstadt', 16.42, 48.22], ['Landstraße', 16.4, 48.197], ['Wieden', 16.37, 48.19], ['Margareten', 16.355, 48.187], ['Mariahilf', 16.347, 48.195], ['Neubau', 16.34, 48.203], ['Josefstadt', 16.345, 48.211], ['Alsergrund', 16.355, 48.225], ['Favoriten', 16.38, 48.16], ['Simmering', 16.44, 48.17], ['Meidling', 16.33, 48.175], ['Hietzing', 16.29, 48.185], ['Penzing', 16.27, 48.2], ['Rudolfsheim-Fünfhaus', 16.32, 48.197], ['Ottakring', 16.3, 48.215], ['Hernals', 16.3, 48.23], ['Währing', 16.33, 48.23], ['Döbling', 16.35, 48.26], ['Brigittenau', 16.375, 48.24], ['Floridsdorf', 16.4, 48.28], ['Donaustadt', 16.49, 48.23], ['Liesing', 16.3, 48.15]), ...elites(['Wienerwald-Clans', 16.24, 48.24], ['Lobau-Bande', 16.52, 48.17])], 12, { area: 'vienna', terrain: { type: 'osm', mountainElevation: 450 } }),
  preset('NewYork', 'New York', [-74.448, 40.431, -73.345, 41.429], [7.5, 16], 768, [...nations(['Manhattan', -73.985, 40.758], ['Brooklyn', -73.95, 40.65], ['Queens', -73.83, 40.73], ['Bronx', -73.88, 40.85], ['Staten Island', -74.15, 40.58], ['Yonkers', -73.9, 40.925], ['White Plains', -73.76, 41.03], ['Hempstead', -73.62, 40.71], ['Jersey City', -74.07, 40.72], ['Newark', -74.17, 40.735], ['Hackensack', -74.04, 40.885], ['Hoboken', -74.03, 40.745], ['Paterson', -74.145, 40.94]), ...elites(['Meadowlands-Clans', -74.08, 40.79], ['Hudson-Highlands-Clans', -73.955, 41.26])], 12, { area: 'new-york', terrain: { type: 'osm', mountainElevation: 100 } }),
);
PRESETS.push(
  preset('London', 'London', [-0.564, 51.25, 0.403, 51.722], [8, 16], 512, [...nations(['Westminster', -0.135, 51.513], ['City of London', -0.09, 51.514], ['Kensington', -0.19, 51.5], ['Camden', -0.14, 51.545], ['Islington', -0.105, 51.538], ['Hackney', -0.058, 51.545], ['Tower Hamlets', -0.025, 51.522], ['Greenwich', -0.003, 51.47], ['Lewisham', -0.02, 51.45], ['Southwark', -0.09, 51.49], ['Lambeth', -0.115, 51.46], ['Wandsworth', -0.19, 51.457], ['Hammersmith', -0.225, 51.492], ['Ealing', -0.31, 51.513], ['Brent', -0.27, 51.555], ['Barnet', -0.2, 51.625], ['Croydon', -0.1, 51.375], ['Bromley', 0.02, 51.405], ['Newham', 0.03, 51.53], ['Richmond', -0.305, 51.46], ['Hillingdon', -0.45, 51.54], ['Haringey', -0.11, 51.59], ['Enfield', -0.08, 51.65], ['Harrow', -0.34, 51.58], ['Kingston', -0.3, 51.41], ['Merton', -0.19, 51.41], ['Sutton', -0.19, 51.36], ['Hounslow', -0.37, 51.47], ['Bexley', 0.15, 51.455], ['Havering', 0.21, 51.57], ['Redbridge', 0.075, 51.59], ['Barking', 0.13, 51.545], ['Waltham Forest', -0.02, 51.59]), ...elites(['Epping-Clans', 0.02, 51.63], ['North-Downs-Clans', -0.12, 51.32])], 12, { area: 'london', terrain: { type: 'osm', mountainElevation: 150 } }),
  preset('Paris', 'Paris', [2.116, 48.664, 2.635, 49.035], [8.5, 16], 512, [...nations(['Montmartre', 2.34, 48.887], ['Le Marais', 2.358, 48.861], ['Quartier Latin', 2.345, 48.848], ['Montparnasse', 2.325, 48.84], ['Bastille', 2.375, 48.852], ['Belleville', 2.385, 48.872], ['Batignolles', 2.32, 48.887], ['Passy', 2.275, 48.857], ['Louvre', 2.336, 48.861], ['Bercy', 2.385, 48.835], ['La Défense', 2.238, 48.892], ['Saint-Denis', 2.357, 48.936], ['Vincennes', 2.44, 48.848], ['Boulogne-Billancourt', 2.24, 48.835], ['Créteil', 2.46, 48.78], ['Nanterre', 2.207, 48.892], ['Ivry', 2.385, 48.81], ['Montreuil', 2.44, 48.862], ['Issy-les-Moulineaux', 2.27, 48.82], ['Neuilly', 2.268, 48.885], ['Clichy', 2.31, 48.9], ['Asnières', 2.285, 48.91], ['Colombes', 2.25, 48.923], ['Gennevilliers', 2.295, 48.935], ['Montrouge', 2.32, 48.82], ['Clamart', 2.265, 48.8], ['Antony', 2.3, 48.75], ['Bobigny', 2.44, 48.905], ['Aubervilliers', 2.38, 48.915], ['Pantin', 2.4, 48.895], ['Rosny-sous-Bois', 2.49, 48.87], ['Aulnay-sous-Bois', 2.5, 48.94], ['Villejuif', 2.365, 48.79], ['Maisons-Alfort', 2.435, 48.8], ['Saint-Maur', 2.5, 48.795], ['Orly', 2.4, 48.745], ['Champigny', 2.51, 48.815], ['Sevran', 2.53, 48.94]), ...elites(['Bois-de-Boulogne-Clans', 2.25, 48.865], ['Meudon-Clans', 2.22, 48.795])], 12, { area: 'paris', terrain: { type: 'osm', mountainElevation: 150 } }),
  preset('Berlin', 'Berlin', [13.039, 52.316, 13.804, 52.689], [8, 16], 512, [...nations(['Mitte', 13.375, 52.53], ['Friedrichshain-Kreuzberg', 13.42, 52.495], ['Pankow', 13.4, 52.57], ['Charlottenburg-Wilmersdorf', 13.3, 52.505], ['Spandau', 13.22, 52.52], ['Steglitz-Zehlendorf', 13.27, 52.43], ['Tempelhof-Schöneberg', 13.37, 52.47], ['Neukölln', 13.44, 52.44], ['Treptow-Köpenick', 13.55, 52.43], ['Marzahn-Hellersdorf', 13.58, 52.53], ['Lichtenberg', 13.5, 52.515], ['Reinickendorf', 13.33, 52.59]), ...elites(['Grunewald-Clans', 13.25, 52.47], ['Barnim-Clans', 13.49, 52.64])], 12, { area: 'berlin', terrain: { type: 'osm', mountainElevation: 100 } }),
  preset('Rome', 'Rom', [11.615, 41.351, 13.423, 42.366], [7, 16], 768, [...nations(['Centro Storico', 12.48, 41.897], ['Trastevere', 12.465, 41.885], ['Vatikan', 12.453, 41.903], ['Prati', 12.465, 41.912], ['Monti', 12.495, 41.893], ['Testaccio', 12.482, 41.877], ['EUR', 12.47, 41.83], ['Ostiense', 12.485, 41.86], ['San Lorenzo', 12.52, 41.9], ['Parioli', 12.49, 41.93], ['Monte Mario', 12.44, 41.93], ['Tuscolano', 12.55, 41.86], ['Prenestino', 12.55, 41.89], ['Tiburtino', 12.56, 41.915], ['Magliana', 12.42, 41.84], ['Ostia', 12.29, 41.73], ['Fiumicino', 12.23, 41.77], ['Civitavecchia', 11.8, 42.09], ['Tivoli', 12.8, 41.96], ['Frascati', 12.68, 41.81], ['Velletri', 12.78, 41.69], ['Pomezia', 12.5, 41.67], ['Bracciano', 12.18, 42.1], ['Guidonia', 12.73, 42], ['Anzio', 12.63, 41.46], ['Ladispoli', 12.08, 41.95], ['Albano', 12.65, 41.73], ['Palestrina', 12.89, 41.84], ['Monterotondo', 12.62, 42.05], ['Cerveteri', 12.1, 41.99], ['Aprilia', 12.66, 41.61], ['Ardea', 12.55, 41.6]), ...elites(['Castelli-Clans', 12.72, 41.76], ['Tolfa-Clans', 11.95, 42.15])], 12, { area: 'rome', terrain: { type: 'osm', mountainElevation: 120 } }),
  preset('Moscow', 'Moskau', [36.826, 54.905, 37.967, 56.145], [7.5, 16], 512, [...nations(['Kreml', 37.62, 55.754], ['Arbat', 37.59, 55.752], ['Samoskworetschje', 37.635, 55.735], ['Sokolniki', 37.675, 55.79], ['Ismailowo', 37.77, 55.79], ['Lefortowo', 37.7, 55.76], ['Taganka', 37.655, 55.742], ['Chamowniki', 37.59, 55.741], ['Presnja', 37.56, 55.76], ['Ostankino', 37.61, 55.82], ['Kunzewo', 37.42, 55.73], ['Tscherjomuschki', 37.57, 55.69], ['Ljublino', 37.76, 55.68], ['Chimki', 37.445, 55.89], ['Marjino', 37.75, 55.65], ['Tuschino', 37.43, 55.83], ['Otradnoje', 37.6, 55.86], ['Zelenograd', 37.2, 55.985], ['Troizk', 37.3, 55.48], ['Kommunarka', 37.48, 55.57], ['Mitino', 37.36, 55.785], ['Babuschkinskij', 37.715, 55.875], ['Butowo', 37.58, 55.54], ['Wnukowo', 37.28, 55.6]), ...elites(['Losiny-Ostrow-Clans', 37.795, 55.84], ['Bitza-Clans', 37.57, 55.6])], 12, { area: 'moscow', terrain: { type: 'osm', mountainElevation: 250 } }),
  preset('Istanbul', 'Istanbul', [28.01, 40.822, 30.023, 41.593], [6.5, 16], 768, [...nations(['Fatih', 28.94, 41.015], ['Beyoğlu', 28.975, 41.035], ['Beşiktaş', 28.995, 41.047], ['Şişli', 28.985, 41.065], ['Üsküdar', 29.03, 41.03], ['Kadıköy', 29.05, 40.995], ['Eyüp', 28.94, 41.065], ['Sarıyer', 29.02, 41.15], ['Bakırköy', 28.87, 40.985], ['Ataşehir', 29.12, 40.99], ['Ümraniye', 29.15, 41.02], ['Beykoz', 29.13, 41.12], ['Kartal', 29.2, 40.93], ['Başakşehir', 28.8, 41.09], ['Esenyurt', 28.66, 41.03], ['Küçükçekmece', 28.82, 41.03], ['Pendik', 29.26, 40.9], ['Silivri', 28.25, 41.12], ['Çatalca', 28.46, 41.145], ['Şile', 29.6, 41.17], ['Arnavutköy', 28.74, 41.18], ['Tuzla', 29.335, 40.94], ['Büyükçekmece', 28.58, 41.03], ['Avcılar', 28.72, 41], ['Çekmeköy', 29.2, 41.04], ['Sultanbeyli', 29.27, 40.96]), ...elites(['Belgrader-Wald-Clans', 28.98, 41.19], ['Aydos-Clans', 29.28, 41])], 12, { area: 'istanbul', terrain: { type: 'osm', mountainElevation: 250 } }),
  preset('Beijing', 'Peking', [115.256, 39.314, 117.654, 41.176], [6.5, 16], 768, [...nations(['Dongcheng', 116.42, 39.93], ['Xicheng', 116.36, 39.915], ['Chaoyang', 116.5, 39.93], ['Haidian', 116.3, 39.98], ['Fengtai', 116.28, 39.86], ['Shijingshan', 116.2, 39.91], ['Fangshan', 115.95, 39.72], ['Tongzhou', 116.65, 39.9], ['Shunyi', 116.65, 40.13], ['Changping', 116.2, 40.22], ['Daxing', 116.34, 39.73], ['Mentougou', 115.9, 39.94], ['Huairou', 116.63, 40.32], ['Pinggu', 117.1, 40.14], ['Miyun', 116.84, 40.38], ['Yanqing', 115.97, 40.46]), ...elites(['Xishan-Clans', 116.1, 39.98], ['Yanshan-Clans', 116.5, 40.55])], 12, { area: 'beijing', terrain: { type: 'osm', mountainElevation: 300 } }),
  preset('Tokyo', 'Tokio (Großraum)', [138.525, 34.79, 141.054, 36.381], [6.5, 16], 1024, [...nations(['Chiyoda', 139.75, 35.69], ['Chūō', 139.78, 35.68], ['Minato', 139.735, 35.655], ['Shinjuku', 139.7, 35.69], ['Shibuya', 139.7, 35.66], ['Taitō', 139.79, 35.715], ['Sumida', 139.81, 35.71], ['Kōtō', 139.83, 35.69], ['Shinagawa', 139.73, 35.61], ['Setagaya', 139.65, 35.645], ['Nakano', 139.665, 35.708], ['Toshima', 139.72, 35.73], ['Itabashi', 139.69, 35.75], ['Nerima', 139.65, 35.735], ['Adachi', 139.8, 35.775], ['Edogawa', 139.87, 35.69], ['Ōta', 139.72, 35.56], ['Katsushika', 139.85, 35.745], ['Bunkyō', 139.752, 35.718], ['Meguro', 139.698, 35.641], ['Suginami', 139.636, 35.699], ['Kita', 139.737, 35.753], ['Arakawa', 139.783, 35.736], ['Hachiōji', 139.32, 35.656], ['Tachikawa', 139.41, 35.7], ['Machida', 139.445, 35.545], ['Yokohama', 139.58, 35.46], ['Kawasaki', 139.7, 35.53], ['Sagamihara', 139.37, 35.57], ['Yokosuka', 139.67, 35.28], ['Odawara', 139.15, 35.3], ['Kamakura', 139.55, 35.32], ['Saitama', 139.65, 35.86], ['Kawagoe', 139.49, 35.925], ['Kawaguchi', 139.72, 35.8], ['Tokorozawa', 139.47, 35.8], ['Chiba', 140.12, 35.62], ['Funabashi', 139.98, 35.7], ['Kashiwa', 139.97, 35.87], ['Narita', 140.32, 35.78], ['Kisarazu', 139.95, 35.4], ['Abiko', 140.03, 35.89], ['Kumagaya', 139.39, 36.15], ['Chichibu', 139.08, 35.99]), ...elites(['Tama-Clans', 139.4, 35.63], ['Bōsō-Clans', 140, 35.25])], 15, { area: 'tokyo', terrain: { type: 'osm', mountainElevation: 100 } }),
);
PRESETS.push(
  preset('AustriaHungary', 'Österreich-Ungarn (1914)', [9.02, 41.68, 28.0, 51.54], [2.5, 9], 768, [...nations(['Wien', 16.37, 48.21], ['Budapest', 19.04, 47.5], ['Prag', 14.42, 50.09], ['Lemberg', 24.03, 49.84], ['Krakau', 19.94, 50.06], ['Triest', 13.77, 45.65], ['Agram', 15.98, 45.81], ['Sarajevo', 18.41, 43.86], ['Laibach', 14.51, 46.05], ['Brünn', 16.61, 49.2], ['Pressburg', 17.11, 48.15], ['Czernowitz', 25.94, 48.29], ['Klausenburg', 23.6, 46.77], ['Temeswar', 21.23, 45.75], ['Innsbruck', 11.4, 47.26], ['Graz', 15.44, 47.07], ['Linz', 14.29, 48.31], ['Fiume', 14.44, 45.33], ['Debrezin', 21.63, 47.53]), ...elites(['Karpaten-Clans', 24.8, 47.6], ['Dinarische Clans', 17.5, 44.0])], 20, { area: 'austria-hungary-1914', terrain: { type: 'osm' } }),
  preset('GermanReich', 'Deutsches Reich (1942, mit besetzten Gebieten)', [-9.617, 41.742, 46.217, 71.665], [2.5, 9], 1024, [...nations(['Berlin', 13.4, 52.52], ['Wien', 16.37, 48.21], ['Prag', 14.42, 50.09], ['München', 11.58, 48.14], ['Hamburg', 9.99, 53.55], ['Köln', 6.96, 50.94], ['Königsberg', 20.5, 54.71], ['Breslau', 17.03, 51.11], ['Danzig', 18.65, 54.35], ['Posen', 16.93, 52.41], ['Warschau', 21.01, 52.23], ['Krakau', 19.94, 50.06], ['Lemberg', 24.03, 49.84], ['Straßburg', 7.75, 48.58], ['Luxemburg', 6.13, 49.61], ['Dresden', 13.74, 51.05], ['Stettin', 14.55, 53.43], ['Graz', 15.44, 47.07], ['Nürnberg', 11.08, 49.45], ['Hannover', 9.73, 52.37], ['Frankfurt', 8.68, 50.11], ['Memel', 21.13, 55.71], ['Amsterdam', 4.9, 52.37], ['Brüssel', 4.35, 50.85], ['Paris', 2.35, 48.86], ['Bordeaux', -0.58, 44.84], ['Lyon', 4.84, 45.76], ['Kopenhagen', 12.56, 55.645], ['Oslo', 10.75, 59.91], ['Bergen', 5.32, 60.39], ['Trondheim', 10.4, 63.43], ['Riga', 24.11, 56.95], ['Kaunas', 23.9, 54.9], ['Tallinn', 24.75, 59.44], ['Minsk', 27.56, 53.9], ['Kiew', 30.52, 50.45], ['Charkow', 36.23, 49.99], ['Dnipro', 35.05, 48.46], ['Rostow', 39.72, 47.23], ['Krasnodar', 38.98, 45.04], ['Smolensk', 32.05, 54.78], ['Belgrad', 20.46, 44.8]), ...elites(['Alpen-Clans', 10.5, 46.9], ['Masuren-Clans', 21.5, 53.8], )], 25, { area: 'german-reich-1942', terrain: { type: 'osm' } }),
  preset('OttomanEmpire', 'Osmanisches Reich (1683)', [-2.72, 17.62, 49.06, 51.09], [2.5, 9], 1024, [...nations(['Konstantinopel', 28.98, 41.01], ['Edirne', 26.56, 41.68], ['Bursa', 29.06, 40.19], ['Smyrna', 27.14, 38.42], ['Angora', 32.86, 39.93], ['Trapezunt', 39.5, 40.85], ['Erzurum', 41.27, 39.9], ['Damaskus', 36.29, 33.51], ['Aleppo', 37.16, 36.2], ['Bagdad', 44.37, 33.31], ['Basra', 47.78, 30.51], ['Mossul', 43.13, 36.34], ['Jerusalem', 35.21, 31.77], ['Kairo', 31.24, 30.04], ['Alexandria', 29.92, 31.2], ['Tripolis', 13.4, 32.7], ['Tunis', 10.18, 36.81], ['Algier', 3.06, 36.75], ['Mekka', 39.83, 21.42], ['Medina', 39.61, 24.47], ['Belgrad', 20.46, 44.8], ['Sofia', 23.32, 42.7], ['Saloniki', 22.94, 40.64], ['Athen', 23.73, 37.98], ['Buda', 19.04, 47.5], ['Temeswar', 21.23, 45.75], ['Bukarest', 26.1, 44.43], ['Jassy', 27.59, 47.16], ['Kaffa', 35.38, 45.03], ['Kamenez', 26.58, 48.68]), ...elites(['Kurdische Stämme', 43.5, 37.5], ['Beduinen', 37.6, 28.3], ['Albanische Clans', 20.0, 41.0], ['Berber', 0.5, 34.5])], 40, { area: 'ottoman-1683', terrain: { type: 'osm', ancient: true } }),
  preset('JapaneseEmpire', 'Japanisches Kaiserreich (1942)', [91.68, -11.42, 166.65, 54.92], [2.5, 9], 1024, [...nations(['Tokio', 139.69, 35.69], ['Osaka', 135.5, 34.69], ['Sapporo', 141.35, 43.06], ['Fukuoka', 130.4, 33.59], ['Seoul', 126.98, 37.57], ['Pjöngjang', 125.75, 39.02], ['Taipeh', 121.56, 25.03], ['Changchun', 125.32, 43.88], ['Shenyang', 123.43, 41.8], ['Peking', 116.4, 39.9], ['Shanghai', 121.47, 31.23], ['Nanjing', 118.8, 32.06], ['Kanton', 113.26, 23.13], ['Hongkong', 114.15, 22.4], ['Hanoi', 105.83, 21.03], ['Saigon', 106.7, 10.78], ['Rangun', 96.15, 16.87], ['Singapur', 103.82, 1.35], ['Kuala Lumpur', 101.69, 3.14], ['Batavia', 106.85, -6.21], ['Manila', 120.98, 14.6], ['Rabaul', 152.17, -4.2], ['Juschno-Sachalinsk', 142.73, 46.96]), ...elites(['Borneo-Dschungelbund', 114, 1], ['Hochland-Stämme', 144.5, -4.5], ['Mandschurische Clans', 127.5, 46.5])], 45, { area: 'japan-1942', terrain: { type: 'osm' } }),
  preset('Qing', 'Qing-Dynastie (um 1820)', [73.1, 17.67, 139.53, 57.54], [2.5, 9], 1024, [...nations(['Peking', 116.4, 39.9], ['Nanjing', 118.8, 32.06], ['Suzhou', 120.62, 31.3], ['Hangzhou', 120.16, 30.27], ['Kanton', 113.26, 23.13], ['Xi\'an', 108.94, 34.34], ['Chengdu', 104.07, 30.57], ['Wuchang', 114.31, 30.59], ['Lhasa', 91.13, 29.65], ['Kaschgar', 75.99, 39.47], ['Urga', 106.92, 47.92], ['Kobdo', 91.64, 48.0], ['Mukden', 123.43, 41.8], ['Tainan', 120.2, 23.0], ['Kunming', 102.71, 25.04], ['Lanzhou', 103.83, 36.06], ['Ili', 81.3, 43.9], ['Jinan', 117.0, 36.65], ['Fuzhou', 119.3, 26.07], ['Changsha', 112.94, 28.23]), ...elites(['Mongolische Banner', 112.0, 43.5], ['Miao-Stämme', 108.5, 26.5], ['Ewenken', 122.0, 51.0], ['Kasachische Horde', 80.0, 44.8])], 40, { area: 'qing-1820', terrain: { type: 'osm', ancient: true } }),
  preset('MongolEmpire', 'Mongolisches Reich (1279)', [21.633, 17.669, 145.257, 64.5], [2.5, 9], 1024, [...nations(['Khanbaliq', 116.4, 39.9], ['Karakorum', 102.84, 47.2], ['Shangdu', 116.0, 42.35], ['Sarai', 46.0, 48.7], ['Täbris', 46.29, 38.08], ['Bagdad', 44.37, 33.31], ['Samarkand', 66.96, 39.65], ['Buchara', 64.42, 39.77], ['Almaliq', 80.9, 44.2], ['Kiew', 30.52, 50.45], ['Moskau', 37.62, 55.75], ['Nowgorod', 31.27, 58.52], ['Kaesong', 126.55, 37.97], ['Hangzhou', 120.16, 30.27], ['Kaifeng', 114.35, 34.8], ['Chengdu', 104.07, 30.57], ['Herat', 62.2, 34.34], ['Urgentsch', 60.64, 41.55], ['Tiflis', 44.79, 41.72], ['Konya', 32.48, 37.87], ['Wladimir', 40.41, 56.13], ['Twer', 35.9, 56.86], ['Rjasan', 39.74, 54.63], ['Bolgar', 49.05, 54.97], ['Sibir', 68.26, 58.2], ['Peschawar', 71.58, 34.01]), ...elites(['Kiptschaken', 60.0, 48.0], ['Jenissei-Kirgisen', 91.5, 53.5], ['Tanguten', 104.0, 38.0], ['Baikal-Clans', 107, 52])], 50, { area: 'mongol-1279', terrain: { type: 'osm', ancient: true } }),
  preset('Caucasus', 'Kaukasus', [36.277, 38.096, 50.688, 47.162], [4, 10], 768, [...nations(['Tiflis', 44.79, 41.72], ['Jerewan', 44.51, 40.18], ['Baku', 49.87, 40.41], ['Batumi', 41.65, 41.63], ['Kutaissi', 42.7, 42.25], ['Gandscha', 46.36, 40.68], ['Nachitschewan', 45.41, 39.2], ['Krasnodar', 38.98, 45.04], ['Stawropol', 41.97, 45.04], ['Sotschi', 39.85, 43.7], ['Machatschkala', 47.3, 43], ['Grosny', 45.69, 43.32], ['Wladikawkas', 44.67, 43.03], ['Naltschik', 43.62, 43.5]), ...elites(['Swanetien-Clans', 42.73, 43.05], ['Dagestan-Hochland-Clans', 46.5, 42.4])], 20, { area: 'caucasus', terrain: { type: 'osm', mountainElevation: 1500 } }),
);
PRESETS.push(
  preset('NileRegion', 'Nil-Region', [21.5, -5, 48.2, 32], [3, 9], 768, [...nations(['Kairo', 31.24, 30.04], ['Alexandria', 29.92, 31.2], ['Assuan', 32.9, 24.09], ['Luxor', 32.64, 25.7], ['Sinai', 33.8, 29.5], ['Khartum', 32.56, 15.5], ['Port Sudan', 37.22, 19.62], ['Kassala', 36.4, 15.45], ['Dongola', 30.48, 19.17], ['El Fasher', 25.35, 13.63], ['Juba', 31.58, 4.85], ['Malakal', 31.65, 9.53], ['Wau', 28.0, 7.7], ['Addis Abeba', 38.75, 9.03], ['Gonder', 37.47, 12.6], ['Mekele', 39.47, 13.5], ['Dire Dawa', 41.87, 9.6], ['Jimma', 36.83, 7.67], ['Asmara', 38.93, 15.33], ['Kampala', 32.58, 0.35], ['Gulu', 32.3, 2.77], ['Kigali', 30.06, -1.95], ['Bujumbura', 29.36, -3.38]), ...elites(['Nubier', 31.35, 21.8], ['Darfur-Clans', 24.9, 12.9], ['Sudd-Marschstämme', 30.6, 7.6], ['Afar-Clans', 40.5, 12.0])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
  preset('SouthernAfrica', 'Südliches Afrika', [11.5, -35.2, 41, -10.3], [3.5, 9], 768, [...nations(['Gauteng', 28.05, -26.2], ['Westkap', 18.42, -33.92], ['KwaZulu-Natal', 30.38, -29.6], ['Ostkap', 28.78, -31.59], ['Freistaat', 26.2, -29.12], ['Limpopo', 29.45, -23.9], ['Mpumalanga', 30.97, -25.47], ['Nordkap', 24.76, -28.74], ['Nordwest', 25.64, -25.85], ['Lesotho', 27.48, -29.31], ['Eswatini', 31.13, -26.32], ['Windhoek', 17.08, -22.56], ['Ovamboland', 15.7, -17.8], ['Gaborone', 25.92, -24.65], ['Maun', 23.42, -19.99], ['Harare', 31.05, -17.83], ['Bulawayo', 28.58, -20.15], ['Maputo', 32.57, -25.97], ['Sofala', 34.1, -18.7], ['Tete', 33.58, -16.16], ['Nampula', 39.27, -15.12]), ...elites(['Kalahari-Clans', 21.5, -23.5], ['Drakensberg-Clans', 29.2, -29.3], ['Namib-Clans', 15.5, -24.5], ['Karoo-Clans', 22.5, -32.2])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
  preset('CentralAmerica', 'Mittelamerika & Karibik', [-117.6, 7, -64.5, 33], [2.5, 9], 1024, [...nations(['Mexiko-Stadt', -99.13, 19.43], ['Jalisco', -103.35, 20.67], ['Nuevo León', -100.32, 25.67], ['Yucatán', -89.62, 20.97], ['Baja California', -115.5, 31.0], ['Veracruz', -96.92, 19.53], ['Oaxaca', -96.73, 17.07], ['Chiapas', -93.12, 16.75], ['Chihuahua', -106.09, 28.63], ['Sonora', -110.96, 29.07], ['Puebla', -98.2, 19.04], ['Sinaloa', -107.39, 24.81], ['Quintana Roo', -88.05, 19.58], ['Guatemala-Stadt', -90.51, 14.63], ['Belmopan', -88.77, 17.25], ['Tegucigalpa', -87.2, 14.07], ['San Salvador', -89.19, 13.69], ['Managua', -86.25, 12.13], ['San José', -84.08, 9.93], ['Panama', -79.5, 9.0], ['Havanna', -82.3, 23.0], ['Camagüey', -77.92, 21.38], ['Kingston', -77.5, 18.04], ['Port-au-Prince', -72.33, 18.54], ['Santiago', -70.7, 19.45], ['Nassau', -77.35, 25.05], ['Puerto Rico', -66.04, 18.23]), ...elites(['Sierra-Madre-Clans', -106.0, 26.5], ['Maya-Dschungelbund', -89.8, 17.0], ['Mosquitia-Clans', -84.5, 15.2], ['Darién-Clans', -78.0, 8.1])], 30, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
  preset('WestAfrica', 'Westafrika', [-17.8, 4, 16.3, 27.5], [3, 9], 768, [...nations(['Thiès', -16.93, 14.79], ['Banjul', -16.65, 13.27], ['Bissau', -15.6, 11.86], ['Kindia', -12.86, 10.06], ['Bo', -11.74, 7.96], ['Gbarnga', -9.47, 7.0], ['Yamoussoukro', -5.28, 6.82], ['Bamako', -8.0, 12.64], ['Timbuktu', -3.0, 16.77], ['Ouagadougou', -1.52, 12.37], ['Kumasi', -1.62, 6.69], ['Atakpamé', 1.13, 7.53], ['Abomey', 1.99, 7.18], ['Niamey', 2.11, 13.51], ['Agadez', 7.99, 16.97], ['Abuja', 7.49, 9.06], ['Lagos', 3.35, 6.55], ['Kano', 8.52, 12.0], ['Enugu', 7.5, 6.45], ['Nouakchott', -15.98, 18.09], ['Atar', -13.05, 20.52]), ...elites(['Tuareg-Clans', 8.5, 18.0], ['Dogon-Clans', -3.3, 14.3], ['Fouta-Djallon-Clans', -12.29, 11.32])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1000 } }),
  preset('CentralAsia', 'Zentralasien', [46.3, 35, 87.5, 55.6], [2.5, 9], 1024, [...nations(['Samarkand', 66.96, 39.65], ['Buchara', 64.42, 39.77], ['Chiwa', 60.36, 41.38], ['Taschkent', 69.24, 41.3], ['Almaty', 76.89, 43.24], ['Astana', 71.43, 51.17], ['Bischkek', 74.59, 42.87], ['Duschanbe', 68.79, 38.56], ['Aşgabat', 58.38, 37.95], ['Nukus', 59.6, 42.46], ['Aqtöbe', 57.17, 50.28], ['Qaraghandy', 73.1, 49.8], ['Shymkent', 69.6, 42.3], ['Oral', 51.37, 51.23], ['Semei', 80.25, 50.41], ['Türkmenabat', 63.58, 39.07], ['Merw', 62.19, 37.66], ['Osch', 72.8, 40.53], ['Chudschand', 69.62, 40.28], ['Fergana', 71.78, 40.38], ['Termez', 67.28, 37.22], ['Qyzylorda', 65.5, 44.85]), ...elites(['Pamir-Clans', 72.5, 38.5], ['Tian-Shan-Clans', 78.0, 41.8], ['Karakum-Nomaden', 59.5, 39.5], ['Kasachische Steppenhorde', 67.0, 48.0])], 30, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1500 } }),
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

/**
 * Catalogue spawns that fall outside the member land of a country map: dropped where the place belongs to a
 * non-member country, otherwise moved onto member land near the intended place (checked by the spawn test).
 */
const SPAWN_FIXES: Record<string, { drop?: string[]; move?: Record<string, [number, number]> }> = {
  NorthAmerica: { drop: ['Venezuela'], move: { Grönland: [-51.59, 64.18], Québec: [-71.21, 46.91] } },
  SouthAmerica: { drop: ['Nicaragua', 'Panama'] },
  Balkans: { drop: ['Österreich', 'Slowakei'], move: { Türkei: [28.96, 41.11] } },
  USA: { drop: ['Kanada', 'Mexiko'] },
  China: { drop: ['Mongolei', 'Korea', 'Indien', 'Vietnam', 'Kasachstan', 'Myanmar'], move: { Fujian: [119.33, 26.11], 'Gobi-Horde': [102.0, 40.8] } },
  Russia: { drop: ['Ukraine', 'Kasachstan', 'Mongolei', 'Finnland', 'Japan'], move: { Tschukotka: [177.63, 64.81] } },
  Australia: { drop: ['Westpapua'], move: { Nordterritorium: [130.94, -12.46], Tasmanien: [147.43, -42.86] } },
  Africa: { drop: ['Griechenland', 'Iran', 'Saudi-Arabien', 'Irak', 'Israel', 'Syrien', 'Jordanien', 'Libanon', 'Kuwait', 'Oman', 'Jemen', 'Vereinigte Arabische Emirate', 'Katar', 'Turkmenistan', 'Arabische Wüstenclans'], move: { Gabun: [9.5, 0.4] } },
  MiddleEast: { drop: ['Turkmenistan', 'Sudan', 'Eritrea'], move: { Libanon: [35.6, 33.89], 'Kaukasus-Clans': [43.92, 42.52] } },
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
