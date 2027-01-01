import { EN } from './en';
import { NAMES_EN } from './names.en';

/**
 * Two languages. German is the source: its sentences stand in the code and are the keys of the English dictionary,
 * so a missing translation shows German, never a key. The engine (src/core) knows no language: names travel in German
 * and every screen translates them for itself, which keeps players of both languages in step.
 */
export type Lang = 'de' | 'en';
const KEY = 'osm-front:lang';

function startLang(): Lang {
  if (typeof document === 'undefined') return 'de'; // tests
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'de' || saved === 'en') return saved;
  } catch {
    // Blocked storage: the browser's language.
  }
  return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
}

/** Fixed for the visit: a change reloads the page (`setLang`), so nothing has to be drawn twice. */
export const lang: Lang = startLang();
/** For numbers and dates. */
export const locale = lang === 'de' ? 'de-DE' : 'en-GB';

export function setLang(next: Lang): void {
  if (next === lang) return;
  localStorage.setItem(KEY, next);
  location.reload();
}

const fill = (text: string, vars?: Record<string, string | number>) => (vars ? text.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? `${vars[key]}` : all)) : text);

/** A sentence of the interface: `t('Noch {n} Gold', { n: 5 })`. Only literal strings, a test looks for their translation. */
export const t = (german: string, vars?: Record<string, string | number>): string => fill(lang === 'en' && Object.hasOwn(EN, german) ? EN[german] : german, vars);

const SIDE: Record<string, string> = { Nord: 'North', Ost: 'East', Süd: 'South', West: 'West', Mitte: 'Centre' };
/** English for a name from the data: nation, map, city, province, ruler, building. What nobody has translated stays. */
export function englishName(german: string): string {
  if (Object.hasOwn(NAMES_EN, german)) return NAMES_EN[german]; // players type names too, so no bare lookup
  // Made-up tribes: "Stamm Karovel", "Karovel-Bergclans".
  if (german.startsWith('Stamm ')) return /^\d+$/.test(german.slice(6)) ? `Tribe ${german.slice(6)}` : `${german.slice(6)} Tribe`;
  const elite = /^(.+)-(Bergclans|Waldkonföderation|Eisclans|Horde)$/.exec(german);
  if (elite) return `${englishName(elite[1])} ${NAMES_EN[elite[2]] ?? elite[2]}`;
  // Made-up province names: "Prenzlau-West", "Franz-Josef-Land II"; a second player of the same nation: "Schweiz 2".
  const made = /^(.+?)(?:-(Nord|Ost|Süd|West|Mitte)| ([IVX]+|\d+))$/.exec(german);
  if (made) return made[2] ? `${englishName(made[1])} ${SIDE[made[2]]}` : `${englishName(made[1])} ${made[3]}`;
  // A region of two countries: "Polen und Litauen".
  const both = german.split(' und ');
  return both.length === 2 ? both.map(englishName).join(' and ') : german;
}
/** Cleared when more names arrive (places.ts). */
export const known = new Map<string, string>();
/** A name of the data in the player's language. Remembered: the map writes hundreds of them in every frame. */
export function tn(german: string): string {
  if (lang === 'de') return german;
  let name = known.get(german);
  if (name === undefined) known.set(german, (name = englishName(german)));
  return name;
}

/** Translates what stands in index.html, once at the start: texts, titles, labels and placeholders. */
export function translatePage(root: ParentNode = document): void {
  document.documentElement.lang = lang;
  if (lang === 'de') return;
  const walk = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode as Text;
    const text = clean(node.data);
    if (Object.hasOwn(EN, text)) node.data = node.data.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a: string, b: string) => a + EN[text] + b);
  }
  for (const el of root.querySelectorAll('[title], [aria-label], [placeholder]'))
    for (const name of ['title', 'aria-label', 'placeholder']) {
      const text = clean(el.getAttribute(name) ?? '');
      if (Object.hasOwn(EN, text)) el.setAttribute(name, EN[text]);
    }
}
/** As the dictionary writes it: single spaces (a non-breaking space counts as one). */
export const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();
