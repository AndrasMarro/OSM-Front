import type { Treaty } from '../core/diplomacy';
import { DEFAULT_RULES, DIFFICULTY, normalizeRules, type Difficulty, type Rules } from '../core/game';
import type { Throw } from '../core/provinces';
import { rulerRegistry } from '../core/rulers';
import { GridProjection } from '../core/maps/projection';
import { mapRegistry, validateMapPack } from '../core/maps/registry';
import type { BBox, MapPackDefinition } from '../core/maps/types';
import { sanitizeNation, type Flag, type NationProfile } from '../core/nation';
import { applyPreset, healName, NATION_PRESETS } from '../core/nation-presets';
import { t } from '../i18n';
import * as account from '../net/account';
import type { Earned, GameRecord, GameRow, Profile, Quests, Reward, Social } from '../net/account';
import { achievement, liveDone } from './achievements';
import { checkedFlags, loadFlags, MAX_SLOTS, storeFlags } from './flags';
import { QUESTS, questProgress, questText } from './quests';
import type { Owned, ShopKind } from './shop';
import { play } from './sound';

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
/** A nation as the diplomacy window shows it. */
export interface DiplomacyView {
  id: number;
  name: string;
  flag: Flag | null;
  icon: string;
  /** A treaty with the player; a neighbour without one; anybody else. */
  group: 'treaty' | 'near' | 'far';
  status: string;
  /** Its answer to the last offer, for a few seconds. */
  reply: string;
  has: Record<Treaty, boolean>;
  /** Would it accept? Missing for a person: nobody knows. */
  would: Partial<Record<Treaty, boolean>>;
  gift: boolean;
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
/** A dice battle of the player in the province game, as the tray shows it. */
export interface BattleView {
  id: number;
  title: string;
  /** Every throw, in order: the attacker's and the defender's dice. */
  rolls: Throw[];
  attack: number;
  defense: number;
  /** CSS colours of attacker and defender. */
  colors: [string, string];
  /** What the last throw decided, and whether that is good for the player. */
  outcome: string;
  good: boolean;
  /** The player's own attack: an enemy's must not wipe it off the table. */
  own: boolean;
}
/** The tray shows the last few throws of a battle, each this long. */
export const THROW_MS = 430;
export const shownThrows = (rolls: Throw[]): number => Math.min(3, rolls.length);

/** How many AI nations and tribes a map gets; the host's choice travels with the map. */
export interface MapOptions {
  nations: number;
  tribes: number;
}
export type DialogName = 'diplomacy' | 'nation' | 'account' | 'room' | 'quests' | 'achievements' | 'shop' | 'gift' | 'notes' | 'history' | 'keys' | null;
/** A short message about a quest or an achievement that has just been completed. */
export interface Notice {
  key: string;
  icon: string;
  title: string;
  text: string;
  gold: number;
  /** It counts only once the running game is decided. */
  later: boolean;
}
export type AccountTab = 'profile' | 'friends' | 'board' | 'settings';

const NATION_KEY = 'osm-front:nation';
/** Colours for a second player with the same look; the first ones double as the old random starter colours. */
export const PLAYER_COLORS = ['#2478ff', '#e0452f', '#1fa860', '#c59b12', '#8d4be0', '#11a7b8', '#e0559d', '#e07a1f'];

/** What a newcomer plays: Switzerland from the flag library. */
const defaultNation = (): NationProfile => applyPreset(NATION_PRESETS.find((p) => p.id === 'ch')!);

/** The former default ("Meine Nation", star flag in a random colour) as it was made: nothing in it was chosen. */
export function isOldDefault(n: NationProfile): boolean {
  const f = n.flag;
  return (
    n.name === 'Meine Nation' && n.ruler === 'Du' && n.secondary === '#ffffff' && n.doctrine === 'industry' && PLAYER_COLORS.includes(n.primary) &&
    !f.preset && !f.overlay && f.layout === 'triH' && f.emblem === 'star' && f.emblemColor === '#ffd45e' && !f.emblemPlace && !f.emblemSize &&
    f.colors.join() === `${n.primary},#ffffff,#12264d`
  );
}
/** The player's nation as saved in this browser - or the default. */
export function loadNation(): NationProfile {
  try {
    const saved = localStorage.getItem(NATION_KEY);
    if (saved) {
      const n = healName(sanitizeNation(JSON.parse(saved)));
      // The untouched old default was never a choice: it moves on to the new one.
      return isOldDefault(n) ? defaultNation() : n;
    }
  } catch {
    // Unreadable storage: start afresh.
  }
  return defaultNation();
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
  const common = { startGold: r.startGold, incomePct: r.incomePct, growthPct: r.growthPct, disabled: [...r.disabled], mode: n.mode, teams: n.teams, victoryPct: n.victoryPct, minutes: n.minutes };
  return n.mode === 'provinces' ? { ...common, ...boardRules(r) } : common;
}
/** What only the province game knows, each field clamped. */
export function boardRules(r: Rules): BoardRules {
  const { victoryPct, rulers, turns, turnSeconds, roundSeconds, startTroops, garrison } = normalizeRules(r);
  return { victoryPct, rulers, turns, turnSeconds, roundSeconds, startTroops, garrison };
}
type BoardRules = Pick<Required<Rules>, 'victoryPct' | 'rulers' | 'turns' | 'turnSeconds' | 'roundSeconds' | 'startTroops' | 'garrison'>;

/** The main game has no province mode any more: the province game is a game of its own. */
export const mainRules = (r: Rules): Rules => (r.mode === 'provinces' ? { ...r, mode: 'ffa' } : r);

/** Which of the two games is being set up or played. */
export type GameKind = 'main' | 'provinces';
/** The province game's own settings, stored apart from the main game's. */
export interface ProvinceSettings extends BoardRules {
  map: string;
  difficulty: Difficulty;
  /** Whom one plays: a ruler of the registry, or '' for the name and colour of the own profile. */
  me: string;
}
const PROVINCE_KEY = 'osm-front:provinces';
/** Europe has a readable board with several large regions. */
export const defaultProvinces = (): ProvinceSettings => ({ map: 'Europe', difficulty: 'normal', me: '', ...boardRules({ ...DEFAULT_RULES, victoryPct: 70 }) });
/** Time limit of a turn in a room that set none: somebody who has left must not hold up the others for ever. */
const ROOM_TURN = 90;

/** Stored or account settings of the province game: untrusted, every field checked. */
export function checkedProvinces(raw: unknown): ProvinceSettings {
  const out = defaultProvinces();
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.map === 'string' && r.map.length <= 100) out.map = r.map;
  if (typeof r.difficulty === 'string' && Object.hasOwn(DIFFICULTY, r.difficulty)) out.difficulty = r.difficulty as Difficulty;
  if (typeof r.me === 'string' && rulerRegistry.get(r.me)) out.me = r.me;
  return { ...out, ...boardRules({ ...DEFAULT_RULES, ...out, ...r }) };
}
function loadProvinces(): ProvinceSettings {
  try {
    return checkedProvinces(JSON.parse(localStorage.getItem(PROVINCE_KEY) ?? 'null'));
  } catch {
    return defaultProvinces();
  }
}
export function storeProvinces(p: ProvinceSettings): void {
  try {
    localStorage.setItem(PROVINCE_KEY, JSON.stringify(p));
  } catch {
    // Storage full or disabled: the choice holds for this visit.
  }
}

