import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Game } from '../core/game';
import type { Province } from '../core/provinces';
import type { GridProjection } from '../core/maps/projection';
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

interface Geometry {
  /** Borders between provinces of one region, and between regions, as unit segments in grid space. */
  minor: Path2D;
  major: Path2D;
  /** Outline of single provinces (their edge to anything else, water included), built on demand. */
  outlines: Map<number, Path2D>;
}
const geometries = new WeakMap<Game, Geometry>();

function buildGeometry(game: Game): Geometry {
  const pm = game.provinces!;
  const { width: w, height: h } = game;
  const cp = pm.cellProvince;
  const regionOf = pm.provinces.map((p) => p.region);
  const minor = new Path2D();
  const major = new Path2D();
  /** 0 = no border, 1 = minor, 2 = major. */
  const kind = (a: number, b: number) => (a < 0 || b < 0 || a === b ? 0 : regionOf[a] === regionOf[b] ? 1 : 2);
  const put = (k: number, x0: number, y0: number, x1: number, y1: number) => {
    const path = k === 2 ? major : minor;
    path.moveTo(x0, y0);
    path.lineTo(x1, y1);
  };
  // Horizontal edges between row y-1 and y, merged into runs.
  for (let y = 1; y < h; y++) {
    let run = 0;
    let start = 0;
    for (let x = 0; x <= w; x++) {
      const k = x < w ? kind(cp[(y - 1) * w + x], cp[y * w + x]) : 0;
      if (k !== run) {
        if (run) put(run, start, y, x, y);
        run = k;
        start = x;
      }
    }
  }
  // Vertical edges between column x-1 and x.
  for (let x = 1; x < w; x++) {
    let run = 0;
    let start = 0;
    for (let y = 0; y <= h; y++) {
      const k = y < h ? kind(cp[y * w + x - 1], cp[y * w + x]) : 0;
      if (k !== run) {
        if (run) put(run, x, start, x, y);
        run = k;
        start = y;
      }
    }
  }
  return { minor, major, outlines: new Map() };
}

function outlineOf(game: Game, geo: Geometry, p: Province): Path2D {
  let path = geo.outlines.get(p.id);
  if (path) return path;
  path = new Path2D();
  const { width: w, height: h } = game;
  const cp = game.provinces!.cellProvince;
  for (const c of p.cells) {
    const x = c % w;
    const y = (c - x) / w;
    if (y === 0 || cp[c - w] !== p.id) (path.moveTo(x, y), path.lineTo(x + 1, y));
    if (y === h - 1 || cp[c + w] !== p.id) (path.moveTo(x, y + 1), path.lineTo(x + 1, y + 1));
    if (x === 0 || cp[c - 1] !== p.id) (path.moveTo(x, y), path.lineTo(x, y + 1));
    if (x === w - 1 || cp[c + 1] !== p.id) (path.moveTo(x + 1, y), path.lineTo(x + 1, y + 1));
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

const NEUTRAL_COLOR = '138 145 156';

/** Crown outline in a box of -1..1; the zigzag top gives three points. */
const CROWN = new Path2D('M -1 0.7 L -1.1 -0.6 L -0.5 -0.1 L 0 -0.9 L 0.5 -0.1 L 1.1 -0.6 L 1 0.7 Z');

/**
 * Draws what the game modes add on the map: crowns on capitals (capitals mode) and province borders, links,
 * troop badges, the selection and battle flashes (provinces mode).
 */
export function drawModes(ctx: CanvasRenderingContext2D, map: MapLibreMap, game: Game, proj: GridProjection, view: ModeView, now: number): void {
  const mode = game.rules.mode;
  if (mode !== 'capitals' && !game.provinces) return;
  const w = game.width;
  const { clientWidth, clientHeight } = ctx.canvas;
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
    ctx.lineWidth = Math.max(0.8, Math.min(1.4, cellPx * 0.1)) / kx;
    ctx.strokeStyle = 'rgb(20 24 32 / 45%)';
    ctx.stroke(geo.minor);
    ctx.lineWidth = Math.max(1.6, Math.min(3, cellPx * 0.2)) / kx;
    ctx.strokeStyle = 'rgb(10 12 18 / 80%)';
    ctx.stroke(geo.major);
    // The selection and where it can go: neighbours in red (strike) or green (shift).
    const sel = pm.provinces[view.province];
    if (sel) {
      const reach = Math.max(2, Math.min(4, cellPx * 0.3)) / kx;
      for (const n of sel.neighbors) {
        const q = pm.provinces[n];
        ctx.lineWidth = reach;
        ctx.setLineDash([]);
        ctx.strokeStyle = q.owner === view.me ? 'rgb(90 220 130 / 85%)' : 'rgb(255 90 70 / 85%)';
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
    ctx.strokeStyle = 'rgb(255 255 255 / 40%)';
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

    // Troop badges. Provinces smaller than a few pixels show theirs only when they are the player's or selected.
    ctx.font = '700 12px Barlow, sans-serif';
    for (const p of pm.provinces) {
      const at = ofCell(p.label);
      if (!visible(at)) continue;
      const span = Math.sqrt(p.cells.length) * cellPx;
      const mine = p.owner === view.me;
      if (span < 16 && !mine && p.id !== view.province) continue;
      const r = Math.max(8, Math.min(17, span * 0.3));
      const rgb = p.owner === 0 ? NEUTRAL_COLOR : factionColor(game.factions[p.owner]).join(' ');
      ctx.beginPath();
      ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgb(${rgb} / 92%)`;
      ctx.fill();
      ctx.lineWidth = mine || p.id === view.province ? 2.5 : 1.5;
      ctx.strokeStyle = p.id === view.province ? 'rgb(255 212 94)' : mine ? 'rgb(255 255 255)' : 'rgb(0 0 0 / 65%)';
      ctx.stroke();
      const text = `${p.troops}`;
      ctx.font = `700 ${text.length > 2 ? Math.max(9, r * 0.78) : Math.max(10, r * 0.95)}px Barlow, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgb(0 0 0 / 75%)';
      ctx.strokeText(text, at.x, at.y + 0.5);
      ctx.fillStyle = '#fff';
      ctx.fillText(text, at.x, at.y + 0.5);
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
      ctx.font = '700 15px Barlow, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgb(0 0 0 / ${0.8 * (1 - t)})`;
      ctx.strokeText(f.text, at.x, at.y - 22 - 26 * t);
      ctx.fillStyle = `rgb(${f.color} / ${Math.min(1, 2 * (1 - t))})`;
      ctx.fillText(f.text, at.x, at.y - 22 - 26 * t);
    }
  }
  ctx.restore();
}
