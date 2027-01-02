import { decide } from './ai';
import { refreshEconomy, type Building } from './buildings';
import { Diplomacy, TRAITOR_DEFENSE_PCT } from './diplomacy';
import { loot, peaceful, rulesOf, TRIBE_HOARD, type Faction, type FactionSpec } from './faction';
import { Islands } from './islands';
import type { Division } from './maps/division';
import { type Bonus, bonusOf, NO_BONUS } from './nation';
import { mulberry32 } from './rng';
import { giveWay, normalizeSeats, TEMPERS, type RulerSeat } from './rulers';
import { CAPACITY, CONQUER_DELAY, DEFENSE_PCT, isLand, Terrain } from './terrain';
import { buildProvinces, freeProvinceNear, GARRISONS, reinforce, ROUND_SECONDS, roundTicksLeft, setProvinceOwner, START_RESERVE, START_TROOPS, START_TROOPS_LIMITS, stepTurns, syncTroops, type Garrison, type ProvinceMap, type Throw, type TurnState } from './provinces';
import { seaMap, stepUnits, type Unit } from './units';

export const TICKS_PER_SECOND = 10;
/** Classic mode: ticks between two actions of an AI's turn, slow enough to follow. */
export const AI_STEP_TICKS = 5;
/** Owner id of unowned cells. Also the "target" of an expansion into free land. */
export const NEUTRAL = 0;

/**
 * Attack fronts are scheduled into a ring of per-tick buckets; delays must stay below this.
 * Worst case: terrain 12 + jitter 1 + defenders 8 + fort 4 + fallout 6 = 31.
 */
const RING = 32;
const MAX_TERRAIN_DELAY = 12;
const FALLOUT_DELAY = 6;
/** A fresh beachhead (a landing from the sea or the air) holds out this long, ... */
export const BEACHHEAD_TICKS = 300;
/** ... within this radius ... */
export const BEACHHEAD_RADIUS = 6;
/** ... with this much extra defence, and this much slower to retake. */
const BEACHHEAD_DEFENSE_PCT = 200;
const BEACHHEAD_SLOW = 4;
/** Troops it takes to settle a cell of free land, on top of its terrain cost. */
const SETTLE_COST = 10;
/** Around its rally point (within this many cells) a faction's land costs attackers this much more. */
export const RALLY_RADIUS = 8;
const RALLY_DEFENSE_PCT = 50;
/** Extra defence for every time a faction is larger than its attacker beyond once, and the most of it: 4 times the land and more. */
const DEPTH_DEFENSE_PCT = 20;
const DEPTH_DEFENSE_MAX_PCT = 60;
/** A tribe that pays tribute to a nation defends this much better. */
const PROTECTED_DEFENSE_PCT = 115;
/** Events older than this many ticks are dropped. */
const EVENT_TICKS = 40;
/** Troops above the cap shrink by 1/this of the excess per tick (half gone in about 7 s). */
const OVERFLOW_DECAY = 100;
/** Lower bound for the capacity knee R, so small maps do not cap early. */
const MIN_CAPACITY_KNEE = 60_000;
/** Share of the troops lost when an attack on a faction is called off (free land costs nothing). */
export const RETREAT_LOSS_PCT = 20;
/** Smallest free land mass a faction can start on. */
export const MIN_START_CELLS = 4;
/** Extra population growth in percent for every point of start strength above 1, so that a great power stays one for a while. */
const STRENGTH_GROWTH_PCT = 20;
const strengthened = (bonus: Bonus, strength = 1): Bonus => ({ ...bonus, growthPct: bonus.growthPct + Math.round(STRENGTH_GROWTH_PCT * (strength - 1)) });

/** Something worth showing: explosions, interceptions, landings. No effect on the simulation. */
export interface GameEvent {
  type: 'explosion' | 'nuke' | 'intercept' | 'landing' | 'repelled' | 'hit' | 'sunk' | 'captured' | 'battle' | 'capital' | 'conquest';
  cell: number;
  radius: number;
  tick: number;
  /** 'repelled' landings: who landed, with how many troops, against how many defenders. 'hit'/'sunk': whose ship it was. */
  owner?: number;
  attack?: number;
  defense?: number;
  /** 'hit'/'sunk' from a warship or fort: the cell the shot came from (for shell trails). */
  from?: number;
  /** 'sunk' transport: the troops lost with it. 'repelled' with `aborted`: the troops that turned back. */
  troops?: number;
  /** 'battle' (provinces): `owner` struck with `attack` troops against `defense`; `troops` survived. 'capital': `owner` took the capital of the nation that fell. */
  /** 'repelled' only: the landing was called off because the shore now belongs to a treaty partner; `owner` is the lander. */
  aborted?: boolean;
  /** 'conquest': `owner` took the last cell of faction `loser` and got `gold` as a prize (0 for nations). */
  loser?: number;
  gold?: number;
  /** 'battle' only: whose province was struck (0 = neutral). */
  against?: number;
  /** 'battle' only: the defenders still standing; 0 = the province was taken. What it is now may be another battle's work. */
  left?: number;
  /** 'battle' only: every throw in order, the attacker's and the defender's dice, highest first. */
  rolls?: Throw[];
}

/** A front flooding from `attacker` into the territory of `target`. */
export interface Attack {
  attacker: number;
  target: number;
  troops: number;
  /** buckets[tick % RING] holds the cells that become conquerable at that tick. */
  buckets: number[][];
  /** Number of cells queued in all buckets. */
  pending: number;
  /** Set for one tick while a stronger counter-attack pins this one down. */
  held: boolean;
  /** Ticks since this attack last took a cell. */
  idle: number;
  /** A cell was too expensive since the last conquest (or reinforcement). */
  short?: boolean;
}

/** A real city of the world on this map. A city building on or next to it merges with it. */
export interface RealCity {
  cell: number;
  name: string;
  /** 1 world metropolis, 2 big city, 3 regional centre. */
  tier: 1 | 2 | 3;
}
/** How far from a real city (in cells, Chebyshev) a building still merges with it. */
export const CITY_REACH = 2;
/** A cell falls only if this many of its eight neighbours are the attacker's already: no spikes, no speckles. */
const COHESION = 2;
/** An attack that has taken nothing for this long may ignore cohesion, so that it can never get stuck. */
const COHESION_PATIENCE = 6;
/** A cell the attack cannot afford comes up again this many ticks later, ... */
const RETRY_TICKS = 5;
/** Cells of free land that fall in the tick after the order; the rest of that front keeps its ordinary delay. */
const FIRST_CELLS = 2;
/** ... and an attack that is short and has taken nothing for this long is over. */
const BROKE_PATIENCE = 10;
/** A faction below this share of its largest size, and weaker than the attacker, is collapsing. */
const COLLAPSE_PCT = 25;
/** What is left of that largest size after a second: an old empire is not collapsing forever. */
const PEAK_DECAY = 0.995;
/** Where attack and counter-attack meet, each side loses this share of the weaker force per tick. */
const CLASH_DIVISOR = 20;

export type Difficulty = 'easy' | 'normal' | 'hard' | 'impossible';

/** How the AI is held back or favoured. */
export interface Level {
  /** The AI's population growth and gold income, in percent of the normal rate. */
  aiGrowthPct: number;
  aiIncomePct: number;
  /** Ticks before the AI may pick a player as prey. */
  peaceTicks: number;
  /** The AI's appetite for war, in percent. */
  aggressionPct: number;
  /** Land an AI nation needs before it builds something, in percent: lower means it arms earlier and more densely. */
  armsPct: number;
  /** AI nations close ranks against a player who has outgrown them. */
  coalition: boolean;
}

