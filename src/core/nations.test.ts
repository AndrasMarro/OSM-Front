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
  const NO_PRESET = new Set<string>(["Aargau", "Aelia Capitolina", "Alaska", "Alexandria", "Alma-Ata", "Andalusien", "Antiochia", "Aquitanien", "Archangelsk", "Arizona", "Armenien", "Aschgabat", "Aserbaidschan", "Athenae", "Auckland", "Augusta Treverorum", "Baden-Württemberg", "Bagdad", "Baikal", "Baku", "Basel", "Baskenland", "Bayern", "Bayonne", "Berlin", "Bern", "Bhutan", "Bombay", "Botswana", "Brandenburg", "Bremen", "Bretagne", "Brigittenau", "Bronx", "Brooklyn", "Burdigala", "Burgenland", "Burgund", "Burkina Faso", "Busan", "Byzantium", "Caesarea", "Carthago", "Centre", "Colombo", "Colonia Agrippina", "Colorado", "Coney Island", "Corduba", "Cornwall", "Delhi", "Donaustadt", "Dublin", "Duschanbe", "Döbling", "Elfenbeinküste", "Elizabeth", "Elsass", "Ephesus", "Eritrea", "Favoriten", "Fernost", "Florida", "Floridsdorf", "Flushing", "Freiburg", "Frunse", "Fujian", "Gabun", "Galicien", "Gansu", "Genf", "Georgia", "Georgien", "Gotland", "Graubünden", "Guangdong", "Hamburg", "Harlem", "Hauts-de-France", "Heilongjiang", "Hessen", "Hietzing", "Hokkaido", "Hongkong", "Hubei", "Hyderabad", "Illinois", "Innere Mongolei", "Innere Stadt", "Irkutsk", "Jakutien", "Jakutsk", "Jemen", "Jerewan", "Jersey City", "Johannesburg", "Jordanien", "Kairo", "Kalifornien", "Kalkutta", "Kambodscha", "Kamerun", "Kamtschatka", "Kanada-West", "Kansas", "Kapstadt", "Karatschi", "Kasan", "Katalonien", "Katar", "Kaukasus", "Khartum", "Kiew", "Kimberley", "Kischinjow", "Klosterneuburg", "Korea", "Korsika", "Krasnojarsk", "Kuwait", "Kyushu", "Kärnten", "Lagos", "Landstraße", "Laos", "Lappland", "Leningrad", "Leopoldstadt", "Libanon", "Liesing", "Lombardei", "Londinium", "London", "Long Island", "Louisiana", "Lugdunum", "Luzern", "Lyon", "Madras", "Magadan", "Manhattan", "Mauretanien", "Mecklenburg-Vorpommern", "Mediolanum", "Meidling", "Minnesota", "Minsk", "Montana", "Mosambik", "Moskau", "Murmansk", "Mödling", "Nairobi", "Namibia", "Neapel", "Neuenburg", "Neuengland", "New South Wales", "New York", "Newark", "Niedersachsen", "Niederösterreich", "Niger", "Nizza", "Nordirland", "Nordrhein-Westfalen", "Nordterritorium", "Normandie", "Northumbria", "Nowosibirsk", "Oberösterreich", "Ohio", "Okzitanien", "Oman", "Omsk", "Osaka", "Osttimor", "Osttirol", "Ottakring", "Ottawa", "Pays de la Loire", "Peking", "Penzing", "Perth", "Petra", "Piemont", "Porto", "Provence", "Prärie", "Qinghai", "Queens", "Queensland", "Québec", "Rangun", "Rheinland", "Rheinland-Pfalz", "Riga", "Roma", "Saarland", "Sachsen", "Sachsen-Anhalt", "Salisbury", "Salzburg", "Sambia", "Sankt Petersburg", "Sardinien", "Sarmizegetusa", "Schleswig-Holstein", "Schonen", "Schottland", "Schwechat", "Schwyz", "Shaanxi", "Shandong", "Shanghai", "Sibirien", "Sichuan", "Simbabwe", "Simmering", "Singapur", "Sirmium", "Sizilien", "Somalia", "St. Gallen", "Stalingrad", "Staten Island", "Station Belgrano II", "Station Byrd", "Station Casey", "Station Concordia", "Station Davis", "Station Dumont d'Urville", "Station Esperanza", "Station Halley", "Station Kunlun", "Station Mawson", "Station McMurdo", "Station Neumayer", "Station Nowolasarewskaja", "Station Rothera", "Station Syowa", "Station Troll", "Station Wostok", "Steiermark", "Swerdlowsk", "Sydney", "Südaustralien", "Südinsel", "Südsudan", "Taiwan", "Tallinn", "Tarraco", "Taschkent", "Tasmanien", "Tatarstan", "Tennessee", "Tessin", "Texas", "Thessalonica", "Thurgau", "Thüringen", "Tibet", "Tiflis", "Tirol", "Toskana", "Tschad", "Tschukotka", "Tunesien", "Turkmenistan", "Uganda", "Ural", "Uri", "Utah", "Valencia", "Venetien", "Vereinigte Arabische Emirate", "Victoria", "Vilnius", "Virginia", "Vorarlberg", "Waadt", "Waldviertel", "Wales", "Wallis", "Washington", "Wellington", "Westaustralien", "Westnorwegen", "Westpapua", "Wien", "Wladiwostok", "Wolga", "Xinjiang", "Yonkers", "Yorkshire", "Yunnan", "Zentralafrika", "Zentralaustralien", "Zürich", "Île-de-France"]);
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
