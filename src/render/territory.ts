import type { Faction } from '../core/faction';
import type { Game } from '../core/game';
import { isLand } from '../core/terrain';
import { seen, vision, type Vision } from './vision';

export type RGB = [r: number, g: number, b: number];

function hsl(h: number, s: number, l: number): RGB {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [channel(0), channel(8), channel(4)];
}

const hex = (color: string): RGB => [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];

/**
 * Players wear the colour they chose. AI nations get saturated colours, elite tribes dark ones, and the many
 * peaceful tribes quiet earth tones, so the three read apart at a glance.
 */
export function factionColor(f: Faction): RGB {
  return (vision() !== 'normal' && palette.colors.get(f)) || ownColor(f);
}

function ownColor(f: Faction): RGB {
  if (f.ruler) return hex(f.ruler.color);
  if (f.nation) return hex(f.nation.primary);
  if (f.type === 'HUMAN_NATION') return [36, 120, 255];
  const hue = (f.id * 137.508) % 360; // golden angle: neighbouring ids land far apart
  if (f.type === 'AI_NATION') return hsl(hue, 0.72, 0.5);
  return f.elite ? hsl(hue, 0.5, 0.3) : hsl(18 + hue / 7, 0.3, 0.46 + (f.id % 4) * 0.05);
}

// --- colour vision mode: one palette per game ------------------------------------------------

/** What a colour vision mode may hand out: hues around the wheel at many lightnesses, so that some always differ. */
const CANDIDATES: RGB[] = [0.22, 0.34, 0.46, 0.58, 0.7, 0.82].flatMap((l) => [0.9, 0.55].flatMap((s) => Array.from({ length: 24 }, (_, i) => hsl(i * 15, s, l))));
/** A faction keeps its own colour if it looks at least this different from every colour handed out before it. */
const KEEP = 0.12;
/** Peaceful tribes step back: greys, told apart only faintly. */
const QUIET: RGB[] = [[150, 150, 150], [168, 166, 160], [134, 136, 140], [182, 178, 170]];
/** Nobody may look like free land: neutral pieces, plains, forest and hills of the map, and the quiet tribes. */
export const LAND: RGB[] = [[214, 192, 152], [232, 222, 198], [189, 186, 148], [200, 168, 146], QUIET[0]];
/** A realm has to stand out from the land more than from another realm: the land is everywhere around it. */
const LAND_WEIGHT = 0.6;

const palette = { factions: null as readonly Faction[] | null, vision: 'normal' as Vision, me: -1, count: 0, stamp: 0, colors: new WeakMap<Faction, RGB>(), taken: [] as number[][] };

/**
 * Hands every faction of a game its colour for the colour vision mode: the player first, then rulers and humans,
 * the AI nations, the elite tribes; each keeps its own colour if that is far enough from those before it, else gets
 * the candidate farthest from all of them. Colours once handed out stay; only the player's own arrival (or another
 * mode or game) starts over. Returns a number that changes whenever any colour did; 0 in normal vision.
 */
export function assignColors(factions: readonly Faction[], me: number): number {
  const v = vision();
  if (v === 'normal') return 0;
  if (palette.factions !== factions || palette.vision !== v || palette.me !== me) {
    Object.assign(palette, { factions, vision: v, me, count: 0, colors: new WeakMap<Faction, RGB>(), taken: [] });
    palette.stamp++;
  }
  if (palette.count === factions.length) return palette.stamp;
  const rank = (f: Faction) => (f.id === me ? 0 : f.ruler || f.type === 'HUMAN_NATION' ? 1 : f.type === 'AI_NATION' ? 2 : 3);
  const fresh = factions.slice(palette.count).filter((f) => f.id).sort((a, b) => rank(a) - rank(b) || a.id - b.id);
  palette.count = factions.length;
  palette.stamp++;
  const { taken, colors } = palette;
  const land = LAND.map((c) => seen(c, v));
  const gap = (c: number[], from: number[][]) => from.reduce((min, t) => Math.min(min, Math.hypot(c[0] - t[0], c[1] - t[1], c[2] - t[2])), Infinity);
  const apart = (c: number[]) => Math.min(gap(c, taken), LAND_WEIGHT * gap(c, land));
  const labs = CANDIDATES.map((c) => seen(c, v));
  /** Each candidate's distance to the nearest colour taken, kept up to date as colours go out. */
  const nearest = labs.map(apart);
  for (const f of fresh) {
    if (f.id !== me && f.type === 'AI_TRIBE' && !f.elite) {
      colors.set(f, QUIET[f.id % QUIET.length]);
      continue;
    }
    let color = ownColor(f);
    let lab = seen(color, v);
    const own = apart(lab);
    if (own < KEEP) {
      let best = 0;
      for (let i = 1; i < nearest.length; i++) if (nearest[i] > nearest[best]) best = i;
      if (nearest[best] > own) [color, lab] = [CANDIDATES[best], labs[best]];
    }
    colors.set(f, color);
    taken.push(lab);
    labs.forEach((c, i) => (nearest[i] = Math.min(nearest[i], Math.hypot(c[0] - lab[0], c[1] - lab[1], c[2] - lab[2]))));
  }
  return palette.stamp;
}

