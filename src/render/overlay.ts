import type { Map as MapLibreMap } from 'maplibre-gl';
import { CITY_TIERS, MAX_LEVEL, supplyRadius, type BuildingDefinition } from '../core/buildings';
import { NEUTRAL, RALLY_RADIUS, type Attack, type Game, type GameEvent } from '../core/game';
import { landMasses } from '../core/maps/edit';
import type { GridProjection } from '../core/maps/projection';
import { Terrain } from '../core/terrain';
import { etaTicks, flightPoint, type Unit } from '../core/units';
import { t, tn } from '../i18n';
import { buildingImage, hasBuildingArt, unitImage } from './icons';
import { formatTroops, sizeOf, underName } from './labels';
import { badgeSize, carrierSize, craftSize, DOT_BELOW_CELL_PX } from './sizes';
import { borderColor, factionColor, paletteStamp } from './territory';
import { vision } from './vision';

/** Game ticks an explosion or interception stays visible. */
const EFFECT_TICKS = 12;

/** Outlines of the unit markers, pointing right: ship, aircraft, missile. */
const SHAPES: Record<Unit['def']['domain'], number[]> = {
  sea: [-8, -4, 4, -4, 9, 0, 4, 4, -8, 4],
  air: [9, 0, -6, -7, -2, 0, -6, 7],
  missile: [10, 0, -6, -3, -6, 3],
};

const EFFECT_COLOR: Record<GameEvent['type'], string> = {
  explosion: '255 150 40',
  nuke: '255 240 180',
  hit: '255 150 40',
  sunk: '255 90 60',
  intercept: '90 220 255',
  landing: '120 230 130',
  repelled: '255 90 60',
  captured: '255 212 94',
  battle: '255 150 40',
  capital: '255 212 94',
  conquest: '255 212 94',
};

/** What would be built or hit at the cursor: a preview that follows the mouse. */
export interface Ghost {
  cell: number;
  icon: string;
  /** Green if the order would go through, red if not - and why, as a short note at the cursor. */
  ok: boolean;
  hint: string;
  /** Reach of the thing, in cells: defence, interception, weapon range, blast. */
  rings: { radius: number; label: string }[];
  /** Cells a connection runs to: the city a factory would be linked with. */
  links: number[];
  /** Sea route preview of a ship order: the water cells to sail and the shore cell the troops land on (-1: none). */
  route?: { path: number[] | null; landing: number };
  /** Faction marked as a whole (by the territory layer): the victim a MIRV is aimed at. */
  nation?: number;
  /** No ring or icon at the cursor, only the note. */
  bare?: boolean;
}

/**
 * Short-lived effects in a fixed ring: shell trails and sinking ships. Nothing is allocated while playing;
 * the oldest slot is simply overwritten.
 */
const FX_SLOTS = 48;
const SHOT_MS = 400;
const SINK_MS = 1000;
const GOLD_MS = 1200;
const PING_MS = 1500;
const LIFE_MS = [0, SHOT_MS, SINK_MS, GOLD_MS, PING_MS];
export const stillness = matchMedia('(prefers-reduced-motion: reduce)');
const fx = Array.from({ length: FX_SLOTS }, () => ({ t: 0, kind: 0, a: -1, b: -1, text: '' }));
let fxNext = 0;
/** A shell flying from cell `from` to cell `to`. */
export function addShot(from: number, to: number): void {
  const f = fx[fxNext++ % FX_SLOTS];
  f.t = performance.now();
  f.kind = 1;
  f.a = from;
  f.b = to;
}
/** A ship going down at `cell`. */
export function addSink(cell: number): void {
  const f = fx[fxNext++ % FX_SLOTS];
  f.t = performance.now();
  f.kind = 2;
  f.a = cell;
  f.b = -1;
}
/** Loot rising from a conquered cell. */
export function addGold(cell: number, text: string): void {
  const f = fx[fxNext++ % FX_SLOTS];
  f.t = performance.now();
  f.kind = 3;
  f.a = cell;
  f.text = text;
}
/** A pulse round the land of `cells` cells at `cell`, after `delay` ms: the eye finds even a handful of cells. */
export function addPing(cell: number, cells: number, delay: number): void {
  const f = fx[fxNext++ % FX_SLOTS];
  f.t = performance.now() + delay;
  f.kind = 4;
  f.a = cell;
  f.b = cells;
}
/** Hull points a ship can have: its type's, plus what a warship earned with its levels. */
const maxHp = (u: Unit) => u.def.hp + (u.def.guns ? (u.level - 1) * u.def.guns.hpPerLevel : 0);

export interface View {
  /** The local player's faction id, or -1. */
  me: number;
  /** Cell the context menu is open for, or -1. */
  selected: number;
  ghost: Ghost | null;
  /** Real cities to mark while a city is being placed: where building one pays off. */
  cities?: { cell: number; label: string }[];
  /** A place the tutorial points at: a pulsing circle of this many cells. */
  hint?: { cell: number; radius: number } | null;
  /** Cell under the mouse, or -1: hovering a factory or a supplied building highlights its lines. */
  hover?: number;
  /** Which supply lines to draw; all by default. */
  supply?: 'all' | 'own' | 'off';
  /** Id of the warship the player picked, or -1: its patrol area and target are drawn. */
  ship?: number;
  /** How far the game is between its last two ticks (0..1); units glide from their previous to their current position. */
  alpha?: number;
}

/** Where a ship is drawn: it eases towards its place on the route and turns into its heading like something heavy. */
interface Track {
  x: number;
  y: number;
  /** Heading in radians. */
  turn: number;
  at: number;
  seen: number;
}
const tracks = new Map<number, Track>();
let trackFrame = 0;
let trackGame: Game | null = null;
/** A ship farther than this from where it was drawn has been moved, not sailed: it is not slid across the map. */
const GLIDE_MAX_CELLS = 6;
/** Time constants in ms for closing in on the place on the route and on the heading. */
const EASE_MS = 220;
const TURN_MS = 420;
/** Cells of the route before and behind a ship that its place is averaged over: takes the corners off the grid route. */
const ROUND_CELLS = 3;
/** Radius in cells of a warship's patrol area (the same as the engine's). */
const PATROL_RADIUS = 20;

/** The place `at` steps along a ship's route, its corners rounded off. */
function onRoute(game: Game, path: number[], at: number): { x: number; y: number } {
  const w = game.width;
  const end = path.length - 1;
  let x = 0;
  let y = 0;
  for (let d = -ROUND_CELLS; d <= ROUND_CELLS; d++) {
    // Evenly to both sides, so that the average is exact at the ends of the route.
    const q = at + (d * Math.min(ROUND_CELLS, at, end - at)) / ROUND_CELLS;
    const i = Math.min(end, Math.floor(q));
    const j = Math.min(end, i + 1);
    const f = q - i;
    x += (path[i] % w) * (1 - f) + (path[j] % w) * f;
    y += Math.floor(path[i] / w) * (1 - f) + Math.floor(path[j] / w) * f;
  }
  const n = 2 * ROUND_CELLS + 1;
  return { x: x / n, y: y / n };
}