export const DIFFICULTY: Record<Difficulty, Level> = {
  easy: { aiGrowthPct: 60, aiIncomePct: 100, peaceTicks: 1200, aggressionPct: 60, armsPct: 100, coalition: false },
  normal: { aiGrowthPct: 85, aiIncomePct: 100, peaceTicks: 450, aggressionPct: 100, armsPct: 100, coalition: false },
  hard: { aiGrowthPct: 110, aiIncomePct: 100, peaceTicks: 0, aggressionPct: 120, armsPct: 100, coalition: false },
  impossible: { aiGrowthPct: 135, aiIncomePct: 140, peaceTicks: 0, aggressionPct: 150, armsPct: 60, coalition: true },
};

/**
 * House rules the host picks for a game: extra start gold for every nation, income and growth for everybody in
 * percent, and buildings or units that cannot be built or sent (by id).
 */
export interface Rules {
  startGold: number;
  incomePct: number;
  growthPct: number;
  disabled: string[];
  /** Game mode; default 'ffa'. */
  mode?: GameMode;
  /** Teams mode: number of teams, 2-4 (default 2). */
  teams?: number;
  /** Share of the land (provinces mode: of the provinces) that wins, 50-100 (default 80). */
  victoryPct?: number;
  /** Timed mode: length in minutes, 5-60 (default 20). */
  minutes?: number;
  /** Provinces mode: the classic game, nation by nation in turns (default false). */
  turns?: boolean;
  /** Classic game: time limit of a turn in seconds, 30-300; 0 = none (default). */
  turnSeconds?: number;
  /** Provinces mode: the AI opponents, at most 15; absent means five random rulers. */
  rulers?: RulerSeat[];
  /** Provinces mode in real time: seconds between two reinforcements, 10-120 (default 30). */
  roundSeconds?: number;
  /** Provinces mode: troops in a nation's first province, 3-20 (default 5). */
  startTroops?: number;
  /** Provinces mode: how strong the neutral provinces are (default 'normal'). */
  garrison?: Garrison;
}
export const DEFAULT_RULES: Rules = { startGold: 0, incomePct: 100, growthPct: 100, disabled: [] };

export type GameMode = 'ffa' | 'teams' | 'capitals' | 'timed' | 'provinces';
export const GAME_MODES: readonly GameMode[] = ['ffa', 'teams', 'capitals', 'timed', 'provinces'];
/** The rules with every optional field filled in and clamped; old saves and clients without the fields play as ffa at 80 %. */
export type FullRules = Required<Rules>;

export function normalizeRules(r: Rules = DEFAULT_RULES): FullRules {
  const num = (v: unknown, min: number, max: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : dflt);
  return {
    startGold: r.startGold,
    incomePct: r.incomePct,
    growthPct: r.growthPct,
    disabled: r.disabled,
    mode: GAME_MODES.includes(r.mode as GameMode) ? (r.mode as GameMode) : 'ffa',
    teams: num(r.teams, 2, 4, 2),
    victoryPct: num(r.victoryPct, 50, 100, 80),
    minutes: num(r.minutes, 5, 60, 20),
    turns: r.turns === true,
    turnSeconds: typeof r.turnSeconds === 'number' && r.turnSeconds > 0 ? num(r.turnSeconds, 30, 300, 0) : 0,
    rulers: normalizeSeats(r.rulers),
    roundSeconds: num(r.roundSeconds, ROUND_SECONDS.min, ROUND_SECONDS.max, ROUND_SECONDS.default),
    startTroops: num(r.startTroops, START_TROOPS_LIMITS.min, START_TROOPS_LIMITS.max, START_TROOPS),
    garrison: Object.hasOwn(GARRISONS, r.garrison as string) ? (r.garrison as Garrison) : 'normal',
  };
}

/** Why and for whom the game is decided. `winners` are faction ids (a whole team, or one nation). */
export interface GameResult {
  winners: number[];
  /** 'share' reached the victory share; 'last' the only nation or team left; 'capital' the same in capitals mode; 'time' the limit ran out. */
  reason: 'share' | 'last' | 'time' | 'capital';
}

/** Capitals mode: land within this many cells of the capital is defended this much harder. */
export const CAPITAL_RADIUS = 3;
const CAPITAL_DEFENSE_PCT = 100;

export interface GameOptions {
  seed: number;
  rules?: Rules;
  /** Default: normal. */
  difficulty?: Difficulty;
  /** Per-terrain multiplier on conquest delay and cost, indexed by terrain id. */
  terrainWeights?: ArrayLike<number | undefined>;
  /** Real cities on the map, as cells. */
  cities?: RealCity[];
  /** Provinces mode: a board cut ahead of time. */
  division?: Division;
}

/**
 * The deterministic simulation. No DOM, no network, no wall clock: state only
 * changes through `step` and the commands (`addFaction`, `attack`, `build`,
 * `launch`, the diplomacy calls), and all randomness comes from the seeded PRNG. Troop counts are fractional, but floating point use
 * is limited to + - * / so results are bit-identical across JS engines.
 */
export class Game {
  readonly width: number;
  readonly height: number;
  readonly terrain: Uint8Array;
  readonly owner: Uint16Array;
  /** factions[0] is a placeholder so that the index equals the faction id. */
  readonly factions: Faction[] = [];
  attacks: Attack[] = [];
  tick = 0;
  readonly landCells: number;
  /** Land capacity above this (R) counts with diminishing returns; fixed at game start from the map's total capacity. */
  readonly capacityKnee: number;
  readonly rng: () => number;
  readonly level: Level;
  private readonly delay: number[];

  buildings: Building[] = [];
  readonly buildingAt = new Map<number, Building>();
  units: Unit[] = [];
  readonly diplo = new Diplomacy();
  /** Per cell: the faction whose fort covers it, the defence bonus in percent and the delay it adds. */
  readonly fortOwner: Uint16Array;
  readonly fortPct: Uint16Array;
  readonly fortSlow: Uint8Array;
  /** Per cell: tick until which it is irradiated. */
  readonly fallout: Uint32Array;
  /** Per cell: 1 while it is free land a missile has burnt; cleared when somebody takes it. Only looks. */
  readonly scorched: Uint8Array;
  readonly rules: FullRules;
  /** Set once, in step(), when the game is decided; the game keeps running. */
  result: GameResult | null = null;
  /** Provinces mode only: the province map and its state. */
  readonly provinces: ProvinceMap | null;
  /** Classic mode: the running turn; null outside it and until a player is there. */
  turn: TurnState | null = null;
  /** Classic mode: nations that have had a turn, and what the AI whose turn it is has done in it. */
  readonly hadTurn = new Set<number>();
  turnActions = 0;
  readonly turnTried = new Set<number>();
  /** Capitals mode: capital cell to the faction it belongs to, and the captures waiting to be settled at the end of the tick. */
  private readonly capitals = new Map<number, number>();
  private fallen: [dead: number, captor: number][] = [];
  /** Most sides (nations or teams) ever alive at once: a game with a single side cannot be "won by elimination". */
  private maxSides = 0;
  private teamsSplit = false;
  events: GameEvent[] = [];
  /** Ids for buildings and units. */
  nextId = 1;
  /** MIRVs anybody has launched in this game: each makes the next one dearer. */
  mirvsLaunched = 0;
  /** Null in provinces mode, which has no landings, islets or ships. */
  readonly islands: Islands | null;
  /** Set when buildings changed; the derived economy is refreshed on the next tick. */
  dirty = false;
  /** Bounding box of the cells that changed since `takeChanges` was last called. */
  private changed = [Infinity, Infinity, -1, -1];
  readonly cities: RealCity[];
  /** Landings of the last BEACHHEAD_TICKS: the troops dig in around them. */
  beachheads: { owner: number; cell: number; until: number }[] = [];
  private readonly cityAt = new Map<number, RealCity>();
  /** Cells that changed hands by conquest in this tick, for the smoothing pass. */
  private flipped: number[] = [];

