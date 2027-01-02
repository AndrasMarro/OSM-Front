import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Game } from '../core/game';
import type { Province } from '../core/provinces';
import type { GridProjection } from '../core/maps/projection';
import { tn } from '../i18n';
import { stillness } from './overlay';
import { sizeOf } from './labels';
import { pieceFor, pieceSprite } from './pieces';
import { factionColor, regionColor, type RGB } from './territory';
import { vision, type Vision } from './vision';
import { islandTies } from './ties';

/** What the mode layer needs to know about the player's state. */
export interface ModeView {
  me: number;
  /** Provinces mode: the selected province, or -1. */
  province: number;
  /** Provinces mode: the province under the pointer, or -1. */
  hoverProvince: number;
  /** Provinces an attack from the selected one can reach; those a move can go to. */
  attack?: readonly number[];
  move?: readonly number[];
  /** A province marked for a second click, or -1. */
  target?: number;
  /** A region to outline, or -1. */
  hoverRegion?: number;
  /** A note above a province: what an attack there would be. */
  tag?: { province: number; text: string };
  /** Troops being dragged: from a province (or a point on the screen) to the pointer, or to the province they would go to. */
  drag?: { from: number | Point; at: Point; to: number; strike: boolean; amount: number; text: string };
}
interface Point {
  x: number;
  y: number;
}

/** A region's colour, strong enough to be told apart under its owners' colours. */
export function regionInk(region: number): RGB {
  const c = regionColor(region);
  const grey = (c[0] + c[1] + c[2]) / 3;
  const deep = (v: number) => Math.round(Math.max(0, Math.min(255, (grey + (v - grey) * 2.6) * 0.8)));
  return [deep(c[0]), deep(c[1]), deep(c[2])];
}

// --- province geometry, built once per game ---------------------------------------------

/** Kinds of line on the board: between provinces of one region, between regions, and the coast (or the board's edge). */
const MINOR = 1;
const MAJOR = 2;
const COAST = 3;

interface Geometry {
  /** Cells of all provinces together. */
  landCells: number;
  /** Province per cell as drawn (ponds belong to the land around them). */
  cells: Int32Array;
  /** Lines by kind (index 0 unused), in grid space. */
  lines: Path2D[];
  /** Dashed lines from islands to their province, as cell pairs. */
  ties: [number, number][];
  /** Outlines and areas of single provinces, built on demand. */
  outlines: Map<number, Path2D>;
  areas: Map<number, Path2D>;
  /** Per Großregion: its area (for clipping), its outline, and the cell its name stands on. */
  regions: { area: Path2D; edge: Path2D; label: number }[];
  /** Provinces from north to south, so that nearer pieces cover those behind them. */
  order: Province[];
  /** What each province showed last and when that changed: a piece drops onto its province. */
  troops: Int32Array;
  owner: Int32Array;
  changed: Float64Array;
  /** The piece shown now and the one before it: a new one (or a new owner's) fades in over the old. */
  sprite: (HTMLCanvasElement | null)[];
  old: (HTMLCanvasElement | null)[];
  swapped: Float64Array;
  /** Where the tip of the dragged arrow is on its way to the pointer or the province it snapped to. */
  tip: Point | null;
}
const geometries = new WeakMap<Game, Geometry>();

/** From a grid corner to the middle of its line up, right, down and left. */
const ARMS = [[0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]];
/**
 * Adds the lines meeting at a grid corner; `kinds` says what runs up, right, down and left (0 = nothing). Two of one
 * kind are joined by a curve from middle to middle: the grid's stairs become slopes, the shape the territory layer
 * gives its edges too.
 */
function addCorner(lines: Path2D[], x: number, y: number, kinds: readonly number[]): void {
  const on = [0, 1, 2, 3].filter((i) => kinds[i]);
  if (on.length === 2 && kinds[on[0]] === kinds[on[1]]) {
    const [a, b] = on;
    const path = lines[kinds[a]];
    path.moveTo(x + ARMS[a][0], y + ARMS[a][1]);
    if (b - a === 2) path.lineTo(x + ARMS[b][0], y + ARMS[b][1]);
    else path.quadraticCurveTo(x, y, x + ARMS[b][0], y + ARMS[b][1]);
    return;
  }
  for (const i of on) {
    lines[kinds[i]].moveTo(x + ARMS[i][0], y + ARMS[i][1]);
    lines[kinds[i]].lineTo(x, y);
  }
}

