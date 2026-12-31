import { expect, it } from 'vitest';
import type { Game } from '../core/game';
import { Terrain } from '../core/terrain';
import { previewPixels } from './preview';
import { printBoard } from './territory';

it('draws a line between provinces and a heavier one between regions', () => {
  // A strip: province 0 (two cells), province 1 of the same region, province 2 of another.
  const game = {
    width: 4,
    height: 1,
    terrain: new Uint8Array(4).fill(Terrain.PLAINS),
    provinces: { cellProvince: Int32Array.from([0, 0, 1, 2]), provinces: [{ region: 0 }, { region: 0 }, { region: 1 }] },
  } as unknown as Game;
  const base = printBoard(game);
  const light = Array.from(previewPixels(game), (p, i) => (p & 255) / (base[i] & 255));
  expect(light[0]).toBe(1);
  expect(light[1]).toBeCloseTo(0.62, 1); // province border
  expect(light[2]).toBeCloseTo(0.3, 1); // region border, on both sides
  expect(light[3]).toBeCloseTo(0.3, 1);
});