  constructor(width: number, height: number, terrain: Uint8Array, options: GameOptions) {
    if (terrain.length !== width * height) throw new Error('terrain size does not match grid');
    this.width = width;
    this.height = height;
    this.terrain = terrain;
    this.owner = new Uint16Array(width * height);
    this.fortOwner = new Uint16Array(width * height);
    this.fortPct = new Uint16Array(width * height);
    this.fortSlow = new Uint8Array(width * height);
    this.fallout = new Uint32Array(width * height);
    this.scorched = new Uint8Array(width * height);
    this.rules = normalizeRules(options.rules);
    this.rng = mulberry32(options.seed);
    this.level = DIFFICULTY[options.difficulty ?? 'normal'] ?? DIFFICULTY.normal;
    this.delay = CONQUER_DELAY.map((d, t) =>
      d === 0 ? 0 : Math.min(MAX_TERRAIN_DELAY, Math.max(1, Math.round(d * (options.terrainWeights?.[t] ?? 1)))),
    );
    this.cities = options.cities ?? [];
    for (const c of this.cities) if (!this.cityAt.has(c.cell)) this.cityAt.set(c.cell, c);
    let land = 0;
    let capSum = 0;
    for (let i = 0; i < terrain.length; i++)
      if (isLand(terrain[i])) {
        land++;
        capSum += CAPACITY[terrain[i]];
      }
    this.landCells = land;
    const cellWar = this.rules.mode !== 'provinces';
    this.islands = cellWar ? new Islands(width, height, terrain) : null;
    if (cellWar) seaMap(this); // flooded at load, not in the middle of a game
    this.capacityKnee = Math.max(MIN_CAPACITY_KNEE, Math.floor(capSum / 25));
    this.factions.push(this.blankFaction(0, { name: '', type: 'AI_TRIBE' }, 0));
    this.factions[0].alive = false;
    this.provinces = this.rules.mode === 'provinces' ? buildProvinces(this, options.division) : null;
  }

  /** Teammates (teams mode) never fight each other. */
  sameTeam(a: number, b: number): boolean {
    const t = this.factions[a]?.team;
    return !!t && t === this.factions[b]?.team;
  }

  /** Provinces mode: ticks until the next reinforcement. */
  roundTicksLeft(): number {
    return roundTicksLeft(this);
  }

  /** Timed mode: ticks until the time limit, or null in other modes. */
  timeLeftTicks(): number | null {
    return this.rules.mode === 'timed' ? Math.max(0, this.rules.minutes * 60 * TICKS_PER_SECOND - this.tick) : null;
  }

  isFreeLand(cell: number): boolean {
    return this.owner[cell] === NEUTRAL && isLand(this.terrain[cell]);
  }

  /** The real city a building on `cell` would merge with: on it or right next to it, and not built on yet. */
  realCityNear(cell: number): RealCity | null {
    if (this.cityAt.size === 0) return null;
    const at = this.nearest(cell, CITY_REACH, (c) => {
      const city = this.cityAt.get(c);
      return city !== undefined && !this.buildings.some((b) => b.city === city);
    });
    return at < 0 ? null : this.cityAt.get(at)!;
  }

  maxTroops(f: Faction): number {
    return rulesOf(f).baseCapacity + this.landCapacity(f) + f.cityCapacity;
  }

  /** Capacity from owned land: linear up to the knee R, then 2*sqrt(cap*R) - R (continuous, slope 1 at R). */
  landCapacity(f: Faction): number {
    const cap = f.capacity;
    const r = this.capacityKnee;
    return cap <= r ? cap : Math.floor(2 * Math.sqrt(cap * r) - r);
  }

  /** How much a faction's troops change in one tick: growth below the cap, decay above it. */
  growthOf(f: Faction): number {
    const max = this.maxTroops(f);
    // Troops back from a campaign cannot be fed for long above the cap.
    if (f.troops >= max) return -(f.troops - max) / OVERFLOW_DECAY;
    // Logistic growth, fastest at half capacity, plus a base rate so a drained empire recovers.
    const grown = ((max / 50 + (f.troops * (max - f.troops)) / max) * rulesOf(f).growth * (100 + f.growthPct + f.bonus.growthPct)) / 100000;
    return ((f.type === 'HUMAN_NATION' ? grown : (grown * this.level.aiGrowthPct) / 100) * this.rules.growthPct) / 100;
  }

  touchesWater(cell: number): boolean {
    let water = false;
    this.eachNeighbor(cell, (n) => (water ||= this.terrain[n] === Terrain.WATER));
    return water;
  }