/** The current palette's number: caches of faction colours are stale when it changes. */
export const paletteStamp = (): number => (vision() === 'normal' ? 0 : palette.stamp);

/** The province game's board: each Großregion printed in a colour of its own, soft enough for the pieces to stand out. */
export function regionColor(region: number): RGB {
  const v = vision();
  if (v === 'normal') return hsl((region * 137.508 + 35) % 360, 0.36, 0.71);
  // Two hues this eye tells apart (yellow and blue; red and cyan), each at four lightnesses.
  const hues = v === 'tritan' ? [355, 175] : [48, 215];
  return hsl(hues[region % 2], 0.42, [0.8, 0.62, 0.71, 0.53][(region >> 1) % 4]);
}
const PARCHMENT: RGB = [240, 226, 194];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** A faction's border colour, as the map draws it. */
export function borderColor(f: Faction): RGB {
  // In a colour vision mode only the player's border is light: own land stands out without any hue.
  const plain = vision() === 'normal';
  if (!plain && f.id === palette.me) return [255, 255, 255];
  if (plain && f.nation) return hex(f.nation.secondary);
  if (plain && f.type === 'HUMAN_NATION') return [255, 255, 255];
  const [r, g, b] = factionColor(f);
  return [r * 0.4, g * 0.4, b * 0.4];
}

/**
 * Which pairs of owners have an attack running between them, as an n x n table (symmetric):
 * 0 none, 1 between others, 2 `me` attacks, 3 `me` is attacked. The higher value wins.
 */
export function warTable(n: number, attacks: readonly { attacker: number; target: number }[], me: number): Uint8Array {
  const war = new Uint8Array(n * n);
  for (const { attacker, target } of attacks) {
    const kind = target === me ? 3 : attacker === me ? 2 : 1;
    const i = attacker * n + target;
    if (kind > war[i]) war[i] = war[target * n + attacker] = kind;
  }
  return war;
}

/** Changed cells are collected per tile, so that changes far apart do not upload everything between them. */
const TILE_BITS = 5;
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Canvas pixels are little-endian ABGR when written through a Uint32Array. */
const pack = (r: number, g: number, b: number, a: number) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
const shade = ([r, g, b]: RGB, k: number, a: number) => pack(Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k), a);

// Indexed by terrain id: WATER, PLAINS, URBAN, FOREST, MOUNTAIN, HIGHWAY, RAIL, ICE, OUT_OF_BOUNDS.
const TERRAIN_COUNT = 9;
/** The board's shallows: lines of colour along the coast, as on old charts, one entry per cell of distance. */
const SHALLOWS = [pack(74, 116, 118, 120), pack(74, 116, 118, 70), pack(74, 116, 118, 34)];
/** How long a province's new owner colour takes to run over it. */
const INK_MS = 350;
/** Land on the board that belongs to no province: islands too small to own. */
const NO_PROVINCE = pack(206, 188, 150, 255);

