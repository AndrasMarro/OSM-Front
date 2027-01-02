// Builds src/assets/boards/<map id>.json: the boards of the province game, cut along real borders (cantons, states,
// departments, countries). A part of a country that is far too big is cut up, ones that are too small are joined with a
// neighbour of the same country, and the provinces are grouped the same way into the Großregionen.
// Usage: node scripts/build-boards.mjs <ne_admin1.geojson> <grid folder> [map id ...]
// Data: Natural Earth 10m admin-1 (public domain), see build-places.mjs; the grid folder holds one <map id>.bin per map,
//       the bytes `loadTerrain(pack, new GridProjection(pack.bbox, pack.grid.width))` returns in the browser.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { AREAS, countryOf, partOf, widerOf } from './geo-names.mjs';

const [unitFile, gridDir, ...only] = process.argv.slice(2);
if (!unitFile || !gridDir) throw new Error('usage: node scripts/build-boards.mjs <ne_admin1.geojson> <grid folder> [map id ...]');

/**
 * What a map wants differently. `provinces`: about how many. `min`: the smallest province, as a share of the mean one.
 * `join`: what is one province: [name, parts, countries or areas in it]. `cut`: where the pieces of such a
 * part lie and what they are called.
 * `regions`: the Großregionen by hand, [name, provinces, parts, countries or areas in it]; without it they are grouped by the
 * rules below, and `rename` may better a name. `sea`: ways over the sea besides those between near coasts.
 */
