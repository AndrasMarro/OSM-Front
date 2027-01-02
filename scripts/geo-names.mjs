// German names for the countries of Natural Earth and their parts, and for regions across borders.
// Shared by build-places.mjs (names of generated boards) and build-boards.mjs (boards cut along real borders).

/**
 * Names for big regions across borders, each by a point in its middle: [name, group, continent, longitude, latitude].
 * A region holding several of a group is called after the group.
 */
// prettier-ignore
export const AREAS = [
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

const countryNames = new Intl.DisplayNames(['de'], { type: 'region' });
const SHORT = { US: 'USA', GB: 'Großbritannien', AE: 'Emirate', CZ: 'Tschechien', CD: 'Kongo', CG: 'Kongo-Brazzaville', BA: 'Bosnien', CF: 'Zentralafrika', SA: 'Saudi-Arabien', HK: 'Hongkong', MO: 'Macau', PS: 'Palästina', MD: 'Moldau', BN: 'Brunei' };

/** "Kanton Wallis" is "Wallis" on a map. */
const KIND = /^(Kanton|Département|Bezirk|Gemeinde|Gouvernement|Präfektur|Rajon|Okrug|Autonomer Kreis der|Autonomes Gebiet|Autonome Gemeinschaft|Autonome Republik|Autonome|Republik|Gebiet|Stadtgemeinde|Gespanschaft|Komitat|Woiwodschaft|Qark|Opština|Kreis|Landkreis|Provinz|Oblast|Region|Distrikt|Kommune|Freistaat|Freie Hansestadt|Verwaltungsregion|Bundesstaat) /;
const TAIL = / (Kommunia|Province|County|District|Region|\(.*\))$/;
const clean = (s) => s.replace('Nordost-Grönland-Nationalpark', 'Nordostgrönland').replace(KIND, '').replace(TAIL, '').trim();

/** Countries whose parts are too small to name a region of a map: their larger regions stand in, in German. */
const WIDER = {
  FR: { 'Hauts-de-France': 'Nordfrankreich', 'Grand Est': 'Elsass-Lothringen', "Provence-Alpes-Côte-d'Azur": 'Provence', 'Auvergne-Rhône-Alpes': 'Auvergne', 'Nouvelle-Aquitaine': 'Aquitanien', Occitanie: 'Okzitanien', 'Bourgogne-Franche-Comté': 'Burgund', 'Pays de la Loire': 'Loire', Normandie: 'Normandie', Corse: 'Korsika', 'Centre-Val de Loire': 'Zentralfrankreich', 'Guyane française': 'Französisch-Guayana' },
  IT: { "Valle d'Aosta": 'Aostatal', Piemonte: 'Piemont', Lombardia: 'Lombardei', 'Trentino-Alto Adige': 'Südtirol', Liguria: 'Ligurien', 'Emilia-Romagna': 'Emilia-Romagna', Marche: 'Marken', Veneto: 'Venetien', 'Friuli-Venezia Giulia': 'Friaul', Abruzzo: 'Abruzzen', Apulia: 'Apulien', Calabria: 'Kalabrien', Campania: 'Kampanien', Lazio: 'Latium', Toscana: 'Toskana', Sicily: 'Sizilien', Sardegna: 'Sardinien', Umbria: 'Umbrien' },
  ES: { 'Foral de Navarra': 'Navarra', 'País Vasco': 'Baskenland', 'Aragón': 'Aragonien', 'Cataluña': 'Katalonien', 'Andalucía': 'Andalusien', Galicia: 'Galicien', 'Castilla y León': 'Kastilien-León', Valenciana: 'Valencia', Asturias: 'Asturien', Cantabria: 'Kantabrien', 'Canary Is.': 'Kanaren', 'Islas Baleares': 'Balearen', 'Castilla-La Mancha': 'Kastilien-La Mancha' },
  GB: { 'Northern Ireland': 'Nordirland', 'West Wales and the Valleys': 'Wales', 'East Wales': 'Wales', 'North West': 'Nordwestengland', 'South West': 'Südwestengland', Eastern: 'Ostschottland', East: 'Ostengland', 'North East': 'Nordostengland', 'South Western': 'Südschottland', 'North Eastern': 'Nordostschottland', 'Yorkshire and the Humber': 'Yorkshire', 'East Midlands': 'Midlands', 'West Midlands': 'Midlands', 'South East': 'Südostengland', 'Highlands and Islands': 'Highlands', 'Greater London': 'London' },
  JP: { Kyushu: 'Kyushu', Kinki: 'Kansai' },
};

const isoOf = (p) => (/^[A-Z]{2}$/.test(p.iso_a2) ? p.iso_a2 : null);
/** The canton, state, province, department. `p` are the properties of an admin-1 feature. */
export const partOf = (p) => clean(p.name_de || p.name || '');
/** The larger part of the country it lies in, where its own would be too small to name a region; else undefined. */
export const widerOf = (p) => (WIDER[isoOf(p)] && p.region ? (WIDER[isoOf(p)][p.region] ?? p.region) : undefined);
// Far from the rest of its country: a region up there is not "Norwegen".
export const countryOf = (p) => (p.iso_3166_2 === 'NO-21' ? 'Spitzbergen' : (SHORT[isoOf(p)] ?? (isoOf(p) ? countryNames.of(isoOf(p)) : p.admin)));