/** What the board shows where nobody rules: the regions' colours on land, the shallows around it. */
export function printBoard(game: Game): Uint32Array {
  const { width: w, height: h, terrain } = game;
  const { cellProvince: cp, provinces } = game.provinces!;
  const out = new Uint32Array(cp.length);
  let shore: number[] = [];
  for (let c = 0; c < cp.length; c++) {
    if (cp[c] >= 0) out[c] = shade(regionColor(provinces[cp[c]].region), 1 + ((cp[c] % 3) - 1) * 0.025, 255);
    else if (isLand(terrain[c])) out[c] = NO_PROVINCE;
    if (cp[c] >= 0) shore.push(c);
  }
  for (const color of SHALLOWS) {
    const next: number[] = [];
    const wet = (c: number) => out[c] || ((out[c] = color), next.push(c));
    for (const c of shore) {
      const x = c % w;
      if (x > 0) wet(c - 1);
      if (x < w - 1) wet(c + 1);
      if (c >= w) wet(c - w);
      if (c < (h - 1) * w) wet(c + w);
    }
    shore = next;
  }
  return out;
}
/** Brightness of owned land per terrain, so terrain stays readable under a faction colour. */
const OWNED_SHADE = [1, 1, 1.15, 0.82, 0.66, 1.3, 0.55, 1.4, 1];
/**
 * Tint of free land. Plains and water stay transparent to show the map underneath. Land outside the map's borders
 * stays transparent too: the map dims it along the real country outlines (`dimLand()`), beyond the grid as well.
 */
// Order: urban warm grey, forest olive, mountain brown, highways a quiet red-brown, rail dark grey, ice.
// Free plains look like water (nothing), but carry an invisible alpha of 1: the shader tells land from sea by it.
const FREE_TINT = [0, pack(0, 0, 0, 1), pack(134, 120, 106, 115), pack(108, 116, 56, 105), pack(132, 98, 62, 125), pack(150, 78, 56, 105), pack(62, 60, 58, 140), pack(246, 244, 236, 150), 0];
/** The whole grid is repainted at least this often, which is what lets expired fallout fade. */
const FULL_REPAINT_TICKS = 100;
/** Irradiated no-man's-land after a nuclear strike. */
const FALLOUT_TINT = pack(150, 215, 40, 150);
/** Free land a missile has burnt: charred, with ash flecks, until somebody takes it. */
const SCORCHED_TINT = pack(52, 40, 34, 175);
const ASH_TINT = pack(96, 84, 74, 175);
/** How long a cell that changed hands keeps glowing in the smooth layer; the glide is never longer than this. */
const GLOW_MS = 600;
/** `born` of a cell that has not flipped: far enough back to count as settled. */
const SETTLED = -1e9;

/**
 * Paints the ownership grid into a canvas with one pixel per cell. MapLibre
 * stretches that canvas over the map's bounding box, so it pans and zooms with the camera.
 */
export class TerritoryPainter {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly pixels: Uint32Array;
  /** The same pixels as bytes (RGBA), for the WebGL texture. */
  readonly bytes: Uint8Array;
  /** Copy every change into `canvas` too. Only the raster fallback needs that; the custom layer reads `bytes`. */
  private mirror = true;
  /** Smooth renderer draws owner outlines itself, so cells carry no border colour. */
  private edges = true;
  private readonly tilesX: number;
  /** Per tile the changed box x0, y0, x1, y1 (inclusive); x1 < 0 = unchanged. */
  private readonly tileBox: Int16Array;
  private readonly dirtyTiles: number[] = [];
  private readonly boxes: Box[] = [];
  private fill = new Uint32Array(0);
  /** Province game only: the printed board under the players' colours. */
  private board: Uint32Array | null = null;
  private border = new Uint32Array(0);
  private dotted = new Uint8Array(0);
  /** Outline colour per owner id as RGBA bytes, 256 owners per row; alpha 0 = darken the fill. Read by the WebGL layer. */
  outline = new Uint8Array(0);
  outlineRows = 1;
  /** Bumped whenever `outline` changes, so the layer uploads it again. */
  outlineVersion = 0;
  /** `warTable` of the running attacks for the WebGL layer, `warSize` owners wide. */
  war: Uint8Array = new Uint8Array(1);
  warSize = 1;
  warVersion = 0;
  private warKey = '';
  /** An attack of or on the player is running: its front line shimmers. */
  private lit = false;
  /** The player's faction id, -1 = none yet. */
  private me = -1;
  private stamp = 0;
  private boardVision: Vision = 'normal';
  /** Faction marked as a MIRV's target, 0 = none. */
  aim = 0;
  private aimChanged = false;
  private animatedAt = 0;
  /** The palette or renderer changed: the next paint recolours every cell. */
  private repaintAll = true;
  private paintedTick = 0;
  /** Tick of the last repaint of the whole grid. */
  private fullAt = -Infinity;
  /** The owners as shown on screen; lags `game.owner` by the cells still queued in `pending`. */
  private shown = new Uint16Array(0);
  private pending = new Int32Array(1024);
  private pendingLen = 0;
  private pendingAt = 0;
  /** Cells waiting in `pending`, so a cell that changes again before it shows is queued once. */
  private queued = new Uint8Array(0);
  /** Real milliseconds per game tick (speed included): a tick's flips are spread over this long. */
  tickMs = 100;
  /** Cells to show per millisecond until the queue is empty, and the fraction carried between frames. */
  private rate = 0;
  private carry = 0;
  private revealedAt = 0;
  /** Per cell, for the gliding front: the pixel and owner shown before its last flip, and when that was (`clock` ms). */
  private readonly prevPixelData: Uint32Array;
  /** The previous pixels as bytes (RGBA), for the WebGL texture. */
  readonly prevBytes: Uint8Array;
  private readonly prevOwnerData: Uint16Array;
  private readonly bornData: Float32Array;
  private readonly created = performance.now();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private flippedAt = SETTLED;
  /** True from a reveal until one frame after its glow has run out. */
  private glowing = false;

