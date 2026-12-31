import { describe, expect, it } from 'vitest';
import { build, price } from './buildings';
import { buildingRegistry } from './buildings';
import { TRADE_INCOME } from './diplomacy';
import { createGame } from './setup';
import { bonusOf, doctrineRegistry } from './nation';
import { flagFor, NATION_PRESETS } from './nation-presets';
import { GridProjection } from './maps/projection';
import { FANTASY_BBOX, generatePlanet, PLANET_SITES } from './maps/planets';
import { PRESETS } from './maps/presets';
import { validateMapPack } from './maps/registry';
import type { MapPackDefinition } from './maps/types';
import { flagUrl } from '../render/flag-library';
import { Terrain } from './terrain';
import { at, human, run, world } from './testkit';
import { unitCost } from './units';
import { unitRegistry } from './units';

describe('nation presets', () => {
  it('have unique ids and names, valid colours, a registered doctrine', () => {
    expect(new Set(NATION_PRESETS.map((p) => p.id)).size).toBe(NATION_PRESETS.length);
    expect(new Set(NATION_PRESETS.map((p) => p.name)).size).toBe(NATION_PRESETS.length);
    for (const p of NATION_PRESETS) {
      expect(p.primary, p.id).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.secondary, p.id).toMatch(/^#[0-9a-f]{6}$/);
      expect(doctrineRegistry.get(p.doctrine), p.id).toBeDefined();
    }
  });

  it('cover the categories, with the ancient states and one colony per planet nation', () => {
    const count = (c: string) => NATION_PRESETS.filter((p) => p.category === c).length;
    expect(count('ancient')).toBe(14);
    const names = (k: 'mars' | 'moon') => PLANET_SITES[k].filter((s) => s.kind === 'nation').map((s) => s.name);
    expect(count('fantasy')).toBe(names('mars').length + names('moon').length);
    for (const n of [...names('mars'), ...names('moon')]) expect(flagFor(n), n).toBe(`f-${n.toLowerCase().replace(/ /g, '-')}`);
  });

  it('show up with a picture only once a file named after the id exists (modern states always)', () => {
    for (const p of NATION_PRESETS.filter((p) => p.category === 'modern')) expect(flagUrl(p.id), p.id).toBeTruthy();
    expect(flagUrl('h-rome')).toBeTruthy();
    expect(flagUrl('h-egypt')).toBeTruthy();
  });

  it('use every doctrine at least once', () => {
    for (const d of doctrineRegistry.list()) expect(NATION_PRESETS.some((p) => p.doctrine === d.id), d.id).toBe(true);
  });

  // Regions, provinces and states without a flag in the library: they deliberately get a generated one. A new gap fails this test.
  // prettier-ignore
  const NO_PRESET = new Set<string>(["Andhra", "Avanti", "Elam", "Hindusch", "Ionien", "Kalinga", "Kaschmir", "Kosala", "Kuru", "Paropamisaden", "Saurashtra", "Suvarnagiri", "Taxila", "Vanga", "Vidarbha", "Aargau", "Abiko", "Abomey", "Abuja", "Aceh", "Achaia", "Adachi", "Adamaua", "Addis Abeba", "Aegyptus", "Africa", "Agadez", "al-Andalus", "Albano", "Alemannien", "Aleppo", "Alexandria", "Algier", "Almaty", "Alsergrund", "Amazonas", "Amhara", "Amstetten", "Amur", "Anatolia", "Anatolien", "Ancona", "Andalusien", "Anhui", "Annam", "Antony", "Anzio", "Aprilia", "Aqtöbe", "Aquitania", "Arabia Petraea", "Arachosien", "Arakawa", "Arbat", "Archangelsk", "Ardea", "Areia", "Armenia", "Armenische SSR", "Arnavutköy", "Aserbaidschanische SSR", "Aşgabat", "Asia", "Asmara", "Asnières", "Assuan", "Astana", "Atakpamé", "Atar", "Ataşehir", "Aubervilliers", "Auckland", "Aulnay-sous-Bois", "Äußere Mongolei", "Australischer Bund", "Austrasien", "Avarenmark", "Avcılar", "Aylesbury", "Babuschkinskij", "Babylonien", "Baden", "Baetica", "Bagdad", "Bahia", "Baikal", "Baja California", "Bakırköy", "Baktrien", "Baku", "Bamako", "Banat", "Banjul", "Baodi", "Barking", "Barnet", "Barqa", "Başakşehir", "Basel", "Basra", "Bastille", "Batignolles", "Batumi", "Bedford", "Belgica", "Belleville", "Belmopan", "Belorussische SSR", "Bengalen", "Benguela", "Bercy", "Bern", "Besetztes Frankreich", "Beşiktaş", "Bessarabien", "Bexley", "Beykoz", "Beyoğlu", "Bezirk Bialystok", "Binhai", "Birma", "Bischkek", "Bissau", "Bo", "Bobigny", "Böhmen", "Böhmen und Mähren", "Bombay", "Borneo", "Bosnien-Herzegowina", "Boulogne-Billancourt", "Brabant", "Bracciano", "Brandenburg", "Brandenburg an der Havel", "Brent", "Bridgeport", "Brigittenau", "Britannia", "Britisch-Columbia", "Britisch-Somaliland", "Bromley", "Bronx", "Brooklyn", "Buchara", "Budin", "Bujumbura", "Bukowina", "Bulawayo", "Bunkyō", "Burgenland", "Busan", "Butowo", "Büyükçekmece", "Camagüey", "Camden", "Canterbury", "Cappadocia", "Cassino", "Çatalca", "Ceará", "Çekmeköy", "Celebes", "Centro Storico", "Çerkezköy", "Cerveteri", "Ceylon", "Chamowniki", "Champigny", "Changping", "Chaoyang", "Charcas", "Charlottenburg-Wilmersdorf", "Chelmsford", "Cherson", "Chiapas", "Chiba", "Chichibu", "Chihuahua", "Chimki", "Chiwa", "Chiyoda", "Chorasan", "Choresm", "Chudschand", "Chūō", "Cilicia", "Cisplatina", "City of London", "Civitavecchia", "Clamart", "Clichy", "Colchester", "Colombes", "Çorlu", "Cottbus", "Coulommiers", "Creta", "Créteil", "Croydon", "Cuyo", "Cuzco", "Cyprus", "Cyrenaica", "Cyrenaika", "Dacia", "Dahomey", "Dalmatia", "Dalmatien", "Damaskus", "Danbury", "Danzig-Westpreußen", "Daxing", "Deutsch-Ostafrika", "Deutsch-Südwestafrika", "Dire Dawa", "Diyarbekir", "Dmitrow", "Döbling", "Dodekanes", "Don-Kosaken", "Donaustadt", "Dongcheng", "Dongola", "Dover", "Drangiana", "Dschazira", "Dschibal", "Duschanbe", "Ealing", "Eberswalde", "Edogawa", "Eisenhüttenstadt", "El Fasher", "Elizabeth", "Elsass-Lothringen", "Enfield", "Enugu", "Erzurum", "Esenyurt", "Estnische SSR", "Étampes", "EUR", "Évry", "Eyüp", "Fangshan", "Fars", "Fatih", "Favoriten", "Fengtai", "Fergana", "Fernost", "Fessan", "Finsterwalde", "Fiumicino", "Flores", "Floridsdorf", "Fontainebleau", "Formia", "Franken", "Frankfurt (Oder)", "Französisch-Sudan", "Frascati", "Freehold", "Freiburg", "Freistaat", "Friaul", "Friedrichshain-Kreuzberg", "Friesland", "Frosinone", "Fujian", "Funabashi", "Gaborone", "Galatia", "Galizien", "Galla-Sidamo", "Gallia Lugdunensis", "Gallia Narbonensis", "Gandhara", "Gandscha", "Gänserndorf", "Gansu", "Gascogne", "Gauteng", "Gbarnga", "Gebze", "Gedrosien", "Generalgouvernement", "Genf", "Gennevilliers", "Genua", "Georgia", "Georgische SSR", "Germania Inferior", "Goiás", "Gölcük", "Goldküste", "Gonder", "Gotland", "Grão-Pará", "Graubünden", "Greenwich", "Grosny", "Großkhanat", "Guangdong", "Guangxi", "Guatemala-Stadt", "Guayana", "Guidonia", "Guildford", "Guizhou", "Gulu", "Hachiōji", "Hackensack", "Hackney", "Hadramaut", "Haidian", "Halmahera", "Hammersmith", "Hannover", "Harar", "Harare", "Haringey", "Harrow", "Hauts-de-France", "Havanna", "Havering", "Hedschas", "Heilongjiang", "Hempstead", "Henan", "Hernals", "Hessen", "Hietzing", "High Wycombe", "Hillingdon", "Hispania Tarraconensis", "Hoboken", "Hokkaido", "Hollabrunn", "Holland", "Horn", "Hounslow", "Huairou", "Hubei", "Hunan", "Huntington", "Hyderabad", "Hyrkanien", "Ifriqiya", "Ili", "Illinois", "Indochina-Tonkin", "Innere Mongolei", "Innere Stadt", "Inneres Mongolien", "Islington", "Islip", "Ismailowo", "Issy-les-Moulineaux", "Istra", "Istrien", "Itabashi", "Italia", "Iudaea", "Ivry", "İzmit", "Jakutien", "Jakutische ASSR", "Jakutsk", "Jalisco", "Java", "Jegorjewsk", "Jenissei", "Jerewan", "Jersey City", "Jiangsu", "Jiangxi", "Jimma", "Jinghai", "Jizhou", "Josefstadt", "Juba", "Juba-Land", "Judäa", "Kadıköy", "Kairo", "Kaiser-Wilhelmsland", "Kalkutta", "Kamakura", "Kampala", "Kamtschatka", "Kandıra", "Kano", "Kansas", "Kappadokien", "Karafuto", "Karakorum", "Karaman", "Karantanien", "Karatschi", "Karmanien", "Kärnten", "Kartal", "Kasachische SSR", "Kasan", "Kaschgarien", "Kaschira", "Kashiwa", "Kassala", "Katsushika", "Kaukasien", "Kaukasus", "Kawagoe", "Kawaguchi", "Kawasaki", "Keetmanshoop", "Kensington", "Khartum", "Kiew", "Kigali", "Kilikien", "Kimberley", "Kindia", "Kingston", "Kirgisische SSR", "Kisarazu", "Kita", "Klin", "Kobdo", "Köln", "Kolomna", "Kommunarka", "Konstantinopel", "Korea", "Kōtō", "Krain", "Krasnodar", "Krasnojarsk", "Kreml", "Krems", "Kreta", "Krim", "Kroatien-Slawonien", "Küçükçekmece", "Kufra", "Kumagaya", "Kumasi", "Kunzewo", "Küstenland", "Kutaissi", "KwaZulu-Natal", "Kyrene", "Kyushu", "La Défense", "Ladispoli", "Lagos", "Lambeth", "Landstraße", "Langobardien", "Lappland", "Latina", "Le Marais", "Lefortowo", "Leningrad", "Leopoldstadt", "Lettische SSR", "Lewisham", "Libya", "Lichtenberg", "Liesing", "Liguria", "Limpopo", "Lindi", "Litauische SSR", "Livland", "Ljublino", "Lombardei", "Louisiana", "Louvre", "Lübben", "Luckenwalde", "Lusitania", "Luton", "Luxor", "Luzern", "Lydien", "Lyon", "Macedonia", "Machatschkala", "Machida", "Madras", "Magadan", "Maghreb", "Magliana", "Mähren", "Maidstone", "Maine", "Maisons-Alfort", "Makran", "Malakal", "Malaya", "Malkara", "Managua", "Mandschurei", "Manhattan", "Mantes-la-Jolie", "Maputo", "Maranhão", "Margareten", "Mariahilf", "Marjino", "Marzahn-Hellersdorf", "Mato Grosso", "Maun", "Mauretania", "Meaux", "Mecklenburg", "Mecklenburg-Vorpommern", "Medien", "Meguro", "Meidling", "Meißen", "Mekele", "Melk", "Melun", "Mentougou", "Merauke", "Merton", "Merw", "Mesopotamien", "Mexiko-Stadt", "Militärverwaltung Belgien und Nordfrankreich", "Militärverwaltung Kaukasus", "Militärverwaltung Mitte", "Militärverwaltung Nord", "Militärverwaltung Süd", "Milton Keynes", "Minas Gerais", "Minato", "Mindanao", "Minnesota", "Mistelbach", "Mitino", "Mitte", "Mittelcelebes", "Mitteljava", "Mittelkongo", "Miyun", "Moesia", "Moldauische SSR", "Montana", "Monte Mario", "Monterotondo", "Monti", "Montmartre", "Montparnasse", "Montreuil", "Montrouge", "Morea", "Morristown", "Moschaisk", "Moskau", "Mossul", "Moxico", "Mpumalanga", "Murmansk", "Nachitschewan", "Nadschd", "Nakano", "Naltschik", "Nampula", "Nanking-China", "Nanterre", "Narita", "Nassau", "Neapel", "Neapolis", "Nemours", "Nerima", "Neu-Mexiko", "Neubau", "Neubritannien", "Neuenburg", "Neuengland", "Neufundland", "Neugranada", "Neuguinea", "Neuilly", "Neukölln", "Neunkirchen", "Neupommern", "Neuruppin", "Neurussland", "Neuspanien", "Neustrien", "New Brunswick", "New City", "New York", "Newark", "Newbury", "Newham", "Niamey", "Niederösterreich", "Ninghe", "Nizza", "Njassaland", "Noginsk", "Nordchina", "Nordgrönland", "Nordirland", "Nordkap", "Nordkaukasus", "Nordspanien", "Nordsumatra", "Nordterritorium", "Nordwest", "Nordwest-Territorien", "Noricum", "Northumbria", "Nouakchott", "Nowaja Semlja", "Nowgorod", "Nueva Vizcaya", "Nuevo León", "Nukus", "Numidia", "Nunavut", "Oaxaca", "Oberösterreich", "Oberschlesien", "Oberungarn", "Obervolta", "Odawara", "Omsk", "Oral", "Oranienburg", "Orechowo-Sujewo", "Orenburg", "Orly", "Osaka", "Osch", "Ostankino", "Ostborneo", "Ostgrönland", "Ostia", "Ostiense", "Ostjava", "Ostkap", "Ostkarelien", "Ostmark", "Ostpreußen", "Ostsibirien", "Osttirol", "Ōta", "Otradnoje", "Ottakring", "Ouagadougou", "Ovamboland", "Palaestina", "Palestrina", "Pandschab", "Pankow", "Pannonia", "Pantin", "Papua", "Papua-Küste", "Parioli", "Parthien", "Passy", "Patala", "Paterson", "Peking", "Pendik", "Penzing", "Perleberg", "Perm", "Pernambuco", "Persien", "Persis", "Phrygien", "Piauí", "Pinggu", "Podolien", "Podolsk", "Pomezia", "Pommern", "Pontoise", "Pontus", "Port Sudan", "Port-au-Prince", "Porto", "Portugiesisch-Guinea", "Posen", "Potsdam", "Prärie", "Prati", "Prenestino", "Prenzlau", "Presnja", "Primorje", "Pritzwalk", "Provins", "Puebla", "Qaraghandy", "Qinghai", "Quartier Latin", "Queens", "Quintana Roo", "Quito", "Qyzylorda", "Raetia", "Rambouillet", "Ravenna", "Reading", "Redbridge", "Reichskommissariat Niederlande", "Reichskommissariat Norwegen", "Reichskommissariat Ostland", "Reichskommissariat Ukraine", "Reinickendorf", "Rheinland", "Rheinland-Pfalz", "Rheinpfalz", "Rhodesien", "Riau", "Richmond", "Rieti", "Rio de Janeiro", "Río de la Plata", "Rio Grande do Sul", "Riverhead", "Rjasan", "Rosny-sous-Bois", "Ruanda-Urundi", "Rudolfsheim-Fünfhaus", "Rum-Sultanat", "Rumelien", "Russische SFSR", "Saarland", "Sachsen-Anhalt", "Sagamihara", "Sahara", "Saint-Denis", "Saint-Maur", "Saitama", "Saloniki", "Salzburg", "Samara", "Samarkand", "Samoskworetschje", "San José", "San Lorenzo", "San Salvador", "Sankt Petersburg", "Santa Catarina", "Santiago", "Santo Domingo", "São Paulo", "Sardinia", "Sardinien", "Sarıyer", "Şarköy", "Schatura", "Scheibbs", "Schlesien", "Schonen", "Schwaben", "Schwyz", "Semei", "Senftenberg", "Septimanien", "Seram", "Sergijew Possad", "Serpuchow", "Setagaya", "Sevran", "Shaanxi", "Shandong", "Shanghai", "Shanxi", "Shibuya", "Shijingshan", "Shinagawa", "Shinjuku", "Shunyi", "Shymkent", "Sibir", "Sibirien", "Sichuan", "Sicilia", "Siebenbürgen", "Şile", "Silivri", "Simmering", "Sinai", "Sinaloa", "Sind", "Şişli", "Sistan", "Sivas", "Sizilien", "Smyrna", "Sofala", "Sogdien", "Sokolniki", "Somaliland", "Somerville", "Song-Südchina", "Sonora", "Sora", "Sotschi", "Southend", "Southwark", "Spandau", "Spania", "Spanische Mark", "Spitzbergen", "Spoleto", "St Albans", "St. Gallen", "St. Pölten", "Stalingrad", "Stamford", "Staten Island", "Station Belgrano II", "Station Byrd", "Station Casey", "Station Concordia", "Station Davis", "Station Dumont d'Urville", "Station Esperanza", "Station Halley", "Station Kunlun", "Station Mawson", "Station McMurdo", "Station Neumayer", "Station Nowolasarewskaja", "Station Rothera", "Station Syowa", "Station Troll", "Station Wostok", "Stawropol", "Steglitz-Zehlendorf", "Steiermark", "Steppengouvernement", "Stevenage", "Südafrikanische Union", "Südaustralien", "Südborneo", "Südcelebes", "Südchina", "Sudetenland", "Südfrankreich", "Südinsel", "Südsumatra", "Suginami", "Sultanbeyli", "Sumatra", "Sumbawa", "Sumida", "Surinam", "Susiana", "Sutton", "Syria", "Tabora", "Tachikawa", "Tadschikische SSR", "Taganka", "Taimyr", "Taitō", "Tanganjika", "Tarquinia", "Taschkent", "Tatarische ASSR", "Tatarstan", "Tegucigalpa", "Tekirdağ", "Temeschwar", "Tempelhof-Schöneberg", "Termez", "Terracina", "Tessin", "Testaccio", "Tete", "Thebais", "Thiès", "Thracia", "Thrakien", "Thurgau", "Thüringen", "Tianjin", "Tiburtino", "Tiflis", "Timbuktu", "Timor", "Tirol", "Tivoli", "Tocharistan", "Tokorozawa", "Tongzhou", "Tonkin", "Toshima", "Toskana", "Tower Hamlets", "Transkaspien", "Transoxanien", "Trapezunt", "Trastevere", "Treptow-Köpenick", "Tripolitana", "Tripolitanien", "Troizk", "Tscherjomuschki", "Tschukotka", "Tucumán", "Tulln", "Tunis", "Turkestan", "Türkmenabat", "Turkmenische SSR", "Tuschino", "Tuscolano", "Tuzla", "Twer", "Ubangi-Schari", "Ukrainische SSR", "Ümraniye", "Untersteiermark", "Ural", "Uri", "Usbekische SSR", "Üsküdar", "Utah", "Valencia", "Vatikan", "Velletri", "Venetien", "Veracruz", "Versailles", "Victoria", "Villejuif", "Vincennes", "Virginia", "Viterbo", "Vogelkop", "Vorarlberg", "Waadt", "Währing", "Waidhofen an der Thaya", "Walachei", "Waldviertel", "Wallis", "Waltham Forest", "Wandsworth", "Wartheland", "Wau", "Weißrussland", "Westaustralien", "Westborneo", "Westfalen", "Westjava", "Westkanada", "Westkap", "Westminster", "Westnorwegen", "Westsibirien", "Westsumatra", "White Plains", "Wieden", "Wien", "Wiener Neustadt", "Windhoek", "Wladikawkas", "Wladimir", "Wnukowo", "Wojwodina", "Woking", "Wolga", "Wolgabulgarien", "Wolokolamsk", "Wuqing", "Württemberg", "Xicheng", "Xinjiang", "Yalova", "Yamoussoukro", "Yanqing", "Yokohama", "Yokosuka", "Yonkers", "Yorkshire", "Yucatán", "Yunnan", "Zelenograd", "Zentralaustralien", "Zentralborneo", "Zentralmaghreb", "Zhejiang", "Zhili", "Zürich", "Zwettl"]);
  it('match every nation spawn of every map, or the name is on the allow-list', () => {
    const unmatched = new Set<string>();
    for (const p of PRESETS) for (const s of p.spawns) if (s.kind === 'nation' && !s.flag && !flagFor(s.name)) unmatched.add(s.name);
    expect([...unmatched].sort()).toEqual([...NO_PRESET].sort());
  });
});

