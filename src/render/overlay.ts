import type { Map as MapLibreMap } from 'maplibre-gl';
import { CITY_TIERS, MAX_LEVEL, supplyRadius } from '../core/buildings';
import { NEUTRAL, RALLY_RADIUS, type Attack, type Game, type GameEvent } from '../core/game';
import { landMasses } from '../core/maps/edit';
import type { GridProjection } from '../core/maps/projection';
import { Terrain } from '../core/terrain';
import { etaTicks, type Unit } from '../core/units';
import { buildingImage, unitImage } from './icons';
import { formatTroops } from './labels';
import { factionColor } from './territory';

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
  /** Faction outlined as a whole: the victim a MIRV is aimed at. */
  nation?: number;
}

/**
 * Short-lived effects in a fixed ring: shell trails and sinking ships. Nothing is allocated while playing;
 * the oldest slot is simply overwritten.
 */
const FX_SLOTS = 48;
const SHOT_MS = 400;
const SINK_MS = 1000;
const GOLD_MS = 1200;
const LIFE_MS = [0, SHOT_MS, SINK_MS, GOLD_MS];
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

/** A unit's positions at the last two ticks, for drawing it between them. */
interface Track {
  tick: number;
  px: number;
  py: number;
  cx: number;
  cy: number;
  seen: number;
}
const tracks = new Map<number, Track>();
let trackFrame = 0;
let trackGame: Game | null = null;
/** A unit that moved farther than this in one tick was teleported or just appeared: it is not slid across the map. */
const GLIDE_MAX_CELLS = 4;
/** Radius in cells of a warship's patrol area (the same as the engine's). */
const PATROL_RADIUS = 20;