  constructor(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(width, height);
    this.pixels = new Uint32Array(this.image.data.buffer);
    this.bytes = new Uint8Array(this.image.data.buffer);
    this.prevPixelData = new Uint32Array(width * height);
    this.prevBytes = new Uint8Array(this.prevPixelData.buffer);
    this.prevOwnerData = new Uint16Array(width * height);
    this.bornData = new Float32Array(width * height).fill(SETTLED);
    this.tilesX = ((width - 1) >> TILE_BITS) + 1;
    this.tileBox = new Int16Array(this.tilesX * (((height - 1) >> TILE_BITS) + 1) * 4).fill(-1);
  }

  /** The owners as shown on screen (what the pixels were painted from). */
  get owners(): Uint16Array {
    return this.shown;
  }

  get prevOwners(): Uint16Array {
    return this.prevOwnerData;
  }

  get born(): Float32Array {
    return this.bornData;
  }

  /** Milliseconds since the painter was created: the time base of `born`. */
  get clock(): number {
    return performance.now() - this.created;
  }

  /** How long a flipped cell takes to glide in; 0 = flip at once (reduced motion). */
  get glideMs(): number {
    return this.calm.matches ? 0 : Math.min(600, Math.max(60, 2.5 * this.tickMs));
  }

  get glowMs(): number {
    return this.calm.matches ? 0 : GLOW_MS;
  }

  /** Switches between the raster fallback (canvas mirror, border colours in cells) and the smooth WebGL layer. */
  useCanvas(on: boolean): void {
    this.mirror = on;
    this.edges = on;
    this.fullAt = -Infinity; // next paint repaints everything with the right style
    this.repaintAll = true;
    if (on) this.ctx.putImageData(this.image, 0, 0);
  }

  /** Boxes changed since the last call (cell units), or null. The returned list and its boxes are reused. */
  takeDirty(): readonly Box[] | null {
    const { dirtyTiles, tileBox, boxes, tilesX } = this;
    if (dirtyTiles.length === 0) return null;
    dirtyTiles.sort((a, b) => a - b);
    let n = 0;
    let last = -2;
    for (const t of dirtyTiles) {
      const i = t * 4;
      const x0 = tileBox[i], y0 = tileBox[i + 1], x1 = tileBox[i + 2], y1 = tileBox[i + 3];
      tileBox[i + 2] = -1;
      // Neighbours in a row become one box: fewer uploads for a long front.
      if (t === last + 1 && t % tilesX) {
        const box = boxes[n - 1];
        const bottom = Math.max(box.y + box.h, y1 + 1);
        box.y = Math.min(box.y, y0);
        box.h = bottom - box.y;
        box.w = x1 + 1 - box.x;
      } else {
        const box = (boxes[n++] ??= { x: 0, y: 0, w: 0, h: 0 });
        box.x = x0;
        box.y = y0;
        box.w = x1 - x0 + 1;
        box.h = y1 - y0 + 1;
      }
      last = t;
    }
    dirtyTiles.length = 0;
    boxes.length = n;
    return boxes;
  }