describe('factions of a map', () => {
  const nations = (g: ReturnType<typeof createGame>) => g.factions.filter((f) => f.type === 'AI_NATION');
  it('carry their name and flag on a standard preset', () => {
    const pack = PRESETS.find((p) => p.id === 'Europe')!;
    const proj = new GridProjection(pack.bbox, 256);
    const g = createGame(pack, proj, new Uint8Array(proj.width * proj.height).fill(Terrain.PLAINS), 1);
    const de = nations(g).find((f) => f.name === 'Deutschland')!;
    expect(de.flag).toBe('de');
    for (const f of nations(g)) expect(f.flag, f.name).toBe(flagFor(f.name) ?? null);
  });

  it('flies the flag of the time for the Reich, none for its occupation administrations', () => {
    const pack = PRESETS.find((p) => p.id === 'GermanReich')!;
    expect(pack.spawns[0]).toMatchObject({ name: 'Deutsches Reich', strength: 4 });
    expect(flagFor('Deutsches Reich')).toBe('h-german-reich');
    for (const s of pack.spawns.slice(1).filter((s) => /Reich|Generalgouvernement|Militärverwaltung|Böhmen|Protektorat|Bezirk/.test(s.name))) expect(s.flag ?? flagFor(s.name), s.name).toBeUndefined();
  });

  it('fly no flag of today on a map from before 1700', () => {
    expect([flagFor('Ägypten'), flagFor('Ägypten', -323), flagFor('Ägypten', 1683), flagFor('Syrien', -500)]).toEqual(['eg', 'h-egypt', undefined, undefined]);
    expect(flagFor('Römisches Reich', 117)).toBe('h-rome');
  });

  it('carry their colony flags on Mars', () => {
    const pack = PRESETS.find((p) => p.id === 'Mars')!;
    expect(validateMapPack(pack)).toEqual([]);
    const proj = new GridProjection(pack.bbox, pack.grid.width);
    const g = createGame(pack, proj, generatePlanet('mars', proj.width, proj.height, 1), 7);
    const ns = nations(g);
    expect(ns.length).toBeGreaterThan(5);
    for (const f of ns) expect(f.flag, f.name).toMatch(/^f-/);
    expect(ns.map((f) => f.name)).toContain('Tharsis');
    expect(g.cities).toEqual([]); // no Paris on Mars
  });

  it('give a custom pack with a plain theme its spawn names, and a flag where a preset matches', () => {
    const pack: MapPackDefinition = {
      id: 'custom', name: 'Eigene', bbox: FANTASY_BBOX, theme: 'plain', zoom: { min: 1, max: 6 }, grid: { width: 128 }, terrain: { type: 'osm' },
      spawns: [{ name: 'Hanse', lngLat: [-40, 0], kind: 'nation' }, { name: 'Neuland', lngLat: [40, 0], kind: 'nation' }], randomTribes: 0,
    };
    expect(validateMapPack(pack)).toEqual([]);
    const proj = new GridProjection(pack.bbox, 128);
    const g = createGame(pack, proj, new Uint8Array(proj.width * proj.height).fill(Terrain.PLAINS), 1);
    expect(nations(g).map((f) => [f.name, f.flag])).toEqual([['Hanse', 'h-hanse'], ['Neuland', null]]);
  });
});

