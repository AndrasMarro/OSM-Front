import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Game } from '../core/game';
import type { Province } from '../core/provinces';
import type { GridProjection } from '../core/maps/projection';
import { stillness } from './overlay';
import { sizeOf } from './labels';
import { pieceFor, pieceSprite } from './pieces';
import { factionColor } from './territory';

/** What the mode layer needs to know about the player's state. */
export interface ModeView {
  me: number;
  /** Provinces mode: the selected province, or -1. */
  province: number;
  /** Provinces mode: the province under the pointer, or -1. */
  hoverProvince: number;
}

// --- province geometry, built once per game ---------------------------------------------

/** Kinds of line on the board: between provinces of one region, between regions, and the coast (or the board's edge). */
const MINOR = 1;
const MAJOR = 2;
const COAST = 3;

interface Geometry {
  /** Province per cell as drawn (ponds belong to the land around them). */
  cells: Int32Array;
  /** Lines by kind (index 0 unused), in grid space. */
  lines: Path2D[];
  /** Outline of single provinces, built on demand. */
  outlines: Map<number, Path2D>;
  /** Provinces from north to south, so that nearer pieces cover those behind them. */
  order: Province[];
  /** What each province showed last and when that changed: a piece drops onto its province. */
  troops: Int32Array;
  owner: Int32Array;
  changed: Float64Array;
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
    cells,
    lines,
    outlines: new Map(),
    order: [...provinces].sort((a, b) => a.label - b.label),
    troops: Int32Array.from(provinces, (p) => p.troops),
    owner: Int32Array.from(provinces, (p) => p.owner),
    changed: new Float64Array(provinces.length).fill(-Infinity),
  };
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

/** Unclaimed provinces are held by plain wooden pieces. */
export const NEUTRAL_COLOR = [214, 192, 152];
const INK = '42 26 15';
/** How long a piece takes to drop onto its province. */
const DROP_MS = 260;

/** Crown outline in a box of -1..1; the zigzag top gives three points. */
const CROWN = new Path2D('M -1 0.7 L -1.1 -0.6 L -0.5 -0.1 L 0 -0.9 L 0.5 -0.1 L 1.1 -0.6 L 1 0.7 Z');

/**
 * Draws what the game modes add on the map: crowns on capitals (capitals mode) and province borders, links,
 * the pieces, the selection and battle flashes (provinces mode).
 */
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
    let geo = geometries.get(game);
    if (!geo) geometries.set(game, (geo = buildGeometry(game)));
    const cellPx = kx;
    ctx.save();
    ctx.translate(corner.x, corner.y);
    ctx.scale(kx, ky);
    ctx.lineCap = 'butt';
    const ink = (path: Path2D, px: number, alpha: number) => {
      ctx.lineWidth = px / kx;
      ctx.strokeStyle = `rgb(${INK} / ${alpha}%)`;
      ctx.stroke(path);
    };
    ink(geo.lines[MINOR], Math.max(0.7, Math.min(1.3, cellPx * 0.1)), 50);
    ink(geo.lines[COAST], Math.max(1, Math.min(2, cellPx * 0.14)), 75);
    ink(geo.lines[MAJOR], Math.max(1.8, Math.min(3.2, cellPx * 0.22)), 80);
    // The selection and where it can go: neighbours in red (strike) or green (shift).
    const sel = pm.provinces[view.province];
    if (sel) {
      const reach = Math.max(2, Math.min(4, cellPx * 0.3)) / kx;
      for (const n of sel.neighbors) {
        const q = pm.provinces[n];
        ctx.lineWidth = reach;
        ctx.setLineDash([]);
        ctx.strokeStyle = q.owner === view.me ? 'rgb(38 140 76)' : 'rgb(206 44 28)';
        ctx.stroke(outlineOf(game, geo, q));
      }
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

    // Sea links: faint dashed lines between the label cells.
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `rgb(${INK} / 45%)`;
    ctx.beginPath();
    for (const p of pm.provinces) {
      for (const n of p.sea) {
        if (n < p.id) continue;
        const a = ofCell(p.label);
        const b = ofCell(pm.provinces[n].label);
        if (!visible(a, 400) && !visible(b, 400)) continue;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);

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
        const k = Math.min(1, (now - geo.changed[p.id]) / DROP_MS);
        const lift = stillness.matches ? 0 : (1 - k * k) * size * 0.35 + (selected ? size * 0.05 * (1 + Math.sin(now / 220)) : 0);
        ctx.beginPath();
        ctx.ellipse(at.x + size * 0.06, foot - size * 0.08, size * 0.36, size * 0.13, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${INK} / 32%)`;
        ctx.fill();
        ctx.drawImage(sprite, at.x - size / 2, foot - size - lift, size, size);
        chipY = foot + chip * 0.35;
      }
      const text = `${p.troops}`;
      ctx.font = `700 ${chip * 1.45}px Barlow, sans-serif`;
      const half = Math.max(chip, ctx.measureText(text).width / 2 + chip * 0.5);
      ctx.beginPath();
      ctx.roundRect(at.x - half, chipY - chip, half * 2, chip * 2, chip);
      ctx.fillStyle = '#fbf3df';
      ctx.fill();
      ctx.lineWidth = selected ? 3 : mine ? 2.5 : 1.5;
      ctx.strokeStyle = selected ? 'rgb(214 150 20)' : p.owner === 0 ? `rgb(${INK} / 55%)` : `rgb(${color.join(' ')})`;
      ctx.stroke();
      ctx.fillStyle = `rgb(${INK})`;
      ctx.fillText(text, at.x, chipY + 0.5);
      if (span >= 84) {
        ctx.font = "600 13px 'Barlow Condensed', sans-serif";
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgb(251 243 223 / 75%)';
        ctx.strokeText(p.name, at.x, chipY + chip + 10);
        ctx.fillStyle = `rgb(${INK} / 85%)`;
        ctx.fillText(p.name, at.x, chipY + chip + 10);
      }
    }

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