  /** Records a changed box of cells (inclusive). */
  private mark(x0: number, y0: number, x1: number, y1: number): void {
    const box = this.tileBox;
    for (let ty = y0 >> TILE_BITS; ty <= y1 >> TILE_BITS; ty++) {
      for (let tx = x0 >> TILE_BITS; tx <= x1 >> TILE_BITS; tx++) {
        const t = ty * this.tilesX + tx;
        const i = t * 4;
        const left = Math.max(x0, tx << TILE_BITS), top = Math.max(y0, ty << TILE_BITS);
        const right = Math.min(x1, ((tx + 1) << TILE_BITS) - 1), bottom = Math.min(y1, ((ty + 1) << TILE_BITS) - 1);
        if (box[i + 2] < 0) {
          this.dirtyTiles.push(t);
          box[i] = left;
          box[i + 1] = top;
          box[i + 2] = right;
          box[i + 3] = bottom;
        } else {
          if (left < box[i]) box[i] = left;
          if (top < box[i + 1]) box[i + 1] = top;
          if (right > box[i + 2]) box[i + 2] = right;
          if (bottom > box[i + 3]) box[i + 3] = bottom;
        }
      }
    }
  }

  /** Copies the changed boxes into the canvas when mirroring; otherwise they wait for the layer. */
  private flush(): void {
    if (!this.mirror) return;
    for (const b of this.takeDirty() ?? []) this.ctx.putImageData(this.image, 0, 0, b.x, b.y, b.w, b.h);
  }

  /** The player's id while a colour vision mode is on, else 0: the layer marks that land's border and fronts. */
  get own(): number {
    return vision() === 'normal' ? 0 : Math.max(0, this.me);
  }

  private buildPalette(factions: Faction[]): void {
    this.fill = new Uint32Array(factions.length * TERRAIN_COUNT);
    this.border = new Uint32Array(factions.length);
    this.dotted = new Uint8Array(factions.length);
    this.outlineRows = Math.ceil(factions.length / 256);
    this.outline = new Uint8Array(this.outlineRows * 256 * 4);
    this.outlineVersion++;
    for (const f of factions) {
      const rgb = factionColor(f);
      const plain = vision() === 'normal';
      const mine = f.id === this.own;
      if (mine && !plain) this.outline.set([255, 255, 255, 255], f.id * 4);
      if (plain && f.nation) {
        const [r, g, b] = hex(f.nation.secondary);
        this.outline.set([r, g, b, 255], f.id * 4);
      }
      for (let t = 0; t < TERRAIN_COUNT; t++) this.fill[f.id * TERRAIN_COUNT + t] = this.board ? shade(mix(rgb, PARCHMENT, 0.2), 1, 255) : shade(rgb, OWNED_SHADE[t], 205);
      // Players: border in their second colour. AI nations: solid dark border. Tribes: dotted border.
      this.border[f.id] = !plain ? pack(...borderColor(f), 255) : f.nation ? pack(...hex(f.nation.secondary), 255) : f.type === 'HUMAN_NATION' ? pack(255, 255, 255, 255) : shade(rgb, 0.4, 255);
      this.dotted[f.id] = f.type === 'AI_TRIBE' && (plain || !mine) ? 1 : 0;
    }
  }

  /**
   * Brings the canvas up to date with the game. Only the box in which cells
   * changed hands is repainted; the whole grid when a faction is new, and
   * every ten seconds so that expired fallout fades. Cells still waiting to
   * show stay queued either way. Returns false if there was nothing to do.
   */
  paint(game: Game): boolean {
    const { owner, width: w, height: h, factions, tick } = game;
    const box = game.takeChanges();
    let full = tick - this.fullAt >= FULL_REPAINT_TICKS;
    const stamp = assignColors(factions, this.me);
    if (this.border.length !== factions.length || this.shown.length !== owner.length || stamp !== this.stamp) {
      this.stamp = stamp;
      // Only the first paint (or a new grid) takes the owners over as they are.
      if (this.shown.length !== owner.length) {
        this.shown = owner.slice();
        this.queued = new Uint8Array(owner.length);
        this.pendingLen = 0;
        this.pendingAt = 0;
      }
      if (game.provinces && (!this.board || this.boardVision !== vision())) {
        this.boardVision = vision();
        this.board = printBoard(game);
      }
      this.buildPalette(factions);
      this.repaintAll = full = true;
    }
    if (!full && !box) return false;
    if (full) this.fullAt = tick;
    if (box) this.queue(game, box);
    // Owned land changes only with its owner, which `reveal` paints. What else changes (ash, fallout) lies on free
    // land: under a blast at once, and fallout running out with the full repaint.
    if (this.repaintAll) {
      this.repaintAll = false;
      this.drawRect(game, 0, 0, w - 1, h - 1);
    } else if (full) this.drawFree(game, 0, 0, w - 1, h - 1);
    else {
      for (const e of game.events) {
        if (e.tick < this.paintedTick || (e.type !== 'explosion' && e.type !== 'nuke')) continue;
        const x = e.cell % w, y = (e.cell - x) / w, r = Math.ceil(e.radius);
        this.drawFree(game, Math.max(0, x - r), Math.max(0, y - r), Math.min(w - 1, x + r), Math.min(h - 1, y + r));
      }
    }
    this.paintedTick = tick;
    this.flush();
    return true;
  }

