import type { Treaty } from '../core/diplomacy';
import { DEFAULT_RULES, DIFFICULTY, type Difficulty, type Rules } from '../core/game';
import { GridProjection } from '../core/maps/projection';
import type { BBox, MapPackDefinition } from '../core/maps/types';
import { DEFAULT_NATION, sanitizeNation, type Flag, type NationProfile } from '../core/nation';
import type { Profile } from '../net/account';

/**
 * What the Svelte UI shows, shared with the game code in main.ts. main.ts writes it (lobby, offers,
 * loading, account) and the components read it; what the player does goes back through `actions`.
 */

export interface LobbyPlayer {
  id: string;
  nation: NationProfile;
  host: boolean;
  self: boolean;
}
export interface LobbyView {
  players: LobbyPlayer[];
  isHost: boolean;
  /** What happens next ("Der Host wählt …"). */
  status: string;
  /** How the room is connected ("über den OSM-Front-Server"). */
  via: string;
}
export interface OfferView {
  /** Sender and treaty: a renewed offer keeps its card. */
  key: string;
  from: number;
  treaty: Treaty;
  name: string;
  flag: Flag | null;
  icon: string;
  until: number;
}
/** How many AI nations and tribes a map gets; the host's choice travels with the map. */
export interface MapOptions {
  nations: number;
  tribes: number;
}
export type DialogName = 'nation' | 'lobby' | 'account' | null;

const NATION_KEY = 'osm-front:nation';
/** A first colour for players who have not chosen one, so that two newcomers rarely look alike. */
const STARTER_COLORS = ['#2478ff', '#e0452f', '#1fa860', '#c59b12', '#8d4be0', '#11a7b8', '#e0559d', '#e07a1f'];

/** The player's nation as saved in this browser - or a fresh default with a colour of its own. */
export function loadNation(): NationProfile {
  try {
    const saved = localStorage.getItem(NATION_KEY);
    if (saved) return sanitizeNation(JSON.parse(saved));
  } catch {
    // Unreadable storage: start afresh.
  }
  const primary = STARTER_COLORS[Math.floor(Math.random() * STARTER_COLORS.length)];
  return sanitizeNation({ ...DEFAULT_NATION, primary, flag: { ...DEFAULT_NATION.flag, colors: [primary, '#ffffff', '#12264d'] } });
}
export function storeNation(nation: NationProfile): void {
  try {
    localStorage.setItem(NATION_KEY, JSON.stringify(nation));
  } catch {
    // Storage full or disabled: the nation still holds for this visit.
  }
}

const storedLevel = localStorage.getItem('osm-front:difficulty') as Difficulty | null;

/** The house rules last used in this browser. */
function loadRules(): Rules {
  try {
    const r = JSON.parse(localStorage.getItem('osm-front:rules') ?? 'null');
    if (r && typeof r === 'object') return { ...DEFAULT_RULES, ...r, disabled: Array.isArray(r.disabled) ? r.disabled.filter((id: unknown) => typeof id === 'string') : [] };
  } catch {
    // Unreadable: the defaults.
  }
  return { ...DEFAULT_RULES, disabled: [] };
}
export function storeRules(rules: Rules): void {
  try {
    localStorage.setItem('osm-front:rules', JSON.stringify(rules));
  } catch {
    // Storage full or disabled: the rules hold for this visit.
  }
}
export type Screen = 'title' | 'setup';

export const ui = $state({
  /** False while a game runs, and while the player picks a box on the map. */
  menu: true,
  /** Which menu screen: the title with the main choices, or the setup of a new game. */
  screen: 'title' as Screen,
  picking: false,
  rules: loadRules(),
  status: '',
  /** Terrain download: undefined = not loading, null = starting, 0..1 = progress. */
  progress: undefined as number | null | undefined,
  busy: false,
  nation: loadNation(),
  difficulty: storedLevel && storedLevel in DIFFICULTY ? storedLevel : ('normal' as Difficulty),
  mapId: localStorage.getItem('osm-front:map') ?? 'Europe',
  maps: [] as MapPackDefinition[],
  options: {} as Record<string, MapOptions>,
  room: null as string | null,
  lobby: null as LobbyView | null,
  accounts: false,
  profile: null as Profile | null,
  offers: [] as OfferView[],
  /** The game tick, for the countdown on offers. */
  tick: 0,
  suggestTutorial: false,
  dialog: null as DialogName,
});

/** Only the host of a room picks map, level and opponents; while a map loads, nobody does. */
export const locked = () => ui.busy || (ui.room !== null && !ui.lobby?.isHost);

/** What the player can do in the menus. main.ts fills these in. */
export const actions = {
  play: () => {},
  tutorial: () => {},
  selectMap: (_id: string) => {},
  setDifficulty: (_level: Difficulty) => {},
  setNation: (_nation: NationProfile) => {},
  createRoom: () => {},
  leaveRoom: () => {},
  acceptOffer: (_offer: OfferView) => {},
  /** The current view of the background map, for a custom map's box. */
  viewBox: (): BBox => [0, 0, 0, 0],
  addMap: (_pack: MapPackDefinition) => {},
  clearMaps: () => {},
};

/** Receives the box the player picked on the background map. */
export const picker = { done: (_box: BBox) => {} };

const spawnsOf = (pack: MapPackDefinition) => ({
  nations: pack.spawns.filter((s) => s.kind === 'nation').length,
  tribes: pack.spawns.filter((s) => s.kind !== 'nation').length + pack.randomTribes,
});

/** Opponents for a map: the player's choice, or the map's own numbers. */
export function optionsFor(pack: MapPackDefinition): MapOptions {
  return ui.options[pack.id] ?? spawnsOf(pack);
}
export const maxOptions = (pack: MapPackDefinition): MapOptions => {
  const own = spawnsOf(pack);
  return { nations: own.nations, tribes: Math.max(own.tribes * 2, 20) };
};

/** The pack with the chosen number of opponents (`createGame` counts them). The host sends it, so every peer plays the same. */
export function withOptions(pack: MapPackDefinition, o: MapOptions): MapPackDefinition {
  const r = ui.rules;
  const custom = r.startGold !== 0 || r.incomePct !== 100 || r.growthPct !== 100 || r.disabled.length > 0;
  return {
    ...pack,
    ...(ui.options[pack.id] ? { opponents: { nations: o.nations, tribes: o.tribes } } : {}),
    ...(custom ? { rules: { startGold: r.startGold, incomePct: r.incomePct, growthPct: r.growthPct, disabled: [...r.disabled] } } : {}),
  };
}

/**
 * How many human players a map suits, by its size in cells.
 * ponytail: a rule of thumb on the grid area, not measured land; tune when players report crowding.
 */
export function playersFor(pack: MapPackDefinition): string {
  const proj = new GridProjection(pack.bbox, pack.grid.width);
  const area = proj.width * proj.height;
  return area < 250_000 ? '1–4' : area < 600_000 ? '2–6' : '2–8';
}
