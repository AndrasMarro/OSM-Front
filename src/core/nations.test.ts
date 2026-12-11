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
  const NO_PRESET = new Set<string>(["Aargau", "Adachi", "Aelia Capitolina", "Agram", "Alaska", "Aleppo", "Alexandria", "Algier", "Alma-Ata", "Almaliq", "Andalusien", "Angora", "Antiochia", "Aquitanien", "Arbat", "Archangelsk", "Arizona", "Armenien", "Aschgabat", "Aserbaidschan", "Ataşehir", "Athen", "Athenae", "Auckland", "Augusta Treverorum", "Baden-Württemberg", "Bagdad", "Baikal", "Baku", "Bakırköy", "Barnet", "Basel", "Baskenland", "Basra", "Bastille", "Batavia", "Batignolles", "Bayern", "Bayonne", "Başakşehir", "Belgrad", "Belleville", "Berlin", "Bern", "Beykoz", "Beyoğlu", "Beşiktaş", "Bhutan", "Bombay", "Botswana", "Boulogne-Billancourt", "Brandenburg", "Bremen", "Brent", "Breslau", "Bretagne", "Brigittenau", "Bromley", "Bronx", "Brooklyn", "Brünn", "Buchara", "Buda", "Budapest", "Bukarest", "Burdigala", "Burgenland", "Burgund", "Burkina Faso", "Bursa", "Busan", "Byzantium", "Caesarea", "Camden", "Carthago", "Centre", "Centro Storico", "Chamowniki", "Changchun", "Changping", "Changsha", "Chaoyang", "Charlottenburg-Wilmersdorf", "Chengdu", "Chimki", "Chiyoda", "Chūō", "City of London", "Colombo", "Colonia Agrippina", "Colorado", "Coney Island", "Corduba", "Cornwall", "Croydon", "Créteil", "Czernowitz", "Damaskus", "Danzig", "Daxing", "Debrezin", "Delhi", "Donaustadt", "Dongcheng", "Dresden", "Dublin", "Duschanbe", "Döbling", "EUR", "Ealing", "Edirne", "Edogawa", "Elfenbeinküste", "Elizabeth", "Elsass", "Enfield", "Ephesus", "Eritrea", "Erzurum", "Esenyurt", "Eyüp", "Fatih", "Favoriten", "Fengtai", "Fernost", "Fiume", "Florida", "Floridsdorf", "Flushing", "Frankfurt", "Freiburg", "Friedrichshain-Kreuzberg", "Frunse", "Fujian", "Fukuoka", "Fuzhou", "Gabun", "Galicien", "Gansu", "Genf", "Georgia", "Georgien", "Gotland", "Graubünden", "Graz", "Greenwich", "Grosny", "Guangdong", "Hackney", "Haidian", "Hamburg", "Hammersmith", "Hangzhou", "Hannover", "Hanoi", "Haringey", "Harlem", "Harrow", "Hauts-de-France", "Hawaii", "Heilongjiang", "Herat", "Hessen", "Hietzing", "Hillingdon", "Hokkaido", "Hongkong", "Hubei", "Hyderabad", "Ili", "Illinois", "Innere Mongolei", "Innere Stadt", "Innsbruck", "Irkutsk", "Islington", "Ismailowo", "Issy-les-Moulineaux", "Itabashi", "Ivry", "Jakutien", "Jakutsk", "Jassy", "Jemen", "Jerewan", "Jersey City", "Jerusalem", "Jinan", "Johannesburg", "Jordanien", "Juschno-Sachalinsk", "Kadıköy", "Kaesong", "Kaffa", "Kaifeng", "Kairo", "Kalifornien", "Kalkutta", "Kambodscha", "Kamenez", "Kamerun", "Kamtschatka", "Kanada-West", "Kanaren", "Kansas", "Kanton", "Kapstadt", "Karakorum", "Karatschi", "Kartal", "Kasan", "Kaschgar", "Katalonien", "Katar", "Katsushika", "Kaukasus", "Kawasaki", "Khanbaliq", "Khartum", "Kiew", "Kimberley", "Kingston", "Kischinjow", "Klausenburg", "Klosterneuburg", "Kobdo", "Konstantinopel", "Konya", "Korsika", "Krakau", "Krasnojarsk", "Kreml", "Kuala Lumpur", "Kunming", "Kunzewo", "Kuwait", "Kyushu", "Kärnten", "Köln", "Königsberg", "Küçükçekmece", "Kōtō", "La Défense", "Lagos", "Laibach", "Lambeth", "Landstraße", "Lanzhou", "Laos", "Lappland", "Le Marais", "Lefortowo", "Lemberg", "Leningrad", "Leopoldstadt", "Lewisham", "Lhasa", "Libanon", "Lichtenberg", "Liesing", "Linz", "Ljublino", "Lombardei", "Londinium", "London", "Long Island", "Louisiana", "Lugdunum", "Luxemburg", "Luzern", "Lyon", "Madras", "Magadan", "Magliana", "Manhattan", "Manila", "Marjino", "Marzahn-Hellersdorf", "Mauretanien", "Mecklenburg-Vorpommern", "Medina", "Mediolanum", "Meidling", "Mekka", "Memel", "Mentougou", "Minato", "Minnesota", "Minsk", "Mitte", "Montana", "Monte Mario", "Monti", "Montmartre", "Montparnasse", "Montreuil", "Mosambik", "Moskau", "Mossul", "Mukden", "Murmansk", "Mödling", "München", "Nairobi", "Nakano", "Namibia", "Nanjing", "Nanterre", "Neapel", "Nerima", "Neuenburg", "Neuengland", "Neukölln", "New South Wales", "New York", "Newark", "Newham", "Niedersachsen", "Niederösterreich", "Niger", "Nizza", "Nordirland", "Nordrhein-Westfalen", "Nordterritorium", "Normandie", "Northumbria", "Nowgorod", "Nowosibirsk", "Nürnberg", "Oberösterreich", "Ohio", "Okzitanien", "Oman", "Omsk", "Orenburg", "Osaka", "Ostankino", "Ostiense", "Osttimor", "Osttirol", "Otradnoje", "Ottakring", "Ottawa", "Pankow", "Parioli", "Passy", "Pays de la Loire", "Peking", "Pendik", "Penzing", "Perm", "Perth", "Petra", "Piemont", "Pjöngjang", "Porto", "Posen", "Potsdam", "Prag", "Prati", "Prenestino", "Presnja", "Pressburg", "Provence", "Prärie", "Qinghai", "Quartier Latin", "Queens", "Queensland", "Québec", "Rabaul", "Rangun", "Reinickendorf", "Rheinland", "Rheinland-Pfalz", "Richmond", "Riga", "Roma", "Saarland", "Sachsen", "Sachsen-Anhalt", "Saigon", "Saint-Denis", "Salisbury", "Saloniki", "Salzburg", "Samara", "Samarkand", "Sambia", "Samoskworetschje", "San Lorenzo", "Sankt Petersburg", "Sapporo", "Sarai", "Sarajevo", "Sardinien", "Sarmizegetusa", "Sarıyer", "Schleswig-Holstein", "Schonen", "Schottland", "Schwechat", "Schwyz", "Seoul", "Setagaya", "Shaanxi", "Shandong", "Shangdu", "Shanghai", "Shenyang", "Shibuya", "Shijingshan", "Shinagawa", "Shinjuku", "Shunyi", "Sibirien", "Sichuan", "Simbabwe", "Simmering", "Singapur", "Sirmium", "Sizilien", "Smyrna", "Sofia", "Sokolniki", "Somalia", "Southwark", "Spandau", "St. Gallen", "Stalingrad", "Staten Island", "Station Belgrano II", "Station Byrd", "Station Casey", "Station Concordia", "Station Davis", "Station Dumont d'Urville", "Station Esperanza", "Station Halley", "Station Kunlun", "Station Mawson", "Station McMurdo", "Station Neumayer", "Station Nowolasarewskaja", "Station Rothera", "Station Syowa", "Station Troll", "Station Wostok", "Steglitz-Zehlendorf", "Steiermark", "Stettin", "Straßburg", "Sumida", "Suzhou", "Swerdlowsk", "Sydney", "Südaustralien", "Südinsel", "Südsudan", "Taganka", "Tainan", "Taipeh", "Taitō", "Taiwan", "Tallinn", "Tarraco", "Taschkent", "Tasmanien", "Tatarstan", "Temeswar", "Tempelhof-Schöneberg", "Tennessee", "Tessin", "Testaccio", "Texas", "Thessalonica", "Thurgau", "Thüringen", "Tiantongyuan", "Tibet", "Tiburtino", "Tiflis", "Tirol", "Tokio", "Tongzhou", "Toshima", "Toskana", "Tower Hamlets", "Trapezunt", "Trastevere", "Treptow-Köpenick", "Triest", "Tripolis", "Tschad", "Tscherjomuschki", "Tschukotka", "Tunesien", "Tunis", "Tuschino", "Tuscolano", "Täbris", "Uganda", "Ural", "Urga", "Urgentsch", "Uri", "Utah", "Valencia", "Vatikan", "Venetien", "Vereinigte Arabische Emirate", "Versailles", "Victoria", "Vilnius", "Vincennes", "Virginia", "Vorarlberg", "Waadt", "Waldviertel", "Wales", "Wallis", "Wandsworth", "Warschau", "Washington", "Wellington", "Westaustralien", "Westminster", "Westnorwegen", "Wien", "Wladiwostok", "Wolga", "Wuchang", "Xi'an", "Xicheng", "Xinjiang", "Yizhuang", "Yonkers", "Yorkshire", "Yunnan", "Zentralafrika", "Zentralaustralien", "Zürich", "Île-de-France", "Ümraniye", "Üsküdar", "Ōta", "Şişli"]);
  it('match every nation spawn of every map, or the name is on the allow-list', () => {
    const unmatched = new Set<string>();
    for (const p of PRESETS) for (const s of p.spawns) if (s.kind === 'nation' && !flagFor(s.name)) unmatched.add(s.name);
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