/** Lakes up to this many cells get no shoreline of their own: at board scale they are only scribbles. */
const POND = 14;
/** The cells' provinces with every pond counted to the province around it. */
function withoutPonds(game: Game): Int32Array {
  const cp = game.provinces!.cellProvince.slice();
  const seen = new Uint8Array(cp.length);
  for (let start = 0; start < cp.length; start++) {
    if (cp[start] >= 0 || seen[start]) continue;
    const pond = [start];
    seen[start] = 1;
    let shore = -1;
    for (let i = 0; i < pond.length; i++) game.eachNeighbor(pond[i], (n) => (cp[n] >= 0 ? (shore = cp[n]) : seen[n] || ((seen[n] = 1), pond.push(n))));
    if (pond.length <= POND && shore >= 0) for (const c of pond) cp[c] = shore;
  }
  return cp;
}

/** Reads the province of a cell, -1 outside the grid. */
const provinceAt = (game: Game, cp: Int32Array) => {
  const { width: w, height: h } = game;
  return (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : cp[y * w + x]);
};

/** The board's lines and areas, built once per game. */
export function geometryOf(game: Game): Geometry {
  let geo = geometries.get(game);
  if (!geo) geometries.set(game, (geo = buildGeometry(game)));
  return geo;
}

function buildGeometry(game: Game): Geometry {
  const { provinces } = game.provinces!;
  const cells = withoutPonds(game);
  const at = provinceAt(game, cells);
  const lines = [0, MINOR, MAJOR, COAST].map(() => new Path2D());
  const kind = (a: number, b: number) => (a === b ? 0 : a < 0 || b < 0 ? COAST : provinces[a].region === provinces[b].region ? MINOR : MAJOR);
  for (let y = 0; y <= game.height; y++) {
    for (let x = 0; x <= game.width; x++) {
      const nw = at(x - 1, y - 1), ne = at(x, y - 1), sw = at(x - 1, y), se = at(x, y);
      if (nw === ne && nw === sw && nw === se) continue;
      addCorner(lines, x, y, [kind(nw, ne), kind(ne, se), kind(sw, se), kind(nw, sw)]);
    }
  }
  return {
    landCells: provinces.reduce((n, p) => n + p.cells.length, 0),
    cells,
    lines,
    regions: buildRegions(game, cells),
    areas: new Map(),
    ties: islandTies(game),
    outlines: new Map(),
    order: [...provinces].sort((a, b) => a.label - b.label),
    troops: Int32Array.from(provinces, (p) => p.troops),
    owner: Int32Array.from(provinces, (p) => p.owner),
    changed: new Float64Array(provinces.length).fill(-Infinity),
    sprite: provinces.map(() => null),
    old: provinces.map(() => null),
    swapped: new Float64Array(provinces.length).fill(-Infinity),
    tip: null,
  };
}

/** Areas, outlines and name places of the Großregionen; one pass over the grid, once per game. */
function buildRegions(game: Game, cells: Int32Array): Geometry['regions'] {
  const { provinces, regions } = game.provinces!;
  const { width: w, height: h } = game;
  const at = provinceAt(game, cells);
  const of = (x: number, y: number) => {
    const p = at(x, y);
    return p < 0 ? -1 : provinces[p].region;
  };
  const out = regions.map(() => ({ area: new Path2D(), edge: new Path2D(), label: 0 }));
  const sum = regions.map(() => [0, 0, 0]);
  for (let y = 0; y <= h; y++) {
    let start = 0;
    let run = -1;
    for (let x = 0; x <= w; x++) {
      const r = of(x, y);
      if (r !== run) {
        if (run >= 0) out[run].area.rect(start, y, x - start, 1);
        start = x;
        run = r;
      }
      if (r >= 0) {
        sum[r][0] += x;
        sum[r][1] += y;
        sum[r][2]++;
      }
      const nw = of(x - 1, y - 1), ne = of(x, y - 1), sw = of(x - 1, y);
      if (nw === ne && nw === sw && nw === r) continue;
      for (const id of new Set([nw, ne, sw, r])) {
        if (id < 0) continue;
        const a = nw === id, b = ne === id, c = sw === id, d = r === id;
        addCorner([out[id].edge, out[id].edge], x, y, [+(a !== b), +(b !== d), +(c !== d), +(a !== c)]);
      }
    }
  }
  // The name stands where it is farthest from the pieces, but not far from the region's middle.
  regions.forEach((region, r) => {
    const mx = sum[r][0] / sum[r][2], my = sum[r][1] / sum[r][2];
    let best = -Infinity;
    for (const id of region.provinces) {
      const list = provinces[id].cells;
      for (let i = 0; i < list.length; i += 3) {
        const x = list[i] % w, y = Math.floor(list[i] / w);
        let room = Infinity;
        for (const other of region.provinces) room = Math.min(room, Math.hypot(x - (provinces[other].label % w), y - Math.floor(provinces[other].label / w)));
        // Inland: a name on a rock in the sea would seem to belong to nothing.
        const inland = of(x - 2, y) === r && of(x + 2, y) === r && of(x, y - 2) === r && of(x, y + 2) === r;
        const score = room - 0.7 * Math.hypot(x - mx, y - my) - (inland ? 0 : w);
        if (score > best) {
          best = score;
          out[r].label = list[i];
        }
      }
    }
  });
  return out;
}

