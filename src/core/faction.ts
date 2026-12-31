import type { Game } from './game';
import type { Bonus, NationProfile } from './nation';
import type { FactionRuler } from './rulers';

export type FactionType = 'HUMAN_NATION' | 'AI_NATION' | 'AI_TRIBE';

/** Every entity on the map: human players, AI nations and tribes. Index in `Game.factions` equals `id`. */
export interface Faction {
  id: number;
  name: string;
  type: FactionType;
  /** Elite/great tribe (warlord clan, confederation). Only meaningful for AI_TRIBE. */
  elite: boolean;
  /** Terrain at the spawn point. Elite tribes get a defence bonus on it. */
  homeTerrain: number;
  troops: number;
  cells: number;
  /** Largest cell count so far, decaying slowly. Far below it a faction is collapsing. */
  peak: number;
  /** Sum of CAPACITY over all owned cells. */
  capacity: number;
  gold: number;
  /** Derived once per second from territory, buildings and trade: gold per tick. */
  income: number;
  /** Extra troop capacity and growth (percent) from buildings. */
  cityCapacity: number;
  growthPct: number;
  /** Tick until which the traitor malus (weaker defence) lasts. */
  traitorUntil: number;
  /** Most recent war opponent (0 = none). The AI aims its special weapons at it. */
  enemy: number;
  /** A tribe under the protection of a trading nation defends a little better. */
  protected: boolean;
  /** A player's self-made nation: name, colours, flag and doctrine. AI factions have none. */
  nation: NationProfile | null;
  /** Id of a flag from the library (a real country's, for AI nations named after one), or null. */
  flag: string | null;
  /** Provinces mode: the historical ruler an AI plays, with its colour. Absent on everybody else. */
  ruler?: FactionRuler;
  /** The doctrine's bonuses (all zero without one). */
  bonus: Bonus;
  /** Cell of the troop rally point, or -1. Land around it is defended harder. */
  rally: number;
  alive: boolean;
  /** Teams mode: 1-based team, 0 = none. Teammates are permanently allied. */
  team: number;
  /** Capitals mode: the cell of the capital (its start), or -1. Losing it ends the nation. */
  capital: number;
  /** Provinces mode: troops still to be placed on provinces. */
  reserve: number;
  /** AI personality, 0..100: how readily it starts wars. */
  aggression: number;
  /** Faction that last took a cell from us (0 = none). Cleared once the AI has reacted. */
  lastAttacker: number;
  /** Bordering factions and free land, refreshed once per second. */
  neighbors: number[];
  bordersNeutral: boolean;
  /** Coordinate sums for the label centroid, and a grow-only bounding box. */
  sumX: number;
  sumY: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface FactionSpec {
  name: string;
  type: FactionType;
  elite?: boolean;
  nation?: NationProfile;
  flag?: string;
  ruler?: FactionRuler;
  /** Start strength of a map's spawn point, 1 to 4: start area, troops, gold and population growth rise with it. */
  strength?: number;
  /** Start area in cells for a tribe of the map's setup; without it the kind's spawn radius decides. */
  area?: number;
}

/** A peaceful tribe never attacks, expands, builds or strikes back: a neutral holding worth looting. */
export const peaceful = (f: { type: FactionType; elite?: boolean }): boolean => f.type === 'AI_TRIBE' && !f.elite;

/** Gold a conqueror gets: per cell taken, and once when the last one falls. Nations carry no loot. */
export function loot(f: { type: FactionType; elite?: boolean }): { cell: number; prize: number } {
  if (f.type !== 'AI_TRIBE') return { cell: 0, prize: 0 };
  return f.elite ? { cell: 1, prize: 300 } : { cell: 0.5, prize: 40 };
}

/** A peaceful tribe saves its gold up to this hoard; a conqueror takes it along with the land. */
export const TRIBE_HOARD = 600;

/** Everything conquering this tribe is worth now: its hoard, the loot of its remaining cells and the prize. 0 for nations. */
export function tribeWorth(g: Game, f: Faction): number {
  const { cell, prize } = loot(f);
  return f.type !== 'AI_TRIBE' || !f.alive ? 0 : (peaceful(f) ? f.gold : 0) + ((cell * f.cells + prize) * g.rules.incomePct) / 100;
}

interface Rules {
  /** Growth per tick in per-mille of the logistic term. */
  growth: number;
  startTroops: number;
  /** Troop capacity independent of territory. */
  baseCapacity: number;
  spawnRadius: number;
  /** AI stops grabbing free land beyond this many cells (peaceful tribes never grab any). */
  maxCells: number;
  startGold: number;
  /** Gold per tick: a flat part plus a part per owned cell. */
  income: number;
  cellIncome: number;
}

const NATION: Rules = { growth: 6, startTroops: 2000, baseCapacity: 3000, spawnRadius: 5, maxCells: Infinity, startGold: 300, income: 0.5, cellIncome: 0.0015 };
// A peaceful tribe has no capacity of its own: its troops follow its land.
const TRIBE: Rules = { growth: 2, startTroops: 300, baseCapacity: 0, spawnRadius: 3, maxCells: 0, startGold: 0, income: 0.1, cellIncome: 0.0005 };
const ELITE_TRIBE: Rules = { growth: 4, startTroops: 6000, baseCapacity: 8000, spawnRadius: 4, maxCells: 400, startGold: 100, income: 0.3, cellIncome: 0.001 };

export function rulesOf(f: { type: FactionType; elite?: boolean }): Rules {
  return f.type !== 'AI_TRIBE' ? NATION : f.elite ? ELITE_TRIBE : TRIBE;
}