/** Where to draw a unit: its previous tick's position moved `alpha` of the way to the current one. */
function glide(game: Game, u: Unit, alpha: number): { x: number; y: number } {
  let t = tracks.get(u.id);
  if (!t) tracks.set(u.id, (t = { tick: game.tick, px: u.x, py: u.y, cx: u.x, cy: u.y, seen: 0 }));
  if (t.tick !== game.tick) {
    const jump = Math.abs(u.x - t.cx) > GLIDE_MAX_CELLS || Math.abs(u.y - t.cy) > GLIDE_MAX_CELLS;
    t.px = jump ? u.x : t.cx;
    t.py = jump ? u.y : t.cy;
    t.cx = u.x;
    t.cy = u.y;
    t.tick = game.tick;
  }
  t.seen = trackFrame;
  return { x: t.px + (t.cx - t.px) * alpha, y: t.py + (t.cy - t.py) * alpha };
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
/** Per-owner colour strings, refreshed about once a second so the hot loop does not allocate. */
const ownerRgb: string[] = [];
const ownerRgbAt: number[] = [];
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
  const trim = 0.75 * Math.max(20, Math.min(34, kx * 4));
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
          if (ownerRgbAt[b.owner] === undefined || now - ownerRgbAt[b.owner] > 1000) {
            ownerRgb[b.owner] = rgb(b.owner);
            ownerRgbAt[b.owner] = now;
          }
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
        const wagonColour = `rgb(${ownerRgb[b.owner]})`;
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

/** Below this many pixels per cell the map is seen from so far away that buildings shrink to dots. */
const DOT_BELOW_CELL_PX = 1.6;
/** Badges are drawn once, at this multiple of their size, and then only copied: sharp on dense screens, and fast. */
const SPRITE_SCALE = 2;
const badges = new Map<string, HTMLCanvasElement>();

/** Ring colours by level: the owner's colour, then bronze, silver, gold. */
const LEVEL_RING = ['', '', '#c98a4b', '#d9dee6', '#ffd45e'];
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const hexOf = (rgbText: string) => `#${rgbText.split(' ').map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;

/**
 * A building's badge: its art on a dark plate inside a ring. The ring shows the level - the owner's
 * colour at level 1, bronze, silver and gold above, doubled and glowing at the top - and from level 2
 * a small shield carries the level in Roman numerals.
 */
function badge(id: string, icon: string, color: string, size: number, level: number): HTMLCanvasElement {
  const key = `${id}|${color}|${size}|${level}`;
  let sprite = badges.get(key);
  if (sprite) return sprite;
  const art = buildingImage(id, hexOf(color));
  const r = size * 0.72;
  const pad = level >= MAX_LEVEL ? 6 : 3;
  const side = Math.ceil((r + pad) * 2 * SPRITE_SCALE);
  sprite = Object.assign(document.createElement('canvas'), { width: side, height: side });
  const c = sprite.getContext('2d')!;
  c.scale(SPRITE_SCALE, SPRITE_SCALE);
  const mid = side / (2 * SPRITE_SCALE);
  c.beginPath();
  c.arc(mid, mid, r, 0, Math.PI * 2);
  c.fillStyle = 'rgb(16 20 26 / 92%)';
  if (level >= MAX_LEVEL) {
    c.shadowColor = '#ffd45e';
    c.shadowBlur = 6;
  }
  c.fill();
  c.shadowBlur = 0;
  c.lineWidth = level > 1 ? 2.5 : 2;
  c.strokeStyle = level > 1 ? LEVEL_RING[level] : `rgb(${color})`;
  c.stroke();
  if (level >= MAX_LEVEL) {
    c.beginPath();
    c.arc(mid, mid, r + 2.5, 0, Math.PI * 2);
    c.lineWidth = 1.2;
    c.stroke();
  }
  if (art) c.drawImage(art, mid - r * 0.72, mid - r * 0.72, r * 1.44, r * 1.44);
  else {
    c.fillStyle = '#fff';
    c.font = `${size}px Barlow, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(icon, mid, mid + 1);
  }
  if (level > 1) {
    // The level shield, bottom right.
    const sx = mid + r * 0.62;
    const sy = mid + r * 0.62;
    const sw = 5 + 2.6 * ROMAN[level].length;
    c.beginPath();
    c.moveTo(sx - sw / 2, sy - 5);
    c.lineTo(sx + sw / 2, sy - 5);
    c.lineTo(sx + sw / 2, sy + 2);
    c.lineTo(sx, sy + 5.5);
    c.lineTo(sx - sw / 2, sy + 2);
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
    c.fillText(ROMAN[level], sx, sy - 0.8);
  }
  // Only a finished picture is kept; until the art has loaded, the badge is drawn afresh.
  if (art) badges.set(key, sprite);
  return sprite;
}

/** Front cells of one attack drawn at most; longer fronts are thinned out. */
const FRONT_SAMPLES = 500;

/** The cells an attack is about to take (thinned out), and the cell at their centre (-1 if there are none). */
export function frontOf(game: Game, atk: Attack): { cells: number[]; centre: number } {
  const stride = Math.max(1, Math.ceil(atk.pending / FRONT_SAMPLES));
  const cells: number[] = [];
  let sx = 0;
  let sy = 0;
  let i = 0;
  for (const bucket of atk.buckets) {
    for (const cell of bucket) {
      if (i++ % stride || game.owner[cell] !== atk.target) continue;
      cells.push(cell);
      sx += cell % game.width;
      sy += Math.floor(cell / game.width);
    }
  }
  if (cells.length === 0) return { cells, centre: -1 };
  // The front cell nearest to the mean: a point that really is on the front.
  const mx = sx / cells.length;
  const my = sy / cells.length;
  let centre = cells[0];
  let best = Infinity;
  for (const cell of cells) {
    const d = ((cell % game.width) - mx) ** 2 + (Math.floor(cell / game.width) - my) ** 2;
    if (d < best) {
      best = d;
      centre = cell;
    }
  }
  return { cells, centre };
}

