import { Registry } from './registry';

/**
 * A nation's background. Each grants one light, permanent bonus; the engine
 * reads the numbers, never the id, so a new doctrine is one more entry.
 */
export interface DoctrineDefinition {
  id: string;
  /** Display name and one-line description (German UI). */
  name: string;
  text: string;
  /** Extra factory income in percent. */
  factoryIncomePct?: number;
  /** Discount in percent on coastal buildings and ships. */
  navalDiscountPct?: number;
  /** Discount in percent on airfields and air units. */
  airDiscountPct?: number;
  /** Discount in percent on missile silos and missiles. */
  missileDiscountPct?: number;
  /** Extra gold in percent from trade agreements and tribute. */
  tradeIncomePct?: number;
  /** Extra strength in percent of the faction's forts. */
  fortDefensePct?: number;
  /** Extra population growth in percent. */
  growthPct?: number;
}

export const doctrineRegistry = new Registry<DoctrineDefinition>();
doctrineRegistry.register({ id: 'industry', name: 'Industriemacht', text: '+15 % Fabrik-Einkommen', factoryIncomePct: 15 });
doctrineRegistry.register({ id: 'navy', name: 'Seemacht', text: 'Häfen und Schiffe 20 % günstiger', navalDiscountPct: 20 });
doctrineRegistry.register({ id: 'fortress', name: 'Festungsdoktrin', text: 'Bunker verteidigen 20 % stärker', fortDefensePct: 20 });
doctrineRegistry.register({ id: 'expansion', name: 'Expansionsdrang', text: '+10 % Bevölkerungswachstum', growthPct: 10 });
doctrineRegistry.register({ id: 'airpower', name: 'Luftmacht', text: 'Fliegerhorste und Flugzeuge 20 % günstiger', airDiscountPct: 20 });
doctrineRegistry.register({ id: 'missile', name: 'Raketenprogramm', text: 'Silos und Raketen 15 % günstiger', missileDiscountPct: 15 });
doctrineRegistry.register({ id: 'trade', name: 'Handelsmacht', text: '+30 % Gold aus Handel und Tribut', tradeIncomePct: 30 });

/** The bonuses of a faction, with every field present. Factions without a doctrine have none. */
export type Bonus = Required<Omit<DoctrineDefinition, 'id' | 'name' | 'text'>>;
export const NO_BONUS: Bonus = { factoryIncomePct: 0, navalDiscountPct: 0, airDiscountPct: 0, missileDiscountPct: 0, tradeIncomePct: 0, fortDefensePct: 0, growthPct: 0 };
export function bonusOf(doctrine: string | undefined): Bonus {
  const d = doctrineRegistry.get(doctrine ?? '');
  return { factoryIncomePct: d?.factoryIncomePct ?? 0, navalDiscountPct: d?.navalDiscountPct ?? 0, airDiscountPct: d?.airDiscountPct ?? 0, missileDiscountPct: d?.missileDiscountPct ?? 0, tradeIncomePct: d?.tradeIncomePct ?? 0, fortDefensePct: d?.fortDefensePct ?? 0, growthPct: d?.growthPct ?? 0 };
}

/** The field: how the cloth is divided between the three colours. */
export const FLAG_LAYOUTS = ['plain', 'biH', 'biV', 'triH', 'triV', 'cross', 'nordic', 'saltire', 'quarters', 'diagonal', 'circle'] as const;
/** A second layer on top of the field, in its own colour. */
export const FLAG_OVERLAYS = ['none', 'canton', 'hoist', 'triangle', 'border', 'stripe', 'disc'] as const;
export const EMBLEMS = ['none', 'star', 'eagle', 'crown', 'shield', 'gear', 'anchor', 'bolt', 'sun', 'crescent', 'mountain', 'tree'] as const;
export const EMBLEM_PLACES = ['center', 'canton', 'hoist'] as const;
export const EMBLEM_SIZES = ['s', 'm', 'l'] as const;

