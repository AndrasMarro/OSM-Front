import { expect, it, vi } from 'vitest';
import type { Game } from '../core/game';
import { Terrain } from '../core/terrain';

// The pure parts only; modes.ts (and what it imports) needs a browser.
vi.mock('./modes', () => ({}));
const { cornerCuts, previewPixels, previewScale } = await import('./preview');

it('rounds a corner where one cell of four is another province, towards the three', () => {
  // 2x2: the north-west cell is sea, the rest one province.
  const cells = Int32Array.from([-1, 0, 0, 0]);
  const pixels = Uint32Array.from([0, 7, 8, 9]);
  const inner = cornerCuts(cells, pixels, 2, 2).filter((c) => c.x === 1 && c.y === 1);
  expect(inner).toEqual([{ x: 1, y: 1, dx: -1, dy: -1, color: 9 }]);
  // A straight border and a diagonal are no curves.
  for (const flat of [[0, 0, 1, 1], [0, 1, 1, 0]]) expect(cornerCuts(Int32Array.from(flat), pixels, 2, 2).filter((c) => c.x === 1 && c.y === 1)).toEqual([]);
});

it('leaves the sea clear for the drawn shallows', () => {
  const game = {
    width: 2,
    height: 1,
    terrain: Uint8Array.from([Terrain.PLAINS, Terrain.WATER]),
    provinces: { cellProvince: Int32Array.from([0, -1]), provinces: [{ region: 0 }] },
  } as unknown as Game;
  const [land, sea] = previewPixels(game, game.provinces!.cellProvince);
  expect(land >>> 24).toBe(255);
  expect(sea).toBe(0);
});

it('keeps the canvas within the texture limit', () => {
  expect(previewScale(0.9, 1, 4096, 1024, 500)).toBe(2);
  expect(previewScale(1.8, 2, 4096, 1024, 500)).toBe(4);
  expect(previewScale(9, 2, 4096, 1024, 500)).toBe(4);
  expect(previewScale(9, 2, 4096, 5000, 500)).toBe(1);
});