/** Where to draw a unit and which way it points, between its last two ticks. */
function glide(game: Game, u: Unit, alpha: number, now: number): { x: number; y: number; turn: number } {
  if (!u.path) {
    const p = Math.min(1, Math.max(0, (u.progress - 1 + alpha) / u.steps));
    const here = flightPoint(game, u, p);
    const next = flightPoint(game, u, p + 0.01);
    return { ...here, turn: Math.atan2(next.y - here.y, next.x - here.x) };
  }
  const end = u.path.length - 1;
  const at = Math.min(end, u.progress + (alpha - 1) * u.def.speed);
  const goal = onRoute(game, u.path, Math.max(0, at));
  const next = onRoute(game, u.path, Math.min(end, Math.max(0, at) + 1.5));
  const sails = Math.abs(next.x - goal.x) + Math.abs(next.y - goal.y) > 0.05;
  let t = tracks.get(u.id);
  if (!t || Math.abs(goal.x - t.x) > GLIDE_MAX_CELLS || Math.abs(goal.y - t.y) > GLIDE_MAX_CELLS) {
    tracks.set(u.id, (t = { ...goal, turn: Math.atan2(next.y - goal.y, next.x - goal.x), at: now, seen: 0 }));
  }
  const dt = Math.max(0, now - t.at);
  t.at = now;
  t.seen = trackFrame;
  const k = 1 - Math.exp(-dt / EASE_MS);
  t.x += (goal.x - t.x) * k;
  t.y += (goal.y - t.y) * k;
  if (sails) {
    const off = Math.atan2(next.y - goal.y, next.x - goal.x) - t.turn;
    t.turn += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt / TURN_MS)); // the short way round
  }
  return t;
}

/** The factory whose lines to highlight for a cell: the building there (or next to it) if it is a factory or is supplied by one; else -1. */
function focusFactory(game: Game, cell: number): number {
  if (cell < 0) return -1;
  const w = game.width;
  for (let d = 0; d < 10; d++) {
    // The cell itself first, then its neighbours: a badge is bigger than one cell.
    const c = d === 0 ? cell : cell + ((d - 1) % 3) - 1 + (Math.floor((d - 1) / 3) - 1) * w;
    if (c < 0 || (d && Math.abs((c % w) - (cell % w)) > 1)) continue;
    const b = game.buildingAt.get(c);
    if (b) return b.def.supply ? b.cell : b.supplier;
  }
  return -1;
}

/** Rail looks by class: foreign, own, highlighted. Alpha, rail width, sleeper width. */
const RAIL_STYLE = [
  { rail: 'rgb(52 58 68 / 55%)', alpha: 0.5, w: 1 },
  { rail: 'rgb(38 43 52 / 95%)', alpha: 0.85, w: 1.15 },
  { rail: 'rgb(20 24 30)', alpha: 1, w: 1.5 },
] as const;

/** Gravel bed under the track and wooden sleepers: neutral, so the line reads on any territory colour. */
const BALLAST = 'rgb(214 208 196 / 60%)';
const SLEEPER = 'rgb(118 88 58)';
const LOCO = '#2b3038';
const MAX_TRAINS = 40;