describe('new doctrines', () => {
  const rigged = (doctrine: string) => {
    const g = world(60, 30);
    const f = human(g, 10, 15);
    f.bonus = bonusOf(doctrine);
    return { g, f };
  };
  const base = rigged('industry');

  it('airpower makes airfields and air units 20 % cheaper', () => {
    const { g, f } = rigged('airpower');
    const field = buildingRegistry.get('Airfield')!;
    expect(price(g, f.id, field)).toBe(price(base.g, base.f.id, field) * 0.8);
    const bomber = unitRegistry.get('Bomber')!;
    expect(unitCost(g, f.id, bomber)).toBe(bomber.cost * 0.8);
    expect(unitCost(g, f.id, unitRegistry.get('Missile')!)).toBe(unitRegistry.get('Missile')!.cost);
  });

  it('missile makes silos and missiles 15 % cheaper', () => {
    const { g, f } = rigged('missile');
    const silo = buildingRegistry.get('MissileSilo')!;
    expect(price(g, f.id, silo)).toBe(price(base.g, base.f.id, silo) * 0.85);
    const m = unitRegistry.get('Missile')!;
    expect(unitCost(g, f.id, m)).toBe(m.cost * 0.85);
    expect(unitCost(g, f.id, unitRegistry.get('Bomber')!)).toBe(unitRegistry.get('Bomber')!.cost);
    expect(build(g, f.id, 'Airfield', at(g, 10, 15))).toBe('ok');
    expect(price(g, f.id, buildingRegistry.get('Airfield')!)).toBe(price(base.g, base.f.id, buildingRegistry.get('Airfield')!) * 1.5);
  });

  it('trade pays 30 % more from a trade agreement', () => {
    const income = (doctrine: string) => {
      const g = world(80, 30);
      const a = human(g, 10, 15);
      const b = human(g, 60, 15, 'B');
      a.bonus = bonusOf(doctrine);
      g.step();
      const before = [a.income, b.income];
      g.diplo.propose(g, a.id, b.id, 'TradeAgreement');
      g.diplo.accept(g, b.id, a.id, 'TradeAgreement');
      run(g, 10);
      return [a.income - before[0], b.income - before[1]];
    };
    const [plain, other] = income('industry');
    expect(plain).toBeCloseTo(TRADE_INCOME);
    const [trader, partner] = income('trade');
    expect(trader).toBeCloseTo(TRADE_INCOME * 1.3);
    expect(partner).toBeCloseTo(other);
  });
});