function areaOf(game: Game, geo: Geometry, p: Province): Path2D {
  let path = geo.areas.get(p.id);
  if (path) return path;
  path = new Path2D();
  for (const c of p.cells) path.rect(c % game.width, Math.floor(c / game.width), 1, 1);
  geo.areas.set(p.id, path);
  return path;
}

function outlineOf(game: Game, geo: Geometry, p: Province): Path2D {
  let path = geo.outlines.get(p.id);
  if (path) return path;
  path = new Path2D();
  const at = provinceAt(game, geo.cells);
  const w = game.width;
  const seen = new Set<number>();
  for (const c of p.cells) {
    const cx = c % w;
    const cy = (c - cx) / w;
    for (const [x, y] of [[cx, cy], [cx + 1, cy], [cx, cy + 1], [cx + 1, cy + 1]]) {
      const key = y * (w + 1) + x;
      if (seen.has(key)) continue;
      seen.add(key);
      const nw = at(x - 1, y - 1) === p.id, ne = at(x, y - 1) === p.id, sw = at(x - 1, y) === p.id, se = at(x, y) === p.id;
      addCorner([path, path], x, y, [+(nw !== ne), +(ne !== se), +(sw !== se), +(nw !== sw)]);
    }
  }
  geo.outlines.set(p.id, path);
  return path;
}

// --- the board's print: everything static, rendered once and then only copied ----------------

/** The print reaches this many CSS px beyond the viewport on every side, so that a pan renders it only now and then. */
const MARGIN = 256;
/** Where the board was on screen when the print was rendered. */
const print = { canvas: null as HTMLCanvasElement | null, geo: null as Geometry | null, vision: 'normal' as Vision, dpr: 0, x: 0, y: 0, kx: 1, ky: 1 };
let lastKx = 0;

/** Stroking the whole board's lines in every frame was slow: they are copied from a canvas of their own. */
function drawPrint(ctx: CanvasRenderingContext2D, game: Game, geo: Geometry, at: { x: number; y: number }, far: { x: number; y: number }, w: number, h: number): void {
  const kx = (far.x - at.x) / game.width;
  const ky = (far.y - at.y) / game.height;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round((w + 2 * MARGIN) * dpr);
  const height = Math.round((h + 2 * MARGIN) * dpr);
  const canvas = (print.canvas ??= document.createElement('canvas'));
  const still = Math.abs(kx / lastKx - 1) < 1e-6;
  lastKx = kx;

  let rx = kx / print.kx;
  let ry = ky / print.ky;
  let scaled = Math.abs(rx - 1) > 1e-4;
  let left = at.x - (print.x + MARGIN) * rx;
  let top = at.y - (print.y + MARGIN) * ry;
  if (
    print.geo !== geo || print.vision !== vision() || print.dpr !== dpr || canvas.width !== width || canvas.height !== height ||
    (scaled && (still || rx < 0.75 || rx > 1.35)) ||
    // Part of the board in view is not covered (the pad is for the width of the lines).
    left > Math.max(0, at.x - 4) || top > Math.max(0, at.y - 4) ||
    left + (width / dpr) * rx < Math.min(w, far.x + 4) || top + (height / dpr) * ry < Math.min(h, far.y + 4)
  ) {
    Object.assign(print, { geo, vision: vision(), dpr, x: at.x, y: at.y, kx, ky });
    renderPrint(canvas, width, height, game, geo, at, kx, ky, dpr);
    rx = ry = 1;
    scaled = false;
    left = top = -MARGIN;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // At the rendered scale on whole device pixels, so that the lines stay sharp.
  if (!scaled) ctx.drawImage(canvas, Math.round(left * dpr), Math.round(top * dpr));
  else ctx.drawImage(canvas, left * dpr, top * dpr, width * rx, height * ry);
  ctx.restore();
}

function renderPrint(canvas: HTMLCanvasElement, width: number, height: number, game: Game, geo: Geometry, at: { x: number; y: number }, kx: number, ky: number, dpr: number): void {
  // Setting the size also empties the canvas and resets its context.
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, MARGIN * dpr, MARGIN * dpr);
  ctx.translate(at.x, at.y);
  ctx.scale(kx, ky);
  inkBoard(ctx, game, geo, kx);
}

