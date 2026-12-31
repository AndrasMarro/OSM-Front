import type { Game } from '../core/game';
import { geometryOf, inkBoard } from './modes';
import { printBoard } from './territory';

/** A grid corner to be rounded: the odd cell's side of it (`dx`, `dy`), and the colour (ABGR) that takes it over. */
export interface Cut {
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: number;
}

/**
 * The corners where the board's lines curve (modes.ts `addCorner`): three of the four cells around it are one province
 * (or none), the fourth is another. What lies between that curve and the corner belongs to the three.
 */
export function cornerCuts(cells: Int32Array, pixels: Uint32Array, w: number, h: number): Cut[] {
  const out: Cut[] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : cells[y * w + x]);
  for (let y = 0; y <= h; y++) {
    for (let x = 0; x <= w; x++) {
      const nw = at(x - 1, y - 1), ne = at(x, y - 1), sw = at(x - 1, y), se = at(x, y);
      // The odd one of the four: -1 west/north, 1 east/south.
      let dx: number, dy: number;
      if (ne === sw && sw === se && nw !== se) dx = dy = -1;
      else if (nw === sw && sw === se && ne !== nw) (dx = 1), (dy = -1);
      else if (nw === ne && ne === se && sw !== nw) (dx = -1), (dy = 1);
      else if (nw === ne && ne === sw && se !== nw) dx = dy = 1;
      else continue;
      // The cell across the corner is one of the three.
      const cx = x + (dx < 0 ? 0 : -1), cy = y + (dy < 0 ? 0 : -1);
      out.push({ x, y, dx, dy, color: cx < 0 || cy < 0 || cx >= w || cy >= h ? 0 : pixels[cy * w + cx] });
    }
  }
  return out;
}

/** The land of the board, one pixel per cell; the sea stays clear, its shallows are drawn as lines along the coast. */
export function previewPixels(game: Game, cells: Int32Array): Uint32Array {
  const out = printBoard(game);
  for (let c = 0; c < out.length; c++) if (cells[c] < 0 && out[c] >>> 24 < 255) out[c] = 0;
  return out;
}

/** Canvas pixels per cell: about one per device pixel of the map on screen, within what a texture can hold. */
export function previewScale(cellPx: number, dpr: number, limit: number, width: number, height: number): number {
  return Math.max(1, Math.min(Math.max(2, Math.ceil(cellPx * dpr)), Math.floor(limit / Math.max(width, height))));
}

/** The shallows of `printBoard`, as strokes of the coast: width in cells and opacity, from the shore outwards. */
const SHALLOWS: [width: number, alpha: number][] = [[2, 0.47], [4, 0.27], [6, 0.13]];

/**
 * The board of a province game as the setup shows it: smooth fields and the very lines of the running board.
 * `cellPx` is the size of a cell on screen in CSS px.
 */
export function previewCanvas(game: Game, cellPx: number, dpr: number, limit: number): HTMLCanvasElement {
  const { width: w, height: h } = game;
  const geo = geometryOf(game);
  const pixels = previewPixels(game, geo.cells);
  const cellsCanvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const image = new ImageData(w, h);
  new Uint32Array(image.data.buffer).set(pixels);
  cellsCanvas.getContext('2d')!.putImageData(image, 0, 0);

  const k = previewScale(cellPx, dpr, limit, w, h);
  const canvas = Object.assign(document.createElement('canvas'), { width: w * k, height: h * k });
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cellsCanvas, 0, 0, w * k, h * k);
  ctx.scale(k, k);

  // The stairs of the fields become the curves of the lines: each such corner changes hands. Collected as SVG data:
  // Chromium gets quadratically slower with every command added to a big Path2D (23 000 corners: 1.4 s, not 20 ms).
  const paths = new Map<number, string[]>();
  for (const { x, y, dx, dy, color } of cornerCuts(geo.cells, pixels, w, h)) {
    let path = paths.get(color);
    if (!path) paths.set(color, (path = []));
    path.push(`M${x + dx / 2} ${y}Q${x} ${y} ${x} ${y + dy / 2}L${x} ${y}Z`);
  }
  for (const [color, path] of paths) {
    // Sea takes the corner over by erasing it.
    ctx.globalCompositeOperation = color ? 'source-over' : 'destination-out';
    ctx.fillStyle = color ? `rgb(${color & 255} ${(color >>> 8) & 255} ${(color >>> 16) & 255} / ${(color >>> 24) / 255})` : '#000';
    ctx.fill(new Path2D(path.join('')));
  }

  // Behind the land: only their half over the water shows.
  ctx.globalCompositeOperation = 'destination-over';
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [width, alpha] of SHALLOWS) {
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgb(74 116 118 / ${alpha})`;
    ctx.stroke(geo.lines[3]);
  }
  ctx.globalCompositeOperation = 'source-over';
  inkBoard(ctx, game, geo, cellPx);
  return canvas;
}
