import { afterAll, expect, test, vi } from 'vitest';
import { TerritoryPainter, warTable } from './territory';

afterAll(() => {
  vi.unstubAllGlobals();
});

test('war table: symmetric, the player outranks others, being attacked outranks attacking', () => {
  const war = warTable(4, [{ attacker: 1, target: 2 }, { attacker: 2, target: 1 }, { attacker: 3, target: 0 }], 1);
  expect([war[1 * 4 + 2], war[2 * 4 + 1], war[3 * 4 + 0], war[0 * 4 + 3], war[1 * 4 + 3]]).toEqual([3, 3, 1, 1, 0]);
});

test('changes far apart stay separate boxes, neighbouring tiles in a row become one', () => {
  const ctx = { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const painter = new TerritoryPainter(200, 100);
  const mark = (painter as unknown as { mark(x0: number, y0: number, x1: number, y1: number): void }).mark.bind(painter);
  mark(190, 90, 190, 90);
  mark(30, 2, 33, 3); // across a tile border
  mark(5, 4, 5, 4);
  expect(painter.takeDirty()).toEqual([
    { x: 5, y: 2, w: 29, h: 3 },
    { x: 190, y: 90, w: 1, h: 1 },
  ]);
  expect(painter.takeDirty()).toBeNull();
});