/**
 * The board's bands and lines, drawn in grid space; `kx` is the size of a cell in CSS px. The running game and the
 * setup's preview (preview.ts) share it.
 */
export function inkBoard(ctx: CanvasRenderingContext2D, game: Game, geo: Geometry, kx: number): void {
  ctx.lineJoin = 'round';
  const ink = (path: Path2D, px: number, alpha: number) => {
    ctx.lineWidth = px / kx;
    ctx.strokeStyle = `rgb(${INK} / ${alpha}%)`;
    ctx.stroke(path);
  };
  // Each Großregion's colour as a band along the inner side of its borders: the outline, clipped to its own area.
  const band = Math.max(5, Math.min(11, kx * 1.2));
  geo.regions.forEach((r, i) => {
    ctx.save();
    ctx.clip(r.area);
    ctx.lineWidth = (2 * band) / kx;
    ctx.strokeStyle = `rgb(${regionInk(i).join(' ')})`;
    ctx.stroke(r.edge);
    ctx.restore();
  });
  ink(geo.lines[MINOR], Math.max(0.7, Math.min(1.3, kx * 0.1)), 50);
  ink(geo.lines[COAST], Math.max(1, Math.min(2, kx * 0.14)), 75);
  ink(geo.lines[MAJOR], Math.max(2.4, Math.min(4.5, kx * 0.32)), 95);

  const w = game.width;
  const dashed = (pairs: [number, number][], dash: number[], px: number) => {
    ctx.setLineDash(dash.map((d) => d / kx));
    ctx.lineWidth = px / kx;
    ctx.strokeStyle = `rgb(${INK} / 45%)`;
    ctx.beginPath();
    for (const pair of pairs) {
      pair.forEach((c, i) => ctx[i ? 'lineTo' : 'moveTo']((c % w) + 0.5, Math.floor(c / w) + 0.5));
    }
    ctx.stroke();
  };
  // Islands to their province: finer than the sea links, as they say "belongs to", not "one can strike here".
  dashed(geo.ties, [2, 4], 1.2);
  // Sea links: faint dashed lines between the label cells.
  const { provinces } = game.provinces!;
  dashed(provinces.flatMap((p) => p.sea.filter((n) => n > p.id).map((n): [number, number] => [p.label, provinces[n].label])), [5, 5], 1.5);
  ctx.setLineDash([]);
}

/** Widths of the troop numbers at 100 px: measuring each piece's text in every frame was slow. */
const widths = new Map<string, number>();
function widthOf(ctx: CanvasRenderingContext2D, text: string, px: number): number {
  let width = widths.get(text);
  if (width === undefined) {
    ctx.font = '700 100px Barlow, sans-serif';
    width = ctx.measureText(text).width;
    // A fallback font's width is not kept.
    if (document.fonts.check(ctx.font)) widths.set(text, width);
  }
  return (width * px) / 100;
}

// --- flashes: battle results at a province's badge ----------------------------------------

interface Flash {
  cell: number;
  text: string;
  color: string;
  start: number;
}
const FLASH_MS = 1600;
const flashes: Flash[] = [];
/** A ring and a rising text at `cell`. */
export function addFlash(cell: number, text: string, color: string): void {
  if (flashes.length >= 24) flashes.shift();
  flashes.push({ cell, text, color, start: performance.now() });
}
export function clearFlashes(): void {
  flashes.length = 0;
}

