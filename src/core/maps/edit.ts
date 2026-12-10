import { Terrain as T, isLand } from '../terrain';
import { noise } from './synth';
import type { GridProjection } from './projection';
import type { SpawnKind, SpawnPoint } from './types';

/** Pure helpers of the map editor: grids are row-major Uint8Arrays of terrain ids, spawns sit on cells. */

export interface EditSpawn {
  name: string;
  x: number;
  y: number;
  kind: SpawnKind;
}

export interface Finding {
  level: 'error' | 'warn' | 'info';
  text: string;
}

/** Islands with fewer cells than this cannot be played well (audit L3). */
export const MIN_ISLAND = 4;
/** Nations closer than this many cells start in each other's face. */
export const MIN_NATION_DISTANCE = 10;

/** Sets a filled disc of `size` cells across to `terrain`; returns the touched rectangle [x0, y0, x1, y1] or null. */
export function paintDisc(grid: Uint8Array, w: number, h: number, cx: number, cy: number, size: number, terrain: number): [number, number, number, number] | null {
  const r = size / 2;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  let any = false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - (cx + 0.5);
      const dy = y + 0.5 - (cy + 0.5);
      // size 1 paints exactly the one cell; larger sizes a disc of that diameter
      if (dx * dx + dy * dy <= (size === 1 ? 0.25 : r * r)) {
        grid[y * w + x] = terrain;
        any = true;
      }
    }
  }
  return any ? [x0, y0, x1, y1] : null;
}

/** Cells on the line between two cells (Bresenham), so fast strokes leave no gaps. */
export function lineCells(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return out;
    const e2 = 2 * err;
    if (e2 >= dy) (err += dy), (x0 += sx);
    if (e2 <= dx) (err += dx), (y0 += sy);
  }
}

/** 4-neighbour flood fill of the region of equal terrain around (x, y). Returns the changed cell indices. */
export function floodFill(grid: Uint8Array, w: number, h: number, x: number, y: number, to: number): number[] {
  if (x < 0 || y < 0 || x >= w || y >= h) return [];
  const from = grid[y * w + x];
  if (from === to) return [];
  const changed: number[] = [];
  const stack = [y * w + x];
  grid[y * w + x] = to;
  while (stack.length) {
    const i = stack.pop()!;
    changed.push(i);
    const cx = i % w;
    const next = [cx > 0 ? i - 1 : -1, cx < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i + w < w * h ? i + w : -1];
    for (const j of next) {
      if (j < 0 || grid[j] !== from) continue;
      grid[j] = to;
      stack.push(j);
    }
  }
  return changed;
}

/** Connected land masses (4-neighbour), each as its cell indices. */
export function landMasses(grid: Uint8Array, w: number, h: number): number[][] {
  const seen = new Uint8Array(grid.length);
  const masses: number[][] = [];
  for (let s = 0; s < grid.length; s++) {
    if (seen[s] || !isLand(grid[s])) continue;
    const cells: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      cells.push(i);
      const cx = i % w;
      for (const j of [cx > 0 ? i - 1 : -1, cx < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i + w < w * h ? i + w : -1]) {
        if (j < 0 || seen[j] || !isLand(grid[j])) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    masses.push(cells);
  }
  return masses;
}

export const tinyIslands = (grid: Uint8Array, w: number, h: number, min = MIN_ISLAND): number[][] => landMasses(grid, w, h).filter((m) => m.length < min);

/** Turns the tiny islands into water; returns how many islands went. */
export function removeTinyIslands(grid: Uint8Array, w: number, h: number, min = MIN_ISLAND): number {
  const tiny = tinyIslands(grid, w, h, min);
  for (const m of tiny) for (const i of m) grid[i] = T.WATER;
  return tiny.length;
}

/** Islands template: thresholded value noise, with a little forest and mountain. Pure function of (w, h, seed). */
export function islandsTemplate(w: number, h: number, seed: number): Uint8Array {
  const ox = (seed % 1000) + 0.37;
  const oy = (Math.floor(seed / 1000) % 1000) + 0.71;
  const g = new Uint8Array(w * h);
  const unit = w / 14; // about 14 large features across, whatever the size
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = noise(x / unit + ox, y / unit + oy) * 0.65 + noise((x / unit) * 3 + oy, (y / unit) * 3 + ox) * 0.35;
      g[y * w + x] = v < 0.55 ? T.WATER : v > 0.72 ? T.MOUNTAIN : noise((x / unit) * 4 + 50, (y / unit) * 4 + 50) > 0.68 ? T.FOREST : T.PLAINS;
    }
  }
  return g;
}

export const spawnToCell = (s: SpawnPoint, proj: GridProjection): EditSpawn | null => {
  const i = proj.cellAt(s.lngLat[0], s.lngLat[1]);
  return i < 0 ? null : { name: s.name, kind: s.kind, x: i % proj.width, y: Math.floor(i / proj.width) };
};
export const cellToSpawn = (s: EditSpawn, proj: GridProjection): SpawnPoint => ({ name: s.name, kind: s.kind, lngLat: proj.lngLat(s.x + 0.5, s.y + 0.5) });

/** What a player should know before saving, in German. Errors make the map unplayable; warnings only play badly. */
export function checkMap(grid: Uint8Array, w: number, h: number, spawns: EditSpawn[]): Finding[] {
  const out: Finding[] = [];
  const land = grid.reduce((n, t) => n + (isLand(t) ? 1 : 0), 0);
  const share = (land / grid.length) * 100;
  if (land === 0) out.push({ level: 'error', text: 'Die Karte hat kein Land.' });
  else if (share < 10 || share > 90) out.push({ level: 'warn', text: `Landanteil ${share.toFixed(0)} % – sinnvoll sind 10 bis 90 %.` });
  else out.push({ level: 'info', text: `Landanteil ${share.toFixed(0)} %.` });
  for (const s of spawns) if (!isLand(grid[s.y * w + s.x])) out.push({ level: 'error', text: `Startpunkt „${s.name}“ liegt im Wasser.` });
  const nations = spawns.filter((s) => s.kind === 'nation');
  if (nations.length < 2) out.push({ level: 'error', text: `Mindestens 2 Nationen nötig (platziert: ${nations.length}).` });
  const close: string[] = [];
  for (let a = 0; a < nations.length; a++) {
    for (let b = a + 1; b < nations.length; b++) {
      const dx = nations[a].x - nations[b].x;
      const dy = nations[a].y - nations[b].y;
      if (dx * dx + dy * dy < MIN_NATION_DISTANCE * MIN_NATION_DISTANCE) close.push(`„${nations[a].name}“ und „${nations[b].name}“`);
    }
  }
  for (const pair of close.slice(0, 5)) out.push({ level: 'warn', text: `${pair} liegen weniger als ${MIN_NATION_DISTANCE} Zellen auseinander.` });
  if (close.length > 5) out.push({ level: 'warn', text: `… und ${close.length - 5} weitere Nationen-Paare zu nah beieinander.` });
  const masses = landMasses(grid, w, h);
  const tiny = masses.filter((m) => m.length < MIN_ISLAND).length;
  out.push({ level: 'info', text: `${masses.length} ${masses.length === 1 ? 'Landmasse' : 'Landmassen'}.` });
  if (tiny) out.push({ level: 'warn', text: `${tiny} Mini-${tiny === 1 ? 'Insel' : 'Inseln'} unter ${MIN_ISLAND} Zellen – so klein ist sie kaum spielbar.` });
  return out;
}
