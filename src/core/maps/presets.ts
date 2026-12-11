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

const WORLD: BBox = [-180, -58, 180, 78];
// The southern edge stops short of Rabat: a capital on the map's last row has no room to spawn.
const EUROPE: BBox = [-25, 34.5, 45, 71.5];
const ASIA: BBox = [25, -11, 150, 78];
const AMERICAS: BBox = [-170, -57, -30, 75];
const NORTH_AMERICA: BBox = [-170, 7, -50, 75];
const SOUTH_AMERICA: BBox = [-83, -57, -33, 13.5];
const BALKANS: BBox = [13, 34.5, 30, 48.5];

export const PRESETS: MapPackDefinition[] = [
  preset('World', 'Welt', WORLD, [0, 6], 1024, catalogue(WORLD, 1), 70),
  preset('Europe', 'Europa', EUROPE, [2, 8], 768, catalogue(EUROPE, 2), 45),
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
  preset('SouthAmerica', 'Südamerika', SOUTH_AMERICA, [2, 8], 512, catalogue(SOUTH_AMERICA, 2), 45),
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
    [-125.5, 24, -66, 50],
    [3, 9],
    768,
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
      ...elites(['Outback-Clans', 128, -25], ['Kap-York-Clans', 143, -14], ['Hochland-Stämme', 144.5, -5.8]),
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
const IBERIA: BBox = [-10, 35.5, 4.5, 44];
const ITALY: BBox = [6.5, 36.4, 19, 47.2];
const CENTRAL_EUROPE: BBox = [2.5, 45, 24.5, 55.5];
const SOUTH_ASIA: BBox = [60, 5, 98, 38];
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
  preset('Iberia', 'Iberische Halbinsel', IBERIA, [4.5, 10], 512, [...nations(['Spanien', -3.7, 40.42], ['Portugal', -9.14, 38.72], ['Katalonien', 2.17, 41.39], ['Andalusien', -5.98, 37.39], ['Galicien', -8.54, 42.88], ['Baskenland', -2.93, 43.26], ['Valencia', -0.38, 39.47], ['Porto', -8.61, 41.15]), ...elites(['Pyrenäen-Clans', 0.5, 42.6])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1200 } }),
  preset('Italy', 'Italien', ITALY, [4.5, 10], 512, [...nations(['Italien', 12.5, 41.9], ['Lombardei', 9.19, 45.46], ['Venetien', 12.33, 45.44], ['Piemont', 7.69, 45.07], ['Toskana', 11.26, 43.77], ['Neapel', 14.27, 40.85], ['Sizilien', 13.36, 38.12], ['Sardinien', 9.11, 39.22]), ...elites(['Apennin-Clans', 13.5, 42.5], ['Alpen-Clans', 10.5, 46.4])], 25, { terrain: { type: 'osm', zoom: 7, mountainElevation: 1200 } }),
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
const VIENNA: BBox = [16.15, 48.08, 16.6, 48.34];
const NEW_YORK: BBox = [-74.27, 40.48, -73.68, 40.93];

