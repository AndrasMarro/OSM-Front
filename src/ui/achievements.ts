import type { MapPackDefinition } from '../core/maps/types';
import type { Fact, GameRow } from '../net/account';
import { t as tr } from '../i18n';

/**
 * The achievements. Ids, coins and conditions are also in supabase/schema.sql, which awards them; here are their
 * names and how far the player has got. A test keeps ids and coins alike.
 */

/** What the player's finished games add up to. */
export interface Totals {
  games: number;
  wins: number;
  hardWins: number;
  impossibleWins: number;
  /** Largest share of a map ever held in a campaign, in percent. */
  peak: number;
  fastWins: number;
  mainWins: number;
  mainConquered: number;
  boardWins: number;
  classicWins: number;
  boardHard: number;
  boardOnline: number;
  boardMaps: number;
  conquered: number;
  onlineGames: number;
  onlineWins: number;
  maps: number;
  historic: number;
  planetWins: number;
  mirvs: number;
  landings: number;
  seconds: number;
  friends: number;
}

export function totals(rows: GameRow[], friends = 0): Totals {
  const count = (has: (g: GameRow) => boolean) => rows.filter(has).length;
  const maps = (has: (g: GameRow) => boolean) => new Set(rows.filter(has).map((g) => g.map)).size;
  const fact = (g: GameRow, f: Fact) => !!g.facts?.includes(f);
  const hard = (g: GameRow) => g.difficulty === 'hard' || g.difficulty === 'impossible';
  const main = rows.filter((g) => g.mode === 'main');
  return {
    games: rows.length,
    wins: count((g) => g.won),
    hardWins: count((g) => g.won && hard(g)),
    impossibleWins: count((g) => g.won && g.difficulty === 'impossible'),
    peak: Math.max(0, ...main.map((g) => g.peak_share)),
    fastWins: main.filter((g) => g.won && g.seconds < 600 && g.difficulty !== 'easy').length,
    mainWins: main.filter((g) => g.won).length,
    mainConquered: main.reduce((sum, g) => sum + (g.conquered ?? 0), 0),
    boardWins: count((g) => g.won && g.mode === 'provinces'),
    classicWins: count((g) => g.won && g.mode === 'provinces' && fact(g, 'turns')),
    boardHard: count((g) => g.won && g.mode === 'provinces' && hard(g)),
    boardOnline: count((g) => g.multiplayer && g.mode === 'provinces'),
    boardMaps: maps((g) => g.won && g.mode === 'provinces'),
    conquered: rows.reduce((sum, g) => sum + (g.conquered ?? 0), 0),
    onlineGames: count((g) => g.multiplayer),
    onlineWins: count((g) => g.multiplayer && g.won),
    maps: maps(() => true),
    historic: maps((g) => g.won && fact(g, 'historic')),
    planetWins: count((g) => g.won && fact(g, 'planet')),
    mirvs: count((g) => fact(g, 'mirv')),
    landings: count((g) => fact(g, 'landing')),
    seconds: rows.reduce((sum, g) => sum + g.seconds, 0),
    friends,
  };
}

/** Which game an achievement belongs to; `both`: any game counts. */
export type AchievementGroup = 'both' | 'main' | 'provinces';
export interface Achievement {
  id: string;
  group: AchievementGroup;
  name: string;
  description: string;
  coins: number;
  icon: string;
  goal: number;
  value: (t: Totals) => number;
}

const a = (group: AchievementGroup, id: string, name: string, description: string, coins: number, icon: string, goal: number, value: Achievement['value']): Achievement => ({ id, group, name, description, coins, icon, goal, value });

