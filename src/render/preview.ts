import type { Game } from '../core/game';
import { printBoard } from './territory';

/** A pixel (ABGR) darkened to `k` of its brightness, opaque. */
const dark = (p: number, k: number) => (0xff000000 | (((p >>> 16) & 255) * k << 16) | (((p >>> 8) & 255) * k << 8) | ((p & 255) * k)) >>> 0;

/**
 * The board of a province game as the setup shows it, one pixel per cell: the regions' colours, a dark line where two
 * provinces meet (the right or lower neighbour differs) and a heavier one, both cells wide, between two regions.
 */
export function previewPixels(game: Game): Uint32Array {
  const { width: w } = game;
  const { cellProvince: cp, provinces } = game.provinces!;
  const out = printBoard(game);
  const base = out.slice();
  for (let c = 0; c < cp.length; c++) {
    const p = cp[c];
    if (p < 0) continue;
    for (const n of [(c + 1) % w ? c + 1 : -1, c + w < cp.length ? c + w : -1]) {
      const q = n < 0 ? -1 : cp[n];
      if (q < 0 || q === p) continue;
      if (provinces[p].region === provinces[q].region) out[c] = dark(base[c], 0.62);
      else {
        out[c] = dark(base[c], 0.3);
        out[n] = dark(base[n], 0.3);
      }
    }
  }
  return out;
}

export function previewCanvas(game: Game): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = game.width;
  canvas.height = game.height;
  const image = new ImageData(game.width, game.height);
  new Uint32Array(image.data.buffer).set(previewPixels(game));
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return canvas;
}