// prettier-ignore
const TIDY = {
  'Dalarnas län': 'Dalarna', 'Balkan welaýaty': 'Balkanabat', 'Chanten und Mansen/Jugra': 'Chanten und Mansen', 'der südlichen Nationen': 'Hawassa', 'Kommuneqarfik Sermersooq': 'Sermersooq',
  'Schamal Darfur': 'Norddarfur', 'Dschanub Darfur': 'Süddarfur', 'Gharb Darfur': 'Westdarfur', 'Wasat Darfur': 'Zentraldarfur', 'Scharq Darfur': 'Ostdarfur', 'Schamal Kurdufan': 'Nordkurdufan',
  'Dschanub Kurdufan': 'Südkurdufan', 'Al-Bahr al-ahmar': 'Port Sudan', 'al-Bahr al-ahmar': 'Hurghada', 'An-Nil al-azraq': 'Blauer Nil', 'Nahr an-Nil': 'Atbara', 'Asch-Schamaliyya': 'Wadi Halfa',
  'al-Hudud asch-schamaliyya': 'Arar', Central: 'Serowe', Southern: 'Kanye', Guolèmùdé: 'Golmud', Minato: 'Wakayama', 'Dhangaḍhi̇': 'Dhangadhi',
};
const PLANS = {
  Switzerland: {
    provinces: 28, min: 0.13,
    join: [['Unterwalden', 'Obwalden', 'Nidwalden'], ['Appenzell', 'Appenzell Ausserrhoden', 'Appenzell Innerrhoden'], ['Basel', 'Basel-Stadt', 'Basel-Landschaft']],
    cut: {
      Bern: [['Biel', 7.2, 47.13], ['Bern', 7.6, 46.95], ['Berner Oberland', 7.85, 46.6]],
      'Graubünden': [['Surselva', 9.02, 46.7], ['Chur', 9.62, 46.85], ['Engadin', 10.1, 46.62]],
      Wallis: [['Unterwallis', 7.2, 46.15], ['Oberwallis', 7.95, 46.35]],
    },
    regions: [
      ['Genferseeregion', 'Genf', 'Waadt', 'Wallis'], ['Mittelland', 'Bern', 'Freiburg'], ['Nordwestschweiz', 'Neuenburg', 'Jura', 'Solothurn', 'Basel', 'Aargau'],
      ['Zentralschweiz', 'Luzern', 'Unterwalden', 'Zug', 'Schwyz', 'Uri'], ['Ostschweiz', 'Zürich', 'Schaffhausen', 'Thurgau', 'St. Gallen', 'Appenzell', 'Glarus'], ['Graubünden und Tessin', 'Graubünden', 'Tessin'],
    ],
  },
  Germany: {
    regions: [
      ['Küste', 'Schleswig-Holstein', 'Hamburg', 'Mecklenburg-Vorpommern'], ['Niedersachsen', 'Niedersachsen', 'Bremen'], ['Nordrhein-Westfalen', 'Nordrhein-Westfalen'], ['Brandenburg', 'Brandenburg', 'Berlin'],
      ['Mitteldeutschland', 'Sachsen-Anhalt', 'Thüringen', 'Sachsen'], ['Hessen und Rheinland', 'Hessen', 'Rheinland-Pfalz', 'Saarland'], ['Bayern', 'Bayern'], ['Baden-Württemberg', 'Baden-Württemberg'],
    ],
  },
  Austria: {
    provinces: 31,
    cut: {
      Tirol: [['Tiroler Oberland', 10.6, 47.15], ['Innsbruck', 11.35, 47.2], ['Tiroler Unterland', 12.1, 47.45], ['Osttirol', 12.55, 46.9]],
      Salzburg: [['Flachgau', 13.15, 47.8], ['Pinzgau', 12.65, 47.3], ['Pongau', 13.4, 47.25]],
      'Oberösterreich': [['Innviertel', 13.35, 48.2], ['Mühlviertel', 14.3, 48.5], ['Linz', 14.05, 48.15], ['Salzkammergut', 13.7, 47.75], ['Steyr', 14.45, 47.85]],
      'Niederösterreich': [['Waldviertel', 15.2, 48.65], ['Weinviertel', 16.3, 48.6], ['Mostviertel', 14.95, 48.0], ['St. Pölten', 15.6, 48.1], ['Industrieviertel', 16.15, 47.75]],
      Steiermark: [['Ennstal', 14.2, 47.5], ['Leoben', 15.15, 47.5], ['Murtal', 14.5, 47.15], ['Graz', 15.4, 46.95], ['Oststeiermark', 15.9, 47.2]],
      'Kärnten': [['Oberkärnten', 13.3, 46.8], ['Villach', 13.85, 46.65], ['Klagenfurt', 14.35, 46.7], ['Lavanttal', 14.8, 46.75]],
    },
    regions: [['Westösterreich', 'Vorarlberg', 'Tirol', 'Salzburg'], ['Oberösterreich', 'Oberösterreich'], ['Niederösterreich', 'Niederösterreich', 'Wien'], ['Steiermark und Burgenland', 'Steiermark', 'Burgenland'], ['Kärnten', 'Kärnten']],
  },
  Europe: {
    min: 0, most: 64,
    join: [
      ['Island', 'Island'], ['Irland', 'Irland', 'Nordirland'], ['Schottland', 'Highlands', 'Ostschottland', 'Südschottland', 'Nordostschottland', 'Färöer'], ['England', 'Großbritannien', 'Isle of Man', 'Jersey', 'Guernsey'],
      ['Norwegen', 'Norwegen'], ['Nordschweden', 'Norrbottens län', 'Västerbottens län', 'Jämtlands län', 'Västernorrlands län', 'Gävleborgs län', 'Dalarnas län'], ['Südschweden', 'Schweden'], ['Finnland', 'Finnland', 'Ålandinseln'], ['Dänemark', 'Dänemark'],
      ['Baltikum', 'Estland', 'Lettland', 'Litauen', 'Kaliningrad'], ['Belarus', 'Belarus'], ['Ukraine', 'Ukraine', 'Krim', 'Sewastopol'], ['Polen', 'Polen'], ['Tschechien und Slowakei', 'Tschechien', 'Slowakei'], ['Ungarn', 'Ungarn'], ['Alpenländer', 'Schweiz', 'Österreich', 'Liechtenstein'],
      ['Süddeutschland', 'Bayern', 'Baden-Württemberg', 'Hessen', 'Rheinland-Pfalz', 'Saarland', 'Thüringen', 'Sachsen'], ['Norddeutschland', 'Deutschland'], ['Benelux', 'Niederlande', 'Belgien', 'Luxemburg'],
      ['Nordfrankreich', 'Nordfrankreich', 'Elsass-Lothringen', 'Normandie', 'Bretagne', 'Loire', 'Zentralfrankreich', 'Île-de-France', 'Burgund'], ['Südfrankreich', 'Frankreich', 'Monaco'],
      ['Nordspanien', 'Galicien', 'Asturien', 'Kantabrien', 'Baskenland', 'Navarra', 'La Rioja', 'Aragonien', 'Katalonien', 'Kastilien-León', 'Andorra'], ['Südspanien', 'Spanien', 'Gibraltar'], ['Portugal', 'Portugal'],
      ['Norditalien', 'Aostatal', 'Piemont', 'Lombardei', 'Südtirol', 'Ligurien', 'Emilia-Romagna', 'Venetien', 'Friaul', 'Toskana', 'San Marino'], ['Süditalien', 'Italien', 'Vatikanstadt', 'Malta'],
      ['Westbalkan', 'Slowenien', 'Kroatien', 'Bosnien'], ['Serbien und Albanien', 'Serbien', 'Kosovo', 'Montenegro', 'Albanien', 'Nordmazedonien'], ['Rumänien', 'Rumänien', 'Moldau'], ['Bulgarien', 'Bulgarien'], ['Griechenland', 'Griechenland'],
      ['Türkei', 'Türkei', 'Zypern', 'Northern Cyprus', 'Dhekelia Sovereign Base Area', 'Akrotiri Sovereign Base Area', 'Syrien', 'Irak', 'Iran'],
      ['Karelien', 'Murmansk', 'Karelien'], ['Archangelsk', 'Archangelsk'], ['Komi', 'Komi', 'Nenzen'], ['Sankt Petersburg', 'Sankt Petersburg', 'Leningrad', 'Nowgorod', 'Pskow'], ['Wologda', 'Wologda', 'Kostroma', 'Jaroslawl', 'Iwanowo'],
      ['Moskau', 'Moskau', 'Twer', 'Smolensk', 'Kaluga', 'Tula', 'Rjasan', 'Wladimir', 'Brjansk'], ['Woronesch', 'Woronesch', 'Belgorod', 'Kursk', 'Lipezk', 'Tambow', 'Orjol'], ['Nischni Nowgorod', 'Nischni Nowgorod', 'Mari El', 'Tschuwaschien', 'Mordwinien', 'Pensa'],
      ['Kasan', 'Tatarstan', 'Udmurtien', 'Kirow', 'Uljanowsk'], ['Samara', 'Samara', 'Orenburg', 'Saratow'], ['Ural', 'Russland', 'Kasachstan'], ['Wolgograd', 'Wolgograd', 'Astrachan', 'Kalmückien'], ['Rostow', 'Rostow'],
      ['Nordkaukasus', 'Krasnodar', 'Adygeja', 'Stawropol', 'Karatschai-Tscherkessien', 'Kabardino-Balkarien', 'Nordossetien-Alanien', 'Inguschetien', 'Tschetschenien', 'Dagestan', 'Georgien', 'Armenien', 'Aserbaidschan'],
    ],
    cut: { 'Türkei': [['Westtürkei', 29, 39.5], ['Anatolien', 34, 39], ['Osttürkei', 40.5, 39]], Ukraine: [['Westukraine', 25.5, 49.5], ['Zentralukraine', 31, 49.3], ['Ostukraine', 36.5, 48.5]], Archangelsk: [['Archangelsk', 43, 63.5], ['Nenzen', 52, 67.5]] },
    regions: [
      ['Nordeuropa', 'Norwegen', 'Nordschweden', 'Südschweden', 'Finnland', 'Dänemark'], ['Britische Inseln', 'Island', 'Irland', 'Schottland', 'England'], ['Westeuropa', 'Benelux', 'Nordfrankreich', 'Südfrankreich'],
      ['Iberien', 'Nordspanien', 'Südspanien', 'Portugal'], ['Italien und Alpen', 'Norditalien', 'Süditalien', 'Alpenländer'], ['Mitteleuropa', 'Norddeutschland', 'Süddeutschland', 'Polen', 'Tschechien und Slowakei', 'Ungarn'],
      ['Balkan', 'Westbalkan', 'Serbien und Albanien', 'Rumänien', 'Bulgarien', 'Griechenland'], ['Osteuropa', 'Baltikum', 'Belarus', 'Westukraine', 'Zentralukraine', 'Ostukraine'], ['Türkei', 'Westtürkei', 'Anatolien', 'Osttürkei'],
      ['Nordrussland', 'Karelien', 'Archangelsk', 'Nenzen', 'Komi', 'Sankt Petersburg', 'Wologda'], ['Südrussland', 'Moskau', 'Woronesch', 'Wolgograd', 'Rostow', 'Nordkaukasus'], ['Wolga und Ural', 'Nischni Nowgorod', 'Kasan', 'Samara', 'Ural'],
    ],
    sea: [['Finnland', 'Baltikum'], ['Süditalien', 'Griechenland'], ['Nordspanien', 'England'], ['Osttürkei', 'Nordkaukasus']],
  },
  USA: {
    join: [['Alaska', 'Alaska', 'Yukon', 'British Columbia', 'Kanada'], ['Neuengland', 'Maine', 'New Hampshire', 'Vermont', 'Massachusetts', 'Rhode Island', 'Connecticut'], ['Pennsylvania', 'Pennsylvania', 'New Jersey', 'Delaware', 'Maryland', 'Washington, D.C.'], ['Virginia', 'Virginia', 'West Virginia']],
    cut: { Alaska: [['Nordalaska', -153, 68.3], ['Westalaska', -161, 62], ['Anchorage', -149, 62.5], ['Alaska Panhandle', -134, 58]], Texas: [['Nordtexas', -99, 33], ['Südtexas', -98, 29]], Kalifornien: [['Nordkalifornien', -121.5, 39.5], ['Südkalifornien', -117.5, 34.5]] },
    regions: [
      ['Alaska', 'Alaska'], ['Pazifikküste', 'Washington', 'Oregon', 'Nordkalifornien', 'Südkalifornien', 'Hawaii'], ['Rocky Mountains', 'Idaho', 'Montana', 'Wyoming', 'Utah', 'Colorado', 'Nevada', 'Arizona', 'New Mexico'],
      ['Mittlerer Westen', 'North Dakota', 'South Dakota', 'Nebraska', 'Kansas', 'Minnesota', 'Iowa', 'Missouri'], ['Große Seen', 'Wisconsin', 'Michigan', 'Illinois', 'Indiana', 'Ohio'], ['Golfstaaten', 'Texas', 'Oklahoma', 'Arkansas', 'Louisiana', 'Mississippi'],
      ['Südstaaten', 'Alabama', 'Tennessee', 'Kentucky', 'Georgia', 'Florida', 'South Carolina', 'North Carolina'], ['Nordosten', 'Neuengland', 'New York', 'Pennsylvania', 'Virginia', 'USA'],
    ],
  },
  BritishIsles: {
    regions: [
      ['Highlands', 'Highlands', 'Nordostschottland'], ['Lowlands', 'Ostschottland', 'Südschottland'], ['Nordengland', 'Nordwestengland', 'Nordostengland', 'Yorkshire', 'Isle of Man'], ['Ostirland', 'Dublin', 'Mid-East', 'South-East', 'Laois', 'Offaly', 'Westmeath', 'Longford'],
      ['Westirland', 'West', 'Mid-West', 'South-West'], ['Nordirland', 'Nordirland', 'Border'], ['Mittelengland', 'Midlands', 'Ostengland'], ['Wales', 'Wales'], ['Südengland', 'Südostengland', 'Südwestengland', 'London', 'Jersey', 'Guernsey'],
    ],
  },
  Americas: { rename: { Nunavut: 'Nordkanada', Mexiko: 'Mexiko und Karibik', Ostkanada: 'Südkanada', Westbrasilien: 'Westbrasilien und Bolivien' }, sea: [['Sermersooq', 'Québec'], ['Dominikanische Republik', 'Venezuela']] },
  Asia: { rename: { Sacha: 'Ostsibirien', Krasnojarsk: 'Westsibirien' } },
  Australia: { rename: { 'Western Australia': 'Südwestaustralien', Westaustralien: 'Nordwestaustralien', Queensland: 'Ostküste', Ostaustralien: 'Nordqueensland', Neuseeland: 'Neuseeland und Inseln' } },
  Balkans: { rename: { Balkan: 'Albanien und Epirus' }, sea: [['Çanakkale', 'Nördliche Ägäis']] },
  Caucasus: { rename: { Westrussland: 'Westkaukasus', Stawropol: 'Nordkaukasus' } },
  CentralAmerica: { rename: { Sonora: 'Nordwestmexiko', Chihuahua: 'Nordmexiko', Coahuila: 'Nordostmexiko', 'Südmexiko': 'Zentralmexiko', Ostmexiko: 'Yucatán und Guatemala', 'Mexiko-Stadt': 'Südmexiko', Kuba: 'Kuba und Jamaika', 'Dominikanische Republik': 'Hispaniola und Puerto Rico' }, sea: [['Jamaika', 'Panama-Stadt']] },
  CentralAsia: { rename: { 'Aqtöbe': 'Nordwestkasachstan', Qaraghandy: 'Zentralkasachstan', Qysylorda: 'Südkasachstan' } },
  CentralEurope: { rename: { Norddeutschland: 'Ostdeutschland', 'Ermland-Masuren': 'Nordpolen', 'Großpolen': 'Westpolen', Bayern: 'Süddeutschland und Schweiz', Westdeutschland: 'Westdeutschland und Benelux', Ungarn: 'Ungarn und Slowakei' } },
  China: { rename: { Heilongjiang: 'Mandschurei', Qinghai: 'Nordwestchina' } },
  EastAsia: { rename: { Chubu: 'Kanto und Chubu', Kansai: 'Kansai und Chugoku', Nordnordkorea: 'Nördliches Nordkorea', 'Südnordkorea': 'Südliches Nordkorea' }, sea: [['Sapporo', 'Niigata']] },
  Iberia: { rename: { Ostspanien: 'Ostandalusien', Andalusien: 'Westandalusien', 'Kastilien-La Mancha': 'Ostspanien', Aragonien: 'Aragonien und Katalonien', Kanaren: 'Kanaren und Madeira' }, sea: [['Las Palmas', 'Cádiz'], ['Balearische Inseln', 'Barcelona']] },
  Italy: { rename: { Latium: 'Mittelitalien', Apulien: 'Süditalien' }, sea: [['Palermo', 'Neapel'], ['Palermo', 'Cagliari']] },
  MiddleEast: { rename: { 'al-Hudud asch-schamaliyya': 'Nordarabien', Kerman: 'Südiran', Syrien: 'Levante', 'Saudi-Arabien-West': 'Hedschas', Riad: 'Nadschd', 'Saudi-Arabien und Jemen': 'Südarabien', Vorderasien: 'Irak und Westiran', Nordiran: 'Ostiran' }, sea: [['Zypern', 'Syrien'], ['Zypern', 'Gaziantep'], ['Hurghada', 'Tabuk']] },
  NileRegion: { rename: { 'Asch-Schamaliyya': 'Nordsudan', 'Schamal Darfur': 'Darfur', 'Al-Bahr al-ahmar': 'Ostsudan', 'Schamal Kurdufan': 'Kurdufan', 'Western Equatoria': 'Äquatoria', Amhara: 'Nordäthiopien', Oromia: 'Südäthiopien' } },
  NorthAmerica: { rename: { Nunavut: 'Nordkanada', Alaska: 'Westkanada und Alaska', 'Québec': 'Ostkanada', Wyoming: 'Nordweststaaten', 'USA-Ost': 'Mittlerer Westen', 'USA-West': 'Südweststaaten', 'New York': 'Ostküste und Golf', Texas: 'Südstaaten', Mexiko: 'Mexiko und Karibik' }, sea: [['Kuba', 'Mérida'], ['Kuba', 'Jacksonville'], ['Sermersooq', 'Neufundland und Labrador']] },
  Russia: { rename: { 'Jamal-Nenzen': 'Westsibirien', Krasnojarsk: 'Taimyr', Sacha: 'Jakutien', Moskau: 'Zentralrussland und Wolga', Westrussland: 'Nordrussland', Ostrussland: 'Ostsibirien', 'Petropawlowsk-Kamtschatski': 'Tschuktschen und Kamtschatka', Chabarowsk: 'Ferner Osten', 'Südrussland': 'Altai', Rostow: 'Südrussland' }, sea: [['Kamtschatka', 'Sachalin'], ['Magadan', 'Sachalin']] },
  Scandinavia: { rename: { Lappland: 'Nordfinnland', 'Västerbottens län': 'Nordschweden', Nordsavo: 'Ostfinnland', Nordland: 'Nordnorwegen', 'Dalarnas län': 'Mittelschweden', 'Västra Götalands län': 'Südschweden' } },
  SouthAmerica: { rename: { 'Pará': 'Ostamazonien', Amazonas: 'Westamazonien', Bolivien: 'Bolivien und Chile' } },
  SouthAsia: { rename: { 'Himachal Pradesh': 'Nordindien', Rajasthan: 'Nordwestindien', 'Madhya Pradesh': 'Zentralindien', 'Nepal und Indien': 'Bengalen und Nepal', Odisha: 'Bihar und Odisha', Maharashtra: 'Westindien', Belutschistan: 'Südpakistan', Punjab: 'Nordpakistan' } },
  SoutheastAsia: { rename: { Westindonesien: 'Sumatra', Samarinda: 'Borneo', Jakarta: 'Java und Südsumatra', 'Sulawesi Tengah': 'Sulawesi und Molukken' }, sea: [['Palawan', 'San Jose'], ['Davao', 'Manado'], ['Medan', 'Hat Yai']] },
  SouthernAfrica: { rename: { Tete: 'Südmosambik', Nordkap: 'Westsüdafrika' } },
  WestAfrica: { rename: { Timbuktu: 'Mali', Kayes: 'Senegambien' } },
};
// prettier-ignore
const WORLD = {
  provinces: 46, min: 0, most: 64, cut: { Antarktis: [['Grahamland', -64, -71], ['Königin-Maud-Land', 20, -72], ['Wilkesland', 105, -69], ['Viktorialand', 160, -72]] },
  join: [
    ['Alaska', 'Alaska'], ['Nordwest-Territorien', 'Nordwest-Territorien', 'Yukon'], ['Nunavut', 'Nunavut'], ['Grönland', 'Grönland'], ['Westkanada', 'British Columbia', 'Alberta', 'Saskatchewan', 'Manitoba'], ['Ostkanada', 'Kanada', 'St. Pierre und Miquelon'],
    ['USA-West', 'Washington', 'Oregon', 'Kalifornien', 'Nevada', 'Idaho', 'Utah', 'Arizona', 'Montana', 'Wyoming', 'Colorado', 'New Mexico', 'Hawaii'], ['USA-Ost', 'USA', 'Bermuda'], ['Mittelamerika', 'Mexiko', 'Guadeloupe', 'Martinique', 'Panama', 'Costa Rica', 'Mittelamerika'],
    ['Venezuela', 'Venezuela', 'Kolumbien', 'Ecuador', 'Guyana', 'Suriname', 'Französisch-Guayana', 'Orinoko'], ['Peru', 'Peru', 'Bolivien'], ['Brasilien', 'Brasilien'], ['Argentinien', 'Argentinien', 'Chile', 'Uruguay', 'Paraguay', 'Falklandinseln', 'Südgeorgien und die Südlichen Sandwichinseln'],
    ['Island', 'Island'], ['Britische Inseln', 'Großbritannien', 'Irland', 'Isle of Man', 'Jersey', 'Guernsey', 'Färöer'], ['Skandinavien', 'Norwegen', 'Schweden', 'Finnland', 'Dänemark', 'Spitzbergen', 'Ålandinseln'], ['Westeuropa', 'Frankreich', 'Spanien', 'Portugal', 'Belgien', 'Niederlande', 'Luxemburg', 'Andorra', 'Gibraltar', 'Monaco'],
    ['Mitteleuropa', 'Deutschland', 'Polen', 'Tschechien', 'Österreich', 'Schweiz', 'Slowakei', 'Ungarn', 'Slowenien', 'Liechtenstein'], ['Südeuropa', 'Italien', 'Kroatien', 'Bosnien', 'Serbien', 'Kosovo', 'Montenegro', 'Albanien', 'Nordmazedonien', 'Griechenland', 'Bulgarien', 'Malta', 'San Marino', 'Vatikanstadt'],
    ['Osteuropa', 'Ukraine', 'Belarus', 'Litauen', 'Lettland', 'Estland', 'Moldau', 'Rumänien'],
    ['Nordafrika', 'Marokko', 'Westsahara', 'Algerien', 'Tunesien', 'Mauretanien', 'Mali', 'Niger'], ['Ägypten', 'Ägypten', 'Libyen', 'Sudan', 'Tschad'], ['Westafrika', 'Senegal', 'Gambia', 'Guinea-Bissau', 'Guinea', 'Sierra Leone', 'Liberia', 'Côte d’Ivoire', 'Burkina Faso', 'Ghana', 'Togo', 'Benin', 'Nigeria', 'Cabo Verde'],
    ['Ostafrika', 'Äthiopien', 'Eritrea', 'Dschibuti', 'Somalia', 'Somaliland', 'Südsudan', 'Uganda', 'Kenia', 'Tansania', 'Ruanda', 'Burundi', 'Seychellen'], ['Kongo', 'Kongo', 'Kongo-Brazzaville', 'Zentralafrika', 'Kamerun', 'Gabun', 'Äquatorialguinea', 'São Tomé und Príncipe', 'Angola'],
    ['Südafrika', 'Südafrika', 'Namibia', 'Botsuana', 'Simbabwe', 'Sambia', 'Malawi', 'Mosambik', 'Lesotho', 'Eswatini'], ['Madagaskar', 'Madagaskar', 'Mauritius', 'Réunion', 'Komoren', 'Mayotte', 'Französische Süd- und Antarktisgebiete', 'Heard und McDonaldinseln'],
    ['Ostsibirien', 'Krasnojarsk', 'Irkutsk', 'Burjatien', 'Transbaikalien', 'Tuwa', 'Chakassien'], ['Jakutien', 'Sacha', 'Magadan'], ['Kamtschatka', 'Kamtschatka', 'Tschuktschen', 'Chabarowsk', 'Primorje', 'Sachalin', 'Amur', 'Jüdische'],
    ['Westsibirien', 'Chanten und Mansen/Jugra', 'Jamal-Nenzen', 'Tjumen', 'Omsk', 'Tomsk', 'Nowosibirsk', 'Altai', 'Kemerowo', 'Kurgan', 'Swerdlowsk', 'Tscheljabinsk'], ['Russland', 'Russland'],
    ['Zentralasien', 'Kasachstan', 'Usbekistan', 'Turkmenistan', 'Kirgisistan', 'Tadschikistan', 'Baykonur Cosmodrome'], ['Mongolei', 'Mongolei'], ['Westchina', 'Xinjiang', 'Tibet', 'Qinghai', 'Gansu'], ['China', 'China', 'Taiwan', 'Hongkong', 'Macau', 'Spratly Is.'], ['Japan und Korea', 'Japan', 'Südkorea', 'Nordkorea'],
    ['Indien', 'Indien', 'Nepal', 'Bhutan', 'Bangladesch', 'Sri Lanka', 'Malediven', 'Siachen Glacier'], ['Persien', 'Iran', 'Afghanistan', 'Pakistan'], ['Vorderasien', 'Türkei', 'Syrien', 'Irak', 'Libanon', 'Israel', 'Palästina', 'Jordanien', 'Kuwait', 'Georgien', 'Armenien', 'Aserbaidschan', 'Zypern', 'Northern Cyprus', 'Dhekelia Sovereign Base Area', 'Akrotiri Sovereign Base Area'], ['Arabien', 'Saudi-Arabien', 'Jemen', 'Oman', 'Emirate', 'Katar', 'Bahrain'],
    ['Hinterindien', 'Myanmar', 'Thailand', 'Laos', 'Kambodscha', 'Vietnam'], ['Indonesien', 'Indonesien', 'Malaysia', 'Singapur', 'Brunei', 'Philippinen', 'Timor-Leste'], ['Neuguinea', 'Papua-Neuguinea', 'Salomonen', 'Papua', 'Westpapua'],
    ['Westaustralien', 'Western Australia', 'Northern Territory', 'South Australia'], ['Ostaustralien', 'Australien', 'Coral Sea Islands'], ['Neuseeland', 'Neuseeland', 'Ozeanien'],
  ],
  regions: [
    ['Nordamerika', 'Alaska', 'Nordwest-Territorien', 'Nunavut', 'Grönland', 'Westkanada', 'Ostkanada', 'USA-West', 'USA-Ost', 'Mittelamerika'], ['Südamerika', 'Venezuela', 'Peru', 'Brasilien', 'Argentinien'],
    ['Europa', 'Island', 'Britische Inseln', 'Skandinavien', 'Westeuropa', 'Mitteleuropa', 'Südeuropa', 'Osteuropa'], ['Afrika', 'Nordafrika', 'Ägypten', 'Westafrika', 'Ostafrika', 'Kongo', 'Südafrika', 'Madagaskar'],
    ['Russland', 'Russland', 'Westsibirien', 'Ostsibirien', 'Jakutien', 'Kamtschatka'], ['Asien', 'Zentralasien', 'Mongolei', 'Westchina', 'China', 'Japan und Korea', 'Indien', 'Persien', 'Vorderasien', 'Arabien', 'Hinterindien'],
    ['Ozeanien', 'Indonesien', 'Neuguinea', 'Westaustralien', 'Ostaustralien', 'Neuseeland'], ['Antarktis', 'Antarktis'],
  ],
  sea: [['Argentinien', 'Grahamland'], ['Südafrika', 'Königin-Maud-Land'], ['Neuseeland', 'Viktorialand'], ['Brasilien', 'Westafrika'], ['Ostafrika', 'Arabien'], ['Westeuropa', 'Nordafrika'], ['Südeuropa', 'Ägypten'],
    ['Island', 'Britische Inseln'], ['Skandinavien', 'Britische Inseln'], ['Skandinavien', 'Mitteleuropa'], ['Neuseeland', 'Ostaustralien'], ['Westaustralien', 'Wilkesland'],
    ['Grönland', 'Island'], ['Indonesien', 'Neuguinea'], ['Indonesien', 'Westaustralien'], ['Madagaskar', 'Ostafrika']],
};
PLANS.World = WORLD;
// The world map ends at 74 degrees south, this one shows Antarctica whole.
PLANS.WorldEqualArea = { ...WORLD, cut: { Antarktis: [['Westantarktis', -115, -78], ['Grahamland', -66, -72], ['Königin-Maud-Land', 20, -75], ['Wilkesland', 105, -74], ['Viktorialand', 155, -76]] } };
const DEFAULT = { provinces: 42, min: 0.28, join: [], cut: {} };
/** A part is cut up from this many mean provinces on. */
const CUT = 2.2;
/** An island far from everything is a province from this share of a mean one on. */
const ISLAND = 0.04;

