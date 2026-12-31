// Builds src/assets/places.json: the names the province game gives its provinces (towns) and big regions (countries,
// cantons, states). Loaded only by that game.
// Usage: node scripts/build-places.mjs <cities5000.txt> <ne_admin1.geojson>
// Data: GeoNames cities5000 (CC BY 4.0), https://download.geonames.org/export/dump/cities5000.zip
//       Natural Earth 10m admin-1 (public domain),
//       https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
import fs from 'node:fs';

/** One town per country and square of this many degrees, the largest: enough for provinces about 30 km across. */
const TOWN_GRID = 0.4;
/** Big units get a point per square of this many degrees, small ones only their centre. */
const UNIT_GRID = 2;

const [townFile, unitFile] = process.argv.slice(2);
if (!townFile || !unitFile) throw new Error('usage: node scripts/build-places.mjs <cities5000.txt> <ne_admin1.geojson>');

/** Towns with a common German name, by country and GeoNames name. */
// prettier-ignore
const GERMAN = {
  CH: { 'Genève': 'Genf', Geneva: 'Genf', 'Neuchâtel': 'Neuenburg', 'Martigny-Ville': 'Martigny', 'Delémont': 'Delsberg', Sierre: 'Siders', Fribourg: 'Freiburg', 'Biel/Bienne': 'Biel', Porrentruy: 'Pruntrut', 'Sankt Gallen': 'St. Gallen' },
  DE: { Munich: 'München', Nuremberg: 'Nürnberg', 'Frankfurt am Main': 'Frankfurt', 'Halle (Saale)': 'Halle' },
  IT: { Roma: 'Rom', Rome: 'Rom', Milano: 'Mailand', Milan: 'Mailand', Torino: 'Turin', Napoli: 'Neapel', Naples: 'Neapel', Venezia: 'Venedig', Venice: 'Venedig', Firenze: 'Florenz', Florence: 'Florenz', Genova: 'Genua', Genoa: 'Genua', Padova: 'Padua', Trento: 'Trient', Bolzano: 'Bozen', Trieste: 'Triest', Siracusa: 'Syrakus', Syracuse: 'Syrakus' },
  FR: { Strasbourg: 'Straßburg', Nice: 'Nizza', Mulhouse: 'Mülhausen', Dunkerque: 'Dünkirchen', Dunkirk: 'Dünkirchen' },
  BE: { Brussels: 'Brüssel', 'Liège': 'Lüttich', Antwerpen: 'Antwerpen', Brugge: 'Brügge', Gent: 'Gent', Namur: 'Namur' },
  NL: { 'The Hague': 'Den Haag', Nijmegen: 'Nimwegen' },
  PL: { Warsaw: 'Warschau', 'Kraków': 'Krakau', 'Wrocław': 'Breslau', 'Gdańsk': 'Danzig', 'Poznań': 'Posen', Szczecin: 'Stettin', 'Łódź': 'Lodz' },
  CZ: { Prague: 'Prag', Brno: 'Brünn', 'Plzeň': 'Pilsen', Pilsen: 'Pilsen', Olomouc: 'Olmütz' },
  AT: { Vienna: 'Wien' },
  RO: { Bucharest: 'Bukarest', 'Iaşi': 'Iași', 'Timişoara': 'Temeswar', 'Timișoara': 'Temeswar', 'Cluj-Napoca': 'Cluj' },
  RS: { Belgrade: 'Belgrad' }, BG: { Sofia: 'Sofia', Plovdiv: 'Plowdiw', Varna: 'Warna' }, GR: { Athens: 'Athen', 'Thessaloníki': 'Thessaloniki', 'Pátra': 'Patras', 'Irákleion': 'Heraklion' },
  TR: { 'İzmir': 'Izmir' }, DK: { Copenhagen: 'Kopenhagen' }, PT: { Lisbon: 'Lissabon', Porto: 'Porto' }, ES: { Seville: 'Sevilla', Sevilla: 'Sevilla', Zaragoza: 'Saragossa' },
  RU: { Moscow: 'Moskau', 'Saint Petersburg': 'Sankt Petersburg', 'Rostov-on-Don': 'Rostow' },
  UA: { Kyiv: 'Kiew', Lviv: 'Lemberg', Odesa: 'Odessa', Chernivtsi: 'Czernowitz', Lutsk: 'Luzk', Donetsk: 'Donezk' }, LU: { Luxembourg: 'Luxemburg' }, GE: { Tbilisi: 'Tiflis' },
  EG: { Cairo: 'Kairo', Suez: 'Sues' }, SY: { Damascus: 'Damaskus' }, IL: { 'Tel Aviv': 'Tel Aviv' }, IQ: { Baghdad: 'Bagdad', Mosul: 'Mossul', Basrah: 'Basra' }, IR: { Tehran: 'Teheran', Shiraz: 'Schiras', Mashhad: 'Maschhad', Tabriz: 'Täbris', Kermanshah: 'Kermanschah' }, DZ: { Algiers: 'Algier' }, LY: { Tripoli: 'Tripolis', Benghazi: 'Bengasi' },
  CN: { Beijing: 'Peking', 'Nanjing': 'Nanking' }, JP: { Tokyo: 'Tokio' }, IN: { Kolkata: 'Kalkutta' }, SG: { Singapore: 'Singapur' }, MN: { Ulaanbaatar: 'Ulan Bator' }, NP: { Kathmandu: 'Kathmandu' },
  US: { 'New York City': 'New York' }, SE: { Gothenburg: 'Göteborg' }, VN: { 'Ho Chi Minh City': 'Ho-Chi-Minh-Stadt' }, SA: { Riyadh: 'Riad', Jeddah: 'Dschidda', Makkah: 'Mekka', Madinah: 'Medina' }, KP: { Pyongyang: 'Pjöngjang' }, SD: { Khartoum: 'Khartum' },
  SO: { Mogadishu: 'Mogadischu' }, MM: { Yangon: 'Rangun' }, AM: { Yerevan: 'Jerewan' }, MA: { Tangier: 'Tanger', Marrakesh: 'Marrakesch' }, MD: { Chisinau: 'Chișinău' }, OM: { Muscat: 'Maskat' }, GT: { 'Guatemala City': 'Guatemala-Stadt' },
  HK: { 'Hong Kong': 'Hongkong' }, TW: { Taipei: 'Taipeh' }, TZ: { Zanzibar: 'Sansibar' }, DJ: { Djibouti: 'Dschibuti' }, PK: { Peshawar: 'Peschawar' }, CY: { Nicosia: 'Nikosia' }, KW: { 'Kuwait City': 'Kuwait-Stadt' }, PA: { 'Panama City': 'Panama-Stadt', 'Panamá': 'Panama-Stadt' }, YE: { 'Al Ḩudaydah': 'Hodeida' },
  CU: { Havana: 'Havanna' }, MX: { 'Mexico City': 'Mexiko-Stadt' }, ZA: { 'Cape Town': 'Kapstadt' }, ET: { 'Addis Ababa': 'Addis Abeba' },
};