/** Cheap deterministic hash of two cells to [0,1). */
function hash01(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Factory supply lines as railways: two thin rails per line with sleepers in the owner's colour,
 * and now and then a small train running from the factory to the building (render-only, time-based).
 * No allocations in the loop: positions are computed inline from the grid's corner and cell size.
 */
function drawSupplyLines(ctx: CanvasRenderingContext2D, game: Game, me: number, rgb: (id: number) => string, onlyOwn: boolean, focus: number, ox: number, oy: number, kx: number, ky: number, now: number, vw: number, vh: number): void {
  const w = game.width;
  const margin = 300;
  const zoom = Math.min(1.6, Math.max(0.8, Math.sqrt(kx) * 0.7));
  const sleeperStep = 6.5;
  // Building badges (see the buildings below) cover the ends of a line: track and trains run between them.
  const trim = badgeSize(kx) / 2 + 2;
  let trains = 0;
  ctx.save();
  ctx.lineCap = 'butt';
  for (let cls = onlyOwn ? 1 : 0; cls < 3 && trains < MAX_TRAINS; cls++) {
    const st = RAIL_STYLE[cls];
    const half = 1.5 * zoom;
    // With a highlight, everything else steps back.
    const dim = focus >= 0 && cls !== 2 ? 0.3 : 1;
    // Pass 0: sleepers per line (owner colour); pass 1: both rails of every line in one path on top; pass 2: trains.
    let any = false;
    for (let pass = 0; pass < 3; pass++) {
      if (pass === 1) {
        if (!any) break;
        ctx.beginPath();
      }
      for (const b of game.buildings) {
        if (b.supplier < 0) continue;
        const klass = focus >= 0 && b.supplier === focus ? 2 : b.owner === me ? 1 : 0;
        if (klass !== cls || (onlyOwn && b.owner !== me)) continue;
        const x0 = ox + ((b.supplier % w) + 0.5) * kx;
        const y0 = oy + (Math.floor(b.supplier / w) + 0.5) * ky;
        const x1 = ox + ((b.cell % w) + 0.5) * kx;
        const y1 = oy + (Math.floor(b.cell / w) + 0.5) * ky;
        if (!((x0 > -margin && y0 > -margin && x0 < vw + margin && y0 < vh + margin) || (x1 > -margin && y1 > -margin && x1 < vw + margin && y1 < vh + margin))) continue;
        const full = Math.hypot(x1 - x0, y1 - y0);
        const len = full - 2 * trim;
        if (len < 6) continue;
        const ux = (x1 - x0) / full;
        const uy = (y1 - y0) / full;
        // From here on (x0, y0) and (x1, y1) are the visible ends, just outside the two badges.
        const ax = x0 + ux * trim;
        const ay = y0 + uy * trim;
        const bx = x1 - ux * trim;
        const by = y1 - uy * trim;
        const nx = -uy * half;
        const ny = ux * half;
        if (pass === 0) {
          any = true;
          ctx.globalAlpha = st.alpha * dim;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.strokeStyle = BALLAST;
          ctx.lineWidth = half * 4.2;
          ctx.stroke();
          const step = Math.max(sleeperStep, len / 80);
          ctx.beginPath();
          const sx = nx * 1.5;
          const sy = ny * 1.5;
          for (let c = step / 2; c < len; c += step) {
            const tx = ax + ux * c;
            const ty = ay + uy * c;
            ctx.moveTo(tx + sx, ty + sy);
            ctx.lineTo(tx - sx, ty - sy);
          }
          ctx.strokeStyle = SLEEPER;
          ctx.lineWidth = cls === 2 ? 2 : 1.4;
          ctx.stroke();
          continue;
        }
        if (pass === 1) {
          ctx.moveTo(ax + nx, ay + ny);
          ctx.lineTo(bx + nx, by + ny);
          ctx.moveTo(ax - nx, ay - ny);
          ctx.lineTo(bx - nx, by - ny);
          continue;
        }
        if (cls === 0 || trains >= MAX_TRAINS) continue;
        // Trains: one departure per line every 6-12 s, trip 2-4 s by length.
        const h = hash01(b.supplier, b.cell);
        const period = 6000 + h * 6000;
        const trip = Math.min(4000, Math.max(2000, len * 18));
        const t = ((now + h * 50000) % period) / trip;
        if (t >= 1) continue;
        trains++;
        const ts = 3.2 * zoom;
        ctx.globalAlpha = dim;
        const wagonColour = `rgb(${rgb(b.owner)})`;
        ctx.strokeStyle = 'rgb(10 12 16 / 90%)';
        ctx.lineWidth = 0.9;
        const wagons = h < 0.5 ? 1 : 2;
        const pos = t * (len + ts * (wagons * 2 + 2)) - ts * (wagons * 2 + 1);
        for (let i = 0; i <= wagons; i++) {
          const c = pos - i * ts * 2.1;
          if (c < 0 || c > len) continue;
          const tx = ax + ux * c;
          const ty = ay + uy * c;
          const hx = ux * ts;
          const hy = uy * ts;
          const px = -uy * ts * 0.45;
          const py = ux * ts * 0.45;
          ctx.beginPath();
          ctx.moveTo(tx - hx + px, ty - hy + py);
          ctx.lineTo(tx + hx + px, ty + hy + py);
          ctx.lineTo(tx + hx - px, ty + hy - py);
          ctx.lineTo(tx - hx - px, ty - hy - py);
          ctx.closePath();
          ctx.fillStyle = i === 0 ? LOCO : wagonColour;
          ctx.fill();
          ctx.stroke();
        }
      }
      if (pass === 1) {
        ctx.globalAlpha = st.alpha * dim;
        ctx.strokeStyle = st.rail;
        ctx.lineWidth = st.w * (cls === 2 ? 1 : zoom);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/** Badges are drawn once, at this multiple of their size, and then only copied: sharp on dense screens, and fast. */
const SPRITE_SCALE = 2;
/** Below this size a badge is a plain disc: a symbol would only be a smudge. */
const SYMBOL_FROM = 16;
/** Per building type: owner, size and level packed into one number, so that no key string is built per badge. */
let badges = new WeakMap<BuildingDefinition, Map<number, HTMLCanvasElement>>();

/** Ring colours by level: the owner's colour, then bronze, silver, gold. */
const LEVEL_RING = ['', '', '#c98a4b', '#d9dee6', '#ffd45e'];
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const hexOf = (rgbText: string) => `#${rgbText.split(' ').map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;

/**
 * A building's badge, `size` px across: its art on a dark plate inside a ring. The ring shows the level - the owner's
 * colour at level 1, bronze, silver and gold above, doubled and glowing at the top - and from level 2
 * a small shield carries the level in Roman numerals.
 */
function badge(def: BuildingDefinition, owner: number, color: string, size: number, level: number): HTMLCanvasElement {
  let cache = badges.get(def);
  if (!cache) badges.set(def, (cache = new Map()));
  const key = (owner * 100 + size) * 10 + level;
  const known = cache.get(key);
  if (known) return known;
  const symbol = size >= SYMBOL_FROM;
  const art = symbol ? buildingImage(def.id, hexOf(color)) : null;
  // A small disc has no room for the second ring; its gold tells the level.
  const top = symbol && level >= MAX_LEVEL;
  const r = size / 2 - (top ? 3 : 1);
  const side = Math.ceil((size + (top ? 8 : 4)) * SPRITE_SCALE);
  const sprite = Object.assign(document.createElement('canvas'), { width: side, height: side });
  const c = sprite.getContext('2d')!;
  c.scale(SPRITE_SCALE, SPRITE_SCALE);
  const mid = side / (2 * SPRITE_SCALE);
  c.beginPath();
  c.arc(mid, mid, r, 0, Math.PI * 2);
  c.fillStyle = 'rgb(16 20 26 / 92%)';
  if (top) {
    c.shadowColor = '#ffd45e';
    c.shadowBlur = 6;
  }
  c.fill();
  c.shadowBlur = 0;
  c.lineWidth = !symbol ? 1.5 : level > 1 ? 2.5 : 2;
  c.strokeStyle = level > 1 ? LEVEL_RING[level] : `rgb(${color})`;
  c.stroke();
  if (top) {
    c.beginPath();
    c.arc(mid, mid, r + 2.5, 0, Math.PI * 2);
    c.lineWidth = 1.2;
    c.stroke();
  }
  if (art) c.drawImage(art, mid - r * 0.72, mid - r * 0.72, r * 1.44, r * 1.44);
  else if (symbol) {
    c.fillStyle = '#fff';
    c.font = `${Math.round(size * 0.6)}px Barlow, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(def.icon, mid, mid + 1);
  }
  if (level > 1 && symbol) {
    // The level shield, bottom right.
    c.translate(mid + r * 0.62, mid + r * 0.62);
    const k = Math.min(1, size / 28);
    c.scale(k, k);
    const sw = 5 + 2.6 * ROMAN[level].length;
    c.beginPath();
    c.moveTo(-sw / 2, -5);
    c.lineTo(sw / 2, -5);
    c.lineTo(sw / 2, 2);
    c.lineTo(0, 5.5);
    c.lineTo(-sw / 2, 2);
    c.closePath();
    c.fillStyle = LEVEL_RING[level];
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = 'rgb(0 0 0 / 70%)';
    c.stroke();
    c.fillStyle = '#11161d';
    c.font = '700 6.5px Barlow, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(ROMAN[level], 0, -0.8);
  }
  // Only a finished picture is kept; until the art has loaded, the badge is drawn afresh.
  if (art || !symbol || !hasBuildingArt(def.id)) cache.set(key, sprite);
  return sprite;
}

/** Front cells of one attack looked at to find its middle; longer fronts are thinned out. */
const FRONT_SAMPLES = 500;
const centres = new WeakMap<Attack, { tick: number; centre: number }>();

/** The cell at the middle of an attack's front, -1 if there is none. Found at most once per tick. */
export function frontOf(game: Game, atk: Attack): { centre: number } {
  const known = centres.get(atk);
  if (known?.tick === game.tick) return known;
  const w = game.width;
  const stride = Math.max(1, Math.ceil(atk.pending / FRONT_SAMPLES));
  const cells: number[] = [];
  let sx = 0;
  let sy = 0;
  let i = 0;
  for (const bucket of atk.buckets) {
    for (const cell of bucket) {
      if (i++ % stride || game.owner[cell] !== atk.target) continue;
      cells.push(cell);
      sx += cell % w;
      sy += Math.floor(cell / w);
    }
  }
  // The front cell nearest to the mean: a point that really is on the front.
  const mx = sx / cells.length;
  const my = sy / cells.length;
  let centre = -1;
  let best = Infinity;
  for (const cell of cells) {
    const d = ((cell % w) - mx) ** 2 + (Math.floor(cell / w) - my) ** 2;
    if (d < best) {
      best = d;
      centre = cell;
    }
  }
  const found = { tick: game.tick, centre };
  centres.set(atk, found);
  return found;
}

/** The forces at a front, as a small dark pill: attackers, an arrow, defenders. */
function drawPill(ctx: CanvasRenderingContext2D, x: number, y: number, attack: string, defence: string, color: string, side?: 'own' | 'enemy'): void {
  ctx.font = '600 13px Barlow, sans-serif';
  const left = ctx.measureText(attack).width;
  const width = left + ctx.measureText(defence).width + 38;
  const start = x - width / 2;
  ctx.beginPath();
  ctx.roundRect(start, y - 10, width, 20, 10);
  // Colour vision mode: the player's own is a light plate, an attack on them a dark one with a dashed second rim.
  const light = side === 'own';
  ctx.fillStyle = light ? '#fdf6d8' : 'rgb(11 15 21 / 92%)';
  ctx.fill();
  ctx.lineWidth = side ? 2 : 1;
  ctx.strokeStyle = side ? (light ? '#11161d' : '#fff') : color;
  ctx.stroke();
  if (side === 'enemy') {
    ctx.beginPath();
    ctx.roundRect(start - 4, y - 14, width + 8, 28, 14);
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const ink = light ? '#11161d' : '#fff';
  ctx.textAlign = 'left';
  ctx.fillStyle = side ? ink : color;
  ctx.fillText(attack, start + 9, y + 1);
  ctx.fillStyle = ink;
  if (side) ctx.strokeStyle = ink;
  ctx.fillText(defence, start + left + 29, y + 1);
  ctx.textAlign = 'center';
  const a = start + left + 13;
  ctx.beginPath();
  ctx.moveTo(a, y);
  ctx.lineTo(a + 12, y);
  ctx.moveTo(a + 8, y - 4);
  ctx.lineTo(a + 12, y);
  ctx.lineTo(a + 8, y + 4);
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

/** A MIRV carrier: a long smoke trail back towards the silo, a flickering flame and the big missile itself. */
function drawCarrier(ctx: CanvasRenderingContext2D, art: HTMLImageElement | null, way: (share: number) => { x: number; y: number }, done: number, heading: number, now: number, size: number): void {
  const p = way(done);
  // Everything is designed for a 72 px missile and shrunk with it.
  const s = size / 72;
  // The smoke hangs along the way it has come: as many steps back as fit into the trail.
  const from = way(0);
  const to = way(1);
  const step = Math.min(0.1, (18 * s) / Math.max(1, Math.hypot(to.x - from.x, to.y - from.y)));
  const oldest = Math.max(0, done - 20 * step);
  const tail = way(oldest);
  const smoke = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
  smoke.addColorStop(0, 'rgb(110 118 130 / 0%)');
  smoke.addColorStop(1, 'rgb(120 128 140 / 80%)');
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = smoke;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  for (let i = 1; i <= 20 && done - i * step > 0; i++) {
    const q = way(done - i * step);
    ctx.lineTo(q.x, q.y);
  }
  ctx.lineWidth = 9 * s;
  ctx.stroke();
  ctx.strokeStyle = 'rgb(240 243 246 / 55%)';
  ctx.lineWidth = Math.max(0.8, 2.5 * s);
  ctx.stroke();
  // Puffs that swell and thin out the older they are; they stand still while the missile moves on.
  for (let i = Math.floor(done / step) - 1; i * step > oldest; i--) {
    const q = way(i * step);
    const k = (done - i * step) / (20 * step);
    ctx.fillStyle = `rgb(150 157 168 / ${0.6 * (1 - k)})`;
    ctx.beginPath();
    ctx.arc(q.x, q.y, (4 + 8 * k) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(p.x, p.y);
  ctx.rotate(heading);
  ctx.scale(s, s);
  const flame = 18 + 6 * Math.sin(now / 40) + 3 * Math.sin(now / 17);
  for (const [color, size] of [['rgb(255 122 40 / 90%)', 1], ['rgb(255 236 170)', 0.55]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-24, -6 * size);
    ctx.lineTo(-24 - flame * size, 0);
    ctx.lineTo(-24, 6 * size);
    ctx.fill();
  }
  if (art) ctx.drawImage(art, -36, -36, 72, 72);
  ctx.restore();
}

/** One warhead on re-entry: a short thin streak. Two plain strokes, so 160 cost next to nothing. */
function drawWarhead(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, p: { x: number; y: number }, heading: number): void {
  const flown = Math.hypot(p.x - from.x, p.y - from.y);
  ctx.lineCap = 'round';
  for (const [length, width, color] of [[18, 2.5, 'rgb(255 130 40 / 55%)'], [6, 1.5, 'rgb(255 244 214)']] as const) {
    const back = Math.min(length, flown);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(p.x - Math.cos(heading) * back, p.y - Math.sin(heading) * back);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
}

/** A unit's blast: its own if it has one, else its type's. */
const blastOf = (u: Unit) => (u as { blast?: { radius: number } }).blast ?? u.def.blast;

/** Land masses smaller than this get a ring when a cell is too small to see them. */
const SMALL_ISLAND = 12;
const RING_BELOW_CELL_PX = 4;
interface Isle {
  x: number;
  y: number;
  cell: number;
  /** The coast it follows (see core/islands), -1 for a remote one. */
  anchor: number;
  radius: number;
}
/** The small islands of a game, found once from the static terrain. */
const isles = new WeakMap<Game, Isle[]>();
/** Per owner id the fill ("r g b") and border colour, and the isle rings' colour; emptied for a new game. */
let coloursOf: Game | null = null;
let stampSeen = 0;
const fills: string[] = [];
const borders: string[] = [];
const ownerStroke: string[] = [];
const FREE_STROKE = 'rgb(255 255 255 / 40%)';
function islesOf(game: Game): Isle[] {
  let list = isles.get(game);
  if (!list) {
    const anchors = new Map((game.islands?.islets ?? []).flatMap((i) => i.cells.map((c) => [c, i.anchor] as const)));
    list = landMasses(game.terrain, game.width, game.height)
      .filter((m) => m.length < SMALL_ISLAND)
      .map((m) => {
        let sx = 0;
        let sy = 0;
        for (const c of m) {
          sx += c % game.width;
          sy += Math.floor(c / game.width);
        }
        return { x: sx / m.length, y: sy / m.length, cell: m[0], anchor: anchors.get(m[0]) ?? -1, radius: Math.sqrt(m.length) / 2 };
      });
    isles.set(game, list);
  }
  return list;
}

/**
 * Draws everything that moves or stands on the map: building icons, ships,
 * aircraft and missiles with the route ahead of them, danger zones,
 * explosions and interceptions and the rally point. Call after `clearLabels`
 * and before `drawLabels`, so that names lie on top of it; then call what it
 * returns, which draws what stays above the names: the forces at the player's
 * fronts, warnings, the tutorial's hint, the selected cell and the build preview.
 */
export function drawOverlay(ctx: CanvasRenderingContext2D, map: MapLibreMap, game: Game, proj: GridProjection, view: View, now: number): () => void {
  const { me, selected, ghost } = view;
  const w = game.width;
  const { w: clientWidth, h: clientHeight } = sizeOf(ctx.canvas);
  // The grid is linear in Web Mercator and the map is never rotated or tilted, so two projected
  // corners give every other position by plain arithmetic - hundreds of times per frame.
  const corner = map.project(proj.lngLat(0, 0));
  const far = map.project(proj.lngLat(w, game.height));
  const kx = (far.x - corner.x) / w;
  const ky = (far.y - corner.y) / game.height;
  const at = (x: number, y: number) => ({ x: corner.x + (x + 0.5) * kx, y: corner.y + (y + 0.5) * ky });
  const ofCell = (cell: number) => at(cell % w, Math.floor(cell / w));
  const visible = (p: { x: number; y: number }, margin = 40) => p.x > -margin && p.y > -margin && p.x < clientWidth + margin && p.y < clientHeight + margin;
  const cellPx = kx;
  if (coloursOf !== game || stampSeen !== paletteStamp()) {
    coloursOf = game;
    stampSeen = paletteStamp();
    fills.length = borders.length = ownerStroke.length = 0;
    badges = new WeakMap();
  }
  const rgb = (id: number) => (fills[id] ??= factionColor(game.factions[id]).join(' '));
  const pulse = 0.5 + 0.5 * Math.sin(now / 160);
  const ring = (p: { x: number; y: number }, r: number) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  };
  const caption = (text: string, x: number, y: number, color = '#fff', size = 12) => {
    ctx.font = `600 ${Math.max(12, size)}px Barlow, sans-serif`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgb(0 0 0 / 80%)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };
  /** In a colour vision mode red says too little: white dashes run over the warning ring just stroked. */
  const plain = vision() === 'normal';
  const alarm = () => {
    if (plain) return;
    ctx.setLineDash([5, 7]);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.setLineDash([]);
  };
  /** Warnings about what is coming at the player, drawn above the names. */
  const warnings: [text: string, x: number, y: number][] = [];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Islands under a dozen cells vanish when zoomed out: a ring keeps them findable (owner's colour, faint white if free).
  // Not those that simply go with the coast next to them.
  if (cellPx < RING_BELOW_CELL_PX && !game.provinces) {
    ctx.lineWidth = 1.5;
    for (const isle of islesOf(game)) {
      const px = corner.x + (isle.x + 0.5) * kx;
      const py = corner.y + (isle.y + 0.5) * ky;
      if (px < -20 || py < -20 || px > clientWidth + 20 || py > clientHeight + 20) continue;
      const o = game.owner[isle.cell];
      if (isle.anchor >= 0 && (o === NEUTRAL || o === game.owner[isle.anchor])) continue;
      ctx.strokeStyle = o === NEUTRAL ? FREE_STROKE : (ownerStroke[o] ??= `rgb(${rgb(o)} / 95%)`);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, isle.radius * cellPx + 3), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Where a bomb or missile will come down: a blinking danger zone from the moment it is under way. Warheads come
  // by the hundred: a thin mark each, all in one path.
  ctx.beginPath();
  for (const u of game.units) {
    const blast = u.def.id === 'Warhead' && !u.path ? blastOf(u) : undefined;
    if (!blast) continue;
    const p = ofCell(u.to);
    const r = Math.max(3, blast.radius * cellPx);
    if (!visible(p, r)) continue;
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgb(255 80 60 / ${0.3 + 0.3 * pulse})`;
  ctx.stroke();
  for (const u of game.units) {
    const blast = u.path || u.def.id === 'Warhead' ? undefined : blastOf(u);
    if (!blast) continue;
    const p = ofCell(u.to);
    const r = Math.max(8, blast.radius * cellPx);
    if (!visible(p, r)) continue;
    ring(p, r);
    ctx.fillStyle = `rgb(255 30 30 / ${0.1 + 0.25 * pulse})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(255 60 60 / ${0.5 + 0.5 * pulse})`;
    ctx.stroke();
    alarm();
  }

  // The player's rally point and the land it stiffens.
  const rally = me >= 0 ? game.factions[me].rally : -1;
  if (rally >= 0 && game.owner[rally] === me) {
    const p = ofCell(rally);
    if (visible(p, 80)) {
      ring(p, RALLY_RADIUS * cellPx);
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgb(255 255 255 / 70%)';
      ctx.stroke();
      ctx.setLineDash([]);
      // The rally point: a pole with a pennant.
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - 4, p.y + 9);
      ctx.lineTo(p.x - 4, p.y - 9);
      ctx.stroke();
      ctx.fillStyle = '#ffd45e';
      ctx.beginPath();
      ctx.moveTo(p.x - 3, p.y - 9);
      ctx.lineTo(p.x + 8, p.y - 5);
      ctx.lineTo(p.x - 3, p.y - 1);
      ctx.fill();
    }
  }
  // Supply lines: each factory to the buildings it serves, flowing from the factory.
  if (cellPx >= DOT_BELOW_CELL_PX && view.supply !== 'off') {
    const focusCell = view.selected >= 0 ? view.selected : (view.hover ?? -1);
    drawSupplyLines(ctx, game, me, rgb, view.supply === 'own', focusFactory(game, focusCell), corner.x, corner.y, kx, ky, now, clientWidth, clientHeight);
  }

  // Buildings: a badge in the owner's colour - or, seen from far away where badges would only
  // pile up, a dot in their border colour.
  const size = badgeSize(cellPx);
  for (const b of game.buildings) {
    const x = corner.x + ((b.cell % w) + 0.5) * kx;
    const y = corner.y + (Math.floor(b.cell / w) + 0.5) * ky;
    if (x < -40 || y < -40 || x > clientWidth + 40 || y > clientHeight + 40) continue;
    if (!size) {
      // Silos and air defence a little larger: they decide where a strike is worth it.
      const dot = b.def.intercept || b.def.id === 'MissileSilo' ? 5 : 3;
      ctx.fillStyle = borders[b.owner] ??= `rgb(${borderColor(game.factions[b.owner]).join(' ')})`;
      ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
      continue;
    }
    const p = { x, y };
    const sprite = badge(b.def, b.owner, rgb(b.owner), size, b.level);
    const side = sprite.width / SPRITE_SCALE;
    ctx.drawImage(sprite, x - side / 2, y - side / 2, side, side);
    const half = size / 2;
    // Still being set up (a SAM battery): an arc that closes as it gets ready.
    if (b.def.arming && b.armedAt > game.tick) {
      const left = (b.armedAt - game.tick) / b.def.arming;
      ctx.beginPath();
      ctx.arc(x, y, half + 2, -Math.PI / 2, -Math.PI / 2 + (1 - left) * Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#7db4ff';
      ctx.stroke();
      if (b.owner === me) caption(t('aktiv in {s} s', { s: Math.ceil((b.armedAt - game.tick) / 10) }), x, y - half - 8, '#7db4ff', 10);
    }
    // A magazine: shots ready, out of how many.
    if (b.def.magazine && b.owner === me) caption(b.charges > 0 ? `${'▮'.repeat(b.charges)}${'▯'.repeat(b.level - b.charges)}` : t('lädt {s} s', { s: Math.ceil((b.readyAt - game.tick) / 10) }), x, y - half - 8, b.charges > 0 ? '#ffd45e' : plain ? '#ff8a7a' : '#fff', 10);
    // A factory's reach, for the player's own.
    if (b.def.supply && b.owner === me && cellPx >= 3) {
      ring(p, supplyRadius(b) * cellPx);
      ctx.setLineDash([2, 6]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgb(255 212 94 / 35%)';
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // A city that has merged with a real one carries its name.
    if (b.city && cellPx >= 3 && !underName(x, y + half + 10, 60, 8)) caption(`${tn(b.city.name)} (${tn(CITY_TIERS[b.city.tier].label)})`, x, y + half + 10, '#fff', 11);
  }

  // Real cities still free, while the player is placing a city.
  for (const c of view.cities ?? []) {
    const p = ofCell(c.cell);
    if (!visible(p)) continue;
    ring(p, 5 + 3 * pulse);
    ctx.fillStyle = `rgb(255 212 94 / ${30 + 30 * pulse}%)`;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffd45e';
    ctx.stroke();
    if (cellPx >= 2) caption(c.label, p.x, p.y - 13, '#ffd45e', 10);
  }

  // Guns on show: hovering or selecting a warship or a coastal battery draws how far it shoots.
  for (const cell of view.selected === (view.hover ?? -1) ? [view.selected] : [view.selected, view.hover ?? -1]) {
    if (cell < 0) continue;
    const cx = cell % w;
    const cy = Math.floor(cell / w);
    let centre: { x: number; y: number } | null = null;
    let radius = 0;
    let owner = 0;
    for (const u of game.units) {
      if (!u.def.guns || Math.abs(u.x - cx) > 2 || Math.abs(u.y - cy) > 2) continue;
      centre = at(u.x, u.y);
      radius = u.def.guns.radius;
      owner = u.owner;
      break;
    }
    if (!centre) {
      for (let dy = -1; dy <= 1 && !centre; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const b = game.buildingAt.get(cell + dy * w + dx);
          if (!b?.def.battery) continue;
          centre = ofCell(b.cell);
          radius = b.def.battery.radius;
          owner = b.owner;
          break;
        }
      }
    }
    if (!centre) continue;
    ring(centre, radius * cellPx);
    ctx.fillStyle = `rgb(${rgb(owner)} / 6%)`;
    ctx.fill();
    ctx.setLineDash([3, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `rgb(${rgb(owner)} / 55%)`;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Units: the route ahead as marching dashes, then the marker turned into its heading.
  if (trackGame !== game) {
    trackGame = game;
    tracks.clear();
  }
  trackFrame++;
  const alpha = Math.min(1, Math.max(0, view.alpha ?? 1));
  /** Where warheads have just separated from their carrier: one flash for all of them. */
  let flashFrom = -1;
  /** The whole map in view: ships are marks, without ranks and without the numbers of others. */
  const afar = cellPx < DOT_BELOW_CELL_PX;
  for (const u of game.units) {
    const g = glide(game, u, alpha, now);
    const p = at(g.x, g.y);
    const end = ofCell(u.path ? u.path[u.path.length - 1] : u.to);
    if (!visible(p, 200) && !visible(end, 200)) continue;
    const color = rgb(u.owner);
    if (u.def.id === 'Warhead') {
      const from = ofCell(u.from);
      drawWarhead(ctx, from, p, g.turn);
      const age = (u.progress + alpha) / 9;
      const k = carrierSize(cellPx) / 30;
      if (age < 1 && u.from !== flashFrom) {
        flashFrom = u.from;
        ctx.fillStyle = `rgb(255 250 225 / ${0.9 * (1 - age)})`;
        ring(from, (8 + 34 * age) * k);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgb(255 190 90 / ${1 - age})`;
        ring(from, (14 + 60 * age) * k);
        ctx.stroke();
      }
      continue;
    }
    // The patrol area of a picked or hovered own warship, and a line to the ship it chases.
    if (u.owner === me && u.def.guns && u.centre >= 0 && (u.id === view.ship || (view.hover !== undefined && view.hover >= 0 && Math.abs(u.x - (view.hover % w)) <= 2 && Math.abs(u.y - Math.floor(view.hover / w)) <= 2))) {
      const c = ofCell(u.centre);
      ring(c, PATROL_RADIUS * cellPx);
      ctx.fillStyle = `rgb(${color} / 7%)`;
      ctx.fill();
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgb(${color} / ${u.id === view.ship ? 70 : 40}%)`;
      ctx.stroke();
      ctx.setLineDash([]);
      const prey = u.hunt ? game.units.find((o) => o.id === u.hunt) : undefined;
      if (prey) {
        const q = at(prey.x, prey.y);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.strokeStyle = 'rgb(255 90 60 / 80%)';
        ctx.stroke();
      }
    }
    /** A flight's share of its way done, and the place on its arc after any share. */
    const done = u.path ? 0 : Math.min(1, Math.max(0, (u.progress - 1 + alpha) / u.steps));
    const way = (share: number) => {
      const q = flightPoint(game, u, share);
      return at(q.x, q.y);
    };
    // Trade ships are many and go about their business: no route for them.
    const quiet = !!u.def.trade;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    if (u.path) {
      for (let i = Math.floor(u.progress) + 2; i < u.path.length; i += 2) {
        const q = onRoute(game, u.path, i);
        const c = at(q.x, q.y);
        ctx.lineTo(c.x, c.y);
      }
    } else {
      for (let i = 1; i < 24; i++) {
        const q = way(done + ((1 - done) * i) / 24);
        ctx.lineTo(q.x, q.y);
      }
    }
    ctx.lineTo(end.x, end.y);
    if (!quiet) {
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -(now / 45) % 11;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgb(0 0 0 / 45%)';
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgb(${color})`;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!u.path) {
      // Where it will come down.
      ctx.beginPath();
      ctx.arc(end.x, end.y, 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Coming for the player: a red ring that pulses around it.
    const incoming = me >= 0 && u.owner !== me && u.targetOwner === me;
    if (incoming) {
      ring(p, 17 + 3 * pulse);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = `rgb(255 70 50 / ${0.55 + 0.45 * pulse})`;
      ctx.stroke();
      alarm();
    }
    if (u.def.mirv) {
      const long = carrierSize(cellPx);
      drawCarrier(ctx, unitImage(u.def.id, hexOf(color)), way, done, g.turn, now, long);
      if (incoming) warnings.push([`MIRV · ${Math.ceil(etaTicks(u) / 10)} s`, p.x, p.y - long / 2 - 16]);
      continue;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(g.turn);
    // Trade ships are small; a warship grows with every level it has earned.
    const scale = quiet ? 0.65 : 1 + (u.level - 1) * 0.22;
    ctx.scale(scale, scale);
    if (u.level > 1 && !afar) {
      ctx.shadowColor = u.level >= 4 ? '#ffd45e' : '#fff';
      ctx.shadowBlur = 4 + 3 * u.level;
    }
    const art = unitImage(u.def.id, hexOf(color));
    // Missiles are small things in flight; ships and aircraft keep their size.
    const half = u.def.domain === 'missile' ? Math.max(11, Math.min(18, cellPx * 3)) : craftSize(cellPx) / 2;
    if (art) ctx.drawImage(art, -half, -half, half * 2, half * 2);
    else {
      const shape = SHAPES[u.def.domain];
      ctx.beginPath();
      for (let i = 0; i < shape.length; i += 2) ctx.lineTo(shape[i], shape[i + 1]);
      ctx.closePath();
      ctx.fillStyle = `rgb(${color})`;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    ctx.restore();
    // A veteran warship wears its rank: one chevron per level above the first.
    // A damaged ship shows its hull as pips above it: one per hit point, red when one is left.
    const hull = u.def.domain === 'sea' && !quiet ? maxHp(u) : 0;
    const hurt = hull > 0 && u.hp < hull;
    if (hurt) {
      const pip = 4;
      const x0 = p.x - (hull * (pip + 1) - 1) / 2;
      for (let i = 0; i < hull; i++) {
        ctx.fillStyle = i < u.hp ? (u.hp <= 1 ? (plain ? '#ff5a4a' : '#ffa31a') : plain ? '#7be28a' : '#cfeaff') : 'rgb(0 0 0 / 55%)';
        ctx.fillRect(x0 + i * (pip + 1), p.y - 15, pip, 3);
      }
    }
    const lift = hurt ? 6 : 0;
    if (u.level > 1 && !afar) caption('^'.repeat(u.level - 1), p.x, p.y - 12 - u.level * 2 - lift, u.level >= 4 ? '#ffd45e' : '#fff', 12);
    // Troops on board, and for anything coming at the player the time left.
    const label = [u.troops > 0 && (!afar || u.owner === me || incoming) ? t('{n} Mann', { n: formatTroops(u.troops) }) : '', incoming ? `${Math.ceil(etaTicks(u) / 10)} s` : ''].filter(Boolean).join(' · ');
    if (incoming && label) warnings.push([label, p.x, p.y - 20 - lift]);
    else if (label) caption(label, p.x, p.y - 20 - lift, '#fff', 11);
  }
  if (tracks.size > game.units.length) for (const [id, t] of tracks) if (t.seen !== trackFrame) tracks.delete(id);

  // Effects: a ring that grows and fades; a cross where something was shot down or thrown back.
  for (const e of game.events) {
    const age = (game.tick - e.tick) / EFFECT_TICKS;
    const p = ofCell(e.cell);
    // Hundreds of tribes fall in a game: only the player's own conquests flash.
    if (age > 1 || !visible(p, 100) || (e.type === 'conquest' && e.owner !== me)) continue;
    // Impacts scale with what they hit, so that a country under 160 warheads does not turn into one white sheet.
    const r = Math.max(e.type === 'explosion' ? 7 : 14, e.radius * cellPx) * (0.35 + 0.65 * age);
    const color = EFFECT_COLOR[e.type];
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${color} / ${0.55 * (1 - age)})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(${color} / ${1 - age})`;
    ctx.stroke();
    // The first instant of a blast is white hot.
    if (e.type === 'explosion' && age < 0.4) {
      ring(p, r * 0.6);
      ctx.fillStyle = `rgb(255 248 220 / ${1 - age / 0.4})`;
      ctx.fill();
    }
    if (e.type === 'intercept' || e.type === 'repelled' || e.type === 'sunk') {
      ctx.beginPath();
      ctx.moveTo(p.x - 6, p.y - 6);
      ctx.lineTo(p.x + 6, p.y + 6);
      ctx.moveTo(p.x + 6, p.y - 6);
      ctx.lineTo(p.x - 6, p.y + 6);
      ctx.stroke();
    }
  }

  // Shell trails, sinking ships and loot (see addShot / addSink / addGold).
  for (const f of fx) {
    if (!f.kind || now < f.t) continue; // a ping may still be waiting for the camera
    const age = Math.max(0, now - f.t);
    if (age > LIFE_MS[f.kind]) {
      f.kind = 0;
      continue;
    }
    if (f.kind === 4) {
      const p = ofCell(f.a);
      const k = stillness.matches ? 0.4 : (age / 500) % 1;
      const r = Math.max(14, (Math.sqrt(f.b) / 2) * cellPx + 8);
      for (const [width, color] of [[5, `rgb(11 15 21 / ${0.7 * (1 - k)})`], [2.5, `rgb(255 212 94 / ${1 - k})`]] as const) {
        ring(p, r + 22 * k);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    } else if (f.kind === 1) {
      const a = ofCell(f.a);
      const b = ofCell(f.b);
      if (!visible(a, 300) && !visible(b, 300)) continue;
      // The head flies out in 200 ms; the tail follows and catches it up at 400 ms.
      const head = Math.min(1, age / 200);
      const tail = Math.min(1, Math.max(0, (age - 100) / 300));
      const hx = a.x + (b.x - a.x) * head;
      const hy = a.y + (b.y - a.y) * head;
      ctx.beginPath();
      ctx.moveTo(a.x + (b.x - a.x) * tail, a.y + (b.y - a.y) * tail);
      ctx.lineTo(hx, hy);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgb(0 0 0 / 35%)';
      ctx.stroke();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = `rgb(255 226 160 / ${1 - 0.6 * (age / SHOT_MS)})`;
      ctx.stroke();
      // The splash where it lands on water.
      if (age > 180 && game.terrain[f.b] === Terrain.WATER) {
        const k = (age - 180) / (SHOT_MS - 180);
        ring(b, 3 + 9 * k);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = `rgb(220 240 255 / ${1 - k})`;
        ctx.stroke();
      }
    } else if (f.kind === 3) {
      const p = ofCell(f.a);
      if (!visible(p, 60)) continue;
      const k = age / GOLD_MS;
      // Rises fast and settles; with reduced motion it only fades where it is.
      const lift = stillness.matches ? 0 : 34 * (1 - (1 - k) ** 3);
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      caption(f.text, p.x, p.y - 10 - lift, '#f2c14e', 18);
      ctx.globalAlpha = 1;
    } else {
      const p = ofCell(f.a);
      if (!visible(p, 60)) continue;
      const k = age / SINK_MS;
      for (const lag of [0, 0.3]) {
        const q = Math.max(0, k - lag);
        ring(p, 6 + q * 24);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = `rgb(200 230 255 / ${0.8 * (1 - q)})`;
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(k * 0.7);
      ctx.scale(1 - 0.7 * k, 1 - 0.7 * k);
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      for (let i = 0; i < SHAPES.sea.length; i += 2) ctx.lineTo(SHAPES.sea[i] * 1.4, SHAPES.sea[i + 1] * 1.4);
      ctx.closePath();
      ctx.fillStyle = '#c9d2db';
      ctx.fill();
      ctx.restore();
    }
  }

  return () => {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // The forces at the fronts the player is part of. Two at the same spot, attack and counter-attack, stand one below the other.
  const pills: { x: number; y: number }[] = [];
  for (const atk of me >= 0 ? game.attacks : []) {
    if (atk.target === NEUTRAL || (atk.attacker !== me && atk.target !== me)) continue;
    const { centre } = frontOf(game, atk);
    if (centre < 0) continue;
    const p = ofCell(centre);
    if (!visible(p)) continue;
    let y = p.y - 16;
    for (const q of pills) if (Math.abs(q.x - p.x) < 100 && Math.abs(q.y - y) < 23) y = q.y + 23;
    pills.push({ x: p.x, y });
    drawPill(ctx, p.x, y, formatTroops(atk.troops), formatTroops(game.factions[atk.target].troops), atk.target === me ? '#ffb199' : '#ffe0a3', plain ? undefined : atk.target === me ? 'enemy' : 'own');
  }
  for (const [text, x, y] of warnings) caption(text, x, y, plain ? '#ff8a7a' : '#ffc266', 13);

  if (view.hint) {
    const p = ofCell(view.hint.cell);
    const r = Math.max(18, view.hint.radius * cellPx) * (1 + 0.12 * pulse);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(255 212 94 / ${12 + 10 * pulse}%)`;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffd45e';
    ctx.stroke();
  }

  if (selected >= 0) {
    const p = ofCell(selected);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9 + 2 * Math.sin(now / 200), 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgb(0 0 0 / 60%)';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }

  if (ghost) {
    const p = ofCell(ghost.cell);
    const tone = ghost.ok ? (plain ? '90 220 120' : '150 210 255') : plain ? '255 80 70' : '255 165 30';
    for (const cell of ghost.links) {
      const q = ofCell(cell);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgb(${tone} / 90%)`;
      ctx.stroke();
      ctx.setLineDash([]);
      ring(q, 5);
      ctx.fillStyle = `rgb(${tone})`;
      ctx.fill();
    }
    if (ghost.route) {
      const { path, landing } = ghost.route;
      const color = `rgb(${rgb(me)})`;
      if (path && path.length > 1) {
        ctx.beginPath();
        const first = ofCell(path[0]);
        ctx.moveTo(first.x, first.y);
        for (let i = 3; i < path.length; i += 3) {
          const q = ofCell(path[i]);
          ctx.lineTo(q.x, q.y);
        }
        const last = ofCell(path[path.length - 1]);
        ctx.lineTo(last.x, last.y);
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -(now / 45) % 11;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgb(0 0 0 / 55%)';
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const end = ofCell(landing >= 0 ? landing : (path?.[path.length - 1] ?? ghost.cell));
      ring(end, 7 + 2 * pulse);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgb(0 0 0 / 55%)';
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    for (const { radius, label } of ghost.rings) {
      const r = radius * cellPx;
      ring(p, r);
      ctx.fillStyle = `rgb(${tone} / 10%)`;
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgb(${tone} / 85%)`;
      ctx.stroke();
      ctx.setLineDash([]);
      // The caption sits on the ring, or at the top of the screen if the ring leaves it.
      caption(label, p.x, Math.max(14, p.y - r - 9), `rgb(${tone})`, 11);
    }
    if (!ghost.bare) {
      ring(p, 15);
      ctx.fillStyle = `rgb(${tone} / 35%)`;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgb(${tone})`;
      ctx.stroke();
      ctx.globalAlpha = 0.75;
      caption(ghost.icon, p.x, p.y + 1, '#fff', 18);
      ctx.globalAlpha = 1;
      // Blocked is struck through, whatever colour it looks.
      if (!plain && !ghost.ok) {
        ctx.beginPath();
        ctx.moveTo(p.x - 12, p.y - 12);
        ctx.lineTo(p.x + 12, p.y + 12);
        ctx.moveTo(p.x + 12, p.y - 12);
        ctx.lineTo(p.x - 12, p.y + 12);
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgb(0 0 0 / 80%)';
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = `rgb(${tone})`;
        ctx.stroke();
      }
    }
    if (ghost.hint && ghost.bare) {
      // Over a whole nation, where its name and the forces at the front stand too: on a ground of its own.
      ctx.font = '600 13px Barlow, sans-serif';
      const width = ctx.measureText(ghost.hint).width + 20;
      ctx.beginPath();
      ctx.roundRect(p.x - width / 2, p.y - 47, width, 24, 12);
      ctx.fillStyle = 'rgb(11 15 21 / 92%)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = ctx.fillStyle = `rgb(${tone})`;
      ctx.stroke();
      ctx.fillText(ghost.hint, p.x, p.y - 34);
    } else if (ghost.hint) caption(ghost.hint, p.x, p.y + 30, `rgb(${tone})`, 13);
  }
  };
}