export const ACHIEVEMENTS: Achievement[] = [
  a('both', 'first-game', 'Erste Schritte', 'Beende dein erstes Spiel', 10, 'flag', 1, (t) => t.games),
  a('both', 'first-win', 'Erster Sieg', 'Gewinne ein Spiel', 25, 'trophy', 1, (t) => t.wins),
  a('both', 'wins-10', 'Feldherr', 'Gewinne 10 Spiele', 100, 'military_tech', 10, (t) => t.wins),
  a('both', 'wins-50', 'Eroberer', 'Gewinne 50 Spiele', 400, 'crown', 50, (t) => t.wins),
  a('both', 'hard-win', 'Harte Schule', 'Gewinne auf „Schwer“ oder „Unmöglich“', 75, 'shield', 1, (t) => t.hardWins),
  a('both', 'impossible-win', 'Unmöglich? Nein.', 'Gewinne auf „Unmöglich“', 200, 'bolt', 1, (t) => t.impossibleWins),
  a('both', 'conquered-25', 'Bezwinger', 'Besiege insgesamt 25 Gegner', 50, 'swords', 25, (t) => t.conquered),
  a('both', 'conquered-250', 'Schrecken der Nachbarn', 'Besiege insgesamt 250 Gegner', 250, 'skull', 250, (t) => t.conquered),
  a('both', 'online-game', 'In guter Gesellschaft', 'Spiele eine Partie im Mehrspieler', 25, 'groups', 1, (t) => t.onlineGames),
  a('both', 'online-win', 'Platz eins', 'Gewinne eine Partie im Mehrspieler', 75, 'hub', 1, (t) => t.onlineWins),
  a('both', 'online-10', 'Stammgast', 'Spiele 10 Partien im Mehrspieler', 150, 'diversity_3', 10, (t) => t.onlineGames),
  a('both', 'maps-10', 'Weltenbummler', 'Spiele auf 10 verschiedenen Karten', 100, 'landscape', 10, (t) => t.maps),
  a('both', 'historic-5', 'Geschichtsstunde', 'Gewinne auf 5 verschiedenen historischen Karten', 200, 'account_balance', 5, (t) => t.historic),
  a('both', 'planet-win', 'Nicht von dieser Welt', 'Gewinne auf dem Mars oder dem Mond', 75, 'rocket_launch', 1, (t) => t.planetWins),
  a('both', 'hours-10', 'Dauerbrenner', 'Spiele insgesamt 10 Stunden', 150, 'timer', 36_000, (t) => t.seconds),
  a('both', 'friend', 'Verbündete fürs Leben', 'Finde einen Freund', 25, 'handshake', 1, (t) => t.friends),
  a('main', 'landing', 'Land in Sicht', 'Schicke ein Transportschiff an eine fremde Küste', 25, 'anchor', 1, (t) => t.landings),
  a('main', 'share-50', 'Halbe Karte', 'Beherrsche im Feldzug 50 % einer Karte', 50, 'public', 50, (t) => t.peak),
  a('main', 'share-90', 'Fast alles meins', 'Beherrsche im Feldzug 90 % einer Karte', 150, 'map', 90, (t) => t.peak),
  a('main', 'fast-win', 'Blitzsieg', 'Gewinne einen Feldzug in unter 10 Minuten, mindestens auf „Normal“', 100, 'speed', 1, (t) => t.fastWins),
  a('main', 'mirv', 'Der rote Knopf', 'Starte eine MIRV', 50, 'explosion', 1, (t) => t.mirvs),
  a('main', 'main-wins-10', 'Kriegsherr', 'Gewinne 10 Feldzüge', 150, 'swords', 10, (t) => t.mainWins),
  a('main', 'main-conquered-100', 'Ein Reich nach dem anderen', 'Besiege in Feldzügen 100 Gegner', 150, 'castle', 100, (t) => t.mainConquered),
  a('provinces', 'board-win', 'Brettmeister', 'Gewinne eine Partie Provinzen', 50, 'casino', 1, (t) => t.boardWins),
  a('provinces', 'classic-win', 'Wie am Tisch', 'Gewinne Provinzen im klassischen Modus', 75, 'history', 1, (t) => t.classicWins),
  a('provinces', 'board-online', 'Spieleabend', 'Spiele Provinzen im Mehrspieler', 50, 'groups', 1, (t) => t.boardOnline),
  a('provinces', 'board-hard', 'Kühler Kopf', 'Gewinne Provinzen auf „Schwer“ oder „Unmöglich“', 100, 'target', 1, (t) => t.boardHard),
  a('provinces', 'board-maps-5', 'Kartensammler', 'Gewinne Provinzen auf 5 verschiedenen Karten', 150, 'map', 5, (t) => t.boardMaps),
  a('provinces', 'board-10', 'Großmeister', 'Gewinne 10 Partien Provinzen', 200, 'stars', 10, (t) => t.boardWins),
];

export const achievement = (id: string) => ACHIEVEMENTS.find((x) => x.id === id);

/** These can be reached in the middle of a game; the others take a finished or a won one. */
const LIVE = new Set(['landing', 'mirv', 'share-50', 'share-90', 'conquered-25', 'conquered-250', 'main-conquered-100', 'hours-10']);
/** How far the player is, with what the running game adds. */
export const progressNow = (x: Achievement, rows: GameRow[], live: GameRow | null, friends = 0) => progress(x, totals(live && LIVE.has(x.id) ? [live, ...rows] : rows, friends));
/** The achievements the running game has just completed: they count once it is decided. */
export const liveDone = (rows: GameRow[], live: GameRow, earned: string[]): string[] => {
  const now = totals([live, ...rows]);
  return ACHIEVEMENTS.filter((x) => LIVE.has(x.id) && !earned.includes(x.id) && x.value(now) >= x.goal).map((x) => x.id);
};

/** "3/10" and the filled part of the bar; time is shown in hours. */
export function progress(x: Achievement, t: Totals): { text: string; part: number } {
  const value = Math.min(x.goal, x.value(t));
  const shown = (v: number) => (x.id === 'hours-10' ? tr('{n} Std.', { n: Math.floor(v / 3600) }) : x.id.startsWith('share') ? tr('{n} %', { n: Math.floor(v) }) : `${v}`);
  return { text: `${shown(value)}/${shown(x.goal)}`, part: value / x.goal };
}

/** The `facts` of a finished game. `sent`: what the player's units in it were. */
export function gameFacts(pack: Partial<Pick<MapPackDefinition, 'year' | 'terrain'>>, turns: boolean, sent: Iterable<'mirv' | 'landing'>): Fact[] {
  return [...(pack.year === undefined ? [] : ['historic' as const]), ...(pack.terrain?.type === 'planet' ? ['planet' as const] : []), ...(turns ? ['turns' as const] : []), ...sent];
}
