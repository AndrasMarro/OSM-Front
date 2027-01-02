import { describe, expect, it } from 'vitest';
import placesEn from '../assets/places-en.json';
import type { Division } from '../core/maps/division';
import { buildingRegistry, CITY_TIERS } from '../core/buildings';
import { REAL_CITIES } from '../core/maps/cities';
import { planetBook } from '../core/maps/names';
import { PLANET_SITES } from '../core/maps/planets';
import { PRESETS } from '../core/maps/presets';
import { doctrineRegistry } from '../core/nation';
import { NATION_PRESETS } from '../core/nation-presets';
import { rulerRegistry } from '../core/rulers';
import { unitRegistry } from '../core/units';
import { THEMES } from '../render/themes';
import { englishName } from './index';
import { NAMES_EN } from './names.en';
import { mergeNames } from './places';

const GERMAN = /[äöüÄÖÜß]|[Rr]eich|[Rr]epublik|Kaiser|König|Fürsten|Clans|[Ss]tämme|land\b|Nord|Süd|Ost|West|Insel|ische[nr]?\b|SSR|\b(und|der|von|mit)\b|Horde|Bund\b|Station |Khanat|Kalifat|Sultanat|Dynastie|tum\b|ien\b/;

/** The same in both languages, although they look German. */
// prettier-ignore
const SAME = new Set(['Western', 
  'Thailand', 'Baden-Württemberg', 'Maryland', 'Queensland', 'Western Australia', 'England', 'Auckland', 'Gotland', 'Burgenland', 'Saarland', 'Somaliland', 'Landstraße', 'Rudolfsheim-Fünfhaus', 'Währing', 'Döbling', 'St. Pölten', 'Gänserndorf', 'Waidhofen an der Thaya', 'Staten Island', 'Westminster', 'Tempelhof-Schöneberg', 'Neukölln', 'Treptow-Köpenick', 'Brandenburg an der Havel', 'Eisenhüttenstadt', 'Lübben', 'Ostiense', 'Ostia', 'Ostankino', 'Üsküdar', 'Kadıköy', 'Eyüp', 'Bakırköy', 'Ümraniye', 'Küçükçekmece', 'Arnavutköy', 'Büyükçekmece', 'Çekmeköy', 'Çerkezköy', 'Gölcük', 'Şarköy', 'Reichskommissariat Ukraine', 'Reichskommissariat Ostland', 'Ostmark', 'Sudetenland', 'Ovamboland', 'Camagüey', 'Aqtöbe', 'Türkmenabat', 'Württemberg', 'Holland', 'Kaiser', 'Mare Cognitum', 'Stöfler', 'Schrödinger', 'Rowland', 'Ürümqi', 'Ostrava', 'Malmö', 'New Ireland', 'Port Hedland', 'Mühlviertel', 'Shetland', 'Öskemen', 'Türkistan', 'Osnabrück', 'Würzburg', 'Western Bahr el Ghazal', 'Western Equatoria', 'Kittilä', 'Nordland', 'Nord-Trøndelag', 'Jämtland', 'Västerbotten', 'Västernorrland', 'Oppland', 'Gävleborg', 'Örebro', 'Hordaland', 'Västra Götaland', 'Linköping', 'Jönköping', 'Mashonaland West', 'Mashonaland Central', 'Mashonaland East', 'Matabeleland North', 'Manicaland', 'North West', 'Matabeleland South', 'Berner Oberland',
]);

const registries = [
  ...NATION_PRESETS.map((p) => p.name),
  ...PRESETS.flatMap((p) => [p.name, ...p.spawns.map((s) => s.name)]),
  ...Object.values(PLANET_SITES).flat().map((s) => s.name),
  ...(['mars', 'moon'] as const).flatMap((p) => [...planetBook(p).countries, ...planetBook(p).towns.map((t) => t[0])]),
  ...REAL_CITIES.map((c) => c[0]),
  ...buildingRegistry.list().map((b) => b.name),
  ...unitRegistry.list().map((u) => u.name),
  ...doctrineRegistry.list().flatMap((d) => [d.name, d.text]),
  ...rulerRegistry.list().map((r) => r.name),
  ...Object.values(CITY_TIERS).map((t) => t.label),
  ...Object.values(THEMES).flatMap((t) => [t.label, ...t.names]),
];

/** Provinces and regions of the boards cut along real borders. */
const boards = Object.values(import.meta.glob<Division>('../assets/boards/*.json', { import: 'default', eager: true })).flatMap((d) => [...d.regions, ...d.provinces.map(([name]) => name)]);

describe('English names', () => {
  it('has an entry for every German-looking name on the boards', () => {
    const missing = [...new Set(boards)].filter((n) => !(n in placesEn) && englishName(n) === n && !SAME.has(n) && !(n in NAMES_EN) && GERMAN.test(n));
    expect(missing).toEqual([]);
  });

  it('has an entry for every German-looking name of the registries', () => {
    const missing = [...new Set(registries)].filter((n) => !(n in NAMES_EN) && !SAME.has(n) && GERMAN.test(n));
    expect(missing).toEqual([]);
  });

  it('numbers the tribes of the map editor', () => {
    expect(['Stamm 1', 'Elite-Stamm 2', 'Stamm Karovel'].map(englishName)).toEqual(['Tribe 1', 'Elite Tribe 2', 'Karovel Tribe']);
  });

  it('keeps every name at 42 characters at most', () => {
    expect(registries.map(englishName).filter((n) => n.length > 42)).toEqual([]);
  });

  it('translates the names the game makes up', () => {
    expect(
      ['Stamm Karovel', 'Karovel-Bergclans', 'Dunmir-Waldkonföderation', 'Tasgor-Eisclans', 'Zanha-Horde', 'Schweiz 2', 'Bayern-Nord', 'München-West II', 'Provinz 7', 'Polen und Litauen', 'Trinidad und Tobago'].map(englishName),
    ).toEqual(['Karovel Tribe', 'Karovel Mountain Clans', 'Dunmir Forest Confederation', 'Tasgor Ice Clans', 'Zanha Horde', 'Switzerland 2', 'Bavaria North', 'Munich West II', 'Province 7', 'Poland and Lithuania', 'Trinidad and Tobago']);
  });

  it('merges the places of the province game without overriding the hand-made names', () => {
    mergeNames(placesEn);
    expect(['Genf', 'Nowosibirsk', 'Norddeutschland', 'Tschad-West'].map(englishName)).toEqual(['Geneva', 'Novosibirsk', 'Northern Germany', 'Chad West']);
  });
});