/** From this typical province width on (CSS px) the provinces are named instead of the Großregionen. */
const CLOSE_PX = 100;

/** "Name +bonus" on every region; a name that would run into one already set stays away. */
function drawRegionNames(ctx: CanvasRenderingContext2D, game: Game, geo: Geometry, ofCell: (cell: number) => { x: number; y: number }, visible: (p: { x: number; y: number }, m?: number) => boolean, width: number): void {
  const px = width < 600 ? 13 : 17;
  ctx.font = `700 ${px}px 'Barlow Condensed', sans-serif`;
  const taken: [number, number, number][] = [];
  for (const region of game.provinces!.regions) {
    const at = ofCell(geo.regions[region.id].label);
    if (!visible(at, 60)) continue;
    const text = `${tn(region.name)} +${region.bonus}`;
    const half = ctx.measureText(text).width / 2 + 6;
    if (taken.some(([x, y, other]) => Math.abs(x - at.x) < half + other && Math.abs(y - at.y) < px + 8)) continue;
    taken.push([at.x, at.y, half]);
    ctx.beginPath();
    ctx.roundRect(at.x - half, at.y - px * 0.72, half * 2, px * 1.44, 3);
    ctx.fillStyle = 'rgb(251 243 223 / 90%)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(${regionInk(region.id).join(' ')})`;
    ctx.stroke();
    ctx.fillStyle = `rgb(${INK})`;
    ctx.fillText(text, at.x, at.y + 1);
  }
}

/** Unclaimed provinces are held by plain wooden pieces. */
export const NEUTRAL_COLOR = [214, 192, 152];
const INK = '42 26 15';
/** How long a piece takes to drop onto its province. */
const DROP_MS = 260;
/** How long one piece takes to turn into another. */
const SWAP_MS = 380;

/** Crown outline in a box of -1..1; the zigzag top gives three points. */
const CROWN = new Path2D('M -1 0.7 L -1.1 -0.6 L -0.5 -0.1 L 0 -0.9 L 0.5 -0.1 L 1.1 -0.6 L 1 0.7 Z');

/**
 * Draws what the game modes add on the map: crowns on capitals (capitals mode) and province borders, links,
 * the pieces, the selection and battle flashes (provinces mode).
 */
