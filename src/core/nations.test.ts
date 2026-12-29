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

  it('cover four categories, with the ancient states and one colony per planet nation', () => {
    const count = (c: string) => NATION_PRESETS.filter((p) => p.category === c).length;
    expect(count('ancient')).toBe(14);
    const names = (k: 'mars' | 'moon') => PLANET_SITES[k].filter((s) => s.kind === 'nation').map((s) => s.name);
    expect(count('fantasy')).toBe(names('mars').length + names('moon').length);
    for (const n of [...names('mars'), ...names('moon')]) expect(flagFor(n), n).toBe(`f-${n.toLowerCase().replace(/ /g, '-')}`);
  });

  it('show up with a picture only once a file named after the id exists (modern states always)', () => {
    for (const p of NATION_PRESETS.filter((p) => p.category === 'modern')) expect(flagUrl(p.id), p.id).toBeTruthy();
    expect(flagUrl('h-rome')).toBeTruthy();
    expect(flagUrl('h-egypt')).toBeUndefined();
  });

  it('use every doctrine at least once', () => {
    for (const d of doctrineRegistry.list()) expect(NATION_PRESETS.some((p) => p.doctrine === d.id), d.id).toBe(true);
  });

  // Regions, provinces and states without a flag in the library: they deliberately get a generated one. A new gap fails this test.
  // prettier-ignore
  const NO_PRESET = new Set<string>(["Aargau", "Abiko", "Abomey", "Abuja", "Adachi", "Addis Abeba", "Aelia Capitolina", "Agadez", "Agram", "Alaska", "Albano", "Aleppo", "Alexandria", "Algier", "Alma-Ata", "Almaliq", "Almaty", "Alsergrund", "Amsterdam", "Andalusien", "Angora", "Antiochia", "Antony", "Anzio", "Aprilia", "Aqtöbe", "Aquitanien", "Arakawa", "Arbat", "Archangelsk", "Ardea", "Arizona", "Armenien", "Arnavutköy", "Aschgabat", "Aserbaidschan", "Asmara", "Asnières", "Assuan", "Astana", "Atakpamé", "Atar", "Ataşehir", "Athen", "Athenae", "Aubervilliers", "Auckland", "Augusta Treverorum", "Aulnay-sous-Bois", "Avcılar", "Aşgabat", "Babuschkinskij", "Baden-Württemberg", "Bagdad", "Baikal", "Baja California", "Baku", "Bakırköy", "Bamako", "Banjul", "Barking", "Barnet", "Basel", "Baskenland", "Basra", "Bastille", "Batavia", "Batignolles", "Batumi", "Bayern", "Başakşehir", "Belgrad", "Belleville", "Belmopan", "Bercy", "Bergen", "Berlin", "Bern", "Bexley", "Beykoz", "Beyoğlu", "Beşiktaş", "Bhutan", "Bischkek", "Bissau", "Bo", "Bobigny", "Bolgar", "Bombay", "Bordeaux", "Botswana", "Boulogne-Billancourt", "Bracciano", "Brandenburg", "Bremen", "Brent", "Breslau", "Bretagne", "Brigittenau", "Bromley", "Bronx", "Brooklyn", "Brünn", "Brüssel", "Buchara", "Buda", "Budapest", "Bujumbura", "Bukarest", "Bulawayo", "Bunkyō", "Burdigala", "Burgenland", "Burgund", "Burkina Faso", "Bursa", "Busan", "Butowo", "Byzantium", "Büyükçekmece", "Caesarea", "Camagüey", "Camden", "Carthago", "Centre", "Centro Storico", "Cerveteri", "Chamowniki", "Champigny", "Changchun", "Changping", "Changsha", "Chaoyang", "Charkow", "Charlottenburg-Wilmersdorf", "Chengdu", "Chiapas", "Chiba", "Chichibu", "Chihuahua", "Chimki", "Chiwa", "Chiyoda", "Chudschand", "Chūō", "City of London", "Civitavecchia", "Clamart", "Clichy", "Colombes", "Colombo", "Colonia Agrippina", "Colorado", "Corduba", "Cornwall", "Croydon", "Créteil", "Czernowitz", "Damaskus", "Danzig", "Daxing", "Debrezin", "Delhi", "Dire Dawa", "Dnipro", "Donaustadt", "Dongcheng", "Dongola", "Dresden", "Dublin", "Duschanbe", "Döbling", "EUR", "Ealing", "Edirne", "Edogawa", "El Fasher", "Elfenbeinküste", "Elsass", "Enfield", "Enugu", "Ephesus", "Eritrea", "Erzurum", "Esenyurt", "Eswatini", "Eyüp", "Fangshan", "Fatih", "Favoriten", "Fengtai", "Fergana", "Fernost", "Fiume", "Fiumicino", "Florida", "Floridsdorf", "Frankfurt", "Frascati", "Freiburg", "Freistaat", "Friedrichshain-Kreuzberg", "Frunse", "Fujian", "Fukuoka", "Funabashi", "Fuzhou", "Gaborone", "Gabun", "Galicien", "Gandscha", "Gansu", "Gauteng", "Gbarnga", "Genf", "Gennevilliers", "Georgia", "Georgien", "Gonder", "Gotland", "Graubünden", "Graz", "Greenwich", "Grosny", "Guangdong", "Guatemala-Stadt", "Guidonia", "Gulu", "Hachiōji", "Hackensack", "Hackney", "Haidian", "Hamburg", "Hammersmith", "Hangzhou", "Hannover", "Hanoi", "Harare", "Haringey", "Harrow", "Hauts-de-France", "Havanna", "Havering", "Hawaii", "Heilongjiang", "Hempstead", "Herat", "Hernals", "Hessen", "Hietzing", "Hillingdon", "Hoboken", "Hokkaido", "Hongkong", "Hounslow", "Huairou", "Hubei", "Hyderabad", "Ili", "Illinois", "Innere Mongolei", "Innere Stadt", "Innsbruck", "Irkutsk", "Islington", "Ismailowo", "Issy-les-Moulineaux", "Itabashi", "Ivry", "Jakutien", "Jakutsk", "Jalisco", "Jassy", "Jemen", "Jerewan", "Jersey City", "Jerusalem", "Jimma", "Jinan", "Johannesburg", "Jordanien", "Josefstadt", "Juba", "Juschno-Sachalinsk", "Kadıköy", "Kaesong", "Kaffa", "Kaifeng", "Kairo", "Kalifornien", "Kalkutta", "Kamakura", "Kambodscha", "Kamenez", "Kamerun", "Kampala", "Kamtschatka", "Kanada-West", "Kanaren", "Kano", "Kansas", "Kanton", "Kapstadt", "Karakorum", "Karatschi", "Kartal", "Kasan", "Kaschgar", "Kashiwa", "Kassala", "Katalonien", "Katar", "Katsushika", "Kaukasus", "Kaunas", "Kawagoe", "Kawaguchi", "Kawasaki", "Kensington", "Khanbaliq", "Khartum", "Kiew", "Kigali", "Kimberley", "Kindia", "Kingston", "Kisarazu", "Kischinjow", "Kita", "Klausenburg", "Kobdo", "Kommunarka", "Konstantinopel", "Konya", "Kopenhagen", "Korsika", "Krakau", "Krasnodar", "Krasnojarsk", "Kreml", "Kuala Lumpur", "Kumagaya", "Kumasi", "Kunming", "Kunzewo", "Kutaissi", "Kuwait", "KwaZulu-Natal", "Kyushu", "Kärnten", "Köln", "Königsberg", "Küçükçekmece", "Kōtō", "La Défense", "Ladispoli", "Lagos", "Laibach", "Lambeth", "Landstraße", "Lanzhou", "Laos", "Lappland", "Le Marais", "Lefortowo", "Lemberg", "Leningrad", "Leopoldstadt", "Lesotho", "Lewisham", "Lhasa", "Libanon", "Lichtenberg", "Liesing", "Limpopo", "Linz", "Ljublino", "Lombardei", "Londinium", "London", "Louisiana", "Louvre", "Lugdunum", "Luxemburg", "Luxor", "Luzern", "Lyon", "Machatschkala", "Machida", "Madras", "Magadan", "Magliana", "Maisons-Alfort", "Malakal", "Managua", "Manhattan", "Manila", "Maputo", "Margareten", "Mariahilf", "Marjino", "Marzahn-Hellersdorf", "Maun", "Mauretanien", "Mecklenburg-Vorpommern", "Medina", "Mediolanum", "Meguro", "Meidling", "Mekele", "Mekka", "Memel", "Mentougou", "Merton", "Merw", "Mexiko-Stadt", "Minato", "Minnesota", "Minsk", "Mitino", "Mitte", "Miyun", "Montana", "Monte Mario", "Monterotondo", "Monti", "Montmartre", "Montparnasse", "Montreuil", "Montrouge", "Mosambik", "Moskau", "Mossul", "Mpumalanga", "Mukden", "Murmansk", "München", "Nachitschewan", "Nairobi", "Nakano", "Naltschik", "Namibia", "Nampula", "Nanjing", "Nanterre", "Narita", "Nassau", "Neapel", "Nerima", "Neubau", "Neuenburg", "Neuengland", "Neuilly", "Neukölln", "New South Wales", "New York", "Newark", "Newham", "Niamey", "Niedersachsen", "Niederösterreich", "Niger", "Nizza", "Nordirland", "Nordkap", "Nordrhein-Westfalen", "Nordterritorium", "Nordwest", "Normandie", "Northumbria", "Nouakchott", "Nowgorod", "Nowosibirsk", "Nuevo León", "Nukus", "Nürnberg", "Oaxaca", "Oberösterreich", "Odawara", "Ohio", "Okzitanien", "Oman", "Omsk", "Oral", "Orenburg", "Orly", "Osaka", "Osch", "Oslo", "Ostankino", "Ostia", "Ostiense", "Ostkap", "Osttimor", "Osttirol", "Otradnoje", "Ottakring", "Ottawa", "Ouagadougou", "Ovamboland", "Palestrina", "Pankow", "Pantin", "Parioli", "Paris", "Passy", "Paterson", "Pays de la Loire", "Peking", "Pendik", "Penzing", "Perm", "Perth", "Peschawar", "Petra", "Piemont", "Pinggu", "Pjöngjang", "Pomezia", "Port Sudan", "Port-au-Prince", "Porto", "Posen", "Prag", "Prati", "Prenestino", "Presnja", "Pressburg", "Provence", "Prärie", "Puebla", "Puerto Rico", "Qaraghandy", "Qinghai", "Quartier Latin", "Queens", "Queensland", "Quintana Roo", "Québec", "Qyzylorda", "Rabaul", "Rangun", "Redbridge", "Reinickendorf", "Rheinland", "Rheinland-Pfalz", "Richmond", "Riga", "Rjasan", "Roma", "Rosny-sous-Bois", "Rostow", "Rudolfsheim-Fünfhaus", "Saarland", "Sachsen", "Sachsen-Anhalt", "Sagamihara", "Saigon", "Saint-Denis", "Saint-Maur", "Saitama", "Salisbury", "Saloniki", "Salzburg", "Samara", "Samarkand", "Sambia", "Samoskworetschje", "San José", "San Lorenzo", "San Salvador", "Sankt Petersburg", "Santiago", "Sapporo", "Sarai", "Sarajevo", "Sardinien", "Sarmizegetusa", "Sarıyer", "Schleswig-Holstein", "Schonen", "Schottland", "Schwyz", "Semei", "Seoul", "Setagaya", "Sevran", "Shaanxi", "Shandong", "Shangdu", "Shanghai", "Shenyang", "Shibuya", "Shijingshan", "Shinagawa", "Shinjuku", "Shunyi", "Shymkent", "Sibir", "Sibirien", "Sichuan", "Silivri", "Simbabwe", "Simmering", "Sinai", "Sinaloa", "Singapur", "Sirmium", "Sizilien", "Smolensk", "Smyrna", "Sofala", "Sofia", "Sokolniki", "Somalia", "Sonora", "Sotschi", "Southwark", "Spandau", "St. Gallen", "Stalingrad", "Staten Island", "Station Belgrano II", "Station Byrd", "Station Casey", "Station Concordia", "Station Davis", "Station Dumont d'Urville", "Station Esperanza", "Station Halley", "Station Kunlun", "Station Mawson", "Station McMurdo", "Station Neumayer", "Station Nowolasarewskaja", "Station Rothera", "Station Syowa", "Station Troll", "Station Wostok", "Stawropol", "Steglitz-Zehlendorf", "Steiermark", "Stettin", "Straßburg", "Suginami", "Sultanbeyli", "Sumida", "Sutton", "Suzhou", "Swerdlowsk", "Sydney", "Südaustralien", "Südinsel", "Südsudan", "Tachikawa", "Taganka", "Tainan", "Taipeh", "Taitō", "Taiwan", "Tallinn", "Tarraco", "Taschkent", "Tasmanien", "Tatarstan", "Tegucigalpa", "Temeswar", "Tempelhof-Schöneberg", "Tennessee", "Termez", "Tessin", "Testaccio", "Tete", "Texas", "Thessalonica", "Thiès", "Thurgau", "Thüringen", "Tibet", "Tiburtino", "Tiflis", "Timbuktu", "Tirol", "Tivoli", "Tokio", "Tokorozawa", "Tongzhou", "Toshima", "Toskana", "Tower Hamlets", "Trapezunt", "Trastevere", "Treptow-Köpenick", "Triest", "Tripolis", "Troizk", "Trondheim", "Tschad", "Tscherjomuschki", "Tschukotka", "Tunesien", "Tunis", "Tuschino", "Tuscolano", "Tuzla", "Twer", "Täbris", "Türkmenabat", "Uganda", "Ural", "Urga", "Urgentsch", "Uri", "Utah", "Valencia", "Vatikan", "Velletri", "Venetien", "Veracruz", "Vereinigte Arabische Emirate", "Victoria", "Villejuif", "Vilnius", "Vincennes", "Virginia", "Vorarlberg", "Waadt", "Waldviertel", "Wales", "Wallis", "Waltham Forest", "Wandsworth", "Warschau", "Washington", "Wau", "Wellington", "Westaustralien", "Westkap", "Westminster", "Westnorwegen", "White Plains", "Wieden", "Wien", "Windhoek", "Wladikawkas", "Wladimir", "Wladiwostok", "Wnukowo", "Wolga", "Wuchang", "Währing", "Xi'an", "Xicheng", "Xinjiang", "Yamoussoukro", "Yanqing", "Yokohama", "Yokosuka", "Yonkers", "Yorkshire", "Yucatán", "Yunnan", "Zelenograd", "Zentralafrika", "Zentralaustralien", "Zürich", "Çatalca", "Çekmeköy", "Île-de-France", "Ümraniye", "Üsküdar", "Ōta", "Şile", "Şişli"]);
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

  it('carry their colony flags on Mars', () => {
    const pack = PRESETS.find((p) => p.id === 'Mars')!;
    expect(validateMapPack(pack)).toEqual([]);
    const proj = new GridProjection(pack.bbox, pack.grid.width);
    const g = createGame(pack, proj, generatePlanet('mars', proj.width, proj.height, 1), 7);
    const ns = nations(g);
    expect(ns.length).toBeGreaterThan(5);
    for (const f of ns) expect(f.flag, f.name).toMatch(/^f-/);
    expect(ns.map((f) => f.name)).toContain('Tharsis');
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
