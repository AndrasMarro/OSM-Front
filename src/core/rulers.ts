import type { Faction } from './faction';
import { Registry } from './registry';

/**
 * The persons one plays against in provinces mode: historical rulers, all dead for at least a century. Content is data:
 * a new one is one more `register` call.
 */

export type Temper = 'calm' | 'balanced' | 'fierce';

/**
 * What a temper means for the AI: `aggression` (0..100, before the difficulty's factor) is its appetite for attacking
 * somebody and weighs on its treaties; `odds` is the superiority it wants before it strikes at all.
 */
export const TEMPERS: Record<Temper, { aggression: number; odds: number }> = {
  calm: { aggression: 10, odds: 2.5 },
  balanced: { aggression: 50, odds: 1.5 },
  fierce: { aggression: 95, odds: 1 },
};

export interface RulerDefinition {
  id: string;
  /** As on a board label: German, at most 18 characters. */
  name: string;
  /** #rrggbb. */
  color: string;
  temper: Temper;
}

/** What an AI faction carries of its ruler. */
export interface FactionRuler {
  id: string;
  color: string;
  temper: Temper;
}

/** One AI seat of the rules: `ruler` is a registry id, '' a random one; without `temper` the ruler's own. */
export interface RulerSeat {
  ruler: string;
  temper?: Temper;
}

export const MAX_SEATS = 15;
export const DEFAULT_SEATS = 5;

export const rulerRegistry = new Registry<RulerDefinition>();
const ruler = (id: string, name: string, color: string, temper: Temper) => rulerRegistry.register({ id, name, color, temper });
ruler('kleopatra', 'Kleopatra', '#00bcd4', 'balanced');
ruler('hatschepsut', 'Hatschepsut', '#ffd800', 'calm');
ruler('kyros', 'Kyros der Große', '#911eb4', 'balanced');
ruler('ashoka', 'Ashoka', '#f58231', 'calm');
ruler('augustus', 'Augustus', '#e6194b', 'balanced');
ruler('zenobia', 'Zenobia', '#f032e6', 'fierce');
ruler('theodora', 'Theodora', '#a0005a', 'balanced');
ruler('karl-der-grosse', 'Karl der Große', '#4363d8', 'fierce');
ruler('wu-zetian', 'Wu Zetian', '#800000', 'fierce');
ruler('harun-al-raschid', 'Harun al-Raschid', '#14532d', 'calm');
ruler('saladin', 'Saladin', '#3cb44b', 'balanced');
ruler('mansa-musa', 'Mansa Musa', '#9a6324', 'calm');
ruler('sejong', 'Sejong der Große', '#7ec8ff', 'calm');
ruler('pachacutec', 'Pachacútec', '#5b8c00', 'fierce');
ruler('elisabeth-1', 'Elisabeth I.', '#bfef45', 'balanced');
ruler('akbar', 'Akbar', '#00f5a0', 'balanced');
ruler('nzinga', 'Nzinga', '#2f7f78', 'fierce');
ruler('maria-theresia', 'Maria Theresia', '#b18cff', 'balanced');
ruler('katharina-2', 'Katharina II.', '#000075', 'fierce');
ruler('liliuokalani', 'Liliʻuokalani', '#ff8fab', 'calm');

/** Too close to tell apart on the board. */
const alike = (a: string, b: string): boolean => [1, 3, 5].reduce((d, i) => d + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0) < 80 ** 2;

/** A human joins as `name` in `color`: an AI of that name becomes another ruler, one that looks the same another colour. */
export function giveWay(factions: Faction[], name: string, color = '#000000'): void {
  for (const f of factions) {
    if (!f.ruler || (f.name !== name && !alike(f.ruler.color, color))) continue;
    const spare = rulerRegistry.list().find((r) => r.name !== name && !alike(r.color, color) && !factions.some((o) => o.name === r.name || o.ruler?.color === r.color));
    if (!spare) continue;
    if (f.name === name) f.name = spare.name;
    f.ruler = { ...f.ruler, color: spare.color, ...(f.name === spare.name ? { id: spare.id } : {}) };
  }
}

export const isTemper = (v: unknown): v is Temper => typeof v === 'string' && Object.hasOwn(TEMPERS, v);

/**
 * The AI seats of the rules, which arrive from other machines and from storage: at most MAX_SEATS; unknown and repeated
 * rulers become random ones; anything but a list means DEFAULT_SEATS random ones. An empty list means no AI.
 */
export function normalizeSeats(raw: unknown): RulerSeat[] {
  if (!Array.isArray(raw)) return Array.from({ length: DEFAULT_SEATS }, () => ({ ruler: '' }));
  const used = new Set<string>();
  return raw.slice(0, MAX_SEATS).map((s: unknown): RulerSeat => {
    const { ruler: id, temper } = (typeof s === 'object' && s !== null ? s : {}) as { ruler?: unknown; temper?: unknown };
    const known = typeof id === 'string' && !used.has(id) && rulerRegistry.get(id) ? id : '';
    if (known) used.add(known);
    return isTemper(temper) ? { ruler: known, temper } : { ruler: known };
  });
}