/** The highlighted nation as a picture of the grid, one pixel per cell; repainted about once a second. */
let nationCanvas: HTMLCanvasElement | null = null;
let nationPixels: ImageData | null = null;
let nationKey = '';
let nationGame: Game | null = null;
function nationMask(game: Game, id: number): HTMLCanvasElement {
  const { width: w, height: h, owner } = game;
  const canvas = (nationCanvas ??= document.createElement('canvas'));
  const key = `${id}:${Math.floor(game.tick / 10)}`;
  if (key === nationKey && game === nationGame) return canvas;
  nationKey = key;
  nationGame = game;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    nationPixels = null;
  }
  const g = canvas.getContext('2d')!;
  nationPixels ??= g.createImageData(w, h);
  const px = new Uint32Array(nationPixels.data.buffer);
  for (let c = 0; c < px.length; c++) {
    if (owner[c] !== id) {
      px[c] = 0;
      continue;
    }
    const x = c % w;
    const edge = x === 0 || x === w - 1 || owner[c - 1] !== id || owner[c + 1] !== id || owner[c - w] !== id || owner[c + w] !== id;
    // Little-endian ABGR: a solid red outline around a light red field.
    px[c] = edge ? 0xff3c50ff : 0x663c50ff;
  }
  g.putImageData(nationPixels, 0, 0);
  return canvas;
}

/** The last cell a unit's straight flight is drawn from, towards where it is now: a streak `length` pixels long at most. */
function tailOf(from: { x: number; y: number }, to: { x: number; y: number }, length: number): { x: number; y: number } {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const k = Math.min(1, length / (Math.hypot(dx, dy) || 1));
  return { x: to.x + dx * k, y: to.y + dy * k };
}