export interface Flag {
  layout: (typeof FLAG_LAYOUTS)[number];
  /** Three colours as #rrggbb; what each one paints depends on the layout. */
  colors: [string, string, string];
  overlay?: (typeof FLAG_OVERLAYS)[number];
  overlayColor?: string;
  emblem: (typeof EMBLEMS)[number];
  emblemColor: string;
  emblemPlace?: (typeof EMBLEM_PLACES)[number];
  emblemSize?: (typeof EMBLEM_SIZES)[number];
  /** Id of a flag from the library (`nation-presets.ts`). It is shown instead of the self-made design. */
  preset?: string;
}

/** How a player presents their nation. Made in the editor, stored in the browser, sent to every peer. */
export interface NationProfile {
  name: string;
  ruler: string;
  /** Territory colour and border colour, #rrggbb. */
  primary: string;
  secondary: string;
  flag: Flag;
  doctrine: string;
}

export const DEFAULT_NATION: NationProfile = {
  name: 'Meine Nation',
  ruler: 'Du',
  primary: '#2478ff',
  secondary: '#ffffff',
  flag: { layout: 'triH', colors: ['#2478ff', '#ffffff', '#12264d'], emblem: 'star', emblemColor: '#ffd45e' },
  doctrine: 'industry',
};

/** Shape of a library flag id: an ISO code or `h-` plus a name. An id nobody knows shows the self-made design. */
const FLAG_ID = /^([a-z]{2}|(h|f|r)-[a-z-]{2,24})$/;
// The longest name worth having: "Heiliges Römisches Reich Deutscher Nation" (41). The longest of the library has 36.
export const MAX_NAME = 42;
const text = (v: unknown, fallback: string) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim() : '') || fallback;
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T) => (options.includes(v as T) ? (v as T) : fallback);

/**
 * Turns whatever arrived - from storage, or from another player's machine -
 * into a valid profile. Anything missing or malformed falls back to the default.
 */
export function sanitizeNation(input: unknown): NationProfile {
  const n = (typeof input === 'object' && input !== null ? input : {}) as Partial<Record<keyof NationProfile, unknown>>;
  const f = (typeof n.flag === 'object' && n.flag !== null ? n.flag : {}) as Partial<Record<keyof Flag, unknown>>;
  const d = DEFAULT_NATION;
  const colors = Array.isArray(f.colors) ? f.colors : [];
  return {
    name: text(n.name, d.name),
    ruler: text(n.ruler, d.ruler),
    primary: color(n.primary, d.primary),
    secondary: color(n.secondary, d.secondary),
    flag: {
      layout: oneOf(f.layout, FLAG_LAYOUTS, d.flag.layout),
      colors: [color(colors[0], d.flag.colors[0]), color(colors[1], d.flag.colors[1]), color(colors[2], d.flag.colors[2])],
      emblem: oneOf(f.emblem, EMBLEMS, d.flag.emblem),
      emblemColor: color(f.emblemColor, d.flag.emblemColor),
      // The second layer and the emblem's place came later; flags from before simply lack them.
      ...(f.overlay !== undefined && f.overlay !== 'none' ? { overlay: oneOf(f.overlay, FLAG_OVERLAYS, 'none'), overlayColor: color(f.overlayColor, '#12264d') } : {}),
      ...(f.emblemPlace !== undefined ? { emblemPlace: oneOf(f.emblemPlace, EMBLEM_PLACES, 'center') } : {}),
      ...(f.emblemSize !== undefined ? { emblemSize: oneOf(f.emblemSize, EMBLEM_SIZES, 'm') } : {}),
      ...(typeof f.preset === 'string' && FLAG_ID.test(f.preset) ? { preset: f.preset } : {}),
    },
    doctrine: doctrineRegistry.get(typeof n.doctrine === 'string' ? n.doctrine : '') ? (n.doctrine as string) : d.doctrine,
  };
}