PRESETS.push(
  preset('Switzerland', 'Schweiz', SWITZERLAND, [4.5, 10], 512, [...nations(['Zürich', 8.54, 47.37], ['Bern', 7.45, 46.95], ['Luzern', 8.31, 47.05], ['Basel', 7.59, 47.56], ['Genf', 6.14, 46.2], ['Waadt', 6.63, 46.52], ['Wallis', 7.36, 46.23], ['Tessin', 9.02, 46.19], ['Graubünden', 9.53, 46.85], ['St. Gallen', 9.38, 47.42], ['Aargau', 8.05, 47.39], ['Freiburg', 7.16, 46.81], ['Neuenburg', 6.93, 46.99], ['Uri', 8.64, 46.88], ['Schwyz', 8.65, 47.02], ['Thurgau', 8.9, 47.56]), ...elites(['Gotthard-Clans', 8.57, 46.56], ['Jura-Clans', 7.1, 47.2])], 15, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1600 } }),
  preset('Austria', 'Österreich', AUSTRIA, [4.5, 10], 512, [...nations(['Wien', 16.37, 48.21], ['Niederösterreich', 15.63, 48.2], ['Oberösterreich', 14.29, 48.31], ['Salzburg', 13.04, 47.8], ['Tirol', 11.39, 47.27], ['Vorarlberg', 9.75, 47.5], ['Kärnten', 14.31, 46.62], ['Steiermark', 15.44, 47.07], ['Burgenland', 16.52, 47.85], ['Osttirol', 12.77, 46.83], ['Waldviertel', 15.17, 48.61]), ...elites(['Hohe-Tauern-Clans', 12.7, 47.1], ['Ötztaler Clans', 11.0, 46.97])], 15, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1500 } }),
  preset('Germany', 'Deutschland', GERMANY, [4.5, 10], 640, [...nations(['Berlin', 13.4, 52.52], ['Hamburg', 9.99, 53.55], ['Bayern', 11.58, 48.14], ['Baden-Württemberg', 9.18, 48.78], ['Nordrhein-Westfalen', 6.77, 51.23], ['Hessen', 8.24, 50.08], ['Niedersachsen', 9.73, 52.37], ['Sachsen', 13.74, 51.05], ['Thüringen', 11.03, 50.98], ['Sachsen-Anhalt', 11.63, 52.13], ['Brandenburg', 13.06, 52.4], ['Mecklenburg-Vorpommern', 11.41, 53.63], ['Schleswig-Holstein', 10.14, 54.32], ['Rheinland-Pfalz', 8.2, 49.98], ['Saarland', 6.99, 49.24], ['Bremen', 8.8, 53.08]), ...elites(['Schwarzwald-Clans', 8.2, 48.0], ['Harz-Clans', 10.6, 51.75])], 20, { terrain: { type: 'osm', zoom: 8, mountainElevation: 800 } }),
  preset('France', 'Frankreich', FRANCE, [4.5, 10], 640, [...nations(['Île-de-France', 2.35, 48.86], ['Lyon', 4.84, 45.76], ['Provence', 5.37, 43.3], ['Okzitanien', 1.44, 43.6], ['Aquitanien', -0.58, 44.84], ['Pays de la Loire', -1.55, 47.22], ['Bretagne', -1.68, 48.11], ['Hauts-de-France', 3.06, 50.63], ['Elsass', 7.75, 48.58], ['Burgund', 5.04, 47.32], ['Normandie', 1.1, 49.44], ['Centre', 1.91, 47.9], ['Korsika', 8.95, 42.1], ['Nizza', 7.27, 43.7]), ...elites(['Pyrenäen-Clans', 0.4, 42.8], ['Alpen-Clans', 6.6, 45.3], ['Zentralmassiv-Clans', 2.9, 45.3])], 20, { terrain: { type: 'osm', zoom: 8, mountainElevation: 1000 } }),
  preset('SovietUnion', 'Sowjetunion (1945–1991)', SOVIET, [1.5, 8], 1024, [...nations(['Moskau', 37.62, 55.75], ['Kiew', 30.52, 50.45], ['Minsk', 27.56, 53.9], ['Tallinn', 24.75, 59.44], ['Riga', 24.11, 56.95], ['Vilnius', 25.28, 54.69], ['Kischinjow', 28.86, 47.01], ['Tiflis', 44.79, 41.72], ['Jerewan', 44.51, 40.18], ['Baku', 49.87, 40.41], ['Alma-Ata', 76.89, 43.24], ['Taschkent', 69.24, 41.3], ['Aschgabat', 58.38, 37.95], ['Frunse', 74.59, 42.87], ['Duschanbe', 68.79, 38.56], ['Leningrad', 30.31, 59.94], ['Stalingrad', 44.52, 48.71], ['Kasan', 49.11, 55.8], ['Swerdlowsk', 60.6, 56.84], ['Nowosibirsk', 82.92, 55.03], ['Irkutsk', 104.28, 52.29], ['Jakutsk', 129.73, 62.03], ['Wladiwostok', 131.89, 43.12], ['Magadan', 150.8, 59.56], ['Murmansk', 33.08, 68.97], ['Archangelsk', 40.54, 64.54], ['Kamtschatka', 158.65, 53.02]), ...elites(['Sibirische Horde', 100, 64], ['Ural-Horde', 59, 61.5], ['Pamir-Clans', 72.5, 38.5], ['Kaukasus-Clans', 43, 43.1])], 60),
  preset('BritishEmpire', 'Britisches Weltreich (1920)', WORLD, [0, 6], 1024, [...nations(['London', -0.13, 51.51], ['Dublin', -6.26, 53.35], ['Ottawa', -75.7, 45.42], ['Kanada-West', -123.12, 49.28], ['Sydney', 151.21, -33.87], ['Perth', 115.86, -31.95], ['Wellington', 174.78, -41.29], ['Kapstadt', 18.42, -33.92], ['Johannesburg', 28.05, -26.2], ['Delhi', 77.21, 28.61], ['Kalkutta', 88.36, 22.57], ['Bombay', 72.88, 19.08], ['Karatschi', 67.01, 24.86], ['Rangun', 96.15, 16.87], ['Colombo', 79.86, 6.93], ['Kairo', 31.24, 30.04], ['Khartum', 32.56, 15.5], ['Nairobi', 36.82, -1.29], ['Lagos', 3.39, 6.52], ['Bagdad', 44.37, 33.31], ['Singapur', 103.82, 1.35], ['Hongkong', 114.15, 22.4], ['Salisbury', 31.05, -17.83]), ...elites(['Outback-Clans', 128, -25], ['Kalahari-Clans', 22, -23], ['Himalaya-Clans', 77.5, 32])], 50),
  preset('RomanEmpire', 'Römisches Reich (117 n. Chr.)', ROME, [2.5, 9], 768, [...nations(['Roma', 12.5, 41.9], ['Byzantium', 28.6, 41.1], ['Alexandria', 29.92, 31.2], ['Antiochia', 36.16, 36.2], ['Carthago', 10.15, 36.8], ['Londinium', -0.1, 51.51], ['Lugdunum', 4.83, 45.76], ['Tarraco', 1.25, 41.12], ['Corduba', -4.78, 37.88], ['Athenae', 23.73, 37.98], ['Ephesus', 27.34, 37.94], ['Aelia Capitolina', 35.21, 31.77], ['Augusta Treverorum', 6.64, 49.76], ['Mediolanum', 9.19, 45.46], ['Sirmium', 19.61, 44.97], ['Sarmizegetusa', 22.78, 45.52], ['Caesarea', 2.19, 36.61], ['Petra', 35.44, 30.33], ['Thessalonica', 22.94, 40.64], ['Colonia Agrippina', 6.96, 50.94], ['Burdigala', -0.58, 44.84]), ...elites(['Asturer', -6, 43.1], ['Isaurier', 32.5, 37.2], ['Mauren', -5.5, 34.2], ['Daker', 24.5, 46])], 30, { area: 'rome-117', terrain: { type: 'osm', ancient: true } }),
  preset('Vienna', 'Wien', VIENNA, [10, 16], 512, [...nations(['Innere Stadt', 16.373, 48.208], ['Leopoldstadt', 16.415, 48.222], ['Landstraße', 16.4, 48.197], ['Favoriten', 16.38, 48.16], ['Simmering', 16.44, 48.17], ['Meidling', 16.33, 48.175], ['Hietzing', 16.29, 48.185], ['Penzing', 16.27, 48.2], ['Ottakring', 16.3, 48.215], ['Döbling', 16.35, 48.26], ['Brigittenau', 16.375, 48.24], ['Floridsdorf', 16.4, 48.28], ['Donaustadt', 16.49, 48.23], ['Liesing', 16.29, 48.13], ['Schwechat', 16.48, 48.14], ['Klosterneuburg', 16.32, 48.31], ['Mödling', 16.29, 48.09]), ...elites(['Wienerwald-Clans', 16.23, 48.24], ['Lobau-Bande', 16.55, 48.18])], 12, { terrain: { type: 'osm', mountainElevation: 450 } }),
  preset('NewYork', 'New York', NEW_YORK, [10, 16], 512, [...nations(['Manhattan', -73.985, 40.758], ['Harlem', -73.945, 40.81], ['Brooklyn', -73.95, 40.65], ['Coney Island', -73.98, 40.575], ['Queens', -73.83, 40.73], ['Flushing', -73.83, 40.76], ['Bronx', -73.88, 40.85], ['Staten Island', -74.15, 40.58], ['Jersey City', -74.07, 40.72], ['Newark', -74.17, 40.735], ['Bayonne', -74.12, 40.67], ['Elizabeth', -74.21, 40.66], ['Yonkers', -73.9, 40.9], ['Long Island', -73.69, 40.72]), ...elites(['Meadowlands-Clans', -74.08, 40.79], ['Rockaway-Clans', -73.82, 40.58])], 10, { terrain: { type: 'osm', mountainElevation: 100 } }),
);
Object.assign(COUNTRIES, {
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
