import { expect, test } from 'vitest';
import { badgeSize, DOT_BELOW_CELL_PX } from './sizes';

test('badges grow with the zoom, never reach past a neighbour 4 cells away and stop at 34 px', () => {
  let last = 0;
  for (let cellPx = DOT_BELOW_CELL_PX; cellPx < 40; cellPx += 0.05) {
    const size = badgeSize(cellPx);
    expect(size).toBeLessThanOrEqual(Math.min(34, 4 * cellPx));
    expect(size).toBeGreaterThanOrEqual(last);
    last = size;
  }
  expect(last).toBe(34);
  expect(badgeSize(1)).toBe(0);
});
