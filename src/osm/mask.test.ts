import { describe, expect, it } from 'vitest';
import { spread } from './countries';

describe('spread', () => {
  it('gives every undecided cell the value of its nearest mark', () => {
    // An islet right of the middle belongs to 2, one left of it to 1; marks never change.
    expect([...spread(Uint8Array.from([1, 0, 0, 0, 0, 2]), 6)]).toEqual([1, 1, 1, 2, 2, 2]);
    expect([...spread(Uint8Array.from([0, 0, 0, 1, 0, 0]), 3)]).toEqual([1, 1, 1, 1, 1, 1]);
  });
  it('does not run around the edge of a row, and leaves a grid without marks alone', () => {
    // 3 x 2: the last cell of row 0 is not a neighbour of the first of row 1.
    expect([...spread(Uint8Array.from([1, 0, 0, 0, 0, 2]), 3)]).toEqual([1, 1, 2, 1, 2, 2]);
    expect([...spread(new Uint8Array(4), 2)]).toEqual([0, 0, 0, 0]);
  });
});
