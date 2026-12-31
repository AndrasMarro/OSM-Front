import type { MapPackDefinition } from '../core/maps/types';
import type { Fact, GameRow } from '../net/account';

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
  /** Largest share of a map ever held, in percent. */
  peak: number;
  fastWins: number;
  boardWins: number;
  classicWins: number;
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
  return {
    games: rows.length,
    wins: count((g) => g.won),
    hardWins: count((g) => g.won && (g.difficulty === 'hard' || g.difficulty === 'impossible')),
    impossibleWins: count((g) => g.won && g.difficulty === 'impossible'),
    peak: Math.max(0, ...rows.map((g) => g.peak_share)),
    fastWins: count((g) => g.won && g.seconds < 600 && g.difficulty !== 'easy'),
    boardWins: count((g) => g.won && g.mode === 'provinces'),
    classicWins: count((g) => g.won && g.mode === 'provinces' && fact(g, 'turns')),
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

export interface Achievement {
  id: string;
  name: string;
  description: string;
  coins: number;
  icon: string;
  goal: number;
  value: (t: Totals) => number;
}

const a = (id: string, name: string, description: string, coins: number, icon: string, goal: number, value: Achievement['value']): Achievement => ({ id, name, description, coins, icon, goal, value });

export const ACHIEVEMENTS: Achievement[] = [
  a('first-game', 'Erste Schritte', 'Beende dein erstes Spiel', 10, 'flag', 1, (t) => t.games),
  a('first-win', 'Erster Sieg', 'Gewinne ein Spiel', 25, 'trophy', 1, (t) => t.wins),
  a('wins-10', 'Feldherr', 'Gewinne 10 Spiele', 100, 'military_tech', 10, (t) => t.wins),
  a('wins-50', 'Eroberer', 'Gewinne 50 Spiele', 400, 'crown', 50, (t) => t.wins),
  a('hard-win', 'Harte Schule', 'Gewinne auf „Schwer“ oder „Unmöglich“', 75, 'shield', 1, (t) => t.hardWins),
  a('impossible-win', 'Unmöglich? Nein.', 'Gewinne auf „Unmöglich“', 200, 'bolt', 1, (t) => t.impossibleWins),
  a('share-50', 'Halbe Karte', 'Beherrsche 50 % einer Karte', 50, 'public', 50, (t) => t.peak),
  a('share-90', 'Fast alles meins', 'Beherrsche 90 % einer Karte', 150, 'map', 90, (t) => t.peak),
  a('fast-win', 'Blitzsieg', 'Gewinne in unter 10 Minuten, mindestens auf „Normal“', 100, 'speed', 1, (t) => t.fastWins),
  a('board-win', 'Brettmeister', 'Gewinne eine Partie Provinzen', 50, 'casino', 1, (t) => t.boardWins),
  a('classic-win', 'Wie am Tisch', 'Gewinne Provinzen im klassischen Modus', 75, 'history', 1, (t) => t.classicWins),
  a('board-10', 'Großmeister', 'Gewinne 10 Partien Provinzen', 200, 'stars', 10, (t) => t.boardWins),
  a('conquered-25', 'Bezwinger', 'Besiege insgesamt 25 Gegner', 50, 'swords', 25, (t) => t.conquered),
  a('conquered-250', 'Schrecken der Nachbarn', 'Besiege insgesamt 250 Gegner', 250, 'skull', 250, (t) => t.conquered),
  a('online-game', 'In guter Gesellschaft', 'Spiele eine Partie im Mehrspieler', 25, 'groups', 1, (t) => t.onlineGames),
  a('online-win', 'Platz eins', 'Gewinne eine Partie im Mehrspieler', 75, 'hub', 1, (t) => t.onlineWins),
  a('online-10', 'Stammgast', 'Spiele 10 Partien im Mehrspieler', 150, 'diversity_3', 10, (t) => t.onlineGames),
  a('maps-10', 'Weltenbummler', 'Spiele auf 10 verschiedenen Karten', 100, 'landscape', 10, (t) => t.maps),
  a('historic-5', 'Geschichtsstunde', 'Gewinne auf 5 verschiedenen historischen Karten', 200, 'account_balance', 5, (t) => t.historic),
  a('planet-win', 'Nicht von dieser Welt', 'Gewinne auf dem Mars oder dem Mond', 75, 'rocket_launch', 1, (t) => t.planetWins),
  a('mirv', 'Der rote Knopf', 'Starte eine MIRV', 50, 'explosion', 1, (t) => t.mirvs),
  a('landing', 'Land in Sicht', 'Schicke ein Transportschiff an eine fremde Küste', 25, 'anchor', 1, (t) => t.landings),
  a('hours-10', 'Dauerbrenner', 'Spiele insgesamt 10 Stunden', 150, 'timer', 36_000, (t) => t.seconds),
  a('friend', 'Verbündete fürs Leben', 'Finde einen Freund', 25, 'handshake', 1, (t) => t.friends),
];

export const achievement = (id: string) => ACHIEVEMENTS.find((x) => x.id === id);

/** "3/10" and the filled part of the bar; time is shown in hours. */
export function progress(x: Achievement, t: Totals): { text: string; part: number } {
  const value = Math.min(x.goal, x.value(t));
  const shown = (v: number) => (x.id === 'hours-10' ? `${Math.floor(v / 3600)} Std.` : x.id.startsWith('share') ? `${Math.floor(v)} %` : `${v}`);
  return { text: `${shown(value)}/${shown(x.goal)}`, part: value / x.goal };
}

/** The `facts` of a finished game. `sent`: what the player's units in it were. */
export function gameFacts(pack: Partial<Pick<MapPackDefinition, 'year' | 'terrain'>>, turns: boolean, sent: Iterable<'mirv' | 'landing'>): Fact[] {
  return [...(pack.year === undefined ? [] : ['historic' as const]), ...(pack.terrain?.type === 'planet' ? ['planet' as const] : []), ...(turns ? ['turns' as const] : []), ...sent];
}