/** The house rules last used in this browser. */
function loadRules(): Rules {
  try {
    const r = checkedSettings({ rules: JSON.parse(localStorage.getItem('osm-front:rules') ?? 'null') }).rules;
    if (r) return mainRules(r);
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

/** What the end screen shows about a decided game. */
export interface GameEnd {
  won: boolean;
  kind: GameKind;
  /** Who won and why. */
  text: string;
  nation: { name: string; flag: Flag; color: string };
  stats: { icon: string; label: string; value: number | string; unit?: string }[];
  /** Share of the land in percent, one series per nation, equal time steps; the player's own is `mine`. */
  history: { name: string; color: string; mine: boolean; points: number[] }[];
  seconds: number;
  /** The game stands still behind the screen until someone goes on. */
  paused: boolean;
  /** 'player': may go on or play again. 'guest': the host decides. */
  control: 'player' | 'guest';
}

export const ui = $state({
  /** False while a game runs, and while the player picks a box on the map. */
  menu: true,
  /** Which menu screen: the title with the main choices, or the setup of a new game. */
  screen: 'title' as Screen,
  game: 'main' as GameKind,
  /** The running game is the province game. */
  board: false,
  /** The battle on the table (province game), if any. */
  battle: null as BattleView | null,
  prov: loadProvinces(),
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
  /** Filled while the diplomacy window is open. */
  diplomacy: [] as DiplomacyView[],
  fronts: [] as FrontView[],
  /** The game tick, for the countdown on offers. */
  tick: 0,
  suggestTutorial: false,
  dialog: null as DialogName,
  /** The tab of the account dialog. */
  accountTab: 'profile' as AccountTab,
  /** The shelf of the shop that is open, the achievement to point at, and the dialog the player came from. */
  shopKind: 'avatar' as ShopKind,
  goal: null as string | null,
  back: null as DialogName,
  /** Shop items and achievements of the player; the flags they made themselves. */
  owned: { items: [], achievements: [] } as Owned,
  earned: [] as Earned[],
  /** The running game as it would be recorded now; null in the menu and in a tutorial. */
  live: null as GameRow | null,
  notices: [] as Notice[],
  flags: loadFlags(),
  /** Quests of the day and week; null: signed out, or a database without them. */
  quests: null as Quests | null,
  /** Friend requests and invitations that wait for the player. */
  social: { requests: [], invites: [] } as Social,
  /** What the game on the end screen earned; `guest`: signed out, with the game to record after signing in. */
  reward: null as Reward | 'pending' | { guest: GameRecord } | null,
  /** The end screen, while it is up. */
  end: null as GameEnd | null,
});

account.watchSocial((social) => {
  const known = new Set([...ui.social.requests.map((r) => r.from), ...ui.social.invites.map((i) => i.from + i.room)]);
  ui.social = social;
  if (social.requests.some((r) => !known.has(r.from)) || social.invites.some((i) => !known.has(i.from + i.room))) play('invite');
});

let reported = 0;
/** Records a finished game (null: one that does not count) and shows on the end screen what it earned. */
export async function reportGame(game: GameRecord | null): Promise<void> {
  const mine = ++reported;
  ui.reward = null;
  if (!game || !account.accountsEnabled) return;
  if (!account.currentProfile()) {
    ui.reward = { guest: game };
    return;
  }
  if (account.upgraded()) ui.reward = 'pending';
  const reward = await account.recordGame(game);
  // The end screen names what the game completed, and there it can be collected.
  await loadOwned();
  if (mine === reported) ui.reward = reward;
}

/** The player's recorded games, to see what the running one completes. */
let played: GameRow[] = [];
/** What has been announced: nothing twice in a game. */
const told = new Set<string>();

function tell(id: string, later: boolean): void {
  if (told.has(id)) return;
  told.add(id);
  const a = achievement(id);
  const q = ui.quests?.quests.find((x) => x.id === id);
  if (!a && !q) return;
  const notice: Notice = a
    ? { key: id, icon: a.icon, title: t('Erfolg geschafft'), text: t(a.name), gold: a.coins, later }
    : { key: id, icon: QUESTS[id]?.icon ?? 'task_alt', title: t('Aufgabe erfüllt'), text: questText(q!), gold: q!.reward, later };
  ui.notices.push(notice);
  play('reward', later ? 0.7 : 1);
  setTimeout(() => (ui.notices = ui.notices.filter((n) => n.key !== id)), 7000);
}

/** main.ts reports the running game every second; null: there is none (any more). */
export function trackGame(live: GameRow | null): void {
  if (!ui.live || !live) told.clear();
  ui.live = live;
  if (!live || !ui.profile || !account.upgraded()) return;
  for (const q of ui.quests?.quests ?? []) if (q.progress < q.goal && questProgress(q, live) >= q.goal) tell(q.id, true);
  for (const id of liveDone(played, live, ui.owned.achievements)) tell(id, true);
}

/** Asks the server what past games and new friendships have completed. */
export async function checkGoals(): Promise<void> {
  const got = await account.claimAchievements();
  await loadOwned();
  for (const id of [...(got?.quests ?? []), ...(got?.achievements ?? [])]) tell(id, false);
}

/** The gold that waits: of achievements, and of quests (also of earlier days). */
export const waitingAchievements = (): Earned[] => ui.earned.filter((e) => !e.claimed_at);
export const waitingQuests = (): { id: string; reward: number }[] =>
  account.collects() && ui.quests ? [...ui.quests.quests.filter((q) => q.progress >= q.goal && !q.claimed), ...(ui.quests.waiting ?? [])] : [];

/** Collects the gold of one quest or achievement, or of everything that waits. Returns how much; null: it did not work. */
export async function collect(id?: string): Promise<number | null> {
  const gold = await account.collect(id);
  if (gold) play('reward');
  await loadOwned();
  return gold;
}

/** What the signed-in player has unlocked, and their quests. Called after signing in and after everything that changes it. */
export async function loadOwned(): Promise<void> {
  const all = !ui.accounts || (ui.profile !== null && !account.hasQuests());
  if (!ui.profile || !account.upgraded()) {
    ui.owned = { items: [], achievements: [], all };
    ui.quests = null;
    ui.earned = played = [];
    return;
  }
  try {
    const [items, earned, quests, games] = await Promise.all([account.purchases(), account.earnedAchievements(), account.myQuests(), account.myGames()]);
    ui.owned = { items, achievements: earned.map((e) => e.id), all };
    ui.quests = quests;
    ui.earned = earned;
    played = games;
  } catch (err) {
    console.warn('unlocked items', err);
  }
}
/** The reward of the week waits to be picked. */
export const weeklyWaits = (): boolean => !!ui.quests && ui.quests.choice === null && ui.quests.games >= ui.quests.needed;

/** Opens the shop at one shelf; closing it leads back to where the player was. */
export function openShop(kind: ShopKind = 'avatar'): void {
  ui.shopKind = kind;
  ui.back = ui.dialog === 'shop' ? null : ui.dialog;
  ui.dialog = 'shop';
}
/** Shows an achievement in the list, as the way to something that is locked; closing leads back. */
export function openGoal(id: string): void {
  ui.goal = id;
  ui.back = ui.dialog;
  ui.dialog = 'achievements';
}
/** Closes the open dialog, back to the one it was opened from. */
export function closeDialog(): void {
  ui.dialog = ui.back;
  ui.back = ui.goal = null;
}

export function setFlags(flags: Flag[]): void {
  ui.flags = flags;
  storeFlags(flags);
  if (account.hasQuests()) account.saveProfile({ flags });
}
/** After signing in: the flags of the account and of this browser together, none twice. */
export function mergeFlags(): void {
  const key = (f: Flag) => JSON.stringify(f);
  const theirs = checkedFlags(ui.profile?.flags);
  const mine = $state.snapshot(ui.flags) as Flag[];
  // A self-made flag from before there were slots moves into the first one.
  if (!ui.nation.flag.preset) mine.push(...checkedFlags([$state.snapshot(ui.nation.flag)]));
  const merged = [...new Map([...theirs, ...mine].map((f) => [key(f), f])).values()].slice(0, MAX_SLOTS);
  if (merged.map(key).join() !== ui.flags.map(key).join() || merged.length !== theirs.length) setFlags(merged);
}

/** Only the host of a room picks map, level and opponents; while a map loads, nobody does. */
export const locked = () => ui.busy || (ui.room !== null && !ui.lobby?.isHost);

/** What the player can do in the menus. main.ts fills these in. */
export const actions = {
  play: () => {},
  tutorial: (_kind?: GameKind) => {},
  /** End screen: go on (resume, if it is this player's to decide) and close it. */
  endContinue: () => {},
  endMenu: () => {},
  /** Same map, new game. */
  endAgain: () => {},
  /** Picks one of the two games on the title screen; the screen stays. */
  chooseGame: (_game: GameKind) => {},
  /** Shows the setup of the chosen game. */
  openSetup: () => {},
  selectMap: (_id: string) => {},
  /** Shows where the first `count` nations of the selected map start, and its cities; 0 clears the marks. */
  markStarts: (_count: number) => {},
  setDifficulty: (_level: Difficulty) => {},
  setNation: (_nation: NationProfile) => {},
  /** The host changed rules or opponents: save them, tell the account and the room. */
  settingsChanged: () => {},
  /** Opens a room; its code, or null if there is no way into one. */
  createRoom: async (): Promise<string | null> => null,
  leaveRoom: () => {},
  acceptOffer: (_offer: OfferView) => {},
  propose: (_to: number, _treaty: Treaty) => {},
  soundChanged: () => {},
  gift: (_to: number) => {},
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

/** Map, level and rules of the game being set up: each game keeps its own. */
export const currentMapId = (): string => (ui.game === 'provinces' ? ui.prov.map : ui.mapId);
export const currentDifficulty = (): Difficulty => (ui.game === 'provinces' ? ui.prov.difficulty : ui.difficulty);
export const currentRules = (): Rules => (ui.game === 'provinces' ? { ...defaultRules(), mode: 'provinces', ...boardRules({ ...DEFAULT_RULES, ...ui.prov, turnSeconds: ui.prov.turnSeconds || (ui.room === null ? 0 : ROOM_TURN) }) } : ui.rules);

/** Who sits at the board: the chosen ruler, or the player's own name and colour. */
export function boardIdentity(): { name: string; color: string } {
  const r = rulerRegistry.get(ui.prov.me);
  if (r) return { name: r.name, color: r.color };
  // "Du" is how the profile starts out; on a board with others that is nobody's name.
  return { name: ui.nation.ruler === 'Du' ? (ui.profile?.display_name ?? 'Spieler') : ui.nation.ruler, color: ui.nation.primary };
}

/** Opponents for a map: the player's choice, or the map's own numbers. The province game has its rulers instead. */
export function optionsFor(pack: MapPackDefinition): MapOptions {
  if (ui.game === 'provinces') return { nations: ui.prov.rulers.length, tribes: 0 };
  return ui.options[pack.id] ?? spawnsOf(pack);
}
export const maxOptions = (pack: MapPackDefinition): MapOptions => {
  const own = spawnsOf(pack);
  return { nations: own.nations, tribes: Math.min(500, Math.max(own.tribes * 2, 20)) };
};

/** The pack with the chosen number of opponents (`createGame` counts them). The host sends it, so every peer plays the same. */
export function withOptions(pack: MapPackDefinition, o: MapOptions): MapPackDefinition {
  const r = currentRules();
  return {
    ...pack,
    ...(ui.game === 'main' && ui.options[pack.id] ? { opponents: { nations: o.nations, tribes: o.tribes } } : {}),
    ...(customRules(r) ? { rules: ruleFields(r) } : {}),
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