  /** Takes over the running attacks and the player's id; true if the front lines look different now. Once per tick. */
  setFronts(game: Game, me: number): boolean {
    this.me = me;
    const n = game.factions.length;
    let key = `${n}:${me}`;
    for (const a of game.attacks) key += `,${a.attacker}>${a.target}`;
    if (key === this.warKey) return false;
    this.warKey = key;
    this.warSize = n;
    this.war = warTable(n, game.attacks, me);
    this.lit = game.attacks.some((a) => a.attacker === me || a.target === me);
    this.warVersion++;
    return true;
  }

  /** Marks a faction's whole land (0 = none); takes effect with the next `advance`. */
  setAim(id: number): void {
    if (id === this.aim) return;
    this.aim = id;
    this.aimChanged = true;
  }

  /** Puts the cells of the box that differ from what is shown into the queue. */
  private queue(game: Game, box: NonNullable<ReturnType<Game['takeChanges']>>): void {
    const { owner, width: w } = game;
    // What is still queued stays queued: it is spread over the next tick together with the new cells,
    // so the backlog never lags more than about one tick.
    const { shown, queued } = this;
    if (this.pendingAt > 0) {
      this.pending.copyWithin(0, this.pendingAt, this.pendingLen);
      this.pendingLen -= this.pendingAt;
      this.pendingAt = 0;
    }
    const first = this.pendingLen;
    // Most of the box is unchanged: compare two cells at a time and look closer only where a word differs.
    const words = owner.length >> 1;
    const now32 = new Uint32Array(owner.buffer, owner.byteOffset, words);
    const was32 = new Uint32Array(shown.buffer, shown.byteOffset, words);
    for (let y = box[1]; y <= box[3]; y++) {
      for (let i = y * w + box[0], end = y * w + box[2]; i <= end; i++) {
        if (!(i & 1)) while (i < end && now32[i >> 1] === was32[i >> 1]) i += 2;
        if (i > end || shown[i] === owner[i] || queued[i]) continue;
        if (this.pendingLen === this.pending.length) {
          const bigger = new Int32Array(Math.max(1024, this.pending.length * 2));
          bigger.set(this.pending);
          this.pending = bigger;
        }
        queued[i] = 1;
        this.pending[this.pendingLen++] = i;
      }
    }
    // Shuffled, so the front creeps forward everywhere at once instead of a wipe running down the box each tick.
    const p = this.pending;
    if (game.provinces && this.pendingLen > first) {
      // A province changes hands whole: its new colour runs outwards from the piece, like ink into paper.
      const { cellProvince, provinces } = game.provinces;
      const reach = (c: number) => {
        const from = provinces[cellProvince[c]].label;
        return ((c % w) - (from % w)) ** 2 + (Math.floor(c / w) - Math.floor(from / w)) ** 2;
      };
      p.subarray(first, this.pendingLen).sort((a, b) => reach(a) - reach(b));
    } else for (let k = this.pendingLen - 1; k > first; k--) {
      const j = first + Math.floor(Math.random() * (k - first + 1));
      const t = p[k];
      p[k] = p[j];
      p[j] = t;
    }
    // On the board a wave outlives the tick: what is still running never slows down for the next one.
    this.rate = game.provinces ? Math.max(first > 0 ? this.rate : 0, this.pendingLen / Math.max(INK_MS, this.tickMs)) : this.pendingLen / this.tickMs;
    this.revealedAt = performance.now();
    this.carry = 0;
  }