  /** The cell nearest to `cell` (itself included, at most `radius` away) that `ok` accepts, or -1. */
  nearest(cell: number, radius: number, ok: (cell: number) => boolean): number {
    const { width: w, height: h } = this;
    const cx = cell % w;
    const cy = (cell - cx) / w;
    for (let r = 0; r <= radius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x >= 0 && y >= 0 && x < w && y < h && ok(y * w + x)) return y * w + x;
        }
      }
    }
    return -1;
  }

  /** Notes that a cell looks different now (new owner, fallout). */
  touch(cell: number): void {
    const x = cell % this.width;
    const y = (cell - x) / this.width;
    const c = this.changed;
    if (x < c[0]) c[0] = x;
    if (y < c[1]) c[1] = y;
    if (x > c[2]) c[2] = x;
    if (y > c[3]) c[3] = y;
  }

  /**
   * The box [minX, minY, maxX, maxY] around everything that changed since the
   * last call, or null. For a renderer that wants to repaint only that part.
   */
  takeChanges(): number[] | null {
    const c = this.changed;
    this.changed = [Infinity, Infinity, -1, -1];
    return c[2] < 0 ? null : c;
  }

  emit(type: GameEvent['type'], cell: number, radius: number, extra?: Partial<Pick<GameEvent, 'from' | 'owner' | 'troops' | 'attack' | 'defense' | 'loser' | 'gold' | 'against' | 'left' | 'rolls'>>): void {
    const e: GameEvent = { type, cell, radius, tick: this.tick };
    if (extra) Object.assign(e, extra);
    // A failed landing leaves its numbers behind for the 'repelled' event the caller emits right after.
    if (type === 'repelled' && this.repel) Object.assign(e, this.repel);
    this.repel = null;
    this.events.push(e);
  }
  private repel: { owner: number; attack?: number; defense?: number; troops?: number; aborted?: boolean } | null = null;

  /** Free land connected to `cell` (4-neighbours), at most `cap` cells; the length tells whether the mass is small. */
  freeRegion(cell: number, cap: number): number[] {
    const { width: w, height: h } = this;
    const seen = new Set<number>([cell]);
    const out: number[] = [];
    for (let i = -1, q = [cell]; ++i < q.length && out.length < cap; ) {
      const c = q[i];
      if (!this.isFreeLand(c)) continue;
      out.push(c);
      const x = c % w;
      for (const n of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < w * h ? c + w : -1]) {
        if (n >= 0 && !seen.has(n)) (seen.add(n), q.push(n));
      }
    }
    return out;
  }

  /**
   * Spawns a faction on free land at or near `cell` (searching up to
   * `searchRadius` cells away). Returns null if there is no room.
   */
  addFaction(spec: FactionSpec, cell: number, searchRadius = 12): Faction | null {
    if (this.factions.length > 0xffff) return null;
    if (this.provinces) {
      // Provinces mode: no tribes; a newcomer takes the province at `cell`, or the nearest free one.
      const p = spec.type === 'AI_TRIBE' ? null : freeProvinceNear(this, cell, searchRadius);
      if (!p) return null;
      // One plays as a person here: a human goes by the profile's ruler name, numbered if somebody has it already.
      let { name } = spec;
      if (spec.type === 'HUMAN_NATION') {
        const base = spec.nation?.ruler ?? name;
        giveWay(this.factions, base, spec.nation?.primary);
        name = base;
        for (let i = 2; this.factions.some((o) => o.name === name); i++) name = `${base} ${i}`;
      }
      const f = this.blankFaction(this.factions.length, { ...spec, name }, this.terrain[p.label]);
      this.factions.push(f);
      p.troops = Math.round(this.rules.startTroops * (spec.strength ?? 1));
      f.reserve = Math.round(START_RESERVE * (spec.strength ?? 1));
      f.troops = p.troops + f.reserve;
      setProvinceOwner(this, p, f.id);
      return f;
    }
    const centre = this.nearest(cell, searchRadius, (c) => this.isFreeLand(c));
    if (centre < 0) return null;
    const { width: w, height: h } = this;
    // The area grows with the strength. Whether there is room is still judged by the ordinary radius.
    const base = rulesOf(spec).spawnRadius;
    const r = Math.round(base * Math.sqrt(spec.strength ?? 1));
    const cx = centre % w;
    const cy = (centre - cx) / w;
    let claim: number[] = [];
    if (spec.area !== undefined) {
      claim = this.blob(centre, spec.area);
      if (claim.length < MIN_START_CELLS) return null;
    } else {
      for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) {
        for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r && this.isFreeLand(y * w + x)) claim.push(y * w + x);
        }
      }
      // A crowded spot (less than about a third of the disc free) is no place to start,
      // unless it is a whole small island: that is taken as it is (at least MIN_START_CELLS).
      if (claim.length < base * base) {
        const island = this.freeRegion(centre, 4 * base * base);
        if (island.length < MIN_START_CELLS || island.length >= 4 * base * base) return null;
        claim = island;
      }
    }

    const f = this.blankFaction(this.factions.length, spec, this.terrain[centre]);
    this.factions.push(f);
    for (const c of claim) this.setOwner(c, f.id);
    if (peaceful(f)) f.troops = Math.max(1, Math.floor(0.8 * this.maxTroops(f)));
    if (this.rules.mode === 'capitals' && spec.type !== 'AI_TRIBE') {
      f.capital = centre;
      this.capitals.set(centre, f.id);
    }
    return f;
  }

  /** An irregular patch of up to `size` free land cells grown from `centre`, one random frontier cell at a time. */
  private blob(centre: number, size: number): number[] {
    const claim = [centre];
    const seen = new Set(claim);
    const frontier: number[] = [];
    for (let next = centre; claim.length < size; claim.push(next)) {
      this.eachNeighbor(next, (n) => {
        if (!seen.has(n) && this.isFreeLand(n)) (seen.add(n), frontier.push(n));
      });
      if (frontier.length === 0) break;
      const i = Math.floor(this.rng() * frontier.length);
      next = frontier[i];
      const last = frontier.pop()!;
      if (i < frontier.length) frontier[i] = last;
    }
    return claim;
  }

  /**
   * Sends `percent` of the attacker's troops against `target` (a faction id, or
   * NEUTRAL for free land). Reinforces a running attack on the same target.
   * Returns false if the two do not share a land border.
   */
  attack(attackerId: number, targetId: number, percent: number): boolean {
    const att = this.factions[attackerId];
    if (!att?.alive || attackerId === targetId || this.provinces || this.sameTeam(attackerId, targetId)) return false;
    if (targetId !== NEUTRAL && !this.factions[targetId]?.alive) return false;
    const troops = Math.floor((att.troops * Math.min(100, Math.max(1, percent))) / 100);
    if (troops < 1) return false;

    let atk = this.attacks.find((a) => a.attacker === attackerId && a.target === targetId);
    if (!atk) {
      atk = { attacker: attackerId, target: targetId, troops: 0, buckets: Array.from({ length: RING }, () => []), pending: 0, held: false, idle: 0, short: false };
      this.seedFront(atk, att);
      if (atk.pending === 0) return false;
      this.attacks.push(atk);
    }
    this.diplo.hostile(this, attackerId, targetId);
    att.troops -= troops;
    atk.troops += troops;
    atk.short = false;
    return true;
  }

  /**
   * Calls off the running attack on `targetId`: the troops go home, minus a loss if the enemy was
   * a faction. A war stays a war. False if there is no such attack.
   */
  retreat(attackerId: number, targetId: number): boolean {
    const i = this.attacks.findIndex((a) => a.attacker === attackerId && a.target === targetId);
    if (i < 0) return false;
    const [atk] = this.attacks.splice(i, 1);
    this.factions[attackerId].troops += targetId === NEUTRAL ? atk.troops : Math.floor((atk.troops * (100 - RETREAT_LOSS_PCT)) / 100);
    return true;
  }

  /**
   * Puts `troops` of a faction ashore on `cell`, from a ship or from the air.
   * They take the cell and flood on from it. False if they were too few to take it.
   */
  land(attackerId: number, cell: number, troops: number): boolean {
    const att = this.factions[attackerId];
    const target = this.owner[cell];
    if (!att.alive || this.provinces || !isLand(this.terrain[cell])) return false;
    if (target === attackerId) {
      att.troops += troops; // the shore is ours by now: reinforcements
      return true;
    }
    // The shore was free when the ships set out; if a treaty partner has taken it since, nobody lands.
    const treaty = target === NEUTRAL ? 'War' : this.diplo.status(this, attackerId, target);
    if (treaty === 'NonAggressionPact' || treaty === 'Alliance') {
      att.troops += troops;
      this.repel = { owner: attackerId, troops, aborted: true };
      return false;
    }
    const cost = this.cost(cell, target, att.troops + troops, att.cells);
    if (troops < cost) {
      this.repel = { owner: attackerId, attack: Math.floor(troops), defense: Math.ceil(cost) };
      return false;
    }
    this.diplo.hostile(this, attackerId, target);
    const prey = target === NEUTRAL ? null : this.factions[target];
    this.take(cell, attackerId, target);
    this.beachheads.push({ owner: attackerId, cell, until: this.tick + BEACHHEAD_TICKS });
    // A small island of free or tribal ground falls in one go; what is left of the troops goes home.
    if ((!prey || peaceful(prey)) && this.islands?.isSmall(cell)) {
      this.overrun(cell, attackerId, target, troops - cost);
      return true;
    }
    let atk = this.attacks.find((a) => a.attacker === attackerId && a.target === target);
    if (!atk) {
      atk = { attacker: attackerId, target, troops: 0, buckets: Array.from({ length: RING }, () => []), pending: 0, held: false, idle: 0, short: false };
      this.attacks.push(atk);
    }
    atk.troops += troops - cost;
    atk.short = false;
    const front = atk;
    this.eachNeighbor(cell, (n) => {
      if (this.isTarget(n, target)) this.enqueue(front, n);
    });
    return true;
  }

  /** Spreads from `cell` over `target`'s cells as long as `troops` pay, at half the usual price per cell. */
  private overrun(cell: number, attacker: number, target: number, troops: number): void {
    const att = this.factions[attacker];
    const queue = [cell];
    for (let i = 0; i < queue.length; i++) {
      this.eachNeighbor(queue[i], (n) => {
        if (!this.isTarget(n, target)) return;
        const cost = this.cost(n, target, att.troops + troops, att.cells) / 2;
        if (troops < cost) return;
        troops -= cost;
        this.take(n, attacker, target);
        queue.push(n);
      });
    }
    att.troops += troops;
  }

  /** Ends the attacks two factions run against each other; the troops go home. */
  callOff(a: number, b: number): void {
    this.attacks = this.attacks.filter((atk) => {
      if (!((atk.attacker === a && atk.target === b) || (atk.attacker === b && atk.target === a))) return true;
      this.factions[atk.attacker].troops += atk.troops;
      return false;
    });
  }

  removeBuilding(b: Building): void {
    this.buildingAt.delete(b.cell);
    this.buildings = this.buildings.filter((o) => o !== b);
    this.dirty = true;
  }

  /**
   * Fingerprint of the state that matters: who owns what, and every faction's
   * troops and gold. Lockstep peers compare it to notice a desync.
   */
  hash(): number {
    let h = 2166136261 ^ this.tick;
    for (let i = 0; i < this.owner.length; i++) h = Math.imul(h ^ this.owner[i], 16777619);
    for (const f of this.factions) h = Math.imul(Math.imul(h ^ Math.floor(f.troops), 16777619) ^ Math.floor(f.gold), 16777619);
    if (this.provinces) {
      // The cells only tell who owns a province, not how it is held.
      const mix = (v: number) => (h = Math.imul(h ^ v, 16777619));
      for (const p of this.provinces.provinces) mix(p.troops);
      for (const f of this.factions) mix(f.reserve);
      const t = this.turn;
      if (t) for (const v of [t.faction, ['place', 'attack', 'shift'].indexOf(t.phase), t.round, t.endsAt]) mix(v);
    }
    return h >>> 0;
  }

  /** A faction without land is out of the game. */
  buryIfGone(id: number): void {
    const f = this.factions[id];
    if (id !== NEUTRAL && f.alive && f.cells === 0) {
      f.alive = false;
      f.troops = 0;
    }
  }

  /** Advances the simulation by one tick (1 / TICKS_PER_SECOND seconds). */
  step(): void {
    const second = this.tick % TICKS_PER_SECOND === 0;
    if (this.rules.mode === 'teams') this.assignTeams();
    if (this.provinces && !this.rules.turns && this.tick > 0) reinforce(this);
    if (second) this.islands?.follow(this);
    if (second) this.refreshNeighbors();
    if (second || this.dirty) refreshEconomy(this);
    if (this.tick % (10 * TICKS_PER_SECOND) === 0) this.diplo.drift(this);
    if (this.beachheads.length > 0 && this.beachheads[0].until <= this.tick) this.beachheads = this.beachheads.filter((b) => b.until > this.tick);
    if (this.events.length > 0 && this.events[0].tick + EVENT_TICKS < this.tick) this.events = this.events.filter((e) => e.tick + EVENT_TICKS >= this.tick);

    for (let i = 1; i < this.factions.length; i++) {
      const f = this.factions[i];
      if (!f.alive) continue;
      const earned = ((f.type === 'HUMAN_NATION' ? f.income : (f.income * this.level.aiIncomePct) / 100) * this.rules.incomePct) / 100;
      // A peaceful tribe only saves, and only up to its hoard.
      if (!peaceful(f)) f.gold += earned;
      else if (f.gold < TRIBE_HOARD) f.gold = Math.min(TRIBE_HOARD, f.gold + earned);
      // Provinces mode: troops live in the provinces and only grow with the round.
      if (this.provinces) {
        if (!this.rules.turns && f.type !== 'HUMAN_NATION' && (this.tick + f.id * 3) % (2 * TICKS_PER_SECOND) === 0) decide(this, f);
        continue;
      }
      f.troops += this.growthOf(f);
      if (second) f.peak = Math.max(f.cells, f.peak * PEAK_DECAY);
      // Each AI thinks every two seconds, staggered by id.
      if (f.type !== 'HUMAN_NATION' && (this.tick + f.id * 3) % (2 * TICKS_PER_SECOND) === 0) decide(this, f);
    }

    // Classic mode: the AI whose turn it is acts one visible step at a time.
    if (this.turn && this.tick % AI_STEP_TICKS === 0) {
      const f = this.factions[this.turn.faction];
      if (f.alive && f.type !== 'HUMAN_NATION') decide(this, f);
    }

    this.clash();
    let finished = false;
    for (const atk of this.attacks) {
      if (this.advance(atk)) {
        atk.pending = -1;
        finished = true;
      }
    }
    this.smooth();
    if (finished) this.attacks = this.attacks.filter((a) => a.pending >= 0);
    if (this.provinces) syncTroops(this);
    else stepUnits(this);
    if (this.fallen.length > 0) this.settleCapitals();
    if (this.result === null && second) this.checkResult();
    this.tick++;
    if (this.provinces && this.rules.turns) stepTurns(this);
  }

  // --- modes ---------------------------------------------------------------

  /** Nations (no tribes) are the contestants of every mode. */
  private contestants(): Faction[] {
    return this.factions.filter((f) => f.type !== 'AI_TRIBE' && f.id !== NEUTRAL);
  }

  /**
   * Splits the nations into `rules.teams` teams: the first time by geography (west to east, then north to south, in
   * contiguous groups); nations that show up later join the smallest team. Teammates become permanent allies.
   */
  private assignTeams(): void {
    const fresh = this.contestants().filter((f) => f.alive && f.team === 0);
    if (fresh.length === 0) return;
    const n = this.rules.teams;
    const members = (t: number) => this.factions.filter((f) => f.team === t && f.alive).length;
    if (!this.teamsSplit) {
      this.teamsSplit = true;
      const cx = (f: Faction) => f.sumX / f.cells;
      const cy = (f: Faction) => f.sumY / f.cells;
      fresh.sort((a, b) => cx(a) - cx(b) || cy(a) - cy(b) || a.id - b.id);
      fresh.forEach((f, i) => (f.team = Math.floor((i * n) / fresh.length) + 1));
    } else {
      for (const f of fresh) {
        let best = 1;
        for (let t = 2; t <= n; t++) if (members(t) < members(best)) best = t;
        f.team = best;
      }
    }
    for (const f of fresh) for (const o of this.factions) if (o !== f && o.team === f.team) this.diplo.teamUp(f.id, o.id);
  }

  /** The nation that lost its capital falls: its land and buildings go to the captor, its units are gone. */
  private settleCapitals(): void {
    const fallen = this.fallen;
    this.fallen = [];
    for (const [deadId, captorId] of fallen) {
      const dead = this.factions[deadId];
      if (!dead.alive || !this.factions[captorId].alive) continue;
      for (let y = dead.minY; y <= dead.maxY; y++) {
        for (let x = dead.minX; x <= dead.maxX; x++) if (this.owner[y * this.width + x] === deadId) this.setOwner(y * this.width + x, captorId);
      }
      this.units = this.units.filter((u) => u.owner !== deadId);
      this.callOffAll(deadId);
      dead.alive = false;
      dead.troops = 0;
      this.emit('capital', dead.capital, 0, { owner: captorId });
    }
  }

  private callOffAll(id: number): void {
    this.attacks = this.attacks.filter((a) => {
      if (a.attacker !== id && a.target !== id) return true;
      if (a.attacker !== id) this.factions[a.attacker].troops += a.troops;
      return false;
    });
  }

  /** Decides the game once: the victory share, the last side standing, or the time limit. */
  private checkResult(): void {
    const { mode, victoryPct } = this.rules;
    const all = this.contestants();
    // A side is a nation, or in teams mode a team. Keyed so that team 1 and faction 1 never collide.
    const sides = new Map<number, { score: number; members: number[]; alive: boolean }>();
    const owned = this.provinces ? new Map<number, number>() : null;
    if (owned) for (const p of this.provinces!.provinces) if (p.owner) owned.set(p.owner, (owned.get(p.owner) ?? 0) + 1);
    for (const f of all) {
      const key = f.team ? -f.team : f.id;
      const s = sides.get(key) ?? { score: 0, members: [], alive: false };
      s.score += owned ? (owned.get(f.id) ?? 0) : f.cells;
      s.members.push(f.id);
      s.alive ||= f.alive;
      sides.set(key, s);
    }
    const alive = [...sides.values()].filter((s) => s.alive);
    this.maxSides = Math.max(this.maxSides, alive.length);
    const done = (winners: number[], reason: GameResult['reason']) => (this.result = { winners, reason });
    const total = this.provinces ? this.provinces.provinces.length : this.landCells;
    for (const s of alive) if (total > 0 && s.score * 100 >= total * victoryPct) return void done(s.members, 'share');
    if (this.maxSides >= 2 && alive.length <= 1) return void done(alive[0]?.members ?? [], mode === 'capitals' ? 'capital' : 'last');
    if (mode === 'timed' && this.tick >= this.rules.minutes * 60 * TICKS_PER_SECOND) {
      let best = alive[0];
      for (const s of alive) if (s.score > best.score) best = s;
      if (best) done(best.members, 'time');
    }
  }

  // --- internals -----------------------------------------------------------

  private blankFaction(id: number, spec: FactionSpec, homeTerrain: number): Faction {
    const elite = spec.type === 'AI_TRIBE' && !!spec.elite;
    return {
      id,
      name: spec.name,
      type: spec.type,
      elite,
      homeTerrain,
      troops: Math.round(rulesOf({ type: spec.type, elite }).startTroops * (spec.strength ?? 1)),
      cells: 0,
      peak: 0,
      capacity: 0,
      gold: Math.round((rulesOf({ type: spec.type, elite }).startGold + (spec.type === 'AI_TRIBE' ? 0 : this.rules.startGold)) * (spec.strength ?? 1)),
      income: 0,
      cityCapacity: 0,
      growthPct: 0,
      traitorUntil: 0,
      enemy: 0,
      protected: false,
      nation: spec.nation ?? null,
      flag: spec.flag ?? null,
      // Provinces mode knows no doctrines: the nation is only there for a player's colours.
      bonus: this.rules.mode === 'provinces' ? { ...NO_BONUS } : strengthened(bonusOf(spec.nation?.doctrine), spec.strength),
      ...(spec.ruler ? { ruler: spec.ruler } : {}),
      rally: -1,
      alive: true,
      team: 0,
      capital: -1,
      reserve: 0,
      aggression: spec.type === 'AI_NATION' ? Math.min(100, Math.floor(((spec.ruler ? TEMPERS[spec.ruler.temper].aggression : 40 + Math.floor(this.rng() * 50)) * this.level.aggressionPct) / 100)) : 5,
      lastAttacker: 0,
      neighbors: [],
      bordersNeutral: false,
      sumX: 0,
      sumY: 0,
      minX: this.width,
      minY: this.height,
      maxX: -1,
      maxY: -1,
    };
  }

  /** Changes the owner of a cell and keeps the per-faction bookkeeping; a building on it changes hands. */
  setOwner(cell: number, to: number): void {
    const from = this.owner[cell];
    // Burnt land looks normal again once somebody holds it.
    if (to !== NEUTRAL) this.scorched[cell] = 0;
    const b = this.buildingAt.size > 0 ? this.buildingAt.get(cell) : undefined;
    if (b) {
      if (to === NEUTRAL) this.removeBuilding(b);
      else {
        b.owner = to;
        b.interceptors = b.def.intercept ? 1 : 0; // stationed units do not survive the capture
        if (!b.def.intercept) b.intercept = undefined;
        this.dirty = true;
      }
    }
    const x = cell % this.width;
    const y = (cell - x) / this.width;
    const cap = CAPACITY[this.terrain[cell]];
    if (from) {
      const f = this.factions[from];
      f.cells--;
      f.capacity -= cap;
      f.sumX -= x;
      f.sumY -= y;
    }
    if (to) {
      const f = this.factions[to];
      f.cells++;
      if (f.cells > f.peak) f.peak = f.cells;
      f.capacity += cap;
      f.sumX += x;
      f.sumY += y;
      if (x < f.minX) f.minX = x;
      if (x > f.maxX) f.maxX = x;
      if (y < f.minY) f.minY = y;
      if (y > f.maxY) f.maxY = y;
    }
    this.owner[cell] = to;
    if (this.capitals.size > 0 && from && to && this.capitals.get(cell) === from) this.fallen.push([from, to]);
    const c = this.changed;
    if (x < c[0]) c[0] = x;
    if (y < c[1]) c[1] = y;
    if (x > c[2]) c[2] = x;
    if (y > c[3]) c[3] = y;
  }

  private isTarget(cell: number, target: number): boolean {
    return this.owner[cell] === target && isLand(this.terrain[cell]);
  }

  /** Calls `fn` for the 4-neighbours of `cell` that are inside the grid. */
  eachNeighbor(cell: number, fn: (n: number) => void): void {
    const w = this.width;
    const x = cell % w;
    if (x > 0) fn(cell - 1);
    if (x < w - 1) fn(cell + 1);
    if (cell >= w) fn(cell - w);
    if (cell < this.owner.length - w) fn(cell + w);
  }

  private touches(cell: number, faction: number): boolean {
    const { owner, width: w } = this;
    const x = cell % w;
    return (
      (x > 0 && owner[cell - 1] === faction) ||
      (x < w - 1 && owner[cell + 1] === faction) ||
      (cell >= w && owner[cell - w] === faction) ||
      (cell < owner.length - w && owner[cell + w] === faction)
    );
  }

  /** Queues every target cell that borders the attacker. */
  private seedFront(atk: Attack, att: Faction): void {
    // ponytail: scans the attacker's grow-only bounding box; keep a per-faction border set if this shows up in profiles.
    const { owner, terrain, width: w } = this;
    const { attacker, target } = atk;
    const seed = (n: number) => {
      if (isLand(terrain[n])) this.enqueue(atk, n, true);
    };
    for (let y = att.minY; y <= att.maxY; y++) {
      for (let x = att.minX; x <= att.maxX; x++) {
        const cell = y * w + x;
        if (owner[cell] !== attacker) continue;
        if (x > 0 && owner[cell - 1] === target) seed(cell - 1);
        if (x < w - 1 && owner[cell + 1] === target) seed(cell + 1);
        if (cell >= w && owner[cell - w] === target) seed(cell - w);
        if (cell < owner.length - w && owner[cell + w] === target) seed(cell + w);
      }
    }
  }

  /**
   * Schedules `cell` for conquest. Rough terrain and dense defenders hold the
   * front up longer; undefended land falls twice as fast, and a collapsing defender holds nothing up.
   * A `fresh` front starts at once and not as one wave: against a faction it is spread over its delay,
   * on free land only the first cells are early, so that settling takes as long as ever.
   */
  private enqueue(atk: Attack, cell: number, fresh = false): void {
    let d = this.delay[this.terrain[cell]] + Math.floor(this.rng() * 2);
    if (atk.target !== NEUTRAL) {
      const def = this.factions[atk.target];
      const att = this.factions[atk.attacker];
      const attDensity = (att.troops + atk.troops) / att.cells;
      if (!this.collapsing(def, att.troops + atk.troops)) d += attDensity > 0 ? Math.min(8, Math.floor((2 * def.troops) / def.cells / attDensity)) : 8;
      if (this.fortOwner[cell] === atk.target) d += this.fortSlow[cell];
      else if (this.beachheadAt(cell, atk.target)) d += BEACHHEAD_SLOW;
    }
    if (this.fallout[cell] > this.tick) d += FALLOUT_DELAY;
    if (fresh) {
      if (atk.target !== NEUTRAL) d = 1 + Math.floor(this.rng() * d);
      else if (atk.pending < FIRST_CELLS) d = 1;
    }
    atk.buckets[(this.tick + d) % RING].push(cell);
    atk.pending++;
  }

  /** Is `cell` within a fresh beachhead of `owner`? */
  beachheadAt(cell: number, owner: number): boolean {
    if (this.beachheads.length === 0) return false;
    const w = this.width;
    const x = cell % w;
    const y = (cell - x) / w;
    for (const b of this.beachheads) {
      if (b.owner !== owner || b.until <= this.tick) continue;
      const dx = (b.cell % w) - x;
      const dy = Math.floor(b.cell / w) - y;
      if (dx * dx + dy * dy <= BEACHHEAD_RADIUS * BEACHHEAD_RADIUS) return true;
    }
    return false;
  }

  /** Has `def` crumbled: far below its old size, and with fewer troops than an attacker with `force` troops? */
  collapsing(def: Faction, force: number): boolean {
    return def.cells * 100 < def.peak * COLLAPSE_PCT && def.troops < force;
  }

  /**
   * Troops the attacker pays for one cell: terrain plus the defenders standing on it. `force` is all the
   * attacker has, at home and in the attack; against a collapsing defender the defenders count half. `cells` is the
   * attacker's land: the larger the defender next to it, the deeper its hinterland (0 = leave that out).
   */
  cost(cell: number, target: number, force = 0, cells = 0): number {
    const t = this.terrain[cell];
    // Free land is not free: settling it takes troops, so expansion is a choice and not a formality.
    let cost = this.delay[t] * 2 + (target === NEUTRAL ? SETTLE_COST : 0);
    if (this.fallout[cell] > this.tick) cost *= 3;
    if (target !== NEUTRAL) {
      const def = this.factions[target];
      let pct = DEFENSE_PCT[t] + (def.elite && t === def.homeTerrain ? 50 : 0);
      if (this.fortOwner[cell] === target) pct += (this.fortPct[cell] * (100 + def.bonus.fortDefensePct)) / 100;
      if (def.rally >= 0 && this.owner[def.rally] === target) {
        const dx = (cell % this.width) - (def.rally % this.width);
        const dy = Math.floor(cell / this.width) - Math.floor(def.rally / this.width);
        if (dx * dx + dy * dy <= RALLY_RADIUS * RALLY_RADIUS) pct += RALLY_DEFENSE_PCT;
      }
      if (this.beachheadAt(cell, target)) pct += BEACHHEAD_DEFENSE_PCT;
      if (def.capital >= 0 && this.owner[def.capital] === target) {
        const dx = (cell % this.width) - (def.capital % this.width);
        const dy = Math.floor(cell / this.width) - Math.floor(def.capital / this.width);
        if (dx * dx + dy * dy <= CAPITAL_RADIUS * CAPITAL_RADIUS) pct += CAPITAL_DEFENSE_PCT;
      }
      if (cells > 0 && def.cells > cells) pct += Math.min(DEPTH_DEFENSE_MAX_PCT, (DEPTH_DEFENSE_PCT * (def.cells - cells)) / cells);
      if (def.traitorUntil > this.tick) pct = (pct * TRAITOR_DEFENSE_PCT) / 100;
      if (def.protected) pct = (pct * PROTECTED_DEFENSE_PCT) / 100;
      if (this.collapsing(def, force)) pct /= 2;
      cost += Math.ceil(((def.troops / def.cells) * pct) / 100);
    }
    return cost;
  }

  /** Hands one conquered cell to the attacker: the defenders on it are lost. */
  private take(cell: number, attacker: number, target: number): void {
    if (target !== NEUTRAL) {
      const def = this.factions[target];
      def.troops -= Math.min(def.troops, Math.floor(def.troops / def.cells));
      def.lastAttacker = attacker;
    }
    this.conquer(cell, attacker);
    this.flipped.push(cell);
  }

  /** A cell changes hands by conquest: a tribe pays loot for it, and a faction that loses its last one is reported. */
  private conquer(cell: number, to: number): void {
    const from = this.owner[cell];
    this.setOwner(cell, to);
    if (from === NEUTRAL) return;
    const loser = this.factions[from];
    const { cell: perCell, prize } = loot(loser);
    const conqueror = this.factions[to];
    conqueror.gold += (perCell * this.rules.incomePct) / 100;
    // A peaceful tribe's hoard goes cell by cell, the rest of it with the last one.
    const share = peaceful(loser) ? loser.gold / (loser.cells + 1) : 0;
    loser.gold -= share;
    conqueror.gold += share;
    if (loser.cells > 0) return;
    const prized = (prize * this.rules.incomePct) / 100;
    conqueror.gold += prized;
    const gold = prized + share;
    this.emit('conquest', cell, 0, { owner: to, loser: from, gold });
    this.buryIfGone(from);
  }

  /**
   * Tug of war: where two factions attack each other, the two offensives are set against each
   * other instead of flooding past one another. Both lose troops; only the stronger one moves
   * in this tick, and with equal forces the front stands still while both bleed.
   */
  private clash(): void {
    for (const a of this.attacks) {
      if (a.target === NEUTRAL || a.attacker > a.target) continue; // each pair once
      const b = this.attacks.find((o) => o.attacker === a.target && o.target === a.attacker);
      if (!b) continue;
      const weaker = Math.min(a.troops, b.troops);
      const loss = Math.min(weaker, Math.max(5, Math.ceil(weaker / CLASH_DIVISOR)));
      a.troops -= loss;
      b.troops -= loss;
      a.held = a.troops <= b.troops;
      b.held = b.troops <= a.troops;
    }
  }

  /** Counts the eight neighbours of `cell` that `faction` owns, and those that are land at all. */
  private around(cell: number, faction: number): [own: number, land: number] {
    const { owner, terrain, width: w, height: h } = this;
    const x = cell % w;
    const y = (cell - x) / w;
    let own = 0;
    let land = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx === 0 && dy === 0) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
        const n = cell + dy * w + dx;
        if (owner[n] === faction) own++;
        if (isLand(terrain[n])) land++;
      }
    }
    return [own, land];
  }

  /**
   * Cohesion: a cell only falls to an attacker who already holds enough of the cells around it.
   * Narrow land (a bridge, a spit) needs one, and so does the first step out of a lone beachhead.
   */
  private backed(cell: number, attacker: number): boolean {
    const [own, land] = this.around(cell, attacker);
    if (own >= COHESION || (own >= 1 && land < 4)) return true;
    let lone = false;
    this.eachNeighbor(cell, (n) => {
      if (this.owner[n] === attacker && this.around(n, attacker)[0] === 0) lone = true;
    });
    return lone;
  }

  /** Conquers this tick's cells of one attack. Returns true when the attack is over. */
  private advance(atk: Attack): boolean {
    const att = this.factions[atk.attacker];
    if (!att.alive) return true; // its troops are lost with it
    const slot = this.tick % RING;
    const bucket = atk.buckets[slot];
    if (atk.held) {
      // Pinned down by the counter-attack: this tick's cells wait for the next one.
      atk.held = false;
      if (atk.troops <= 0) return true;
      if (bucket.length > 0) {
        atk.buckets[slot] = [];
        const next = atk.buckets[(slot + 1) % RING];
        for (const cell of bucket) next.push(cell);
      }
      return false;
    }
    atk.idle++;
    let unaffordable = false;
    if (bucket.length > 0) {
      atk.buckets[slot] = [];
      atk.pending -= bucket.length;
      const strict = atk.idle < COHESION_PATIENCE;
      for (const cell of bucket) {
        // Stale entries: the cell changed hands, or we lost the cells next to it.
        if (!this.isTarget(cell, atk.target) || !this.touches(cell, atk.attacker)) continue;
        if (strict && !this.islands?.isSmall(cell) && !this.backed(cell, atk.attacker)) {
          // Not yet: it comes up again once its neighbours have fallen.
          atk.buckets[(slot + 2) % RING].push(cell);
          atk.pending++;
          continue;
        }
        const cost = this.cost(cell, atk.target, att.troops + atk.troops, att.cells);
        if (atk.troops < cost) {
          // Too dear for now: the rest of the front goes on, this one comes up again.
          atk.buckets[(slot + RETRY_TICKS) % RING].push(cell);
          atk.pending++;
          atk.short = unaffordable = true;
          continue;
        }
        atk.troops -= cost;
        atk.idle = 0;
        atk.short = false;
        this.take(cell, atk.attacker, atk.target);
        this.eachNeighbor(cell, (n) => {
          if (this.isTarget(n, atk.target)) this.enqueue(atk, n);
        });
      }
    }
    // Over when the front is used up, or broke: nothing queued is affordable, or nothing has fallen for a while.
    const broke = atk.short && (atk.idle >= BROKE_PATIENCE || (unaffordable && atk.idle > 0 && !this.canAfford(atk, att)));
    if (!broke && atk.pending > 0) return false;
    att.troops += atk.troops; // survivors return home
    return true;
  }

  /** Is any queued cell of the front still within the attack's means? Only asked when a cell was not. */
  private canAfford(atk: Attack, att: Faction): boolean {
    for (const bucket of atk.buckets) {
      for (const cell of bucket) {
        if (this.isTarget(cell, atk.target) && this.touches(cell, atk.attacker) && this.cost(cell, atk.target, att.troops + atk.troops, att.cells) <= atk.troops) return true;
      }
    }
    return false;
  }

  /**
   * Tidies the front after a tick of fighting: a pocket of one or two cells that is enclosed by a
   * single other faction falls to it at once - if the two are fighting, or if the pocket is free land.
   * This is what keeps front lines in one piece instead of dissolving into a checkerboard.
   */
  private smooth(): void {
    if (this.flipped.length === 0) return;
    const flipped = this.flipped;
    this.flipped = [];
    const { owner, terrain, width: w, height: h } = this;
    const seen = new Set<number>();
    for (const c of flipped) {
      const x = c % w;
      const y = (c - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
          const q = c + dy * w + dx;
          if (seen.has(q) || !isLand(terrain[q])) continue;
          seen.add(q);
          const o = owner[q];
          // The pocket: this cell, and at most one more of the same owner next to it.
          let mate = -1;
          let mates = 0;
          this.eachNeighbor(q, (n) => {
            if (owner[n] === o && isLand(terrain[n])) {
              mates++;
              mate = n;
            }
          });
          if (mates > 1) continue;
          let open = false;
          let around = -1;
          const look = (cell: number, other: number) =>
            this.eachNeighbor(cell, (n) => {
              if (n === other || !isLand(terrain[n])) return;
              if (owner[n] === o) open = true;
              else if (around < 0) around = owner[n];
              else if (around !== owner[n]) open = true;
            });
          look(q, mate);
          if (mate >= 0) look(mate, q);
          const by: number = around;
          if (open || by <= NEUTRAL) continue;
          // A fresh landing is a pocket by nature: it holds until its beachhead expires (ponytail: then tidied if still tiny).
          if (this.beachheadAt(q, o) || (mate >= 0 && this.beachheadAt(mate, o))) continue;
          if (o !== NEUTRAL && !this.attacks.some((a) => (a.attacker === by && a.target === o) || (a.attacker === o && a.target === by))) continue;
          this.conquer(q, by);
          if (mate >= 0) this.conquer(mate, by);
        }
      }
    }
  }

  /** Recomputes who borders whom. */
  private refreshNeighbors(): void {
    // ponytail: full grid scan once per second; maintain borders incrementally if grids grow past ~2M cells.
    const { owner, terrain, width: w, height: h, factions } = this;
    for (const f of factions) {
      f.neighbors = [];
      f.bordersNeutral = false;
    }
    const seen = new Set<number>();
    let last = -1;
    /** A border between two different owners. */
    const pair = (c1: number, c2: number) => {
      const a = owner[c1];
      const b = owner[c2];
      if (a && b) {
        const key = a < b ? a * 65536 + b : b * 65536 + a;
        if (key !== last && !seen.has((last = key))) {
          seen.add(key);
          factions[a].neighbors.push(b);
          factions[b].neighbors.push(a);
        }
      } else if (a) {
        if (isLand(terrain[c2])) factions[a].bordersNeutral = true;
      } else if (isLand(terrain[c1])) {
        factions[b].bordersNeutral = true;
      }
    };
    for (let row = 0, end = w * h; row < end; row += w) {
      const below = row + w < end;
      for (let c = row, stop = row + w; c < stop; c++) {
        const o = owner[c];
        if (c + 1 < stop && owner[c + 1] !== o) pair(c, c + 1);
        if (below && owner[c + w] !== o) pair(c, c + w);
      }
    }
  }
}
