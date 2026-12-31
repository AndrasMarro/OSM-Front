import { build, sell, upgrade } from './buildings';
import type { Treaty } from './diplomacy';
import type { Game } from './game';
import { place, proceed, shift, strike, type ProvinceResult } from './provinces';
import { launch, moveWarship, recall, sellUnit } from './units';

/** Commands that make no sense in provinces mode (no cell wars, buildings, units or troop gifts); the province commands make none elsewhere. */
const CELL_WAR: readonly string[] = ['attack', 'build', 'upgrade', 'launch', 'recall', 'moveWarship', 'rally', 'aid', 'sell', 'sellUnit'];
const PROVINCE_WAR: readonly string[] = ['place', 'strike', 'shift', 'proceed'];

/**
 * Everything a player can order, as plain JSON. In multiplayer these travel
 * over the network and are executed by every peer at the same tick, so
 * `execute` is the only door through which players change the game.
 */
export type Command =
  | { type: 'attack'; target: number; percent: number }
  /** Calls off the running attack on `target` (a faction id, or 0 for free land). */
  | { type: 'retreat'; target: number }
  | { type: 'build'; def: string; cell: number }
  /** Raises the faction's building on this cell one level. */
  | { type: 'upgrade'; cell: number }
  /** Sells the faction's building on this cell. */
  | { type: 'sell'; cell: number }
  /** Sells one of the faction's warships (unit id). */
  | { type: 'sellUnit'; unit: number }
  | { type: 'launch'; unit: string; cell: number; percent: number }
  /** Sends one of the faction's warships (unit id) back along a sea route to its nearest own port. */
  | { type: 'recall'; unit: number }
  /** Re-stations one of the faction's warships (unit id): it sails to the water cell, which becomes its patrol centre. */
  | { type: 'moveWarship'; unit: number; cell: number }
  | { type: 'propose'; to: number; treaty: Treaty }
  | { type: 'accept'; from: number; treaty: Treaty }
  | { type: 'aid'; to: number; gold: number; troopsPct: number }
  | { type: 'embargo'; to: number; on: boolean }
  /** Moves the troop rally point to one of the faction's own cells; -1 dissolves it. */
  | { type: 'rally'; cell: number }
  /** Provinces mode: puts `amount` troops of the reserve on one of the faction's provinces. */
  | { type: 'place'; province: number; amount: number }
  /** Provinces mode: dice battle from an own province against a neighbouring one, with `amount` troops (at most all but one). */
  | { type: 'strike'; from: number; to: number; amount: number }
  /** Provinces mode: moves `amount` troops (at most all but one) between own provinces, see `reachable`. */
  | { type: 'shift'; from: number; to: number; amount: number }
  /** Classic mode: on to the next phase of the turn, or with `end` straight to the next nation. */
  | { type: 'proceed'; end: boolean };

/** `pending`: the offer went to a player, who has yet to answer. `refused`: declined, or not a valid order. `paused`: see Lockstep. */
export type CommandResult = ProvinceResult | 'pending' | 'refused' | 'paused';

const TREATIES: readonly unknown[] = ['NonAggressionPact', 'Alliance', 'TradeAgreement'];
const int = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/**
 * Executes one command for a faction. Commands arrive from other machines:
 * anything malformed is refused, never thrown on, so all peers stay in step.
 */
