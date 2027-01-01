import { describe, expect, it } from 'vitest';
import page from '../../index.html?raw';
import { ACHIEVEMENTS } from '../ui/achievements';
import { GAMES } from '../ui/games';
import { QUESTS } from '../ui/quests';
import { SHOP_ITEMS } from '../ui/shop';
import { EN } from './en';
import { clean } from './index';
import { NAMES_EN } from './names.en';

const files = import.meta.glob<string>(['../**/*.ts', '../**/*.svelte', '!../**/*.test.ts', '!../i18n/**', '!../core/**', '!../assets/**'], { query: '?raw', import: 'default', eager: true });
/** Comments out, so that an umlaut in one is no sentence. */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const unquote = (s: string) => s.replace(/\\(['"`\\])/g, '$1');

/** Names and signs that are the same in both languages. */
const SAME = /^(OSM-Front|Deutsch|English|Feldzug|Beta|OpenFreeMap|© OpenMapTiles|OpenStreetMap|Online|Offline|Host|Code|MIRV|SAM|Patch Notes)$/;

describe('English', () => {
  it.each(Object.keys(files).sort())('knows every sentence of %s', (path) => {
    const used = [...code(files[path]).matchAll(/\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\$]|\\.)*)`)/g)].map((m) => unquote(m[1] ?? m[2] ?? m[3]));
    expect([...new Set(used)].filter((s) => !Object.hasOwn(EN, s))).toEqual([]);
  });
  it('knows the lists that are translated where they are shown', () => {
    const all = [...ACHIEVEMENTS.flatMap((a) => [a.name, a.description]), ...SHOP_ITEMS.map((i) => i.name), ...Object.values(QUESTS).map((q) => q.text), ...Object.values(GAMES).flatMap((g) => [g.name, g.tagline])];
    expect([...new Set(all)].filter((s) => !Object.hasOwn(EN, s))).toEqual([]);
  });
  it('knows everything in index.html', () => {
    const body = page.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '');
    const entities = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const texts = [...body.matchAll(/>([^<]+)</g), ...body.matchAll(/\s(?:title|aria-label|placeholder)="([^"]+)"/g)].map((m) => clean(entities(m[1])));
    expect([...new Set(texts)].filter((s) => /[a-zäöüß]{2}/i.test(s) && !SAME.test(s) && !Object.hasOwn(EN, s))).toEqual([]);
  });
  it('writes percentages as English does', () => {
    expect([...Object.values(EN), ...Object.values(NAMES_EN)].filter((text) => / %(?!\w)/.test(text))).toEqual([]);
  });

  it('keeps the placeholders', () => {
    const marks = (s: string) => [...new Set([...s.matchAll(/\{\w+\}/g)].map((m) => m[0]))].sort().join();
    expect(Object.entries(EN).filter(([de, en]) => marks(de) !== marks(en)).map(([de]) => de)).toEqual([]);
  });
  // What nobody wrapped in t() or tn() would stay German: text in the markup, and umlauts in strings.
  it.each(Object.keys(files).filter((p) => p.endsWith('.svelte')).sort())('finds no bare text in %s', (path) => {
    const markup = code(files[path]).replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    const text = [...markup.replace(/\{[^{}]*(\{[^{}]*(\{[^{}]*\}[^{}]*)*\}[^{}]*)*\}/g, '{}').matchAll(/>([^<>]+)</g)].flatMap((m) => m[1].split('{}')).map(clean);
    const attributes = [...markup.matchAll(/\s(?:title|aria-label|placeholder|alt|label)="([^"{]*[a-zäöüß]{3}[^"{]*)"/gi)].map((m) => m[1]);
    expect([...text, ...attributes].filter((s) => /[a-zäöüß]{2}/i.test(s) && !SAME.test(s))).toEqual([]);
  });
  it.each(Object.keys(files).sort())('finds no bare string with an umlaut in %s', (path) => {
    const bare = code(files[path]).replace(/<style[\s\S]*?<\/style>/g, '').replace(/\b(?:t|tn)\(\s*(['"`])(?:[^\\]|\\.)*?\1/g, '');
    const strings = [...bare.matchAll(/'((?:[^'\\\n]|\\.)*[äöüßÄÖÜ„](?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*?[äöüßÄÖÜ„](?:[^`\\]|\\.)*?)`/g)].map((m) => m[1] ?? m[2]);
    expect(strings.filter((s) => !Object.hasOwn(EN, unquote(s)))).toEqual([]);
  });
});
