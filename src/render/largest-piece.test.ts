import { expect, test } from 'vitest';
import { largestPiece } from './largest-piece';

test('picks the largest connected piece and a centre that belongs to the faction', () => {
  // 6 x 4: a ring of 1s (its middle is not its own) and a lone 1 at the far side.
  const owner = [
    1, 1, 1, 0, 0, 1,
    1, 0, 1, 0, 0, 0,
    1, 1, 1, 0, 0, 0,
    0, 0, 0, 0, 0, 0,
  ];
  const p = largestPiece(owner, 6, { id: 1, minX: 0, minY: 0, maxX: 5, maxY: 3 })!;
  expect([p.minX, p.minY, p.maxX, p.maxY, p.cells]).toEqual([0, 0, 2, 2, 8]);
  expect(owner[p.centre]).toBe(1);
  expect(largestPiece(owner, 6, { id: 2, minX: 0, minY: 0, maxX: 5, maxY: 3 })).toBeNull();
});