export function execute(g: Game, factionId: number, cmd: Command): CommandResult {
  if (!g.factions[factionId]?.alive || typeof cmd !== 'object' || cmd === null) return 'refused';
  const lastCell = g.owner.length - 1;
  const lastFaction = g.factions.length - 1;
  const d = g.diplo;
  const provinces = g.provinces;
  if ((provinces ? CELL_WAR : PROVINCE_WAR).includes(cmd.type)) return 'disabled';
  const lastProvince = (provinces?.provinces.length ?? 0) - 1;
  switch (cmd.type) {
    case 'attack':
      if (!int(cmd.target, 0, lastFaction) || !int(cmd.percent, 1, 100)) return 'refused';
      return g.attack(factionId, cmd.target, cmd.percent) ? 'ok' : 'target';
    case 'retreat':
      if (!int(cmd.target, 0, lastFaction)) return 'refused';
      return g.retreat(factionId, cmd.target) ? 'ok' : 'target';
    case 'build':
      if (typeof cmd.def !== 'string' || !int(cmd.cell, 0, lastCell)) return 'refused';
      return build(g, factionId, cmd.def, cmd.cell);
    case 'upgrade':
      if (!int(cmd.cell, 0, lastCell)) return 'refused';
      return upgrade(g, factionId, cmd.cell);
    case 'sell':
      if (!int(cmd.cell, 0, lastCell)) return 'refused';
      return sell(g, factionId, cmd.cell);
    case 'sellUnit':
      if (!int(cmd.unit, 0, Number.MAX_SAFE_INTEGER)) return 'refused';
      return sellUnit(g, factionId, cmd.unit);
    case 'launch':
      if (typeof cmd.unit !== 'string' || !int(cmd.cell, 0, lastCell) || !int(cmd.percent, 0, 100)) return 'refused';
      return launch(g, factionId, cmd.unit, cmd.cell, cmd.percent);
    case 'recall':
      if (!int(cmd.unit, 0, Number.MAX_SAFE_INTEGER)) return 'refused';
      return recall(g, factionId, cmd.unit);
    case 'moveWarship':
      if (!int(cmd.unit, 0, Number.MAX_SAFE_INTEGER) || !int(cmd.cell, 0, lastCell)) return 'refused';
      return moveWarship(g, factionId, cmd.unit, cmd.cell);
    case 'propose':
      if (!int(cmd.to, 1, lastFaction) || !TREATIES.includes(cmd.treaty)) return 'refused';
      if (d.propose(g, factionId, cmd.to, cmd.treaty)) return 'ok';
      return d.offered(g, factionId, cmd.to, cmd.treaty) ? 'pending' : 'refused';
    case 'accept':
      if (!int(cmd.from, 1, lastFaction) || !TREATIES.includes(cmd.treaty)) return 'refused';
      return d.accept(g, factionId, cmd.from, cmd.treaty) ? 'ok' : 'refused';
    case 'aid': {
      if (!int(cmd.to, 1, lastFaction) || !int(cmd.gold, 0, 1e9) || !int(cmd.troopsPct, 0, 100)) return 'refused';
      const gold = cmd.gold > 0 && d.sendAid(g, factionId, cmd.to, 'gold', cmd.gold);
      const troops = cmd.troopsPct > 0 && d.sendAid(g, factionId, cmd.to, 'troops', (g.factions[factionId].troops * cmd.troopsPct) / 100);
      return gold || troops ? 'ok' : cmd.gold > 0 ? 'gold' : 'troops';
    }
    case 'embargo':
      if (!int(cmd.to, 1, lastFaction) || cmd.to === factionId) return 'refused';
      d.setEmbargo(factionId, cmd.to, cmd.on === true);
      return 'ok';
    case 'rally':
      if (!int(cmd.cell, -1, lastCell) || (cmd.cell >= 0 && g.owner[cmd.cell] !== factionId)) return 'place';
      g.factions[factionId].rally = cmd.cell;
      return 'ok';
    case 'place':
      if (!int(cmd.province, 0, lastProvince) || !int(cmd.amount, 1, 1e9)) return 'refused';
      return place(g, g.factions[factionId], cmd.province, cmd.amount);
    case 'strike':
      if (!int(cmd.from, 0, lastProvince) || !int(cmd.to, 0, lastProvince) || !int(cmd.amount, 1, 1e9)) return 'refused';
      return strike(g, g.factions[factionId], cmd.from, cmd.to, cmd.amount);
    case 'shift':
      if (!int(cmd.from, 0, lastProvince) || !int(cmd.to, 0, lastProvince) || !int(cmd.amount, 1, 1e9)) return 'refused';
      return shift(g, g.factions[factionId], cmd.from, cmd.to, cmd.amount);
    case 'proceed':
      if (typeof cmd.end !== 'boolean') return 'refused';
      return proceed(g, g.factions[factionId], cmd.end);
    default:
      return 'refused';
  }
}