  /**
   * Called every frame: shows the share of the queue that is due. True if the map needs a new frame: pixels changed,
   * or (smooth layer only) cells are still gliding or glowing.
   */
  advance(game: Game): boolean {
    let changed = false;
    if (this.pendingAt < this.pendingLen) {
      const now = performance.now();
      this.carry += (now - this.revealedAt) * this.rate;
      this.revealedAt = now;
      const count = Math.min(this.pendingLen - this.pendingAt, Math.floor(this.carry));
      if (count > 0) {
        this.carry -= count;
        this.reveal(game, count);
        changed = true;
      }
    }
    if (this.mirror) return changed;
    if (this.aimChanged) changed = true;
    this.aimChanged = false;
    // Shimmering front lines and the target's hatching need no more than 30 pictures a second.
    if ((this.lit || this.aim) && !this.calm.matches && this.clock - this.animatedAt >= 33) {
      this.animatedAt = this.clock;
      changed = true;
    }
    if (!this.glowing) return changed;
    // One frame past the end, so the last one drawn is the settled picture.
    this.glowing = this.clock - this.flippedAt < this.glowMs;
    return true;
  }

  private reveal(game: Game, count: number): void {
    if (count <= 0) return;
    const { owner, width: w, height: h } = game;
    const end = Math.min(this.pendingLen, this.pendingAt + count);
    const now = this.clock;
    this.flippedAt = now;
    this.glowing = this.glowMs > 0;
    for (let k = this.pendingAt; k < end; k++) {
      const i = this.pending[k];
      // Remember what is on screen now, before the loop below paints over it.
      if (this.shown[i] !== owner[i]) {
        this.prevPixelData[i] = this.pixels[i];
        this.prevOwnerData[i] = this.shown[i];
        this.bornData[i] = now;
      }
      this.shown[i] = owner[i];
      this.queued[i] = 0;
    }
    // Repaint each cell with its four neighbours (their borders).
    for (let k = this.pendingAt; k < end; k++) {
      const i = this.pending[k];
      const x = i % w, y = (i - x) / w;
      this.drawCell(game, i, x, y);
      if (x > 0) this.drawCell(game, i - 1, x - 1, y);
      if (x < w - 1) this.drawCell(game, i + 1, x + 1, y);
      if (y > 0) this.drawCell(game, i - w, x, y - 1);
      if (y < h - 1) this.drawCell(game, i + w, x, y + 1);
      this.mark(Math.max(0, x - 1), Math.max(0, y - 1), Math.min(w - 1, x + 1), Math.min(h - 1, y + 1));
    }
    this.pendingAt = end;
    this.flush();
  }

  private drawCell(game: Game, i: number, x: number, y: number): void {
    const { terrain, width: w, fallout, scorched, tick } = game;
    const owner = this.shown;
    const o = owner[i];
    if (o === 0) this.pixels[i] = this.board ? this.board[i] : fallout[i] > tick ? FALLOUT_TINT : scorched[i] ? ((x * 7 + y * 13) % 5 === 0 ? ASH_TINT : SCORCHED_TINT) : FREE_TINT[terrain[i]];
    else {
      const edge = (x > 0 && owner[i - 1] !== o) || (x < w - 1 && owner[i + 1] !== o) || (i >= w && owner[i - w] !== o) || (i < owner.length - w && owner[i + w] !== o);
      this.pixels[i] = this.edges && edge && !(this.dotted[o] && (x + y) & 1) ? this.border[o] : this.fill[o * TERRAIN_COUNT + terrain[i]];
    }
  }

  private drawRect(game: Game, x0: number, y0: number, x1: number, y1: number): void {
    const w = game.width;
    for (let y = y0; y <= y1; y++) for (let x = x0, i = y * w + x0; x <= x1; x++, i++) this.drawCell(game, i, x, y);
    this.mark(x0, y0, x1, y1);
  }

  /** Recolours the unowned cells of a box, and passes on only those that really changed. */
  private drawFree(game: Game, x0: number, y0: number, x1: number, y1: number): void {
    const { width: w } = game;
    const { shown, pixels } = this;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
        if (shown[i] !== 0) continue;
        const before = pixels[i];
        this.drawCell(game, i, x, y);
        if (pixels[i] !== before) this.mark(x, y, x, y);
      }
    }
  }
}