// --- the game's own code ------------------------------------------------------------------

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (file) => vite.ssrLoadModule(file);
const { mapRegistry } = await load('/src/core/maps/registry.ts');
const { GridProjection, worldX, worldY } = await load('/src/core/maps/projection.ts');
const { toAtlas } = await load('/src/core/maps/equal-earth.ts');
const { fillPolygon } = await load('/src/core/maps/rasterize.ts');
const { nameBoard } = await load('/src/core/maps/names.ts');
const { encodeCells } = await load('/src/core/maps/division.ts');
const { isLand, Terrain } = await load('/src/core/terrain.ts');
const { boardTerrain } = await load('/src/core/setup.ts');
const places = JSON.parse(fs.readFileSync(new URL('../src/assets/places.json', import.meta.url), 'utf8'));
await vite.close();

// --- parts of countries -----------------------------------------------------------------------

const km = (lng, lat, [, , , x, y]) => {
  const rad = Math.PI / 180;
  return Math.acos(Math.min(1, Math.sin(lat * rad) * Math.sin(y * rad) + Math.cos(lat * rad) * Math.cos(y * rad) * Math.cos((lng - x) * rad))) * 6371;
};
const units = JSON.parse(fs.readFileSync(unitFile, 'utf8')).features.filter((f) => f.geometry && partOf(f.properties)).map(({ properties: p, geometry }) => {
  const [area, group, continent] = AREAS.reduce((a, b) => (km(p.longitude, p.latitude, b) < km(p.longitude, p.latitude, a) ? b : a));
  return { name: partOf(p), wide: widerOf(p) ?? (p.region || null), country: countryOf(p), area, group, continent, polygons: geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates };
});
/** From the closest tie to the loosest. */
const KEYS = ['name', 'wide', 'country', 'area', 'group', 'continent'];