/** A MIRV carrier: a long smoke trail back towards the silo, a flickering flame and the big missile itself. */
function drawCarrier(ctx: CanvasRenderingContext2D, art: HTMLImageElement | null, from: { x: number; y: number }, p: { x: number; y: number }, ahead: { x: number; y: number }, now: number): void {
  const heading = Math.atan2(ahead.y - p.y, ahead.x - p.x);
  const tail = tailOf(from, p, 280);
  const smoke = ctx.createLinearGradient(tail.x, tail.y, p.x, p.y);
  smoke.addColorStop(0, 'rgb(110 118 130 / 0%)');
  smoke.addColorStop(1, 'rgb(120 128 140 / 80%)');
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = smoke;
  ctx.beginPath();
  ctx.moveTo(tail.x, tail.y);
  ctx.lineTo(p.x, p.y);
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = 'rgb(240 243 246 / 55%)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Puffs that swell and thin out the older they are; they stand still while the missile moves on.
  const length = Math.hypot(p.x - tail.x, p.y - tail.y);
  const travelled = Math.hypot(p.x - from.x, p.y - from.y);
  for (let d = 26 + (travelled % 18); d < length; d += 18) {
    const k = d / length;
    ctx.fillStyle = `rgb(150 157 168 / ${0.6 * (1 - k)})`;
    ctx.beginPath();
    ctx.arc(p.x + ((tail.x - p.x) * d) / length, p.y + ((tail.y - p.y) * d) / length, 4 + 8 * k, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(p.x, p.y);
  ctx.rotate(heading);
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

/** One warhead on re-entry: a thin bright streak and a glowing head. Plain strokes, so two dozen cost next to nothing. */
function drawWarhead(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, p: { x: number; y: number }): void {
  ctx.lineCap = 'round';
  for (const [length, width, color] of [[70, 4, 'rgb(255 120 40 / 25%)'], [44, 2.2, 'rgb(255 180 90 / 70%)'], [18, 1.6, 'rgb(255 244 214)']] as const) {
    const tail = tailOf(from, p, length);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  for (const [radius, color] of [[6.5, 'rgb(255 90 30 / 40%)'], [3.4, 'rgb(255 178 70)'], [1.6, '#fff']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Land masses smaller than this get a ring when a cell is too small to see them. */
const SMALL_ISLAND = 12;
const RING_BELOW_CELL_PX = 4;
interface Isle {
  x: number;
  y: number;
  cell: number;
  radius: number;
}
/** The small islands of a game, found once from the static terrain. */
const isles = new WeakMap<Game, Isle[]>();
let strokeGame: Game | null = null;
const ownerStroke: string[] = [];
const FREE_STROKE = 'rgb(255 255 255 / 40%)';
function islesOf(game: Game): Isle[] {
  let list = isles.get(game);
  if (!list) {
    list = landMasses(game.terrain, game.width, game.height)
      .filter((m) => m.length < SMALL_ISLAND)
      .map((m) => {
        let sx = 0;
        let sy = 0;
        for (const c of m) {
          sx += c % game.width;
          sy += Math.floor(c / game.width);
        }
        return { x: sx / m.length, y: sy / m.length, cell: m[0], radius: Math.sqrt(m.length) / 2 };
      });
    isles.set(game, list);
  }
  return list;
}

/**
 * Draws everything that moves or stands on the map: building icons, ships,
 * aircraft and missiles with the route ahead of them, contested fronts,
 * danger zones, explosions and interceptions, the rally point, the selected
 * cell and the build preview. Call after `drawLabels`, which clears the
 * canvas and sets its scale.
 */
export function drawOverlay(ctx: CanvasRenderingContext2D, map: MapLibreMap, game: Game, proj: GridProjection, view: View, now: number): void {
  const { me, selected, ghost } = view;
  const w = game.width;
  const { clientWidth, clientHeight } = ctx.canvas;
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
  const rgb = (id: number) => factionColor(game.factions[id]).join(' ');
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

  // Islands under a dozen cells vanish when zoomed out: a ring keeps them findable (owner's colour, faint white if free).
  if (cellPx < RING_BELOW_CELL_PX && !game.provinces) {
    if (strokeGame !== game) {
      strokeGame = game;
      ownerStroke.length = 0;
    }
    ctx.lineWidth = 1.5;
    for (const isle of islesOf(game)) {
      const px = corner.x + (isle.x + 0.5) * kx;
      const py = corner.y + (isle.y + 0.5) * ky;
      if (px < -20 || py < -20 || px > clientWidth + 20 || py > clientHeight + 20) continue;
      const o = game.owner[isle.cell];
      ctx.strokeStyle = o === NEUTRAL ? FREE_STROKE : (ownerStroke[o] ??= `rgb(${rgb(o)} / 95%)`);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, isle.radius * cellPx + 3), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Contested fronts the player is part of: the cells about to fall glow, with the forces at their centre.
  if (me >= 0) {
    for (const atk of game.attacks) {
      if (atk.target === NEUTRAL || (atk.attacker !== me && atk.target !== me)) continue;
      const front = frontOf(game, atk);
      if (front.centre < 0) continue;
      const size = Math.max(3, cellPx * 1.5);
      ctx.beginPath();
      for (const cell of front.cells) {
        const p = ofCell(cell);
        if (visible(p, 10)) ctx.rect(p.x - size / 2, p.y - size / 2, size, size);
      }
      ctx.save();
      ctx.shadowColor = 'rgb(255 80 20)';
      ctx.shadowBlur = 6 + 10 * pulse;
      ctx.fillStyle = `rgb(255 ${110 + Math.round(70 * pulse)} 30 / ${0.55 + 0.4 * pulse})`;
      ctx.fill();
      ctx.restore();
      const p = ofCell(front.centre);
      if (visible(p)) caption(`${formatTroops(atk.troops)} vs ${formatTroops(game.factions[atk.target].troops)}`, p.x, p.y - 14, atk.target === me ? '#ffb199' : '#ffe0a3', 13);
    }
  }

  if (ghost?.nation !== undefined) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.75 + 0.25 * pulse;
    ctx.drawImage(nationMask(game, ghost.nation), corner.x, corner.y, w * kx, game.height * ky);
    ctx.restore();
    // A circle round the whole nation, big enough that a tiny one is not lost under the cursor.
    const f = game.factions[ghost.nation];
    ring(at((f.minX + f.maxX) / 2, (f.minY + f.maxY) / 2), Math.max(34, (Math.hypot((f.maxX - f.minX) * kx, (f.maxY - f.minY) * ky) / 2) + 8));
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgb(255 80 60)';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Where a bomb or missile will come down: a blinking danger zone from the moment it is under way.
  for (const u of game.units) {
    if (!u.def.blast || u.path) continue;
    const p = ofCell(u.to);
    // Two dozen warheads: a small mark each, not two dozen blinking zones.
    if (u.def.id === 'Warhead') {
      if (!visible(p)) continue;
      ring(p, Math.max(3, u.def.blast.radius * cellPx));
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = `rgb(255 80 60 / ${0.35 + 0.35 * pulse})`;
      ctx.stroke();
      continue;
    }
    const r = Math.max(8, u.def.blast.radius * cellPx);
    if (!visible(p, r)) continue;
    ring(p, r);
    ctx.fillStyle = `rgb(255 30 30 / ${0.1 + 0.25 * pulse})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(255 60 60 / ${0.5 + 0.5 * pulse})`;
    ctx.stroke();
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
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Supply lines: each factory to the buildings it serves, flowing from the factory.
  if (cellPx >= DOT_BELOW_CELL_PX && view.supply !== 'off') {
    const focusCell = view.selected >= 0 ? view.selected : (view.hover ?? -1);
    drawSupplyLines(ctx, game, me, rgb, view.supply === 'own', focusFactory(game, focusCell), corner.x, corner.y, kx, ky, now, clientWidth, clientHeight);
  }

  // Buildings: a badge in the owner's colour - or, seen from far away where badges would only
  // pile up, a dot.
  if (cellPx < DOT_BELOW_CELL_PX) {
    for (const b of game.buildings) {
      const p = ofCell(b.cell);
      if (!visible(p, 4)) continue;
      ctx.fillStyle = 'rgb(16 20 26)';
      ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
      ctx.fillStyle = `rgb(${rgb(b.owner)})`;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
  } else {
    // Fewer, bigger sites: a badge covers about four cells (the spacing between buildings).
    const size = Math.round(Math.max(20, Math.min(34, cellPx * 4)));
    for (const b of game.buildings) {
      const p = ofCell(b.cell);
      if (!visible(p)) continue;
      const sprite = badge(b.def.id, b.def.icon, rgb(b.owner), size, b.level);
      ctx.drawImage(sprite, p.x - sprite.width / (2 * SPRITE_SCALE), p.y - sprite.height / (2 * SPRITE_SCALE), sprite.width / SPRITE_SCALE, sprite.height / SPRITE_SCALE);
      const half = sprite.width / (2 * SPRITE_SCALE);
      // Still being set up (a SAM battery): an arc that closes as it gets ready.
      if (b.def.arming && b.armedAt > game.tick) {
        const left = (b.armedAt - game.tick) / b.def.arming;
        {
          ctx.beginPath();
          ctx.arc(p.x, p.y, half + 2, -Math.PI / 2, -Math.PI / 2 + (1 - left) * Math.PI * 2);
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#7db4ff';
          ctx.stroke();
          if (b.owner === me) caption(`aktiv in ${Math.ceil((b.armedAt - game.tick) / 10)} s`, p.x, p.y - half - 8, '#7db4ff', 10);
        }
      }
      // A magazine: shots ready, out of how many.
      if (b.def.magazine && b.owner === me) caption(b.charges > 0 ? `${'▮'.repeat(b.charges)}${'▯'.repeat(b.level - b.charges)}` : `lädt ${Math.ceil((b.readyAt - game.tick) / 10)} s`, p.x, p.y - half - 8, b.charges > 0 ? '#ffd45e' : '#ff8a7a', 10);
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
      if (b.city && cellPx >= 3) caption(`${b.city.name} (${CITY_TIERS[b.city.tier].label})`, p.x, p.y + size + 4, '#fff', 11);
    }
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
  for (const u of game.units) {
    const g = glide(game, u, alpha);
    const p = at(g.x, g.y);
    const end = ofCell(u.path ? u.path[u.path.length - 1] : u.to);
    if (!visible(p, 200) && !visible(end, 200)) continue;
    const color = rgb(u.owner);
    if (u.def.id === 'Warhead') {
      const from = ofCell(u.from);
      drawWarhead(ctx, from, p);
      const age = (u.progress + alpha) / 9;
      if (age < 1 && u.from !== flashFrom) {
        flashFrom = u.from;
        ctx.fillStyle = `rgb(255 250 225 / ${0.9 * (1 - age)})`;
        ring(from, 8 + 34 * age);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgb(255 190 90 / ${1 - age})`;
        ring(from, 14 + 60 * age);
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
    let ahead = end;
    // Trade ships are many and go about their business: no route for them.
    const quiet = !!u.def.trade;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    if (u.path) {
      const from = Math.floor(u.progress) + 1;
      if (from < u.path.length) ahead = ofCell(u.path[from]);
      for (let i = from; i < u.path.length; i += 3) {
        const q = ofCell(u.path[i]);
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
    }
    if (u.def.mirv) {
      drawCarrier(ctx, unitImage(u.def.id, hexOf(color)), ofCell(u.from), p, ahead, now);
      if (incoming) caption(`MIRV · ${Math.ceil(etaTicks(u) / 10)} s`, p.x, p.y - 30, '#ff8a7a', 13);
      continue;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    if (ahead.x !== p.x || ahead.y !== p.y) ctx.rotate(Math.atan2(ahead.y - p.y, ahead.x - p.x));
    // Trade ships are small; a warship grows with every level it has earned.
    const scale = quiet ? 0.65 : 1 + (u.level - 1) * 0.22;
    ctx.scale(scale, scale);
    if (u.level > 1) {
      ctx.shadowColor = u.level >= 4 ? '#ffd45e' : '#fff';
      ctx.shadowBlur = 4 + 3 * u.level;
    }
    const art = unitImage(u.def.id, hexOf(color));
    if (art) ctx.drawImage(art, -22, -22, 44, 44);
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
        ctx.fillStyle = i < u.hp ? (u.hp <= 1 ? '#ff5a4a' : '#7be28a') : 'rgb(0 0 0 / 55%)';
        ctx.fillRect(x0 + i * (pip + 1), p.y - 15, pip, 3);
      }
    }
    const lift = hurt ? 6 : 0;
    if (u.level > 1) caption('^'.repeat(u.level - 1), p.x, p.y - 12 - u.level * 2 - lift, u.level >= 4 ? '#ffd45e' : '#fff', 12);
    // Troops on board, and for anything coming at the player the time left.
    const label = [u.troops > 0 ? `${formatTroops(u.troops)} Mann` : '', incoming ? `${Math.ceil(etaTicks(u) / 10)} s` : ''].filter(Boolean).join(' · ');
    if (label) caption(label, p.x, p.y - 20 - lift, incoming ? '#ff8a7a' : '#fff', incoming ? 13 : 11);
  }
  if (tracks.size > game.units.length) for (const [id, t] of tracks) if (t.seen !== trackFrame) tracks.delete(id);

  // Effects: a ring that grows and fades; a cross where something was shot down or thrown back.
  for (const e of game.events) {
    const age = (game.tick - e.tick) / EFFECT_TICKS;
    const p = ofCell(e.cell);
    // Hundreds of tribes fall in a game: only the player's own conquests flash.
    if (age > 1 || !visible(p, 100) || (e.type === 'conquest' && e.owner !== me)) continue;
    const r = Math.max(14, e.radius * cellPx) * (0.35 + 0.65 * age);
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
    if (!f.kind) continue;
    const age = Math.max(0, now - f.t);
    if (age > LIFE_MS[f.kind]) {
      f.kind = 0;
      continue;
    }
    if (f.kind === 1) {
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
    const tone = ghost.ok ? '90 220 120' : '255 80 70';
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
    ring(p, 15);
    ctx.fillStyle = `rgb(${tone} / 35%)`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(${tone})`;
    ctx.stroke();
    ctx.globalAlpha = 0.75;
    caption(ghost.icon, p.x, p.y + 1, '#fff', 18);
    ctx.globalAlpha = 1;
    if (ghost.hint) caption(ghost.hint, p.x, p.y + 30, `rgb(${tone})`, 13);
  }
}