/** A curved arrow that swells towards its head, with a dark rim so that it reads on every colour. */
function drawArrow(ctx: CanvasRenderingContext2D, a: Point, b: Point, color: string): void {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 12) return;
  // The bow always rises: the middle of the curve lies above the straight line.
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - Math.min(70, length * 0.25) };
  const end = Math.hypot(b.x - mid.x, b.y - mid.y) || 1;
  const [dx, dy] = [(b.x - mid.x) / end, (b.y - mid.y) / end];
  const head = Math.min(22, length * 0.4);
  const neck = { x: b.x - dx * head, y: b.y - dy * head };
  const wide = head * 0.27;
  ctx.beginPath();
  ctx.moveTo(a.x - dy * 1.5, a.y + dx * 1.5);
  ctx.quadraticCurveTo(mid.x - dy * 2, mid.y + dx * 2, neck.x - dy * wide, neck.y + dx * wide);
  ctx.lineTo(neck.x - dy * head * 0.62, neck.y + dx * head * 0.62);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(neck.x + dy * head * 0.62, neck.y - dx * head * 0.62);
  ctx.lineTo(neck.x + dy * wide, neck.y - dx * wide);
  ctx.quadraticCurveTo(mid.x + dy * 2, mid.y - dx * 2, a.x + dy * 1.5, a.y - dx * 1.5);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = `rgb(${INK})`;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawModes(ctx: CanvasRenderingContext2D, map: MapLibreMap, game: Game, proj: GridProjection, view: ModeView, now: number): void {
  const mode = game.rules.mode;
  if (mode !== 'capitals' && !game.provinces) return;
  const w = game.width;
  const { w: clientWidth, h: clientHeight } = sizeOf(ctx.canvas);
  const corner = map.project(proj.lngLat(0, 0));
  const far = map.project(proj.lngLat(w, game.height));
  const kx = (far.x - corner.x) / w;
  const ky = (far.y - corner.y) / game.height;
  const ofCell = (cell: number) => ({ x: corner.x + ((cell % w) + 0.5) * kx, y: corner.y + (Math.floor(cell / w) + 0.5) * ky });
  const visible = (p: { x: number; y: number }, m = 30) => p.x > -m && p.y > -m && p.x < clientWidth + m && p.y < clientHeight + m;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  if (mode === 'capitals') {
    for (const f of game.factions) {
      if (!f.alive || f.capital < 0) continue;
      const p = ofCell(f.capital);
      if (!visible(p)) continue;
      const mine = f.id === view.me;
      const size = Math.max(7, Math.min(15, kx * 3)) * (mine ? 1.25 : 1);
      // The name label sits on the capital: the crown floats above it, a dot marks the exact cell.
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = mine ? 'rgb(255 212 94)' : 'rgb(255 255 255)';
      ctx.fill();
      // Near the name label (small nations) the crown goes above the name, not on it (same size formula as labels.ts).
      const lx = corner.x + (f.sumX / f.cells + 0.5) * kx;
      const ly = corner.y + (f.sumY / f.cells + 0.5) * ky;
      const labelSize = Math.max(12, Math.min(24, Math.sqrt(f.cells) * kx * 0.2));
      if (Math.abs(lx - p.x) < 120 && Math.abs(ly - p.y) < labelSize * 2.5) p.y = Math.min(p.y, ly - labelSize * 1.2) - size * 1.2;
      else p.y -= size * 2.2;
      if (mine) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, size * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(255 212 94 / ${0.18 + 0.12 * Math.sin(now / 300)})`;
        ctx.fill();
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(size, size);
      ctx.lineWidth = 2 / size;
      ctx.strokeStyle = 'rgb(0 0 0 / 85%)';
      ctx.fillStyle = mine ? 'rgb(255 212 94)' : `rgb(${factionColor(f).join(' ')})`;
      ctx.stroke(CROWN);
      ctx.fill(CROWN);
      ctx.lineWidth = 1 / size;
      ctx.strokeStyle = mine ? 'rgb(255 255 255)' : 'rgb(255 255 255 / 85%)';
      ctx.stroke(CROWN);
      ctx.restore();
    }
  }

  const pm = game.provinces;
  if (pm) {
    const geo = geometryOf(game);
    const cellPx = kx;
    drawPrint(ctx, game, geo, corner, far, clientWidth, clientHeight);
    ctx.save();
    ctx.translate(corner.x, corner.y);
    ctx.scale(kx, ky);
    ctx.lineCap = 'butt';
    const region = geo.regions[view.hoverRegion ?? -1];
    if (region) {
      ctx.lineWidth = 8 / kx;
      ctx.strokeStyle = `rgb(${INK})`;
      ctx.stroke(region.edge);
      ctx.lineWidth = 4 / kx;
      ctx.strokeStyle = 'rgb(255 226 130)';
      ctx.stroke(region.edge);
    }
    // The selection and where it can go: red to attack, green to move to.
    const sel = pm.provinces[view.province];
    const reach = Math.max(2, Math.min(4, cellPx * 0.3)) / kx;
    const mark = (ids: readonly number[], color: string) => {
      ctx.lineWidth = reach;
      ctx.strokeStyle = color;
      for (const n of ids) ctx.stroke(outlineOf(game, geo, pm.provinces[n]));
    };
    // A colour vision mode: attack is a black line with white dashes, a move a blue field.
    const plain = vision() === 'normal';
    mark(view.attack ?? [], plain ? 'rgb(206 44 28)' : 'rgb(15 10 20)');
    if (!plain) {
      ctx.setLineDash([7 / kx, 6 / kx]);
      mark(view.attack ?? [], '#fff');
      ctx.setLineDash([]);
    }
    for (const n of view.move ?? []) {
      // Green on every ruler's colour; in real time that may be half the board, so only the one pointed at is filled.
      ctx.fillStyle = `rgb(${plain ? '84 190 104' : '110 175 255'} / ${n === view.hoverProvince ? 80 : game.rules.turns ? 55 : 22}%)`;
      ctx.fill(areaOf(game, geo, pm.provinces[n]));
    }
    mark(view.move ?? [], plain ? 'rgb(28 130 66)' : 'rgb(15 60 170)');
    const target = pm.provinces[view.target ?? -1];
    if (target) {
      ctx.setLineDash([9 / kx, 5 / kx]);
      ctx.lineDashOffset = stillness.matches ? 0 : -(now / 60) / kx;
      ctx.lineWidth = reach * 2;
      ctx.strokeStyle = 'rgb(255 246 214)';
      ctx.stroke(outlineOf(game, geo, target));
      ctx.setLineDash([]);
    }
    if (sel) {
      ctx.lineWidth = reach * 1.6;
      ctx.strokeStyle = 'rgb(255 212 94)';
      ctx.stroke(outlineOf(game, geo, sel));
    }
    const hov = pm.provinces[view.hoverProvince];
    if (hov && hov !== sel) {
      ctx.lineWidth = Math.max(1.5, Math.min(3, cellPx * 0.2)) / kx;
      ctx.strokeStyle = 'rgb(255 255 255 / 75%)';
      ctx.stroke(outlineOf(game, geo, hov));
    }
    ctx.restore();

    // Names: the Großregionen from afar, the provinces up close, never both.
    const close = cellPx * Math.sqrt(geo.landCells / pm.provinces.length) >= CLOSE_PX;

    // Pieces with their troop count. Provinces of a few pixels show theirs only when they are the player's or selected.
    for (const p of geo.order) {
      if (geo.troops[p.id] !== p.troops || geo.owner[p.id] !== p.owner) {
        geo.troops[p.id] = p.troops;
        geo.owner[p.id] = p.owner;
        geo.changed[p.id] = now;
      }
      const at = ofCell(p.label);
      if (!visible(at, 60)) continue;
      const span = Math.sqrt(p.cells.length) * cellPx;
      const mine = p.owner === view.me;
      const selected = p.id === view.province;
      if (span < 16 && !mine && !selected) continue;
      const color = p.owner === 0 ? NEUTRAL_COLOR : factionColor(game.factions[p.owner]);
      // The players' pieces stay readable on a whole continent; neutral ones step back.
      const size = p.owner === 0 ? Math.min(46, span * 0.6) : Math.min(64, Math.max(30, span * 0.85));
      const sprite = size >= 28 ? pieceSprite(pieceFor(p.troops), color) : null;
      const chip = Math.max(7, Math.min(10, span * 0.2));
      let chipY = at.y;
      if (sprite) {
        const foot = at.y + size * 0.36;
        if (geo.sprite[p.id] !== sprite) {
          geo.old[p.id] = geo.sprite[p.id];
          geo.sprite[p.id] = sprite;
          geo.swapped[p.id] = geo.old[p.id] ? now : -Infinity;
        }
        const turn = stillness.matches ? 1 : Math.min(1, (now - geo.swapped[p.id]) / SWAP_MS);
        // A piece that turns into another stays on the ground meanwhile.
        const k = turn < 1 ? 1 : Math.min(1, (now - geo.changed[p.id]) / DROP_MS);
        const lift = stillness.matches ? 0 : (1 - k * k) * size * 0.35 + (selected ? size * 0.05 * (1 + Math.sin(now / 220)) : 0);
        ctx.beginPath();
        ctx.ellipse(at.x + size * 0.06, foot - size * 0.08, size * 0.36, size * 0.13, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${INK} / 32%)`;
        ctx.fill();
        /** A piece standing on its foot, `s` times its size. */
        const stand = (img: HTMLCanvasElement, s: number, alpha: number) => {
          ctx.globalAlpha = alpha;
          ctx.drawImage(img, at.x - (size * s) / 2, foot - size * s - lift, size * s, size * s);
        };
        const ease = 1 - (1 - turn) ** 3;
        if (turn < 1) stand(geo.old[p.id]!, 1 - 0.15 * ease, 1 - ease);
        stand(sprite, 0.8 + 0.2 * ease, ease);
        ctx.globalAlpha = 1;
        chipY = foot + chip * 0.35;
      }
      // What is being dragged away is no longer counted here.
      const text = `${view.drag?.from === p.id ? p.troops - view.drag.amount : p.troops}`;
      // Whole sizes: with a new fraction in every frame of a zoom the browser drew all digits anew.
      const px = Math.round(chip * 1.45);
      const half = Math.max(chip, widthOf(ctx, text, px) / 2 + chip * 0.5);
      ctx.font = `700 ${px}px Barlow, sans-serif`;
      ctx.beginPath();
      ctx.roundRect(at.x - half, chipY - chip, half * 2, chip * 2, chip);
      ctx.fillStyle = '#fbf3df';
      ctx.fill();
      ctx.lineWidth = selected ? 3 : mine ? 2.5 : 1.5;
      ctx.strokeStyle = selected ? 'rgb(214 150 20)' : p.owner === 0 ? `rgb(${INK} / 55%)` : `rgb(${color.join(' ')})`;
      ctx.stroke();
      // Colour vision mode: the player's own chips wear a second, white ring.
      if (mine && vision() !== 'normal') {
        ctx.beginPath();
        ctx.roundRect(at.x - half - 3, chipY - chip - 3, half * 2 + 6, chip * 2 + 6, chip + 3);
        ctx.lineWidth = 4;
        ctx.strokeStyle = `rgb(${INK})`;
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
      }
      ctx.fillStyle = `rgb(${INK})`;
      ctx.fillText(text, at.x, chipY + 0.5);
      if (close && span >= 60) {
        ctx.font = "600 13px 'Barlow Condensed', sans-serif";
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgb(251 243 223 / 75%)';
        const name = tn(p.name);
        ctx.strokeText(name, at.x, chipY + chip + 10);
        ctx.fillStyle = `rgb(${INK} / 85%)`;
        ctx.fillText(name, at.x, chipY + chip + 10);
      }
    }

    if (!close) drawRegionNames(ctx, game, geo, ofCell, visible, clientWidth);
    /** A dark note above a point of the board. */
    const note = (text: string, at: Point) => {
      ctx.font = '700 15px Barlow, sans-serif';
      const half = ctx.measureText(text).width / 2 + 10;
      const x = Math.max(half + 4, Math.min(clientWidth - half - 4, at.x));
      const y = Math.max(16, at.y - 52);
      ctx.beginPath();
      ctx.roundRect(x - half, y - 13, half * 2, 26, 4);
      ctx.fillStyle = `rgb(${INK})`;
      ctx.fill();
      ctx.fillStyle = '#fbf3df';
      ctx.fillText(text, x, y + 0.5);
    };
    const { drag } = view;
    if (!drag) geo.tip = null;
    else {
      const from = typeof drag.from === 'number' ? ofCell(pm.provinces[drag.from].label) : drag.from;
      const goal = drag.to >= 0 ? ofCell(pm.provinces[drag.to].label) : drag.at;
      // The tip glides after the pointer and onto the province it snaps to.
      const tip = (geo.tip ??= { ...from });
      const pull = stillness.matches ? 1 : 0.38;
      tip.x += (goal.x - tip.x) * pull;
      tip.y += (goal.y - tip.y) * pull;
      drawArrow(ctx, from, tip, drag.to < 0 ? 'rgb(251 243 223)' : !drag.strike ? 'rgb(255 212 94)' : plain ? 'rgb(226 74 48)' : '#fff');
      const own = game.factions[view.me];
      const sprite = drag.to < 0 && own ? pieceSprite(pieceFor(drag.amount), factionColor(own)) : null;
      if (sprite) ctx.drawImage(sprite, tip.x - 20, tip.y - 34, 40, 40);
      note(drag.text, tip);
    }
    const tagged = !drag && view.tag && pm.provinces[view.tag.province];
    if (tagged) note(view.tag!.text, ofCell(tagged.label));

    // Battle flashes.
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      const t = (performance.now() - f.start) / FLASH_MS;
      if (t >= 1) {
        flashes.splice(i, 1);
        continue;
      }
      const at = ofCell(f.cell);
      if (!visible(at, 60)) continue;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 10 + 34 * t, 0, Math.PI * 2);
      ctx.lineWidth = 3 * (1 - t);
      ctx.strokeStyle = `rgb(${f.color} / ${1 - t})`;
      ctx.stroke();
      ctx.font = "700 22px 'Barlow Condensed', sans-serif";
      ctx.lineWidth = 4;
      ctx.strokeStyle = `rgb(251 243 223 / ${Math.min(1, 2 * (1 - t))})`;
      ctx.strokeText(f.text, at.x, at.y - 40 - 26 * t);
      ctx.fillStyle = `rgb(${f.color} / ${Math.min(1, 2 * (1 - t))})`;
      ctx.fillText(f.text, at.x, at.y - 40 - 26 * t);
    }
  }
  ctx.restore();
}