/** The entry [name, ...what belongs to it] a part belongs to: by its own name first, then by ever larger areas around it. */
const among = (list, unit) => KEYS.map((key) => list.find(([, ...names]) => names.includes(unit[key]))).find(Boolean);

// --- grid helpers ---------------------------------------------------------------------------

const around = (c, w, n) => {
  const x = c % w;
  const out = [];
  if (x > 0) out.push(c - 1);
  if (x < w - 1) out.push(c + 1);
  if (c >= w) out.push(c - w);
  if (c < n - w) out.push(c + w);
  return out;
};
/** Spreads the labels (>= 0) of `lab` over every cell `into` allows, nearest first; returns the distances. */
const spread = (lab, w, into) => {
  const dist = new Int32Array(lab.length);
  const queue = [];
  for (let c = 0; c < lab.length; c++) if (lab[c] >= 0) queue.push(c);
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head];
    for (const m of around(c, w, lab.length)) if (lab[m] < 0 && into(m)) ((lab[m] = lab[c]), (dist[m] = dist[c] + 1), queue.push(m));
  }
  return dist;
};
/** Connected patches of equal label. */
const patches = (lab, w) => {
  const seen = new Uint8Array(lab.length);
  const out = [];
  for (let c = 0; c < lab.length; c++) {
    if (seen[c] || lab[c] < 0) continue;
    const cells = [c];
    seen[c] = 1;
    for (const q of cells) for (const m of around(q, w, lab.length)) if (!seen[m] && lab[m] === lab[c]) ((seen[m] = 1), cells.push(m));
    out.push({ label: lab[c], cells });
  }
  return out;
};
/** Patches cut off from the rest of their part inside another one (Büsingen, the Fribourg exclaves) go to what surrounds them. */
const dropExclaves = (lab, w) => {
  for (let round = 0; round < 3; round++) {
    const all = patches(lab, w);
    const main = new Map();
    for (const p of all) main.set(p.label, Math.max(main.get(p.label) ?? 0, p.cells.length));
    for (const p of all.sort((a, b) => a.cells.length - b.cells.length)) {
      if (p.cells.length >= 0.3 * main.get(p.label)) continue;
      const touch = new Map();
      for (const c of p.cells) for (const m of around(c, w, lab.length)) if (lab[m] >= 0 && lab[m] !== p.label) touch.set(lab[m], (touch.get(lab[m]) ?? 0) + 1);
      const to = [...touch].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (to !== undefined) for (const c of p.cells) lab[c] = to;
    }
  }
};
/** Smooth noise from 0 to 1: borders drawn by the script wind a little, like real ones. */
const noise = (x, y) => {
  const h = (i, j) => (((Math.imul(i, 374761393) + Math.imul(j, 668265263)) ^ 0x5bd1e995) >>> 0) % 1000 / 1000;
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  return h(i, j) * (1 - u) * (1 - v) + h(i + 1, j) * u * (1 - v) + h(i, j + 1) * (1 - u) * v + h(i + 1, j + 1) * u * v;
};
/** Cuts the cells of a part into pieces around `seeds` (or `count` places of its own); mountains and lakes slow the growth, so borders follow them. */
const cutUp = (cells, seeds, count, terrain, w) => {
  const xy = (c) => [c % w, Math.floor(c / w)];
  const d2 = ([x, y], [u, v]) => (x - u) ** 2 + (y - v) ** 2;
  let at = seeds;
  if (!at) {
    at = [xy(cells[0])];
    while (at.length < count) at.push(xy(cells.reduce((a, b) => (Math.min(...at.map((s) => d2(s, xy(b)))) > Math.min(...at.map((s) => d2(s, xy(a)))) ? b : a))));
    for (let round = 0; round < 25; round++) {
      const sum = at.map(() => [0, 0, 0]);
      for (const c of cells) {
        const q = xy(c);
        const s = sum[at.reduce((b, _, i) => (d2(at[i], q) < d2(at[b], q) ? i : b), 0)];
        ((s[0] += q[0]), (s[1] += q[1]), s[2]++);
      }
      at = sum.map((s, i) => (s[2] ? [s[0] / s[2], s[1] / s[2]] : at[i]));
    }
  }
  const mine = new Set(cells);
  const cost = new Map();
  const piece = new Map();
  const buckets = [];
  const push = (c, d, p) => {
    if (d >= (cost.get(c) ?? Infinity)) return;
    cost.set(c, d);
    piece.set(c, p);
    (buckets[Math.floor(d)] ??= []).push([c, d]);
  };
  at.forEach((s, p) => push(cells.reduce((a, b) => (d2(s, xy(b)) < d2(s, xy(a)) ? b : a)), 0, p));
  for (let b = 0; b < buckets.length; b++) {
    for (const [c, d] of buckets[b] ?? []) {
      if (d > cost.get(c)) continue;
      for (const m of around(c, w, terrain.length)) {
        if (!mine.has(m)) continue;
        const [x, y] = xy(m);
        push(m, d + 1 + 2.6 * noise(x / 9, y / 9) + (terrain[m] === Terrain.MOUNTAIN ? 1.2 : 0), piece.get(c));
      }
    }
  }
  return cells.map((c) => piece.get(c) ?? at.reduce((b, s, i) => (d2(s, xy(c)) < d2(at[b], xy(c)) ? i : b), 0));
};

