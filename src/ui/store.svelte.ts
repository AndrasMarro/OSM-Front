import type { Treaty } from '../core/diplomacy';
import { DEFAULT_RULES, DIFFICULTY, normalizeRules, type Difficulty, type Rules } from '../core/game';
import { GridProjection } from '../core/maps/projection';
import { mapRegistry, validateMapPack } from '../core/maps/registry';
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
/** One of the player's running attacks. */
export interface FrontView {
  /** Faction under attack, 0 = free land. */
  target: number;
  name: string;
  flag: Flag | null;
  icon: string;
  /** Troops still in the attack, formatted. */
  troops: string;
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

/**
 * Rules and opponents from storage, a peer or the account: untrusted, so they pass the map pack's own checks.
 * Returns only the parts that are valid, cleaned to the known fields.
 */
export function checkedSettings(raw: { rules?: unknown; opponents?: unknown }): { rules?: Rules; opponents?: MapOptions } {
  const probe = mapRegistry.list()[0];
  const ok = (patch: object) => validateMapPack({ ...probe, ...patch } as MapPackDefinition).length === 0;
  const out: { rules?: Rules; opponents?: MapOptions } = {};
  const r = raw.rules as Rules | undefined;
  if (r && ok({ rules: r })) out.rules = { ...DEFAULT_RULES, ...ruleFields(r) };
  const o = raw.opponents as MapOptions | undefined;
  if (o && ok({ opponents: o })) out.opponents = { nations: o.nations, tribes: o.tribes };
  return out;
}

/** The rule fields that travel (storage, account, room, game): the old four plus the mode ones, each clamped by `normalizeRules`. */
export function ruleFields(r: Rules): Rules {
  const n = normalizeRules(r);
  return { startGold: r.startGold, incomePct: r.incomePct, growthPct: r.growthPct, disabled: [...r.disabled], mode: n.mode, teams: n.teams, victoryPct: n.victoryPct, minutes: n.minutes };
}

/** The house rules last used in this browser. */
function loadRules(): Rules {
  try {
    const r = checkedSettings({ rules: JSON.parse(localStorage.getItem('osm-front:rules') ?? 'null') }).rules;
    if (r) return r;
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
export const defaultRules = (): Rules => ({ ...DEFAULT_RULES, disabled: [], mode: 'ffa', teams: 2, victoryPct: 80, minutes: 20 });
/** Do the rules differ from the defaults? Then the game is not a standard one. */
export const customRules = (r: Rules): boolean => (r.mode ?? 'ffa') !== 'ffa' || (r.victoryPct ?? 80) !== 80 || r.startGold !== 0 || r.incomePct !== 100 || r.growthPct !== 100 || r.disabled.length > 0;

/** The opponents picked per map, as saved in this browser. */
function loadOptions(): Record<string, MapOptions> {
  const out: Record<string, MapOptions> = {};
  try {
    const raw = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null');
    if (raw && typeof raw === 'object') for (const [id, o] of Object.entries(raw)) mergeOptions(out, id, o);
  } catch {
    // Unreadable: every map starts with its own numbers.
  }
  return out;
}
/** Adds one map's opponents if they are valid. */
export function mergeOptions(into: Record<string, MapOptions>, id: string, o: unknown): void {
  const checked = checkedSettings({ opponents: o }).opponents;
  if (checked && id.length <= 100) into[id] = checked;
}
const OPTIONS_KEY = 'osm-front:opponents';
export function storeOptions(options: Record<string, MapOptions>): void {
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // Storage full or disabled: the choice holds for this visit.
  }
}
export type Screen = 'title' | 'setup';

export const ui = $state({
  /** False while a game runs, and while the player picks a box on the map. */
  menu: true,
  /** Which menu screen: the title with the main choices, or the setup of a new game. */
  screen: 'title' as Screen,
  picking: false,
  /** The map editor overlay: null = closed, id = editing that map, '' = a new map. */
  editor: null as string | null,
  rules: loadRules(),
  status: '',
  /** Terrain download: undefined = not loading, null = starting, 0..1 = progress. */
  progress: undefined as number | null | undefined,
  busy: false,
  nation: loadNation(),
  difficulty: storedLevel && storedLevel in DIFFICULTY ? storedLevel : ('normal' as Difficulty),
  mapId: localStorage.getItem('osm-front:map') ?? 'Europe',
  maps: [] as MapPackDefinition[],
  options: loadOptions(),
  room: null as string | null,
  lobby: null as LobbyView | null,
  accounts: false,
  profile: null as Profile | null,
  offers: [] as OfferView[],
  fronts: [] as FrontView[],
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
  /** The host changed rules or opponents: save them, tell the account and the room. */
  settingsChanged: () => {},
  createRoom: () => {},
  leaveRoom: () => {},
  acceptOffer: (_offer: OfferView) => {},
  /** Calls off the attack on `target`. */
  retreat: (_target: number, _name: string) => {},
  /** Moves the camera to the front of that attack. */
  showFront: (_target: number) => {},
  /** The current view of the background map, for a custom map's box. */
  viewBox: (): BBox => [0, 0, 0, 0],
  addMap: (_pack: MapPackDefinition): boolean => true,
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
  const custom = customRules(r);
  return {
    ...pack,
    ...(ui.options[pack.id] ? { opponents: { nations: o.nations, tribes: o.tribes } } : {}),
    ...(custom ? { rules: ruleFields(r) } : {}),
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