/** Written in Cyrillic at home: GeoNames spells them the English way, German has its own. */
const CYRILLIC = ['RU', 'UA', 'BY', 'BG', 'KZ', 'KG', 'UZ', 'TM', 'TJ'];
const SOUNDS = { shch: 'schtsch', zh: 'sch', kh: 'ch', ch: 'tsch', sh: 'sch', ts: 'z', ya: 'ja', yu: 'ju', yo: 'jo', ye: 'je', yy: 'y', v: 'w', z: 's' };
const cased = (from, to) => (from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to);
const spell = (full, iso) => {
  const name = full.replace(/ \((?!Oder).*\)$/, '');
  if (GERMAN[iso]?.[name]) return GERMAN[iso][name];
  if (CYRILLIC.includes(iso)) return name.replace(/['’ʼ]/g, '').replace(/-on-.*$/, '').replace(/iy\b/g, 'i').replace(/sky\b/g, 'ski').replace(/shch|zh|kh|ch|sh|(?<![uao])ts|ts(?!k)|y[aeouy]|v|z/gi, (m) => cased(m, SOUNDS[m.toLowerCase()]));
  if (['DE', 'AT', 'CH'].includes(iso)) return name.replace(/^Sankt /, 'St. ').replace(/ (am|an der|im|in|bei|ob) .*$/, '');
  // Marks of the scientific romanization that no map in German prints.
  return ['LV', 'LT', 'NZ'].includes(iso) ? name : name.normalize('NFD').replace(/\u0304/g, '').replace(/([DHSTZdhstz])\u0327/g, iso === 'TR' || iso === 'RO' ? '$&' : '$1').normalize('NFC').replace(/-(si|shi)$/, '');
};

/** Stations that would name half of Antarctica on the world map. */
const NO_TOWN = ['Port-aux-Français', 'Waitangi'];

/** Small places that everybody knows, for the map where a province is one valley: [name, longitude, latitude]. */
// prettier-ignore
const VALLEYS = [
  ['Winterthur', 8.72, 47.5], ['Bellinzona', 9.02, 46.19], ['Locarno', 8.8, 46.17], ['Delsberg', 7.34, 47.37], ['Montreux', 6.91, 46.43], ['Yverdon', 6.64, 46.78], ['Brig', 7.99, 46.32], ['Schwyz', 8.65, 47.02], ['Martigny', 7.07, 46.1], ['Olten', 7.9, 47.35],
  ['Interlaken', 7.86, 46.69], ['St. Moritz', 9.84, 46.5], ['Zermatt', 7.75, 46.02], ['Andermatt', 8.59, 46.64], ['Engelberg', 8.41, 46.82], ['Vaduz', 9.52, 47.14], ['Scuol', 10.3, 46.8], ['Ilanz', 9.2, 46.77], ['Disentis', 8.85, 46.7],
  ['Gstaad', 7.29, 46.47], ['Airolo', 8.61, 46.53], ['Splügen', 9.32, 46.55], ['Meiringen', 8.19, 46.73], ['Poschiavo', 10.06, 46.32], ['Verbier', 7.23, 46.1], ['Saas-Fee', 7.93, 46.11],
];

/**
 * Names for big regions across borders, each by a point in its middle: [name, group, continent, longitude, latitude].
 * A region holding several of a group is called after the group.
 */
// prettier-ignore
const AREAS = [
  ['Mitteleuropa', 'Mitteleuropa', 'Europa', 12, 49.5], ['Westeuropa', 'Westeuropa', 'Europa', 2, 47.5], ['Osteuropa', 'Osteuropa', 'Europa', 30, 50], ['Skandinavien', 'Nordeuropa', 'Europa', 15, 63], ['Baltikum', 'Nordeuropa', 'Europa', 25.5, 57],
  ['Balkan', 'Südosteuropa', 'Europa', 21, 43], ['Karpaten', 'Südosteuropa', 'Europa', 25, 46.5], ['Iberien', 'Südwesteuropa', 'Europa', -4, 40], ['Britische Inseln', 'Nordwesteuropa', 'Europa', -2, 53], ['Nordatlantik', 'Nordatlantik', 'Europa', -19, 65],
  ['Kleinasien', 'Vorderasien', 'Asien', 33, 39], ['Kaukasus', 'Vorderasien', 'Asien', 45, 42], ['Levante', 'Vorderasien', 'Asien', 36.5, 33], ['Zweistromland', 'Vorderasien', 'Asien', 44, 33], ['Arabien', 'Vorderasien', 'Asien', 46, 23], ['Persien', 'Vorderasien', 'Asien', 54, 32],
  ['Kasachensteppe', 'Zentralasien', 'Asien', 67, 48], ['Turkestan', 'Zentralasien', 'Asien', 62, 40], ['Hindukusch', 'Zentralasien', 'Asien', 69, 35], ['Dekkan', 'Südasien', 'Asien', 77, 17], ['Gangesebene', 'Südasien', 'Asien', 81, 26.5], ['Himalaya', 'Südasien', 'Asien', 86, 28.3],
  ['Hinterindien', 'Südostasien', 'Asien', 102, 16], ['Sundainseln', 'Südostasien', 'Asien', 113, -1], ['Philippinen', 'Südostasien', 'Asien', 125, 8], ['Nordchina', 'Ostasien', 'Asien', 114, 37], ['Südchina', 'Ostasien', 'Asien', 111, 25], ['Mandschurei', 'Ostasien', 'Asien', 126, 46], ['Mongolei', 'Ostasien', 'Asien', 103, 46.5], ['Tibet', 'Ostasien', 'Asien', 89, 32],
  ['Ural', 'Nordasien', 'Asien', 58, 57], ['Westsibirien', 'Nordasien', 'Asien', 73, 60], ['Ostsibirien', 'Nordasien', 'Asien', 112, 62], ['Ferner Osten', 'Nordasien', 'Asien', 137, 55],
  ['Maghreb', 'Nordafrika', 'Afrika', 1, 34], ['Sahara', 'Nordafrika', 'Afrika', 8, 25], ['Nilland', 'Nordafrika', 'Afrika', 31, 27], ['Sahel', 'Westafrika', 'Afrika', 0, 14.5], ['Guineaküste', 'Westafrika', 'Afrika', -3, 7], ['Senegambien', 'Westafrika', 'Afrika', -14, 14],
  ['Kongobecken', 'Zentralafrika', 'Afrika', 22, -1], ['Tschadbecken', 'Zentralafrika', 'Afrika', 16, 13], ['Horn von Afrika', 'Ostafrika', 'Afrika', 45, 7], ['Seenland', 'Ostafrika', 'Afrika', 35, -3], ['Sambesi', 'Südliches Afrika', 'Afrika', 28, -16], ['Kalahari', 'Südliches Afrika', 'Afrika', 22, -23],
  ['Mittlerer Westen', 'Nordamerika', 'Amerika', -95, 42], ['Rocky Mountains', 'Nordamerika', 'Amerika', -110, 45], ['Pazifikküste', 'Nordamerika', 'Amerika', -120, 39], ['Ostküste', 'Nordamerika', 'Amerika', -77, 40], ['Südstaaten', 'Nordamerika', 'Amerika', -88, 33], ['Prärie', 'Nordamerika', 'Amerika', -106, 51.5], ['Alaska', 'Nordamerika', 'Amerika', -152, 64.5],
  ['Hudson Bay', 'Nordamerika', 'Amerika', -84, 51], ['Kanadische Arktis', 'Arktis', 'Amerika', -100, 67], ['Mittelamerika', 'Mittelamerika', 'Amerika', -88, 14.7], ['Karibik', 'Mittelamerika', 'Amerika', -77, 20.8],
  ['Amazonien', 'Südamerika', 'Amerika', -62, -5], ['Anden', 'Südamerika', 'Amerika', -70, -15], ['Gran Chaco', 'Südamerika', 'Amerika', -61, -22], ['Pampa', 'Südamerika', 'Amerika', -62, -35], ['Patagonien', 'Südamerika', 'Amerika', -69, -46], ['Orinoko', 'Südamerika', 'Amerika', -67, 7],
  ['Melanesien', 'Ozeanien', 'Ozeanien', 147, -7], ['Polynesien', 'Ozeanien', 'Ozeanien', -149.4, -17.7],
];

/** Land without towns that still has a name: [name, longitude, latitude]. */
// prettier-ignore
const WILD = [
  ['Grahamland', -63, -67], ['Palmerland', -65, -71.5], ['Ellsworthland', -86, -75.5], ['Marie-Byrd-Land', -120, -77], ['Edward-VII.-Land', -153, -77.6], ['Coatsland', -28, -77.5],
  ['Filchner-Schelfeis', -42, -79], ['Berkner-Insel', -48, -79.5], ['Königin-Maud-Land', 5, -74], ['Neuschwabenland', -5, -72.5], ['Enderbyland', 52, -68.5], ['Kempland', 58, -68], ['Mac-Robertson-Land', 65, -71],
  ['Prinzessin-Elisabeth-Land', 79, -71], ['Kaiser-Wilhelm-II.-Land', 90, -69], ['Königin-Mary-Land', 97, -69], ['Wilkesland', 118, -70], ['Adélieland', 139, -69], ['Georg-V.-Land', 147, -70],
  ['Oatesland', 160, -71], ['Viktorialand', 162, -75], ['Ross-Schelfeis', 180, -81.5], ['Transantarktisches Gebirge', 172, -84.5], ['Polarplateau', 60, -84], ['Wostok', 106, -78.5], ['Dome Fuji', 39, -77.3],
  ['Sør-Rondane', 25, -73], ['Thurston-Insel', -99, -72], ['Alexander-I.-Insel', -70, -71],
  ['Franz-Josef-Land', 55, 80.8], ['Sewernaja Semlja', 97, 79.5], ['Taimyr', 100, 75], ['Nowaja Semlja', 60, 74.5], ['Matotschkin', 55, 72], ['Neusibirische Inseln', 142, 75.3], ['Wrangelinsel', -179.5, 71.2],
  ['Spitzbergen', 16, 78.6], ['Nordostland', 24, 79.8], ['Edgeøya', 22.5, 77.8], ['Jan Mayen', -8.4, 71],
  ['Peary-Land', -32, 82.8], ['Knud-Rasmussen-Land', -55, 80.5], ['König-Friedrich-VIII.-Land', -25, 78], ['König-Christian-X.-Land', -28, 73.5], ['Melville-Bucht', -57, 75.5], ['Grönlandeis', -42, 72], ['Kong-Frederik-VI.-Küste', -43, 62.5],
  ['Ellesmere-Insel', -80, 80], ['Axel-Heiberg-Insel', -91, 79.5], ['Devon-Insel', -87, 75.2], ['Baffininsel', -71, 68.5], ['Brodeur-Halbinsel', -88, 73], ['Victoria-Insel', -110, 71], ['Banksinsel', -121.5, 73],
  ['Melville-Insel', -111, 75.5], ['Prince-of-Wales-Insel', -99, 72.7], ['Southampton-Insel', -84, 64.5], ['Barrenlands', -103, 65], ['Ungava', -74, 60], ['Yukon', -137, 64], ['Brookskette', -152, 68],
  ['Tanezrouft', 0, 24], ['Ténéré', 11, 18.5], ['Libysche Wüste', 25, 24], ['Rub al-Chali', 50, 20], ['Große Sandwüste', 124, -20.5], ['Gibsonwüste', 125, -24.5], ['Große Victoria-Wüste', 128, -28.5], ['Simpsonwüste', 137, -25],
  ['Putorana', 95, 69], ['Tschuktschen', 172, 67], ['Kolyma', 152, 64.5], ['Ewenken', 98, 64], ['Jamal', 70, 70], ['Taklamakan', 83, 39], ['Changthang', 86, 33], ['Gobi', 105, 43],
  ['Azoren', -28, 38.6], ['Kerguelen', 69.5, -49.3], ['Südgeorgien', -36.8, -54.3], ['Falklandinseln', -59, -51.7],
];

const countryNames = new Intl.DisplayNames(['de'], { type: 'region' });
const SHORT = { US: 'USA', GB: 'Großbritannien', AE: 'Emirate', CZ: 'Tschechien', CD: 'Kongo', CG: 'Kongo-Brazzaville', BA: 'Bosnien', CF: 'Zentralafrika', SA: 'Saudi-Arabien', HK: 'Hongkong', MO: 'Macau', PS: 'Palästina', MD: 'Moldau', BN: 'Brunei' };
const r2 = (v) => Math.round(v * 100) / 100;

// --- towns, largest first -----------------------------------------------------------------

/** The city maps: a province there is a suburb, so the net is finer and counts parts of cities too: [west, south, east, north]. */
const CITY_GRID = 0.08;
// prettier-ignore
const CITIES = [
  [14.4, 47.4, 17.1, 49.05], [-74.93, 40.05, -71.83, 41.7], [-1.62, 50.88, 1.5, 52.33], [1.4, 48.1, 3.6, 49.27], [11.2, 51.3, 14.8, 53.6], [11.4, 40.75, 14.05, 42.9],
  [35.1, 54.2, 40.25, 57], [26.65, 40.42, 30.55, 41.6], [115.4, 38.53, 118.05, 41.07], [138.525, 34.79, 141.054, 36.381],
];

const largest = new Map();
for (const line of fs.readFileSync(townFile, 'utf8').split('\n')) {
  const f = line.split('\t');
  const [lat, lng, people] = [+f[4], +f[5], +f[14]];
  const inCity = CITIES.some(([w, s, e, n]) => lng > w && lng < e && lat > s && lat < n);
  // Places that are abandoned are no towns, nor are parts of cities.
  if (f[6] !== 'P' || ['PPLH', 'PPLQ', 'PPLW'].includes(f[7]) || (!inCity && f[7] === 'PPLX') || NO_TOWN.includes(f[1])) continue;
  const grid = inCity ? CITY_GRID : TOWN_GRID;
  const key = `${f[8]},${Math.floor(lat / grid)},${Math.floor(lng / grid)},${grid}`;
  if ((largest.get(key)?.people ?? 0) < people) largest.set(key, { name: spell(f[1], f[8]), lng, lat, people });
}
const towns = [...largest.values()]
  .sort((a, b) => b.people - a.people)
  .map((t) => [t.name, r2(t.lng), r2(t.lat)])
  .concat(VALLEYS, WILD);

// --- countries and their parts ------------------------------------------------

/** "Kanton Wallis" is "Wallis" on a map. */
const KIND = /^(Kanton|Département|Bezirk|Gemeinde|Gouvernement|Präfektur|Rajon|Okrug|Autonomer Kreis der|Autonomes Gebiet|Autonome Gemeinschaft|Autonome Republik|Autonome|Republik|Gebiet|Stadtgemeinde|Gespanschaft|Komitat|Woiwodschaft|Qark|Opština|Kreis|Landkreis|Provinz|Oblast|Region|Distrikt|Kommune|Freistaat|Freie Hansestadt|Verwaltungsregion|Bundesstaat) /;
const TAIL = / (Kommunia|Province|County|District|Region|\(.*\))$/;
const clean = (s) => s.replace('Nordost-Grönland-Nationalpark', 'Nordostgrönland').replace(KIND, '').replace(TAIL, '').trim();

const ringArea = (ring) => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return Math.abs(a / 2);
};
const inRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
/** Countries whose parts are too small to name a region of a map: their larger regions stand in, in German. */
const WIDER = {
  FR: { 'Hauts-de-France': 'Nordfrankreich', 'Grand Est': 'Elsass-Lothringen', "Provence-Alpes-Côte-d'Azur": 'Provence', 'Auvergne-Rhône-Alpes': 'Auvergne', 'Nouvelle-Aquitaine': 'Aquitanien', Occitanie: 'Okzitanien', 'Bourgogne-Franche-Comté': 'Burgund', 'Pays de la Loire': 'Loire', Normandie: 'Normandie', Corse: 'Korsika', 'Centre-Val de Loire': 'Zentralfrankreich', 'Guyane française': 'Französisch-Guayana' },
  IT: { "Valle d'Aosta": 'Aostatal', Piemonte: 'Piemont', Lombardia: 'Lombardei', 'Trentino-Alto Adige': 'Südtirol', Liguria: 'Ligurien', 'Emilia-Romagna': 'Emilia-Romagna', Marche: 'Marken', Veneto: 'Venetien', 'Friuli-Venezia Giulia': 'Friaul', Abruzzo: 'Abruzzen', Apulia: 'Apulien', Calabria: 'Kalabrien', Campania: 'Kampanien', Lazio: 'Latium', Toscana: 'Toskana', Sicily: 'Sizilien', Sardegna: 'Sardinien', Umbria: 'Umbrien' },
  ES: { 'Foral de Navarra': 'Navarra', 'País Vasco': 'Baskenland', 'Aragón': 'Aragonien', 'Cataluña': 'Katalonien', 'Andalucía': 'Andalusien', Galicia: 'Galicien', 'Castilla y León': 'Kastilien-León', Valenciana: 'Valencia', Asturias: 'Asturien', Cantabria: 'Kantabrien', 'Canary Is.': 'Kanaren', 'Islas Baleares': 'Balearen', 'Castilla-La Mancha': 'Kastilien-La Mancha' },
  GB: { 'Northern Ireland': 'Nordirland', 'West Wales and the Valleys': 'Wales', 'East Wales': 'Wales', 'North West': 'Nordwestengland', 'South West': 'Südwestengland', Eastern: 'Ostschottland', East: 'Ostengland', 'North East': 'Nordostengland', 'South Western': 'Südschottland', 'North Eastern': 'Nordostschottland', 'Yorkshire and the Humber': 'Yorkshire', 'East Midlands': 'Midlands', 'West Midlands': 'Midlands', 'South East': 'Südostengland', 'Highlands and Islands': 'Highlands', 'Greater London': 'London' },
  JP: { Kyushu: 'Kyushu', Kinki: 'Kansai' },
};
/** Square degrees to hundreds of square kilometres. */
const weigh = (deg2, lat) => Math.max(1, Math.round((deg2 * 12364 * Math.cos((lat * Math.PI) / 180)) / 100));

const countries = [];
const units = [];
const points = [];
for (const { properties: p, geometry } of JSON.parse(fs.readFileSync(unitFile, 'utf8')).features) {
  const iso = /^[A-Z]{2}$/.test(p.iso_a2) ? p.iso_a2 : null;
  const label = WIDER[iso] && p.region ? (WIDER[iso][p.region] ?? p.region) : clean(p.name_de || p.name || '');
  if (!label || !geometry) continue;
  // Far from the rest of its country: a region up there is not "Norwegen".
  const country = p.iso_3166_2 === 'NO-21' ? 'Spitzbergen' : (SHORT[iso] ?? (iso ? countryNames.of(iso) : p.admin));
  if (!countries.includes(country)) countries.push(country);
  const nation = countries.indexOf(country);
  const known = units.findIndex(([name, c]) => name === label && c === nation);
  const unit = known < 0 ? units.push([label, nation]) - 1 : known;
  const outer = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map((poly) => poly[0]);
  const found = [];
  for (const ring of outer) {
    const xs = ring.map((c) => c[0]);
    const ys = ring.map((c) => c[1]);
    for (let y = (Math.floor(Math.min(...ys) / UNIT_GRID) + 0.5) * UNIT_GRID; y < Math.max(...ys); y += UNIT_GRID)
      for (let x = (Math.floor(Math.min(...xs) / UNIT_GRID) + 0.5) * UNIT_GRID; x < Math.max(...xs); x += UNIT_GRID)
        if (inRing([x, y], ring)) found.push([unit, r2(x), r2(y), weigh(UNIT_GRID ** 2, y)]);
  }
  if (found.length > 1) points.push(...found);
  else points.push([unit, r2(p.longitude), r2(p.latitude), weigh(outer.reduce((a, ring) => a + ringArea(ring), 0), p.latitude)]);
}

const out = new URL('../src/assets/places.json', import.meta.url);
const rows = (list) => `[\n${list.map((r) => JSON.stringify(r)).join(',\n')}\n]`;
fs.writeFileSync(
  out,
  `{"source":"GeoNames cities5000 (CC BY 4.0) and Natural Earth 10m admin-1 (public domain); built by scripts/build-places.mjs","countries":${JSON.stringify(countries)},"units":${rows(units)},"points":${rows(points)},"areas":${rows(AREAS)},"towns":${rows(towns)}}\n`,
);
console.log(`${towns.length} towns, ${units.length} units, ${points.length} points, ${countries.length} countries, ${Math.round(fs.statSync(out).size / 1024)} KB`);