/**
 * Joins groups until none is too small and there are no more than `most`. A group: size, its neighbours by land (length of
 * the border) and by sea (distance), and for every key of KEYS what it consists of. Always the smallest group looks for a
 * neighbour: first the one it has the closest tie with, then the one with the longest border, and none that is big already.
 */
const join = (groups, { most, tooSmall, ideal }) => {
  const alive = new Set(groups.keys());
  const into = groups.map((_, i) => i);
  const main = (g, key) => [...g.of[key]].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
  const tie = (a, b) => {
    for (let i = 0; i < KEYS.length; i++) if (main(a, KEYS[i]) !== null && main(a, KEYS[i]) === main(b, KEYS[i]) && (i > 1 || main(a, 'country') === main(b, 'country'))) return KEYS.length - i;
    return 0;
  };
  for (;;) {
    const list = [...alive].sort((a, b) => groups[a].size - groups[b].size || a - b);
    const s = list.find((i) => tooSmall(groups[i])) ?? (alive.size > most ? list.find((i) => groups[i].land.size > 0) : undefined);
    if (s === undefined || alive.size < 2) break;
    const g = groups[s];
    const rim = [...g.land.values()].reduce((a, b) => a + b, 0);
    const score = (i, border, gap) => tie(g, groups[i]) * 1.2 + (rim ? (1.6 * border) / rim : 0) - gap - Math.max(0, (g.size + groups[i].size) / ideal - 1) * 1.1;
    let options = [...g.land].map(([i, len]) => [i, score(i, len, 0)]).concat([...g.sea].filter(([i]) => !g.land.has(i)).map(([i, gap]) => [i, score(i, 0, 0.8 + gap / 15)]));
    if (!options.length) options = list.filter((i) => i !== s).map((i) => [i, tie(g, groups[i]) - Math.hypot(g.x - groups[i].x, g.y - groups[i].y) / 50]);
    const t = options.sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    const to = groups[t];
    for (const side of ['land', 'sea'])
      for (const [i, v] of g[side]) {
        groups[i][side].delete(s);
        if (i === t) continue;
        const sum = side === 'land' ? (to.land.get(i) ?? 0) + v : Math.min(to.sea.get(i) ?? Infinity, v);
        to[side].set(i, sum);
        groups[i][side].set(t, sum);
      }
    for (const key of KEYS) for (const [k, v] of g.of[key]) to.of[key].set(k, (to.of[key].get(k) ?? 0) + v);
    ((to.x = (to.x * to.size + g.x * g.size) / (to.size + g.size)), (to.y = (to.y * to.size + g.y * g.size) / (to.size + g.size)));
    to.size += g.size;
    alive.delete(s);
    into[s] = t;
  }
  const ids = [...alive].sort((a, b) => a - b);
  const root = (i) => (into[i] === i ? i : root(into[i]));
  return groups.map((_, i) => ids.indexOf(root(i)));
};

/** Borders and sea distances between the labels of `lab` (land only). */
const contacts = (lab, w, count) => {
  const land = Array.from({ length: count }, () => new Map());
  const sea = Array.from({ length: count }, () => new Map());
  const wide = lab.slice();
  const dist = spread(wide, w, () => true);
  const link = (at, a, b, v, merge) => ((at[a].set(b, merge(at[a].get(b), v))), at[b].set(a, merge(at[b].get(a), v)));
  for (let c = 0; c < lab.length; c++)
    for (const m of [(c + 1) % w ? c + 1 : -1, c + w < lab.length ? c + w : -1]) {
      if (m < 0 || wide[c] === wide[m]) continue;
      if (lab[c] >= 0 && lab[m] >= 0) link(land, lab[c], lab[m], 1, (a = 0, b) => a + b);
      else link(sea, wide[c], wide[m], dist[c] + dist[m], (a = Infinity, b) => Math.min(a, b));
    }
  return { land, sea };
};

// --- one map ----------------------------------------------------------------------------------

export function cutMap(id, terrain) {
  const pack = mapRegistry.get(id);
  const plan = { ...DEFAULT, ...PLANS[id] };
  const proj = new GridProjection(pack.bbox, pack.grid.width);
  const { width: w, height: h } = proj;
  const n = w * h;
  terrain = boardTerrain(terrain, proj, pack.theme); // the small islands are not on the board
  const onGrid = (lng, lat) => proj.fromWorld(worldX((pack.theme === 'atlas' ? toAtlas(lng, lat) : [lng, lat])[0]), worldY(Math.max(-85.05, Math.min(85.05, (pack.theme === 'atlas' ? toAtlas(lng, lat) : [lng, lat])[1]))));
  const land = (c) => isLand(terrain[c]);
  // True area, in cells at the equator: the map's projection makes the far north and south look several times as big.
  const rowArea = Array.from({ length: h }, (_, y) => (pack.theme === 'atlas' ? 1 : Math.cos((proj.lngLat(0.5, y + 0.5)[1] * Math.PI) / 180) ** 2));
  const areaOf = (cells) => cells.reduce((s, c) => s + rowArea[Math.floor(c / w)], 0);
  const mean = areaOf(Array.from({ length: n }, (_, c) => c).filter(land)) / plan.provinces;

  // Which part of which country every land cell lies in; coasts drawn differently take the nearest part.
  const lab = new Int32Array(n).fill(-1);
  units.forEach((u, i) => {
    for (const rings of u.polygons) fillPolygon(rings.map((r) => r.flatMap(([x, y]) => onGrid(x, y))), w, h, (c) => land(c) && (lab[c] = i));
  });
  spread(lab, w, land);
  const any = lab.slice();
  spread(any, w, () => true);
  for (let c = 0; c < n; c++) if (land(c)) lab[c] = any[c];
  dropExclaves(lab, w);

  // Pieces: a part, several joined by the plan, or a part cut up.
  const cellsOf = new Map();
  for (let c = 0; c < n; c++) if (lab[c] >= 0) (cellsOf.get(lab[c]) ?? cellsOf.set(lab[c], []).get(lab[c])).push(c);
  const blocks = new Map();
  for (const [i, cells] of cellsOf) {
    const u = units[i];
    const name = among(plan.join, u)?.[0];
    const block = blocks.get(name ?? i) ?? { name, unit: u, cells: [] };
    for (const c of cells) block.cells.push(c);
    blocks.set(name ?? i, block);
  }
  const pieces = [];
  for (const { name, unit: u, cells } of blocks.values()) {
    const seeds = plan.cut[name ?? u.name];
    const count = seeds?.length ?? (!name && areaOf(cells) > CUT * mean ? Math.round(areaOf(cells) / (1.15 * mean)) : 1);
    if (count < 2) pieces.push({ name, unit: u, whole: name ? undefined : u.name, cells });
    else {
      const part = cutUp(cells, seeds?.map(([, lng, lat]) => onGrid(lng, lat)), count, terrain, w);
      const first = pieces.length;
      for (let k = 0; k < count; k++) pieces.push({ name: seeds?.[k][0], unit: u, part: true, cells: [] });
      cells.forEach((c, j) => pieces[first + part[j]].cells.push(c));
    }
  }
  pieces.forEach((p, i) => p.cells.forEach((c) => (lab[c] = i)));
  dropExclaves(lab, w);

  const group = (cells, k) => ({ size: areaOf(cells), x: cells.reduce((s, c) => s + (c % w), 0) / cells.length, y: cells.reduce((s, c) => s + Math.floor(c / w), 0) / cells.length, of: Object.fromEntries(KEYS.map((key) => [key, new Map(k[key] === null ? [] : [[k[key], areaOf(cells)]])])) });
  const near = contacts(lab, w, pieces.length);
  const groups = pieces.map((p, i) => ({ ...group(p.cells, p.unit), land: near.land[i], sea: near.sea[i] }));
  const home = join(groups, { most: plan.most ?? plan.provinces * 1.1, ideal: mean, tooSmall: (g) => g.size < mean * (g.land.size ? plan.min : Math.min(plan.min, ISLAND)) });
  for (let c = 0; c < n; c++) if (lab[c] >= 0) lab[c] = home[lab[c]];
  dropExclaves(lab, w);

  // The provinces and the regions made of them.
  const count = Math.max(...home) + 1;
  const provinces = Array.from({ length: count }, (_, k) => ({ id: k, name: '', region: 0, neighbors: [], label: 0, cells: [], of: Object.fromEntries(KEYS.map((key) => [key, new Map()])), pieces: pieces.filter((_, i) => home[i] === k).sort((a, b) => b.cells.length - a.cells.length) }));
  for (let c = 0; c < n; c++) if (lab[c] >= 0) provinces[lab[c]].cells.push(c);
  const links = contacts(lab, w, count);
  for (const p of provinces) {
    const main = patches(Int32Array.from({ length: n }, (_, c) => (lab[c] === p.id ? 0 : -1)), w).sort((a, b) => b.cells.length - a.cells.length)[0].cells;
    const cx = main.reduce((s, c) => s + (c % w), 0) / main.length;
    const cy = main.reduce((s, c) => s + Math.floor(c / w), 0) / main.length;
    const far = (c) => ((c % w) - cx) ** 2 + (Math.floor(c / w) - cy) ** 2;
    p.label = main.reduce((a, b) => (far(b) < far(a) ? b : a));
    p.neighbors = [...new Set([...links.land[p.id].keys(), ...[...links.sea[p.id]].filter(([, gap]) => gap <= 10).map(([i]) => i)])];
    for (const q of p.pieces) for (const key of KEYS) if (q.unit[key] !== null) p.of[key].set(q.unit[key], (p.of[key].get(q.unit[key]) ?? 0) + q.cells.length);
  }
  let region;
  if (plan.regions) region = provinces.map(({ pieces: [main] }) => plan.regions.indexOf(plan.regions.find(([, ...names]) => names.includes(main.name)) ?? among(plan.regions, main.unit)));
  else {
    // Here the size of a group is the number of its provinces.
    const unitsOf = (p) => Object.fromEntries(KEYS.map((key) => [key, new Map([...p.of[key]].map(([k, v]) => [k, v / p.cells.length]))]));
    const sets = provinces.map((p, i) => ({ size: 1, x: p.label % w, y: Math.floor(p.label / w), of: unitsOf(p), land: links.land[i], sea: links.sea[i] }));
    region = join(sets, { most: Math.max(3, Math.min(11, Math.round(count / 4.8))), ideal: 5, tooSmall: (g) => g.size < 3 });
  }
  if (region.includes(-1)) throw new Error(`${id}: no region for ${provinces.filter((_, i) => region[i] < 0).map((p) => p.pieces[0].unit.name)}`);
  const regions = Array.from({ length: Math.max(...region) + 1 }, (_, k) => ({ id: k, name: '', provinces: region.flatMap((r, i) => (r === k ? [i] : [])) }));
  region.forEach((r, i) => (provinces[i].region = r));

  // Names the sources give in a form nobody uses in German.
  const tidy = (name) => TIDY[name] ?? name.replace(/s? län$| welaýaty$/, '');
  // Names: a whole part of a country or a whole country has its own, the rest is called after the largest town.
  const cellAt = (lng, lat) => proj.cellAt(...(pack.theme === 'atlas' ? toAtlas(lng, lat) : [lng, lat]));
  const all = lab.slice();
  nameBoard({ cellProvince: all, provinces, regions }, terrain, w, cellAt, places, () => 'Niemandsland');
  const used = new Set();
  const own = provinces.map((p) => {
    const name = p.pieces.find((q) => q.name && q.cells.length > 0.5 * p.cells.length)?.name;
    if (name) return tidy(name);
    const big = (key) => [...p.of[key]].sort((a, b) => b[1] - a[1])[0];
    const [unit, size] = big('name');
    const whole = p.pieces.find((q) => q.whole === unit);
    if (whole && size > 0.75 * p.cells.length) return tidy(unit);
    const [country, land] = big('country');
    const inAll = pieces.filter((q) => q.unit.country === country).reduce((s, q) => s + q.cells.length, 0);
    return land > 0.6 * p.cells.length && land > 0.85 * inAll && provinces.length !== 1 ? country : null;
  });
  // Of two Punjabs the second is called after its town.
  own.forEach((name, i) => (used.has(name) ? (own[i] = null) : name && used.add(name)));
  provinces.forEach((p, i) => (p.name = own[i] ?? (used.has(tidy(p.name)) ? `${p.name}-Land` : tidy(p.name))));
  plan.regions?.forEach(([name], i) => (regions[i].name = name));
  for (const r of regions) r.name = plan.rename?.[r.name] ?? r.name;

  spread(all, w, () => true);
  const sea = (plan.sea ?? []).map((link) => link.map((name) => provinces.findIndex((p) => p.name === name)));
  if (sea.flat().includes(-1)) throw new Error(`${id}: a sea link names a province that is not there`);
  return { cells: all, w, h, provinces, regions, sea };
}

const out = new URL('../src/assets/boards/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const ids = only.length ? only : fs.readdirSync(gridDir).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4));
for (const id of ids) {
  const b = cutMap(id, new Uint8Array(fs.readFileSync(path.join(gridDir, `${id}.bin`))));
  if (b.provinces.length > 64) throw new Error(`${id}: ${b.provinces.length} provinces, a board holds 64`);
  const json = { width: b.w, height: b.h, provinces: b.provinces.map((p) => [p.name, p.region]), regions: b.regions.map((r) => r.name), ...(b.sea.length && { sea: b.sea }), cells: encodeCells(b.cells) };
  fs.writeFileSync(new URL(`${id}.json`, out), `${JSON.stringify(json)}\n`);
  const sizes = b.provinces.map((p) => p.cells.length).sort((x, y) => x - y); // as seen on the map
  const mean = sizes.reduce((x, y) => x + y, 0) / sizes.length;
  console.log(`${id}: ${b.provinces.length} provinces (${(sizes[0] / mean).toFixed(2)} to ${(sizes.at(-1) / mean).toFixed(1)} of the mean), ${b.regions.map((r) => `${r.name} ${r.provinces.length}`).join(', ')}; ${Math.round(JSON.stringify(json).length / 1024)} KB`);
}
